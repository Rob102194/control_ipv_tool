package appboot_test

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"github.com/Rob102194/control_ipv_tool/internal/appboot"
	"github.com/Rob102194/control_ipv_tool/internal/platform"
)

func abrirNegocio(t *testing.T, dataDir string) *appboot.App {
	t.Helper()
	app, err := appboot.New(platform.Config{DataDir: dataDir}, slog.New(slog.NewTextHandler(io.Discard, nil)), nil)
	if err != nil {
		t.Fatalf("appboot.New: %v", err)
	}
	t.Cleanup(func() { _ = app.Close() })
	return app
}

// pedir hace una petición, exige el código esperado y decodifica en out.
func pedir(t *testing.T, app *appboot.App, metodo, ruta string, cuerpo any, codigo int, out any) {
	t.Helper()
	b, _ := json.Marshal(cuerpo)
	rec := httptest.NewRecorder()
	app.Handler.ServeHTTP(rec, httptest.NewRequest(metodo, ruta, bytes.NewReader(b)))
	if rec.Code != codigo {
		t.Fatalf("%s %s -> %d, se esperaba %d: %s", metodo, ruta, rec.Code, codigo, rec.Body)
	}
	if out != nil {
		if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
			t.Fatal(err)
		}
	}
}

type backupJSON struct {
	Nombre string `json:"nombre"`
}

func crearBackup(t *testing.T, app *appboot.App) string {
	t.Helper()
	var b backupJSON
	pedir(t, app, http.MethodPost, "/api/backups", nil, 201, &b)
	return b.Nombre
}

func listarBackups(t *testing.T, app *appboot.App) []backupJSON {
	t.Helper()
	var bs []backupJSON
	pedir(t, app, http.MethodGet, "/api/backups", nil, 200, &bs)
	return bs
}

func negocioID(t *testing.T, app *appboot.App) string {
	t.Helper()
	var c struct {
		NegocioID string `json:"negocio_id"`
	}
	pedir(t, app, http.MethodGet, "/api/configuracion", nil, 200, &c)
	if c.NegocioID == "" {
		t.Fatal("negocio_id vacío")
	}
	return c.NegocioID
}

func ponerNombre(t *testing.T, app *appboot.App, nombre string) {
	t.Helper()
	pedir(t, app, http.MethodPut, "/api/configuracion", map[string]string{"nombre_negocio": nombre}, 200, nil)
}

func leerNombre(t *testing.T, app *appboot.App) string {
	t.Helper()
	var c struct {
		Nombre string `json:"nombre_negocio"`
	}
	pedir(t, app, http.MethodGet, "/api/configuracion", nil, 200, &c)
	return c.Nombre
}

func copiar(t *testing.T, src, dst string) {
	t.Helper()
	b, err := os.ReadFile(src)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(dst, b, 0o644); err != nil {
		t.Fatal(err)
	}
}

func sinTemporales(t *testing.T, app *appboot.App) {
	t.Helper()
	restos, _ := filepath.Glob(app.DBPath + ".restaurando*")
	if len(restos) > 0 {
		t.Errorf("quedaron temporales: %v", restos)
	}
}

func TestBackups_DosNegociosCompartenCarpeta(t *testing.T) {
	a, b := abrirNegocio(t, t.TempDir()), abrirNegocio(t, t.TempDir())
	carpeta := t.TempDir()
	for _, app := range []*appboot.App{a, b} {
		pedir(t, app, http.MethodPut, "/api/configuracion", map[string]string{"backup_dir": carpeta}, 200, nil)
	}

	deA := crearBackup(t, a)
	if got := listarBackups(t, b); len(got) != 0 {
		t.Fatalf("B ve backups de A: %v", got)
	}
	// La retención de B (7) no debe tocar el de A.
	for i := 0; i < 9; i++ {
		crearBackup(t, b)
	}
	if got := listarBackups(t, b); len(got) != 7 {
		t.Errorf("B tiene %d backups, se esperaban 7", len(got))
	}
	if got := listarBackups(t, a); len(got) != 1 || got[0].Nombre != deA {
		t.Errorf("backups de A = %v, se esperaba solo %q", got, deA)
	}
}

func TestRestaurar_RecuperaDatosYConservaIdentidad(t *testing.T) {
	dir := t.TempDir()
	app := abrirNegocio(t, dir)
	id := negocioID(t, app)
	ponerNombre(t, app, "Antes")
	nombre := crearBackup(t, app)
	ponerNombre(t, app, "Después")

	pedir(t, app, http.MethodPost, "/api/backups/"+nombre+"/restore", nil, 200, nil)
	sinTemporales(t, app)

	app = abrirNegocio(t, dir)
	if got := leerNombre(t, app); got != "Antes" {
		t.Errorf("nombre = %q, se esperaba el del backup", got)
	}
	if got := negocioID(t, app); got != id {
		t.Errorf("negocio_id cambió de %q a %q", id, got)
	}
	if got := listarBackups(t, app); len(got) != 2 {
		t.Errorf("hay %d backups, se esperaban 2 (el restaurado y el de seguridad)", len(got))
	}
}

