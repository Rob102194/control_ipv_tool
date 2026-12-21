package usecases

import (
	"context"
	"sort"
	"strings"

	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
	"github.com/Rob102194/control_ipv_tool/internal/core/ports"
)

// NombreSinReceta es un nombre del archivo que no coincide con ninguna receta.
type NombreSinReceta struct {
	Nombre   string
	Unidades int
	// Igual es la receta que solo se distingue por mayúsculas, tildes o
	// espacios; vacío si no hay.
	Igual string
	// Parecidas son recetas de nombre casi igual, de más a menos parecida.
	Parecidas []string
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

	type renglon struct {
		nombre   string
		cantidad int
	}
	restantes := make(map[renglon]int, len(previas))
	for _, v := range previas {
		restantes[renglon{v.RecetaNombre, v.Cantidad}]++
	}
	existe := make(map[string]bool, len(recetas))
	nombres := make([]string, len(recetas))
	for i, r := range recetas {
		existe[r.Nombre] = true
		nombres[i] = r.Nombre
	}

	out := RevisionVentas{Ventas: len(ventas), Existentes: len(previas), SinReceta: []NombreSinReceta{}}
	pos := map[string]int{}
	for _, v := range ventas {
		out.Unidades += v.Cantidad
		if k := (renglon{v.RecetaNombre, v.Cantidad}); restantes[k] > 0 {
			restantes[k]--
			out.Repetidas++
		}
		if existe[v.RecetaNombre] {
			continue
		}
		i, ok := pos[v.RecetaNombre]
		if !ok {
			i = len(out.SinReceta)
			pos[v.RecetaNombre] = i
			igual, parecidas := buscarParecidas(v.RecetaNombre, nombres)
			out.SinReceta = append(out.SinReceta, NombreSinReceta{Nombre: v.RecetaNombre, Igual: igual, Parecidas: parecidas})
		}
		out.SinReceta[i].Unidades += v.Cantidad
	}
	return out, nil
}

// AplicarEquivalencias cambia los nombres del archivo por la receta elegida
// para cada uno. La receta tiene que existir: si no, se crearía una vacía, que
// es justo lo que se quería evitar.
func (s *VentaService) AplicarEquivalencias(ctx context.Context, rows []ImportVentaItem, equivalencias map[string]string) error {
	for _, receta := range equivalencias {
		hay, err := existe(s.Repos.Recetas().BuscarPorNombre(ctx, receta))
		if err != nil {
			return err
		}
		if !hay {
			return &domain.ValidationError{Msg: "La receta «" + receta + "» ya no existe. Revisa el archivo otra vez."}
		}
	}
	for i := range rows {
		if receta, ok := equivalencias[rows[i].Nombre]; ok {
			rows[i].Nombre = receta
		}
	}
	return nil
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
