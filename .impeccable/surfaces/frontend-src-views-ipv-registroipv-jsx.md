---
version: 1
slug: "frontend-src-views-ipv-registroipv-jsx"
primary_target: "frontend/src/views/ipv/RegistroIPV.jsx"
related_targets: ["frontend/src"]
---

# Superficie: aplicación Control IPV (todas las pantallas), empezando por la hoja IPV diaria

## Alcance y modo
Operate. Sustitución de Bootstrap/react-bootstrap por shadcn/ui (Tailwind v4, JS sin TypeScript) en todo `frontend/`, con un mundo visual nuevo. Pantalla principal: la hoja IPV diaria (`views/ipv/RegistroIPV.jsx`, `AreaIPVTab.jsx`, `EditableCell.jsx`).

## Audiencia y tarea
El económico rellena y revisa la hoja IPV de cada día, área por área, y busca y explica diferencias. Lo que sentiría mal: cifras poco legibles y pérdida de densidad.

## Restricciones
- Las columnas de la hoja IPV y su orden no cambian.
- El reporte PDF (jspdf) no entra en este trabajo.
- Toda la lógica, las llamadas a la API, `cambiosSinGuardar`, el cambio de negocio y los contextos se conservan; solo se cambia la presentación.
- Fuentes empaquetadas localmente (app offline): nada de Google Fonts en tiempo de ejecución.
- Solo tema claro (oficina de día). El modo oscuro actual se retira; está avisado.

## Direction contract
THESIS: La hoja IPV como formulario oficial bien impreso: columnas numeradas (1)–(8) y las calculadas con su fórmula en la cabecera («1+2−3−4−5», «6−7»), para que cada cifra muestre de dónde sale. Rechaza el panel SaaS gris con tarjetas y una sola tinta de acento.
OWN-WORLD: Fondo de papel #F4F5F1 y hojas blancas; la estructura impresa (bandas, reglas, etiquetas y cabeceras) va en tinta de formulario verde petróleo #1E5B53; los datos van en tinta negra #14171A; el faltante en rojo #C8102E y el sobrante en azul #2251A3. Reglas de 1px exactas, color plano, sin sombras, degradados ni elevación, y radios casi nulos. Archivo variable: etiquetas en versalitas estrechas (wdth 72–80) y cifras tabulares a un solo tamaño por tabla, con la jerarquía por peso y regla. Una sola altura de renglón (36px) en todas las tablas.
STORY: El económico ve de inmediato el negocio, el área, la fecha y el estado de la hoja; edita solo las celdas con caja; las calculadas aparecen tintadas con su fórmula; cuenta las diferencias por área en la pestaña y guarda.
FIRST VIEWPORT: Banda superior de 52px en tinta de formulario con «CONTROL IPV», el selector de negocio y la navegación (Control IPV, Productos, Áreas, Recetas, Ventas), con Configuración a la derecha. Debajo, la hoja con borde en tinta: a la izquierda el título, la fecha y las acciones (Guardar hoja como primaria); a la derecha el cajetín de cuatro campos (Negocio, Área, Fecha, Estado con sello). Después las pestañas de área con el contador rojo de diferencias y la tabla con renglones numerados.
FORM: Formulario normalizado (DIN/ISO), candidato 4 de mi lista ordenada; seed:8c0a66babd265a98. Mejoras tomadas de las demás cartas: cifras a un solo tamaño (horario), color plano (mapa), estado estampado en el cajetín (billetera), renglones numerados (catálogo), reglas a píxel (bitmap) y altura de renglón única (fuente variable).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Momento memorable
Las cabeceras numeradas con su fórmula y el cajetín con el sello de estado.

## Sin resolver
- El formato oficial exacto del IPV (para el PDF, fuera de alcance).
