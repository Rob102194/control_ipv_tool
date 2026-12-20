package appboot

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
	"github.com/Rob102194/control_ipv_tool/internal/platform"
)

var ctx = context.Background()

func abrirGestor(t *testing.T, dir string) *GestorNegocios {
	t.Helper()
	// Los tests corren en la carpeta del paquete, donde no hay inventario.db que
	// importar; se anula también la variable por si está en el entorno.
	if _, ok := os.LookupEnv("CONTROL_IPV_IMPORT_DB"); !ok {
		t.Setenv("CONTROL_IPV_IMPORT_DB", "")
	}
	g, err := NuevoGestor(platform.Config{DataDir: dir}, slog.New(slog.NewTextHandler(io.Discard, nil)), Options{})
	if err != nil {
		t.Fatalf("NuevoGestor: %v", err)
	}
	t.Cleanup(func() { _ = g.Close() })
	return g
}

func pedirG(g http.Handler, metodo, ruta, cuerpo string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, httptest.NewRequest(metodo, ruta, strings.NewReader(cuerpo)))
	return rec
}

func crearArea(t *testing.T, g *GestorNegocios, nombre string) {
	t.Helper()
	if rec := pedirG(g, "POST", "/api/areas/", `{"nombre":"`+nombre+`"}`); rec.Code != 201 {
		t.Fatalf("crear área -> %d %s", rec.Code, rec.Body)
	}
}

func areas(t *testing.T, g *GestorNegocios) string {
	t.Helper()
	rec := pedirG(g, "GET", "/api/areas/", "")
	var as []struct{ Nombre string }
	if err := json.Unmarshal(rec.Body.Bytes(), &as); err != nil || rec.Code != 200 {
		t.Fatalf("listar áreas -> %d %s", rec.Code, rec.Body)
	}
	var ns []string
	for _, a := range as {
		ns = append(ns, a.Nombre)
	}
	return strings.Join(ns, ",")
}

func crearNegocio(t *testing.T, g *GestorNegocios, nombre string) string {
	t.Helper()
	n, err := g.Crear(ctx, nombre)
	if err != nil {
		t.Fatalf("Crear(%q): %v", nombre, err)
	}
	return n.ID
}

func activar(t *testing.T, g *GestorNegocios, id string) {
	t.Helper()
	if err := g.Activar(ctx, id); err != nil {
		t.Fatalf("Activar(%q): %v", id, err)
	}
}

func nombres(g *GestorNegocios) string {
	ns, _ := g.Listar(ctx)
	var out []string
	for _, n := range ns {
		out = append(out, n.Nombre)
	}
	return strings.Join(out, ",")
}

func TestGestor_CrearYCambiarSinMezclarDatos(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	crearArea(t, g, "COCINA")

	b := crearNegocio(t, g, "  Segundo ")
	if _, activo := g.Listar(ctx); activo != platform.NegocioPrincipal || areas(t, g) != "COCINA" {
		t.Error("crear un negocio no debe cambiar a él")
	}
	activar(t, g, b)
	if got := areas(t, g); got != "" {
		t.Errorf("el negocio nuevo no está vacío: %q", got)
	}
	crearArea(t, g, "BARRA")
	c, err := g.Activa().Services.Configuracion.Obtener(ctx)
	if err != nil || c.NegocioID == "" || c.NombreNegocio != "Segundo" {
		t.Errorf("configuración = %+v, %v", c, err)
	}

	activar(t, g, platform.NegocioPrincipal)
	if got := areas(t, g); got != "COCINA" {
		t.Errorf("principal: %q", got)
	}
	activar(t, g, b)
	_ = g.Close()

	// Al reabrir vuelve al último usado.
	g = abrirGestor(t, dir)
	if _, activo := g.Listar(ctx); activo != b || areas(t, g) != "BARRA" || g.Aviso() != "" {
		t.Errorf("activo = %q, áreas = %q, aviso = %q", activo, areas(t, g), g.Aviso())
	}
}

