package appboot

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
	"github.com/Rob102194/control_ipv_tool/internal/platform"
)

// esperaCambio es cuánto se espera a las peticiones en curso antes de desistir
// de cambiar de negocio.
const esperaCambio = 10 * time.Second

// rutaNegocios es el prefijo de la API que gestiona los negocios.
const rutaNegocios = "/api/negocios"

// GestorNegocios mantiene abierto un negocio (una App, con su propia BD) y
// permite cambiar a otro sin reiniciar el proceso. Es el http.Handler que se
// sirve: cada petición va a la App del negocio activo.
type GestorNegocios struct {
	dataDir string
	cfg     platform.Config
	logger  *slog.Logger
	opts    Options
	espera  time.Duration

	// ops serializa crear, activar, quitar y cerrar, que pueden tardar.
	ops sync.Mutex
	// mu protege reg y aviso, solo durante momentos breves: lo usan peticiones
	// que Activar está esperando. Si hacen falta los dos, ops va primero.
	mu    sync.Mutex
	reg   platform.RegistroNegocios
	aviso string

	// soltar libera la carpeta de datos (nil: la tiene otra ventana).
	soltar func()

	// abierto solo se cambia con la puerta cerrada.
	abierto atomic.Pointer[negocioAbierto]
	puerta  puerta
}

// negocioAbierto une la App con su id para que nunca se lean descoordinados.
type negocioAbierto struct {
	id  string
	app *App
}

// NuevoGestor ordena las carpetas de los negocios y abre el último usado. Si no
// se puede abrir, prueba con los demás y lo cuenta en Aviso, para no dejar al
// usuario sin poder entrar.
func NuevoGestor(cfg platform.Config, logger *slog.Logger, opts Options) (_ *GestorNegocios, err error) {
	if cfg.DBPath != "" {
		return nil, errors.New("con CONTROL_IPV_DB_PATH la base de datos es fija y no se puede cambiar de negocio")
	}
	dataDir, err := platform.EnsureDataDir(cfg.DataDir)
	if err != nil {
		return nil, err
	}
	// Al lanzar la app por segunda vez, ese proceso pasa por aquí antes de ceder el
	// paso a la ventana ya abierta: sin el bloqueo le movería las carpetas.
	soltar, bloqueado := platform.BloquearDataDir(dataDir)
	defer func() {
		if err != nil && soltar != nil {
			soltar()
		}
	}()
	reg, err := platform.CargarRegistro(dataDir, logger)
	if err != nil {
		return nil, err
	}
	if bloqueado {
		reg = platform.OrdenarCarpetas(context.Background(), dataDir, reg, logger)
	}
	g := &GestorNegocios{dataDir: dataDir, cfg: cfg, logger: logger, opts: opts, espera: esperaCambio, reg: reg, soltar: soltar}

	id := reg.Ultimo
	app, err := g.abrir(id)
	if err != nil {
		logger.Error("no se pudo abrir el último negocio", "negocio", id, "err", err)
		for _, n := range reg.Negocios {
			if n.ID == reg.Ultimo {
				continue
			}
			otra, oerr := g.abrir(n.ID)
			if oerr != nil {
				logger.Error("no se pudo abrir el negocio", "negocio", n.ID, "err", oerr)
				continue
			}
			g.aviso = fmt.Sprintf("No se pudo abrir «%s». Se abrió «%s».", reg.Negocios[reg.Buscar(id)].Visible(), n.Visible())
			id, app, err = n.ID, otra, nil
			break
		}
	}
	if err != nil {
		return nil, err
	}
	g.abierto.Store(&negocioAbierto{id: id, app: app})

	// reg.Ultimo no se toca aunque se haya abierto otro: si el fallo era
	// pasajero, el próximo arranque vuelve al negocio de siempre.
	g.sincronizarNombre(context.Background())
	if err := platform.GuardarRegistro(dataDir, g.reg); err != nil {
		logger.Warn("no se pudo guardar el registro de negocios", "err", err)
	}
	return g, nil
}

