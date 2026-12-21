package httpapi

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"

	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
)

// maxArchivoBytes: un backup de la BD, en Base64, puede pasar de maxBodyBytes.
const maxArchivoBytes = 256 << 20

// Guardar en disco los archivos que genera la app (reporte PDF, Excel,
// backups). En el navegador basta con una descarga, pero la ventana de
// escritorio en macOS las ignora: allí el archivo viaja en Base64 (ver
// decodeArchivo) y se escribe donde diga el diálogo «Guardar como».

// archivosDisponible le dice al frontend qué camino usar.
func (a *api) archivosDisponible(w http.ResponseWriter, _ *http.Request) {
	respondJSON(w, http.StatusOK, map[string]bool{"disponible": a.saveDialog != nil})
}

func (a *api) archivosGuardar(w http.ResponseWriter, r *http.Request) {
	if a.saveDialog == nil {
		a.fail(w, r, domain.NotFoundf("guardar con un diálogo no está disponible en este modo"))
		return
	}
	var in struct {
		Nombre        string `json:"nombre"`
		ArchivoBase64 string `json:"archivo_base64"`
	}
	if !a.decodeHasta(w, r, &in, maxArchivoBytes) {
		return
	}
	if in.Nombre == "" || in.Nombre != filepath.Base(in.Nombre) {
		a.fail(w, r, domain.Invalid("nombre", "el nombre del archivo no es válido"))
		return
	}
	datos, ok := a.decodeArchivo(w, r, in.ArchivoBase64)
	if !ok {
		return
	}
	ruta, err := a.saveDialog(r.Context(), in.Nombre)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	// ruta vacía: la persona canceló.
	if ruta != "" {
		if err := escribirArchivo(ruta, datos); err != nil {
			a.logger.Error("no se pudo guardar el archivo", "ruta", ruta, "err", err)
			a.fail(w, r, domain.Conflictf("no se pudo escribir en %s: comprueba que no esté abierto y que la carpeta permita guardar", ruta))
			return
		}
	}
	respondJSON(w, http.StatusOK, map[string]string{"ruta": ruta})
}

// escribirArchivo escribe en un temporal y lo renombra: si falla, el archivo
// que se iba a reemplazar queda como estaba.
func escribirArchivo(ruta string, datos []byte) error {
	tmp, err := os.CreateTemp(filepath.Dir(ruta), ".control-ipv-*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(tmp.Name()) }()
	_, errEscribir := tmp.Write(datos)
	errPermisos := tmp.Chmod(0o644)
	errCerrar := tmp.Close()
	for _, err := range []error{errEscribir, errPermisos, errCerrar} {
		if err != nil {
			return fmt.Errorf("escribiendo %s: %w", ruta, err)
		}
	}
	return os.Rename(tmp.Name(), ruta)
}
