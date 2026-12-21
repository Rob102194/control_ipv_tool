package usecases

import (
	"context"
	"slices"
	"sort"
	"strings"

	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
	"github.com/Rob102194/control_ipv_tool/internal/core/ports"
)

// NombreSinReceta es un nombre del archivo que no coincide con ninguna receta.
type NombreSinReceta struct {
	Nombre string
	// Filas y Unidades son las que ese nombre suma en el archivo.
	Filas    int
	Unidades int
	// Igual es la receta que solo se distingue por mayúsculas, tildes o
	// espacios; vacío si no hay.
	Igual string
	// Parecidas son recetas de nombre casi igual, de más a menos parecida.
	Parecidas []string
	// EsTotal: el nombre parece la fila de totales del Excel, no una receta.
	EsTotal bool
}

// FilaSinNombre es una fila con cantidad y sin receta: no se importa.
type FilaSinNombre struct {
	Fila     int
	Cantidad string
}

// RevisionVentas es lo que pasaría al importar un archivo, sin escribir nada.
type RevisionVentas struct {
	Ventas   int
	Unidades int
	// Existentes son las ventas que la fecha ya tiene; Repetidas, cuántas del
	// archivo ya están entre ellas (misma receta y cantidad).
	Existentes int
	Repetidas  int
	SinReceta  []NombreSinReceta
	SinNombre  []FilaSinNombre
	// ConHoja: la fecha ya tiene hoja IPV guardada, que quedará atrás.
	ConHoja bool
	// IgualA es el día cercano que ya tiene casi las mismas ventas (señal de que
	// se eligió el archivo o la fecha de otro día); cero si no hay.
	IgualA domain.Date
}

// Revisar valida el archivo igual que Importar y cuenta lo que cambiaría.
func (s *VentaService) Revisar(ctx context.Context, rows []ImportVentaItem, f domain.Date) (RevisionVentas, error) {
	ventas, err := s.ventasDeFilas(rows, f)
	if err != nil {
		return RevisionVentas{}, err
	}
	previas, err := s.Repos.Ventas().ListarPorFecha(ctx, f)
	if err != nil {
		return RevisionVentas{}, err
	}
	recetas, err := s.Repos.Recetas().Listar(ctx, ports.ListarRecetasOpts{})
	if err != nil {
		return RevisionVentas{}, err
	}
	hoja, err := s.Repos.InventarioDiario().ListarPorFecha(ctx, f)
	if err != nil {
		return RevisionVentas{}, err
	}
	igualA, err := s.diaConLasMismas(ctx, ventas, f)
	if err != nil {
		return RevisionVentas{}, err
	}
	existe := make(map[string]bool, len(recetas))
	nombres := make([]string, len(recetas))
	for i, r := range recetas {
		existe[r.Nombre] = true
		nombres[i] = r.Nombre
	}

	out := RevisionVentas{
		Ventas: len(ventas), Existentes: len(previas), Repetidas: coincidencias(ventas, previas),
		SinReceta: []NombreSinReceta{}, SinNombre: []FilaSinNombre{},
		ConHoja: len(hoja) > 0, IgualA: igualA,
	}
	for _, row := range rows {
		if row.Nombre == "" {
			out.SinNombre = append(out.SinNombre, FilaSinNombre{Fila: row.Fila, Cantidad: row.RawCantidad})
		}
	}
	pos := map[string]int{}
	for _, v := range ventas {
		out.Unidades += v.Cantidad
		if existe[v.RecetaNombre] {
			continue
		}
		i, ok := pos[v.RecetaNombre]
		if !ok {
			i = len(out.SinReceta)
			pos[v.RecetaNombre] = i
			igual, parecidas := buscarParecidas(v.RecetaNombre, nombres)
			out.SinReceta = append(out.SinReceta, NombreSinReceta{Nombre: v.RecetaNombre, Igual: igual, Parecidas: parecidas, EsTotal: esTotal(v.RecetaNombre)})
		}
		out.SinReceta[i].Filas++
		out.SinReceta[i].Unidades += v.Cantidad
	}
	return out, nil
}

// coincidencias cuenta cuántas ventas de a están en b con la misma receta y
// cantidad; cada una de b cuenta una sola vez.
func coincidencias(a, b []domain.Venta) int {
	type renglon struct {
		nombre   string
		cantidad int
	}
	restantes := make(map[renglon]int, len(b))
	for _, v := range b {
		restantes[renglon{v.RecetaNombre, v.Cantidad}]++
	}
	n := 0
	for _, v := range a {
		if k := (renglon{v.RecetaNombre, v.Cantidad}); restantes[k] > 0 {
			restantes[k]--
			n++
		}
	}
	return n
}

const (
	diasCercanos = 7
	// Con menos ventas, que dos días coincidan no significa nada.
	minVentasComparables = 3
)

