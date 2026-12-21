package usecases_test

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/Rob102194/control_ipv_tool/internal/app/usecases"
	"github.com/Rob102194/control_ipv_tool/internal/core/domain"
)

func filaVenta(nombre string, c float64) usecases.ImportVentaItem {
	return usecases.ImportVentaItem{Fila: 2, Nombre: nombre, Cantidad: c, CantidadValida: true}
}

func importar(t *testing.T, svc *usecases.Services, f string, items ...usecases.ImportVentaItem) {
	t.Helper()
	d := fecha(f)
	if _, err := svc.Ventas.Importar(context.Background(), items, &d, usecases.ImportVentasAgregar); err != nil {
		t.Fatal(err)
	}
}

func TestResumenDias(t *testing.T) {
	svc, _ := newServices(t)
	ctx := context.Background()
	ron, err := svc.Productos.Crear(ctx, usecases.ProductoInput{Nombre: "RON", UnidadMedida: "L"})
	if err != nil {
		t.Fatal(err)
	}
	bar, err := svc.Areas.Crear(ctx, usecases.AreaInput{Nombre: "BAR"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Recetas.Crear(ctx, usecases.RecetaInput{Nombre: "MOJITO", Activa: true,
		Ingredientes: []usecases.IngredienteInput{{ProductoID: ron.ID, AreaID: bar.ID, Cantidad: 0.05}}}); err != nil {
		t.Fatal(err)
	}
	importar(t, svc, "2026-09-03", filaVenta("MOJITO", 10), filaVenta("AGUA", 2), filaVenta("AGUA", 1))
	importar(t, svc, "2026-09-04", filaVenta("MOJITO", 10))
	guardar := func(f string, consumo float64) {
		t.Helper()
		if _, err := svc.IPV.Guardar(ctx, []usecases.InventarioFilaView{{Fecha: fecha(f), AreaID: bar.ID, ProductoID: ron.ID, Consumo: consumo}}); err != nil {
			t.Fatal(err)
		}
	}
	guardar("2026-09-03", 0.5)
	guardar("2026-09-04", 0.5)
	importar(t, svc, "2026-09-04", filaVenta("MOJITO", 1)) // la hoja del 4 queda atrás

	got, err := svc.Ventas.ResumenDias(ctx, fecha("2026-09-02"), fecha("2026-09-05"))
	if err != nil {
		t.Fatal(err)
	}
	want := []usecases.ResumenDiaVentas{
		{Fecha: fecha("2026-09-05"), Hoja: usecases.HojaSinGuardar, RecetasSinIngredientes: []string{}},
		{Fecha: fecha("2026-09-04"), Ventas: 2, Unidades: 11, Hoja: usecases.HojaDesactualizada, RecetasSinIngredientes: []string{}},
		{Fecha: fecha("2026-09-03"), Ventas: 3, Unidades: 13, Hoja: usecases.HojaAlDia, RecetasSinIngredientes: []string{"AGUA"}},
		{Fecha: fecha("2026-09-02"), Hoja: usecases.HojaSinGuardar, RecetasSinIngredientes: []string{}},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("\n got %+v\nwant %+v", got, want)
	}

	var ve *domain.ValidationError
	for _, p := range [][2]string{{"2026-09-05", "2026-09-04"}, {"2020-01-01", "2026-09-04"}} {
		if _, err := svc.Ventas.ResumenDias(ctx, fecha(p[0]), fecha(p[1])); !errors.As(err, &ve) {
			t.Errorf("%v: se esperaba ValidationError, se obtuvo %v", p, err)
		}
	}
}

func TestRevisarVentas(t *testing.T) {
	svc, _ := newServices(t)
	ctx := context.Background()
	f := fecha("2026-09-05")
	importar(t, svc, "2026-09-05", filaVenta("MOJITO", 5), filaVenta("CAFÉ", 2), filaVenta("RON 7 AÑOS", 1), filaVenta("TÉ", 1))

	rev, err := svc.Ventas.Revisar(ctx, []usecases.ImportVentaItem{
		filaVenta("MOJITO", 5), filaVenta("MOJITO", 5), // solo una está ya registrada
		filaVenta("MOJITOS", 2), filaVenta("MOJITOS", 1),
		filaVenta("cafe ", 3), filaVenta("RON 15 AÑOS", 1), filaVenta("PAELLA", 4), filaVenta("PA", 1),
	}, f)
	if err != nil {
		t.Fatal(err)
	}
	want := usecases.RevisionVentas{Ventas: 8, Unidades: 22, Existentes: 4, Repetidas: 1, SinReceta: []usecases.NombreSinReceta{
		{Nombre: "MOJITOS", Filas: 2, Unidades: 3, Parecidas: []string{"MOJITO"}},
		{Nombre: "cafe ", Filas: 1, Unidades: 3, Igual: "CAFÉ", Parecidas: []string{}},
		{Nombre: "RON 15 AÑOS", Filas: 1, Unidades: 1, Parecidas: []string{"RON 7 AÑOS"}},
		{Nombre: "PAELLA", Filas: 1, Unidades: 4, Parecidas: []string{}},
		{Nombre: "PA", Filas: 1, Unidades: 1, Parecidas: []string{}},
	}, SinNombre: []usecases.FilaSinNombre{}}
	if !reflect.DeepEqual(rev, want) {
		t.Fatalf("\n got %+v\nwant %+v", rev, want)
	}
	if vs, _ := svc.Ventas.Listar(ctx); len(vs) != 4 {
		t.Fatalf("revisar no debe escribir: hay %d ventas", len(vs))
	}
	var ve *domain.ValidationError
	if _, err := svc.Ventas.Revisar(ctx, []usecases.ImportVentaItem{filaVenta("X", 2.5)}, f); !errors.As(err, &ve) {
		t.Fatalf("cantidad con decimales: se esperaba ValidationError, se obtuvo %v", err)
	}
}

func TestAplicarDecisiones(t *testing.T) {
	svc, _ := newServices(t)
	ctx := context.Background()
	importar(t, svc, "2026-09-04", filaVenta("MOJITO", 5))

	items := []usecases.ImportVentaItem{filaVenta("MOJITOS", 2), filaVenta("PAELLA", 1), filaVenta("TOTAL", 3)}
	items, err := svc.Ventas.AplicarDecisiones(ctx, items, map[string]string{"MOJITOS": "MOJITO"}, []string{"TOTAL"})
	if err != nil {
		t.Fatal(err)
	}
	f := fecha("2026-09-05")
	res, err := svc.Ventas.Importar(ctx, items, &f, usecases.ImportVentasPreguntar)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Ventas) != 2 || res.Ventas[0].RecetaNombre != "MOJITO" || len(res.NuevasRecetas) != 1 || res.NuevasRecetas[0].Nombre != "PAELLA" {
		t.Fatalf("equivalencia no aplicada: %+v", res)
	}

	var ve *domain.ValidationError
	otros := []usecases.ImportVentaItem{filaVenta("X", 1)}
	if _, err := svc.Ventas.AplicarDecisiones(ctx, otros, map[string]string{"X": "NO EXISTE"}, nil); !errors.As(err, &ve) {
		t.Fatalf("receta inexistente: se esperaba ValidationError, se obtuvo %v", err)
	}
}

// Borrar las ventas que gastaban un producto deja su consumo guardado sin
// respaldo: la hoja no puede seguir «al día».
func TestResumenDias_ConsumoSinVentas(t *testing.T) {
	svc, _ := newServices(t)
	ctx := context.Background()
	ron, err := svc.Productos.Crear(ctx, usecases.ProductoInput{Nombre: "RON", UnidadMedida: "L"})
	if err != nil {
		t.Fatal(err)
	}
	bar, err := svc.Areas.Crear(ctx, usecases.AreaInput{Nombre: "BAR"})
	if err != nil {
		t.Fatal(err)
	}
	f := fecha("2026-09-05")
	guardar := func(consumo float64) usecases.EstadoHoja {
		t.Helper()
		if _, err := svc.IPV.Guardar(ctx, []usecases.InventarioFilaView{{Fecha: f, AreaID: bar.ID, ProductoID: ron.ID, Consumo: consumo}}); err != nil {
			t.Fatal(err)
		}
		dias, err := svc.Ventas.ResumenDias(ctx, f, f)
		if err != nil {
			t.Fatal(err)
		}
		return dias[0].Hoja
	}
	if h := guardar(0.5); h != usecases.HojaDesactualizada {
		t.Errorf("consumo guardado sin ventas: %s", h)
	}
	if h := guardar(0); h != usecases.HojaAlDia {
		t.Errorf("sin ventas ni consumo: %s", h)
	}
}

func TestRevisarVentas_Avisos(t *testing.T) {
	svc, _ := newServices(t)
	ctx := context.Background()
	importar(t, svc, "2026-09-03", filaVenta("A", 1), filaVenta("B", 2), filaVenta("C", 3))
	archivo := []usecases.ImportVentaItem{filaVenta("A", 1), filaVenta("B", 2), filaVenta("C", 3)}

	casos := []struct {
		nombre string
		fecha  string
		items  []usecases.ImportVentaItem
		igualA string
	}{
		{"mismo archivo, dos días después", "2026-09-05", archivo, "2026-09-03"},
		{"el propio día no cuenta", "2026-09-03", archivo, ""},
		{"a más de una semana", "2026-09-11", archivo, ""},
		{"una cantidad distinta", "2026-09-05", []usecases.ImportVentaItem{filaVenta("A", 1), filaVenta("B", 2), filaVenta("C", 4)}, ""},
		{"muy pocas ventas para comparar", "2026-09-05", archivo[:2], ""},
	}
	for _, c := range casos {
		rev, err := svc.Ventas.Revisar(ctx, c.items, fecha(c.fecha))
		if err != nil {
			t.Fatal(err)
		}
		got := ""
		if !rev.IgualA.IsZero() {
			got = rev.IgualA.String()
		}
		if got != c.igualA {
			t.Errorf("%s: IgualA = %q, se esperaba %q", c.nombre, got, c.igualA)
		}
		if rev.ConHoja {
			t.Errorf("%s: no hay hoja guardada", c.nombre)
		}
	}

	// Fila de totales y fila sin nombre: se avisan y no se importan solas.
	sinNombre := usecases.ImportVentaItem{Fila: 9, Cantidad: 7, CantidadValida: true, RawCantidad: "7"}
	items := []usecases.ImportVentaItem{filaVenta("A", 1), filaVenta("Total:", 6), sinNombre}
	f := fecha("2026-09-20")
	rev, err := svc.Ventas.Revisar(ctx, items, f)
	if err != nil {
		t.Fatal(err)
	}
	if rev.Ventas != 2 || !rev.SinReceta[0].EsTotal ||
		!reflect.DeepEqual(rev.SinNombre, []usecases.FilaSinNombre{{Fila: 9, Cantidad: "7"}}) {
		t.Errorf("revisión = %+v", rev)
	}
	res, err := svc.Ventas.Importar(ctx, items, &f, usecases.ImportVentasPreguntar)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Ventas) != 2 || len(res.NuevasRecetas) != 1 {
		t.Errorf("la fila sin nombre no debe crear venta ni receta: %+v", res)
	}
}

