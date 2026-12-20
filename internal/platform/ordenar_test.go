package platform

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNombreCarpeta(t *testing.T) {
	for nombre, want := range map[string]string{
		"Restaurante Fuego Lento": "restaurante-fuego-lento",
		"  Café ÑANDÚ & Más! ":    "cafe-nandu-mas",
		"../../fuera":             "fuera",
		`C:\datos`:                "c-datos",
		"CON":                     "negocio-con",
		"Principal":               "negocio-principal",
		"寿司":                      "negocio",
		"":                        "negocio",
		strings.Repeat("a", 80):   strings.Repeat("a", 60),
	} {
		got := nombreCarpeta(nombre)
		if got != want || !negocioIDRe.MatchString(got) {
			t.Errorf("nombreCarpeta(%q) = %q, se esperaba %q", nombre, got, want)
		}
	}
}

func TestCorrespondeA(t *testing.T) {
	for _, c := range []struct {
		id, nombre string
		want       bool
	}{
		{"bar", "Bar", true}, {"bar-2", "Bar", true}, {"bar-norte", "Bar", false},
		{"barra", "Bar", false}, {"4c467548-03b7-40a4-ab34-b8c9182f0cae", "Bar", false},
	} {
		if got := correspondeA(c.id, c.nombre); got != c.want {
			t.Errorf("correspondeA(%q, %q) = %v", c.id, c.nombre, got)
		}
	}
}

func TestBloquearDataDir(t *testing.T) {
	dir := t.TempDir()
	soltar, ok := BloquearDataDir(dir)
	if !ok {
		t.Fatal("no se pudo bloquear")
	}
	if _, ok := BloquearDataDir(dir); ok {
		t.Error("dos bloqueos a la vez")
	}
	soltar()
	soltar, ok = BloquearDataDir(dir)
	if !ok {
		t.Fatal("no se liberó")
	}
	soltar()
	if _, err := os.Stat(filepath.Join(dir, "en-uso.lock-journal")); err == nil {
		t.Error("quedó un journal")
	}
}
