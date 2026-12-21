import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Check, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Aviso, BotonAccion, Campo, Cargando, Encabezado, Modal, Pagina } from '@/components/app';
import { getVentas, updateVenta, deleteVenta, importVentas, deleteVentas } from '../../api/ventaApi';
import { formatDateLocal, formatDateEs } from '../../utils/date';
import { useToast } from '../../contexts/ToastContext';
import { useConfirm } from '../../contexts/ConfirmContext';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Motivos por los que no se puede guardar una venta editada, por campo.
const erroresDeVenta = ({ cantidad, fecha }) => {
    const errores = {};
    if (!/^\d{1,9}$/.test(String(cantidad).trim()) || Number(cantidad) < 1) {
        errores.cantidad = 'Escribe un número entero mayor que 0.';
    }
    if (!fecha) errores.fecha = 'Elige la fecha de la venta.';
    return errores;
};

// Componente principal para la gestión de ventas.
const VentaList = () => {
    // Estado para gestionar la vista actual ('importar' o 'consultar').
    const [view, setView] = useState('importar');
    const [fechaConsulta, setFechaConsulta] = useState(() => formatDateLocal(new Date()));

    const PESTANAS = [
        { id: 'importar', texto: 'Importar ventas' },
        { id: 'consultar', texto: 'Consultar ventas' },
    ];

    return (
        <Pagina>
            <Encabezado titulo="Ventas" descripcion="Importa las ventas del día o consulta y corrige lo ya importado." />
            <div role="tablist" aria-label="Ventas" className="mb-6 flex border-b border-form">
                {PESTANAS.map((p) => (
                    <button
                        key={p.id}
                        type="button"
                        role="tab"
                        aria-selected={view === p.id}
                        onClick={() => setView(p.id)}
                        className={cn(
                            '-mb-px inline-flex h-11 items-center border-b-[3px] px-4 text-[14px]',
                            view === p.id ? 'border-form font-bold text-tinta' : 'border-transparent text-tinta-2 hover:text-tinta'
                        )}
                    >
                        {p.texto}
                    </button>
                ))}
            </div>
            {view === 'importar' ? (
                <ImportarVentas onVerDia={(fecha) => { setFechaConsulta(fecha); setView('consultar'); }} />
            ) : (
                <ConsultarVentas fechaConsulta={fechaConsulta} setFechaConsulta={setFechaConsulta} />
            )}
        </Pagina>
    );
};