// abrir construye la App de un negocio ya existente.
func (g *GestorNegocios) abrir(id string) (*App, error) {
	ruta := platform.RutaDBNegocio(g.dataDir, id)
	if id != platform.NegocioPrincipal || g.reg.Mudanza != nil {
		// sqlite crearía una BD vacía y parecería que se perdieron los datos. El
		// principal sí puede estrenarse, salvo que otra ventana lo esté moviendo.
		if _, err := os.Stat(ruta); err != nil {
			return nil, fmt.Errorf("base de datos del negocio %s: %w", id, err)
		}
	}
	return g.construir(id, ruta)
}

func (g *GestorNegocios) construir(id, ruta string) (*App, error) {
	cfg, opts := g.cfg, g.opts
	cfg.DataDir, cfg.DBPath = g.dataDir, ruta
	opts.Negocios = g
	if id != platform.NegocioPrincipal {
		opts.SinImportarLegado = true
	}
	return NewWithOptions(cfg, g.logger, opts)
}

// sincronizarNombre copia al registro en memoria el nombre del negocio activo.
// Solo se puede renombrar el activo, así que basta con hacerlo al abrirlo, al
// renombrarlo y antes de usar el registro. Requiere mu.
func (g *GestorNegocios) sincronizarNombre(ctx context.Context) {
	activo := g.abierto.Load()
	c, err := activo.app.Services.Configuracion.Obtener(ctx)
	if err != nil {
		g.logger.Warn("no se pudo leer el nombre del negocio activo", "err", err)
		return
	}
	g.reg.Negocios[g.reg.Buscar(activo.id)].Nombre = c.NombreNegocio
}

// Listar devuelve los negocios y el id del activo.
func (g *GestorNegocios) Listar(ctx context.Context) ([]platform.Negocio, string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.sincronizarNombre(ctx)
	return g.reg.Clonar().Negocios, g.abierto.Load().id
}

// Aviso devuelve el problema ocurrido al arrancar, o "".
func (g *GestorNegocios) Aviso() string {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.aviso
}

// DataDir es la carpeta de datos que contiene todos los negocios.
func (g *GestorNegocios) DataDir() string { return g.dataDir }

// Activa devuelve la App del negocio abierto. No debe guardarse: deja de valer
// al cambiar de negocio.
func (g *GestorNegocios) Activa() *App { return g.abierto.Load().app }

// ValidarNombre comprueba que el negocio activo se pueda llamar así: dos con el
// mismo nombre no se distinguirían en el selector.
func (g *GestorNegocios) ValidarNombre(_ context.Context, nombre string) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.nombreLibre(nombre, g.abierto.Load().id)
}

// nombreLibre requiere mu. exceptoID es el negocio que lleva ese nombre, o "".
func (g *GestorNegocios) nombreLibre(nombre, exceptoID string) error {
	nombre = strings.TrimSpace(nombre)
	for _, n := range g.reg.Negocios {
		if nombre != "" && n.ID != exceptoID && strings.EqualFold(n.Nombre, nombre) {
			return domain.Conflictf("Ya existe un negocio llamado «%s».", n.Nombre)
		}
	}
	return nil
}

// NombreCambiado se llama después de renombrar el negocio activo. El nombre ya
// está guardado en su BD: si falla la copia del registro, se corregirá sola.
func (g *GestorNegocios) NombreCambiado(ctx context.Context) {
	g.mu.Lock()
	g.sincronizarNombre(ctx)
	if err := platform.GuardarRegistro(g.dataDir, g.reg); err != nil {
		g.logger.Warn("no se pudo guardar el registro de negocios", "err", err)
	}
	g.mu.Unlock()
	g.avisarCambio()
}

// NombreActivo devuelve el nombre del negocio abierto, o "" si no tiene.
func (g *GestorNegocios) NombreActivo() string {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.reg.Negocios[g.reg.Buscar(g.abierto.Load().id)].Nombre
}

func (g *GestorNegocios) avisarCambio() {
	if g.opts.AlCambiarNegocio != nil {
		g.opts.AlCambiarNegocio(g.NombreActivo())
	}
}

