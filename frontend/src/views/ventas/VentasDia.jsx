import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, FileText, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Aviso, Cargando, Combobox, Encabezado, Marca, Pagina } from '@/components/app';
import { createVenta, createVentas, deleteVenta, deleteVentas, getDiasVentas, getVentasDelDia, updateVenta } from '../../api/ventaApi';
import recetaApi from '../../api/recetaApi';
import { obtenerProductos } from '../../api/productoApi';
import { esFechaISO, formatDateEs, formatDateLocal, formatDiaSemana, sumarDias } from '../../utils/date';
import { useAvisoAlSalir, useCambiosSinGuardar } from '../../utils/cambiosSinGuardar';
import { rutaListaVentas } from '../../utils/periodoVentas';
import { fmtEntero } from '../../utils/numero';
import { motivoDe, normalizar, plural } from '../../utils/texto';
import { useToast } from '../../contexts/ToastContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { MarcaHoja } from './VentaList';

// Id de edición de una venta que todavía no existe.
const NUEVA = 'nueva';

// Se lanza al deshacer un borrado: el aviso sigue visible aunque se haya
// cambiado de pantalla, y el día abierto tiene que volver a cargarse.
const VENTAS_CAMBIADAS = 'ventas-cambiadas';

// Motivos por los que no se puede guardar una venta, por campo.
const erroresDeVenta = ({ receta, cantidad, fecha }, hoy) => {
    const errores = {};
    if (!receta) errores.receta = 'Elige la receta.';
    if (!/^\d{1,9}$/.test(String(cantidad).trim()) || Number(cantidad) < 1) {
        errores.cantidad = 'Escribe un número entero mayor que 0.';
    }
    if (!fecha) errores.fecha = 'Elige la fecha de la venta.';
    else if (fecha > hoy) errores.fecha = 'Esa fecha todavía no ha llegado.';
    return errores;
};

