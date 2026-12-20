package platform

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// BackupInfo describe un backup de la base de datos ya creado en disco.
type BackupInfo struct {
	Nombre      string
	CreadoEn    time.Time
	TamanoBytes int64
}

const backupTimestampLayout = "20060102_150405"

// prefijoBackup es la parte del nombre anterior a la fecha: el nombre del
// fichero de la BD sin extensión.
func prefijoBackup(dbPath string) string {
	base := filepath.Base(dbPath)
	if p := strings.TrimSuffix(base, filepath.Ext(base)); p != "" {
		return p
	}
	return "inventario"
}

// fechaDeBackup extrae la fecha de un nombre "<prefijo>_AAAAMMDD_HHMMSS.db" y
// dice si el nombre es exactamente de los que CrearBackup genera para dbPath.
// Es lo que impide listar, restaurar o BORRAR (retención) cualquier otro .db
// que el usuario tenga en la carpeta, y de paso path traversal.
func fechaDeBackup(dbPath, nombre string) (time.Time, bool) {
	resto, ok := strings.CutPrefix(nombre, prefijoBackup(dbPath)+"_")
	if !ok {
		return time.Time{}, false
	}
	resto, ok = strings.CutSuffix(resto, ".db")
	if !ok || len(resto) != len(backupTimestampLayout) {
		return time.Time{}, false
	}
	t, err := time.ParseInLocation(backupTimestampLayout, resto, time.Local)
	return t, err == nil
}

// ResolverDirectorioBackups decide el directorio efectivo de backups: el
// override del usuario (configuración del negocio) si no está vacío, o
// <dirBD>/backups por defecto. Dentro del override usa una subcarpeta por
// negocio, para que varios puedan compartir carpeta (p. ej. la misma de Drive)
// sin ver ni borrar los backups de los demás. En ambos casos lo crea si no
// existe y comprueba que se pueda escribir de verdad — para fallar con un
// mensaje claro en el momento de usarlo (crear/listar/restaurar), no a mitad
// de un backup ya empezado.
func ResolverDirectorioBackups(dirBD, override, negocioID string) (string, error) {
	dir := strings.TrimSpace(override)
	if dir == "" {
		dir = filepath.Join(dirBD, "backups")
	} else {
		if negocioID == "" {
			return "", fmt.Errorf("la base de datos no tiene identificador de negocio")
		}
		dir = filepath.Join(dir, negocioID)
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", fmt.Errorf("creando el directorio de backups %q: %w", dir, err)
	}
	if !DirIsWritable(dir) {
		return "", fmt.Errorf("no se puede escribir en el directorio de backups %q", dir)
	}
	return dir, nil
}

// CrearBackup saca una copia limpia de la BD a un fichero nuevo y timestamped
// dentro de destDir, usando VACUUM INTO (ver legacydb.go: válido incluso en
// modo WAL con escrituras recientes sin checkpoint, produce un único fichero
// sin los -wal/-shm sueltos). Escribe primero a un nombre temporal y renombra
// al final (atómico): un backup a medio escribir nunca aparece listado como
// si estuviera completo.
func CrearBackup(ctx context.Context, db *sql.DB, dbPath, destDir string) (BackupInfo, error) {
	if err := os.MkdirAll(destDir, 0o755); err != nil {
		return BackupInfo{}, fmt.Errorf("creando el directorio de backups %q: %w", destDir, err)
	}
	// El nombre solo tiene precisión de segundos: si ya está ocupado se avanza
	// al siguiente libre, para no sobrescribir nunca un backup existente.
	ahora := time.Now().Truncate(time.Second)
	var nombre, destino string
	for {
		nombre = fmt.Sprintf("%s_%s.db", prefijoBackup(dbPath), ahora.Format(backupTimestampLayout))
		destino = filepath.Join(destDir, nombre)
		if !fileExists(destino) {
			break
		}
		ahora = ahora.Add(time.Second)
	}
	tmp := destino + ".tmp"
	_ = os.Remove(tmp)

	if _, err := db.ExecContext(ctx, "VACUUM INTO ?", tmp); err != nil {
		_ = os.Remove(tmp)
		return BackupInfo{}, fmt.Errorf("generando el backup: %w", err)
	}
	if err := os.Rename(tmp, destino); err != nil {
		_ = os.Remove(tmp)
		return BackupInfo{}, fmt.Errorf("finalizando el backup: %w", err)
	}
	fi, err := os.Stat(destino)
	if err != nil {
		return BackupInfo{}, fmt.Errorf("leyendo el backup recién creado: %w", err)
	}
	return BackupInfo{Nombre: nombre, CreadoEn: ahora, TamanoBytes: fi.Size()}, nil
}