// Crear añade un negocio vacío, sin cambiar a él.
func (g *GestorNegocios) Crear(ctx context.Context, nombre string) (platform.Negocio, error) {
	g.ops.Lock()
	defer g.ops.Unlock()

	nombre = strings.TrimSpace(nombre)
	if nombre == "" {
		return platform.Negocio{}, domain.Invalid("nombre", "El nombre del negocio es obligatorio.")
	}
	if err := (domain.Configuracion{NombreNegocio: nombre}).Validar(); err != nil {
		return platform.Negocio{}, err
	}
	g.mu.Lock()
	g.sincronizarNombre(ctx)
	err := g.nombreLibre(nombre, "")
	reg := g.reg.Clonar()
	g.mu.Unlock()
	if err != nil {
		return platform.Negocio{}, err
	}

	n := platform.Negocio{ID: platform.IDLibre(g.dataDir, nombre, reg), Nombre: nombre}
	ruta := platform.RutaDBNegocio(g.dataDir, n.ID)
	if err := os.MkdirAll(filepath.Dir(filepath.Dir(ruta)), 0o755); err != nil {
		return platform.Negocio{}, fmt.Errorf("creando la carpeta de negocios: %w", err)
	}
	// Mkdir falla si ya existe: más abajo se borra si algo sale mal.
	if err := os.Mkdir(filepath.Dir(ruta), 0o755); err != nil {
		return platform.Negocio{}, fmt.Errorf("creando la carpeta del negocio: %w", err)
	}
	err = g.inicializar(ctx, n, ruta)
	if err == nil {
		err = g.modificar(func(r *platform.RegistroNegocios) { r.Negocios = append(r.Negocios, n) })
	}
	if err != nil {
		// La carpeta es de este intento (recién creada): no hay datos.
		if rerr := os.RemoveAll(filepath.Dir(ruta)); rerr != nil {
			g.logger.Warn("no se pudo limpiar el negocio a medio crear", "err", rerr)
		}
		return platform.Negocio{}, err
	}
	return n, nil
}

func (g *GestorNegocios) inicializar(ctx context.Context, n platform.Negocio, ruta string) error {
	app, err := g.construir(n.ID, ruta)
	if err != nil {
		return err
	}
	_, err = app.Services.Configuracion.Actualizar(ctx, &n.Nombre, nil)
	if cerr := app.Close(); err == nil {
		err = cerr
	}
	return err
}

// Activar cambia al negocio indicado. La BD nueva se abre y se migra antes de
// tocar nada: si algo falla, sigue abierto el anterior.
//
// No se puede llamar desde una petición contada por la puerta, porque se
// esperaría a sí misma (ver ServeHTTP).
func (g *GestorNegocios) Activar(ctx context.Context, id string) error {
	if err := g.activar(ctx, id); err != nil {
		return err
	}
	// Sin candados: la ventana puede hacer esperar a quien cambia su título.
	g.avisarCambio()
	return nil
}

func (g *GestorNegocios) activar(ctx context.Context, id string) error {
	g.ops.Lock()
	defer g.ops.Unlock()

	n, ok := g.buscar(id)
	if !ok {
		return domain.NotFoundf("No se encontró el negocio.")
	}
	if id == g.abierto.Load().id {
		return nil
	}
	nueva, err := g.abrir(id)
	if err != nil {
		g.logger.Error("no se pudo abrir el negocio", "negocio", id, "err", err)
		return domain.Conflictf("No se pudo abrir «%s». Sigues en el negocio anterior.", n.Visible())
	}
	if err := g.cambiarA(ctx, id, nueva); err != nil {
		_ = nueva.Close()
		return err
	}
	g.logger.Info("negocio activo", "negocio", id, "db", nueva.DBPath)
	return nil
}

// cambiarA sustituye la App abierta por una nueva cuando no queden peticiones
// en curso. Si devuelve error, no ha cambiado nada. Requiere ops.
func (g *GestorNegocios) cambiarA(ctx context.Context, id string, nueva *App) error {
	if err := g.puerta.cerrar(ctx, g.espera); err != nil {
		return err
	}
	defer g.puerta.abrir()

	if err := g.modificar(func(r *platform.RegistroNegocios) { r.Ultimo = id }); err != nil {
		return err
	}
	g.mu.Lock()
	anterior := g.abierto.Swap(&negocioAbierto{id: id, app: nueva})
	g.aviso = ""
	g.sincronizarNombre(ctx)
	g.mu.Unlock()
	if err := anterior.app.Close(); err != nil {
		g.logger.Warn("cerrando el negocio anterior", "err", err)
	}
	return nil
}

