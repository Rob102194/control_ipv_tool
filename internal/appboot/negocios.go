package appboot

import (
	"context"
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

	// mu serializa las operaciones sobre negocios y protege reg, activoID y aviso.
	mu       sync.Mutex
	reg      platform.RegistroNegocios
	activoID string
	aviso    string

	// activa solo se cambia con la puerta cerrada.
	activa atomic.Pointer[App]
	puerta puerta
}

// NuevoGestor abre el último negocio usado. Si no se puede, abre el principal y
// lo cuenta en Aviso, para no dejar al usuario sin poder entrar.
func NuevoGestor(cfg platform.Config, logger *slog.Logger, opts Options) (*GestorNegocios, error) {
	if cfg.DBPath != "" {
		return nil, errors.New("con CONTROL_IPV_DB_PATH la base de datos es fija y no se puede cambiar de negocio")
	}
	dataDir, err := platform.EnsureDataDir(cfg.DataDir)
	if err != nil {
		return nil, err
	}
	reg, err := platform.CargarRegistro(dataDir, logger)
	if err != nil {
		return nil, err
	}
	g := &GestorNegocios{dataDir: dataDir, cfg: cfg, logger: logger, opts: opts, espera: esperaCambio, reg: reg}

	id := reg.Ultimo
	app, err := g.abrir(id)
	if err != nil && id != platform.NegocioPrincipal {
		logger.Error("no se pudo abrir el último negocio; se abre el principal", "negocio", id, "err", err)
		g.aviso = fmt.Sprintf("No se pudo abrir «%s». Se abrió el negocio principal.", reg.Negocios[reg.Buscar(id)].Visible())
		id = platform.NegocioPrincipal
		app, err = g.abrir(id)
	}
	if err != nil {
		return nil, err
	}
	g.activa.Store(app)
	g.activoID = id

	// reg.Ultimo no se toca aunque se haya abierto el principal: si el fallo era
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
	if id != platform.NegocioPrincipal {
		// sqlite crearía una BD vacía y parecería que se perdieron los datos.
		if _, err := os.Stat(ruta); err != nil {
			return nil, fmt.Errorf("base de datos del negocio %s: %w", id, err)
		}
	}
	return g.construir(id, ruta)
}

func (g *GestorNegocios) construir(id, ruta string) (*App, error) {
	cfg, opts := g.cfg, g.opts
	cfg.DataDir, cfg.DBPath = g.dataDir, ruta
	if id != platform.NegocioPrincipal {
		opts.SinImportarLegado = true
		opts.NegocioID = id
	}
	return NewWithOptions(cfg, g.logger, opts)
}

// sincronizarNombre copia al registro en memoria el nombre del negocio activo.
// Solo se puede renombrar el activo, así que basta con hacerlo al abrirlo y
// antes de usar o guardar el registro. Requiere mu.
func (g *GestorNegocios) sincronizarNombre(ctx context.Context) {
	c, err := g.activa.Load().Services.Configuracion.Obtener(ctx)
	if err != nil {
		g.logger.Warn("no se pudo leer el nombre del negocio activo", "err", err)
		return
	}
	g.reg.Negocios[g.reg.Buscar(g.activoID)].Nombre = c.NombreNegocio
}

// Listar devuelve los negocios y el id del activo.
func (g *GestorNegocios) Listar(ctx context.Context) ([]platform.Negocio, string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.sincronizarNombre(ctx)
	return g.reg.Clonar().Negocios, g.activoID
}

// Aviso devuelve el problema ocurrido al arrancar, o "".
func (g *GestorNegocios) Aviso() string {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.aviso
}

// Activa devuelve la App del negocio abierto. No debe guardarse: deja de valer
// al cambiar de negocio.
func (g *GestorNegocios) Activa() *App { return g.activa.Load() }