func TestImportarVentas_MotivosPorFila(t *testing.T) {
	svc, _ := newServices(t)
	fila := func(raw string, c float64, valida bool) usecases.ImportVentaItem {
		return usecases.ImportVentaItem{Fila: 4, Nombre: "TE", Cantidad: c, CantidadValida: valida, RawCantidad: raw}
	}
	for _, c := range []struct {
		item usecases.ImportVentaItem
		want string
	}{
		{fila("", 0, false), "Fila 4, TE: falta la cantidad."},
		{fila("-3", -3, false), "Fila 4, TE: la cantidad debe ser mayor que cero (dice -3)."},
		{fila("cinco", 0, false), "Fila 4, TE: la cantidad no es un número (dice «cinco»)."},
		{fila("2.5", 2.5, true), "Fila 4, TE: la cantidad debe ser un número entero, sin decimales (dice 2,5)."},
		{fila("99999999999", 99999999999, true), "Fila 4, TE: la cantidad es demasiado grande (dice 99999999999)."},
	} {
		_, err := svc.Ventas.Revisar(context.Background(), []usecases.ImportVentaItem{c.item}, fecha("2026-09-05"))
		var ve *domain.ValidationError
		if !errors.As(err, &ve) || !strings.HasSuffix(ve.Msg, "\n"+c.want) {
			t.Errorf("mensaje = %v, se esperaba %q", err, c.want)
		}
	}
}

func TestCrearMultiplesVentas(t *testing.T) {
	svc, _ := newServices(t)
	ctx := context.Background()
	f := fecha("2026-09-05")
	ok := usecases.VentaInput{RecetaNombre: "TE", Cantidad: 2, Fecha: f}
	for _, mala := range []usecases.VentaInput{{RecetaNombre: "TE", Cantidad: 0, Fecha: f}, {RecetaNombre: "TE", Cantidad: 1}} {
		if _, err := svc.Ventas.CrearMultiples(ctx, []usecases.VentaInput{ok, mala}); err == nil {
			t.Errorf("%+v: se esperaba error", mala)
		}
	}
	if vs, _ := svc.Ventas.Listar(ctx); len(vs) != 0 {
		t.Fatalf("con una venta inválida no se crea ninguna: hay %d", len(vs))
	}
	if _, err := svc.Ventas.CrearMultiples(ctx, []usecases.VentaInput{ok, ok}); err != nil {
		t.Fatal(err)
	}
	if vs, _ := svc.Ventas.Listar(ctx); len(vs) != 2 || vs[0].ID == vs[1].ID {
		t.Fatalf("ventas = %+v", vs)
	}
}
