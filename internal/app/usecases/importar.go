package usecases

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
	"github.com/Rob102194/control_ipv_tool/internal/core/ports"
)

// ImportProductoItem es una fila de importación de productos.
type ImportProductoItem struct {
	Nombre       string
	UnidadMedida string
}

// ImportRecetaItem es una fila de importación de recetas (una por ingrediente;
// sin ingredientes -> ProductoNombre == "").
type ImportRecetaItem struct {
	RecetaNombre   string
	ProductoNombre string
	UnidadMedida   string
	AreaNombre     string
	Cantidad       float64
}

// ImportVentaItem es una fila de importación de ventas ya parseada.
type ImportVentaItem struct {
	Fila           int
	Nombre         string
	Cantidad       float64
	CantidadValida bool
	RawCantidad    string
}

// Importar crea los productos cuyo nombre no exista. NO normaliza los nombres
// (igual que ImportProductosExcel en Python), pero sí registra historial de
// creación, para que "Ordenar por Modificado" los tenga en cuenta.
func (s *ProductoService) Importar(ctx context.Context, items []ImportProductoItem) (ImportResult, error) {
	var res ImportResult
	err := s.UOW.Do(ctx, func(r ports.Repos) error {
		for _, it := range items {
			if strings.TrimSpace(it.Nombre) == "" {
				res.Omitidos++
				continue
			}
			yaExiste, err := existe(r.Productos().BuscarPorNombre(ctx, it.Nombre))
			if err != nil {
				return err
			}
			if yaExiste {
				res.Omitidos++
				continue
			}
			id := s.IDs.New()
			if _, err := r.Productos().Crear(ctx, domain.Producto{
				ID: id, Nombre: it.Nombre, UnidadMedida: it.UnidadMedida,
			}); err != nil {
				return err
			}
			if err := s.registrarCambio(ctx, r, domain.EntidadProducto, id, "Creación", "",
				fmt.Sprintf("Producto '%s' creado (importado)", it.Nombre)); err != nil {
				return err
			}
			res.Creados++
		}
		return nil
	})
	return res, err
}

// Importar agrupa las filas por receta, crea los productos y áreas que falten
// (por nombre, sin normalizar) y crea las recetas que no existan. Omite las
// recetas ya existentes. Misma lógica que ImportRecetasExcel en Python.
func (s *RecetaService) Importar(ctx context.Context, rows []ImportRecetaItem) (ImportResult, error) {
	var res ImportResult
	err := s.UOW.Do(ctx, func(r ports.Repos) error {
		prodCache := map[string]string{}
		areaCache := map[string]string{}

		type acumulada struct {
			nombre string
			ings   []domain.Ingrediente
			skip   bool
		}
		recetas := map[string]*acumulada{}
		var orden []string

		for _, row := range rows {
			rn := strings.TrimSpace(row.RecetaNombre)
			if rn == "" {
				continue
			}
			a, vista := recetas[rn]
			if !vista {
				yaExiste, err := existe(r.Recetas().BuscarPorNombre(ctx, rn))
				if err != nil {
					return err
				}
				a = &acumulada{nombre: rn, skip: yaExiste}
				recetas[rn] = a
				if yaExiste {
					res.Omitidos++
				} else {
					orden = append(orden, rn)
				}
			}
			if a.skip || strings.TrimSpace(row.ProductoNombre) == "" {
				continue
			}
			prodID, err := s.resolverProducto(ctx, r, prodCache, row.ProductoNombre, row.UnidadMedida)
			if err != nil {
				return err
			}
			areaID, err := s.resolverArea(ctx, r, areaCache, row.AreaNombre)
			if err != nil {
				return err
			}
			a.ings = append(a.ings, domain.Ingrediente{ProductoID: prodID, AreaID: areaID, Cantidad: row.Cantidad})
		}

		for _, rn := range orden {
			a := recetas[rn]
			rec := domain.Receta{ID: s.IDs.New(), Nombre: a.nombre, Activa: true, Ingredientes: a.ings}
			for i := range rec.Ingredientes {
				rec.Ingredientes[i].ID = s.IDs.New()
				rec.Ingredientes[i].RecetaID = rec.ID
			}
			if _, err := r.Recetas().Crear(ctx, rec); err != nil {
				return err
			}
			if err := s.registrarCambio(ctx, r, domain.EntidadReceta, rec.ID, "Creación", "",
				fmt.Sprintf("Receta '%s' creada (importada)", rec.Nombre)); err != nil {
				return err
			}
			res.Creados++
		}
		return nil
	})
	return res, err
}