// ListarBackups lista los backups de dbPath en destDir, más reciente primero.
// La fecha sale del nombre y no del mtime, que cambia al copiar el fichero o
// al sincronizarlo con la nube y haría que la retención borrase los que no son.
// Un directorio que aún no existe se trata como "sin backups todavía", no
// como error.
func ListarBackups(destDir, dbPath string) ([]BackupInfo, error) {
	entradas, err := os.ReadDir(destDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	var out []BackupInfo
	for _, e := range entradas {
		creado, ok := fechaDeBackup(dbPath, e.Name())
		if e.IsDir() || !ok {
			continue
		}
		fi, err := e.Info()
		if err != nil {
			continue
		}
		out = append(out, BackupInfo{Nombre: e.Name(), CreadoEn: creado, TamanoBytes: fi.Size()})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreadoEn.After(out[j].CreadoEn) })
	return out, nil
}

// AplicarRetencion borra los backups más viejos de destDir, conservando como
// mucho `mantener` (los más recientes). No devuelve error: una falla aislada
// borrando un fichero viejo no debe tumbar el "crear backup" que la provocó.
func AplicarRetencion(destDir, dbPath string, mantener int) {
	backups, err := ListarBackups(destDir, dbPath)
	if err != nil || len(backups) <= mantener {
		return
	}
	for _, b := range backups[mantener:] {
		_ = os.Remove(filepath.Join(destDir, b.Nombre))
	}
}

// RutaBackup valida `nombre` (debe caer exactamente en el patrón que
// CrearBackup genera, sin separadores de ruta) y devuelve su ruta completa
// dentro de destDir, comprobando que el fichero exista.
func RutaBackup(destDir, dbPath, nombre string) (string, error) {
	if _, ok := fechaDeBackup(dbPath, nombre); !ok {
		return "", fmt.Errorf("nombre de backup inválido: %q", nombre)
	}
	ruta := filepath.Join(destDir, nombre)
	if _, err := os.Stat(ruta); err != nil {
		return "", err
	}
	return ruta, nil
}

// CopiarVerificado copia un backup a destino y comprueba que la copia sea una
// BD SQLite íntegra. Se verifica la copia, no el original: así también se
// detecta una copia incompleta (disco lleno, carpeta de nube desconectada).
func CopiarVerificado(ctx context.Context, backupPath, destino string) error {
	if err := copyFile(backupPath, destino); err != nil {
		return fmt.Errorf("copiando el backup: %w", err)
	}
	db, err := sql.Open("sqlite", destino)
	if err != nil {
		return fmt.Errorf("abriendo la copia del backup: %w", err)
	}
	defer db.Close()
	var res string
	if err := db.QueryRowContext(ctx, "PRAGMA integrity_check(1)").Scan(&res); err != nil {
		return fmt.Errorf("comprobando el backup: %w", err)
	}
	if res != "ok" {
		return fmt.Errorf("el backup está dañado: %s", res)
	}
	return nil
}

// SustituirBD pone nuevaPath en el lugar de dbPath con un renombrado: o se
// completa o la BD original queda como estaba. Ambas rutas deben estar en la
// misma carpeta. El llamador debe haber volcado el WAL (checkpoint) y cerrado
// toda conexión a las dos: aquí se borran los -wal/-shm residuales para que no
// se repliquen contra la BD nueva, y eso perdería datos si hubiera pendientes.
func SustituirBD(dbPath, nuevaPath string) error {
	for _, sufijo := range []string{"-wal", "-shm"} {
		if err := os.Remove(dbPath + sufijo); err != nil && !os.IsNotExist(err) {
			return fmt.Errorf("retirando %q: %w", dbPath+sufijo, err)
		}
	}
	if err := os.Rename(nuevaPath, dbPath); err != nil {
		return fmt.Errorf("reemplazando la base de datos: %w", err)
	}
	return nil
}