// Quitar saca un negocio de la lista. No borra nada del disco.
func (g *GestorNegocios) Quitar(id string) error {
	g.ops.Lock()
	defer g.ops.Unlock()

	activo := g.abierto.Load().id
	if _, ok := g.buscar(id); !ok {
		return domain.NotFoundf("No se encontró el negocio.")
	}
	if id == platform.NegocioPrincipal {
		return domain.Conflictf("Este negocio todavía no se puede quitar de la lista. Cierra y vuelve a abrir la aplicación.")
	}
	if id == activo {
		return domain.Conflictf("No se puede quitar el negocio que está abierto. Cambia antes a otro.")
	}
	return g.modificar(func(r *platform.RegistroNegocios) {
		i := r.Buscar(id)
		r.Negocios = append(r.Negocios[:i], r.Negocios[i+1:]...)
		if r.Ultimo == id {
			r.Ultimo = activo
		}
	})
}

func (g *GestorNegocios) buscar(id string) (platform.Negocio, bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	i := g.reg.Buscar(id)
	if i < 0 {
		return platform.Negocio{}, false
	}
	return g.reg.Negocios[i], true
}

// modificar aplica un cambio al registro: lo persiste y solo entonces lo adopta.
func (g *GestorNegocios) modificar(cambio func(*platform.RegistroNegocios)) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	reg := g.reg.Clonar()
	cambio(&reg)
	if err := platform.GuardarRegistro(g.dataDir, reg); err != nil {
		return err
	}
	g.reg = reg
	return nil
}

// Close cierra el negocio activo y libera la carpeta de datos.
func (g *GestorNegocios) Close() error {
	g.ops.Lock()
	defer g.ops.Unlock()
	err := g.abierto.Load().app.Close()
	if g.soltar != nil {
		g.soltar()
	}
	return err
}

// cabeceraNegocio lleva el id del negocio. Cada respuesta dice de cuál es, y el
// frontend la devuelve en sus peticiones: si una pantalla quedó abierta de antes
// de un cambio, se rechazan en vez de escribir en el negocio equivocado.
const cabeceraNegocio = "X-Negocio-ID"

// ServeHTTP atiende con la App activa. Las peticiones que usan la BD se cuentan,
// para no cerrarla mientras trabajan, y se rechazan durante un cambio. No se
// cuentan el SPA, que no toca la BD, ni la propia API de negocios: la petición
// que pide el cambio se esperaría a sí misma.
func (g *GestorNegocios) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if usaBD(r.URL.Path) {
		if !g.puerta.entrar() {
			responder(w, http.StatusServiceUnavailable, map[string]any{
				"error": "Se está cambiando de negocio. Vuelve a intentarlo.",
			})
			return
		}
		defer g.puerta.salir()
	}
	abierto := g.abierto.Load()
	if usaBD(r.URL.Path) {
		// Dentro de la puerta el negocio ya no puede cambiar.
		w.Header().Set(cabeceraNegocio, abierto.id)
		if id := r.Header.Get(cabeceraNegocio); id != "" && id != abierto.id {
			g.logger.Warn("petición de una pantalla de otro negocio, rechazada",
				"method", r.Method, "path", r.URL.Path, "negocio", id, "activo", abierto.id)
			// negocio_cambiado permite al frontend distinguirlo de otros 409.
			responder(w, http.StatusConflict, map[string]any{
				"error":            "Se abrió otro negocio desde otra ventana. Recarga la página para continuar.",
				"negocio_cambiado": true,
			})
			return
		}
	}
	abierto.app.Handler.ServeHTTP(w, r)
}

func responder(w http.ResponseWriter, codigo int, cuerpo map[string]any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(codigo)
	_ = json.NewEncoder(w).Encode(cuerpo)
}

func usaBD(ruta string) bool {
	if ruta == rutaNegocios || strings.HasPrefix(ruta, rutaNegocios+"/") {
		return false
	}
	return ruta == "/healthz" || ruta == "/api" || strings.HasPrefix(ruta, "/api/")
}
