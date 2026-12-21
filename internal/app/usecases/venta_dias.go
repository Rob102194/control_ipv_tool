package usecases

import (
	"context"
	"math"
	"sort"

	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
	"github.com/Rob102194/control_ipv_tool/internal/core/ports"
)

// EstadoHoja relaciona las ventas de un día con su hoja IPV guardada.
type EstadoHoja string

const (
	HojaSinGuardar EstadoHoja = "sin_hoja"
	HojaAlDia      EstadoHoja = "al_dia"
	// HojaDesactualizada: el consumo guardado no coincide con el que sale hoy
	// de las ventas y las recetas.
	HojaDesactualizada EstadoHoja = "desactualizada"
)

// maxDiasResumen acota ResumenDias: cada día cuesta dos consultas.
const maxDiasResumen = 62

// ResumenDiaVentas es un renglón de la lista de días.
type ResumenDiaVentas struct {
	Fecha    domain.Date
	Ventas   int
	Unidades int
	Hoja     EstadoHoja
	// RecetasSinIngredientes son las recetas vendidas ese día que no descuentan
	// nada del inventario, por orden alfabético.
	RecetasSinIngredientes []string
}

// ListarPorFecha devuelve las ventas de un día.
func (s *VentaService) ListarPorFecha(ctx context.Context, f domain.Date) ([]domain.Venta, error) {
	return s.Repos.Ventas().ListarPorFecha(ctx, f)
}

// ResumenDias resume las ventas de cada día entre desde y hasta (incluidos),
// del más reciente al más antiguo. También devuelve los días sin ventas: lo que
// falta por importar se ve igual que lo importado.
func (s *VentaService) ResumenDias(ctx context.Context, desde, hasta domain.Date) ([]ResumenDiaVentas, error) {
	if hasta.Before(desde) {
		return nil, &domain.ValidationError{Msg: "La fecha final es anterior a la inicial."}
	}
	if desde.AddDays(maxDiasResumen).Before(hasta) {
		return nil, &domain.ValidationError{Msg: "El periodo es demasiado largo."}
	}
	recetas, err := s.Repos.Recetas().Listar(ctx, ports.ListarRecetasOpts{})
	if err != nil {
		return nil, err
	}
	porNombre := make(map[string]domain.Receta, len(recetas))
	for _, r := range recetas {
		porNombre[r.Nombre] = r
	}

	var out []ResumenDiaVentas
	for f := hasta; !f.Before(desde); f = f.AddDays(-1) {
		ventas, err := s.Repos.Ventas().ListarPorFecha(ctx, f)
		if err != nil {
			return nil, err
		}
		filas, err := s.Repos.InventarioDiario().ListarPorFecha(ctx, f)
		if err != nil {
			return nil, err
		}
		d := ResumenDiaVentas{Fecha: f, Ventas: len(ventas), RecetasSinIngredientes: []string{}}
		vistas := map[string]bool{}
		for _, v := range ventas {
			d.Unidades += v.Cantidad
			if !vistas[v.RecetaNombre] && len(porNombre[v.RecetaNombre].Ingredientes) == 0 {
				vistas[v.RecetaNombre] = true
				d.RecetasSinIngredientes = append(d.RecetasSinIngredientes, v.RecetaNombre)
			}
		}
		sort.Strings(d.RecetasSinIngredientes)
		d.Hoja = estadoHoja(filas, domain.CalcularConsumo(ventas, porNombre))
		out = append(out, d)
	}
	return out, nil
}

// estadoHoja compara con el mismo criterio que la hoja IPV al abrirla
// (consumoDistinto en useIPV.js), con una tolerancia de media milésima. Un
// producto sin consumo calculado cuenta como cero: si se borraron las ventas que
// lo gastaban, su consumo guardado ya no sale de ninguna venta.
func estadoHoja(filas []domain.InventarioDiario, consumo map[domain.ConsumoKey]float64) EstadoHoja {
	if len(filas) == 0 {
		return HojaSinGuardar
	}
	for _, fila := range filas {
		c := consumo[domain.ConsumoKey{ProductoID: fila.ProductoID, AreaID: fila.AreaID}]
		if math.Abs(c-fila.Consumo) > 0.0005 {
			return HojaDesactualizada
		}
	}
	return HojaAlDia
}