func (s *RecetaService) resolverProducto(ctx context.Context, r ports.Repos, cache map[string]string, nombre, unidad string) (string, error) {
	if id, ok := cache[nombre]; ok {
		return id, nil
	}
	p, err := r.Productos().BuscarPorNombre(ctx, nombre)
	if err == nil {
		cache[nombre] = p.ID
		return p.ID, nil
	}
	if !errors.Is(err, ports.ErrNoEncontrado) {
		return "", err
	}
	nuevo, err := r.Productos().Crear(ctx, domain.Producto{ID: s.IDs.New(), Nombre: nombre, UnidadMedida: unidad})
	if err != nil {
		return "", err
	}
	cache[nombre] = nuevo.ID
	return nuevo.ID, nil
}

func (s *RecetaService) resolverArea(ctx context.Context, r ports.Repos, cache map[string]string, nombre string) (string, error) {
	if id, ok := cache[nombre]; ok {
		return id, nil
	}
	a, err := r.Areas().BuscarPorNombre(ctx, nombre)
	if err == nil {
		cache[nombre] = a.ID
		return a.ID, nil
	}
	if !errors.Is(err, ports.ErrNoEncontrado) {
		return "", err
	}
	nueva, err := r.Areas().Crear(ctx, domain.Area{ID: s.IDs.New(), Nombre: nombre})
	if err != nil {
		return "", err
	}
	cache[nombre] = nueva.ID
	return nueva.ID, nil
}

// ModoImportVentas decide qué hacer si la fecha ya tiene ventas.
type ModoImportVentas string

const (
	// ImportVentasPreguntar no escribe nada y devuelve VentasExistentesError.
	ImportVentasPreguntar  ModoImportVentas = ""
	ImportVentasReemplazar ModoImportVentas = "reemplazar"
	ImportVentasAgregar    ModoImportVentas = "agregar"
)

// VentasExistentesError avisa de que la fecha ya tiene ventas: importar sin más
// duplicaría el consumo del día. Es un ConflictError (409) con el dato que
// necesita la interfaz para preguntar al usuario.
type VentasExistentesError struct{ Cantidad int }

func (e *VentasExistentesError) Error() string { return e.Unwrap().Error() }

func (e *VentasExistentesError) Unwrap() error {
	return domain.Conflictf("Ya hay ventas registradas en esa fecha (%d). No se importó nada.", e.Cantidad)
}

// cantidadEntera convierte la cantidad de una fila, o devuelve false si tiene
// decimales (la columna ventas.cantidad es INTEGER: truncar 0.5 guardaría una
// venta de 0). Tolera el ruido de coma flotante de las fórmulas de Excel.
func cantidadEntera(c float64) (int, bool) {
	r := math.Round(c)
	if math.Abs(c-r) > 1e-9 || r < 1 || r > math.MaxInt32 {
		return 0, false
	}
	return int(r), true
}

// maxErroresFila acota el mensaje de un archivo con casi todo mal.
const maxErroresFila = 15

// ventasDeFilas valida las filas del archivo y las convierte en ventas de f. Si
// alguna no vale, devuelve un ValidationError con todas las líneas de error. Las
// filas sin nombre no se importan: Revisar avisa de ellas.
func (s *VentaService) ventasDeFilas(rows []ImportVentaItem, f domain.Date) ([]domain.Venta, error) {
	var errsFila []string
	var aCrear []domain.Venta
	for _, row := range rows {
		if row.Nombre == "" {
			continue
		}
		cant, motivo := cantidadDeFila(row)
		if motivo != "" {
			errsFila = append(errsFila, fmt.Sprintf("Fila %d, %s: %s", row.Fila, row.Nombre, motivo))
			continue
		}
		aCrear = append(aCrear, domain.Venta{
			ID: s.IDs.New(), RecetaNombre: row.Nombre, Cantidad: cant, Fecha: f,
		})
	}
	if n := len(errsFila); n > 0 {
		if n > maxErroresFila {
			errsFila = append(errsFila[:maxErroresFila], fmt.Sprintf("Y %d filas más con errores.", n-maxErroresFila))
		}
		return nil, &domain.ValidationError{
			Msg: "Corrige estas filas en el Excel, guárdalo y vuelve a elegirlo:\n" + strings.Join(errsFila, "\n"),
		}
	}
	// Con "reemplazar", un archivo vacío borraría las ventas del día.
	if len(aCrear) == 0 {
		return nil, &domain.ValidationError{Msg: "El archivo no contiene ventas."}
	}
	return aCrear, nil
}

