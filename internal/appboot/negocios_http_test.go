package appboot

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Rob102194/control_ipv_tool/internal/platform"
)

type listaJSON struct {
	Disponible bool
	Activo     string
	Aviso      string
	Negocios   []struct {
		ID, Nombre string
		Principal  bool
	}
}

func listaHTTP(t *testing.T, h http.Handler) listaJSON {
	t.Helper()
	rec := pedirG(h, "GET", "/api/negocios", "")
	var l listaJSON
	if err := json.Unmarshal(rec.Body.Bytes(), &l); err != nil || rec.Code != 200 {
		t.Fatalf("GET /api/negocios -> %d %s", rec.Code, rec.Body)
	}
	return l
}

func esperar(t *testing.T, h http.Handler, metodo, ruta, cuerpo string, codigo int) *httptest.ResponseRecorder {
	t.Helper()
	rec := pedirG(h, metodo, ruta, cuerpo)
	if rec.Code != codigo {
		t.Errorf("%s %s -> %d, se esperaba %d: %s", metodo, ruta, rec.Code, codigo, rec.Body)
	}
	if codigo >= 400 && !strings.Contains(rec.Body.String(), `"error"`) {
		t.Errorf("%s %s: sin mensaje de error: %s", metodo, ruta, rec.Body)
	}
	return rec
}

func TestNegociosHTTP_Recorrido(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	var titulos []string
	g.opts.AlCambiarNegocio = func(n string) { titulos = append(titulos, n) }

	l := listaHTTP(t, g)
	if !l.Disponible || l.Activo != platform.NegocioPrincipal || len(l.Negocios) != 1 || !l.Negocios[0].Principal {
		t.Errorf("lista inicial = %+v", l)
	}

	var n struct{ ID, Nombre string }
	rec := esperar(t, g, "POST", "/api/negocios", `{"nombre":"Bar"}`, 201)
	if err := json.Unmarshal(rec.Body.Bytes(), &n); err != nil || n.Nombre != "Bar" {
		t.Fatalf("crear = %s", rec.Body)
	}
	esperar(t, g, "POST", "/api/negocios", `{"nombre":"BAR"}`, 409)
	esperar(t, g, "POST", "/api/negocios", `{"nombre":" "}`, 422)

	// El activo no puede llamarse como otro, pero sí conservar su nombre.
	esperar(t, g, "PUT", "/api/configuracion", `{"nombre_negocio":"bar"}`, 409)
	esperar(t, g, "PUT", "/api/configuracion", `{"nombre_negocio":"Café"}`, 200)
	esperar(t, g, "PUT", "/api/configuracion", `{"nombre_negocio":"Café"}`, 200)
	esperar(t, g, "PUT", "/api/configuracion", `{"backup_dir":""}`, 200)
	if b, _ := os.ReadFile(filepath.Join(dir, "negocios.json")); !strings.Contains(string(b), "Café") {
		t.Errorf("el registro no recoge el nuevo nombre: %s", b)
	}

	esperar(t, g, "POST", "/api/negocios/"+n.ID+"/activar", "", 204)
	esperar(t, g, "POST", "/api/negocios/no-existe/activar", "", 404)
	if l := listaHTTP(t, g); l.Activo != n.ID {
		t.Errorf("activo = %q", l.Activo)
	}
	esperar(t, g, "DELETE", "/api/negocios/"+n.ID, "", 409)
	esperar(t, g, "DELETE", "/api/negocios/principal", "", 409)
	esperar(t, g, "DELETE", "/api/negocios/no-existe", "", 404)
	esperar(t, g, "POST", "/api/negocios/principal/activar", "", 204)
	esperar(t, g, "DELETE", "/api/negocios/"+n.ID, "", 204)
	if l := listaHTTP(t, g); len(l.Negocios) != 1 {
		t.Errorf("negocios = %+v", l.Negocios)
	}
	if want := []string{"Café", "Café", "Bar", "Café"}; !slices.Equal(titulos, want) {
		t.Errorf("títulos = %q, se esperaba %q", titulos, want)
	}
}

