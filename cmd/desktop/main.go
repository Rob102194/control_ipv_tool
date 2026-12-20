// Command desktop es el ejecutable de escritorio (Wails v2), multiplataforma
// (Windows, macOS, Linux).
//
// No lleva lógica de negocio: arma la aplicación con appboot (el mismo cableado
// que cmd/server) y usa el router como AssetServer.Handler de Wails, de modo que
// el frontend y la API viajan por el mismo http.Handler. Así, migrar a web solo
// implica compilar cmd/server en vez de este binario.
//
// Compilar este paquete arrastra el toolchain de Wails (CGO + WebKit/GTK en
// Linux). El CI instala esas dependencias; en macOS y Windows no hacen falta
// paquetes extra.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log/slog"
	"net/http"
	"path/filepath"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	wruntime "github.com/wailsapp/wails/v2/pkg/runtime"

	"github.com/Rob102194/control_ipv_tool/internal/appboot"
	"github.com/Rob102194/control_ipv_tool/internal/platform"
	"github.com/Rob102194/control_ipv_tool/web"
)

func main() {
	cfg, err := platform.LoadConfig()
	if err != nil {
		panic(err)
	}
	logger := platform.SetupLogging(cfg.LogLevel, cfg.Env)

	// Modo portable: si no se fijó CONTROL_IPV_DATA_DIR a mano y el
	// ejecutable vive en una carpeta donde el usuario puede escribir (el
	// caso real: el .exe "portable" que se publica junto al instalador, ver
	// docs/distribucion.md), los datos van junto al ejecutable en vez de
	// AppData/Config. Así, copiar el ejecutable a una carpeta por negocio
	// basta para separar sus datos, sin variables de entorno ni scripts.
	//
	// Nunca se activa si el ejecutable está instalado en una ubicación de
	// solo lectura para el usuario estándar (p. ej. Program Files, donde lo
	// deja el instalador de Windows): ahí sigue usando AppData, igual que
	// siempre — EnsurePortableDataDir prueba el permiso de escritura real
	// antes de activarse, no asume nada por la ruta.
	if cfg.DataDir == "" {
		if dir, ok := platform.EnsurePortableDataDir(); ok {
			logger.Info("modo portable: datos junto al ejecutable", "dir", dir)
			cfg.DataDir = dir
		}
	}

	// ctxRef se captura en OnStartup (es el contexto real de Wails, el único
	// que acepta wruntime.OpenDirectoryDialog). Se declara antes de
	// appboot.New para que la clausura de ElegirCarpeta pueda cerrarla por
	// referencia: appboot no sabe nada de Wails, solo invoca esta función.
	var ctxRef context.Context

	app, err := abrir(cfg, logger, appboot.Options{
		SPA: web.Handler(),
		ElegirCarpeta: func(ctx context.Context) (string, error) {
			if ctxRef == nil {
				return "", fmt.Errorf("la ventana de la aplicación todavía no está lista")
			}
			return wruntime.OpenDirectoryDialog(ctxRef, wruntime.OpenDialogOptions{
				Title:                "Elegir carpeta de backups",
				CanCreateDirectories: true,
			})
		},
		AlCambiarNegocio: func(nombre string) {
			if ctxRef != nil {
				wruntime.WindowSetTitle(ctxRef, tituloVentana(nombre))
			}
		},
	})
	if err != nil {
		logger.Error("no se pudo iniciar la aplicación", "err", err)
		return
	}

	err = wails.Run(&options.App{
		Title:     tituloVentana(app.nombre),
		Width:     1280,
		Height:    850,
		MinWidth:  900,
		MinHeight: 600,
		AssetServer: &assetserver.Options{
			// El router (SPA embebido + /api) es el asset server de Wails.
			Handler: app.handler,
		},
		SingleInstanceLock: &options.SingleInstanceLock{
			// El candado de instancia única es un mutex/lock a nivel de
			// sistema operativo (ver wails/v2 internal/frontend/desktop/*)
			// identificado por este UniqueId. Se deriva de la carpeta de
			// datos y no de la BD: desde una misma ventana se puede cambiar
			// de negocio, así que dos ventanas sobre la misma carpeta
			// podrían acabar en la misma BD. Copias portables en carpetas
			// distintas siguen pudiendo abrirse en paralelo.
			UniqueId: "com.control-ipv.desktop." + hashCorto(absoluta(app.candado)),
			OnSecondInstanceLaunch: func(options.SecondInstanceData) {
				if ctxRef != nil {
					wruntime.WindowUnminimise(ctxRef)
					wruntime.WindowShow(ctxRef)
				}
			},
		},
		OnStartup: func(ctx context.Context) {
			ctxRef = ctx
			logger.Info("escritorio listo", "datos", app.candado)
		},
		OnShutdown: func(context.Context) {
			_ = app.cerrar()
		},
	})
	if err != nil {
		logger.Error("Wails terminó con error", "err", err)
	}
}

// aplicacion es lo que la ventana necesita, haya o no selector de negocios.
type aplicacion struct {
	handler http.Handler
	cerrar  func() error
	nombre  string // del negocio abierto al arrancar
	candado string // ruta que no pueden compartir dos ventanas
}

// abrir arma la aplicación con selector de negocios, salvo que
// CONTROL_IPV_DB_PATH fije una BD concreta.
func abrir(cfg platform.Config, logger *slog.Logger, opts appboot.Options) (aplicacion, error) {
	if cfg.DBPath != "" {
		app, err := appboot.NewWithOptions(cfg, logger, opts)
		if err != nil {
			return aplicacion{}, err
		}
		nombre := ""
		if c, err := app.Services.Configuracion.Obtener(context.Background()); err == nil {
			nombre = c.NombreNegocio
		}
		return aplicacion{handler: app.Handler, cerrar: app.Close, nombre: nombre, candado: app.DBPath}, nil
	}
	g, err := appboot.NuevoGestor(cfg, logger, opts)
	if err != nil {
		return aplicacion{}, err
	}
	return aplicacion{handler: g, cerrar: g.Close, nombre: g.NombreActivo(), candado: g.DataDir()}, nil
}

// absoluta evita que una ruta relativa dé candados distintos, o iguales por
// casualidad, según la carpeta desde la que se lance la app.
func absoluta(ruta string) string {
	if abs, err := filepath.Abs(ruta); err == nil {
		return abs
	}
	return ruta
}

// hashCorto reduce una ruta a un identificador corto y estable, apto para
// nombrar un mutex/lock de sistema operativo (sin separadores de ruta ni
// límite de longitud que preocupe).
func hashCorto(s string) string {
	suma := sha256.Sum256([]byte(s))
	return hex.EncodeToString(suma[:8])
}

// tituloVentana arma "Control IPV" o "Control IPV — <negocio>". Importa sobre
// todo con varias ventanas abiertas a la vez (copias portables): sin el nombre,
// la barra de tareas las mostraría todas iguales.
func tituloVentana(nombre string) string {
	const base = "Control IPV"
	if nombre == "" {
		return base
	}
	return base + " — " + nombre
}
