package platform

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// Mudanza anota en el registro un cambio de carpeta a medias. Se guarda antes de
// mover nada, para poder terminarlo si el proceso se corta.
type Mudanza struct {
	De string `json:"de"`
	A  string `json:"a"`
}

// BloquearDataDir impide que dos procesos ordenen a la vez la misma carpeta de
// datos. Devuelve false si otro la está usando. El bloqueo lo mantiene SQLite y
// el sistema operativo lo suelta aunque el proceso muera.
func BloquearDataDir(dataDir string) (soltar func(), ok bool) {
	db, err := sql.Open("sqlite", "file:"+filepath.Join(dataDir, "en-uso.lock"))
	if err != nil {
		return nil, false
	}
	db.SetMaxOpenConns(1)
	if _, err := db.Exec("BEGIN EXCLUSIVE"); err != nil {
		_ = db.Close()
		return nil, false
	}
	return func() { _ = db.Close() }, true
}

// OrdenarCarpetas deja cada negocio en negocios/<nombre>/, para que se
// reconozcan al mirar la carpeta de datos. Mueve la BD suelta en la raíz (donde
// la guardaban las versiones anteriores) y las carpetas cuyo nombre ya no
// corresponde al del negocio.
//
// Hay que llamarla con el datadir bloqueado y sin ninguna BD abierta. Un negocio
// que no se pueda mover se queda donde está y sigue funcionando.
func OrdenarCarpetas(ctx context.Context, dataDir string, r RegistroNegocios, logger *slog.Logger) RegistroNegocios {
	r = r.Clonar()
	if m := r.Mudanza; m != nil {
		r.Mudanza = nil
		if i := r.Buscar(m.De); i >= 0 && r.Buscar(m.A) < 0 && negocioIDRe.MatchString(m.A) &&
			!fileExists(RutaDBNegocio(dataDir, m.De)) && fileExists(RutaDBNegocio(dataDir, m.A)) {
			if m.De == NegocioPrincipal {
				moverAcompanantes(dataDir, m.A, logger)
			}
			r.renombrar(i, m.A)
		}
	}
	for i := range r.Negocios {
		n := r.Negocios[i]
		origen := RutaDBNegocio(dataDir, n.ID)
		if !fileExists(origen) {
			continue
		}
		if n.Nombre == "" {
			n.Nombre = leerNombreNegocio(origen)
			r.Negocios[i].Nombre = n.Nombre
		}
		if n.ID != NegocioPrincipal && (n.Nombre == "" || correspondeA(n.ID, n.Nombre)) {
			continue
		}
		id := IDLibre(dataDir, n.Nombre, r)
		r.Mudanza = &Mudanza{De: n.ID, A: id}
		if err := GuardarRegistro(dataDir, r); err != nil {
			logger.Warn("no se ordenan las carpetas de negocios: no se puede guardar el registro", "err", err)
			r.Mudanza = nil
			return r
		}
		err := mover(ctx, dataDir, n.ID, id)
		r.Mudanza = nil
		if err != nil {
			logger.Warn("no se pudo mover el negocio a su carpeta; sigue donde estaba", "negocio", n.ID, "err", err)
			continue
		}
		if n.ID == NegocioPrincipal {
			moverAcompanantes(dataDir, id, logger)
		}
		r.renombrar(i, id)
		logger.Info("negocio movido a su carpeta", "nombre", n.Nombre, "de", n.ID, "a", id)
	}
	return r
}

// renombrar cambia el id de un negocio. r debe ser una copia propia (Clonar).
func (r *RegistroNegocios) renombrar(i int, id string) {
	if r.Ultimo == r.Negocios[i].ID {
		r.Ultimo = id
	}
	r.Negocios[i].ID = id
}

// mover cambia de sitio la BD de un negocio. O se completa o no cambia nada.
func mover(ctx context.Context, dataDir, de, a string) error {
	origen, destino := RutaDBNegocio(dataDir, de), RutaDBNegocio(dataDir, a)
	if err := reposarBD(ctx, origen); err != nil {
		return err
	}
	if de != NegocioPrincipal {
		return os.Rename(filepath.Dir(origen), filepath.Dir(destino))
	}
	if err := os.MkdirAll(filepath.Join(dataDir, negociosDir), 0o755); err != nil {
		return err
	}
	// Mkdir y no MkdirAll: si la carpeta ya existe, es de otro negocio.
	if err := os.Mkdir(filepath.Dir(destino), 0o755); err != nil {
		return err
	}
	if err := os.Rename(origen, destino); err != nil {
		_ = os.Remove(filepath.Dir(destino))
		return err
	}
	return nil
}

