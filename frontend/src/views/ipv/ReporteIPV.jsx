import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateEs } from '../../utils/date';
import { COLUMNAS, COLUMNA_DIFERENCIA } from './AreaIPVTab';
import regular from '../../assets/fonts/Archivo-Regular.ttf?inline';
import negrita from '../../assets/fonts/Archivo-Bold.ttf?inline';
import estrecha from '../../assets/fonts/Archivo-Etiqueta.ttf?inline';

// El reporte es la hoja de la pantalla, impresa: mismos colores, misma letra,
// mismo cajetín y mismas columnas numeradas. Primero el resumen y las notas,
// después la hoja de cada área.

// Los colores de :root en index.css (jsPDF no entiende variables CSS).
const HOJA = [255, 255, 255];
const FORM = [30, 91, 83];          // --tinta-form
const FORM_SUAVE = [238, 243, 241]; // calculadas y cabeceras
const CERO = [86, 112, 107];
const REGLA = [207, 218, 215];
const REGLA_FINA = [226, 232, 230];
const TINTA = [20, 23, 26];
const TINTA_2 = [62, 74, 72];
const FALTANTE = [200, 16, 46];
const FALTANTE_SUAVE = [251, 233, 236];
const SOBRANTE = [34, 81, 163];
const SOBRANTE_SUAVE = [232, 238, 248];
const AVISO = [138, 83, 0];
const AVISO_SUAVE = [251, 241, 223];

const MARGEN = 10;
const ARRIBA = 12; // donde empieza el contenido en las páginas siguientes
const PIE = 16;

const TIPOS = [
    { clave: 'faltantes', texto: 'FALTANTE', tinta: FALTANTE, fondo: FALTANTE_SUAVE },
    { clave: 'sobrantes', texto: 'SOBRANTE', tinta: SOBRANTE, fondo: SOBRANTE_SUAVE },
    { clave: 'mermas', texto: 'MERMA', tinta: AVISO, fondo: AVISO_SUAVE },
];

// Las columnas de la hoja, en su orden.
const CIFRAS = [...COLUMNAS, { ...COLUMNA_DIFERENCIA, campo: 'diferencia' }];
const CALCULADAS = new Set(['consumo', 'final_teorico', 'diferencia']);

// Las cifras llegan formateadas: "−1,000", "+0,500", "0,000".
const valor = (texto) => parseFloat(String(texto).replace('−', '-').replace('.', '').replace(',', '.')) || 0;

function cargarFuentes(doc) {
    [
        [regular, 'Archivo', 'normal'],
        [negrita, 'Archivo', 'bold'],
        [estrecha, 'ArchivoEtiqueta', 'normal'],
    ].forEach(([datos, familia, estilo]) => {
        const archivo = `${familia}-${estilo}.ttf`;
        doc.addFileToVFS(archivo, datos.slice(datos.indexOf(',') + 1));
        doc.addFont(archivo, familia, estilo);
    });
}

