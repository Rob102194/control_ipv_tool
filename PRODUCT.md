# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(SPA React servida dentro de una ventana de escritorio Wails v2 en Windows, macOS y Linux; el mismo frontend se sirve también como web desde `cmd/server`.)

## Users

Usuario principal: el **contador o económico** del negocio. Cuadra el IPV, revisa
las diferencias entre lo teórico y el conteo físico, imprime o entrega los
reportes y responde por ellos ante una auditoría o inspección.

Son usuarios **poco técnicos**: no están acostumbrados a manejar software y
trabajan con conceptos contables y de inventario, no informáticos.

## Product Purpose

Control IPV (IPV = Inventario Por Venta) lleva el control diario del inventario
de restaurantes. A partir de las ventas del día y de las recetas, calcula cuánto
se consumió de cada producto por área, lo compara con el conteo físico y produce
el reporte IPV.

Éxito: el IPV del día cuadra, o las diferencias se ven claras y tienen su
explicación, y el reporte sale en el formato que se exige, sin hacer cálculos a
mano.

## Positioning

- **Consumo automático**: el consumo sale de ventas × recetas; nadie lo calcula a
  mano ni en una hoja de Excel.
- **Formato IPV oficial**: la hoja y el reporte siguen el modelo IPV que exigen
  la contabilidad o la normativa local, y el reporte tiene que cumplirlo.

## Operating Context

- Flujo base: áreas + productos + recetas (ingredientes = producto + área +
  cantidad) → importar las ventas del día desde Excel (las recetas que falten se
  crean solas) → el modelo IPV define qué productos aparecen en cada área → hoja
  diaria por área: inicio (el final físico del día anterior) + entradas − consumo
  (calculado) − merma − otras salidas = final teórico; diferencia = final físico −
  final teórico.
- Cada celda de la hoja puede llevar un comentario que explique una diferencia.
- Reporte IPV en PDF (jspdf).
- Historial de cambios de productos y recetas.
- Varios negocios en una misma instalación de escritorio, cada uno con su propia
  BD; uno abierto a la vez y cambio desde la barra superior.
- Backups manuales de la BD con carpeta configurable.
- Todos los ajustes viven en `/configuracion`.

## Capabilities and Constraints

- Offline, un solo usuario y datos locales (SQLite) en escritorio.
  Multiusuario/web está en el roadmap (`docs/web-roadmap.md`), sin decidir aún.
- Toda la interfaz y el vocabulario de dominio están en español: área, producto,
  receta, ingrediente, venta, merma, entradas, otras salidas, final teórico,
  final físico, diferencia, modelo IPV, negocio.
- Las funciones que solo existen en un despliegue (selector de carpeta, selector
  de negocios) se ocultan o se sustituyen en el otro; nunca fallan sin explicación.
- Cambiar de negocio recarga la página; las pantallas con edición sin guardar lo
  avisan.
- Sin decidir: los requisitos exactos del formato IPV oficial (campos, firmas,
  encabezados). Hay que confirmarlos antes de rediseñar el reporte.

## Evidence on Hand

- No hay testimonios, clientes con nombre, cifras ni capturas de marketing. No
  inventarlos.
- Los nombres de negocios de `docs/distribucion.md` son ejemplos de rutas, no
  clientes confirmados.

## Product Principles

1. **Las cuentas tienen que cuadrar a la vista.** De cada número debe verse de
   dónde sale (inicio, entradas, consumo, merma, final) y cada diferencia tiene
   que destacar y poder explicarse.
2. **El formato oficial manda.** La hoja y el reporte se ajustan a lo que pide
   el IPV; la comodidad de la interfaz no lo cambia.
3. **Lenguaje contable, no informático.** Los textos, errores y confirmaciones
   usan las palabras del económico; nunca códigos, ids ni jerga técnica.
4. **Nada se pierde sin avisar.** Las ediciones sin guardar, los cambios de
   negocio y las acciones destructivas se anuncian en términos claros.
5. **La app calcula; la persona revisa.** Lo que se pueda derivar (consumo,
   inicio, final teórico) se calcula solo; el trabajo humano es contar, explicar
   y validar.

## Accessibility & Inclusion

Usuarios poco técnicos: etiquetas explícitas, acciones con nombre claro, tamaños
cómodos de leer en tablas densas, y mensajes de error que digan qué pasó y qué
hacer, en español llano. No se ha fijado ningún estándar formal (WCAG); queda
pendiente.
