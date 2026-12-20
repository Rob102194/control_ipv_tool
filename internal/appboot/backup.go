package appboot

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sync"

	"github.com/Rob102194/control_ipv_tool/internal/adapters/sqlite"
	"github.com/Rob102194/control_ipv_tool/internal/app/usecases"
	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
	"github.com/Rob102194/control_ipv_tool/internal/platform"
)

// backupsARetener es cuántos backups se conservan como máximo; al crear uno
// nuevo se borran automáticamente los más viejos por encima de este número.
const backupsARetener = 7

// backupManager implementa httpapi.BackupManager: resuelve el directorio
// efectivo de backups (configuración del negocio, o <dirBD>/backups por
// defecto) y delega la mecánica de archivo a internal/platform.
type backupManager struct {
	db     *sql.DB
	dbPath string
	// negocioID es la identidad de esta BD (configuracion.negocio_id).
	negocioID string
	cfgSvc    *usecases.ConfiguracionService
	logger    *slog.Logger
	// mu serializa crear y restaurar: ambos eligen nombres de fichero y
	// trabajan sobre temporales que dos peticiones a la vez compartirían.
	mu sync.Mutex
}

func (b *backupManager) directorioEfectivo(ctx context.Context) (string, error) {
	cfg, err := b.cfgSvc.Obtener(ctx)
	if err != nil {
		return "", err
	}
	dir, err := platform.ResolverDirectorioBackups(filepath.Dir(b.dbPath), cfg.BackupDir, b.negocioID)
	if err != nil {
		// El usuario pudo haber configurado una ruta inválida/no escribible
		// (p. ej. una carpeta de nube que ya no existe): se reporta como
		// error de validación de ESA configuración, no como un 500 genérico.
		return "", domain.Invalid("backup_dir", err.Error())
	}
	return dir, nil
}

func (b *backupManager) Crear(ctx context.Context) (platform.BackupInfo, error) {
	b.mu.Lock()
	defer b.mu.Unlock()

	dir, err := b.directorioEfectivo(ctx)
	if err != nil {
		return platform.BackupInfo{}, err
	}
	info, err := platform.CrearBackup(ctx, b.db, b.dbPath, dir)
	if err != nil {
		return platform.BackupInfo{}, err
	}
	platform.AplicarRetencion(dir, b.dbPath, backupsARetener)
	return info, nil
}

func (b *backupManager) Listar(ctx context.Context) ([]platform.BackupInfo, error) {
	dir, err := b.directorioEfectivo(ctx)
	if err != nil {
		return nil, err
	}
	return platform.ListarBackups(dir, b.dbPath)
}

func (b *backupManager) RutaArchivo(ctx context.Context, nombre string) (string, error) {
	dir, err := b.directorioEfectivo(ctx)
	if err != nil {
		return "", err
	}
	ruta, err := platform.RutaBackup(dir, b.dbPath, nombre)
	if err != nil {
		return "", domain.NotFoundf("No se encontró el backup '%s'.", nombre)
	}
	return ruta, nil
}

