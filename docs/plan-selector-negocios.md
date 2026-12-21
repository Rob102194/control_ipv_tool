# Ficha de ejecución: correcciones previas y selector de negocios

- **Fecha:** 2026-12-20
- **Estado:** fases 1 a 5 implementadas; fase 6 a falta de Windows y publicar, en la rama `backups-seguros`
- **Versión de partida:** 0.2.9

## Objetivo

Elegir, crear y renombrar negocios dentro de la app de escritorio, cada uno con
su propia base de datos. Antes se corrigen cuatro riesgos en backups e
importación de ventas, porque el selector haría más probables los de backups.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Separación de datos | Un fichero SQLite por negocio, sin `negocio_id` en las tablas de negocio |
| Ventanas | Una por carpeta de datos; las copias portables en carpetas distintas siguen abriéndose en paralelo |
| BD actual | Al arrancar se mueve a `negocios/<nombre>/`, como las demás (decidido después de la fase 6; antes se quedaba en la raíz) |
| Quitar un negocio | Solo lo saca de la lista; nunca borra archivos |
| Web | Selector desactivado (sin autenticación cambiaría el negocio de todos) |
| Orden | Primero correcciones, después selector |

## Resumen de fases

| Fase | Contenido | Depende de | Estado |
|---|---|---|---|
| 1 | Backups seguros | — | ☑ (falta probar en Windows) |
| 2 | Importación de ventas | — | ☑ |
| 3 | Registro de negocios y cambio en caliente (backend) | 1 | ☑ |
| 4 | API y escritorio | 3 | ☑ (falta probar en Windows) |
| 5 | Interfaz | 4 | ☑ |
| 6 | Documentación, prueba manual y release | 1–5 | ☐ |

Las fases 1 y 2 pueden publicarse solas, sin esperar al selector.

---

## Fase 1. Backups seguros

**Problema:** todas las BD se llaman `inventario.db`. Si dos negocios comparten
carpeta de backups, cada uno ve, restaura y borra los del otro. Además,
restaurar borra la BD antes de copiar el backup.

- [x] Migración `00005`: columna `negocio_id` en `configuracion`. Es la
      identidad de la BD; se genera al arrancar si está vacía y no cambia.
- [x] Con carpeta personalizada, guardar en `<carpeta>/<negocio_id>/`. La
      carpeta por defecto (`<carpeta de la BD>/backups`) no cambia.
- [x] Listar, restaurar y aplicar la retención solo sobre nombres
      `inventario_AAAAMMDD_HHMMSS.db` (hoy vale cualquier `*.db`). El prefijo
      sale del nombre real de la BD, por si se usa `CONTROL_IPV_DB_PATH`.
- [x] Rechazar un backup cuyo `negocio_id` sea de otro negocio. Si no tiene
      (es anterior a `00005`), aceptarlo y ponerle el del negocio actual.
- [x] `RestaurarArchivo`: copiar a un temporal junto a la BD, pasar
      `PRAGMA integrity_check` y solo entonces sustituir la BD con un
      renombrado. Hacer la comprobación antes de cerrar la conexión.
- [x] Aplicar la retención también tras restaurar, sin borrar el backup que
      se está restaurando antes de haberlo copiado.

**Archivos:** `internal/platform/backup.go`, `internal/appboot/backup.go`,
`internal/adapters/sqlite/migrations/`, repositorio, dominio y caso de uso de
configuración.

**Hecho cuando** hay tests que demuestran que:
- dos negocios con la misma carpeta no se ven ni se borran backups;
- un `.db` ajeno en la carpeta sobrevive a la retención;
- un backup corrupto o una copia fallida dejan la BD original intacta;
- un backup de otro negocio se rechaza y uno antiguo sin id se acepta.

**Aviso para el usuario:** los backups ya guardados en una carpeta
personalizada no se borran ni se mueven, pero dejan de salir en la lista porque
no se puede saber con certeza de qué negocio son. Para restaurar uno, hay que
copiarlo a la subcarpeta del negocio.

## Fase 2. Importación de ventas

- [x] Si la fecha ya tiene ventas, responder 409 sin escribir nada, con un
      mensaje que diga cuántas hay.
