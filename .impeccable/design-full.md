---
name: Control IPV
description: Inventario diario de restaurantes con la hoja IPV como formulario oficial bien impreso.
colors:
  papel: "#f4f5f1"
  hoja: "#ffffff"
  tinta-form: "#1e5b53"
  tinta-form-hover: "#174841"
  tinta-form-suave: "#eef3f1"
  tinta-form-media: "#5f7a75"
  regla: "#cfdad7"
  regla-fina: "#e2e8e6"
  caja: "#b8c7c3"
  caja-campo: "#7d908b"
  cero: "#56706b"
  col-n: "#4d6662"
  tinta: "#14171a"
  tinta-2: "#3e4a48"
  faltante: "#c8102e"
  faltante-suave: "#fbe9ec"
  faltante-hover: "#a50d26"
  sobrante: "#2251a3"
  sobrante-suave: "#e8eef8"
  aviso: "#8a5300"
  aviso-suave: "#fbf1df"
typography:
  headline:
    fontFamily: "Archivo Variable, system-ui, Segoe UI, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: "Archivo Variable, system-ui, Segoe UI, sans-serif"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Archivo Variable, system-ui, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "tnum"
  label:
    fontFamily: "Archivo Variable, system-ui, Segoe UI, sans-serif"
    fontSize: "11.5px"
    fontWeight: 700
    letterSpacing: "0.06em"
    fontVariation: "'wdth' 75"
  sello:
    fontFamily: "Archivo Variable, system-ui, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 800
    letterSpacing: "0.06em"
    fontVariation: "'wdth' 80"
rounded:
  sm: "1px"
  md: "2px"
  lg: "3px"
  xl: "4px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  renglon: "36px"
components:
  button-primary:
    backgroundColor: "{colors.tinta-form}"
    textColor: "{colors.hoja}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.tinta-form-hover}"
  button-outline:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta-form}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "36px"
  button-outline-hover:
    backgroundColor: "{colors.tinta-form-suave}"
  button-secondary:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "36px"
  button-destructive:
    backgroundColor: "{colors.faltante}"
    textColor: "{colors.hoja}"
    rounded: "{rounded.sm}"
    height: "36px"
  input:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.sm}"
    padding: "4px 12px"
    height: "36px"
  celda-input:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.sm}"
    padding: "0 8px"
    height: "28px"
    width: "92px"
  tabla-cabecera:
    backgroundColor: "{colors.tinta-form-suave}"
    textColor: "{colors.tinta-form}"
    typography: "{typography.label}"
    padding: "8px 12px"
  tabla-renglon:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    padding: "0 12px"
    height: "36px"
  celda-calculada:
    backgroundColor: "{colors.tinta-form-suave}"
    textColor: "{colors.tinta}"
  barra-superior:
    backgroundColor: "{colors.tinta-form}"
    textColor: "{colors.hoja}"
    height: "52px"
  marca:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta-2}"
    padding: "0 8px"
    height: "24px"
---

# Design System: Control IPV

## Overview

**Creative North Star: "El Formulario Normalizado"**

La aplicación se lee como un formulario administrativo bien impreso, del tipo DIN/ISO: papel ligeramente gris, hojas blancas con borde de tinta, reglas de 1px que separan campos y renglones, y etiquetas impresas en versalitas estrechas. Hay dos tintas, como en un impreso rellenado a mano: la **tinta de formulario** (verde petróleo) para todo lo que viene impreso (barra superior, bordes de hoja, cabeceras de tabla, etiquetas, botones principales) y la **tinta negra** para los datos que escribe o calcula la persona.

La hoja IPV es la pieza que manda. Sus columnas llevan el número del modelo, de (1) a (8), y las calculadas muestran su fórmula en la cabecera (1+2−3−4−5, 6−7), para que de cada cifra se vea de dónde sale. Las celdas calculadas se distinguen por un fondo verde muy suave, no por otro tipo de letra. La diferencia usa el único par de colores con significado: rojo para faltante, azul para sobrante.

La densidad es alta y deliberada: un solo renglón de 36px en todas las tablas, cifras tabulares a un tamaño, cuerpo de 14px. El sistema es plano: sin sombras de elevación, sin degradados, radios casi nulos. Solo tema claro; el modo oscuro se retiró a propósito.

