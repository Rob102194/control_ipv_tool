import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Ellipsis, FileDown, ListFilter } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Aviso, BotonAccion, Cargando, Spinner } from '@/components/app';
import configuracionApi from '../../api/configuracionApi';
import { useIPV } from '../../hooks/useIPV';
import AreaIPVTab, { COLUMNAS, COLUMNA_DIFERENCIA } from './AreaIPVTab';
import ReporteIPV from './ReporteIPV';
import ReportePreviewModal from './ReportePreviewModal';
import { formatDateEs, formatDateLocal } from '../../utils/date';
import { useCambiosSinGuardar } from '../../utils/cambiosSinGuardar';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useToast } from '../../contexts/ToastContext';

// "2026-12-20" -> "20/12/2026", como se escribe la fecha en un formulario.
const fechaCorta = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

// Date -> "14:32"
const horaCorta = (d) => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

// "2026-06-12", -1 -> "2026-06-11" (calendario local; ver utils/date).
const diaRelativo = (iso, delta) => {
    const [y, m, d] = iso.split('-').map(Number);
    return formatDateLocal(new Date(y, m - 1, d + delta));
};

const tieneDiferencia = (item) => Math.abs(Number(item.diferencia || 0)) > 0.0005;

// Pestañas de área con el patrón de teclado de una lista de pestañas:
// ←/→ (y Inicio/Fin) cambian de área; solo la activa está en el orden de Tab.
// Si no caben todas (teléfono), un degradado con flecha avisa de que hay más.
function PestanasArea({ areas, activa, diferencias, onSeleccionar }) {
    const listaRef = useRef(null);
    const [hayMas, setHayMas] = useState(false);

    const medir = useCallback(() => {
        const el = listaRef.current;
        if (!el) return;
        setHayMas(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    }, []);

    useEffect(() => {
        medir();
        const el = listaRef.current;
        if (!el) return undefined;
        const ro = new ResizeObserver(medir);
        ro.observe(el);
        el.addEventListener('scroll', medir, { passive: true });
        return () => { ro.disconnect(); el.removeEventListener('scroll', medir); };
    }, [medir, areas]);

    const onKeyDown = (e) => {
        const i = areas.indexOf(activa);
        let j = null;
        if (e.key === 'ArrowRight') j = (i + 1) % areas.length;
        else if (e.key === 'ArrowLeft') j = (i - 1 + areas.length) % areas.length;
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = areas.length - 1;
        if (j === null) return;
        e.preventDefault();
        onSeleccionar(areas[j]);
        listaRef.current?.querySelector(`[data-area="${CSS.escape(areas[j])}"]`)?.focus();
    };

    return (
        <div className="relative -mb-px min-w-0 flex-1">
            <div ref={listaRef} role="tablist" aria-label="Áreas" className="flex overflow-x-auto" onKeyDown={onKeyDown}>
                {areas.map((areaNombre, i) => {
                    const sel = areaNombre === activa;
                    const n = diferencias[areaNombre];
                    return (
                        <button
                            key={areaNombre}
                            id={`pestana-${i}`}
                            data-area={areaNombre}
                            type="button"
                            role="tab"
                            aria-selected={sel}
                            aria-controls="panel-area"
                            tabIndex={sel ? 0 : -1}
                            onClick={() => onSeleccionar(areaNombre)}
                            className={cn(
                                'relative inline-flex h-11 shrink-0 items-center gap-2 border-b-[3px] px-4 text-[14px] whitespace-nowrap',
                                sel
                                    ? 'border-form font-bold text-tinta'
                                    : 'border-transparent text-tinta-2 hover:text-tinta'
                            )}
                        >
                            {areaNombre}
                            {n > 0 && (
                                <span
                                    className="min-w-5 bg-faltante px-1 text-center text-[12px] leading-5 font-bold text-white"
                                    title={`${n} ${n === 1 ? 'ingrediente' : 'ingredientes'} con diferencia`}
                                >
                                    {n}
                                    <span className="sr-only"> con diferencia</span>
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
            {hayMas && (
                <div
                    className="pointer-events-none absolute inset-y-0 right-0 flex w-12 items-center justify-end bg-gradient-to-l from-hoja via-hoja/90 to-transparent"
                    aria-hidden="true"
                >
                    <ChevronRight className="size-4 text-form" />
                </div>
            )}
        </div>
    );
}

// Ayuda breve de la hoja: qué es cada columna y cómo se escribe.
function AyudaHoja() {
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" className="text-tinta-2" aria-label="Cómo se rellena la hoja">
                    <CircleHelp /> <span className="hidden md:inline">Cómo se rellena</span>
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[340px] p-0">
                <div className="border-b border-regla px-4 py-3">
                    <p className="font-bold">Cómo se rellena la hoja</p>
                    <p className="mt-0.5 text-[13px] text-tinta-2">
                        Las casillas con caja se escriben; las tintadas se calculan solas.
                    </p>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 px-4 py-3 text-[13px]">
                    {[...COLUMNAS, COLUMNA_DIFERENCIA].map(c => (
                        <React.Fragment key={c.n}>
                            <dt className="font-semibold whitespace-nowrap text-form">({c.n}) {c.titulo}</dt>
                            <dd className="text-tinta-2">{c.ayuda}</dd>
                        </React.Fragment>
                    ))}
                </dl>
                <ul className="space-y-1 border-t border-regla px-4 py-3 text-[13px] text-tinta-2">
                    <li>Puedes escribir con coma o punto (30,5) y operaciones (12+6).</li>
                    <li><kbd className="font-sans font-semibold text-tinta">Enter</kbd> o <kbd className="font-sans font-semibold text-tinta">↓</kbd> baja al renglón siguiente; <kbd className="font-sans font-semibold text-tinta">↑</kbd> sube; <kbd className="font-sans font-semibold text-tinta">Esc</kbd> deshace lo escrito.</li>
                    <li><kbd className="font-sans font-semibold text-tinta">Alt+C</kbd> añade un comentario a la casilla.</li>
                    <li>Nada se guarda hasta pulsar «Guardar hoja».</li>
                </ul>
            </PopoverContent>
        </Popover>
    );
}

// Hoja IPV del día, como un formulario: cajetín con negocio, área, fecha y
// estado; una pestaña por área; columnas numeradas con las fórmulas de las
// calculadas. El consumo y el final teórico los calcula el servidor y se
// muestran como solo lectura (celdas tintadas, sin caja).
function RegistroIPV() {
    const confirmar = useConfirm();
    const showToast = useToast();
    const navigate = useNavigate();
    const { fecha } = useParams();
    const [searchParams, setSearchParams] = useSearchParams();

    const {
        setFecha,
        inventario,
        loading,
        guardando,
        error,
        setError,
        existeRegistro,
        abrirHoja,
        handleCalcularConsumo,
        handleLimpiarDatos,
        restaurarInventario,
        handleGuardar,
        handleItemChange,
        handleCommentChange,
        buildReportData,
        productos,
    } = useIPV();

    // La fecha "oficial" de esta página es la de la URL (useParams), pero
    // handleCalcularConsumo/buildReportData usan el estado interno `fecha`
    // del hook, que nadie más pone al día aquí (a diferencia de IPVControl):
    // sin este efecto queda vacío y "Calcular Consumo" siempre rechaza la
    // fecha como si no se hubiera seleccionado ninguna.
    useEffect(() => {
        if (fecha) setFecha(fecha);
    }, [fecha, setFecha]);

    const [dirty, setDirty] = useState(false);
    useCambiosSinGuardar(dirty);
    const areaFromUrl = searchParams.get('area');
    const [activeArea, setActiveArea] = useState(areaFromUrl || '');

    // Nombre del negocio para el cajetín.
    const [negocio, setNegocio] = useState('');
    useEffect(() => {
        configuracionApi.obtener()
            .then(({ data }) => setNegocio(data.nombre_negocio || ''))
            .catch(() => setNegocio(''));
    }, []);

    // Hora del último guardado en esta visita, para el sello.
    const [guardadaA, setGuardadaA] = useState(null);
    // Hoja ya guardada cuyas ventas cambiaron después: se ofrece actualizar.
    const [ventasCambiadas, setVentasCambiadas] = useState(false);
    // Copia de la hoja antes de "Limpiar datos", para poder deshacerlo.
    const [copiaLimpieza, setCopiaLimpieza] = useState(null);
    // "Solo con diferencia": los productos que tenían diferencia al activarlo.
    // Es una foto fija: si se corrige una cifra, el renglón no desaparece
    // mientras se está escribiendo en él.
    const [filtro, setFiltro] = useState(null);

    useEffect(() => {
        if (!fecha) return undefined;
        let vigente = true;
        setDirty(false);
        setGuardadaA(null);
        setVentasCambiadas(false);
        setCopiaLimpieza(null);
        setFiltro(null);
        abrirHoja(fecha).then((consumo) => {
            if (!vigente) return;
            // Día sin hoja guardada: el consumo ya salió de las ventas, y eso
            // es un cambio que hay que guardar.
            if (consumo === 'aplicado') setDirty(true);
            if (consumo === 'cambiado') setVentasCambiadas(true);
        });
        return () => { vigente = false; };
    }, [fecha, abrirHoja]);

    const areas = useMemo(() => Object.keys(inventario), [inventario]);

    useEffect(() => {
        if (areas.length === 0) return;
        if (!activeArea || !areas.includes(activeArea)) {
            setActiveArea(areas[0]);
        }
    }, [areas, activeArea]);

    const fotoDiferencias = (areaNombre) =>
        new Set((inventario[areaNombre] || []).filter(tieneDiferencia).map(i => i.producto_id));

    const seleccionarArea = (areaNombre) => {
        setActiveArea(areaNombre);
        setSearchParams({ area: areaNombre }, { replace: true });
        if (filtro) setFiltro(fotoDiferencias(areaNombre));
    };

    const irADia = async (delta) => {
        if (dirty && !(await confirmar(
            'Esta hoja tiene cambios sin guardar. Si cambias de día, se perderán.',
            { confirmLabel: 'Cambiar de día sin guardar' }
        ))) return;
        setDirty(false);
        const area = activeArea ? `?area=${encodeURIComponent(activeArea)}` : '';
        navigate(`/ipv/registro/${diaRelativo(fecha, delta)}${area}`);
    };

    const onItemChange = (...args) => {
        handleItemChange(...args);
        setDirty(true);
        setCopiaLimpieza(null);
    };

    const onCommentChange = (...args) => {
        handleCommentChange(...args);
        setDirty(true);
    };

    const onGuardar = async () => {
        const cuando = await handleGuardar();
        if (!cuando) return;
        setDirty(false);
        setGuardadaA(cuando);
        setCopiaLimpieza(null);
        showToast(`Hoja guardada a las ${horaCorta(cuando)}.`);
    };

    const onCalcularConsumo = async () => {
        if (await handleCalcularConsumo()) {
            setDirty(true);
            setVentasCambiadas(false);
        }
    };

    const onLimpiar = async () => {
        const filas = Object.values(inventario).flat();
        const comentarios = filas.reduce(
            (n, item) => n + Object.values(item.comentarios || {}).filter(t => t && t.trim()).length, 0
        );
        const nAreas = areas.length;
        const mensaje =
            `Se pondrán a cero todas las cifras (inicio, entradas, consumo, merma, otras salidas y final físico) `
            + `de ${filas.length} productos en ${nAreas === 1 ? 'el área' : `las ${nAreas} áreas`}`
            + (comentarios ? ` y se borrarán ${comentarios === 1 ? '1 comentario' : `${comentarios} comentarios`}` : '')
            + '. No se guarda hasta que pulses «Guardar hoja», y podrás deshacerlo.';
        if (await confirmar(mensaje, { confirmLabel: 'Limpiar datos' })) {
            setCopiaLimpieza({ inventario, dirty });
            handleLimpiarDatos();
            setDirty(true);
            setFiltro(null);
        }
    };

    const onDeshacerLimpieza = () => {
        restaurarInventario(copiaLimpieza.inventario);
        setDirty(copiaLimpieza.dirty);
        setCopiaLimpieza(null);
    };

    const [showPreview, setShowPreview] = useState(false);
    const [reportePreviewData, setReportePreviewData] = useState(null);

    const onGenerarReporte = () => {
        setReportePreviewData(buildReportData());
        setShowPreview(true);
    };

    const onConfirmarExportar = (reporteDataFiltrado) => {
        ReporteIPV(reporteDataFiltrado);
        setShowPreview(false);
    };

    const diferenciasPorArea = useMemo(() => {
        const r = {};
        for (const nombre of areas) r[nombre] = inventario[nombre].filter(tieneDiferencia).length;
        return r;
    }, [areas, inventario]);

    const unidades = useMemo(
        () => Object.fromEntries(productos.map((p) => [p.id, p.unidad_medida])),
        [productos]
    );

    const filas = useMemo(() => {
        const todas = (inventario[activeArea] || []).map((item, i) => ({ item, numero: i + 1 }));
        return filtro ? todas.filter(f => filtro.has(f.item.producto_id)) : todas;
    }, [inventario, activeArea, filtro]);

    const nDiferenciasActiva = diferenciasPorArea[activeArea] || 0;

    // Sin guardar (hay cambios) · Guardada a las hh:mm (en esta visita) · Guardada
    // (de antes) · Nueva (el día aún no tiene hoja guardada).
    const sello = dirty
        ? { texto: 'Sin guardar', clase: 'text-aviso' }
        : guardadaA
            ? { texto: 'Guardada', clase: 'text-form', detalle: `a las ${horaCorta(guardadaA)}` }
            : existeRegistro
                ? { texto: 'Guardada', clase: 'text-form' }
                : { texto: 'Nueva', clase: 'text-tinta-2' };

    const ocupado = loading || guardando;

    return (
        <div className="mx-auto flex h-[calc(100dvh-96px)] w-full max-w-[1480px] flex-col px-3 py-3 sm:px-6 sm:py-5 md:h-[calc(100dvh-52px)]">
            <section className="hoja flex min-h-0 flex-1 flex-col" aria-labelledby="titulo-hoja">
                <div className="grid grid-cols-1 border-b border-form lg:grid-cols-[1fr_minmax(0,560px)]">
                    <div className="px-4 py-3 sm:px-5 sm:py-4">
                        <nav aria-label="Ruta" className="text-[13px] text-tinta-2">
                            <Link to="/" className="hover:text-form hover:underline">Control IPV</Link>
                            <span aria-hidden="true"> / </span>Hoja del día
                        </nav>
                        <div className="mt-1 flex items-center gap-1">
                            <h1 id="titulo-hoja" className="mr-1 text-[21px] leading-tight font-bold sm:text-[24px]">
                                Hoja del {formatDateEs(fecha)}
                            </h1>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-form"
                                onClick={() => irADia(-1)}
                                aria-label={`Día anterior: ${formatDateEs(diaRelativo(fecha, -1))}`}
                                title="Día anterior"
                            >
                                <ChevronLeft />
                            </Button>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-form"
                                onClick={() => irADia(1)}
                                aria-label={`Día siguiente: ${formatDateEs(diaRelativo(fecha, 1))}`}
                                title="Día siguiente"
                            >
                                <ChevronRight />
                            </Button>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <BotonAccion
                                ocupado={guardando}
                                textoOcupado="Guardando…"
                                disabled={loading || areas.length === 0}
                                icono={<Check />}
                                onClick={onGuardar}
                            >
                                Guardar hoja
                            </BotonAccion>
                            <Button variant="outline" onClick={onGenerarReporte} disabled={ocupado || areas.length === 0}>
                                <FileDown /> Exportar PDF
                            </Button>
                            <DropdownMenu modal={false}>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="secondary" disabled={ocupado} aria-label="Más acciones">
                                        <Ellipsis className="sm:hidden" />
                                        <span className="hidden sm:inline">Más acciones</span>
                                        <ChevronDown className="hidden sm:block" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className="w-64">
                                    <DropdownMenuItem onSelect={onCalcularConsumo}>Recalcular consumo con las ventas</DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem variant="destructive" onSelect={onLimpiar}>Limpiar datos</DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    </div>
                    {/* Cajetín de cuatro campos: en fila en tableta y 2×2 en escritorio,
                        para que ocupe el alto del encabezado sin dejar huecos. */}
                    <dl className="grid grid-cols-3 border-t border-form sm:grid-cols-4 lg:grid-cols-2 lg:border-t-0 lg:border-l [&>div:nth-child(-n+2)]:lg:border-b [&>div:nth-child(2n)]:lg:border-r-0">
                        <div className="hidden min-w-0 flex-col border-r border-regla px-3.5 py-3 sm:flex">
                            <dt className="etiqueta">Negocio</dt>
                            <dd className="truncate pt-1.5 text-[15px] font-semibold" title={negocio || undefined}>
                                {negocio || (
                                    <Link to="/configuracion" className="text-[13px] font-medium text-form underline underline-offset-2">
                                        Poner nombre
                                    </Link>
                                )}
                            </dd>
                        </div>
                        {[
                            ['Área', activeArea || '—'],
                            ['Fecha', fechaCorta(fecha)],
                        ].map(([k, v]) => (
                            <div key={k} className="flex min-w-0 flex-col border-r border-regla px-3 py-2.5 sm:px-3.5 sm:py-3">
                                <dt className="etiqueta">{k}</dt>
                                <dd className="truncate pt-1.5 text-[15px] font-semibold" title={v}>{v}</dd>
                            </div>
                        ))}
                        <div className="flex min-w-0 flex-col px-3 py-2.5 sm:px-3.5 sm:py-3">
                            <dt className="etiqueta">Estado</dt>
                            <dd className="pt-1.5" aria-live="polite">
                                <span className={cn('sello', sello.clase)}>{sello.texto}</span>
                                {sello.detalle && (
                                    <span className="mt-1 block text-[12.5px] text-tinta-2">{sello.detalle}</span>
                                )}
                            </dd>
                        </div>
                    </dl>
                </div>

                {areas.length > 0 && (
                    <div className="flex items-end gap-x-3 border-b border-form pl-2 sm:pl-5 pr-2 sm:pr-4">
                        <PestanasArea
                            areas={areas}
                            activa={activeArea}
                            diferencias={diferenciasPorArea}
                            onSeleccionar={seleccionarArea}
                        />
                        <div className="flex shrink-0 items-center gap-1 py-1.5 sm:gap-3">
                            {loading && (
                                <span className="flex items-center gap-1.5 text-[12.5px] text-tinta-2">
                                    <Spinner label="Calculando consumo…" className="text-form" />
                                    <span className="hidden sm:inline">Calculando consumo…</span>
                                </span>
                            )}
                            {(nDiferenciasActiva > 0 || filtro) && (
                                <Button
                                    variant={filtro ? 'default' : 'ghost'}
                                    size="sm"
                                    className={cn(!filtro && 'text-tinta-2')}
                                    aria-pressed={!!filtro}
                                    onClick={() => setFiltro(filtro ? null : fotoDiferencias(activeArea))}
                                    title={filtro
                                        ? 'Mostrar todos los productos del área'
                                        : 'Ver solo los productos que tienen diferencia ahora'}
                                >
                                    <ListFilter />
                                    <span className="hidden md:inline">Solo con diferencia</span>
                                    <span className="md:hidden">{filtro ? filtro.size : nDiferenciasActiva}</span>
                                </Button>
                            )}
                            <p className="hidden items-center gap-2 text-[12.5px] text-tinta-2 xl:flex">
                                <span className="inline-block size-3.5 border border-regla bg-form-suave" aria-hidden="true" />
                                Calculado automáticamente
                            </p>
                            <AyudaHoja />
                        </div>
                    </div>
                )}

                {error && (
                    <Aviso className="mx-5 mt-4 mb-0" onClose={() => setError('')}>{error}</Aviso>
                )}

                {ventasCambiadas && (
                    <Aviso tipo="aviso" className="mx-5 mt-4 mb-0" onClose={() => setVentasCambiadas(false)}>
                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                            <span>Las ventas de este día cambiaron después de guardar la hoja: el consumo guardado ya no coincide.</span>
                            <Button size="sm" variant="outline" onClick={onCalcularConsumo} disabled={loading}>
                                Actualizar consumo
                            </Button>
                        </div>
                    </Aviso>
                )}

                {copiaLimpieza && (
                    <Aviso tipo="info" className="mx-5 mt-4 mb-0" onClose={() => setCopiaLimpieza(null)}>
                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                            <span>Se limpiaron las cifras de la hoja. Aún no se ha guardado nada.</span>
                            <Button size="sm" variant="outline" onClick={onDeshacerLimpieza}>
                                Deshacer
                            </Button>
                        </div>
                    </Aviso>
                )}

                {loading && areas.length === 0 && <Cargando texto="Cargando la hoja…" />}

                {activeArea && inventario[activeArea] && (
                    <div
                        id="panel-area"
                        role="tabpanel"
                        aria-labelledby={`pestana-${areas.indexOf(activeArea)}`}
                        className="min-h-[240px] flex-1 scroll-pt-16 overflow-auto"
                    >
                        {filtro && (
                            <p className="sticky left-0 border-b border-regla bg-form-suave px-5 py-2 text-[13px] text-tinta-2">
                                {filtro.size === 0
                                    ? `${activeArea} no tiene productos con diferencia.`
                                    : filtro.size === 1
                                        ? `Solo el producto de ${activeArea} que tenía diferencia al filtrar.`
                                        : `Solo los ${filtro.size} productos de ${activeArea} que tenían diferencia al filtrar.`}
                                {' '}
                                <button type="button" className="font-semibold text-form underline underline-offset-2" onClick={() => setFiltro(null)}>
                                    Ver todos
                                </button>
                            </p>
                        )}
                        <AreaIPVTab
                            filas={filas}
                            unidades={unidades}
                            onItemChange={(productoId, field, value) => onItemChange(activeArea, productoId, field, value)}
                            onCommentChange={(productoId, field, comment) => onCommentChange(activeArea, productoId, field, comment)}
                        />
                    </div>
                )}

                {!loading && areas.length === 0 && !error && (
                    <div className="px-5 py-10 text-center">
                        <p className="font-semibold">No hay áreas con modelo de IPV configurado.</p>
                        <p className="mt-1 text-tinta-2">
                            Configura qué productos van en cada área desde <Link to="/" className="text-form underline">Control IPV</Link>, en «Modelos de área».
                        </p>
                    </div>
                )}
            </section>

            <ReportePreviewModal
                show={showPreview}
                onHide={() => setShowPreview(false)}
                reporteData={reportePreviewData}
                onExportar={onConfirmarExportar}
            />
        </div>
    );
}

export default RegistroIPV;