// reposarBD deja la BD en un solo fichero, sin -wal ni -shm, para poder moverla.
// SQLite solo permite salir del modo WAL si nadie más la tiene abierta, así que
// falla si la usa otro proceso.
func reposarBD(ctx context.Context, ruta string) error {
	db, err := sql.Open("sqlite", "file:"+ruta+"?mode=rw")
	if err != nil {
		return err
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	var modo string
	if err := db.QueryRowContext(ctx, "PRAGMA journal_mode=DELETE").Scan(&modo); err != nil {
		return fmt.Errorf("preparando %q para moverla: %w", ruta, err)
	}
	if modo != "delete" {
		return fmt.Errorf("%q está en uso", ruta)
	}
	return nil
}

// moverAcompanantes lleva junto a la BD que estaba en la raíz sus backups y los
// ficheros de la importación desde Python. Se puede repetir. Lo que no se pueda
// mover se queda en la raíz, sin afectar a los datos.
func moverAcompanantes(dataDir, id string, logger *slog.Logger) {
	raiz, destino := RutaDBNegocio(dataDir, NegocioPrincipal), RutaDBNegocio(dataDir, id)
	avisar := func(err error) {
		if err != nil {
			logger.Warn("quedó un fichero sin mover en la carpeta de datos", "err", err)
		}
	}
	for _, sufijo := range []string{".pre-go.bak", ".imported-from.txt"} {
		if fileExists(raiz + sufijo) {
			avisar(os.Rename(raiz+sufijo, destino+sufijo))
		}
	}
	dirDe, dirA := filepath.Join(dataDir, "backups"), filepath.Join(filepath.Dir(destino), "backups")
	backups, err := ListarBackups(dirDe, raiz)
	if err != nil || len(backups) == 0 {
		avisar(err)
		return
	}
	if err := os.MkdirAll(dirA, 0o755); err != nil {
		avisar(err)
		return
	}
	for _, b := range backups {
		avisar(os.Rename(filepath.Join(dirDe, b.Nombre), filepath.Join(dirA, b.Nombre)))
	}
	_ = os.Remove(dirDe) // solo lo consigue si quedó vacía
}

var (
	sinAcentos = strings.NewReplacer("á", "a", "à", "a", "ä", "a", "â", "a", "ã", "a", "é", "e", "è", "e", "ë", "e", "ê", "e",
		"í", "i", "ì", "i", "ï", "i", "î", "i", "ó", "o", "ò", "o", "ö", "o", "ô", "o", "õ", "o", "ú", "u", "ù", "u", "ü", "u",
		"û", "u", "ñ", "n", "ç", "c")
	noCarpetaRe = regexp.MustCompile(`[^a-z0-9]+`)
	// Windows no admite carpetas con estos nombres; "principal" es NegocioPrincipal.
	reservadoRe = regexp.MustCompile(`^(con|prn|aux|nul|com[0-9]|lpt[0-9]|principal)$`)
	sufijoRe    = regexp.MustCompile(`^-[0-9]+$`)
)

// nombreCarpeta convierte el nombre de un negocio en uno válido para una carpeta
// en cualquier sistema: "Café Ñandú" -> "cafe-nandu".
func nombreCarpeta(nombre string) string {
	s := noCarpetaRe.ReplaceAllString(sinAcentos.Replace(strings.ToLower(nombre)), "-")
	s = strings.Trim(s, "-")
	if len(s) > 60 {
		s = strings.Trim(s[:60], "-")
	}
	if s == "" {
		return "negocio"
	}
	if reservadoRe.MatchString(s) {
		return "negocio-" + s
	}
	return s
}

// correspondeA indica si la carpeta id ya es la de un negocio con ese nombre.
func correspondeA(id, nombre string) bool {
	resto, ok := strings.CutPrefix(id, nombreCarpeta(nombre))
	return ok && (resto == "" || sufijoRe.MatchString(resto))
}

// IDLibre devuelve un id (el nombre de su carpeta) para un negocio: ni está en el
// registro ni existe en disco, donde puede quedar la de uno quitado de la lista.
func IDLibre(dataDir, nombre string, r RegistroNegocios) string {
	base := nombreCarpeta(nombre)
	id := base
	for n := 2; ; n++ {
		_, err := os.Lstat(filepath.Join(dataDir, negociosDir, id))
		if os.IsNotExist(err) && r.Buscar(id) < 0 {
			return id
		}
		id = fmt.Sprintf("%s-%d", base, n)
	}
}