**Key Characteristics:**
- Dos tintas: verde petróleo para la estructura impresa, negro para los datos.
- Reglas de 1px y color plano; ninguna superficie flota.
- Archivo variable: versión estrecha (wdth 75 %) en mayúsculas para etiquetas, anchura normal para datos.
- Cifras tabulares en toda la app (`font-variant-numeric: tabular-nums` en `body`).
- Renglón único de 36px en todas las tablas; columnas numéricas alineadas a la derecha.
- Rojo y azul reservados para faltante y sobrante.

## Colors

Paleta de impreso oficial: papel, hoja blanca, una tinta de formulario verde y tinta negra, con tres tintas de estado que solo aparecen cuando significan algo.

### Primary
- **Verde Petróleo de Formulario** (tinta-form): la tinta impresa. Barra superior, borde de las hojas (`.hoja`), línea bajo cabeceras de tabla y de página, etiquetas, botón principal, pestaña activa, anillo de foco y cursor de texto. También es el color del estado de éxito ("Al día", "Guardada").
- **Verde Petróleo Hondo** (tinta-form-hover): solo el hover del botón principal y del botón de comentario activo.
- **Verde Velado** (tinta-form-suave): fondo de las cabeceras de tabla, de las celdas calculadas y de los hovers de botones secundarios.
- **Verde Gris de Numeración** (tinta-form-media): chevrones de los selectores, lupa de los buscadores, botón de comentario vacío y borde de la casilla de la hoja al pasar el ratón.