- [x] Nuevo campo opcional `si_existen` en la petición: `reemplazar` o
      `agregar`. El reemplazo borra e inserta en la misma transacción.
- [x] En `VentaList.jsx`, ante el 409, ofrecer reemplazar, agregar o cancelar,
      y conservar el archivo y la fecha elegidos.
- [x] Rechazar cantidades con decimales indicando la fila (hoy `0.5` se guarda
      como `0`). La columna es `INTEGER`; no se cambia el esquema.
- [x] Leer los números de Excel sin el formato de la celda (`RawCellValue`),
      para que un separador de miles no invalide la fila. Solo en la columna de
      cantidad.

**Archivos:** `internal/app/usecases/importar.go`,
`internal/adapters/excel/excel.go`, `internal/httpapi/dto.go`,
`internal/httpapi/excel_handlers.go`, `frontend/src/api/ventaApi.js`,
`frontend/src/views/ventas/VentaList.jsx`. `openapi.yaml` está congelado y no se toca.

**Hecho cuando** hay tests de: primera importación, repetida sin elegir (409 y
BD sin cambios), reemplazar, agregar, decimales y celda con formato de miles.
La importación de ventas no está en los goldens, así que `parity_test.go` debe
seguir pasando sin cambios.

## Fase 3. Registro de negocios y cambio en caliente

**Estructura en disco**

```
<datadir>/
  inventario.db                    negocio original, sin mover
  backups/
  negocios.json                    lista y último abierto
  negocios/<negocio_id>/
    inventario.db
    backups/
```

`negocios.json` guarda id, nombre y último abierto. El id del negocio original
es `principal`; el de los demás es el nombre de su carpeta. La ruta no se guarda: se
deduce del id, lo que permite mover una carpeta portable y evita que un registro
manipulado apunte fuera del datadir. El nombre de referencia
es el de `configuracion` en cada BD; el del JSON es una copia para pintar la
lista sin abrir todas las BD.

- [x] Registro en `internal/platform`: leer, escribir de forma atómica y
      reconstruir desde disco si el JSON falta o está dañado.
- [x] Primer arranque con esta versión: registrar la BD actual como primer
      negocio, sin moverla.
- [x] `appboot.Options`: opción para no importar la BD de Python. Solo el
      negocio original puede importarla; si no, uno nuevo nacería con los datos
      del antiguo.
- [x] Gestor de negocios en `internal/appboot` que envuelve a la `App` activa:
  1. abre y migra la BD nueva;
  2. deja de admitir peticiones y espera a las que están en curso, con límite
     de tiempo;
  3. cambia a la nueva, guarda el último abierto y cierra la anterior;
  4. si algo falla, sigue en el negocio anterior y devuelve el error.
- [x] La petición que pide el cambio se atiende fuera de esa espera, para que
      no se espere a sí misma.
- [x] Si el último negocio abierto no arranca, abrir el original y avisar.

**Hecho cuando** hay tests de: crear y cambiar sin mezcla de datos, fallo al
abrir (sigue el anterior), cambio con peticiones en curso (con `-race`), JSON
dañado, actualización desde 0.2.9 y negocio nuevo con una BD de Python
presente (debe nacer vacío).

## Fase 4. API y escritorio

| Método y ruta | Uso |
|---|---|
| `GET /api/negocios` | Lista, negocio activo y si el selector está disponible |
| `POST /api/negocios` | Crear, con nombre obligatorio y no repetido |
| `POST /api/negocios/{id}/activar` | Cambiar de negocio |
| `DELETE /api/negocios/{id}` | Quitar de la lista; no permitido para el activo ni el original |

Renombrar sigue usando `PUT /api/configuracion`, que además actualiza la copia
del nombre en el registro.

- [x] Capacidad opcional `Negocios` en `httpapi.Deps`, con el mismo patrón que
      `Backups`: si es `nil`, error de dominio explicativo.
- [x] Cabecera `X-Negocio-ID` en las peticiones del frontend. Si no coincide
      con el activo, 409: evita que una pantalla antigua escriba en el negocio
      equivocado. Sin cabecera, la petición se acepta.
