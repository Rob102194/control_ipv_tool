import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { Check, ChevronDown, FileDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Aviso, BotonAccion, Cargando } from '@/components/app';
import configuracionApi from '../../api/configuracionApi';
import { useIPV } from '../../hooks/useIPV';
import AreaIPVTab from './AreaIPVTab';
import ReporteIPV from './ReporteIPV';
import ReportePreviewModal from './ReportePreviewModal';
import { formatDateEs } from '../../utils/date';
import { useCambiosSinGuardar } from '../../utils/cambiosSinGuardar';
import { useConfirm } from '../../contexts/ConfirmContext';

// "2026-12-20" -> "20/12/2026", como se escribe la fecha en un formulario.
const fechaCorta = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

const tieneDiferencia = (item) => Math.abs(Number(item.diferencia || 0)) > 0.0005;

// Hoja IPV del día, como un formulario: cajetín con negocio, área, fecha y
// estado; una pestaña por área; columnas numeradas con las fórmulas de las
// calculadas. El consumo y el final teórico los calcula el servidor y se
// muestran como solo lectura (celdas tintadas, sin caja).
function RegistroIPV() {
    const confirmar = useConfirm();
    const { fecha } = useParams();
    const [searchParams, setSearchParams] = useSearchParams();

    const {
        setFecha,
        inventario,
        loading,
        error,
        handleCargarDatos,
        handleCalcularConsumo,
        handleCalcularDiferencias,
        handleLimpiarDatos,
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

    useEffect(() => {
        if (fecha) handleCargarDatos(fecha);
    }, [fecha, handleCargarDatos]);

    const areas = useMemo(() => Object.keys(inventario), [inventario]);

    useEffect(() => {
        if (areas.length === 0) return;
        if (!activeArea || !areas.includes(activeArea)) {
            setActiveArea(areas[0]);
        }
    }, [areas, activeArea]);

    const seleccionarArea = (areaNombre) => {
        setActiveArea(areaNombre);
        setSearchParams({ area: areaNombre }, { replace: true });
    };

    const onItemChange = (...args) => {
        handleItemChange(...args);
        setDirty(true);
    };

    const onCommentChange = (...args) => {
        handleCommentChange(...args);
        setDirty(true);
    };

    const onGuardar = async () => {
        if (await handleGuardar()) setDirty(false);
    };

    const onCalcularConsumo = async () => {
        if (await handleCalcularConsumo()) setDirty(true);
    };

    const onLimpiar = async () => {
        if (await confirmar('Esto borrará los valores introducidos en todas las áreas para esta fecha (sin guardar). ¿Continuar?', { confirmLabel: 'Limpiar datos' })) {
            handleLimpiarDatos();
            setDirty(true);
        }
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

    const sello = dirty
        ? { texto: 'Sin guardar', clase: 'text-aviso' }
        : { texto: 'Sin cambios', clase: 'text-form' };

    return (
        <div className="mx-auto flex h-[calc(100dvh-96px)] w-full max-w-[1480px] flex-col px-3 py-3 sm:px-6 sm:py-5 md:h-[calc(100dvh-52px)]">
            <section className="hoja flex min-h-0 flex-1 flex-col" aria-labelledby="titulo-hoja">
                <div className="grid grid-cols-1 border-b border-form lg:grid-cols-[1fr_minmax(0,560px)]">
                    <div className="px-4 py-3 sm:px-5 sm:py-4">
                        <nav aria-label="Ruta" className="text-[13px] text-tinta-2">
                            <Link to="/" className="hover:text-form hover:underline">Control IPV</Link>
                            <span aria-hidden="true"> / </span>Hoja del día
                        </nav>
                        <h1 id="titulo-hoja" className="mt-1 text-[21px] leading-tight font-bold sm:text-[24px]">
                            Hoja del {formatDateEs(fecha)}
                        </h1>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <BotonAccion ocupado={loading} icono={<Check />} onClick={onGuardar}>
                                Guardar hoja
                            </BotonAccion>
                            <Button variant="outline" onClick={onGenerarReporte} disabled={loading}>
                                <FileDown /> Exportar PDF
                            </Button>
                            <DropdownMenu modal={false}>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="secondary" disabled={loading}>
                                        Más acciones <ChevronDown />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className="w-60">
                                    <DropdownMenuItem onSelect={onCalcularConsumo}>Calcular consumo</DropdownMenuItem>
                                    <DropdownMenuItem onSelect={handleCalcularDiferencias}>Calcular diferencias</DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem variant="destructive" onSelect={onLimpiar}>Limpiar datos</DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    </div>
                    <dl className="grid grid-cols-3 border-t border-form sm:grid-cols-4 lg:border-t-0 lg:border-l">
                        {[
                            ['Negocio', negocio || '—'],
                            ['Área', activeArea || '—'],
                            ['Fecha', fechaCorta(fecha)],
                        ].map(([k, v]) => (
                            <div key={k} className={cn('min-w-0 border-r border-regla px-3 py-2.5 sm:px-3.5 sm:py-3', k === 'Negocio' && 'hidden sm:block')}>
                                <dt className="etiqueta">{k}</dt>
                                <dd className="mt-1.5 truncate text-[15px] font-semibold" title={v}>{v}</dd>
                            </div>
                        ))}
                        <div className="min-w-0 px-3 py-2.5 sm:px-3.5 sm:py-3">
                            <dt className="etiqueta">Estado</dt>
                            <dd className="mt-1.5" aria-live="polite">
                                <span className={cn('sello', sello.clase)}>{sello.texto}</span>
                            </dd>
                        </div>
                    </dl>
                </div>

                {areas.length > 0 && (
                    <div className="flex flex-wrap items-end justify-between gap-x-6 border-b border-form px-5">
                        <div role="tablist" aria-label="Áreas" className="-mb-px flex overflow-x-auto">
                            {areas.map(areaNombre => {
                                const activa = areaNombre === activeArea;
                                const n = diferenciasPorArea[areaNombre];
                                return (
                                    <button
                                        key={areaNombre}
                                        type="button"
                                        role="tab"
                                        aria-selected={activa}
                                        onClick={() => seleccionarArea(areaNombre)}
                                        className={cn(
                                            'relative inline-flex h-11 items-center gap-2 border-b-[3px] px-4 text-[14px] whitespace-nowrap',
                                            activa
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
                        <p className="hidden items-center gap-2 py-3 text-[12.5px] text-tinta-2 sm:flex">
                            <span className="inline-block size-3.5 border border-regla bg-form-suave" aria-hidden="true" />
                            Calculado automáticamente
                        </p>
                    </div>
                )}

                {error && <Aviso className="m-5 mb-0">{error}</Aviso>}

                {loading && areas.length === 0 && <Cargando texto="Cargando la hoja…" />}

                {activeArea && inventario[activeArea] && (
                    <div className="min-h-[240px] flex-1 overflow-auto" role="tabpanel" aria-label={activeArea}>
                        <AreaIPVTab
                            areaData={inventario[activeArea]}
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