func TestGestor_CrearValidaNombre(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	crearNegocio(t, g, "Bar Uno")
	// El nombre del activo se lee de su BD, aunque se acabe de cambiar.
	if rec := pedirG(g, "PUT", "/api/configuracion", `{"nombre_negocio":"Original"}`); rec.Code != 200 {
		t.Fatal(rec.Body)
	}
	var ce *domain.ConflictError
	for _, n := range []string{"bar uno", "ORIGINAL"} {
		if _, err := g.Crear(ctx, n); !errors.As(err, &ce) {
			t.Errorf("Crear(%q) = %v, se esperaba conflicto", n, err)
		}
	}
	var ve *domain.ValidationError
	for _, n := range []string{"", "   ", strings.Repeat("x", 81)} {
		if _, err := g.Crear(ctx, n); !errors.As(err, &ve) {
			t.Errorf("Crear(%q) = %v, se esperaba error de validación", n, err)
		}
	}
	if got := nombres(g); got != "Original,Bar Uno" {
		t.Errorf("negocios = %q", got)
	}
	if es, _ := os.ReadDir(filepath.Join(dir, "negocios")); len(es) != 1 {
		t.Errorf("hay %d carpetas de negocio, se esperaba 1", len(es))
	}
}

func TestGestor_SiNoAbreSigueElAnterior(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	crearArea(t, g, "COCINA")
	danado, sinBD := crearNegocio(t, g, "Dañado"), crearNegocio(t, g, "Sin BD")
	if err := os.WriteFile(platform.RutaDBNegocio(dir, danado), []byte("esto no es una base de datos"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(platform.RutaDBNegocio(dir, sinBD)); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{danado, sinBD, "no-existe", "../.."} {
		if err := g.Activar(ctx, id); err == nil {
			t.Errorf("Activar(%q) debería fallar", id)
		}
		if _, activo := g.Listar(ctx); activo != platform.NegocioPrincipal || areas(t, g) != "COCINA" {
			t.Errorf("tras fallar %q: activo = %q", id, activo)
		}
	}
	if _, err := os.Stat(platform.RutaDBNegocio(dir, sinBD)); err == nil {
		t.Error("se creó una BD vacía donde faltaban los datos")
	}
}

func TestGestor_ArranqueConUltimoRoto(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	b := crearNegocio(t, g, "Segundo")
	activar(t, g, b)
	_ = g.Close()
	ruta := platform.RutaDBNegocio(dir, b)
	if err := os.Rename(ruta, ruta+".fuera"); err != nil {
		t.Fatal(err)
	}

	g = abrirGestor(t, dir)
	if _, activo := g.Listar(ctx); activo == b || !strings.Contains(g.Aviso(), "Segundo") {
		t.Errorf("activo = %q, aviso = %q", activo, g.Aviso())
	}
	_ = g.Close()

	// Si vuelve a estar disponible, el siguiente arranque lo abre.
	if err := os.Rename(ruta+".fuera", ruta); err != nil {
		t.Fatal(err)
	}
	g = abrirGestor(t, dir)
	if _, activo := g.Listar(ctx); activo != b || g.Aviso() != "" {
		t.Errorf("activo = %q, aviso = %q", activo, g.Aviso())
	}
}

// Si no se puede guardar cuál es el activo, no se cambia.
func TestGestor_SiNoPuedeGuardarNoCambia(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	b := crearNegocio(t, g, "Segundo")
	// Una carpeta con el nombre del registro impide renombrar encima.
	registro := filepath.Join(dir, "negocios.json")
	_ = os.Remove(registro)
	if err := os.MkdirAll(filepath.Join(registro, "x"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := g.Activar(ctx, b); err == nil {
		t.Error("se esperaba error")
	}
	if _, err := g.Crear(ctx, "Tercero"); err == nil {
		t.Error("se esperaba error")
	}
	crearArea(t, g, "COCINA") // la puerta quedó abierta y la BD también
	if got := nombres(g); got != ",Segundo" {
		t.Errorf("negocios = %q", got)
	}
	if es, _ := os.ReadDir(filepath.Join(dir, "negocios")); len(es) != 1 {
		t.Errorf("quedó la carpeta de un negocio a medio crear: %v", es)
	}
}

func TestGestor_Quitar(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	b := crearNegocio(t, g, "Segundo")
	activar(t, g, b)
	for _, id := range []string{b, platform.NegocioPrincipal, "no-existe"} {
		if err := g.Quitar(id); err == nil {
			t.Errorf("Quitar(%q) debería fallar", id)
		}
	}
	activar(t, g, platform.NegocioPrincipal)
	if err := g.Quitar(b); err != nil {
		t.Fatal(err)
	}
	_ = g.Close()
	if got := nombres(abrirGestor(t, dir)); got != "" {
		t.Errorf("negocios tras quitar y reabrir = %q", got)
	}
	if _, err := os.Stat(platform.RutaDBNegocio(dir, b)); err != nil {
		t.Errorf("quitar borró los datos: %v", err)
	}
}

func TestGestor_RegistroDanadoSeReconstruye(t *testing.T) {
	for _, contenido := range []string{"{a medias", "", "{}", "null"} {
		dir := t.TempDir()
		g := abrirGestor(t, dir)
		crearNegocio(t, g, "Segundo")
		_ = g.Close()
		registro := filepath.Join(dir, "negocios.json")
		if err := os.WriteFile(registro, []byte(contenido), 0o644); err != nil {
			t.Fatal(err)
		}
		g = abrirGestor(t, dir)
		if got := nombres(g); got != ",Segundo" {
			t.Errorf("%q: negocios = %q", contenido, got)
		}
		if b, err := os.ReadFile(registro + ".danado"); err != nil || string(b) != contenido {
			t.Errorf("%q: no se conservó el registro dañado", contenido)
		}
		_ = g.Close()
	}
}

// Un registro manipulado no puede llevar fuera de la carpeta de datos.
func TestGestor_IgnoraIdsInvalidos(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "negocios.json"),
		[]byte(`{"ultimo":"../x","negocios":[{"id":"../x","nombre":"Fuera"},{"id":"a","nombre":"A"},{"id":"a","nombre":"Repetido"}]}`), 0o644); err != nil {
		t.Fatal(err)
	}
	g := abrirGestor(t, dir)
	if _, activo := g.Listar(ctx); nombres(g) != ",A" || activo != platform.NegocioPrincipal {
		t.Errorf("negocios = %q, activo = %q", nombres(g), activo)
	}
}

// Datadir de la versión 0.2.9: sin registro y con la BD en la migración 00004.
func TestGestor_ActualizaDesde029(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	crearArea(t, g, "COCINA")
	if rec := pedirG(g, "PUT", "/api/configuracion", `{"nombre_negocio":"De siempre"}`); rec.Code != 200 {
		t.Fatal(rec.Body)
	}
	_ = g.Close()
	ruta := filepath.Join(dir, "inventario.db")
	db, err := sql.Open("sqlite", ruta)
	if err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{"ALTER TABLE configuracion DROP COLUMN negocio_id", "DELETE FROM goose_db_version WHERE version_id = 5"} {
		if _, err := db.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	_ = db.Close()
	if err := os.Remove(filepath.Join(dir, "negocios.json")); err != nil {
		t.Fatal(err)
	}

	g = abrirGestor(t, dir)
	if got := nombres(g); got != "De siempre" || areas(t, g) != "COCINA" || g.Activa().DBPath != platform.RutaDBNegocio(dir, "de-siempre") {
		t.Errorf("negocios = %q, áreas = %q, BD = %q", got, areas(t, g), g.Activa().DBPath)
	}
}

// Solo el negocio principal importa la BD de la versión Python.
func TestGestor_NegocioNuevoNoImportaLegado(t *testing.T) {
	origen := abrirGestor(t, t.TempDir())
	crearArea(t, origen, "DEL LEGADO")
	ruta := origen.Activa().DBPath
	_ = origen.Close()
	t.Setenv("CONTROL_IPV_IMPORT_DB", ruta)

	g := abrirGestor(t, t.TempDir())
	if got := areas(t, g); got != "DEL LEGADO" {
		t.Fatalf("el principal no importó: %q", got)
	}
	activar(t, g, crearNegocio(t, g, "Nuevo"))
	if got := areas(t, g); got != "" {
		t.Errorf("el negocio nuevo nació con datos: %q", got)
	}
}

// Una petición en curso termina contra su BD; las que llegan mientras se espera
// se rechazan, y el SPA y la API de negocios siguen pasando.
func TestGestor_EsperaPeticionesEnCurso(t *testing.T) {
	g := abrirGestor(t, t.TempDir())
	b := crearNegocio(t, g, "Segundo")

	if !g.puerta.entrar() { // petición lenta simulada
		t.Fatal("puerta cerrada")
	}
	hecho := make(chan error, 1)
	go func() { hecho <- g.Activar(ctx, b) }()
	for pedirG(g, "GET", "/api/areas/", "").Code != http.StatusServiceUnavailable {
		time.Sleep(time.Millisecond)
	}
	for _, ruta := range []string{"/ventas", "/api/negocios", "/api/negocios/x/activar"} {
		if c := pedirG(g, "GET", ruta, "").Code; c == http.StatusServiceUnavailable {
			t.Errorf("%s rechazada durante el cambio", ruta)
		}
	}
	if err := g.Activa().DB.Ping(); err != nil {
		t.Errorf("se cerró la BD con una petición en curso: %v", err)
	}
	g.puerta.salir()
	if err := <-hecho; err != nil {
		t.Fatal(err)
	}
	if c := pedirG(g, "GET", "/api/areas/", "").Code; c != 200 {
		t.Errorf("tras el cambio -> %d", c)
	}
}

func TestGestor_DesisteSiNoTerminan(t *testing.T) {
	g := abrirGestor(t, t.TempDir())
	b := crearNegocio(t, g, "Segundo")
	g.espera = 20 * time.Millisecond
	g.puerta.entrar()
	var ce *domain.ConflictError
	if err := g.Activar(ctx, b); !errors.As(err, &ce) {
		t.Errorf("err = %v, se esperaba conflicto", err)
	}
	if _, activo := g.Listar(ctx); activo != platform.NegocioPrincipal {
		t.Errorf("activo = %q", activo)
	}
	crearArea(t, g, "COCINA") // vuelve a admitir peticiones
	g.puerta.salir()
	activar(t, g, b)
}

// Con escrituras constantes durante los cambios, ninguna falla por BD cerrada y
// cada una acaba en un solo negocio. Pensado para ejecutarse con -race.
func TestGestor_CambiosConCarga(t *testing.T) {
	g := abrirGestor(t, t.TempDir())
	b := crearNegocio(t, g, "Segundo")
	var wg sync.WaitGroup
	var mu sync.Mutex
	creadas := 0
	fin := make(chan struct{})
	for w := range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; ; i++ {
				select {
				case <-fin:
					return
				default:
				}
				nombre := string(rune('A'+w)) + strings.Repeat("I", i%40) + time.Now().Format("150405.000000000")
				switch rec := pedirG(g, "POST", "/api/areas/", `{"nombre":"`+nombre+`"}`); rec.Code {
				case 201:
					mu.Lock()
					creadas++
					mu.Unlock()
				case http.StatusServiceUnavailable:
				default:
					t.Errorf("código %d: %s", rec.Code, rec.Body)
				}
				_ = pedirG(g, "GET", "/healthz", "")
			}
		}()
	}
	for i := range 10 {
		activar(t, g, []string{b, platform.NegocioPrincipal}[i%2])
		time.Sleep(5 * time.Millisecond)
	}
	close(fin)
	wg.Wait()

	total := 0
	for _, id := range []string{platform.NegocioPrincipal, b} {
		activar(t, g, id)
		if s := areas(t, g); s != "" {
			total += len(strings.Split(s, ","))
		}
	}
	if total != creadas || creadas == 0 {
		t.Errorf("hay %d áreas entre los dos negocios, se crearon %d", total, creadas)
	}
}

func TestNuevoGestor_RechazaBDFija(t *testing.T) {
	if _, err := NuevoGestor(platform.Config{DBPath: "x.db"}, slog.Default(), Options{}); err == nil {
		t.Error("se esperaba error")
	}
}

// La BD que se deja no debe quedar abierta: en Windows bloquearía el fichero.
func TestGestor_CierraLaBDAnterior(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "Mi café")
	g := abrirGestor(t, dir)
	anterior := g.Activa()
	activar(t, g, crearNegocio(t, g, "Cañas y Más"))
	if err := anterior.DB.Ping(); err == nil {
		t.Error("la BD del negocio anterior sigue abierta")
	}
	if _, err := os.Stat(anterior.DBPath + "-wal"); err == nil {
		t.Error("quedó el -wal del negocio anterior")
	}
}