// Una pantalla abierta de antes del cambio no puede escribir en el otro negocio.
func TestNegociosHTTP_RechazaPantallaDeOtroNegocio(t *testing.T) {
	g := abrirGestor(t, t.TempDir())
	b := crearNegocio(t, g, "Segundo")
	conCabecera := func(id, metodo, ruta, cuerpo string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(metodo, ruta, strings.NewReader(cuerpo))
		req.Header.Set("X-Negocio-ID", id)
		rec := httptest.NewRecorder()
		g.ServeHTTP(rec, req)
		return rec
	}
	id := pedirG(g, "GET", "/api/areas/", "").Header().Get("X-Negocio-ID")
	if rec := conCabecera(id, "POST", "/api/areas/", `{"nombre":"COCINA"}`); rec.Code != 201 {
		t.Fatalf("mismo negocio -> %d %s", rec.Code, rec.Body)
	}
	activar(t, g, b)
	if rec := conCabecera(id, "POST", "/api/areas/", `{"nombre":"INTRUSA"}`); rec.Code != 409 || !strings.Contains(rec.Body.String(), `"negocio_cambiado":true`) {
		t.Errorf("otro negocio -> %d %s", rec.Code, rec.Body)
	}
	if got := areas(t, g); got != "" {
		t.Errorf("se escribió en el negocio equivocado: %q", got)
	}
	// Desde esa pantalla sí se puede cambiar de negocio.
	if rec := conCabecera(id, "POST", "/api/negocios/principal/activar", ""); rec.Code != 204 {
		t.Errorf("activar desde una pantalla antigua -> %d", rec.Code)
	}
}

// Renombrar es una petición contada: no debe esperar a un cambio que la está
// esperando a ella.
func TestNegocios_RenombrarDuranteCambioNoSeBloquea(t *testing.T) {
	g := abrirGestor(t, t.TempDir())
	b := crearNegocio(t, g, "Segundo")
	g.puerta.entrar()
	hecho := make(chan error, 1)
	go func() { hecho <- g.Activar(ctx, b) }()
	for pedirG(g, "GET", "/healthz", "").Code != http.StatusServiceUnavailable {
		time.Sleep(time.Millisecond)
	}
	inicio := time.Now()
	if err := g.ValidarNombre(ctx, "Otro"); err != nil {
		t.Error(err)
	}
	g.NombreCambiado(ctx)
	listaHTTP(t, g)
	if d := time.Since(inicio); d > 2*time.Second {
		t.Errorf("tardó %v", d)
	}
	g.puerta.salir()
	if err := <-hecho; err != nil {
		t.Error(err)
	}
}

// Servidor web, o escritorio con CONTROL_IPV_DB_PATH: sin selector.
func TestNegociosHTTP_NoDisponible(t *testing.T) {
	app, err := New(platform.Config{DataDir: t.TempDir()}, slog.New(slog.NewTextHandler(io.Discard, nil)), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	h := app.Handler
	if l := listaHTTP(t, h); l.Disponible || l.Negocios == nil || len(l.Negocios) != 0 {
		t.Errorf("lista = %+v", l)
	}
	esperar(t, h, "POST", "/api/negocios", `{"nombre":"X"}`, 404)
	esperar(t, h, "POST", "/api/negocios/x/activar", "", 404)
	esperar(t, h, "DELETE", "/api/negocios/x", "", 404)
	esperar(t, h, "PUT", "/api/configuracion", `{"nombre_negocio":"X"}`, 200)
}

// Un segundo lanzamiento de la app no debe tocar el registro de la que ya corre.
func TestGestor_ReabrirNoReescribeElRegistro(t *testing.T) {
	dir := t.TempDir()
	abrirGestor(t, dir)
	ruta := filepath.Join(dir, "negocios.json")
	viejo := time.Now().Add(-time.Hour)
	if err := os.Chtimes(ruta, viejo, viejo); err != nil {
		t.Fatal(err)
	}
	abrirGestor(t, dir)
	if fi, err := os.Stat(ruta); err != nil || time.Since(fi.ModTime()) < time.Minute {
		t.Errorf("se reescribió el registro (%v)", err)
	}
}

// El webview de macOS reutilizaba respuestas del negocio anterior al recargar.
func TestAPI_NoSeGuardaEnCache(t *testing.T) {
	g := abrirGestor(t, t.TempDir())
	comprobar := func(ruta string, rec *httptest.ResponseRecorder) {
		t.Helper()
		if v := rec.Header().Get("Cache-Control"); v != "no-store" {
			t.Errorf("%s (%d): Cache-Control = %q", ruta, rec.Code, v)
		}
	}
	for _, ruta := range []string{"/api/negocios", "/api/configuracion", "/api/productos/", "/api/no-existe"} {
		comprobar(ruta, pedirG(g, "GET", ruta, ""))
	}
	req := httptest.NewRequest("GET", "/api/productos/", nil)
	req.Header.Set(cabeceraNegocio, "otro")
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, req)
	comprobar("rechazo por otro negocio", rec)
}
