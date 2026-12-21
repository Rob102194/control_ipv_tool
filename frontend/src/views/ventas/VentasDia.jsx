import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, FileText, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Aviso, Cargando, Encabezado, Marca, Pagina } from '@/components/app';
import { deleteVenta, deleteVentas, getDiasVentas, getVentasDelDia, updateVenta } from '../../api/ventaApi';
import { esFechaISO, formatDateEs, formatDateLocal, formatDiaSemana, sumarDias } from '../../utils/date';
import { useCambiosSinGuardar } from '../../utils/cambiosSinGuardar';
import { motivoDe, normalizar, plural } from '../../utils/texto';
import { useToast } from '../../contexts/ToastContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { MarcaHoja } from './VentaList';

// Motivos por los que no se puede guardar una venta editada, por campo.
const erroresDeVenta = ({ cantidad, fecha }, hoy) => {
    const errores = {};
    if (!/^\d{1,9}$/.test(String(cantidad).trim()) || Number(cantidad) < 1) {
        errores.cantidad = 'Escribe un número entero mayor que 0.';
    }
    if (!fecha) errores.fecha = 'Elige la fecha de la venta.';
    else if (fecha > hoy) errores.fecha = 'Esa fecha todavía no ha llegado.';
    return errores;
};

// Ventas de un día: consultarlas, corregirlas o borrarlas.
const VentasDia = () => {
    const { fecha } = useParams();
    if (!esFechaISO(fecha)) {
        return (
            <Pagina>
                <Aviso>
                    «{fecha}» no es una fecha válida. <Link to="/ventas" className="font-semibold text-form underline">Ver los días con ventas</Link>
                </Aviso>
            </Pagina>
        );
    }
    // Con key, cambiar de día empieza de cero: ni la selección ni la edición de
    // un día pueden alcanzar a otro.
    return <Dia key={fecha} fecha={fecha} />;
};

