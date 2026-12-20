package appboot_test

import (
	"encoding/base64"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"github.com/xuri/excelize/v2"
)

// El frontend distingue "ya hay ventas" de cualquier otro 409 por el campo
// ventas_existentes.
func TestImportarVentasHTTP_FechaRepetida(t *testing.T) {
	ruta := filepath.Join(t.TempDir(), "ventas.xlsx")
	f := excelize.NewFile()
	_ = f.SetSheetRow("Sheet1", "A1", &[]any{"Nombre", "Cantidad"})
	_ = f.SetSheetRow("Sheet1", "A2", &[]any{"PASTA", 3})
	if err := f.SaveAs(ruta); err != nil {
		t.Fatal(err)
	}
	_ = f.Close()
	b, err := os.ReadFile(ruta)
	if err != nil {
		t.Fatal(err)
	}

	app := abrirNegocio(t, t.TempDir())
	cuerpo := map[string]string{"archivo_base64": base64.StdEncoding.EncodeToString(b), "fecha": "2026-09-05"}
	importar := func(modo string, codigo int, out any) {
		t.Helper()
		c := maps.Clone(cuerpo)
		c["si_existen"] = modo
		pedir(t, app, http.MethodPost, "/api/ventas/importar/", c, codigo, out)
	}
	total := func() int {
		t.Helper()
		var vs []struct{}
		pedir(t, app, http.MethodGet, "/api/ventas/", nil, 200, &vs)
		return len(vs)
	}

	importar("", 200, nil)
	var r struct {
		Error      string `json:"error"`
		Existentes int    `json:"ventas_existentes"`
	}
	importar("", 409, &r)
	if r.Existentes != 1 || r.Error == "" || total() != 1 {
		t.Errorf("respuesta = %+v, ventas = %d", r, total())
	}
	importar("agregar", 200, nil)
	if n := total(); n != 2 {
		t.Errorf("tras agregar hay %d ventas, se esperaban 2", n)
	}
	importar("reemplazar", 200, nil)
	if n := total(); n != 1 {
		t.Errorf("tras reemplazar hay %d ventas, se esperaba 1", n)
	}
	importar("otra-cosa", 422, nil)
}
