---
name: revisar-implementacion
description: Revisión obligatoria de una implementación nueva en Control IPV antes de darla por buena. Usar al terminar una fase, función o corrección, antes de decir que está hecha, marcarla en una ficha o hacer commit; y cuando el usuario pida revisar o validar lo implementado.
---

# Revisar una implementación

Objetivo: encontrar lo que está mal, no confirmar que está bien. Los tests en
verde son el punto de partida, no la conclusión.

## 1. Delimitar

- `git status --short` y `git diff` (más los ficheros sin seguimiento). Si ya
  hay commits, `git diff main...HEAD`.
- Localizar qué se pidió: la conversación o la ficha en `docs/plan-*.md`.
- Leer el diff completo, también los tests. No revisar de memoria.

## 2. Contrastar con lo pedido

Para cada tarea y cada criterio de «Hecho cuando», señalar el código y el test
que lo cumplen. Sin test ni comprobación real, es **no verificado**, no hecho.
Anotar también lo que el diff cambia sin que nadie lo pidiera.

## 3. Buscar fallos

Recorrer solo lo que aplique al diff:

- **Datos:** ¿qué pasa si falla a mitad de cada paso? Las escrituras de varios
  pasos van en `UnitOfWork.Do`. Nada se borra antes de tener su reemplazo.
- **Datos existentes:** BD de la versión publicada, BD de Python, ajustes y
  ficheros ya guardados. Una migración publicada no se edita: se añade otra.
- **Entradas límite:** vacío, cero, negativo, decimales, duplicados, repetir la
  misma operación, tildes y espacios en nombres y rutas.
- **Arquitectura:** `internal/core` no importa nada externo; `usecases` solo
  `core`. Ids desde `ports.IDGen`. Capacidad opcional en `nil`: error de
  dominio, nunca pánico.
- **Errores:** de dominio (`Invalid`, `Conflictf`, `NotFoundf`) con mensaje útil
  para el usuario; lo inesperado, 500 y registrado en el log.
- **Contrato HTTP:** frontend y backend coinciden en rutas, campos y códigos.
  `migration/goldens/` y `openapi.yaml` están congelados.
- **Escritorio y web:** ¿funciona en `cmd/desktop` y en `cmd/server`? En Windows
  no se puede renombrar ni borrar un fichero abierto. El webview pierde los
  cuerpos binarios en POST: los archivos viajan en Base64.
- **Interfaz:** estados de carga y error, doble clic, cancelar, y que lo que se
  muestra coincida con lo guardado.

## 4. Comprobar que los tests sirven

Para cada regla importante, romper a propósito la línea que la implementa,
ejecutar su test y ver que falla; después restaurarla y confirmar con
`git diff` que no queda rastro. Si el test sigue pasando, no protege nada:
corregirlo.

## 5. Ejecutar

```sh
gofmt -l internal cmd web
make check
go test -race -count=1 ./...
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go vet ./internal/...
cd frontend && npx vite build --outDir "$(mktemp -d)"   # si cambió el frontend
make desktop-compile                                     # si cambió cmd/desktop
```

`npm run lint` está roto de antes; no cuenta como fallo.

Probar además el recorrido real: arrancar `cmd/server` con
`CONTROL_IPV_DATA_DIR` en una carpeta temporal y otro puerto en
`CONTROL_IPV_ADDR`, y ejercitar la función por HTTP o en el navegador. Arrancarlo
desde una carpeta vacía: si hay un `inventario.db` en la actual, lo importa.
Nunca usar la BD real del usuario. Al acabar, parar solo el proceso propio.

## 6. Corregir y decidir

Corregir lo encontrado que entre en el alcance y repetir los pasos 4 y 5 sobre lo
corregido. Lo que quede fuera se comunica, no se arregla en silencio.

Veredicto, uno de tres:

- **Aprobada:** todo lo pedido, verificado y sin fallos abiertos.
- **Aprobada con pendientes:** falta algo que no se puede comprobar aquí (por
  ejemplo, Windows). Decir exactamente qué y cómo probarlo.
- **No aprobada:** hay un fallo abierto o un criterio sin cumplir.

Informar en español y en breve: veredicto, fallos encontrados y qué se hizo con
cada uno, y lo no verificado. No marcar la ficha ni hacer commit si no está
aprobada; hacer commit solo si el usuario lo ha pedido.