const Dia = ({ fecha }) => {
    const hoy = formatDateLocal(new Date());
    const navigate = useNavigate();
    const location = useLocation();
    const confirmar = useConfirm();
    const showToast = useToast();

    const [ventas, setVentas] = useState(null);
    const [resumen, setResumen] = useState(null);
    const [error, setError] = useState('');
    const [busqueda, setBusqueda] = useState('');
    const [marcadas, setMarcadas] = useState([]);
    const [edicion, setEdicion] = useState(null); // { id, cantidad, fecha }
    const [errores, setErrores] = useState({});
    const [guardando, setGuardando] = useState(false);
    // Resultado de la importación que trajo hasta aquí; se quita del historial
    // para que no reaparezca al volver o recargar.
    const [importadas, setImportadas] = useState(location.state?.importadas || null);
    const cantidadRef = useRef(null);
    const fechaRef = useRef(null);
    const buscarRef = useRef(null);

    useEffect(() => {
        if (location.state?.importadas) navigate(location.pathname, { replace: true, state: null });
    }, [location, navigate]);

    const cargar = useCallback(async () => {
        try {
            const [{ data }, { data: dias }] = await Promise.all([getVentasDelDia(fecha), getDiasVentas(fecha, fecha)]);
            setVentas(data);
            setResumen(dias[0]);
            setError('');
        } catch (err) {
            console.error(err);
            setError(`No se pudieron cargar las ventas de este día. ${motivoDe(err)}`);
        }
    }, [fecha]);
    useEffect(() => { cargar(); }, [cargar]);

    const original = ventas?.find((v) => v.id === edicion?.id);
    const editada = !!original && (String(edicion.cantidad).trim() !== String(original.cantidad) || edicion.fecha !== original.fecha);
    useCambiosSinGuardar(editada);

    const visibles = useMemo(() => {
        const q = normalizar(busqueda.trim());
        return (ventas || []).filter((v) => !q || normalizar(v.receta_nombre).includes(q));
    }, [ventas, busqueda]);
    // Solo cuentan las marcadas que se ven: el borrado no alcanza las que
    // oculta la búsqueda.
    const elegidas = visibles.filter((v) => marcadas.includes(v.id));
    const sinIngredientes = new Set(resumen?.recetas_sin_ingredientes);

    const enfocar = (selector) => requestAnimationFrame(() => {
        (document.querySelector(selector) || buscarRef.current)?.focus();
    });

    const descartarEdicion = async () => !editada || confirmar(
        `La cantidad de ${original.receta_nombre} tiene cambios sin guardar. ¿Descartarlos?`,
        { detalle: 'La venta quedará como estaba.', confirmLabel: 'Descartar cambios' }
    );

    const editar = async (venta) => {
        if (!(await descartarEdicion())) return;
        setErrores({});
        setEdicion({ id: venta.id, cantidad: venta.cantidad, fecha: venta.fecha });
        requestAnimationFrame(() => { cantidadRef.current?.focus(); cantidadRef.current?.select(); });
    };

    const cerrarEdicion = (id) => {
        setEdicion(null);
        setErrores({});
        enfocar(`[data-editar="${id}"]`);
    };

    const cambiar = (campo) => (e) => {
        const { value } = e.target;
        setEdicion((prev) => ({ ...prev, [campo]: value }));
        setErrores({});
    };

    const guardar = async () => {
        const fallos = erroresDeVenta(edicion, hoy);
        setErrores(fallos);
        if (fallos.cantidad || fallos.fecha) {
            (fallos.cantidad ? cantidadRef : fechaRef).current?.focus();
            return;
        }
        if (!editada) { cerrarEdicion(edicion.id); return; }
        setGuardando(true);
        try {
            // El campo da texto y el servidor solo acepta un número.
            const cantidad = Number(edicion.cantidad);
            await updateVenta(edicion.id, { receta_nombre: original.receta_nombre, cantidad, fecha: edicion.fecha });
            showToast(edicion.fecha === fecha
                ? `${original.receta_nombre}: ${plural(cantidad, 'unidad', 'unidades')}.`
                : `La venta de ${original.receta_nombre} pasó al ${formatDateEs(edicion.fecha)}.`);
            await cargar();
            cerrarEdicion(edicion.id);
        } catch (err) {
            console.error(err);
            setErrores({ general: `No se guardó el cambio. ${motivoDe(err)}` });
        } finally {
            setGuardando(false);
        }
    };

    const teclaEdicion = (e) => {
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); guardar(); }
        if (e.key === 'Escape') { e.preventDefault(); cerrarEdicion(edicion.id); }
    };

    const borrar = async (lista) => {
        const una = lista.length === 1 ? lista[0] : null;
        const unidades = lista.reduce((n, v) => n + v.cantidad, 0);
        const ok = await confirmar(
            una ? `¿Eliminar la venta de ${una.receta_nombre}?` : `¿Eliminar ${lista.length} ventas?`,
            { detalle: `Son ${plural(unidades, 'unidad', 'unidades')} del ${formatDateEs(fecha)}. No se puede deshacer.` }
        );
        if (!ok) { if (una) enfocar(`[data-eliminar="${una.id}"]`); return; }
        // El foco pasa al renglón que ocupa el sitio del borrado.
        const ids = lista.map((v) => v.id);
        const quedan = visibles.filter((v) => !ids.includes(v.id));
        const pos = Math.min(visibles.findIndex((v) => v.id === ids[0]), quedan.length - 1);
        try {
            await (una ? deleteVenta(una.id) : deleteVentas(ids));
            setMarcadas((prev) => prev.filter((id) => !ids.includes(id)));
            if (ids.includes(edicion?.id)) setEdicion(null);
            showToast(una ? `Venta de ${una.receta_nombre} eliminada.` : `${lista.length} ventas eliminadas.`);
            await cargar();
            enfocar(quedan[pos] ? `[data-eliminar="${quedan[pos].id}"]` : '#sin-uso');
        } catch (err) {
            console.error(err);
            showToast(`No se eliminó nada. ${motivoDe(err)}`, 'danger');
        }
    };

    const irA = async (dia) => { if (await descartarEdicion()) navigate(`/ventas/${dia}`); };

    const todas = visibles.length > 0 && elegidas.length === visibles.length;
    const vacio = ventas?.length === 0;

    return (
        <Pagina>
            <Encabezado
                titulo={(
                    <span className="flex flex-wrap items-center gap-x-1">
                        <span className="mr-2">Ventas del {formatDateEs(fecha)}</span>
                        <Button variant="ghost" size="icon-sm" className="text-form" onClick={() => irA(sumarDias(fecha, -1))} title="Día anterior" aria-label={`Día anterior: ${formatDiaSemana(sumarDias(fecha, -1))}`}>
                            <ChevronLeft />
                        </Button>
                        <Button variant="ghost" size="icon-sm" className="text-form" disabled={fecha >= hoy} onClick={() => irA(sumarDias(fecha, 1))} title="Día siguiente" aria-label={`Día siguiente: ${formatDiaSemana(sumarDias(fecha, 1))}`}>
                            <ChevronRight />
                        </Button>
                    </span>
                )}
                migas={<><Link to="/ventas" className="hover:text-form hover:underline">Ventas</Link><span aria-hidden="true"> / </span><span className="inline-block first-letter:uppercase">{formatDiaSemana(fecha)}</span></>}
            >
                <Button asChild variant={vacio ? 'default' : 'secondary'}>
                    <Link to={`/ventas/importar?fecha=${fecha}`}><Upload /> {vacio ? 'Importar ventas' : 'Importar otro archivo'}</Link>
                </Button>
                {!vacio && (
                    <Button asChild variant="outline">
                        <Link to={`/ipv/registro/${fecha}`}><FileText /> Abrir hoja IPV</Link>
                    </Button>
                )}
            </Encabezado>

            {importadas && (
                <Aviso tipo="exito" onClose={() => setImportadas(null)}>
                    Se importaron <strong>{plural(importadas.ventas, 'venta', 'ventas')} del {formatDateEs(fecha)}</strong>{' '}
                    ({plural(importadas.unidades, 'unidad', 'unidades')}).
                    {importadas.nuevas > 0 && ` Se ${importadas.nuevas === 1 ? 'creó 1 receta nueva' : `crearon ${importadas.nuevas} recetas nuevas`}.`}
                </Aviso>
            )}
            {error && (
                <Aviso>{error} <Button variant="link" onClick={cargar}>Reintentar</Button></Aviso>
            )}
            {resumen?.hoja === 'desactualizada' && (
                <Aviso tipo="aviso">
                    <strong>La hoja IPV de este día quedó desactualizada.</strong> Su consumo guardado no coincide con estas ventas y las recetas de ahora.{' '}
                    <Link to={`/ipv/registro/${fecha}`} className="font-semibold text-form underline underline-offset-2">Abrir la hoja para actualizarla</Link>
                </Aviso>
            )}
            {sinIngredientes.size > 0 && (
                <Aviso tipo="aviso">
                    <strong>{plural(sinIngredientes.size, 'receta vendida no tiene', 'recetas vendidas no tienen')} ingredientes:</strong>{' '}
                    sus ventas no descuentan nada del inventario.{' '}
                    <Link to="/recetas?filter=sin_ingredientes" className="font-semibold text-form underline underline-offset-2">Ponerles ingredientes</Link>
                </Aviso>
            )}

            {!ventas && !error && <Cargando texto="Cargando las ventas…" />}
            {vacio && (
                <div className="hoja px-5 py-10 text-center">
                    <p className="font-semibold">Este día no tiene ventas.</p>
                    <p className="mt-1 text-tinta-2">Importa su Excel para que la hoja IPV pueda calcular el consumo.</p>
                </div>
            )}
            {ventas && !vacio && (
                <>
                    <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-3">
                        <p>
                            <strong>{plural(ventas.length, 'venta', 'ventas')}</strong> · <strong>{plural(resumen.unidades, 'unidad', 'unidades')}</strong>
                        </p>
                        <p className="flex items-center gap-2">Hoja IPV: <MarcaHoja hoja={resumen.hoja} ventas={ventas.length} /></p>
                        <div className="relative ml-auto w-full sm:w-72">
                            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-form-media" aria-hidden="true" />
                            <Input ref={buscarRef} type="search" className="pl-9" placeholder="Buscar receta" aria-label="Buscar receta en este día" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
                        </div>
                    </div>
                    <div className="hoja">
                        <table className="tabla tabla-pagina">
                            <thead>
                                <tr>
                                    <th scope="col" className="w-10">
                                        <Checkbox
                                            aria-label="Seleccionar todas las ventas que se ven"
                                            checked={todas || (elegidas.length > 0 ? 'indeterminate' : false)}
                                            onCheckedChange={(v) => setMarcadas(v === true ? visibles.map((x) => x.id) : [])}
                                            className="block border-form-media bg-hoja"
                                        />
                                    </th>
                                    <th scope="col">Receta</th>
                                    <th scope="col" className="num">Cantidad</th>
                                    <th scope="col"><span className="sr-only">Acciones</span></th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibles.length === 0 ? (
                                    <tr>
                                        <td colSpan="4" className="vacio">
                                            Ninguna venta de este día contiene «{busqueda.trim()}».{' '}
                                            <Button variant="link" onClick={() => { setBusqueda(''); buscarRef.current?.focus(); }}>Borrar búsqueda</Button>
                                        </td>
                                    </tr>
                                ) : visibles.map((v) => {
                                    const nombre = v.receta_nombre;
                                    const elegida = marcadas.includes(v.id);
                                    if (edicion?.id === v.id) {
                                        return (
                                            <tr key={v.id} className="[&>td]:bg-aviso-suave">
                                                <td colSpan="4" className="py-2.5" onKeyDown={teclaEdicion}>
                                                    <div className="flex flex-wrap items-start gap-x-4 gap-y-2" role="group" aria-label={`Corregir la venta de ${nombre}`}>
                                                        <span className="min-w-[140px] flex-1 self-center max-sm:basis-full font-semibold">{nombre}</span>
                                                        <label className="flex flex-col gap-1">
                                                            <span className="etiqueta">Cantidad</span>
                                                            <Input ref={cantidadRef} inputMode="numeric" autoComplete="off" value={edicion.cantidad} onChange={cambiar('cantidad')} className="h-8 w-28 text-right" aria-invalid={errores.cantidad ? true : undefined} aria-describedby={errores.cantidad ? 'error-edicion' : undefined} />
                                                        </label>
                                                        <label className="flex flex-col gap-1">
                                                            <span className="etiqueta">Día de la venta</span>
                                                            <Input ref={fechaRef} type="date" max={hoy} value={edicion.fecha} onChange={cambiar('fecha')} className="h-8 w-[160px]" aria-invalid={errores.fecha ? true : undefined} aria-describedby={errores.fecha ? 'error-edicion' : undefined} />
                                                        </label>
                                                        <div className="flex gap-2 self-end">
                                                            <Button size="sm" disabled={guardando} onClick={guardar}><Check /> Guardar</Button>
                                                            <Button variant="secondary" size="sm" disabled={guardando} onClick={() => cerrarEdicion(v.id)}>Cancelar</Button>
                                                        </div>
                                                    </div>
                                                    {(errores.cantidad || errores.fecha || errores.general) && (
                                                        <p id="error-edicion" role="alert" className="mt-2 text-[13px] font-medium text-faltante">
                                                            {[errores.cantidad, errores.fecha, errores.general].filter(Boolean).join(' ')}
                                                        </p>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    }
                                    return (
                                        <tr key={v.id} className={cn(elegida && '[&>td]:bg-form-suave')}>
                                            <td>
                                                <Checkbox
                                                    aria-label={`Seleccionar ${nombre}`}
                                                    checked={elegida}
                                                    onCheckedChange={() => setMarcadas((p) => (elegida ? p.filter((id) => id !== v.id) : [...p, v.id]))}
                                                    className="relative block border-form-media bg-hoja after:absolute after:-inset-2.5"
                                                />
                                            </td>
                                            <td className="font-semibold">
                                                <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1">
                                                    {nombre}
                                                    {sinIngredientes.has(nombre) && <Marca tipo="aviso">Sin ingredientes</Marca>}
                                                </span>
                                            </td>
                                            <td className="num">{v.cantidad}</td>
                                            <td className="w-[1%] whitespace-nowrap">
                                                <div className="flex justify-end gap-1">
                                                    <Button variant="ghost" size="sm" className="max-sm:px-2" data-editar={v.id} aria-label={`Corregir ${nombre}`} onClick={() => editar(v)}>
                                                        <Pencil /> <span className="max-sm:hidden">Corregir</span>
                                                    </Button>
                                                    <Button variant="destructive-outline" size="sm" className="max-sm:px-2" data-eliminar={v.id} aria-label={`Eliminar ${nombre}`} onClick={() => borrar([v])}>
                                                        <Trash2 /> <span className="max-sm:hidden">Eliminar</span>
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    {elegidas.length > 0 && (
                        <div className="sticky bottom-0 z-[3] flex flex-wrap items-center gap-x-4 gap-y-2 border border-t-0 border-form bg-hoja px-4 py-3">
                            <Button variant="destructive" size="sm" onClick={() => borrar(elegidas)}>
                                <Trash2 /> Eliminar {plural(elegidas.length, 'seleccionada', 'seleccionadas')}
                            </Button>
                            <Button variant="secondary" size="sm" onClick={() => setMarcadas([])}>Quitar selección</Button>
                        </div>
                    )}
                </>
            )}
        </Pagina>
    );
};

export default VentasDia;