// diaConLasMismas busca, del más cercano al más lejano, un día de la misma
// semana que ya tenga al menos el 90 % de las ventas del archivo.
func (s *VentaService) diaConLasMismas(ctx context.Context, ventas []domain.Venta, f domain.Date) (domain.Date, error) {
	if len(ventas) < minVentasComparables {
		return domain.Date{}, nil
	}
	for n := 1; n <= diasCercanos; n++ {
		for _, d := range []domain.Date{f.AddDays(-n), f.AddDays(n)} {
			otras, err := s.Repos.Ventas().ListarPorFecha(ctx, d)
			if err != nil {
				return domain.Date{}, err
			}
			if coincidencias(ventas, otras)*10 >= len(ventas)*9 {
				return d, nil
			}
		}
	}
	return domain.Date{}, nil
}

// esTotal reconoce la fila de totales que muchos sistemas ponen al final.
func esTotal(nombre string) bool {
	p := strings.Fields(strings.Trim(normalizarNombre(nombre), ":."))
	return len(p) > 0 && (p[0] == "TOTAL" || p[0] == "TOTALES" || p[0] == "SUBTOTAL" || p[0] == "SUMA")
}

// AplicarDecisiones aplica lo elegido en la revisión: quita las filas de los
// nombres en omitir y cambia los de equivalencias por su receta. La receta tiene
// que existir: si no, se crearía una vacía, que es justo lo que se quería evitar.
func (s *VentaService) AplicarDecisiones(ctx context.Context, rows []ImportVentaItem, equivalencias map[string]string, omitir []string) ([]ImportVentaItem, error) {
	for _, receta := range equivalencias {
		hay, err := existe(s.Repos.Recetas().BuscarPorNombre(ctx, receta))
		if err != nil {
			return nil, err
		}
		if !hay {
			return nil, &domain.ValidationError{Msg: "La receta «" + receta + "» ya no existe. Revisa el archivo otra vez."}
		}
	}
	out := make([]ImportVentaItem, 0, len(rows))
	for _, row := range rows {
		if slices.Contains(omitir, row.Nombre) {
			continue
		}
		if receta, ok := equivalencias[row.Nombre]; ok {
			row.Nombre = receta
		}
		out = append(out, row)
	}
	return out, nil
}

const maxParecidas = 3

func buscarParecidas(nombre string, recetas []string) (igual string, parecidas []string) {
	type candidata struct {
		nombre string
		dist   int
	}
	n := []rune(normalizarNombre(nombre))
	maxDist := min(3, len(n)/4)
	var cs []candidata
	for _, r := range recetas {
		d := distancia(n, []rune(normalizarNombre(r)), maxDist)
		if d == 0 && igual == "" {
			igual = r
		} else if d <= maxDist {
			cs = append(cs, candidata{r, d})
		}
	}
	sort.SliceStable(cs, func(i, j int) bool { return cs[i].dist < cs[j].dist })
	parecidas = []string{}
	for _, c := range cs[:min(maxParecidas, len(cs))] {
		parecidas = append(parecidas, c.nombre)
	}
	return igual, parecidas
}

var sinTildes = strings.NewReplacer(
	"Á", "A", "À", "A", "Â", "A", "Ä", "A", "Ã", "A", "É", "E", "È", "E", "Ê", "E", "Ë", "E",
	"Í", "I", "Ì", "I", "Î", "I", "Ï", "I", "Ó", "O", "Ò", "O", "Ô", "O", "Ö", "O", "Õ", "O",
	"Ú", "U", "Ù", "U", "Û", "U", "Ü", "U", "Ñ", "N", "Ç", "C",
	"\u0300", "", "\u0301", "", "\u0303", "", "\u0308", "",
)

// normalizarNombre iguala mayúsculas, tildes y espacios.
func normalizarNombre(s string) string {
	return sinTildes.Replace(strings.Join(strings.Fields(strings.ToUpper(s)), " "))
}

// distancia es la de Levenshtein; deja de contar al pasar de tope (devuelve
// tope+1).
func distancia(a, b []rune, tope int) int {
	if len(a)-len(b) > tope || len(b)-len(a) > tope {
		return tope + 1
	}
	fila := make([]int, len(b)+1)
	for j := range fila {
		fila[j] = j
	}
	for i := 1; i <= len(a); i++ {
		diag := fila[0]
		fila[0] = i
		menor := fila[0]
		for j := 1; j <= len(b); j++ {
			costo := 1
			if a[i-1] == b[j-1] {
				costo = 0
			}
			diag, fila[j] = fila[j], min(fila[j]+1, fila[j-1]+1, diag+costo)
			menor = min(menor, fila[j])
		}
		if menor > tope {
			return tope + 1
		}
	}
	return fila[len(b)]
}
