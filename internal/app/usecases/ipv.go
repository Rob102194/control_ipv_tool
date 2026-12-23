package usecases

import (
	"context"

	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
	"github.com/Rob102194/control_ipv_tool/internal/core/ports"
)

// IPVService reúne los casos de uso del inventario diario (IPV).
type IPVService struct{ Deps }

// ObtenerEstado devuelve el estado del IPV de una fecha, indexado por nombre de
// área. Si no hay registros guardados, construye una plantilla a partir del
// modelo de cada área, con `inicio` arrastrado del final físico del día anterior.
func (s *IPVService) ObtenerEstado(ctx context.Context, fecha domain.Date) (map[string][]InventarioFilaView, error) {
	areas, err := s.Repos.Areas().Listar(ctx)
	if err != nil {
		return nil, err
	}
	existentes, err := s.Repos.InventarioDiario().ListarPorFecha(ctx, fecha)
	if err != nil {
		return nil, err
	}
	productos, err := s.Repos.Productos().Listar(ctx, ports.OrdenProductoNombre)
	if err != nil {
		return nil, err
	}
	prodByID := make(map[string]domain.Producto, len(productos))
	for _, p := range productos {
		prodByID[p.ID] = p
	}
	areaByID := make(map[string]domain.Area, len(areas))
	for _, a := range areas {
		areaByID[a.ID] = a
	}

	result := make(map[string][]InventarioFilaView, len(areas))
	for _, a := range areas {
		result[a.Nombre] = []InventarioFilaView{}
	}

	if len(existentes) == 0 {
		modelo, err := s.Repos.ModelosIPV().Listar(ctx)
		if err != nil {
			return nil, err
		}
		modeloByArea := make(map[string][]domain.ModeloIPV)
		for _, m := range modelo {
			modeloByArea[m.AreaID] = append(modeloByArea[m.AreaID], m)
		}
		for _, a := range areas {
			for _, m := range modeloByArea[a.ID] {
				p, ok := prodByID[m.ProductoID]
				if !ok {
					continue
				}
				inicio, err := s.Repos.InventarioDiario().FinalFisicoDiaAnterior(ctx, fecha, a.ID, p.ID)
				if err != nil {
					return nil, err
				}
				result[a.Nombre] = append(result[a.Nombre], InventarioFilaView{
					ID: s.IDs.New(), Fecha: fecha, AreaID: a.ID, ProductoID: p.ID,
					Inicio: inicio, ProductoNombre: p.Nombre, AreaNombre: a.Nombre, Comentario: "",
				})
			}
		}
		return result, nil
	}

	for _, iv := range existentes {
		a, ok := areaByID[iv.AreaID]
		if !ok {
			continue
		}
		nombreProd := "Producto no encontrado"
		if p, ok := prodByID[iv.ProductoID]; ok {
			nombreProd = p.Nombre
		}
		result[a.Nombre] = append(result[a.Nombre], viewFromDomain(iv, nombreProd, a.Nombre))
	}
	return result, nil
}

// AjusteModelo es lo que separa una hoja guardada del modelo de área actual.
type AjusteModelo struct {
	// Cambiado indica que sobran o faltan productos, o que el orden es otro.
	Cambiado bool
	// Nuevas son los renglones del modelo que la hoja no tiene.
	Nuevas []InventarioFilaView
	// Orden son los productos del modelo de cada área (por area_id), en orden.
	Orden map[string][]string
	// Sobran son los renglones de la hoja que ya no están en el modelo.
	Sobran []RenglonRef
}

// RenglonRef identifica un renglón de una hoja guardada.
type RenglonRef struct {
	Fecha      domain.Date
	AreaID     string
	ProductoID string
}

// CompararConModelo compara la hoja guardada de una fecha con el modelo actual.
// Los renglones nuevos llevan el inicio del cierre anterior y el consumo de las
// ventas. No persiste nada. Sin hoja guardada no hay cambios: la plantilla de
// ObtenerEstado ya sale del modelo actual.
func (s *IPVService) CompararConModelo(ctx context.Context, fecha domain.Date) (AjusteModelo, error) {
	vacio := AjusteModelo{Nuevas: []InventarioFilaView{}, Orden: map[string][]string{}, Sobran: []RenglonRef{}}
	existentes, err := s.Repos.InventarioDiario().ListarPorFecha(ctx, fecha)
	if err != nil || len(existentes) == 0 {
		return vacio, err
	}
	enHoja := make(map[domain.ConsumoKey]bool, len(existentes))
	for _, iv := range existentes {
		enHoja[domain.ConsumoKey{ProductoID: iv.ProductoID, AreaID: iv.AreaID}] = true
	}
	areas, err := s.Repos.Areas().Listar(ctx)
	if err != nil {
		return vacio, err
	}
	productos, err := s.Repos.Productos().Listar(ctx, ports.OrdenProductoNombre)
	if err != nil {
		return vacio, err
	}
	prodByID := make(map[string]domain.Producto, len(productos))
	for _, p := range productos {
		prodByID[p.ID] = p
	}
	modelo, err := s.Repos.ModelosIPV().Listar(ctx)
	if err != nil {
		return vacio, err
	}
	consumo, err := s.CalcularConsumo(ctx, fecha)
	if err != nil {
		return vacio, err
	}

	out := vacio
	for _, a := range areas {
		// Posición en el modelo de cada producto del área.
		posicion := make(map[string]int)
		for _, m := range modelo {
			p, ok := prodByID[m.ProductoID]
			if m.AreaID != a.ID || !ok {
				continue
			}
			posicion[p.ID] = len(out.Orden[a.ID])
			out.Orden[a.ID] = append(out.Orden[a.ID], p.ID)
			if enHoja[domain.ConsumoKey{ProductoID: p.ID, AreaID: a.ID}] {
				continue
			}
			inicio, err := s.Repos.InventarioDiario().FinalFisicoDiaAnterior(ctx, fecha, a.ID, p.ID)
			if err != nil {
				return vacio, err
			}
			out.Nuevas = append(out.Nuevas, InventarioFilaView{
				ID: s.IDs.New(), Fecha: fecha, AreaID: a.ID, ProductoID: p.ID,
				Inicio: inicio, Consumo: consumo[p.ID+"|"+a.ID],
				ProductoNombre: p.Nombre, AreaNombre: a.Nombre,
			})
		}
		ultima := -1
		for _, iv := range existentes {
			i, ok := posicion[iv.ProductoID]
			if iv.AreaID != a.ID {
				continue
			}
			if !ok {
				out.Sobran = append(out.Sobran, RenglonRef{Fecha: fecha, AreaID: a.ID, ProductoID: iv.ProductoID})
				continue
			}
			if i < ultima {
				out.Cambiado = true
			}
			ultima = i
		}
	}
	out.Nuevas = s.Recalcular(out.Nuevas)
	out.Cambiado = out.Cambiado || len(out.Nuevas) > 0 || len(out.Sobran) > 0
	return out, nil
}

