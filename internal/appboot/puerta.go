package appboot

import (
	"context"
	"sync"
	"time"

	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
)

// puerta cuenta las peticiones en curso y permite cerrar el paso hasta que
// terminen todas. Es un RWMutex en el que la espera del escritor tiene límite y
// los lectores que llegan mientras tanto se rechazan en vez de quedarse
// esperando (acabarían ejecutándose contra el negocio equivocado).
type puerta struct {
	mu      sync.Mutex
	dentro  int
	cerrada bool
	vacia   chan struct{} // se cierra al salir la última petición; nil si nadie espera
}

func (p *puerta) entrar() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.cerrada {
		return false
	}
	p.dentro++
	return true
}

func (p *puerta) salir() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.dentro--
	if p.dentro == 0 && p.vacia != nil {
		close(p.vacia)
		p.vacia = nil
	}
}

// cerrar impide entrar y espera a que salgan todos. Si no da tiempo, vuelve a
// abrir y devuelve un error. Solo puede haber una llamada a la vez.
func (p *puerta) cerrar(ctx context.Context, limite time.Duration) error {
	p.mu.Lock()
	p.cerrada = true
	if p.dentro == 0 {
		p.mu.Unlock()
		return nil
	}
	vacia := make(chan struct{})
	p.vacia = vacia
	p.mu.Unlock()

	t := time.NewTimer(limite)
	defer t.Stop()
	select {
	case <-vacia:
		return nil
	case <-ctx.Done():
		p.abrir()
		return ctx.Err()
	case <-t.C:
		p.abrir()
		return domain.Conflictf("Hay operaciones en curso. Espera a que terminen y vuelve a intentarlo.")
	}
}

func (p *puerta) abrir() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.cerrada = false
	p.vacia = nil
}
