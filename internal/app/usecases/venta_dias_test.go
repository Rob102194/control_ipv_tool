package usecases_test

import (
	"context"
	"errors"
	"reflect"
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
		{Nombre: "MOJITOS", Unidades: 3, Parecidas: []string{"MOJITO"}},
		{Nombre: "cafe ", Unidades: 3, Igual: "CAFÉ", Parecidas: []string{}},
		{Nombre: "RON 15 AÑOS", Unidades: 1, Parecidas: []string{"RON 7 AÑOS"}},
		{Nombre: "PAELLA", Unidades: 4, Parecidas: []string{}},
		{Nombre: "PA", Unidades: 1, Parecidas: []string{}},
	}}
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

func TestAplicarEquivalencias(t *testing.T) {
	svc, _ := newServices(t)
	ctx := context.Background()
	importar(t, svc, "2026-09-04", filaVenta("MOJITO", 5))

	items := []usecases.ImportVentaItem{filaVenta("MOJITOS", 2), filaVenta("PAELLA", 1)}
	if err := svc.Ventas.AplicarEquivalencias(ctx, items, map[string]string{"MOJITOS": "MOJITO"}); err != nil {
		t.Fatal(err)
	}
	f := fecha("2026-09-05")
	res, err := svc.Ventas.Importar(ctx, items, &f, usecases.ImportVentasPreguntar)
	if err != nil {
		t.Fatal(err)
	}
	if res.Ventas[0].RecetaNombre != "MOJITO" || len(res.NuevasRecetas) != 1 || res.NuevasRecetas[0].Nombre != "PAELLA" {
		t.Fatalf("equivalencia no aplicada: %+v", res)
	}

	var ve *domain.ValidationError
	otros := []usecases.ImportVentaItem{filaVenta("X", 1)}
	if err := svc.Ventas.AplicarEquivalencias(ctx, otros, map[string]string{"X": "NO EXISTE"}); !errors.As(err, &ve) {
		t.Fatalf("receta inexistente: se esperaba ValidationError, se obtuvo %v", err)
	}
}