const ReporteIPV = (reporteData) => {
    const doc = new jsPDF();
    cargarFuentes(doc);
    const ancho = doc.internal.pageSize.width;
    const alto = doc.internal.pageSize.height;
    const util = ancho - MARGEN * 2;
    const fecha = formatDateEs(reporteData.fecha);
    let y = 0;

    const letra = (tamano, color = TINTA, estilo = 'normal', familia = 'Archivo') => {
        doc.setFont(familia, estilo);
        doc.setFontSize(tamano);
        doc.setTextColor(...color);
    };
    // Etiqueta de formulario: estrecha, en mayúsculas y en tinta verde.
    const etiqueta = (texto, x, yTexto, opciones = {}, tamano = 7.5, color = FORM) => {
        letra(tamano, color, 'normal', 'ArchivoEtiqueta');
        doc.text(texto.toUpperCase(), x, yTexto, opciones);
    };
    const regla = (x1, y1, x2, y2, color = REGLA, grosor = 0.2) => {
        doc.setDrawColor(...color);
        doc.setLineWidth(grosor);
        doc.line(x1, y1, x2, y2);
    };
    const saltarSiNoCabe = (necesario) => {
        if (y + necesario > alto - PIE) {
            doc.addPage();
            y = ARRIBA;
        }
    };
    const titulo = (texto, necesario) => {
        saltarSiNoCabe(necesario);
        letra(13, TINTA, 'bold');
        doc.text(texto, MARGEN, y + 4);
        y += 7;
    };
    const tabla = (opciones) => {
        autoTable(doc, {
            startY: y,
            theme: 'plain',
            margin: { left: MARGEN, right: MARGEN, top: ARRIBA, bottom: PIE },
            tableLineColor: FORM,
            tableLineWidth: 0.25,
            rowPageBreak: 'avoid',
            ...opciones,
        });
        y = doc.lastAutoTable.finalY + 8;
    };

    // --- Banda y cajetín ---
    doc.setFillColor(...FORM);
    doc.rect(0, 0, ancho, 13, 'F');
    etiqueta('Control IPV', MARGEN, 8.4, {}, 13, HOJA);
    etiqueta('Reporte de inventario diario', ancho - MARGEN, 8.2, { align: 'right' }, 8, HOJA);

    y = 18;
    const altoCabeza = 33;
    doc.setDrawColor(...FORM);
    doc.setLineWidth(0.25);
    doc.rect(MARGEN, y, util, altoCabeza);
    letra(17, TINTA, 'bold');
    doc.text(`Hoja del ${fecha}`, MARGEN + 5, y + 10.5);

    const yCajetin = y + 17;
    regla(MARGEN, yCajetin, ancho - MARGEN, yCajetin, FORM, 0.25);
    const campos = [MARGEN, MARGEN + util * 0.5, MARGEN + util * 0.73];
    campos.slice(1).forEach(x => regla(x, yCajetin, x, y + altoCabeza));
    ['Negocio', 'Fecha', 'Estado'].forEach((nombre, i) => etiqueta(nombre, campos[i] + 5, yCajetin + 5));
    letra(10, reporteData.negocio ? TINTA : TINTA_2, reporteData.negocio ? 'bold' : 'normal');
    doc.text(doc.splitTextToSize(reporteData.negocio || 'Sin nombre', util * 0.5 - 10)[0], campos[0] + 5, yCajetin + 11.5);
    letra(10, TINTA, 'bold');
    doc.text(reporteData.fecha.split('-').reverse().join('/'), campos[1] + 5, yCajetin + 11.5);

    // El sello de estado, como en el cajetín de la pantalla.
    const sello = reporteData.borrador
        ? { texto: 'BORRADOR', color: AVISO }
        : { texto: 'GUARDADA', color: FORM };
    letra(8.5, sello.color, 'normal', 'ArchivoEtiqueta');
    const anchoSello = doc.getTextWidth(sello.texto) + 5;
    doc.setDrawColor(...sello.color);
    doc.setLineWidth(0.6);
    doc.rect(campos[2] + 5, yCajetin + 7.3, anchoSello, 5.8);
    doc.text(sello.texto, campos[2] + 7.5, yCajetin + 11.4);
    if (reporteData.borrador) {
        letra(8, TINTA_2);
        doc.text('cifras sin guardar', campos[2] + 8 + anchoSello, yCajetin + 11.4);
    }
    y += altoCabeza + 9;

    // --- Resumen ---
    const filasResumen = [];
    for (const [area, r] of Object.entries(reporteData.resumen)) {
        const delArea = TIPOS.flatMap(tipo => r[tipo.clave].map(item => ({ tipo, item })));
        if (!delArea.length) continue;
        filasResumen.push([{ content: area, colSpan: 3, area: true }]);
        delArea.forEach(({ tipo, item }) => filasResumen.push([
            { content: tipo.texto, tipo },
            item.producto,
            `${item.cantidad} ${item.um}`,
        ]));
    }
    // Solo se afirma que no hubo nada si las hojas lo confirman: una lista
    // vacía porque se destildó todo en la vista previa no dice nada.
    const sinNovedad = Object.values(reporteData.areas).flat()
        .every(f => valor(f.diferencia) === 0 && valor(f.merma) === 0);

    if (filasResumen.length) {
        titulo('Resumen', 30);
        tabla({
            body: filasResumen,
            styles: {
                font: 'Archivo', fontSize: 9, textColor: TINTA,
                cellPadding: { top: 1.7, bottom: 1.7, left: 3, right: 3 },
                lineColor: REGLA_FINA, lineWidth: { bottom: 0.2 },
            },
            columnStyles: { 0: { cellWidth: 27 }, 2: { cellWidth: 36, halign: 'right' } },
            didParseCell: ({ cell }) => {
                if (cell.raw?.area) {
                    Object.assign(cell.styles, {
                        font: 'ArchivoEtiqueta', fontSize: 8, textColor: FORM, fillColor: FORM_SUAVE,
                    });
                    cell.text = [cell.raw.content.toUpperCase()];
                } else if (cell.raw?.tipo) {
                    cell.text = [''];
                }
            },
            didDrawCell: ({ cell }) => {
                const tipo = cell.raw?.tipo;
                if (!tipo) return;
                letra(7.5, tipo.tinta, 'normal', 'ArchivoEtiqueta');
                const w = doc.getTextWidth(tipo.texto) + 4;
                doc.setFillColor(...tipo.fondo);
                doc.setDrawColor(...tipo.tinta);
                doc.setLineWidth(0.2);
                doc.rect(cell.x + 3, cell.y + (cell.height - 4.4) / 2, w, 4.4, 'FD');
                doc.text(tipo.texto, cell.x + 5, cell.y + cell.height / 2 + 0.95);
            },
        });
    } else if (sinNovedad) {
        titulo('Resumen', 16);
        letra(9.5, TINTA_2);
        doc.text('Sin faltantes, sobrantes ni mermas.', MARGEN, y + 2);
        y += 11;
    }

    // --- Notas ---
    const notas = Object.entries(reporteData.notas).filter(([, lista]) => lista.length);
    if (notas.length) {
        titulo('Notas y comentarios', 30);
        tabla({
            body: notas.flatMap(([area, lista]) => [
                [{ content: area, area: true }],
                ...lista.map(nota => [nota]),
            ]),
            styles: {
                font: 'Archivo', fontSize: 9, textColor: TINTA,
                cellPadding: { top: 1.8, bottom: 1.8, left: 3, right: 3 },
                lineColor: REGLA_FINA, lineWidth: { bottom: 0.2 },
            },
            didParseCell: ({ cell }) => {
                if (!cell.raw?.area) return;
                Object.assign(cell.styles, {
                    font: 'ArchivoEtiqueta', fontSize: 8, textColor: FORM, fillColor: FORM_SUAVE,
                });
                cell.text = [cell.raw.content.toUpperCase()];
            },
        });
    }

    // --- La hoja de cada área ---
    const cabecera = [
        { content: '', titulo: 'Nº', alinear: 'left' },
        { content: '', titulo: 'Ingrediente', alinear: 'left' },
        ...CIFRAS.map(c => ({ content: '', titulo: c.titulo, n: c.n, formula: c.formula })),
    ];
    const anchoNumero = 8;
    const anchoCifra = 17;
    const columnas = {
        0: { cellWidth: anchoNumero, textColor: CERO, fontSize: 7.5 },
        1: { cellWidth: util - anchoNumero - anchoCifra * CIFRAS.length, fontStyle: 'bold' },
    };
    CIFRAS.forEach((c, i) => {
        columnas[i + 2] = { cellWidth: anchoCifra, halign: 'right' };
    });

    for (const [area, filas] of Object.entries(reporteData.areas)) {
        if (!filas.length) continue;
        titulo(area, 34);
        tabla({
            head: [cabecera],
            body: filas.map((f, i) => [
                String(i + 1).padStart(2, '0'),
                { content: f.producto, um: f.um },
                ...CIFRAS.map(c => f[c.campo]),
            ]),
            styles: {
                font: 'Archivo', fontSize: 8, textColor: TINTA, valign: 'middle', minCellHeight: 6.4,
                cellPadding: { top: 1.4, bottom: 1.4, left: 1.6, right: 1.6 },
                lineColor: REGLA_FINA, lineWidth: { bottom: 0.2 },
            },
            headStyles: { fillColor: FORM_SUAVE, minCellHeight: 13, lineColor: FORM, lineWidth: { bottom: 0.3 } },
            columnStyles: columnas,
            didParseCell: ({ cell, column, row, section }) => {
                if (section !== 'body') return;
                if (column.index === 1) {
                    // Sitio para la unidad, a la derecha del nombre.
                    cell.styles.cellPadding = { top: 1.4, bottom: 1.4, left: 1.6, right: 8 };
                    return;
                }
                const columna = CIFRAS[column.index - 2];
                if (!columna) return;
                const n = valor(cell.raw);
                if (CALCULADAS.has(columna.campo)) cell.styles.fillColor = FORM_SUAVE;
                if (n === 0) cell.styles.textColor = CERO;
                if (columna.campo === 'diferencia' && n !== 0) {
                    cell.styles.textColor = n < 0 ? FALTANTE : SOBRANTE;
                    cell.styles.fontStyle = 'bold';
                }
                if (columna.campo === 'inicio' && filas[row.index].inicioNoCuadra) {
                    cell.styles.fillColor = AVISO_SUAVE;
                }
            },
            didDrawCell: ({ cell, column, section }) => {
                if (section === 'body' && column.index === 1) {
                    etiqueta(cell.raw.um, cell.x + cell.width - 1.6, cell.y + cell.height / 2 + 0.9,
                        { align: 'right' }, 6.5, TINTA_2);
                }
                if (section !== 'head') return;
                const { titulo: nombre, n, formula, alinear = 'right' } = cell.raw;
                const x = alinear === 'left' ? cell.x + 1.6 : cell.x + cell.width - 1.6;
                const opciones = { align: alinear };
                // De abajo arriba, para que los títulos queden alineados.
                let base = cell.y + cell.height - 2;
                if (formula) {
                    letra(6, TINTA, 'normal', 'ArchivoEtiqueta');
                    doc.text(formula, x, base, opciones);
                }
                base -= 3;
                letra(6.8, FORM, 'normal', 'ArchivoEtiqueta');
                const lineas = doc.splitTextToSize(nombre.toUpperCase(), cell.width - 2);
                lineas.slice().reverse().forEach(linea => {
                    doc.text(linea, x, base, opciones);
                    base -= 2.7;
                });
                if (n) etiqueta(`(${n})`, x, base, opciones, 6.5, CERO);
            },
        });
    }

    // --- Pie, en todas las páginas ---
    const paginas = doc.internal.getNumberOfPages();
    const generado = new Date().toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
    const marca = [reporteData.borrador && 'BORRADOR (cifras sin guardar)', reporteData.negocio, `Hoja del ${fecha}`, `generado el ${generado}`]
        .filter(Boolean).join(' · ');
    for (let i = 1; i <= paginas; i++) {
        doc.setPage(i);
        regla(MARGEN, alto - 12, ancho - MARGEN, alto - 12, FORM, 0.25);
        letra(7.5, reporteData.borrador ? AVISO : TINTA_2);
        doc.text(doc.splitTextToSize(marca, util - 28)[0], MARGEN, alto - 7.5);
        letra(7.5, TINTA_2);
        doc.text(`Página ${i} de ${paginas}`, ancho - MARGEN, alto - 7.5, { align: 'right' });
    }

    return {
        blob: doc.output('blob'),
        nombre: `reporte_ipv_${reporteData.fecha}${reporteData.borrador ? '_borrador' : ''}.pdf`,
    };
};

export default ReporteIPV;
