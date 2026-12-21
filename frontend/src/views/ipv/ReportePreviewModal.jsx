import React, { useEffect, useMemo, useState } from 'react';
import { FileDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Aviso, BotonAccion, Marca, Modal } from '@/components/app';

const TIPOS_RESUMEN = [
    { clave: 'faltantes', etiqueta: 'Faltante', badge: 'faltante' },
    { clave: 'sobrantes', etiqueta: 'Sobrante', badge: 'sobrante' },
    { clave: 'mermas', etiqueta: 'Merma', badge: 'aviso' },
];

// Vista previa del informe antes de exportarlo a PDF: muestra el resumen
// (faltantes/sobrantes/mermas) y las notas generadas automáticamente, y deja
// destildar las que no sean relevantes (p. ej. una diferencia de 15 g, o una
// nota de "cierre anterior" que no interesa) antes de generar el PDF final.
//
// Si la hoja tiene cambios sin guardar lo dice y ofrece guardar antes: un PDF
// de cifras sin guardar sale marcado como BORRADOR. `sinExplicar` es cuántas
// diferencias no tienen comentario (no tendrán nota en el informe).
function ReportePreviewModal({ show, onHide, reporteData, onExportar, sinGuardar = false, guardando = false, sinExplicar = 0 }) {
    const [excluidos, setExcluidos] = useState(() => new Set());

    // Cada vez que se abre con datos nuevos, todo arranca incluido.
    useEffect(() => {
        if (show) setExcluidos(new Set());
    }, [show, reporteData]);

    const filasResumen = useMemo(() => {
        if (!reporteData) return [];
        const filas = [];
        for (const areaNombre in reporteData.resumen) {
            const r = reporteData.resumen[areaNombre];
            TIPOS_RESUMEN.forEach(({ clave, etiqueta, badge }) => {
                (r[clave] || []).forEach((item, idx) => {
                    filas.push({
                        key: `resumen|${areaNombre}|${clave}|${idx}`,
                        areaNombre, etiqueta, badge,
                        texto: `${item.producto}: ${item.cantidad} ${item.um}`,
                    });
                });
            });
        }
        return filas;
    }, [reporteData]);

    const filasNotas = useMemo(() => {
        if (!reporteData) return [];
        const filas = [];
        for (const areaNombre in reporteData.notas) {
            (reporteData.notas[areaNombre] || []).forEach((texto, idx) => {
                filas.push({ key: `nota|${areaNombre}|${idx}`, areaNombre, texto });
            });
        }
        return filas;
    }, [reporteData]);

    const agruparPorArea = (filas) => {
        const porArea = new Map();
        filas.forEach(f => {
            if (!porArea.has(f.areaNombre)) porArea.set(f.areaNombre, []);
            porArea.get(f.areaNombre).push(f);
        });
        return porArea;
    };

    const toggle = (key) => {
        setExcluidos(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key); else next.add(key);
            return next;
        });
    };

    const totalFilas = filasResumen.length + filasNotas.length;
    const totalExcluidas = excluidos.size;

    const marcarTodo = (incluir) => {
        if (incluir) {
            setExcluidos(new Set());
        } else {
            setExcluidos(new Set([...filasResumen, ...filasNotas].map(f => f.key)));
        }
    };

    // modo: 'normal' | 'guardar' (guardar la hoja y luego exportar) | 'borrador'
    const handleExportar = (modo = 'normal') => {
        if (!reporteData) return;
        // Reconstruye resumen/notas aplicando las exclusiones; las tablas por
        // área (los números reales) se exportan siempre completas, tal cual.
        const resumenFiltrado = {};
        for (const areaNombre in reporteData.resumen) {
            const r = reporteData.resumen[areaNombre];
            resumenFiltrado[areaNombre] = {};
            TIPOS_RESUMEN.forEach(({ clave }) => {
                resumenFiltrado[areaNombre][clave] = (r[clave] || []).filter(
                    (_, idx) => !excluidos.has(`resumen|${areaNombre}|${clave}|${idx}`)
                );
            });
        }
        const notasFiltradas = {};
        for (const areaNombre in reporteData.notas) {
            notasFiltradas[areaNombre] = (reporteData.notas[areaNombre] || []).filter(
                (_, idx) => !excluidos.has(`nota|${areaNombre}|${idx}`)
            );
        }
        onExportar({ ...reporteData, resumen: resumenFiltrado, notas: notasFiltradas }, modo);
    };

    const renderGrupo = (titulo, filas) => {
        const porArea = agruparPorArea(filas);
        if (porArea.size === 0) return null;
        return (
            <section className="mb-6 last:mb-0">
                <h3 className="mb-2.5 text-[15px] font-bold">{titulo}</h3>
                <div className="flex flex-col gap-3">
                    {[...porArea.entries()].map(([areaNombre, items]) => (
                        <div key={areaNombre} className="border border-regla">
                            <div className="etiqueta border-b border-regla bg-form-suave px-3.5 py-2">{areaNombre}</div>
                            {items.map(f => {
                                const excluida = excluidos.has(f.key);
                                return (
                                    <label
                                        key={f.key}
                                        className="flex min-h-9 cursor-pointer items-center gap-3 border-b border-regla-fina px-3.5 py-1.5 last:border-b-0 hover:bg-form-suave/60"
                                    >
                                        <Checkbox checked={!excluida} onCheckedChange={() => toggle(f.key)} />
                                        {f.etiqueta && <Marca tipo={f.badge}>{f.etiqueta}</Marca>}
                                        <span className={cn('min-w-0 flex-1', excluida && 'text-tinta-2 line-through')}>
                                            {f.texto}
                                        </span>
                                    </label>
                                );
                            })}
                        </div>
                    ))}
                </div>
            </section>
        );
    };

    return (
        <Modal
            abierto={show}
            onCerrar={onHide}
            titulo="Vista previa del informe"
            descripcion={totalFilas > 0 ? 'Desmarca lo que no quieras incluir en el PDF. Las tablas por área se exportan siempre completas.' : undefined}
            ancho="lg"
            pie={(
                <>
                    {totalExcluidas > 0 && (
                        <span className="self-center text-[13px] text-tinta-2 sm:mr-auto">
                            {totalExcluidas} de {totalFilas} excluidas
                        </span>
                    )}
                    <Button variant="secondary" onClick={onHide} disabled={guardando}>Cancelar</Button>
                    {sinGuardar ? (
                        <>
                            <Button variant="outline" onClick={() => handleExportar('borrador')} disabled={guardando}>
                                Generar borrador
                            </Button>
                            <BotonAccion
                                ocupado={guardando}
                                textoOcupado="Guardando…"
                                icono={<FileDown />}
                                onClick={() => handleExportar('guardar')}
                            >
                                Guardar y generar PDF
                            </BotonAccion>
                        </>
                    ) : (
                        <Button onClick={() => handleExportar()}><FileDown /> Generar PDF</Button>
                    )}
                </>
            )}
        >
            {sinGuardar && (
                <Aviso tipo="aviso" className="mb-4">
                    La hoja tiene cambios sin guardar. «Guardar y generar PDF» la guarda primero; un borrador
                    sale con estas cifras marcado como BORRADOR.
                </Aviso>
            )}
            {sinExplicar > 0 && (
                <p className="mb-4 text-[14px] text-tinta-2">
                    {sinExplicar === 1
                        ? '1 diferencia no tiene explicación: no tendrá nota en el informe.'
                        : `${sinExplicar} diferencias no tienen explicación: no tendrán nota en el informe.`}
                </p>
            )}
            {totalFilas === 0 ? (
                <p className="text-tinta-2">
                    No hay diferencias, mermas ni notas que revisar: el informe solo tendrá las tablas con los
                    valores por área.
                </p>
            ) : (
                <>
                    <div className="mb-4 flex gap-2">
                        <Button variant="secondary" size="sm" onClick={() => marcarTodo(true)}>Marcar todo</Button>
                        <Button variant="secondary" size="sm" onClick={() => marcarTodo(false)}>Desmarcar todo</Button>
                    </div>
                    {renderGrupo('Resumen por área', filasResumen)}
                    {renderGrupo('Notas y comentarios', filasNotas)}
                </>
            )}
        </Modal>
    );
}

export default ReportePreviewModal;