// cantidadDeFila devuelve la cantidad de una fila o el motivo por el que no vale.
func cantidadDeFila(row ImportVentaItem) (cant int, motivo string) {
	dice := strings.Replace(row.RawCantidad, ".", ",", 1)
	if row.CantidadValida {
		if c, ok := cantidadEntera(row.Cantidad); ok {
			return c, ""
		}
		if row.Cantidad > math.MaxInt32 {
			return 0, fmt.Sprintf("la cantidad es demasiado grande (dice %s).", dice)
		}
		return 0, fmt.Sprintf("la cantidad debe ser un número entero, sin decimales (dice %s).", dice)
	}
	if strings.TrimSpace(row.RawCantidad) == "" {
		return 0, "falta la cantidad."
	}
	if _, err := strconv.ParseFloat(row.RawCantidad, 64); err == nil {
		return 0, fmt.Sprintf("la cantidad debe ser mayor que cero (dice %s).", dice)
	}
	return 0, fmt.Sprintf("la cantidad no es un número (dice «%s»).", row.RawCantidad)
}

// Importar crea automáticamente las recetas cuyo nombre no exista (sin
// ingredientes) y luego inserta las ventas. Si alguna fila tiene una cantidad
// inválida, no inserta nada y devuelve un ValidationError con todas las líneas
// de error. A diferencia de la versión Python, rechaza cantidades con decimales
// y no repite la importación de una fecha sin que se elija un modo.
func (s *VentaService) Importar(ctx context.Context, rows []ImportVentaItem, fecha *domain.Date, modo ModoImportVentas) (ImportVentasResult, error) {
	switch modo {
	case ImportVentasPreguntar, ImportVentasReemplazar, ImportVentasAgregar:
	default:
		return ImportVentasResult{}, domain.Invalid("si_existen", "debe ser 'reemplazar' o 'agregar'")
	}
	f := s.Clock.Today()
	if fecha != nil && !fecha.IsZero() {
		f = *fecha
	}

	// El archivo se valida entero antes de mirar la BD: no tiene sentido
	// preguntar si reemplazar por algo que no se puede importar.
	aCrear, err := s.ventasDeFilas(rows, f)
	if err != nil {
		return ImportVentasResult{}, err
	}

	var result ImportVentasResult
	err = s.UOW.Do(ctx, func(r ports.Repos) error {
		previas, err := r.Ventas().ListarPorFecha(ctx, f)
		if err != nil {
			return err
		}
		if len(previas) > 0 {
			switch modo {
			case ImportVentasPreguntar:
				return &VentasExistentesError{Cantidad: len(previas)}
			case ImportVentasReemplazar:
				ids := make([]string, len(previas))
				for i, v := range previas {
					ids[i] = v.ID
				}
				if err := r.Ventas().EliminarMultiples(ctx, ids); err != nil {
					return err
				}
			}
		}

		existentes, err := r.Recetas().Listar(ctx, ports.ListarRecetasOpts{})
		if err != nil {
			return err
		}
		enDB := make(map[string]bool, len(existentes))
		for _, rec := range existentes {
			enDB[rec.Nombre] = true
		}

		var nuevas []domain.Receta
		vistas := map[string]bool{}
		for _, v := range aCrear {
			if enDB[v.RecetaNombre] || vistas[v.RecetaNombre] {
				continue
			}
			vistas[v.RecetaNombre] = true
			nuevas = append(nuevas, domain.Receta{ID: s.IDs.New(), Nombre: v.RecetaNombre, Activa: true})
		}
		if len(nuevas) > 0 {
			if _, err := r.Recetas().CrearMultiples(ctx, nuevas); err != nil {
				return err
			}
			for _, rec := range nuevas {
				if err := s.registrarCambio(ctx, r, domain.EntidadReceta, rec.ID, "Creación", "",
					fmt.Sprintf("Receta '%s' creada (importada)", rec.Nombre)); err != nil {
					return err
				}
			}
		}
		if _, err := r.Ventas().CrearMultiples(ctx, aCrear); err != nil {
			return err
		}
		result = ImportVentasResult{Ventas: aCrear, NuevasRecetas: nuevas}
		return nil
	})
	if err != nil {
		return ImportVentasResult{}, err
	}
	return result, nil
}

// existe traduce el resultado de una búsqueda por identidad a un booleano:
// nil -> true, ports.ErrNoEncontrado -> false, otro error -> se propaga.
// Se llama pasándole directamente el (valor, error) de la búsqueda.
func existe[T any](_ T, err error) (bool, error) {
	if err == nil {
		return true, nil
	}
	if errors.Is(err, ports.ErrNoEncontrado) {
		return false, nil
	}
	return false, err
}