// Campos de una venta, para corregirla en su renglón o agregar una. `edicion` es
// { id, receta, cantidad, fecha }.
const FormVenta = ({ titulo, edicion, recetas, errores, guardando, hoy, cantidadRef, fechaRef, onCambiar, onGuardar, onCancelar }) => {
    const hayError = errores.receta || errores.cantidad || errores.fecha || errores.general;
    const describe = (e) => (e ? { 'aria-invalid': true, 'aria-describedby': 'error-edicion' } : {});
    // La receta de la venta puede haberse borrado o cambiado de nombre.
    const opciones = !edicion.receta || recetas.includes(edicion.receta) ? recetas : [edicion.receta, ...recetas];

    const tecla = (e) => {
        // La lista de recetas se pinta fuera, pero sus teclas llegan aquí.
        if (!e.currentTarget.contains(e.target)) return;
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); onGuardar(); }
        if (e.key === 'Escape') { e.preventDefault(); onCancelar(); }
    };

    return (
        <div role="group" aria-label={titulo} onKeyDown={tecla}>
            <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                <div className="flex min-w-[200px] flex-1 flex-col gap-1 max-sm:basis-full">
                    <label htmlFor="receta-edicion" className="etiqueta">Receta</label>
                    <Combobox
                        id="receta-edicion"
                        className="max-w-[420px]"
                        opciones={opciones.map((nombre) => ({ id: nombre, nombre }))}
                        value={edicion.receta}
                        onChange={(nombre) => onCambiar('receta', nombre)}
                        placeholder="Buscar receta…"
                        vacio="No hay ninguna receta con ese nombre."
                        invalid={!!errores.receta}
                        aria-describedby={errores.receta ? 'error-edicion' : undefined}
                    />
                </div>
                <label className="flex flex-col gap-1">
                    <span className="etiqueta">Cantidad</span>
                    <Input ref={cantidadRef} inputMode="numeric" autoComplete="off" value={edicion.cantidad} onChange={(e) => onCambiar('cantidad', e.target.value)} className="w-28 text-right" {...describe(errores.cantidad)} />
                </label>
                {edicion.id !== NUEVA && (
                    <label className="flex flex-col gap-1">
                        <span className="etiqueta">Día de la venta</span>
                        <Input ref={fechaRef} type="date" max={hoy} value={edicion.fecha} onChange={(e) => onCambiar('fecha', e.target.value)} className="w-[160px]" {...describe(errores.fecha)} />
                    </label>
                )}
                <div className="flex gap-2">
                    <Button disabled={guardando} onClick={onGuardar}><Check /> {edicion.id === NUEVA ? 'Agregar' : 'Guardar'}</Button>
                    <Button variant="secondary" disabled={guardando} onClick={onCancelar}>Cancelar</Button>
                </div>
            </div>
            {hayError && (
                <p id="error-edicion" role="alert" className="mt-2 text-[13px] font-medium text-faltante">
                    {[errores.receta, errores.cantidad, errores.fecha, errores.general].filter(Boolean).join(' ')}
                </p>
            )}
        </div>
    );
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
    const [edicion, setEdicion] = useState(null); // { id, receta, cantidad, fecha }
    const [recetas, setRecetas] = useState([]);
    const [productos, setProductos] = useState([]);
    const [producto, setProducto] = useState(''); // id del producto que filtra
    const [errores, setErrores] = useState({});
    const [guardando, setGuardando] = useState(false);
    // Resultado de la importación que trajo hasta aquí; se quita del historial
    // para que no reaparezca al volver o recargar.
    const [importadas, setImportadas] = useState(location.state?.importadas || null);
    const cantidadRef = useRef(null);
    const fechaRef = useRef(null);
    const buscarRef = useRef(null);
    const importadasRef = useRef(null);

    // Al llegar de importar, el foco va al resultado: así también se anuncia.
    useEffect(() => { importadasRef.current?.focus(); }, []);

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
    useEffect(() => {
        cargar();
        window.addEventListener(VENTAS_CAMBIADAS, cargar);
        return () => window.removeEventListener(VENTAS_CAMBIADAS, cargar);
    }, [cargar]);
    // Solo hacen falta para corregir, agregar o filtrar por producto: si
    // fallan, el resto funciona.
    useEffect(() => {
        recetaApi.obtenerTodos().then(({ data }) => setRecetas(data)).catch(console.error);
        obtenerProductos().then(({ data }) => setProductos(data)).catch(console.error);
    }, []);
    const nombresDeRecetas = useMemo(() => recetas.map((r) => r.nombre), [recetas]);
    // Productos de cada receta, por nombre: así se enlazan las ventas.
    const productosDe = useMemo(
        () => new Map(recetas.map((r) => [r.nombre, new Set(r.ingredientes.map((i) => i.producto_id))])),
        [recetas]
    );
    // Solo se ofrecen los productos que gasta alguna venta del día.
    const opcionesProducto = useMemo(() => {
        const usados = new Set((ventas || []).flatMap((v) => [...(productosDe.get(v.receta_nombre) || [])]));
        return productos.filter((p) => usados.has(p.id)).sort((a, b) => a.nombre.localeCompare(b.nombre));
    }, [ventas, productos, productosDe]);
    // Si tras un cambio ninguna venta gasta ya el producto elegido, no filtra.
    const filtroProducto = opcionesProducto.find((p) => p.id === producto);

    const original = ventas?.find((v) => v.id === edicion?.id);
    const editada = edicion?.id === NUEVA
        ? !!(edicion.receta || edicion.cantidad)
        : !!original && (edicion.receta !== original.receta_nombre
            || String(edicion.cantidad).trim() !== String(original.cantidad)
            || edicion.fecha !== original.fecha);
    const avisoDescartar = [
        edicion?.id === NUEVA
            ? 'No has terminado de agregar la venta. ¿Descartarla?'
            : `La venta de ${original?.receta_nombre} tiene cambios sin guardar. ¿Descartarlos?`,
        {
            detalle: edicion?.id === NUEVA ? 'No se guardará.' : 'La venta quedará como estaba.',
            confirmLabel: 'Descartar',
        },
    ];
    useCambiosSinGuardar(editada);
    useAvisoAlSalir(editada, ...avisoDescartar);

    const visibles = useMemo(() => {
        const q = normalizar(busqueda.trim());
        return (ventas || []).filter((v) => (!q || normalizar(v.receta_nombre).includes(q))
            && (!filtroProducto || productosDe.get(v.receta_nombre)?.has(filtroProducto.id)));
    }, [ventas, busqueda, filtroProducto, productosDe]);
    // Solo cuentan las marcadas que se ven: el borrado no alcanza las que
    // ocultan la búsqueda y el filtro.
    const elegidas = visibles.filter((v) => marcadas.includes(v.id));
    const sinIngredientes = new Set(resumen?.recetas_sin_ingredientes);

    const enfocar = (selector) => requestAnimationFrame(() => {
        (document.querySelector(selector) || buscarRef.current || document.querySelector('[data-agregar]'))?.focus();
    });

    const descartarEdicion = async () => !editada || confirmar(...avisoDescartar);

    const editar = async (venta) => {
        if (!(await descartarEdicion())) return;
        setErrores({});
        setEdicion({ id: venta.id, receta: venta.receta_nombre, cantidad: venta.cantidad, fecha: venta.fecha });
        requestAnimationFrame(() => { cantidadRef.current?.focus(); cantidadRef.current?.select(); });
    };

    const agregar = async () => {
        if (!(await descartarEdicion())) return;
        setErrores({});
        setEdicion({ id: NUEVA, receta: '', cantidad: '', fecha });
        enfocar('#receta-edicion');
    };

    const cerrarEdicion = (id) => {
        setEdicion(null);
        setErrores({});
        enfocar(id === NUEVA ? '[data-agregar]' : `[data-editar="${id}"]`);
    };

    const cambiar = (campo, valor) => {
        setEdicion((prev) => ({ ...prev, [campo]: valor }));
        setErrores({});
    };

    const guardar = async () => {
        const fallos = erroresDeVenta(edicion, hoy);
        setErrores(fallos);
        if (fallos.receta) { enfocar('#receta-edicion'); return; }
        if (fallos.cantidad || fallos.fecha) {
            (fallos.cantidad ? cantidadRef : fechaRef).current?.focus();
            return;
        }
        if (!editada) { cerrarEdicion(edicion.id); return; }
        setGuardando(true);
        try {
            // El campo da texto y el servidor solo acepta un número.
            const cantidad = Number(edicion.cantidad);
            const datos = { receta_nombre: edicion.receta, cantidad, fecha: edicion.fecha };
            const unidades = plural(cantidad, 'unidad', 'unidades');
            if (edicion.id === NUEVA) {
                await createVenta(datos);
                showToast(`Venta agregada: ${edicion.receta}, ${unidades}.`);
            } else {
                await updateVenta(edicion.id, datos);
                if (edicion.fecha === fecha) showToast(`${edicion.receta}: ${unidades}.`);
                else await avisarTraslado(edicion);
            }
            await cargar();
            cerrarEdicion(edicion.id);
        } catch (err) {
            console.error(err);
            setErrores({ general: `No se guardó el cambio. ${motivoDe(err)}` });
        } finally {
            setGuardando(false);
        }
    };

    // El otro día también cambia: si tenía hoja, puede haber quedado atrás.
    const avisarTraslado = async ({ receta, fecha: destino }) => {
        let atrasada = false;
        try {
            const { data } = await getDiasVentas(destino, destino);
            atrasada = data[0].hoja === 'desactualizada';
        } catch (err) {
            console.error(err);
        }
        showToast(
            `La venta de ${receta} pasó al ${formatDateEs(destino)}.${atrasada ? ' La hoja IPV de ese día quedó desactualizada.' : ''}`,
            atrasada ? 'warning' : 'success',
            { texto: 'Ver ese día', onClick: () => navigate(`/ventas/${destino}`) }
        );
    };

    const restaurar = async (lista) => {
        try {
            await createVentas(lista.map(({ receta_nombre, cantidad, fecha: f }) => ({ receta_nombre, cantidad, fecha: f })));
            showToast(lista.length === 1 ? `Venta de ${lista[0].receta_nombre} recuperada.` : `${lista.length} ventas recuperadas.`);
            window.dispatchEvent(new Event(VENTAS_CAMBIADAS));
        } catch (err) {
            console.error(err);
            showToast(`No se pudo recuperar lo eliminado. ${motivoDe(err)}`, 'danger', { texto: 'Reintentar', onClick: () => restaurar(lista) });
        }
    };

    const borrar = async (lista) => {
        const una = lista.length === 1 ? lista[0] : null;
        const unidades = lista.reduce((n, v) => n + v.cantidad, 0);
        const ok = await confirmar(
            una ? `¿Eliminar la venta de ${una.receta_nombre}?` : `¿Eliminar ${lista.length} ventas?`,
            { detalle: `Son ${plural(unidades, 'unidad', 'unidades')} del ${formatDateEs(fecha)}. Podrás deshacerlo durante unos segundos.` }
        );
        if (!ok) return;
        // El foco pasa al renglón que ocupa el sitio del borrado.
        const ids = lista.map((v) => v.id);
        const quedan = visibles.filter((v) => !ids.includes(v.id));
        const pos = Math.min(visibles.findIndex((v) => v.id === ids[0]), quedan.length - 1);
        try {
            await (una ? deleteVenta(una.id) : deleteVentas(ids));
            setMarcadas((prev) => prev.filter((id) => !ids.includes(id)));
            if (ids.includes(edicion?.id)) setEdicion(null);
            showToast(
                una ? `Venta de ${una.receta_nombre} eliminada.` : `${lista.length} ventas eliminadas.`,
                'success',
                { texto: 'Deshacer', onClick: () => restaurar(lista) }
            );
            await cargar();
            enfocar(quedan[pos] ? `[data-eliminar="${quedan[pos].id}"]` : '#sin-uso');
        } catch (err) {
            console.error(err);
            showToast(`No se eliminó nada. ${motivoDe(err)}`, 'danger');
        }
    };

    const irA = (dia) => navigate(`/ventas/${dia}`);

    const todas = visibles.length > 0 && elegidas.length === visibles.length;
    const vacio = ventas?.length === 0;
    const futuro = fecha > hoy;
    const formulario = (titulo) => (
        <FormVenta
            titulo={titulo}
            edicion={edicion}
            recetas={nombresDeRecetas}
            errores={errores}
            guardando={guardando}
            hoy={hoy}
            cantidadRef={cantidadRef}
            fechaRef={fechaRef}
            onCambiar={cambiar}
            onGuardar={guardar}
            onCancelar={() => cerrarEdicion(edicion.id)}
        />
    );

    // Margen al pie: los últimos renglones se pueden subir por encima de los
    // avisos flotantes, que si no taparían sus botones.
    return (
        <Pagina className="pb-28">
            <Encabezado
                titulo={`Ventas del ${formatDateEs(fecha)}`}
                junto={(
                    <span className="flex items-center gap-1">
                        <Button variant="ghost" size="icon-sm" className="text-form" onClick={() => irA(sumarDias(fecha, -1))} title="Día anterior" aria-label={`Día anterior: ${formatDiaSemana(sumarDias(fecha, -1))}`}>
                            <ChevronLeft />
                        </Button>
                        <Button variant="ghost" size="icon-sm" className="text-form" disabled={fecha >= hoy} onClick={() => irA(sumarDias(fecha, 1))} title="Día siguiente" aria-label={`Día siguiente: ${formatDiaSemana(sumarDias(fecha, 1))}`}>
                            <ChevronRight />
                        </Button>
                    </span>
                )}
                migas={<><Link to={rutaListaVentas()} className="hover:text-form hover:underline">Ventas</Link><span aria-hidden="true"> / </span><span className="inline-block first-letter:uppercase">{formatDiaSemana(fecha)}</span></>}
            >
                {!futuro && (
                    <Button asChild variant={vacio ? 'default' : 'secondary'}>
                        <Link to={`/ventas/importar?fecha=${fecha}`}><Upload /> {vacio ? 'Importar ventas' : 'Importar otro archivo'}</Link>
                    </Button>
                )}
                {(!vacio || (resumen && resumen.hoja !== 'sin_hoja')) && (
                    <Button asChild variant="outline">
                        <Link to={`/ipv/registro/${fecha}`}><FileText /> Abrir hoja IPV</Link>
                    </Button>
                )}
            </Encabezado>

            {importadas && (
                <div ref={importadasRef} tabIndex={-1} className="outline-none"><Aviso tipo="exito" onClose={() => setImportadas(null)}>
                    Se importaron <strong>{plural(importadas.ventas, 'venta', 'ventas')} del {formatDateEs(fecha)}</strong>{' '}
                    ({plural(importadas.unidades, 'unidad', 'unidades')}).
                    {importadas.nuevas > 0 && ` Se ${importadas.nuevas === 1 ? 'creó 1 receta nueva' : `crearon ${importadas.nuevas} recetas nuevas`}.`}
                </Aviso></div>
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
                    <Link to="/recetas?filter=sin_ingredientes" className="font-semibold text-form underline underline-offset-2">{sinIngredientes.size === 1 ? 'Ponerle ingredientes' : 'Ponerles ingredientes'}</Link>
                </Aviso>
            )}

            {!ventas && !error && <Cargando texto="Cargando las ventas…" />}
            {edicion?.id === NUEVA && (
                <div className="hoja mb-4 px-4 py-4">{formulario('Agregar una venta')}</div>
            )}
            {vacio && edicion?.id !== NUEVA && (
                <div className="hoja px-5 py-10 text-center">
                    {futuro ? (
                        <p className="font-semibold">Ese día todavía no ha llegado.</p>
                    ) : (
                        <>
                            <p className="font-semibold">Este día no tiene ventas.</p>
                            <p className="mt-1 text-tinta-2">Importa su Excel para que la hoja IPV pueda calcular el consumo.</p>
                            <Button variant="link" data-agregar className="mt-3" onClick={agregar}>Agregar una venta a mano</Button>
                        </>
                    )}
                </div>
            )}
            {ventas && !vacio && (
                <>
                    <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-3">
                        <p>
                            <strong>{plural(ventas.length, 'venta', 'ventas')}</strong> · <strong>{plural(resumen.unidades, 'unidad', 'unidades')}</strong>
                        </p>
                        <p className="flex items-center gap-2">Hoja IPV: <MarcaHoja hoja={resumen.hoja} ventas={ventas.length} /></p>
                        <Button variant="secondary" data-agregar className="ml-auto max-sm:ml-0" disabled={edicion?.id === NUEVA} onClick={agregar}>
                            <Plus /> Agregar venta
                        </Button>
                        <Combobox
                            className="w-full sm:w-64"
                            aria-label="Filtrar por producto"
                            placeholder="Filtrar por producto…"
                            vacio="Ninguna venta de este día gasta ese producto."
                            opciones={opcionesProducto}
                            value={producto}
                            onChange={setProducto}
                            limpiable
                        />
                        <div className="relative w-full sm:w-72">
                            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-form-media" aria-hidden="true" />
                            <Input ref={buscarRef} type="search" className="pl-9" placeholder="Buscar receta" aria-label="Buscar receta en este día" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
                        </div>
                    </div>
                    <div className="hoja">
                        <table className="tabla tabla-pagina max-[380px]:[&_:is(td,th)]:px-1">
                            <thead>
                                <tr>
                                    <th scope="col" className="w-10">
                                        <Checkbox
                                            aria-label="Seleccionar todas las ventas que se ven"
                                            checked={todas || (elegidas.length > 0 ? 'indeterminate' : false)}
                                            onCheckedChange={(v) => setMarcadas(v === true ? visibles.map((x) => x.id) : [])}
                                            className="relative block border-form-media bg-hoja after:absolute after:-inset-2.5"
                                        />
                                    </th>
                                    <th scope="col">Receta</th>
                                    <th scope="col" className="num"><span className="max-[380px]:hidden">Cantidad</span><abbr title="Cantidad" className="no-underline min-[380px]:hidden">Cant.</abbr></th>
                                    <th scope="col"><span className="sr-only">Acciones</span></th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibles.length === 0 ? (
                                    <tr>
                                        <td colSpan="4" className="vacio">
                                            {filtroProducto
                                                ? `Ninguna venta de este día con ${filtroProducto.nombre} contiene «${busqueda.trim()}».`
                                                : `Ninguna venta de este día contiene «${busqueda.trim()}».`}{' '}
                                            <Button variant="link" onClick={() => { setBusqueda(''); buscarRef.current?.focus(); }}>Borrar búsqueda</Button>
                                        </td>
                                    </tr>
                                ) : visibles.map((v) => {
                                    const nombre = v.receta_nombre;
                                    // La misma receta puede salir dos veces en un día.
                                    const cual = `${nombre}, ${plural(v.cantidad, 'unidad', 'unidades')}`;
                                    const elegida = marcadas.includes(v.id);
                                    if (edicion?.id === v.id) {
                                        return (
                                            <tr key={v.id} className="[&>td]:bg-aviso-suave">
                                                <td colSpan="4" className="py-2.5">{formulario(`Corregir la venta de ${nombre}`)}</td>
                                            </tr>
                                        );
                                    }
                                    return (
                                        <tr key={v.id} className={cn(elegida && '[&>td]:bg-form-suave')}>
                                            <td>
                                                <Checkbox
                                                    aria-label={`Seleccionar ${cual}`}
                                                    checked={elegida}
                                                    onCheckedChange={() => setMarcadas((p) => (elegida ? p.filter((id) => id !== v.id) : [...p, v.id]))}
                                                    className="relative block border-form-media bg-hoja after:absolute after:-inset-2.5"
                                                />
                                            </td>
                                            <td className="font-semibold wrap-anywhere">
                                                <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1">
                                                    {nombre}
                                                    {sinIngredientes.has(nombre) && <Marca tipo="aviso" className="wrap-normal max-[380px]:h-auto max-[380px]:px-1 max-[380px]:whitespace-normal">Sin ingredientes</Marca>}
                                                </span>
                                            </td>
                                            <td className="num">{fmtEntero(v.cantidad)}</td>
                                            <td className="w-[1%] whitespace-nowrap">
                                                <div className="flex justify-end gap-1">
                                                    <Button variant="ghost" size="sm" className="max-sm:px-2" data-editar={v.id} aria-label={`Corregir ${cual}`} onClick={() => editar(v)}>
                                                        <Pencil /> <span className="max-sm:hidden">Corregir</span>
                                                    </Button>
                                                    <Button variant="destructive-outline" size="sm" className="max-sm:px-2" data-eliminar={v.id} aria-label={`Eliminar ${cual}`} onClick={() => borrar([v])}>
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
