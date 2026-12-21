import React, { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import EditableCell from './EditableCell';
import ComentarioCelda from './ComentarioCelda';
import { fmtCantidad, fmtDiferencia } from '../../utils/numero';
import { destellar } from '../../utils/movimiento';

// Columnas del modelo IPV, en el orden del modelo en papel. Las calculadas
// llevan su fórmula en la cabecera, con los números de columna, para que se
// vea de dónde sale cada cifra. `ayuda` aparece al pasar sobre la cabecera.
export const COLUMNAS = [
    { n: 1, campo: 'inicio', titulo: 'Inicio', editable: true,
        ayuda: 'Existencia al empezar el día.' },
    { n: 2, campo: 'entradas', titulo: 'Entradas', editable: true,
        ayuda: 'Lo que entró en el área durante el día.' },
    { n: 3, campo: 'consumo', titulo: 'Consumo', formula: 'ventas × receta',
        ayuda: 'Calculado: ventas del día por la cantidad de cada receta.' },
    { n: 4, campo: 'merma', titulo: 'Merma', editable: true,
        ayuda: 'Producto perdido o estropeado.' },
    { n: 5, campo: 'otras_salidas', titulo: 'Otras salidas', editable: true,
        ayuda: 'Salidas que no son ventas ni merma.' },
    { n: 6, campo: 'final_fisico', titulo: 'Final físico', editable: true,
        ayuda: 'Lo que se contó al cerrar.' },
    { n: 7, campo: 'final_teorico', titulo: 'Final teórico', formula: '1+2−3−4−5',
        ayuda: 'Calculado: lo que debería quedar.' },
];

export const COLUMNA_DIFERENCIA = {
    n: 8, titulo: 'Diferencia', formula: '6−7',
    ayuda: 'Calculado: final físico menos final teórico. Negativa (−) es faltante; positiva (+), sobrante.',
};

const ETIQUETA_CAMPO = Object.fromEntries(COLUMNAS.map(c => [c.campo, c.titulo]));

const claseDiferencia = (v) => {
    const n = Number(v || 0);
    if (n < -0.0005) return 'dif-neg';
    if (n > 0.0005) return 'dif-pos';
    return 'dif-cero';
};

const tieneDiferencia = (v) => Math.abs(Number(v || 0)) > 0.0005;

// Renglón con diferencia y sin ningún comentario que la explique (en la
// diferencia o en cualquier casilla del renglón).
export const sinExplicar = (item) =>
    tieneDiferencia(item.diferencia)
    && !Object.values(item.comentarios || {}).some(t => t && t.trim());

// Destella la casilla calculada cuando su cifra cambia a raíz de algo que se
// hizo en la hoja (`activo`), no al abrirla.
function useDestello(valor, activo) {
    const ref = useRef(null);
    const texto = fmtCantidad(valor);
    const anterior = useRef(texto);
    useLayoutEffect(() => {
        if (anterior.current === texto) return;
        anterior.current = texto;
        if (activo) destellar(ref.current);
    }, [texto, activo]);
    return ref;
}

function CeldaCalculada({ valor, activo }) {
    const ref = useDestello(valor, activo);
    return (
        <td ref={ref} className={cn('calc', !Number(valor) && 'cero')} title="Calculado automáticamente">
            {fmtCantidad(valor)}
        </td>
    );
}

// Columna (8): la cifra y, si hay diferencia o ya está explicada, el botón
// para explicarla. Es lo que se pregunta en una revisión, así que el
// comentario puede ir aquí y no solo en la casilla que lo causó.
function CeldaDiferencia({ item, nombre, onCommentChange, destella }) {
    const ref = useDestello(item.diferencia, destella);
    const [abierto, setAbierto] = useState(false);
    const comentario = item.comentarios?.diferencia || '';
    const otros = Object.entries(item.comentarios || {})
        .filter(([campo, t]) => campo !== 'diferencia' && t && t.trim())
        .map(([campo]) => ETIQUETA_CAMPO[campo] || campo);
    const mostrarBoton = tieneDiferencia(item.diferencia) || comentario;
    return (
        <td ref={ref} className={cn('calc ipv-col-dif', claseDiferencia(item.diferencia))}>
            <div className="flex items-center justify-end gap-1">
                <span>{fmtDiferencia(item.diferencia)}</span>
                {mostrarBoton ? (
                    <ComentarioCelda
                        enTab
                        data-explicar=""
                        comment={comentario}
                        label={`Diferencia de ${nombre}`}
                        onChange={(t) => onCommentChange(item.producto_id, 'diferencia', t)}
                        abierto={abierto}
                        onAbrir={() => setAbierto(true)}
                        onCerrar={() => setAbierto(false)}
                        contexto={`Diferencia de ${nombre}: ${fmtDiferencia(item.diferencia)}`
                            + (Number(item.diferencia) < 0 ? ' (faltante)' : Number(item.diferencia) > 0 ? ' (sobrante)' : '')
                            + `. Final físico ${fmtCantidad(item.final_fisico)} − final teórico ${fmtCantidad(item.final_teorico)}.`}
                        ejemplo={Number(item.diferencia) > 0
                            ? 'una entrada que no se anotó en (2)'
                            : 'se rompió una botella y no se apuntó como merma'}
                        titulo={otros.length && !comentario
                            ? `Explicar la diferencia (ya hay comentario en ${otros.join(', ')})`
                            : comentario ? 'Editar la explicación' : 'Explicar la diferencia'}
                    />
                ) : (
                    <span className="inline-block size-6 shrink-0" aria-hidden="true" />
                )}
            </div>
        </td>
    );
}

function Cabecera({ col, className, children }) {
    return (
        <th scope="col" className={className} title={col ? `(${col.n}) ${col.titulo}: ${col.ayuda}` : undefined}>
            {children}
        </th>
    );
}

// Tabla de inventario de un área: renglones numerados, celdas editables con
// caja y celdas calculadas tintadas (sin caja), para que no se confundan.
// `filas` son { item, numero }: `numero` es el del renglón en el modelo, que
// no cambia aunque se filtre la tabla. `cierres` ({ producto_id: cifra }) es
// el final físico del día anterior, para marcar el inicio que no cuadra.
function AreaIPVTab({ filas, unidades = {}, cierres, fechaCierre, onItemChange, onCommentChange, destella }) {
    return (
        <table className="tabla ipv-tabla min-w-[1040px]">
            <thead>
                <tr>
                    <th className="ipv-col-rgl" scope="col">
                        <span className="col-n">&nbsp;</span>
                        <abbr title="Número de renglón" className="no-underline">Nº</abbr>
                    </th>
                    <th className="ipv-col-ing" scope="col"><span className="col-n">&nbsp;</span>Ingrediente</th>
                    {COLUMNAS.map(c => (
                        <Cabecera key={c.campo} col={c} className={c.editable ? 'pr-[40px]' : undefined}>
                            <span className="col-n">({c.n})</span>
                            {c.titulo}
                            {c.formula && <span className="col-f">{c.formula}</span>}
                        </Cabecera>
                    ))}
                    <Cabecera col={COLUMNA_DIFERENCIA} className="ipv-col-dif sm:pr-[40px]">
                        <span className="col-n">(8)</span>
                        Diferencia
                        <span className="col-f">6−7</span>
                    </Cabecera>
                </tr>
            </thead>
            <tbody>
                {filas.map(({ item, numero }, i) => {
                    const nombre = item.producto_nombre || 'Producto no encontrado';
                    const unidad = unidades[item.producto_id];
                    return (
                        <tr key={item.producto_id} data-sin-explicar={sinExplicar(item) ? '' : undefined}>
                            <td className="ipv-col-rgl">{String(numero).padStart(2, '0')}</td>
                            <td className="ipv-col-ing" title={unidad ? `${nombre} (${unidad})` : nombre}>
                                <span className="ipv-clamp">
                                    <span className="ipv-nombre">{nombre}</span>
                                    {unidad && <span className="ipv-unidad">{unidad.toLowerCase()}</span>}
                                </span>
                            </td>
                            {COLUMNAS.map(c => c.editable ? (
                                <td key={c.campo}>
                                    <EditableCell
                                        label={`${c.titulo} de ${nombre}`}
                                        campo={c.campo}
                                        renglon={i}
                                        destella={destella}
                                        value={item[c.campo]}
                                        onChange={(value) => onItemChange(item.producto_id, c.campo, value)}
                                        onCommentChange={(comment) => onCommentChange(item.producto_id, c.campo, comment)}
                                        comment={item.comentarios ? item.comentarios[c.campo] : ''}
                                        referencia={c.campo === 'inicio' && cierres && cierres[item.producto_id] !== undefined
                                            ? { valor: cierres[item.producto_id], texto: `el cierre del ${fechaCierre}` }
                                            : undefined}
                                    />
                                </td>
                            ) : (
                                <CeldaCalculada key={c.campo} valor={item[c.campo]} activo={destella} />
                            ))}
                            <CeldaDiferencia item={item} nombre={nombre} onCommentChange={onCommentChange} destella={destella} />
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}

export default AreaIPVTab;
