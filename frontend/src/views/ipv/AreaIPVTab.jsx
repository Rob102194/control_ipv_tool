import React from 'react';
import EditableCell from './EditableCell';

// Columnas del modelo IPV, en el orden del modelo en papel. Las calculadas
// llevan su fórmula en la cabecera, con los números de columna, para que se
// vea de dónde sale cada cifra.
const COLUMNAS = [
    { n: 1, campo: 'inicio', titulo: 'Inicio', editable: true },
    { n: 2, campo: 'entradas', titulo: 'Entradas', editable: true },
    { n: 3, campo: 'consumo', titulo: 'Consumo', formula: 'ventas × receta' },
    { n: 4, campo: 'merma', titulo: 'Merma', editable: true },
    { n: 5, campo: 'otras_salidas', titulo: 'Otras salidas', editable: true },
    { n: 6, campo: 'final_fisico', titulo: 'Final físico', editable: true },
    { n: 7, campo: 'final_teorico', titulo: 'Final consumo', formula: '1+2−3−4−5' },
];

const ETIQUETA_CAMPO = {
    inicio: 'Inicio',
    entradas: 'Entradas',
    merma: 'Merma',
    otras_salidas: 'Otras salidas',
    final_fisico: 'Final físico',
};

const fmt = (v) => Number(v || 0).toFixed(3);

// Un faltante se muestra con signo menos tipográfico (−), no con guion.
const fmtDiferencia = (v) => {
    const n = Number(v || 0);
    return n < 0 ? `−${Math.abs(n).toFixed(3)}` : n.toFixed(3);
};

const claseDiferencia = (v) => {
    const n = Number(v || 0);
    if (n < -0.0005) return 'dif-neg';
    if (n > 0.0005) return 'dif-pos';
    return 'dif-cero';
};

// Tabla de inventario de un área: renglones numerados, celdas editables con
// caja y celdas calculadas tintadas (sin caja), para que no se confundan.
function AreaIPVTab({ areaData, unidades = {}, onItemChange, onCommentChange }) {
    return (
        <table className="tabla ipv-tabla min-w-[1040px]">
            <thead>
                <tr>
                    <th className="ipv-col-rgl" scope="col"><span className="col-n">&nbsp;</span>Rgl.</th>
                    <th className="ipv-col-ing" scope="col"><span className="col-n">&nbsp;</span>Ingrediente</th>
                    {COLUMNAS.map(c => (
                        <th key={c.campo} scope="col">
                            <span className="col-n">({c.n})</span>
                            {c.titulo}
                            {c.formula && <span className="col-f">{c.formula}</span>}
                        </th>
                    ))}
                    <th scope="col">
                        <span className="col-n">(8)</span>
                        Diferencia
                        <span className="col-f">6−7</span>
                    </th>
                </tr>
            </thead>
            <tbody>
                {areaData.map((item, i) => {
                    const nombre = item.producto_nombre || 'Producto no encontrado';
                    const unidad = unidades[item.producto_id];
                    return (
                        <tr key={item.producto_id}>
                            <td className="ipv-col-rgl">{String(i + 1).padStart(2, '0')}</td>
                            <td className="ipv-col-ing" title={unidad ? `${nombre} (${unidad})` : nombre}>
                                <span className="ipv-clamp">
                                    <span className="ipv-nombre">{nombre}</span>
                                    {unidad && <span className="ipv-unidad">{unidad.toLowerCase()}</span>}
                                </span>
                            </td>
                            {COLUMNAS.map(c => c.editable ? (
                                <td key={c.campo}>
                                    <EditableCell
                                        label={`${ETIQUETA_CAMPO[c.campo]} de ${nombre}`}
                                        value={item[c.campo]}
                                        onChange={(value) => onItemChange(item.producto_id, c.campo, value)}
                                        onCommentChange={(comment) => onCommentChange(item.producto_id, c.campo, comment)}
                                        comment={item.comentarios ? item.comentarios[c.campo] : ''}
                                    />
                                </td>
                            ) : (
                                <td key={c.campo} className="calc" title="Calculado automáticamente">
                                    {fmt(item[c.campo])}
                                </td>
                            ))}
                            <td className={claseDiferencia(item.diferencia)}>
                                {fmtDiferencia(item.diferencia)}
                            </td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}

export default AreaIPVTab;
