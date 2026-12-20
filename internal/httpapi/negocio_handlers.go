package httpapi

import (
	"context"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
	"github.com/Rob102194/control_ipv_tool/internal/platform"
)

// NegociosManager es el contrato que necesita la capa HTTP para /api/negocios.
// Lo implementa appboot.GestorNegocios; es una interfaz por el mismo motivo que
// BackupManager (evitar un ciclo de imports).
type NegociosManager interface {
	// Listar devuelve los negocios y el id del activo.
	Listar(ctx context.Context) ([]platform.Negocio, string)
	// Aviso es el problema ocurrido al arrancar, o "".
	Aviso() string
	Crear(ctx context.Context, nombre string) (platform.Negocio, error)
	Activar(ctx context.Context, id string) error
	Quitar(id string) error
	// ValidarNombre y NombreCambiado rodean al cambio de nombre del negocio
	// activo, que se hace por /api/configuracion.
	ValidarNombre(ctx context.Context, nombre string) error
	NombreCambiado(ctx context.Context)
}

type negocioDTO struct {
	ID     string `json:"id"`
	Nombre string `json:"nombre"`
	// Principal: no se puede quitar de la lista.
	Principal bool `json:"principal"`
}

type negociosDTO struct {
	// Disponible es false en los despliegues sin selector de negocios.
	Disponible bool         `json:"disponible"`
	Activo     string       `json:"activo"`
	Aviso      string       `json:"aviso"`
	Negocios   []negocioDTO `json:"negocios"`
}

type negocioCreateDTO struct {
	Nombre string `json:"nombre"`
}

func toNegocioDTO(n platform.Negocio) negocioDTO {
	return negocioDTO{ID: n.ID, Nombre: n.Nombre, Principal: n.ID == platform.NegocioPrincipal}
}

// conNegocios responde con un error si el despliegue no tiene selector.
func (a *api) conNegocios(w http.ResponseWriter, r *http.Request) bool {
	if a.negocios == nil {
		a.fail(w, r, domain.NotFoundf("cambiar de negocio no está disponible en este modo"))
		return false
	}
	return true
}

func (a *api) negociosList(w http.ResponseWriter, r *http.Request) {
	out := negociosDTO{Negocios: []negocioDTO{}}
	if a.negocios != nil {
		ns, activo := a.negocios.Listar(r.Context())
		out.Disponible, out.Activo, out.Aviso = true, activo, a.negocios.Aviso()
		for _, n := range ns {
			out.Negocios = append(out.Negocios, toNegocioDTO(n))
		}
	}
	respondJSON(w, http.StatusOK, out)
}

func (a *api) negociosCreate(w http.ResponseWriter, r *http.Request) {
	var in negocioCreateDTO
	if !a.conNegocios(w, r) || !a.decode(w, r, &in) {
		return
	}
	n, err := a.negocios.Crear(r.Context(), in.Nombre)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	respondJSON(w, http.StatusCreated, toNegocioDTO(n))
}

func (a *api) negociosActivar(w http.ResponseWriter, r *http.Request) {
	if !a.conNegocios(w, r) {
		return
	}
	if err := a.negocios.Activar(r.Context(), chi.URLParam(r, "id")); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) negociosQuitar(w http.ResponseWriter, r *http.Request) {
	if !a.conNegocios(w, r) {
		return
	}
	if err := a.negocios.Quitar(chi.URLParam(r, "id")); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