// Componente para la importación de ventas.
const ImportarVentas = ({ onVerDia }) => {
    const showToast = useToast();
    const [file, setFile] = useState(null);
    const archivoRef = useRef(null);
    const [fecha, setFecha] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [resultado, setResultado] = useState(null);
    // La fecha elegida ya tiene ventas: se pregunta qué hacer. Los datos van
    // aparte para que el texto no cambie durante la animación de cierre del diálogo.
    const [preguntando, setPreguntando] = useState(false);
    const [existentes, setExistentes] = useState({ fecha: '', cantidad: 0 });

    // El navegador no avisa si se elige otra vez el mismo archivo (p. ej. tras
    // corregirlo en Excel): se vacía el campo al importar y al abrir el selector.
    const vaciarArchivo = () => {
        setFile(null);
        if (archivoRef.current) archivoRef.current.value = '';
    };

    // Maneja la importación del archivo de ventas.
    const handleImport = async (siExisten = '') => {
        if (!file || !fecha) {
            showToast('Por favor, seleccione un archivo y una fecha.', 'warning');
            return;
        }
        setLoading(true);
        setError('');
        setResultado(null);
        setPreguntando(false);
        try {
            const response = await importVentas(file, fecha, siExisten);
            const ventas = response.data.ventas || [];
            setResultado({
                fecha,
                ventas: ventas.length,
                unidades: ventas.reduce((n, v) => n + v.cantidad, 0),
                nuevas: response.data.nuevas_recetas || [],
            });
            vaciarArchivo();
            setFecha('');
        } catch (err) {
            const yaHay = err.response?.data?.ventas_existentes;
            if (yaHay) {
                setExistentes({ fecha, cantidad: yaHay });
                setPreguntando(true);
            } else {
                setError(err.response?.data?.error || 'Error al importar las ventas');
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="max-w-[720px]">
            {error && <Aviso className="whitespace-pre-line">{error}</Aviso>}
            {resultado && (
                <Aviso tipo="exito" onClose={() => setResultado(null)}>
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                        <span>
                            {resultado.ventas === 1 ? 'Se importó' : 'Se importaron'}{' '}
                            <strong>{plural(resultado.ventas, 'venta', 'ventas')} del {formatDateEs(resultado.fecha)}</strong>
                            {' '}({plural(resultado.unidades, 'unidad vendida', 'unidades vendidas')}).
                        </span>
                        <Button size="sm" variant="outline" onClick={() => onVerDia(resultado.fecha)}>Ver las ventas de ese día</Button>
                    </div>
                </Aviso>
            )}
            {resultado?.nuevas.length > 0 && (
                <Aviso tipo="aviso">
                    <p>
                        <strong>
                            {resultado.nuevas.length === 1
                                ? '1 receta no existía y se creó sin ingredientes.'
                                : `${resultado.nuevas.length} recetas no existían y se crearon sin ingredientes.`}
                        </strong>{' '}
                        Sus ventas no descuentan nada del inventario hasta que les pongas ingredientes.
                        Si algún nombre está mal escrito, corrígelo en el Excel y vuelve a importar el día con «Reemplazar».
                    </p>
                    <p className="mt-2 max-h-32 overflow-y-auto text-[13px]">{resultado.nuevas.map((r) => r.nombre).join(', ')}</p>
                    <Link to="/recetas?filter=sin_ingredientes" className="mt-2 inline-block font-semibold text-form underline underline-offset-2">
                        Ver recetas sin ingredientes
                    </Link>
                </Aviso>
            )}
            <div className="hoja px-6 py-5">
                <h2 className="mb-4 text-[17px] font-bold">Importar ventas desde Excel</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
                    <Campo etiqueta="Archivo Excel">
                        {({ id }) => (
                            <Input
                                id={id}
                                ref={archivoRef}
                                type="file"
                                onClick={vaciarArchivo}
                                accept=".xlsx, .xls"
                                onChange={(e) => setFile(e.target.files[0] || null)}
                                className="cursor-pointer pt-1.5 file:mr-3 file:h-6 file:border file:border-form file:bg-hoja file:px-2 file:text-[13px] file:font-semibold file:text-form"
                            />
                        )}
                    </Campo>
                    <Campo etiqueta="Fecha de las ventas">
                        {({ id }) => (
                            <Input id={id} type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
                        )}
                    </Campo>
                </div>
                <div className="mt-5 border-t border-regla pt-4">
                    <BotonAccion
                        ocupado={loading}
                        icono={<Upload />}
                        textoOcupado="Importando…"
                        onClick={() => handleImport()}
                        disabled={!file || !fecha}
                    >
                        Importar ventas
                    </BotonAccion>
                </div>
            </div>
            <Modal
                abierto={preguntando}
                onCerrar={() => setPreguntando(false)}
                titulo="Esa fecha ya tiene ventas"
                pie={(
                    <>
                        <Button variant="secondary" onClick={() => setPreguntando(false)}>Cancelar</Button>
                        <Button variant="outline" onClick={() => handleImport('agregar')} disabled={!preguntando}>Agregar</Button>
                        <Button variant="destructive" onClick={() => handleImport('reemplazar')} disabled={!preguntando}>Reemplazar</Button>
                    </>
                )}
            >
                <p>
                    El {formatDateEs(existentes.fecha)} ya tiene {existentes.cantidad === 1 ? '1 venta registrada' : `${existentes.cantidad} ventas registradas`}.
                    Todavía no se ha importado nada.
                </p>
                <p className="mt-3 text-tinta-2">
                    <strong className="text-tinta">Reemplazar</strong> borra las ventas de ese día y deja solo las del archivo.{' '}
                    <strong className="text-tinta">Agregar</strong> las suma; si es el mismo archivo, quedarán duplicadas.
                    Si ya guardaste el IPV de ese día, vuelve a calcular su consumo después.
                </p>
            </Modal>
        </div>
    );
};

// Componente para consultar, editar y eliminar ventas.
const ConsultarVentas = ({ fechaConsulta, setFechaConsulta }) => {
    const confirmar = useConfirm();
    const [ventasOriginales, setVentasOriginales] = useState([]);
    const [ventas, setVentas] = useState([]);
    const [filtroNombre, setFiltroNombre] = useState('');
    const [editingId, setEditingId] = useState(null);
    const [editedData, setEditedData] = useState({});
    // Por qué no se guardó la venta en edición: { cantidad, fecha, general }.
    const [erroresEdicion, setErroresEdicion] = useState({});
    const cantidadRef = useRef(null);
    const fechaRef = useRef(null);
    const [selectedIds, setSelectedIds] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    // Carga las ventas al montar el componente (y permite reintentar tras un error).
    const [reloadToken, setReloadToken] = useState(0);
    useEffect(() => {
        const fetchVentas = async () => {
            setLoading(true);
            setError('');
            try {
                const response = await getVentas();
                setVentasOriginales(response.data);
            } catch (err) {
                console.error(err);
                setError('Error al cargar las ventas');
            } finally {
                setLoading(false);
            }
        };
        fetchVentas();
    }, [reloadToken]);

    // Filtra las ventas por fecha y nombre de receta.
    useEffect(() => {
        let ventasFiltradas = ventasOriginales.filter(v => v.fecha === fechaConsulta);
        if (filtroNombre) {
            ventasFiltradas = ventasFiltradas.filter(v =>
                v.receta_nombre.toLowerCase().includes(filtroNombre.toLowerCase())
            );
        }
        setVentas(ventasFiltradas);
    }, [fechaConsulta, filtroNombre, ventasOriginales]);

    // Inicia el modo de edición.
    const handleEdit = (venta) => {
        setEditingId(venta.id);
        setEditedData({ ...venta });
        setErroresEdicion({});
    };

    // Guarda los cambios de una venta.
    const handleSave = async (id) => {
        const errores = erroresDeVenta(editedData);
        setErroresEdicion(errores);
        if (errores.cantidad || errores.fecha) {
            (errores.cantidad ? cantidadRef : fechaRef).current?.focus();
            return;
        }
        try {
            // El campo da texto y el servidor solo acepta un número.
            const { data } = await updateVenta(id, { ...editedData, cantidad: Number(editedData.cantidad) });
            setEditingId(null);
            setVentasOriginales(prev => prev.map(v => v.id === id ? data : v));
        } catch (err) {
            console.error(err);
            setErroresEdicion({
                general: `No se guardó el cambio: ${err.response?.data?.error || 'no hay conexión con el servidor. Inténtalo de nuevo.'}`,
            });
        }
    };

    // Cancela la edición.
    const handleCancel = () => setEditingId(null);

    // Maneja los cambios en los campos de edición.
    const handleFieldChange = (e) => {
        const { name, value } = e.target;
        setEditedData(prev => ({ ...prev, [name]: value }));
        setErroresEdicion(prev => ({ ...prev, [name]: undefined, general: undefined }));
    };

    // Elimina una venta individual.
    const handleDelete = async (id) => {
        if (await confirmar('¿Estás seguro de eliminar esta venta?')) {
            try {
                await deleteVenta(id);
                const updatedVentas = ventasOriginales.filter(v => v.id !== id);
                setVentasOriginales(updatedVentas);
                setVentas(updatedVentas.filter(v => v.fecha === fechaConsulta));
            } catch (err) {
                console.error(err);
                setError(err.response?.data?.error || 'Error al eliminar la venta');
            }
        }
    };

    // Maneja la selección de una o varias ventas.
    const handleSelect = (id) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
    };

    // Selecciona o deselecciona todas las ventas.
    const handleSelectAll = (e) => {
        if (e.target.checked) {
            setSelectedIds(ventas.map(v => v.id));
        } else {
            setSelectedIds([]);
        }
    };

    // Solo cuentan las marcadas que se ven: ni el botón ni el borrado pueden
    // alcanzar ventas de otro día u ocultas por la búsqueda.
    const elegidas = ventas.filter(v => selectedIds.includes(v.id)).map(v => v.id);

    const cambiarFecha = (fecha) => {
        setFechaConsulta(fecha);
        setSelectedIds([]);
        setEditingId(null);
    };

    // Elimina todas las ventas seleccionadas.
    const handleDeleteSelected = async () => {
        if (await confirmar(`¿Estás seguro de eliminar ${plural(elegidas.length, 'venta seleccionada', 'ventas seleccionadas')}?`)) {
            try {
                await deleteVentas(elegidas);
                const updatedVentas = ventasOriginales.filter(v => !elegidas.includes(v.id));
                setVentasOriginales(updatedVentas);
                setVentas(updatedVentas.filter(v => v.fecha === fechaConsulta));
                setSelectedIds([]);
            } catch (err) {
                console.error(err);
                setError(err.response?.data?.error || 'Error al eliminar las ventas seleccionadas');
            }
        }
    };

    if (loading) return <Cargando />;
    if (error && ventasOriginales.length === 0) {
        return (
            <Aviso>
                {error}{' '}
                <Button variant="link" onClick={() => setReloadToken(t => t + 1)}>Reintentar</Button>
            </Aviso>
        );
    }

    const todas = elegidas.length === ventas.length && ventas.length > 0;

    return (
        <div>
            {error && <Aviso onClose={() => setError('')}>{error}</Aviso>}
            <div className="mb-3 flex flex-wrap items-end gap-3">
                <Campo etiqueta="Fecha">
                    {({ id }) => (
                        <Input id={id} type="date" className="w-[180px]" value={fechaConsulta} onChange={(e) => cambiarFecha(e.target.value)} />
                    )}
                </Campo>
                <Campo etiqueta="Buscar por receta" className="min-w-[240px] flex-1">
                    {({ id }) => (
                        <div className="relative">
                            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-form-media" aria-hidden="true" />
                            <Input
                                id={id}
                                type="search"
                                className="pl-9"
                                placeholder="Nombre de la receta…"
                                value={filtroNombre}
                                onChange={(e) => setFiltroNombre(e.target.value)}
                            />
                        </div>
                    )}
                </Campo>
                {elegidas.length > 0 && (
                    <Button variant="destructive" onClick={handleDeleteSelected}>
                        <Trash2 /> Eliminar {plural(elegidas.length, 'seleccionada', 'seleccionadas')}
                    </Button>
                )}
            </div>
            <div className="hoja">
                <table className="tabla tabla-apilable">
                    <thead>
                        <tr>
                            <th scope="col" className="w-10">
                                <Checkbox
                                    aria-label="Seleccionar todas las ventas"
                                    checked={todas}
                                    onCheckedChange={(v) => handleSelectAll({ target: { checked: v === true } })}
                                    className="bg-hoja"
                                />
                            </th>
                            <th scope="col">Receta</th>
                            <th scope="col" className="num">Cantidad</th>
                            <th scope="col">Fecha</th>
                            <th scope="col"><span className="sr-only">Acciones</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        {ventas.length === 0 ? (
                            <tr><td colSpan="5" className="vacio">No hay ventas para la fecha seleccionada.</td></tr>
                        ) : ventas.map(venta => {
                            const editando = editingId === venta.id;
                            const elegida = selectedIds.includes(venta.id);
                            return (
                                <tr
                                    key={venta.id}
                                    className={cn(editando ? '[&>td]:bg-aviso-suave' : elegida && '[&>td]:bg-form-suave')}
                                >
                                    <td data-label="">
                                        <Checkbox
                                            aria-label={`Seleccionar venta de ${venta.receta_nombre} del ${venta.fecha}`}
                                            checked={elegida}
                                            onCheckedChange={() => handleSelect(venta.id)}
                                        />
                                    </td>
                                    <td data-label="Receta" className="font-semibold">{venta.receta_nombre}</td>
                                    {editando ? (
                                        <>
                                            <td data-label="Cantidad" className="num">
                                                <Input
                                                    ref={cantidadRef}
                                                    inputMode="numeric"
                                                    name="cantidad"
                                                    value={editedData.cantidad}
                                                    onChange={handleFieldChange}
                                                    className="ml-auto h-8 w-28 text-right"
                                                    aria-label={`Cantidad de ${venta.receta_nombre}`}
                                                    aria-invalid={erroresEdicion.cantidad ? true : undefined}
                                                    aria-describedby={erroresEdicion.cantidad ? `error-cantidad-${venta.id}` : undefined}
                                                />
                                                {erroresEdicion.cantidad && (
                                                    <p id={`error-cantidad-${venta.id}`} role="alert" className="mt-1 text-[13px] font-medium text-faltante">{erroresEdicion.cantidad}</p>
                                                )}
                                            </td>
                                            <td data-label="Fecha">
                                                <Input
                                                    ref={fechaRef}
                                                    type="date"
                                                    name="fecha"
                                                    value={editedData.fecha}
                                                    onChange={handleFieldChange}
                                                    className="h-8 w-[170px]"
                                                    aria-label={`Fecha de la venta de ${venta.receta_nombre}`}
                                                    aria-invalid={erroresEdicion.fecha ? true : undefined}
                                                    aria-describedby={erroresEdicion.fecha ? `error-fecha-${venta.id}` : undefined}
                                                />
                                                {erroresEdicion.fecha && (
                                                    <p id={`error-fecha-${venta.id}`} role="alert" className="mt-1 text-[13px] font-medium text-faltante">{erroresEdicion.fecha}</p>
                                                )}
                                            </td>
                                            <td data-label="" className="w-[1%] whitespace-nowrap">
                                                <div className="flex justify-end gap-2">
                                                    <Button size="sm" onClick={() => handleSave(venta.id)}><Check /> Guardar</Button>
                                                    <Button variant="secondary" size="sm" onClick={handleCancel}>Cancelar</Button>
                                                </div>
                                                {erroresEdicion.general && (
                                                    <p role="alert" className="mt-1 ml-auto max-w-[260px] text-right text-[13px] font-medium whitespace-normal text-faltante">{erroresEdicion.general}</p>
                                                )}
                                            </td>
                                        </>
                                    ) : (
                                        <>
                                            <td data-label="Cantidad" className="num">{venta.cantidad}</td>
                                            <td data-label="Fecha" className="text-tinta-2">{venta.fecha.split('-').reverse().join('/')}</td>
                                            <td data-label="" className="w-[1%] whitespace-nowrap">
                                                <div className="flex justify-end gap-2">
                                                    <Button variant="secondary" size="sm" onClick={() => handleEdit(venta)}><Pencil /> Editar</Button>
                                                    <Button variant="destructive-outline" size="sm" onClick={() => handleDelete(venta.id)}><Trash2 /> Eliminar</Button>
                                                </div>
                                            </td>
                                        </>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default VentaList;
