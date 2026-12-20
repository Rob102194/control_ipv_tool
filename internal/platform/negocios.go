package platform

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"slices"
)

// NegocioPrincipal es el id, en el registro, del negocio cuya BD es
// <datadir>/inventario.db: la de una instalación recién estrenada o de una
// versión anterior. Es provisional: OrdenarCarpetas lo lleva en el siguiente
// arranque a negocios/<nombre>/, como a los demás.
const NegocioPrincipal = "principal"

const (
	registroNombre = "negocios.json"
	negociosDir    = "negocios"
	dbNombre       = "inventario.db"
)

// Negocio es una entrada del registro. El nombre es una copia del que guarda
// su BD, para poder listar los negocios sin abrirlas todas.
type Negocio struct {
	ID     string `json:"id"`
	Nombre string `json:"nombre"`
}

// Visible devuelve el nombre para los mensajes al usuario.
func (n Negocio) Visible() string {
	if n.Nombre == "" {
		return "Negocio sin nombre"
	}
	return n.Nombre
}

// RegistroNegocios es el contenido de <datadir>/negocios.json. La ruta de cada
// BD no se guarda: se deduce del id (RutaDB), así que el datadir se puede mover
// entero y un fichero manipulado no puede apuntar fuera de él.
type RegistroNegocios struct {
	// Ultimo es el id del último negocio abierto.
	Ultimo   string    `json:"ultimo"`
	Negocios []Negocio `json:"negocios"`
	// Mudanza, si no es nil, es un cambio de carpeta que quedó a medias.
	Mudanza *Mudanza `json:"mudanza,omitempty"`
}

// negocioIDRe evita que un id se use para salir de la carpeta de negocios.
var negocioIDRe = regexp.MustCompile(`^[A-Za-z0-9-]+$`)

// RutaDBNegocio devuelve la ruta de la BD de un negocio.
func RutaDBNegocio(dataDir, id string) string {
	if id == NegocioPrincipal {
		return filepath.Join(dataDir, dbNombre)
	}
	return filepath.Join(dataDir, negociosDir, id, dbNombre)
}

// Buscar devuelve la posición de un negocio en la lista, o -1.
func (r RegistroNegocios) Buscar(id string) int {
	return slices.IndexFunc(r.Negocios, func(n Negocio) bool { return n.ID == id })
}

// Clonar devuelve una copia que se puede modificar sin afectar al original.
func (r RegistroNegocios) Clonar() RegistroNegocios {
	r.Negocios = slices.Clone(r.Negocios)
	return r
}

// CargarRegistro lee el registro de negocios. Si no existe (instalación nueva o
// anterior a esta función) o está dañado, lo reconstruye con las BD que haya en
// disco: los datos están en ellas, el registro solo es un índice. Un registro
// dañado se aparta con extensión .danado.
func CargarRegistro(dataDir string, logger *slog.Logger) (RegistroNegocios, error) {
	ruta := filepath.Join(dataDir, registroNombre)
	b, err := os.ReadFile(ruta)
	if errors.Is(err, os.ErrNotExist) {
		return reconstruirRegistro(dataDir)
	}
	if err != nil {
		return RegistroNegocios{}, fmt.Errorf("leyendo %q: %w", ruta, err)
	}
	var r RegistroNegocios
	err = json.Unmarshal(b, &r)
	if err == nil && len(r.Negocios) == 0 {
		// Nunca se guarda así: aceptarlo ocultaría los negocios que haya en disco.
		err = errors.New("no contiene ningún negocio")
	}
	if err != nil {
		logger.Warn("registro de negocios dañado; se reconstruye", "ruta", ruta, "err", err)
		if err := os.Rename(ruta, ruta+".danado"); err != nil {
			logger.Warn("no se pudo apartar el registro dañado", "err", err)
		}
		return reconstruirRegistro(dataDir)
	}
	return r.sanear(dataDir), nil
}

