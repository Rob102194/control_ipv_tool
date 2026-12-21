package appboot_test

import (
	"encoding/base64"
	"fmt"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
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

// Recorrido de la importación en dos pasos: revisar no escribe, y las
// equivalencias apuntan las ventas a la receta existente.
func TestRevisarEImportarVentasHTTP(t *testing.T) {
	excelDe := func(filas ...[]any) string {
		t.Helper()
		f := excelize.NewFile()
		defer func() { _ = f.Close() }()
		_ = f.SetSheetRow("Sheet1", "A1", &[]any{"Nombre", "Cantidad"})
		for i, fila := range filas {
			_ = f.SetSheetRow("Sheet1", fmt.Sprintf("A%d", i+2), &fila)
		}
		buf, err := f.WriteToBuffer()
		if err != nil {
			t.Fatal(err)
		}
		return base64.StdEncoding.EncodeToString(buf.Bytes())
	}
	app := abrirNegocio(t, t.TempDir())
	pedir(t, app, http.MethodPost, "/api/ventas/importar/",
		map[string]any{"archivo_base64": excelDe([]any{"PASTA", 3}), "fecha": "2026-09-04"}, 200, nil)

	cuerpo := map[string]any{"archivo_base64": excelDe([]any{"PASTAS", 2}), "fecha": "2026-09-05"}
	var rev struct {
		Ventas    int `json:"ventas"`
		SinReceta []struct {
			Nombre    string   `json:"nombre"`
			Parecidas []string `json:"parecidas"`
		} `json:"sin_receta"`
	}
	pedir(t, app, http.MethodPost, "/api/ventas/importar/revisar", cuerpo, 200, &rev)
	if rev.Ventas != 1 || len(rev.SinReceta) != 1 || !slices.Equal(rev.SinReceta[0].Parecidas, []string{"PASTA"}) {
		t.Fatalf("revisión = %+v", rev)
	}
	pedir(t, app, http.MethodPost, "/api/ventas/importar/revisar",
		map[string]any{"archivo_base64": cuerpo["archivo_base64"], "fecha": ""}, 422, nil)

	delDia := func() []struct {
		Receta string `json:"receta_nombre"`
	} {
		t.Helper()
		var vs []struct {
			Receta string `json:"receta_nombre"`
		}
		pedir(t, app, http.MethodGet, "/api/ventas/?fecha=2026-09-05", nil, 200, &vs)
		return vs
	}
	if vs := delDia(); len(vs) != 0 {
		t.Fatalf("revisar escribió ventas: %+v", vs)
	}

	cuerpo["equivalencias"] = map[string]string{"PASTAS": "NO EXISTE"}
	pedir(t, app, http.MethodPost, "/api/ventas/importar/", cuerpo, 422, nil)
	cuerpo["equivalencias"] = map[string]string{"PASTAS": "PASTA"}
	pedir(t, app, http.MethodPost, "/api/ventas/importar/", cuerpo, 200, nil)
	if vs := delDia(); len(vs) != 1 || vs[0].Receta != "PASTA" {
		t.Fatalf("ventas del día = %+v", vs)
	}

	var dias []struct {
		Fecha    string `json:"fecha"`
		Unidades int    `json:"unidades"`
	}
	pedir(t, app, http.MethodGet, "/api/ventas/dias?desde=2026-09-03&hasta=2026-09-05", nil, 200, &dias)
	if len(dias) != 3 || dias[0].Fecha != "2026-09-05" || dias[0].Unidades != 2 || dias[2].Unidades != 0 {
		t.Fatalf("días = %+v", dias)
	}
	pedir(t, app, http.MethodGet, "/api/ventas/dias?desde=x&hasta=2026-09-05", nil, 422, nil)

	// Deshacer un borrado: vuelven todas o ninguna.
	venta := map[string]any{"receta_nombre": "PASTA", "cantidad": 4, "fecha": "2026-09-05"}
	pedir(t, app, http.MethodPost, "/api/ventas/multiples", map[string]any{"ventas": []any{venta, venta}}, 201, nil)
	pedir(t, app, http.MethodPost, "/api/ventas/multiples", map[string]any{"ventas": []any{venta, map[string]any{"receta_nombre": "PASTA"}}}, 422, nil)
	if vs := delDia(); len(vs) != 3 {
		t.Fatalf("ventas tras restaurar = %d, se esperaban 3", len(vs))
	}
}