- [x] `cmd/desktop`: calcular `SingleInstanceLock` con la carpeta de datos, no
      con la ruta de la BD.
- [x] Actualizar el título de la ventana al cambiar o renombrar.
- [x] Si `CONTROL_IPV_DB_PATH` está fijada, desactivar el selector y mantener
      el bloqueo por ruta de BD, como hoy.
- [x] `cmd/server`: dejar la capacidad en `nil`.

**Hecho cuando** pasan los tests HTTP de cada ruta, del modo sin selector y de
la cabecera que no coincide, y `make desktop-compile` funciona.

## Fase 5. Interfaz

- [x] Selector en la barra de navegación, con el negocio activo siempre visible.
- [x] Con un solo negocio, mostrar el nombre como hoy y la opción de añadir.
- [x] Sección «Negocios» en `/configuracion`: crear, renombrar, abrir y quitar
      de la lista, aclarando que los datos no se borran.
- [x] Si hay cambios sin guardar en la hoja de IPV, pedir confirmación.
- [x] Al cambiar, ir al inicio con una recarga completa y limpiar las
      posiciones de scroll de `sessionStorage`. El tema claro/oscuro se conserva.
- [x] Mostrar el aviso del arranque (`aviso` en `GET /api/negocios`).
- [x] Mensaje claro, para toda la app, cuando una petición se rechaza por ser de
      una pantalla de otro negocio (hoy cada vista muestra su error genérico).
- [x] Ocultar el selector cuando la capacidad no esté disponible.

**Archivos:** `frontend/src/App.jsx`, `frontend/src/api/client.js`, un nuevo
`negocioApi.js`, `views/configuracion/ConfiguracionPage.jsx` y `views/ipv/`.

**Hecho cuando** `make frontend` compila y el recorrido de la fase 6 funciona.

## Fase 6. Cierre

- [x] Actualizar `docs/distribucion.md`, `docs/web-roadmap.md` y `CLAUDE.md`.
- [x] `make check`, `go test -race ./...`, `make frontend`,
      `make desktop-compile`.
- [x] Prueba manual en macOS, sobre una **copia** de la BD real (2026-12-20). Encontró
      que el webview reutilizaba respuestas del negocio anterior: corregido con
      `Cache-Control: no-store`. El paso 3 se probó por HTTP, no en la ventana.
- [ ] La misma prueba en Windows (aplazada). Pasos:
  1. actualizar desde 0.2.9 y comprobar que los datos siguen ahí;
  2. crear un segundo negocio y comprobar que está vacío;
  3. importar ventas en uno y comprobar que el otro no cambia;
  4. usar la misma carpeta de backups en ambos y restaurar uno;
  5. cerrar y abrir: debe volver al último negocio;
  6. lanzar la app dos veces: debe traer al frente la ventana abierta;
  7. cambiar de negocio y renombrarlo: el título de la ventana debe seguirlo.
- [x] Subir la versión y publicar (0.3.0, con tu confirmación).

---

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Pérdida de datos al actualizar | La BD se mueve con un renombrado, sin reescribirla, y si falla se queda donde estaba; prueba sobre copia |
| Escribir en el negocio equivocado | Recarga completa y cabecera `X-Negocio-ID` |
| Windows no deja sustituir una BD abierta | Cerrar conexiones antes de renombrar; probarlo en Windows |
| Copiar a mano una carpeta de datos duplica el `negocio_id` | Ambas copias compartirían subcarpeta de backups; documentarlo y recomendar crear negocios desde la app |
| Un negocio quitado de la lista no se puede volver a añadir desde la app | Cerrar la app y borrar `negocios.json`: se reconstruye con todas las BD que haya en disco |
| Volver a una versión anterior | La app antigua no encontraría los datos: habría que poner la BD de nuevo en la raíz |

## Fuera de alcance

- Borrar definitivamente los datos de un negocio.
- Copiar productos o recetas entre negocios.
- Informes que junten varios negocios.
- Dos negocios abiertos a la vez en la misma carpeta de datos.
- Selector en la versión web y usuarios con permisos.
- Reabrir la BD sin reiniciar tras restaurar un backup.
