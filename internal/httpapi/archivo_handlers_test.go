package httpapi

import (
	"context"
	"encoding/base64"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Rob102194/control_ipv_tool/internal/app/usecases"
)

func TestArchivosGuardar(t *testing.T) {
	destino := filepath.Join(t.TempDir(), "reporte.pdf")
	elegido := destino
	router := func(dialogo func(context.Context, string) (string, error)) http.Handler {
		return NewRouter(Deps{
			Logger:     slog.New(slog.NewTextHandler(io.Discard, nil)),
			Services:   &usecases.Services{},
			SaveDialog: dialogo,
		})
	}
	conDialogo := router(func(context.Context, string) (string, error) { return elegido, nil })

	// Más grande que el límite normal de las peticiones, como un backup.
	contenido := strings.Repeat("x", maxBodyBytes+1)
	cuerpo := func(nombre string) string {
		return `{"nombre":"` + nombre + `","archivo_base64":"` + base64.StdEncoding.EncodeToString([]byte(contenido)) + `"}`
	}
	pedir := func(h http.Handler, metodo, body string) (int, string) {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(metodo, "/api/archivos", strings.NewReader(body)))
		return w.Code, w.Body.String()
	}

	if code, out := pedir(conDialogo, "POST", cuerpo("reporte.pdf")); code != http.StatusOK {
		t.Fatalf("guardar: %d %s", code, out)
	}
	if got, err := os.ReadFile(destino); err != nil || string(got) != contenido {
		t.Fatalf("archivo mal escrito: %d bytes, err %v", len(got), err)
	}

	// Cancelar no escribe nada.
	elegido = ""
	if code, out := pedir(conDialogo, "POST", cuerpo("otro.pdf")); code != http.StatusOK || !strings.Contains(out, `"ruta":""`) {
		t.Fatalf("cancelar: %d %s", code, out)
	}

	if code, out := pedir(conDialogo, "POST", cuerpo("../fuera.pdf")); code != http.StatusUnprocessableEntity {
		t.Fatalf("nombre con ruta: %d %s", code, out)
	}

	enWeb := router(nil)
	if _, out := pedir(enWeb, "GET", ""); !strings.Contains(out, `"disponible":false`) {
		t.Fatalf("en web: %s", out)
	}
	if code, out := pedir(enWeb, "POST", cuerpo("reporte.pdf")); code != http.StatusNotFound {
		t.Fatalf("guardar en web: %d %s", code, out)
	}
}