func ponerNombre(t *testing.T, g *GestorNegocios, nombre string) {
	t.Helper()
	if rec := pedirG(g, "PUT", "/api/configuracion", `{"nombre_negocio":"`+nombre+`"}`); rec.Code != 200 {
		t.Fatalf("renombrar -> %d %s", rec.Code, rec.Body)
	}
}

func existe(ruta string) bool {
	_, err := os.Stat(ruta)
	return err == nil
}

// La BD suelta en la raíz pasa, con sus backups, a la carpeta con su nombre.
func TestGestor_MueveLaBDDeLaRaiz(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	crearArea(t, g, "COCINA")
	ponerNombre(t, g, "Café Ñandú")
	if rec := pedirG(g, "POST", "/api/backups", ""); rec.Code != 201 {
		t.Fatal(rec.Body)
	}
	_ = g.Close()
	for _, f := range []string{"inventario.db.pre-go.bak", "backups/ajeno.db"} {
		if err := os.WriteFile(filepath.Join(dir, f), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	g = abrirGestor(t, dir)
	if _, activo := g.Listar(ctx); activo != "cafe-nandu" || areas(t, g) != "COCINA" || g.Aviso() != "" {
		t.Errorf("activo = %q, áreas = %q, aviso = %q", activo, areas(t, g), g.Aviso())
	}
	if rec := pedirG(g, "GET", "/api/backups", ""); !strings.Contains(rec.Body.String(), "inventario_") {
		t.Errorf("se perdieron de vista los backups: %s", rec.Body)
	}
	if existe(filepath.Join(dir, "inventario.db")) || !existe(filepath.Join(dir, "negocios", "cafe-nandu", "inventario.db.pre-go.bak")) {
		t.Error("quedaron ficheros del negocio en la raíz")
	}
	if !existe(filepath.Join(dir, "backups", "ajeno.db")) {
		t.Error("se movió o borró un fichero que no es un backup de la app")
	}
}

// La carpeta sigue al nombre en el siguiente arranque, sin pisar otra.
func TestGestor_CarpetaSigueAlNombre(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	a := crearNegocio(t, g, "Bar")
	if err := g.Quitar(a); err != nil {
		t.Fatal(err)
	}
	b := crearNegocio(t, g, "Uno")
	activar(t, g, b)
	crearArea(t, g, "DE UNO")
	ponerNombre(t, g, "Bar")
	_ = g.Close()

	for range 2 { // el segundo arranque no mueve nada más
		g = abrirGestor(t, dir)
		if _, activo := g.Listar(ctx); activo != "bar-2" || areas(t, g) != "DE UNO" {
			t.Errorf("activo = %q, áreas = %q", activo, areas(t, g))
		}
		_ = g.Close()
	}
	if existe(filepath.Join(dir, "negocios", "uno")) || !existe(platform.RutaDBNegocio(dir, "bar")) {
		t.Error("carpetas inesperadas")
	}
}

// Una segunda ventana no puede mover las carpetas que usa la primera.
func TestGestor_SegundaVentanaNoMueve(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	b := crearNegocio(t, g, "Uno")
	activar(t, g, b)
	ponerNombre(t, g, "Dos")

	segunda := abrirGestor(t, dir)
	_ = segunda.Close()
	crearArea(t, g, "COCINA")
	if !existe(platform.RutaDBNegocio(dir, b)) || !existe(filepath.Join(dir, "inventario.db")) {
		t.Error("la segunda ventana movió carpetas en uso")
	}
}

// Si el proceso se corta a mitad de una mudanza, el siguiente arranque la termina
// o la repite, sin perder datos ni crear negocios de más.
func TestGestor_MudanzaInterrumpida(t *testing.T) {
	for _, movida := range []bool{false, true} {
		dir := t.TempDir()
		g := abrirGestor(t, dir)
		crearArea(t, g, "COCINA")
		ponerNombre(t, g, "Bar")
		if rec := pedirG(g, "POST", "/api/backups", ""); rec.Code != 201 {
			t.Fatal(rec.Body)
		}
		_ = g.Close()
		if err := os.WriteFile(filepath.Join(dir, "negocios.json"),
			[]byte(`{"ultimo":"principal","negocios":[{"id":"principal","nombre":"Bar"}],"mudanza":{"de":"principal","a":"bar"}}`), 0o644); err != nil {
			t.Fatal(err)
		}
		if movida {
			if err := os.MkdirAll(filepath.Join(dir, "negocios", "bar"), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.Rename(filepath.Join(dir, "inventario.db"), platform.RutaDBNegocio(dir, "bar")); err != nil {
				t.Fatal(err)
			}
		}
		g = abrirGestor(t, dir)
		ns, activo := g.Listar(ctx)
		if len(ns) != 1 || activo != "bar" || areas(t, g) != "COCINA" {
			t.Errorf("movida=%v: negocios = %v, activo = %q, áreas = %q", movida, ns, activo, areas(t, g))
		}
		if rec := pedirG(g, "GET", "/api/backups", ""); !strings.Contains(rec.Body.String(), "inventario_") {
			t.Errorf("movida=%v: backups = %s", movida, rec.Body)
		}
		_ = g.Close()
	}
}

// Si otra versión de la app tiene la BD abierta, se deja donde está.
func TestGestor_NoMueveUnaBDEnUso(t *testing.T) {
	dir := t.TempDir()
	g := abrirGestor(t, dir)
	crearArea(t, g, "COCINA")
	_ = g.Close()
	otra, err := NewWithOptions(platform.Config{DataDir: dir}, slog.New(slog.NewTextHandler(io.Discard, nil)), Options{})
	if err != nil {
		t.Fatal(err)
	}
	defer otra.Close()
	g = abrirGestor(t, dir)
	if _, activo := g.Listar(ctx); activo != platform.NegocioPrincipal || areas(t, g) != "COCINA" {
		t.Errorf("activo = %q, áreas = %q", activo, areas(t, g))
	}
}

// Una segunda ventana lanzada mientras la primera mueve la BD no debe estrenar
// otra vacía en la raíz.
func TestGestor_SegundaVentanaDuranteMudanza(t *testing.T) {
	dir := t.TempDir()
	soltar, ok := platform.BloquearDataDir(dir)
	if !ok {
		t.Fatal("no se pudo bloquear")
	}
	defer soltar()
	if err := os.WriteFile(filepath.Join(dir, "negocios.json"),
		[]byte(`{"ultimo":"principal","negocios":[{"id":"principal","nombre":"Bar"}],"mudanza":{"de":"principal","a":"bar"}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if g, err := NuevoGestor(platform.Config{DataDir: dir}, slog.New(slog.NewTextHandler(io.Discard, nil)), Options{}); err == nil {
		_ = g.Close()
		t.Error("se esperaba error")
	}
	if existe(filepath.Join(dir, "inventario.db")) {
		t.Error("se creó una BD vacía en la raíz")
	}
}