// Crear añade un negocio vacío, sin cambiar a él.
func (g *GestorNegocios) Crear(ctx context.Context, nombre string) (platform.Negocio, error) {
	g.mu.Lock()
	defer g.mu.Unlock()

	nombre = strings.TrimSpace(nombre)
	if nombre == "" {
		return platform.Negocio{}, domain.Invalid("nombre", "El nombre del negocio es obligatorio.")
	}
	if err := (domain.Configuracion{NombreNegocio: nombre}).Validar(); err != nil {
		return platform.Negocio{}, err
	}
	g.sincronizarNombre(ctx)
	for _, n := range g.reg.Negocios {
		if strings.EqualFold(n.Nombre, nombre) {
			return platform.Negocio{}, domain.Conflictf("Ya existe un negocio llamado «%s».", n.Nombre)
		}
	}

	n := platform.Negocio{ID: platform.UUIDGen{}.New(), Nombre: nombre}
	ruta := platform.RutaDBNegocio(g.dataDir, n.ID)
	if err := os.MkdirAll(filepath.Dir(ruta), 0o755); err != nil {
		return platform.Negocio{}, fmt.Errorf("creando la carpeta del negocio: %w", err)
	}
	err := g.inicializar(ctx, n, ruta)
	if err == nil {
		reg := g.reg.Clonar()
		reg.Negocios = append(reg.Negocios, n)
		err = g.guardar(reg)
	}
	if err != nil {
		// La carpeta es de este intento (id recién generado): no hay datos.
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
	g.mu.Lock()
	defer g.mu.Unlock()

	i := g.reg.Buscar(id)
	if i < 0 {
		return domain.NotFoundf("No se encontró el negocio.")
	}
	if id == g.activoID {
		return nil
	}
	nueva, err := g.abrir(id)
	if err != nil {
		g.logger.Error("no se pudo abrir el negocio", "negocio", id, "err", err)
		return domain.Conflictf("No se pudo abrir «%s». Sigues en el negocio anterior.", g.reg.Negocios[i].Visible())
	}

	if err := g.puerta.cerrar(ctx, g.espera); err != nil {
		_ = nueva.Close()
		return err
	}
	defer g.puerta.abrir()

	g.sincronizarNombre(ctx)
	reg := g.reg.Clonar()
	reg.Ultimo = id
	if err := g.guardar(reg); err != nil {
		_ = nueva.Close()
		return err
	}
	anterior := g.activa.Swap(nueva)
	g.activoID = id
	g.aviso = ""
	g.sincronizarNombre(ctx)
	if err := anterior.Close(); err != nil {
		g.logger.Warn("cerrando el negocio anterior", "err", err)
	}
	g.logger.Info("negocio activo", "negocio", id, "db", nueva.DBPath)
	return nil
}

// Quitar saca un negocio de la lista. No borra nada del disco.
func (g *GestorNegocios) Quitar(id string) error {
	g.mu.Lock()
	defer g.mu.Unlock()

	i := g.reg.Buscar(id)
	switch {
	case i < 0:
		return domain.NotFoundf("No se encontró el negocio.")
	case id == platform.NegocioPrincipal:
		return domain.Conflictf("El negocio principal no se puede quitar de la lista.")
	case id == g.activoID:
		return domain.Conflictf("No se puede quitar el negocio que está abierto. Cambia antes a otro.")
	}
	reg := g.reg.Clonar()
	reg.Negocios = append(reg.Negocios[:i], reg.Negocios[i+1:]...)
	if reg.Ultimo == id {
		reg.Ultimo = g.activoID
	}
	return g.guardar(reg)
}

// guardar persiste el registro y solo entonces lo adopta. Requiere mu.
func (g *GestorNegocios) guardar(reg platform.RegistroNegocios) error {
	if err := platform.GuardarRegistro(g.dataDir, reg); err != nil {
		return err
	}
	g.reg = reg
	return nil
}

// Close cierra el negocio activo.
func (g *GestorNegocios) Close() error {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.activa.Load().Close()
}

// ServeHTTP atiende con la App activa. Las peticiones que usan la BD se cuentan,
// para no cerrarla mientras trabajan, y se rechazan durante un cambio. No se
// cuentan el SPA, que no toca la BD, ni la propia API de negocios: la petición
// que pide el cambio se esperaría a sí misma.
func (g *GestorNegocios) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if usaBD(r.URL.Path) {
		if !g.puerta.entrar() {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"error":"Se está cambiando de negocio. Vuelve a intentarlo."}`))
			return
		}
		defer g.puerta.salir()
	}
	g.activa.Load().Handler.ServeHTTP(w, r)
}

func usaBD(ruta string) bool {
	if ruta == rutaNegocios || strings.HasPrefix(ruta, rutaNegocios+"/") {
		return false
	}
	return ruta == "/healthz" || ruta == "/api" || strings.HasPrefix(ruta, "/api/")
}