// Restaurar reemplaza la BD de esta instancia por el backup indicado. Todo lo
// que puede fallar por culpa del backup (copia, integridad, migraciones, que
// sea de otro negocio) se hace antes sobre una copia, con la BD actual intacta
// y abierta. Después saca un backup del estado ACTUAL (por si el restore fue
// un error), cierra la conexión compartida y cambia un fichero por otro.
//
// Tras esto la app queda inservible hasta que el usuario la reinicie: es un
// cambio de los datos bajo los pies de toda la app, más seguro pedir un
// reinicio limpio que intentar un hot-swap.
func (b *backupManager) Restaurar(ctx context.Context, nombre string) error {
	b.mu.Lock()
	defer b.mu.Unlock()

	dir, err := b.directorioEfectivo(ctx)
	if err != nil {
		return err
	}
	backupPath, err := platform.RutaBackup(dir, b.dbPath, nombre)
	if err != nil {
		return domain.NotFoundf("No se encontró el backup '%s'.", nombre)
	}

	// Junto a la BD, no en la carpeta de backups: el renombrado final solo es
	// atómico dentro del mismo volumen.
	tmp := b.dbPath + ".restaurando.tmp"
	limpiar := func() {
		for _, sufijo := range []string{"", "-wal", "-shm"} {
			_ = os.Remove(tmp + sufijo)
		}
	}
	limpiar() // por si quedó de un intento anterior
	defer limpiar()

	if err := platform.CopiarVerificado(ctx, backupPath, tmp); err != nil {
		b.logger.Error("backup no restaurable", "backup", nombre, "err", err)
		return domain.Invalid("backup", "No se pudo leer el backup o está dañado. Tus datos actuales no han cambiado.")
	}
	if err := b.prepararCopia(ctx, tmp); err != nil {
		return err
	}

	if _, err := platform.CrearBackup(ctx, b.db, b.dbPath, dir); err != nil {
		return fmt.Errorf("creando backup de seguridad antes de restaurar: %w", err)
	}
	if err := volcarWAL(ctx, b.db); err != nil {
		return err
	}
	if err := b.db.Close(); err != nil {
		return fmt.Errorf("cerrando la base de datos: %w", err)
	}
	if err := platform.SustituirBD(b.dbPath, tmp); err != nil {
		b.logger.Error("no se pudo reemplazar la base de datos", "err", err)
		return domain.Conflictf("No se pudo reemplazar la base de datos. Tus datos no han cambiado: cierra y vuelve a abrir la aplicación.")
	}
	platform.AplicarRetencion(dir, b.dbPath, backupsARetener)
	b.logger.Warn("base de datos restaurada desde backup; es necesario reiniciar la aplicación",
		"backup", nombre)
	return nil
}

// prepararCopia deja la copia del backup lista para ser la BD de este negocio:
// la migra al esquema actual y comprueba su identidad. Un backup anterior a la
// migración 00005 no tiene negocio_id; se acepta y se le pone el de esta BD
// (si no, al reiniciar recibiría uno nuevo y perdería de vista sus backups).
func (b *backupManager) prepararCopia(ctx context.Context, path string) (err error) {
	db, err := sqlite.Open(path)
	if err != nil {
		return fmt.Errorf("abriendo la copia del backup: %w", err)
	}
	defer func() {
		if cerr := db.Close(); err == nil && cerr != nil {
			err = fmt.Errorf("cerrando la copia del backup: %w", cerr)
		}
	}()

	// Sin esto, Migrate convertiría cualquier .db ajeno en una BD vacía válida.
	var n int
	if err := db.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'productos'`).Scan(&n); err != nil {
		return fmt.Errorf("leyendo la copia del backup: %w", err)
	}
	if n == 0 {
		return domain.Invalid("backup", "El archivo no es un backup de Control IPV.")
	}
	if err := sqlite.Migrate(ctx, db, b.logger); err != nil {
		return fmt.Errorf("migrando la copia del backup: %w", err)
	}

	repo := sqlite.NewStore(db).Configuracion()
	if err := repo.AsignarNegocioID(ctx, b.negocioID); err != nil {
		return fmt.Errorf("identificando la copia del backup: %w", err)
	}
	cfg, err := repo.Obtener(ctx)
	if err != nil {
		return fmt.Errorf("leyendo la copia del backup: %w", err)
	}
	if cfg.NegocioID != b.negocioID {
		return domain.Conflictf("Este backup es de otro negocio y no se puede restaurar aquí.")
	}

	// La carpeta de backups es un ajuste de esta máquina, no un dato del
	// backup: si volviera a la de entonces, el backup de seguridad que se crea
	// al restaurar dejaría de aparecer en la lista.
	actual, err := b.cfgSvc.Obtener(ctx)
	if err != nil {
		return err
	}
	cfg.BackupDir = actual.BackupDir
	if err := repo.Guardar(ctx, cfg); err != nil {
		return fmt.Errorf("conservando la carpeta de backups: %w", err)
	}
	return volcarWAL(ctx, db)
}

// volcarWAL pasa al fichero principal todo lo que quede en el WAL, para poder
// mover o reemplazar ese fichero solo. Falla si otro proceso usa la BD.
func volcarWAL(ctx context.Context, db *sql.DB) error {
	var ocupado, paginas, volcadas int
	if err := db.QueryRowContext(ctx, "PRAGMA wal_checkpoint(TRUNCATE)").Scan(&ocupado, &paginas, &volcadas); err != nil {
		return fmt.Errorf("volcando el WAL: %w", err)
	}
	if ocupado != 0 {
		return domain.Conflictf("Otro programa está usando la base de datos. Ciérralo y vuelve a intentarlo.")
	}
	return nil
}