// CalcularConsumo reparte las ventas del día en consumo por producto y área.
// Devuelve un mapa con claves "producto_id|area_id" (formato de la versión Python).
func (s *IPVService) CalcularConsumo(ctx context.Context, fecha domain.Date) (map[string]float64, error) {
	ventas, err := s.Repos.Ventas().ListarPorFecha(ctx, fecha)
	if err != nil {
		return nil, err
	}
	recetas, err := s.Repos.Recetas().Listar(ctx, ports.ListarRecetasOpts{})
	if err != nil {
		return nil, err
	}
	porNombre := make(map[string]domain.Receta, len(recetas))
	for _, r := range recetas {
		porNombre[r.Nombre] = r
	}
	consumo := domain.CalcularConsumo(ventas, porNombre)
	out := make(map[string]float64, len(consumo))
	for k, v := range consumo {
		out[k.ProductoID+"|"+k.AreaID] = v
	}
	return out, nil
}

// Recalcular recalcula final_teorico y diferencia de cada fila, sin persistir.
// Es el caso de uso del endpoint /ipv/calcular (nuevo en la versión Go).
func (s *IPVService) Recalcular(filas []InventarioFilaView) []InventarioFilaView {
	for i := range filas {
		d := filas[i].toDomain()
		d.CalcularDiferencias()
		filas[i].FinalTeorico = d.FinalTeorico
		filas[i].Diferencia = d.Diferencia
	}
	return filas
}

// Guardar hace upsert del IPV de un día. Recalcula final_teorico y diferencia en
// el servidor; los valores enviados en esos campos se ignoran. Los renglones de
// quitar se borran en la misma transacción.
func (s *IPVService) Guardar(ctx context.Context, filas []InventarioFilaView, quitar ...RenglonRef) ([]InventarioFilaView, error) {
	dominio := make([]domain.InventarioDiario, len(filas))
	for i := range filas {
		d := filas[i].toDomain()
		if d.ID == "" {
			d.ID = s.IDs.New()
		}
		d.CalcularDiferencias()
		dominio[i] = d
		filas[i].ID = d.ID
		filas[i].FinalTeorico = d.FinalTeorico
		filas[i].Diferencia = d.Diferencia
	}
	err := s.UOW.Do(ctx, func(r ports.Repos) error {
		for _, q := range quitar {
			if err := r.InventarioDiario().Eliminar(ctx, q.Fecha, q.AreaID, q.ProductoID); err != nil {
				return err
			}
		}
		return r.InventarioDiario().GuardarTodos(ctx, dominio)
	})
	if err != nil {
		return nil, err
	}
	return filas, nil
}

// ObtenerModelos devuelve los modelos de IPV indexados por area_id.
func (s *IPVService) ObtenerModelos(ctx context.Context) (map[string][]ModeloItem, error) {
	rows, err := s.Repos.ModelosIPV().Listar(ctx)
	if err != nil {
		return nil, err
	}
	out := make(map[string][]ModeloItem)
	for _, m := range rows {
		out[m.AreaID] = append(out[m.AreaID], ModeloItem{ProductoID: m.ProductoID, Orden: m.Orden})
	}
	return out, nil
}

// GuardarModelo reemplaza por completo el modelo de IPV de un área.
func (s *IPVService) GuardarModelo(ctx context.Context, areaID string, items []ModeloItem) error {
	filas := make([]domain.ModeloIPV, len(items))
	for i, it := range items {
		filas[i] = domain.ModeloIPV{
			ID: s.IDs.New(), AreaID: areaID, ProductoID: it.ProductoID, Orden: it.Orden,
		}
	}
	return s.UOW.Do(ctx, func(r ports.Repos) error {
		return r.ModelosIPV().GuardarModelo(ctx, areaID, filas)
	})
}

// FechasConRegistros devuelve las fechas con IPV guardado, de más reciente a más
// antigua.
func (s *IPVService) FechasConRegistros(ctx context.Context) ([]domain.Date, error) {
	return s.Repos.InventarioDiario().FechasConRegistros(ctx)
}