// Un backup hecho por una versión anterior a la migración 00005 no tiene la
// columna negocio_id.
func TestRestaurar_BackupAntiguoSinIdentidad(t *testing.T) {
	dir := t.TempDir()
	app := abrirNegocio(t, dir)
	id := negocioID(t, app)
	ponerNombre(t, app, "Antiguo")
	nombre := crearBackup(t, app)
	ponerNombre(t, app, "Actual")

	viejo := abrirSQLite(t, filepath.Join(dir, "backups", nombre))
	for _, q := range []string{
		"ALTER TABLE configuracion DROP COLUMN negocio_id",
		"DELETE FROM goose_db_version WHERE version_id = 5",
	} {
		if _, err := viejo.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	if err := viejo.Close(); err != nil {
		t.Fatal(err)
	}

	pedir(t, app, http.MethodPost, "/api/backups/"+nombre+"/restore", nil, 200, nil)
	app = abrirNegocio(t, dir)
	if got := leerNombre(t, app); got != "Antiguo" {
		t.Errorf("nombre = %q, se esperaba el del backup", got)
	}
	if got := negocioID(t, app); got != id {
		t.Errorf("negocio_id = %q, se esperaba conservar %q", got, id)
	}
}

// Un backup que no sirve se rechaza con la app todavía funcionando.
func TestRestaurar_RechazaSinTocarLaBD(t *testing.T) {
	dir := t.TempDir()
	app := abrirNegocio(t, dir)
	ponerNombre(t, app, "Intacto")
	backups := filepath.Join(dir, "backups")
	if err := os.MkdirAll(backups, 0o755); err != nil {
		t.Fatal(err)
	}

	const corrupto, ajeno, otro = "inventario_20260101_000000.db", "inventario_20260102_000000.db", "inventario_20260103_000000.db"
	if err := os.WriteFile(filepath.Join(backups, corrupto), []byte("esto no es una base de datos"), 0o644); err != nil {
		t.Fatal(err)
	}
	db := abrirSQLite(t, filepath.Join(backups, ajeno))
	if _, err := db.Exec("CREATE TABLE contactos (x INTEGER)"); err != nil {
		t.Fatal(err)
	}
	_ = db.Close()
	dirOtro := t.TempDir()
	copiar(t, filepath.Join(dirOtro, "backups", crearBackup(t, abrirNegocio(t, dirOtro))), filepath.Join(backups, otro))

	for nombre, codigo := range map[string]int{corrupto: 422, ajeno: 422, otro: 409} {
		pedir(t, app, http.MethodPost, "/api/backups/"+nombre+"/restore", nil, codigo, nil)
		if got := leerNombre(t, app); got != "Intacto" {
			t.Errorf("tras rechazar %s: nombre = %q", nombre, got)
		}
		sinTemporales(t, app)
	}
}

func abrirSQLite(t *testing.T, path string) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

// Restaurar no debe devolver la carpeta de backups a la de entonces: el backup
// de seguridad quedaría fuera de la vista del usuario.
func TestRestaurar_ConservaCarpetaDeBackups(t *testing.T) {
	dir, carpeta := t.TempDir(), t.TempDir()
	app := abrirNegocio(t, dir)
	nombre := crearBackup(t, app) // hecho con la carpeta por defecto
	pedir(t, app, http.MethodPut, "/api/configuracion", map[string]string{"backup_dir": carpeta}, 200, nil)
	listarBackups(t, app) // crea la subcarpeta del negocio
	copiar(t, filepath.Join(dir, "backups", nombre), filepath.Join(carpeta, negocioID(t, app), nombre))

	pedir(t, app, http.MethodPost, "/api/backups/"+nombre+"/restore", nil, 200, nil)
	if got := listarBackups(t, abrirNegocio(t, dir)); len(got) != 2 {
		t.Errorf("hay %d backups visibles, se esperaban 2 (el restaurado y el de seguridad)", len(got))
	}
}

func TestBackups_CrearEnParalelo(t *testing.T) {
	app := abrirNegocio(t, t.TempDir())
	var wg sync.WaitGroup
	codigos := make([]int, 5)
	for i := range codigos {
		wg.Add(1)
		go func() {
			defer wg.Done()
			rec := httptest.NewRecorder()
			app.Handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/backups", nil))
			codigos[i] = rec.Code
		}()
	}
	wg.Wait()
	for _, c := range codigos {
		if c != 201 {
			t.Errorf("código %d, se esperaba 201", c)
		}
	}
	if got := listarBackups(t, app); len(got) != 5 {
		t.Errorf("hay %d backups, se esperaban 5", len(got))
	}
}
