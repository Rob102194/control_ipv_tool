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

<!-- impeccable:design-map -->
Name: Control IPV
Colors: primary: tinta-form #1e5b53; secondary: faltante #c8102e; tertiary: aviso #8a5300; neutral: papel #f4f5f1; primary: tinta-form-hover #174841; primary: tinta-form-suave #eef3f1 (+14 more in the sidecar)
Fonts: Archivo Variable (headline, title, body, label, sello)
Spacing: xs 4px, sm 8px, md 12px, lg 16px, xl 24px, renglon 36px
Radius: sm 1px, md 2px, lg 3px, xl 4px
North Star: "El Formulario Normalizado"
Rules:
- The Two Inks Rule. Lo impreso va en verde petróleo; lo que escribe o calcula la persona va en negro.
- The Meaningful Red Rule. El rojo significa faltante (o error/borrado confirmado) y el azul significa sobrante.
- The One Size Per Table Rule. Todas las cifras de una tabla van al mismo tamaño (14px) y tabulares.
- The Decimal Comma Rule. Las cantidades se muestran con coma decimal y tres decimales (28,000; faltante −1,000), en pantalla y en el PDF, con `fmtCantidad` de `frontend/src/utils/numero.js`.
- The Printed Label Rule. Las etiquetas de formulario son estrechas, en mayúsculas y en tinta verde.
- The Fixed Column Order Rule. El orden de columnas de la hoja IPV es el del modelo oficial: Nº (renglón), Ingrediente, (1) Inicio, (2) Entradas, (3) Consumo, (4) Merma, (5) Otras salidas, (6) Final físico, (7) Final teórico, (8) Diferencia.
- The Ruled Not Raised Rule. La profundidad se expresa con reglas y fondos planos (papel, hoja, verde velado).
Don't:
- Don't añadir sombras de elevación, degradados ni tema oscuro.
- Don't redondear más de 4px ni usar píldoras.
- Don't cambiar el orden de columnas de la hoja IPV ni reducir su densidad.
- Don't usar varios tamaños de cifra dentro de una tabla ni pintar datos en la tinta del formulario.
- Don't poner la etiqueta estrecha en mayúsculas como antetítulo encima de un encabezado; es para nombrar campos y columnas.
- Don't poner en rojo una acción de quitar en reposo.
Do:
- Do dibujar la estructura con reglas de 1px: tinta de formulario para el contorno de la hoja y la base de las cabeceras, regla fina entre renglones.
- Do mantener el renglón de 36px y las cifras tabulares a 14px en cualquier tabla nueva, alineadas a la derecha.
- Do numerar las columnas del modelo y escribir la fórmula en las calculadas, y darles el fondo verde velado.
- (+3 more)
Map: frontend/src/utils/numero.js
Full: .impeccable/design-full.md (read a section when you need its detail)