### Secondary
- **Rojo Faltante** (faltante): diferencia negativa en la hoja IPV, casilla con una cifra no válida, errores de campo, aviso de error y botón destructivo. Su versión suave (faltante-suave) es el fondo del aviso de error y del hover de "quitar"; faltante-hover (#a50d26) es solo el hover del botón destructivo.
- **Azul Sobrante** (sobrante): diferencia positiva. Su versión suave (sobrante-suave) está disponible para fondos de sobrante.

### Tertiary
- **Ámbar de Aviso** (aviso): estado "Sin guardar", avisos y mermas. Su versión suave (aviso-suave) es el fondo del aviso.

### Neutral
- **Papel** (papel): fondo de la app y pie de los diálogos.
- **Hoja** (hoja): hojas, tablas, campos, menús y diálogos.
- **Tinta** (tinta): datos y texto principal.
- **Tinta Secundaria** (tinta-2): descripciones, ayudas, migas, texto de pestañas inactivas (7:1 sobre blanco).
- **Regla** (regla): bordes entre campos, separadores del cajetín, borde de botones secundarios.
- **Regla Fina** (regla-fina): líneas entre renglones de tabla.
- **Caja** (caja): hover del botón secundario y barras de desplazamiento.
- **Caja de Campo** (caja-campo): borde de los campos de formulario, casillas de selección y casillas de la hoja IPV; llega a 3:1 sobre el papel y la hoja.
- **Gris de Cero** (cero): ceros de la hoja, número de renglón y unidad del ingrediente. Pesa menos que una cifra real y mantiene 4,5:1 sobre las celdas calculadas.
- **Gris de Columna** (col-n): números de columna (1)…(8) sobre la cabecera.

### Named Rules
**The Two Inks Rule.** Lo impreso va en verde petróleo; lo que escribe o calcula la persona va en negro. Un dato nunca se pinta en la tinta del formulario, y una etiqueta nunca en negro.

**The Meaningful Red Rule.** El rojo significa faltante (o error/borrado confirmado) y el azul significa sobrante. No se usan como acento decorativo. El botón de quitar en renglones es neutro en reposo y solo se pone rojo al pasar el ratón.

## Typography

**Display Font:** no hay; el sistema no tiene un nivel display.
**Body Font:** Archivo Variable (con system-ui, Segoe UI, sans-serif), empaquetada con la app vía @fontsource-variable/archivo con eje de anchura 62–125 %.
**Label Font:** la misma Archivo, en anchura estrecha (75 %) y mayúsculas.

**Character:** una sola familia que hace de dos: estrecha y en versalitas actúa como la tipografía impresa del formulario; a anchura normal es la letra clara y tabular de los datos.

### Hierarchy
- **Headline** (700, 26px, 1.25): título de pantalla en el encabezado de página. En la hoja IPV el título es algo menor (24px, 21px en móvil) porque comparte franja con el cajetín.
- **Title** (700, 17px): título de diálogo. Los subtítulos de bloque usan 700 a 15px.
- **Body** (400, 14px, 1.45, cifras tabulares): texto general y celdas de tabla, incluidas las cifras de la hoja IPV. Descripciones con ancho máximo de 70ch.
- **Label** (700, 11.5px, 0.06em, mayúsculas, anchura 75 %): etiquetas de campo, términos del cajetín, cabeceras de tabla (0.05em) y etiquetas de ficha apilada en móvil (11px).
- **Sello** (800, 12px, 0.06em, mayúsculas, anchura 80 %): estado de la hoja dentro de su recuadro.
- **Texto pequeño** (13px): migas, ayudas y errores de campo; número de renglón y unidad a 12px.

### Named Rules
**The One Size Per Table Rule.** Todas las cifras de una tabla van al mismo tamaño (14px) y tabulares. La jerarquía dentro de la tabla se hace con peso (700 en la diferencia, 600 en el ingrediente) y con fondo, nunca con tamaño.

**The Decimal Comma Rule.** Las cantidades se muestran con coma decimal y tres decimales (28,000; faltante −1,000), en pantalla y en el PDF, con `fmtCantidad` de `frontend/src/utils/numero.js`. Al escribir se acepta coma o punto y operaciones sencillas (12+6); lo que no es una cantidad válida o es negativo se avisa y no se guarda.

**The Printed Label Rule.** Las etiquetas de formulario son estrechas, en mayúsculas y en tinta verde. Se usan para nombrar campos y columnas, no como antetítulo encima de un encabezado.

## Layout

- **Contenedor de página:** ancho máximo 1200px, márgenes de 24px. La hoja IPV usa 1480px y ocupa la altura de la ventana menos la barra (52px; 96px en móvil, donde la navegación pasa a una segunda fila de 44px), con la tabla desplazándose dentro de la hoja.
- **Encabezado de página:** título y descripción a la izquierda, acciones a la derecha, cerrado por una regla de tinta de 1px y 20px de margen inferior.
- **Cajetín de la hoja:** a partir de 1024px la cabecera de la hoja se divide en título + acciones y un cajetín de hasta 560px con celdas Negocio / Área / Fecha / Estado separadas por reglas.
- **Ritmo:** pasos de 4, 8, 12, 16 y 24px. Las celdas llevan 12px de relleno horizontal; las cabeceras 8px vertical.
- **Renglón:** 36px en todas las tablas; el estado vacío ocupa 72px.
- **Responsive:** por debajo de 640px las tablas de listas (`.tabla-apilable`) se convierten en fichas apiladas con la etiqueta de cada campo tomada de `data-label`. La hoja IPV no se apila: mantiene sus columnas (ancho mínimo 1040px), se desplaza en horizontal y fija la columna Ingrediente a la izquierda.
- **Puntos de corte:** 640px (apilado), 768px (barra en una fila), 1024px (cajetín al lado).

### Named Rules
**The Fixed Column Order Rule.** El orden de columnas de la hoja IPV es el del modelo oficial: Nº (renglón), Ingrediente, (1) Inicio, (2) Entradas, (3) Consumo, (4) Merma, (5) Otras salidas, (6) Final físico, (7) Final teórico, (8) Diferencia. Ningún rediseño lo cambia. La (7) se llama «Final teórico», como en el PDF y en el dominio (antes la pantalla decía «Final consumo»).

## Elevation & Depth

El sistema es plano. No hay sombras de elevación: hojas, menús y diálogos se separan del papel por su borde de 1px en tinta o regla, y los diálogos por un velo de tinta negra al 40 %. Donde el código usa `box-shadow` es para dibujar una regla, no profundidad: la regla de 1px que separa la columna fija de Ingrediente, el subrayado de 3px de la sección activa en la barra y el doble borde de foco de la celda editable.

### Named Rules
**The Ruled Not Raised Rule.** La profundidad se expresa con reglas y fondos planos (papel, hoja, verde velado). Si una pieza parece necesitar sombra, necesita un borde.

## Shapes

Esquinas casi rectas: 1px en campos de celda, 2px como radio base (`--radius`), con escala 1/2/3/4px. Bordes de 1px en todo; el sello es la única pieza con borde de 2px. Las marcas, avisos y contadores son rectángulos sin redondeo. Nada es una píldora ni un círculo, salvo el giro del indicador de carga.

## Components

### Buttons
Impresos y firmes: rectángulos de 36px con borde de 1px, texto semibold de 14px e icono lucide de 16px.
- **Shape:** esquina de 1px (rounded-sm).
- **Primary:** verde petróleo lleno con texto blanco; hover en verde hondo.
- **Outline:** hoja blanca con borde y texto en verde; hover en verde velado. Es la acción secundaria habitual (Exportar PDF).
- **Secondary:** hoja blanca con regla neutra y texto negro; hover con borde caja y verde velado.
- **Destructive:** rojo faltante lleno, solo en confirmaciones.
- **Destructive-outline:** sin borde y en tinta secundaria en reposo; al pasar el ratón, borde y texto rojos sobre rojo suave.
- **Ghost / Link:** sin caja; el enlace en verde con subrayado al pasar.
- **Tamaños:** 24, 32, 36 (por defecto) y 40px; iconos cuadrados equivalentes.
- **Focus:** contorno de 2px en verde con separación de 1px. Deshabilitado al 50 %.
- **Trabajando:** el icono se sustituye por el indicador giratorio y el texto puede cambiar ("Guardando…").

### Chips (Marcas)
- **Style:** rectángulo de 24px, borde de 1px, fondo blanco, texto semibold de 12.5px en la tinta del estado (neutro, éxito, aviso, faltante, sobrante).
- **Contador de área:** cuadro verde suave con regla y cifra en tinta de formulario, junto al nombre de la pestaña, solo cuando hay diferencias. Es neutro a propósito: cuenta faltantes y sobrantes, y el rojo solo significa faltante. Lo pendiente (diferencias sin explicar) va en ámbar en la barra de la hoja.

### Cards / Containers (Hoja)
- **Corner Style:** recta.
- **Background:** blanco sobre papel.
- **Shadow Strategy:** ninguna (ver Elevation & Depth).
- **Border:** 1px en tinta de formulario. Las hojas no se anidan.
- **Internal Padding:** 16–20px en cabeceras; las tablas van a sangre.

### Inputs / Fields
- **Style:** 36px, borde caja-campo de 1px, fondo blanco, esquina de 1px, texto 14px. Etiqueta encima en estilo Label; ayuda o error debajo a 13px.
- **Hover:** borde verde en el selector y el buscador; el campo de texto no cambia.
- **Focus:** borde verde más anillo interior de 1px verde (borde doble, sin halo exterior).
- **Error:** borde rojo y mensaje rojo 500 debajo.
- **Selector:** `<select>` nativo con el mismo aspecto y chevron en verde gris; se prefiere al desplegable personalizado por ser el que conoce el usuario poco técnico.
- **Buscador (Combobox):** mismo campo, abre una lista filtrable en un panel blanco con borde.

### Navigation
- **Barra superior:** 52px, fondo verde petróleo lleno, texto blanco. Nombre "CONTROL IPV" en 800, 15px, mayúsculas estrechas. Selector de negocio como recuadro de 32px con borde blanco al 40 %.
- **Secciones:** texto blanco al 80 %, 14px; la activa en semibold blanco con subrayado interior de 3px blanco.
- **Configuración:** a la derecha, solo icono en móvil.
- **Móvil:** las secciones pasan a una segunda fila de 44px desplazable, separada por una regla blanca al 15 %.
- **Pestañas de área (en la hoja):** 44px, subrayado de 3px en verde en la activa (texto negro, 700), inactivas en tinta secundaria.

### Hoja IPV (componente firma)
- **Cabecera de columna:** etiqueta estrecha en verde sobre verde velado, con el número de columna (1)…(8) en gris de columna encima y, en las calculadas, la fórmula en negro 600 a anchura 90 % y sin mayúsculas debajo. Cabecera fija al desplazar.
- **Renglón:** 36px; número de renglón con dos cifras (01, 02…) en gris de cero a 12px; ingrediente en 600 con su unidad en minúsculas a 12px en el mismo gris, recortado con puntos suspensivos y fijo a la izquierda. En el teléfono, la diferencia (8) queda además fija a la derecha.
- **Celda editable:** caja de 92×28px con borde caja-campo, cifra alineada a la derecha, seguida de un botón de comentario de 24px (contorno en verde gris; lleno en verde cuando ya tiene comentario). Al entrar se selecciona la cifra; se confirma al salir de cualquier forma y las columnas (7) y (8) se recalculan en el servidor. Las flechas mueven en las cuatro direcciones como en una hoja de cálculo (Enter o ↓ bajan, ↑ sube, ← y → van a la casilla editable anterior o siguiente del renglón; mientras se escribe, ← y → recorren el texto y solo saltan en su borde), Esc deshace lo escrito y Alt+C abre el comentario (el botón queda fuera del orden de Tab).
- **Sello de estado:** recuadro de 2px en currentColor con texto en mayúsculas estrechas: «Nueva» (el día no tiene hoja guardada), «Sin guardar» (en ámbar, hay cambios) o «Guardada», con «a las hh:mm» debajo tras guardar en la visita. Mientras se abre la hoja dice «Abriendo…» sin recuadro.
- **Celda calculada:** fondo verde velado, cifra en negro; la leyenda "Calculado automáticamente" con su muestra cuadrada explica el código.
- **Diferencia:** rojo 700 si falta, azul 700 si sobra, gris de cero si es cero.
- **Avisos flotantes:** abajo a la derecha, para no tapar el cajetín ni el sello. Los errores se quedan hasta cerrarlos; las advertencias duran 10 s.
- **Área sin productos:** en vez de las cabeceras vacías, una frase y el enlace a «Modelos de área».
- **Casillas marcadas:** rojo (cifra rechazada, hasta escribir una válida) y ámbar con fondo suave (inicio que no coincide con el cierre del día anterior).

### Avisos
Franja con borde de 1px, icono de 18px a la izquierda y texto negro: error (rojo sobre rojo suave), aviso (ámbar sobre ámbar suave), éxito (verde sobre verde velado), información (regla sobre blanco).

### Diálogos
Hoja blanca con borde verde, cabecera separada por regla de tinta, cuerpo desplazable y pie de acciones sobre papel con regla neutra. Entrada con fundido y ligero zoom. Se centran sin `translate`, para que lo que se arrastra dentro siga al puntero.

### Cambios sin guardar
Toda pantalla que edite pregunta antes de perder algo (menú, Atrás, recargar o cerrar la ventana), con `utils/cambiosSinGuardar.js`.

### Reporte PDF
La hoja de la pantalla, impresa (`views/ipv/ReporteIPV.jsx`): mismos colores, Archivo (instancias fijas en `assets/fonts/`, con cifras tabulares), banda verde, cajetín con sello y las columnas de `COLUMNAS` en su orden. Primero el resumen y las notas, después una tabla por área. A4 vertical.

### Movimiento
Poco y con un motivo; las funciones están en `utils/movimiento.js`.
- **Casilla calculada que cambia** por algo que se hizo en la hoja: tinte que se desvanece en 900 ms. Nada destella al abrir un día, cambiar de área o buscar.
- **Casilla escrita que cambia la app** (usar el cierre, poner a cero, deshacer): el mismo tinte. Lo que se acaba de teclear no destella.
- **Salto a la siguiente diferencia** (Alt+D): el renglón de destino se tiñe.
- **Botón pulsado:** baja 1px mientras se mantiene.
- **Sello «Guardada»:** al guardar, se estampa (280 ms). Con «reducir movimiento», solo aparece.
- **Avisos flotantes:** entran subiendo 4px (200 ms) y salen fundiéndose (150 ms).
- **Modelos de área:** al agregar, se dice en qué renglón quedó y el renglón se tiñe; la vista no se mueve del buscador.

## Do's and Don'ts

### Do:
- **Do** dibujar la estructura con reglas de 1px: tinta de formulario para el contorno de la hoja y la base de las cabeceras, regla fina entre renglones.
- **Do** mantener el renglón de 36px y las cifras tabulares a 14px en cualquier tabla nueva, alineadas a la derecha.
- **Do** numerar las columnas del modelo y escribir la fórmula en las calculadas, y darles el fondo verde velado.
- **Do** usar el `<select>` nativo y etiquetas explícitas encima de cada campo; los usuarios son poco técnicos.
- **Do** reservar el rojo para faltante y errores y el azul para sobrante.
- **Do** pasar las tablas de listas a fichas apiladas por debajo de 640px, conservando la hoja IPV como tabla desplazable.

### Don't:
- **Don't** añadir sombras de elevación, degradados ni tema oscuro.
- **Don't** redondear más de 4px ni usar píldoras.
- **Don't** cambiar el orden de columnas de la hoja IPV ni reducir su densidad.
- **Don't** usar varios tamaños de cifra dentro de una tabla ni pintar datos en la tinta del formulario.
- **Don't** poner la etiqueta estrecha en mayúsculas como antetítulo encima de un encabezado; es para nombrar campos y columnas.
- **Don't** poner en rojo una acción de quitar en reposo.
