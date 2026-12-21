import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, FileText, History, Layers } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Aviso, BotonAccion, Campo, Encabezado, Marca, Modal, Pagina, Spinner, Subtitulo } from '@/components/app';
import { useIPV } from '../../hooks/useIPV';
import ModeloIPV from './ModeloIPV';
import IPVRegistrosList from './IPVRegistrosList';
import ipvApi from '../../api/ipvApi';
import { formatDateAyer, formatDateEs } from '../../utils/date';
import { GuardaSalida } from '../../utils/cambiosSinGuardar';
import { useConfirm } from '../../contexts/ConfirmContext';

function IPVControl() {
    const navigate = useNavigate();
    const { fecha, setFecha, inventario, loading, error, existeRegistro, handleCargarDatos } = useIPV();

    const confirmar = useConfirm();
    const [searchParams, setSearchParams] = useSearchParams();
    // «?modelos=1» llega desde una hoja con un área sin productos.
    const [showModeloModal, setShowModeloModal] = useState(() => searchParams.has('modelos'));
    useEffect(() => {
        if (searchParams.has('modelos')) setSearchParams({}, { replace: true });
    }, [searchParams, setSearchParams]);
    // Áreas del diálogo con cambios sin guardar.
    const [modelosSinGuardar, setModelosSinGuardar] = useState([]);
    const permitirSalirRef = useRef(null);

    const cerrarModelos = async () => {
        if (modelosSinGuardar.length && !(await confirmar(
            `Hay cambios sin guardar en ${modelosSinGuardar.join(', ')}. ¿Cerrar de todas formas?`,
            { detalle: 'El modelo quedará como estaba.', confirmLabel: 'Cerrar sin guardar' }
        ))) return;
        setModelosSinGuardar([]);
        setShowModeloModal(false);
    };
    const [showRegistrosListModal, setShowRegistrosListModal] = useState(false);
    const [registros, setRegistros] = useState([]);
    const [registrosLoading, setRegistrosLoading] = useState(true);

    // Por defecto, ayer: el IPV se revisa a día vencido.
    useEffect(() => {
        if (!fecha) setFecha(formatDateAyer());
    }, [fecha, setFecha]);

    // Carga el estado de todas las áreas para la fecha elegida (para las
    // tarjetas de "Estado de hoy"); es la misma llamada que antes solo se
    // hacía al abrir el registro.
    useEffect(() => {
        if (fecha) handleCargarDatos(fecha);
    }, [fecha, handleCargarDatos]);

    useEffect(() => {
        const cargarRegistros = async () => {
            setRegistrosLoading(true);
            try {
                const { data } = await ipvApi.getRegistros();
                const ordenados = [...data].sort((a, b) => b.fecha.localeCompare(a.fecha));
                setRegistros(ordenados);
            } catch (err) {
                console.error('Error al cargar los últimos registros', err);
            } finally {
                setRegistrosLoading(false);
            }
        };
        cargarRegistros();
    }, [showRegistrosListModal]);

    const areas = useMemo(() => Object.keys(inventario), [inventario]);
    const ultimosRegistros = registros.slice(0, 5);

    const irARegistro = useCallback((fechaDestino, areaNombre) => {
        const params = areaNombre ? `?area=${encodeURIComponent(areaNombre)}` : '';
        navigate(`/ipv/registro/${fechaDestino}${params}`);
    }, [navigate]);

    const handleSelectRegistro = (fechaSeleccionada) => {
        setShowRegistrosListModal(false);
        irARegistro(fechaSeleccionada);
    };

    return (
        <Pagina>
            <Encabezado
                titulo="Control de inventario diario (IPV)"
                descripcion="Elige la fecha para abrir su hoja: se rellena área por área y se guarda al terminar."
            >
                <Button variant="secondary" onClick={() => setShowModeloModal(true)}>
                    <Layers /> Modelos de área
                </Button>
            </Encabezado>

            {error && <Aviso>{error}</Aviso>}

            <div className="hoja flex flex-wrap items-end gap-3 px-5 py-4">
                <Campo etiqueta="Fecha de la hoja">
                    {({ id }) => (
                        <Input
                            id={id}
                            type="date"
                            className="w-[180px]"
                            value={fecha}
                            onChange={(e) => setFecha(e.target.value)}
                        />
                    )}
                </Campo>
                <BotonAccion
                    ocupado={loading}
                    icono={<FileText />}
                    disabled={!fecha}
                    onClick={() => irARegistro(fecha)}
                >
                    Abrir hoja del día
                </BotonAccion>
                <Button variant="outline" onClick={() => setShowRegistrosListModal(true)}>
                    <History /> Consultar hojas guardadas
                </Button>
                {fecha === formatDateAyer() && (
                    <p className="basis-full text-[13px] text-tinta-2">
                        Por defecto se abre la de ayer: el IPV se cierra a día vencido.
                    </p>
                )}
            </div>

            <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
                <section aria-labelledby="titulo-areas">
                    <Subtitulo className="mb-2.5">
                        <span id="titulo-areas">Áreas{fecha ? ` · ${formatDateEs(fecha)}` : ''}</span>
                    </Subtitulo>
                    <div className="hoja">
                        <table className="tabla tabla-apilable">
                            <thead>
                                <tr>
                                    <th scope="col">Área</th>
                                    <th scope="col" className="num">Productos</th>
                                    <th scope="col">Hoja del día</th>
                                    <th scope="col" className="num">Con diferencia</th>
                                    <th scope="col"><span className="sr-only">Abrir</span></th>
                                </tr>
                            </thead>
                            <tbody>
                                {areas.length === 0 ? (
                                    <tr>
                                        <td colSpan="5" className="vacio">
                                            {loading ? 'Cargando áreas…' : 'No hay áreas con modelo de IPV. Configúralas en «Modelos de área».'}
                                        </td>
                                    </tr>
                                ) : areas.map(areaNombre => {
                                    const cantidad = inventario[areaNombre].length;
                                    const conDiferencia = inventario[areaNombre]
                                        .filter(i => Math.abs(Number(i.diferencia || 0)) > 0.0005).length;
                                    return (
                                        <tr key={areaNombre}>
                                            <td className="font-semibold">{areaNombre}</td>
                                            <td className="num" data-label="Productos">{cantidad}</td>
                                            <td data-label="Hoja del día">
                                                {existeRegistro
                                                    ? <Marca tipo="exito">Guardada</Marca>
                                                    : <Marca tipo="aviso">Pendiente</Marca>}
                                            </td>
                                            <td data-label="Con diferencia" className={cn('num', existeRegistro && conDiferencia > 0 && 'font-bold')}>
                                                {existeRegistro ? conDiferencia : '—'}
                                            </td>
                                            <td className="w-[1%] text-right whitespace-nowrap">
                                                <Button variant="link" onClick={() => irARegistro(fecha, areaNombre)}>
                                                    Abrir hoja de {areaNombre} <ChevronRight />
                                                </Button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </section>

                <section aria-labelledby="titulo-ultimos">
                    <div className="mb-2.5 flex items-baseline justify-between">
                        <Subtitulo><span id="titulo-ultimos">Últimas hojas guardadas</span></Subtitulo>
                        <Button variant="link" className="text-[13px]" onClick={() => setShowRegistrosListModal(true)}>
                            Ver todas
                        </Button>
                    </div>
                    <div className="hoja">
                        <table className="tabla">
                            <tbody>
                                {registrosLoading ? (
                                    <tr><td className="vacio"><Spinner className="text-form" /></td></tr>
                                ) : ultimosRegistros.length === 0 ? (
                                    <tr><td className="vacio">Todavía no hay hojas guardadas.</td></tr>
                                ) : ultimosRegistros.map(registro => (
                                    <tr key={registro.fecha}>
                                        <td className="font-semibold">{formatDateEs(registro.fecha)}</td>
                                        <td className="w-[1%] text-right">
                                            <Button variant="link" onClick={() => handleSelectRegistro(registro.fecha)}>
                                                Ver
                                            </Button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>

            <GuardaSalida hay={showModeloModal && modelosSinGuardar.length > 0} permitirRef={permitirSalirRef} />

            <Modal
                abierto={showModeloModal}
                onCerrar={cerrarModelos}
                titulo="Modelos de área"
                descripcion="Qué productos aparecen en la hoja de cada área, y en qué orden."
                ancho="xl"
                pie={<Button variant="secondary" onClick={cerrarModelos}>Cerrar</Button>}
            >
                <ModeloIPV onSinGuardar={setModelosSinGuardar} />
            </Modal>

            <Modal
                abierto={showRegistrosListModal}
                onCerrar={() => setShowRegistrosListModal(false)}
                titulo="Hojas guardadas"
                pie={<Button variant="secondary" onClick={() => setShowRegistrosListModal(false)}>Cerrar</Button>}
            >
                <IPVRegistrosList onSelectRegistro={handleSelectRegistro} />
            </Modal>
        </Pagina>
    );
}

export default IPVControl;