// sanear descarta entradas repetidas o con id inválido y garantiza que haya algún
// negocio y que Ultimo exista. El principal está si su BD está en la raíz (también
// si alguien la acaba de copiar ahí) o si no queda ninguna otra en disco: entonces
// se estrena, para que la app pueda abrirse.
func (r RegistroNegocios) sanear(dataDir string) RegistroNegocios {
	limpio := RegistroNegocios{Ultimo: r.Ultimo, Mudanza: r.Mudanza}
	for _, n := range r.Negocios {
		if negocioIDRe.MatchString(n.ID) && limpio.Buscar(n.ID) < 0 {
			limpio.Negocios = append(limpio.Negocios, n)
		}
	}
	otra := slices.ContainsFunc(limpio.Negocios, func(n Negocio) bool {
		return n.ID != NegocioPrincipal && fileExists(RutaDBNegocio(dataDir, n.ID))
	})
	hace := !otra || fileExists(RutaDBNegocio(dataDir, NegocioPrincipal))
	if i := limpio.Buscar(NegocioPrincipal); i < 0 && hace {
		limpio.Negocios = slices.Insert(limpio.Negocios, 0, Negocio{ID: NegocioPrincipal})
	} else if i >= 0 && !hace && limpio.Mudanza == nil {
		limpio.Negocios = slices.Delete(limpio.Negocios, i, i+1)
	}
	if limpio.Buscar(limpio.Ultimo) < 0 {
		limpio.Ultimo = limpio.Negocios[0].ID
	}
	return limpio
}

func reconstruirRegistro(dataDir string) (RegistroNegocios, error) {
	var r RegistroNegocios
	if ruta := RutaDBNegocio(dataDir, NegocioPrincipal); fileExists(ruta) {
		r.Negocios = append(r.Negocios, Negocio{ID: NegocioPrincipal, Nombre: leerNombreNegocio(ruta)})
	}
	entradas, err := os.ReadDir(filepath.Join(dataDir, negociosDir))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return RegistroNegocios{}, fmt.Errorf("buscando negocios en disco: %w", err)
	}
	for _, e := range entradas {
		ruta := RutaDBNegocio(dataDir, e.Name())
		if e.IsDir() && fileExists(ruta) {
			r.Negocios = append(r.Negocios, Negocio{ID: e.Name(), Nombre: leerNombreNegocio(ruta)})
		}
	}
	return r.sanear(dataDir), nil
}

// leerNombreNegocio lee el nombre guardado en una BD sin modificarla. Devuelve
// "" si no se puede (no existe, o es anterior a la tabla configuracion): solo
// sirve para la lista, y se actualiza al abrir el negocio.
func leerNombreNegocio(dbPath string) string {
	if !fileExists(dbPath) {
		return ""
	}
	db, err := sql.Open("sqlite", "file:"+dbPath+"?mode=ro")
	if err != nil {
		return ""
	}
	defer db.Close()
	var nombre string
	_ = db.QueryRow("SELECT nombre_negocio FROM configuracion WHERE id = 1").Scan(&nombre)
	return nombre
}

// GuardarRegistro escribe el registro de forma atómica: un corte a mitad deja
// el anterior intacto. Si no hay cambios no toca el fichero: al lanzar la app por
// segunda vez, ese proceso llega hasta aquí antes de ceder el paso a la ventana
// ya abierta.
func GuardarRegistro(dataDir string, r RegistroNegocios) error {
	b, err := json.MarshalIndent(r, "", "  ")
	if err != nil {
		return err
	}
	if previo, err := os.ReadFile(filepath.Join(dataDir, registroNombre)); err == nil && bytes.Equal(previo, b) {
		return nil
	}
	f, err := os.CreateTemp(dataDir, registroNombre+".*.tmp")
	if err != nil {
		return fmt.Errorf("guardando el registro de negocios: %w", err)
	}
	tmp := f.Name()
	defer os.Remove(tmp) // sin efecto si el renombrado se completó
	_, err = f.Write(b)
	if err == nil {
		err = f.Sync()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(tmp, filepath.Join(dataDir, registroNombre))
	}
	if err != nil {
		return fmt.Errorf("guardando el registro de negocios: %w", err)
	}
	return nil
}
