import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Ellipsis, FileDown, ListFilter, MessageSquareWarning, Search } from 'lucide-react';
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
import ipvApi from '@/api/ipvApi';
import { useIPV } from '../../hooks/useIPV';
import AreaIPVTab, { COLUMNAS, COLUMNA_DIFERENCIA, sinExplicar } from './AreaIPVTab';
import ReportePreviewModal from './ReportePreviewModal';
import { formatDateEs, formatDateLocal } from '../../utils/date';
import { fmtCantidad } from '../../utils/numero';
import { normalizar } from '../../utils/texto';
import { guardarArchivo } from '../../utils/guardarArchivo';
import { destellar, estampar, pocoMovimiento } from '../../utils/movimiento';
import { useAvisoAlSalir, useCambiosSinGuardar } from '../../utils/cambiosSinGuardar';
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

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Pestañas de área con el patrón de teclado de una lista de pestañas:
// ←/→ (y Inicio/Fin) cambian de área; solo la activa está en el orden de Tab.
// Si no caben todas (teléfono), un botón con flecha al borde avisa de que hay
// más y desplaza la fila. El contador es neutro: cuenta diferencias, que
// pueden ser faltantes (rojo) o sobrantes (azul).
function PestanasArea({ areas, activa, diferencias, sinExplicarPorArea, onSeleccionar }) {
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
        <div className="relative -mb-px min-w-0 flex-1 max-sm:basis-full">
            <div ref={listaRef} role="tablist" aria-label="Áreas" className="flex overflow-x-auto" onKeyDown={onKeyDown}>
                {areas.map((areaNombre, i) => {
                    const sel = areaNombre === activa;
                    const n = diferencias[areaNombre];
                    const se = sinExplicarPorArea[areaNombre] || 0;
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
                                    className="min-w-5 border border-form/40 bg-form-suave px-1 text-center text-[12px] leading-[18px] font-bold text-form"
                                    title={`${plural(n, 'ingrediente', 'ingredientes')} con diferencia`
                                        + (se ? `, ${se} sin explicar` : ', todas explicadas')}
                                >
                                    {n}
                                    <span className="sr-only">
                                        {' '}con diferencia{se ? `, ${se} sin explicar` : ''}
                                    </span>
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
            {hayMas && (
                <button
                    type="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    onClick={() => listaRef.current?.scrollBy({ left: 160, behavior: pocoMovimiento() ? 'auto' : 'smooth' })}
                    className="absolute inset-y-0 right-0 flex w-8 items-center justify-center border-l border-regla bg-hoja text-form"
                >
                    <ChevronRight className="size-4" />
                </button>
            )}
        </div>
    );
}

const TECLA_MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

// Ayuda breve de la hoja: qué es cada columna y cómo se escribe.
function AyudaHoja() {
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" className="text-tinta-2" aria-label="Cómo se rellena la hoja">
                    <CircleHelp /> <span className="hidden md:inline">Cómo se rellena</span>
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" side="bottom" className="max-h-[min(560px,calc(100dvh-140px))] w-[340px] overflow-y-auto p-0">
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
                    <li>
                        Si hay diferencia, explícala con el botón de comentario de la columna (8) o de la casilla
                        que la causó: aparece en las notas del reporte.
                    </li>
                    <li>Un inicio en ámbar no coincide con el cierre del día anterior.</li>
                </ul>
                <ul className="space-y-1 border-t border-regla px-4 py-3 text-[13px] text-tinta-2">
                    <li>Puedes escribir con coma o punto (30,5) y operaciones (12+6).</li>
                    <li>Las flechas mueven entre casillas en las cuatro direcciones (<kbd className="font-sans font-semibold text-tinta">Enter</kbd> también baja); escribiendo, <kbd className="font-sans font-semibold text-tinta">←</kbd> y <kbd className="font-sans font-semibold text-tinta">→</kbd> recorren el texto. <kbd className="font-sans font-semibold text-tinta">Esc</kbd> deshace lo escrito.</li>
                    <li><kbd className="font-sans font-semibold text-tinta">Alt+C</kbd> añade un comentario a la casilla.</li>
                    <li><kbd className="font-sans font-semibold text-tinta">Alt+D</kbd> va a la siguiente diferencia sin explicar.</li>
                    <li><kbd className="font-sans font-semibold text-tinta">{TECLA_MOD}+Z</kbd> deshace la última cifra cambiada.</li>
                    <li><kbd className="font-sans font-semibold text-tinta">{TECLA_MOD}+F</kbd> busca un producto; <kbd className="font-sans font-semibold text-tinta">{TECLA_MOD}+S</kbd> guarda la hoja.</li>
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
        consultarAjuste,
        aplicarAjuste,
        restaurarInventario,
        cierresAnteriores,
        usarCierresAnteriores,
        handleGuardar,
        handleItemChange,
        handleCommentChange,
        buildReportData,
        esperarRecalculo,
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
    // Cambios hechos por la persona: son los que se perderían al salir. El
    // consumo que se aplica solo al abrir el día marca la hoja «Sin guardar»,
    // pero vuelve a calcularse al entrar, así que por él no se pregunta.
    const [editada, setEditada] = useState(false);
    // Ya se hizo algo en la hoja: desde entonces las cifras que cambien
    // destellan. Sigue así aunque se deshaga y `editada` vuelva a false.
    const [tocada, setTocada] = useState(false);
    useEffect(() => { if (editada) setTocada(true); }, [editada]);
    const porPerder = dirty && editada;
    useCambiosSinGuardar(porPerder);
    const permitirSalir = useAvisoAlSalir(
        porPerder,
        'La hoja tiene cambios sin guardar. ¿Salir de todas formas?',
        { detalle: 'Las cifras escritas desde el último guardado se perderán.', confirmLabel: 'Salir sin guardar' }
    );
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
    const selloRef = useRef(null);
    useEffect(() => { if (guardadaA) estampar(selloRef.current); }, [guardadaA]);
    // Hoja ya guardada cuyas ventas cambiaron después: se ofrece actualizar.
    const [ventasCambiadas, setVentasCambiadas] = useState(false);
    // Hoja ya guardada que no sigue el modelo actual: se ofrece ajustarla. El
    // aviso se puede cerrar; la opción sigue en «Más acciones».
    const [modeloCambiado, setModeloCambiado] = useState(false);
    const [avisoModelo, setAvisoModelo] = useState(true);
    // Copia de la hoja antes de "Limpiar datos", para poder deshacerlo.
    const [copiaLimpieza, setCopiaLimpieza] = useState(null);
    // "Solo con diferencia": los productos que tenían diferencia al activarlo.
    // Es una foto fija: si se corrige una cifra, el renglón no desaparece
    // mientras se está escribiendo en él.
    const [filtro, setFiltro] = useState(null);
    // Texto de «Buscar producto» (filtra los renglones del área).
    const [busqueda, setBusqueda] = useState('');
    const buscarRef = useRef(null);
    // Mientras se abre la hoja del día: el sello no puede decir aún si está
    // guardada o es nueva.
    const [abriendo, setAbriendo] = useState(true);
    // Áreas en las que se cerró el aviso de inicios que no cuadran.
    const [inicioRevisado, setInicioRevisado] = useState(() => new Set());

    useEffect(() => {
        if (!fecha) return undefined;
        let vigente = true;
        setDirty(false);
        setEditada(false);
        setTocada(false);
        setGuardadaA(null);
        setVentasCambiadas(false);
        setModeloCambiado(false);
        setAvisoModelo(true);
        setCopiaLimpieza(null);
        setFiltro(null);
        setBusqueda('');
        setInicioRevisado(new Set());
        historialRef.current = [];
        setAbriendo(true);
        abrirHoja(fecha).then((consumo) => {
            if (!vigente) return;
            setAbriendo(false);
            // Día sin hoja guardada: el consumo ya salió de las ventas, y eso
            // es un cambio que hay que guardar.
            if (consumo === 'aplicado') setDirty(true);
            if (consumo === 'cambiado') setVentasCambiadas(true);
            ipvApi.ajusteModelo(fecha)
                .then(({ data }) => { if (vigente) setModeloCambiado(data.cambiado); })
                .catch((err) => {
                    console.error(err);
                    if (vigente) setError('No se pudo comprobar si el modelo de área cambió. Recarga la página para intentarlo de nuevo.');
                });
        });
        return () => { vigente = false; };
    }, [fecha, abrirHoja]);

    const areas = useMemo(() => Object.keys(inventario), [inventario]);

    useEffect(() => {
        if (areas.length === 0) return;
        if (!activeArea || !areas.includes(activeArea)) {
            // La primera que tenga productos: una vacía no enseña nada.
            setActiveArea(areas.find(a => inventario[a].length) || areas[0]);
        }
    }, [areas, activeArea, inventario]);

    const fotoDiferencias = (areaNombre) =>
        new Set((inventario[areaNombre] || []).filter(tieneDiferencia).map(i => i.producto_id));

    const seleccionarArea = (areaNombre) => {
        setActiveArea(areaNombre);
        setSearchParams({ area: areaNombre }, { replace: true });
        if (filtro) setFiltro(fotoDiferencias(areaNombre));
    };

    const irADia = async (delta) => {
        if (porPerder && !(await confirmar(
            'Esta hoja tiene cambios sin guardar. Si cambias de día, se perderán.',
            { confirmLabel: 'Cambiar de día sin guardar' }
        ))) return;
        // Ya se preguntó aquí: que el aviso de salida no pregunte otra vez.
        permitirSalir();
        setDirty(false);
        const area = activeArea ? `?area=${encodeURIComponent(activeArea)}` : '';
        navigate(`/ipv/registro/${diaRelativo(fecha, delta)}${area}`);
    };

    const onMarcarCambio = () => {
        setDirty(true);
        setEditada(true);
        setCopiaLimpieza(null);
    };

    // Cifras cambiadas en esta visita, para deshacerlas de una en una
    // (Ctrl/Cmd+Z fuera de una casilla en edición).
    const historialRef = useRef([]);

    const onItemChange = (areaNombre, productoId, campo, valor) => {
        const item = (inventario[areaNombre] || []).find(i => i.producto_id === productoId);
        if (item) {
            historialRef.current.push({
                areaNombre, productoId, campo, anterior: Number(item[campo]) || 0, nombre: item.producto_nombre,
            });
            if (historialRef.current.length > 100) historialRef.current.shift();
        }
        handleItemChange(areaNombre, productoId, campo, valor);
        onMarcarCambio();
    };

    const deshacerCifra = () => {
        const u = historialRef.current.pop();
        if (!u) {
            showToast('No hay cifras que deshacer en esta hoja.', 'warning');
            return;
        }
        // Sale de la casilla en edición (sin cambios: si no, no se llega aquí)
        // para que no vuelva a confirmar su texto encima de lo deshecho.
        if (document.activeElement?.classList?.contains('celda-input')) document.activeElement.blur();
        handleItemChange(u.areaNombre, u.productoId, u.campo, u.anterior);
        onMarcarCambio();
        if (u.areaNombre !== activeArea) seleccionarArea(u.areaNombre);
        const titulo = COLUMNAS.find(c => c.campo === u.campo)?.titulo || u.campo;
        const etiqueta = `${titulo} de ${u.nombre}`;
        showToast(`Deshecho: ${etiqueta} vuelve a ${fmtCantidad(u.anterior)}.`);
        requestAnimationFrame(() => {
            document.querySelector(`#panel-area input[aria-label="${CSS.escape(etiqueta)}"]`)?.focus();
        });
    };

    const onCommentChange = (...args) => {
        handleCommentChange(...args);
        setDirty(true);
        setEditada(true);
    };

    // Devuelve true si se guardó.
    const onGuardar = async () => {
        const cuando = await handleGuardar();
        if (!cuando) return false;
        setDirty(false);
        setEditada(false);
        setGuardadaA(cuando);
        setCopiaLimpieza(null);
        const n = totalSinExplicarRef.current;
        showToast(`Hoja guardada a las ${horaCorta(cuando)}.`
            + (n ? ` ${n === 1 ? 'Queda 1 diferencia' : `Quedan ${n} diferencias`} sin explicar.` : ''));
        return true;
    };

    const onCalcularConsumo = async () => {
        if (await handleCalcularConsumo()) {
            setDirty(true);
            setEditada(true);
            setVentasCambiadas(false);
        }
    };

    const onAjustarAlModelo = async () => {
        const ajuste = await consultarAjuste();
        if (!ajuste) return;
        const sobran = new Set(ajuste.sobran);
        const fuera = Object.entries(inventario).flatMap(([area, filas]) => filas
            .filter(i => sobran.has(`${i.fecha}|${i.area_id}|${i.producto_id}`))
            .map(i => `${i.producto_nombre} (${area})`));
        if (fuera.length && !(await confirmar(
            `¿Quitar de la hoja ${plural(fuera.length, 'producto que ya no está', 'productos que ya no están')} en el modelo?`,
            {
                detalle: `${fuera.join(', ')}. Sus cifras y comentarios se borrarán cuando pulses «Guardar hoja».`,
                confirmLabel: 'Quitar y ajustar',
            }
        ))) return;
        if (!aplicarAjuste(ajuste)) return;
        // El deshacer de una cifra no sigue a través de un cambio masivo.
        historialRef.current = [];
        onMarcarCambio();
        setFiltro(null);
        setModeloCambiado(false);
        showToast('Hoja ajustada al modelo actual. Guárdala para conservar los cambios.');
    };

    // Poner a cero lo escrito a mano de un área (soloArea) o de toda la hoja.
    // El consumo no se toca: sale de las ventas.
    const onLimpiar = async (soloArea) => {
        const filas = soloArea ? inventario[soloArea] : Object.values(inventario).flat();
        const comentarios = filas.reduce(
            (n, item) => n + Object.values(item.comentarios || {}).filter(t => t && t.trim()).length, 0
        );
        const donde = soloArea
            ? `el área ${soloArea}`
            : areas.length === 1 ? 'la hoja' : `toda la hoja (${areas.length} áreas)`;
        const detalle =
            `Inicio, entradas, merma, otras salidas y final físico quedarán en cero en `
            + `${plural(filas.length, 'producto', 'productos')}`
            + (comentarios ? `, y se borrarán ${plural(comentarios, 'comentario', 'comentarios')}` : '')
            + '. El consumo se mantiene porque sale de las ventas. '
            + 'No se guarda hasta que pulses «Guardar hoja», y podrás deshacerlo.';
        if (await confirmar(`¿Poner a cero ${donde}?`, { detalle, confirmLabel: 'Poner a cero' })) {
            setCopiaLimpieza({ inventario, dirty, editada, deDonde: soloArea ? `del área ${soloArea}` : 'de la hoja' });
            // El deshacer de una cifra no sigue a través de un cambio masivo.
            historialRef.current = [];
            handleLimpiarDatos(soloArea);
            setDirty(true);
            setEditada(true);
            setFiltro(null);
        }
    };

    const onDeshacerLimpieza = () => {
        historialRef.current = [];
        restaurarInventario(copiaLimpieza.inventario);
        setDirty(copiaLimpieza.dirty);
        setEditada(copiaLimpieza.editada);
        setCopiaLimpieza(null);
    };

    const [showPreview, setShowPreview] = useState(false);
    const [reportePreviewData, setReportePreviewData] = useState(null);

    const onGenerarReporte = async () => {
        await esperarRecalculo();
        setReportePreviewData(buildReportData());
        setShowPreview(true);
    };

    // modo 'guardar': guarda la hoja y, si se guardó, genera el PDF.
    // modo 'borrador': cifras sin guardar, el PDF lo dice.
    const onConfirmarExportar = async (reporteDataFiltrado, modo) => {
        if (modo === 'guardar' && !(await onGuardar())) return;
        try {
            // jsPDF solo se descarga al exportar, no al abrir la hoja.
            const { default: ReporteIPV } = await import('./ReporteIPV');
            const { blob, nombre } = ReporteIPV({ ...reporteDataFiltrado, negocio, borrador: modo === 'borrador' });
            const aviso = await guardarArchivo(blob, nombre);
            if (aviso === null) return; // canceló: la vista previa sigue abierta
            if (aviso) showToast(aviso);
            setShowPreview(false);
        } catch (err) {
            console.error(err);
            showToast(err.response?.data?.error || 'No se pudo generar el PDF. Recarga la página e inténtalo de nuevo.', 'danger');
        }
    };

    const diferenciasPorArea = useMemo(() => {
        const r = {};
        for (const nombre of areas) r[nombre] = inventario[nombre].filter(tieneDiferencia).length;
        return r;
    }, [areas, inventario]);

    const sinExplicarPorArea = useMemo(() => {
        const r = {};
        for (const nombre of areas) r[nombre] = inventario[nombre].filter(sinExplicar).length;
        return r;
    }, [areas, inventario]);
    const totalSinExplicar = Object.values(sinExplicarPorArea).reduce((a, b) => a + b, 0);
    // Para el aviso al guardar, que se lee después de esperar al servidor.
    const totalSinExplicarRef = useRef(0);
    totalSinExplicarRef.current = totalSinExplicar;

    // Inicios del área que no coinciden con el cierre del día anterior.
    const cierresArea = cierresAnteriores[activeArea];
    const iniciosQueNoCuadran = useMemo(() => {
        if (!cierresArea) return 0;
        return (inventario[activeArea] || []).filter(it => {
            const c = cierresArea[it.producto_id];
            return c !== undefined && Math.abs((Number(it.inicio) || 0) - c) > 0.0005;
        }).length;
    }, [inventario, activeArea, cierresArea]);
    const fechaCierre = fecha ? fechaCorta(diaRelativo(fecha, -1)) : '';

    const onUsarCierres = () => {
        const n = usarCierresAnteriores(activeArea);
        if (n) {
            historialRef.current = [];
            onMarcarCambio();
            showToast(`Inicio igual al cierre del ${fechaCierre} en ${plural(n, 'producto', 'productos')}.`);
        }
    };

    const unidades = useMemo(
        () => Object.fromEntries(productos.map((p) => [p.id, p.unidad_medida])),
        [productos]
    );

    const filas = useMemo(() => {
        let r = (inventario[activeArea] || []).map((item, i) => ({ item, numero: i + 1 }));
        if (filtro) r = r.filter(f => filtro.has(f.item.producto_id));
        const q = normalizar(busqueda.trim());
        if (q) r = r.filter(f => normalizar(f.item.producto_nombre).includes(q));
        return r;
    }, [inventario, activeArea, filtro, busqueda]);

    const nDiferenciasActiva = diferenciasPorArea[activeArea] || 0;
    const nSinExplicarActiva = sinExplicarPorArea[activeArea] || 0;

    // Lleva el foco al botón «Explicar la diferencia» del siguiente renglón
    // sin explicar, después del renglón actual (y vuelve al principio).
    const irASinExplicar = (reintento = true) => {
        const panel = document.getElementById('panel-area');
        const candidatos = panel ? [...panel.querySelectorAll('tbody tr[data-sin-explicar]')] : [];
        if (candidatos.length === 0) {
            // Ocultos por la búsqueda o el filtro: se quitan y se vuelve a probar.
            if (reintento && (busqueda || filtro)) {
                setBusqueda('');
                setFiltro(null);
                requestAnimationFrame(() => irASinExplicar(false));
            }
            return;
        }
        const actual = document.activeElement?.closest?.('#panel-area tbody tr');
        const destino = (actual && candidatos.find(tr =>
            actual.compareDocumentPosition(tr) & Node.DOCUMENT_POSITION_FOLLOWING
        )) || candidatos[0];
        destino.scrollIntoView({ block: 'center' });
        destino.querySelector('[data-explicar]')?.focus();
        // Tras el salto, el renglón se tiñe un momento para encontrarlo.
        destino.querySelectorAll('td').forEach(destellar);
    };

    // Atajos de la hoja. No actúan con un diálogo abierto (Ctrl+S guardaría
    // sin el comentario que se está escribiendo).
    const atajosRef = useRef(null);
    atajosRef.current = (e) => {
        if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
        const mod = e.metaKey || e.ctrlKey;
        if (mod && !e.altKey && e.code === 'KeyS') {
            e.preventDefault();
            if (loading || guardando || areas.length === 0) return;
            // Confirma la casilla que se está escribiendo antes de guardar.
            document.activeElement?.blur?.();
            onGuardar();
        } else if (mod && !e.altKey && e.code === 'KeyF' && buscarRef.current?.offsetParent) {
            e.preventDefault();
            buscarRef.current.focus();
            buscarRef.current.select();
        } else if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyZ') {
            const el = document.activeElement;
            // Escribiendo en una casilla o en otro campo: el deshacer del texto.
            if (el?.classList?.contains('celda-input') && el.value !== (el.dataset.inicial ?? '')) return;
            if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !el.classList.contains('celda-input')))) return;
            e.preventDefault();
            deshacerCifra();
        } else if (e.altKey && !mod && e.code === 'KeyD') {
            e.preventDefault();
            irASinExplicar();
        }
    };
    useEffect(() => {
        const h = (e) => atajosRef.current(e);
        document.addEventListener('keydown', h);
        return () => document.removeEventListener('keydown', h);
    }, []);

    // Sin guardar (hay cambios) · Guardada a las hh:mm (en esta visita) · Guardada
    // (de antes) · Nueva (el día aún no tiene hoja guardada).
    const sello = dirty
        ? { texto: 'Sin guardar', clase: 'text-aviso' }
        : abriendo
            ? { texto: 'Abriendo…', clase: 'text-tinta-2 border-transparent px-0' }
        : guardadaA
            ? { texto: 'Guardada', clase: 'text-form', detalle: `a las ${horaCorta(guardadaA)}` }
            : existeRegistro
                ? { texto: 'Guardada', clase: 'text-form' }
                : { texto: 'Nueva', clase: 'text-tinta-2' };

    const ocupado = loading || guardando;

    return (
        <div className="pagina-hoja mx-auto flex h-[calc(100dvh-96px)] w-full max-w-[1480px] flex-col px-3 py-3 sm:px-6 sm:py-5 md:h-[calc(100dvh-52px)]">
            <section className="hoja flex min-h-0 flex-1 flex-col" aria-labelledby="titulo-hoja">
                <div className="grid grid-cols-1 border-b border-form lg:grid-cols-[1fr_minmax(0,560px)]">
                    <div className="px-4 py-3 sm:px-5 sm:py-4">
                        <nav aria-label="Ruta" className="text-[13px] text-tinta-2">
                            <Link to="/" className="hover:text-form hover:underline">Control IPV</Link>
                            <span aria-hidden="true"> / </span>Hoja del día
                        </nav>
                        <div className="mt-1 flex items-center gap-1">
                            <h1 id="titulo-hoja" className="mr-1 text-[21px] leading-tight font-bold text-balance sm:text-[24px]">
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
                                <DropdownMenuContent align="start" className="w-72">
                                    <DropdownMenuItem onSelect={onCalcularConsumo}>Recalcular consumo con las ventas</DropdownMenuItem>
                                    {modeloCambiado && (
                                        <DropdownMenuItem onSelect={onAjustarAlModelo}>Ajustar al modelo actual</DropdownMenuItem>
                                    )}
                                    {iniciosQueNoCuadran > 0 && (
                                        <DropdownMenuItem onSelect={onUsarCierres}>
                                            Usar el cierre del {fechaCierre} como inicio en {activeArea}
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuSeparator />
                                    {areas.length > 1 && activeArea && (
                                        <DropdownMenuItem variant="destructive" onSelect={() => onLimpiar(activeArea)}>
                                            Poner a cero el área {activeArea}…
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem variant="destructive" onSelect={() => onLimpiar()}>
                                        {areas.length > 1 ? 'Poner a cero toda la hoja…' : 'Poner a cero la hoja…'}
                                    </DropdownMenuItem>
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
                                {negocio || <span className="font-normal text-tinta-2">Sin nombre</span>}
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
                                <span ref={selloRef} className={cn('sello', sello.clase)}>{sello.texto}</span>
                                {sello.detalle && (
                                    <span className="mt-1 block text-[12.5px] text-tinta-2">{sello.detalle}</span>
                                )}
                            </dd>
                        </div>
                    </dl>
                </div>

                {areas.length > 0 && (
                    <div className="flex items-end gap-x-3 border-b border-form pl-2 sm:pl-5 pr-2 sm:pr-4 max-sm:flex-wrap">
                        <PestanasArea
                            areas={areas}
                            activa={activeArea}
                            diferencias={diferenciasPorArea}
                            sinExplicarPorArea={sinExplicarPorArea}
                            onSeleccionar={seleccionarArea}
                        />
                        <div className="flex shrink-0 items-center gap-1 py-1.5 sm:gap-2 max-sm:ml-auto">
                            {(abriendo || loading) && (
                                <span className="flex items-center gap-1.5 text-[12.5px] text-tinta-2">
                                    <Spinner label={abriendo ? 'Abriendo la hoja…' : 'Calculando consumo…'} className="text-form" />
                                    <span className="hidden sm:inline">{abriendo ? 'Abriendo la hoja…' : 'Calculando consumo…'}</span>
                                </span>
                            )}
                            <span className="pista-celda text-[12.5px] text-tinta-2">
                                <kbd className="font-sans font-semibold text-tinta">Alt+C</kbd> comenta la casilla
                            </span>
                            <label className="relative hidden sm:block">
                                <span className="sr-only">Buscar producto en {activeArea}</span>
                                <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-tinta-2" aria-hidden="true" />
                                <input
                                    ref={buscarRef}
                                    type="search"
                                    value={busqueda}
                                    onChange={(e) => setBusqueda(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Escape' && busqueda) {
                                            e.preventDefault();
                                            setBusqueda('');
                                        } else if (e.key === 'Enter') {
                                            e.preventDefault();
                                            document.querySelector('#panel-area tbody input[data-campo]')?.focus();
                                        }
                                    }}
                                    placeholder="Buscar producto"
                                    aria-keyshortcuts={TECLA_MOD === '⌘' ? 'Meta+F' : 'Control+F'}
                                    className="h-8 w-36 border border-input bg-hoja pr-2 pl-7 text-[13px] placeholder:text-tinta-2 hover:border-form-media focus:border-form focus:outline-none focus:ring-1 focus:ring-form lg:w-44"
                                />
                            </label>
                            {nSinExplicarActiva > 0 && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-aviso hover:text-aviso"
                                    onClick={() => irASinExplicar()}
                                    aria-keyshortcuts="Alt+D"
                                    title="Ir a la siguiente diferencia sin explicar (Alt+D)"
                                >
                                    <MessageSquareWarning />
                                    {nSinExplicarActiva}
                                    <span className="hidden md:inline">sin explicar</span>
                                    <span className="sr-only md:hidden">sin explicar</span>
                                </Button>
                            )}
                            {(nDiferenciasActiva > 0 || filtro) && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className={cn(filtro ? 'bg-form-suave font-bold text-form ring-1 ring-form ring-inset' : 'text-tinta-2')}
                                    aria-pressed={!!filtro}
                                    onClick={() => setFiltro(filtro ? null : fotoDiferencias(activeArea))}
                                    title={filtro
                                        ? 'Mostrar todos los productos del área'
                                        : 'Ver solo los productos que tienen diferencia ahora'}
                                >
                                    <ListFilter />
                                    <span className="hidden md:inline">Solo con diferencia</span>
                                    <span className="md:hidden">{filtro ? filtro.size : nDiferenciasActiva} con dif.</span>
                                    <span className="sr-only md:hidden">: solo con diferencia</span>
                                </Button>
                            )}
                            <p className="hidden items-center gap-2 text-[12.5px] text-tinta-2 2xl:flex">
                                <span className="bg-form-suave px-1.5 leading-5 text-tinta tabular-nums" aria-hidden="true">0,000</span>
                                Calculado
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

                {modeloCambiado && avisoModelo && (
                    <Aviso tipo="aviso" className="mx-5 mt-4 mb-0" onClose={() => setAvisoModelo(false)}>
                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                            <span>El modelo de área cambió y esta hoja no lo sigue. ¿Quieres ajustarla?</span>
                            <Button size="sm" variant="outline" onClick={onAjustarAlModelo} disabled={loading}>
                                Ajustar hoja
                            </Button>
                        </div>
                    </Aviso>
                )}

                {iniciosQueNoCuadran > 0 && !inicioRevisado.has(activeArea) && (
                    <Aviso
                        tipo="aviso"
                        className="mx-5 mt-4 mb-0"
                        onClose={() => setInicioRevisado(prev => new Set(prev).add(activeArea))}
                    >
                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                            <span>
                                En {activeArea}, {iniciosQueNoCuadran === 1
                                    ? '1 inicio no coincide'
                                    : `${iniciosQueNoCuadran} inicios no coinciden`} con el cierre del {fechaCierre} (casillas en ámbar).
                            </span>
                            <Button size="sm" variant="outline" onClick={onUsarCierres} disabled={loading}>
                                Usar el cierre del {fechaCierre}
                            </Button>
                        </div>
                    </Aviso>
                )}

                {copiaLimpieza && (
                    <Aviso tipo="info" className="mx-5 mt-4 mb-0" onClose={() => setCopiaLimpieza(null)}>
                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                            <span>Se pusieron a cero las cifras {copiaLimpieza.deDonde}. Aún no se ha guardado nada.</span>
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
                        className="min-h-[240px] flex-1 scroll-pt-16 overflow-auto max-sm:scroll-pr-[116px] max-sm:scroll-pl-[clamp(112px,100vw_-_254px,150px)]"
                    >
                        {busqueda.trim() && filas.length === 0 && (
                            <p className="sticky left-0 border-b border-regla bg-form-suave px-5 py-2 text-[13px] text-tinta-2">
                                Ningún producto {filtro ? 'de los filtrados ' : ''}de {activeArea} contiene «{busqueda.trim()}».{' '}
                                <button type="button" className="font-semibold text-form underline underline-offset-2" onClick={() => setBusqueda('')}>
                                    Borrar búsqueda
                                </button>
                            </p>
                        )}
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
                        {inventario[activeArea].length === 0 ? (
                            <div className="px-5 py-10 text-center">
                                <p className="font-semibold">{activeArea} no tiene productos en su hoja.</p>
                                <p className="mx-auto mt-1 max-w-[52ch] text-tinta-2">
                                    Elige qué productos se cuentan en esta área y en qué orden.
                                </p>
                                <Button asChild variant="outline" className="mt-4">
                                    <Link to="/?modelos=1">Configurar modelos de área</Link>
                                </Button>
                            </div>
                        ) : <AreaIPVTab
                            // Otra área u otro día es otra tabla: nada destella al cambiar.
                            key={`${fecha}|${activeArea}`}
                            destella={editada || tocada}
                            filas={filas}
                            unidades={unidades}
                            cierres={cierresArea}
                            fechaCierre={fechaCierre}
                            onItemChange={(productoId, field, value) => onItemChange(activeArea, productoId, field, value)}
                            onCommentChange={(productoId, field, comment) => onCommentChange(activeArea, productoId, field, comment)}
                        />}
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
                sinGuardar={dirty}
                guardando={guardando}
                sinExplicar={totalSinExplicar}
            />
        </div>
    );
}

export default RegistroIPV;
