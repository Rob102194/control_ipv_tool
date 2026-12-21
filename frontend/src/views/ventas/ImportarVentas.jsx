import React, { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, FileSearch } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Aviso, BotonAccion, Campo, Encabezado, Pagina, Selector, Subtitulo } from '@/components/app';
import { descargarEjemploVentas, importVentas, revisarVentas } from '../../api/ventaApi';
import recetaApi from '../../api/recetaApi';
import { esFechaISO, formatDateLocal, formatDiaSemana } from '../../utils/date';
import { useAvisoAlSalir, useCambiosSinGuardar } from '../../utils/cambiosSinGuardar';
import { rutaListaVentas } from '../../utils/periodoVentas';
import { fmtEntero } from '../../utils/numero';
import { motivoDe, plural } from '../../utils/texto';
import { useToast } from '../../contexts/ToastContext';

// Valores del selector de cada nombre sin receta: '' (sin decidir), CREAR,
// OMITIR o 'r:<receta>'.
const CREAR = 'crear';
const OMITIR = 'omitir';
const usar = (receta) => `r:${receta}`;

// Un nombre casi igual a una receta casi siempre es una errata, pero «RON 7
// AÑOS» y «RON 15 AÑOS» también se parecen: ahí decide la persona. Igual con lo
// que parece la fila de totales del Excel.
const eleccionInicial = (n) => {
    if (n.igual) return usar(n.igual);
    return n.parecidas.length || n.es_total ? '' : CREAR;
};

// Importar las ventas de un día, en dos pasos: elegir archivo y fecha, y
// revisar qué va a pasar. Nada se escribe hasta confirmar la revisión.
const ImportarVentas = () => {
    const navigate = useNavigate();
    const showToast = useToast();
    const hoy = formatDateLocal(new Date());
    const [searchParams] = useSearchParams();
    const [file, setFile] = useState(null);
    const [fecha, setFecha] = useState(() => {
        const f = searchParams.get('fecha');
        return esFechaISO(f) ? f : '';
    });
    const [ocupado, setOcupado] = useState('');
    const [error, setError] = useState('');
    const [faltan, setFaltan] = useState({});
    const [revision, setRevision] = useState(null);
    const [recetas, setRecetas] = useState([]);
    const [elecciones, setElecciones] = useState({});
    const [siExisten, setSiExisten] = useState('');
    const archivoRef = useRef(null);
    const fechaRef = useRef(null);
    const tituloRef = useRef(null);
    const errorRef = useRef(null);

    useCambiosSinGuardar(!!file);
    const permitirSalir = useAvisoAlSalir(
        !!revision,
        'Todavía no has importado estas ventas. ¿Salir de todas formas?',
        { detalle: 'Se perderá la revisión y tendrás que elegir el archivo otra vez.', confirmLabel: 'Salir sin importar' }
    );

    const descartarRevision = () => {
        setRevision(null);
        setError('');
        setFaltan({});
    };

    // El navegador no avisa si se elige otra vez el mismo archivo (p. ej. tras
    // corregirlo en Excel): se vacía el campo al abrir el selector.
    const vaciarArchivo = () => {
        setFile(null);
        descartarRevision();
        if (archivoRef.current) archivoRef.current.value = '';
    };

    const mostrarError = (texto) => {
        setError(texto);
        requestAnimationFrame(() => errorRef.current?.scrollIntoView({ block: 'center' }));
    };

    const revisar = async (e) => {
        e.preventDefault();
        const f = {};
        if (!file) f.archivo = 'Elige el archivo de Excel.';
        if (!fecha) f.fecha = 'Elige la fecha de las ventas.';
        else if (fecha > hoy) f.fecha = 'Esa fecha todavía no ha llegado.';
        setFaltan(f);
        if (f.archivo || f.fecha) {
            (f.archivo ? archivoRef : fechaRef).current?.focus();
            return;
        }
        setOcupado('revisar');
        setError('');
        try {
            const [{ data }, { data: todas }] = await Promise.all([revisarVentas(file, fecha), recetaApi.obtenerTodos()]);
            // Primero lo que necesita una decisión.
            const peso = (n) => (n.igual ? 1 : n.parecidas.length || n.es_total ? 0 : 2);
            data.sin_receta.sort((a, b) => peso(a) - peso(b));
            setRevision(data);
            setRecetas(todas.map((r) => r.nombre));
            setElecciones(Object.fromEntries(data.sin_receta.map((n) => [n.nombre, eleccionInicial(n)])));
            setSiExisten('');
            requestAnimationFrame(() => tituloRef.current?.focus());
        } catch (err) {
            console.error(err);
            const motivo = motivoDe(err);
            mostrarError(motivo.startsWith('Corrige') ? `No se importó nada. ${motivo}` : motivo);
        } finally {
            setOcupado('');
        }
    };

    const sinDecidir = revision ? revision.sin_receta.filter((n) => !elecciones[n.nombre]) : [];
    const aCrear = revision ? revision.sin_receta.filter((n) => elecciones[n.nombre] === CREAR) : [];
    const omitidas = revision ? revision.sin_receta.filter((n) => elecciones[n.nombre] === OMITIR) : [];
    const suma = (lista, campo) => lista.reduce((n, x) => n + x[campo], 0);
    const aImportar = revision ? revision.ventas - suma(omitidas, 'filas') : 0;
    const faltaModo = revision?.existentes > 0 && !siExisten;

    const importar = async () => {
        if (faltaModo || sinDecidir.length) {
            setFaltan({ modo: faltaModo, nombres: sinDecidir.length > 0 });
            const id = faltaModo ? 'modo-reemplazar' : `eleccion-${revision.sin_receta.indexOf(sinDecidir[0])}`;
            document.getElementById(id)?.focus();
            return;
        }
        setOcupado('importar');
        setError('');
        try {
            const equivalencias = Object.fromEntries(
                Object.entries(elecciones).filter(([, v]) => v.startsWith('r:')).map(([n, v]) => [n, v.slice(2)])
            );
            const { data } = await importVentas(file, fecha, siExisten, equivalencias, omitidas.map((n) => n.nombre));
            permitirSalir();
            // Sin volver atrás a un formulario ya usado.
            navigate(`/ventas/${fecha}`, {
                replace: true,
                state: {
                    importadas: {
                        ventas: data.ventas.length,
                        unidades: data.ventas.reduce((n, v) => n + v.cantidad, 0),
                        nuevas: data.nuevas_recetas.length,
                    },
                },
            });
        } catch (err) {
            console.error(err);
            setOcupado('');
            if (err.response?.data?.ventas_existentes) {
                // Alguien registró ventas de ese día después de revisar.
                setRevision(null);
                mostrarError('Mientras revisabas, ese día recibió otras ventas. No se importó nada: revisa el archivo otra vez.');
                return;
            }
            mostrarError(`No se importó nada. ${motivoDe(err)}`);
        }
    };

    const descargarEjemplo = async () => {
        try {
            const { data } = await descargarEjemploVentas();
            const url = window.URL.createObjectURL(new Blob([data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', 'ventas_ejemplo.xlsx');
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            console.error(err);
            showToast('No se pudo descargar el ejemplo. Inténtalo de nuevo.', 'danger');
        }
    };

    return (
        <Pagina ancho="max-w-[880px]">
            <Encabezado
                titulo="Importar ventas"
                descripcion="Elige el Excel y el día. Antes de guardar nada verás qué se va a importar."
                migas={<><Link to={rutaListaVentas()} className="hover:text-form hover:underline">Ventas</Link><span aria-hidden="true"> / </span>Importar</>}
            />

            <form className="hoja px-5 py-5 sm:px-6" onSubmit={revisar} noValidate>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
                    <Campo
                        etiqueta="Archivo Excel"
                        error={faltan.archivo}
                        ayuda={(
                            <>
                                La primera fila lleva los títulos «Nombre» y «Cantidad»; debajo, una receta por fila con sus unidades enteras.{' '}
                                <Button variant="link" className="text-[13px]" onClick={descargarEjemplo}>Descargar un ejemplo</Button>
                            </>
                        )}
                    >
                        {({ id, invalid }) => (
                            <Input
                                id={id}
                                ref={archivoRef}
                                type="file"
                                accept=".xlsx"
                                aria-invalid={invalid || undefined}
                                disabled={!!ocupado}
                                onClick={vaciarArchivo}
                                onChange={(e) => { setFile(e.target.files[0] || null); descartarRevision(); }}
                                className="cursor-pointer pt-1.5 file:mr-3 file:h-6 file:border file:border-form file:bg-hoja file:px-2 file:text-[13px] file:font-semibold file:text-form"
                            />
                        )}
                    </Campo>
                    <Campo etiqueta="Fecha de las ventas" error={faltan.fecha}>
                        {({ id, invalid }) => (
                            <Input
                                id={id}
                                ref={fechaRef}
                                type="date"
                                max={hoy}
                                value={fecha}
                                aria-invalid={invalid || undefined}
                                disabled={!!ocupado}
                                onChange={(e) => { setFecha(e.target.value); descartarRevision(); }}
                            />
                        )}
                    </Campo>
                </div>
                {error && (
                    <div ref={errorRef}><Aviso className="mt-4 mb-0 whitespace-pre-line">{error}</Aviso></div>
                )}
                {!revision && (
                    <div className="mt-5 border-t border-regla pt-4">
                        <BotonAccion type="submit" ocupado={ocupado === 'revisar'} icono={<FileSearch />} textoOcupado="Leyendo el archivo…">
                            Revisar archivo
                        </BotonAccion>
                    </div>
                )}
            </form>

            {revision && (
                <section className="hoja mt-6 [&_input]:scroll-mb-28 [&_select]:scroll-mb-28" aria-labelledby="titulo-revision">
                    <div className="px-5 py-5 sm:px-6">
                        <h2 id="titulo-revision" ref={tituloRef} tabIndex={-1} className="text-[17px] font-bold outline-none">
                            Revisa antes de importar
                        </h2>
                        <p className="mt-1">
                            <strong>{plural(revision.ventas, 'venta', 'ventas')}</strong> del <strong>{formatDiaSemana(fecha)}</strong>,{' '}
                            {plural(revision.unidades, 'unidad', 'unidades')} en total. Compáralo con tu Excel.
                        </p>
                        {revision.igual_a && (
                            <Aviso tipo="aviso" className="mt-4 mb-0">
                                <strong>El {formatDiaSemana(revision.igual_a)} ya tiene estas mismas ventas.</strong>{' '}
                                Comprueba que elegiste el archivo y la fecha correctos.
                            </Aviso>
                        )}
                        {revision.sin_nombre.length > 0 && (
                            <Aviso tipo="aviso" className="mt-4 mb-0">
                                <strong>{plural(revision.sin_nombre.length, 'fila sin nombre no se importará', 'filas sin nombre no se importarán')}:</strong>{' '}
                                {revision.sin_nombre.slice(0, 5).map((x) => `fila ${x.fila} (cantidad ${x.cantidad})`).join(', ')}
                                {revision.sin_nombre.length > 5 && ` y ${revision.sin_nombre.length - 5} más`}.
                                {' '}Si es una venta, ponle el nombre en el Excel y vuelve a elegirlo.
                            </Aviso>
                        )}
                        {revision.con_hoja && (
                            <p className="mt-3 max-w-[70ch]">
                                Ese día ya tiene su hoja IPV guardada. Después de importar, ábrela para actualizar el consumo.
                            </p>
                        )}

                        {revision.existentes > 0 && (
                            <fieldset className="mt-5 border-t border-regla pt-4">
                                <legend className="float-left mb-1 w-full text-[15px] font-bold">
                                    Ese día ya tiene {plural(revision.existentes, 'venta registrada', 'ventas registradas')}
                                </legend>
                                {revision.repetidas > 0 && (
                                    <p className="clear-left mb-2">
                                        {revision.repetidas === revision.ventas
                                            ? 'Todas las ventas de este archivo ya están registradas: si las agregas, quedarán duplicadas.'
                                            : `${plural(revision.repetidas, 'venta del archivo ya está registrada', 'ventas del archivo ya están registradas')} con la misma cantidad.`}
                                    </p>
                                )}
                                <div className="clear-left flex flex-col">
                                    {[
                                        ['reemplazar', 'Reemplazar', `${revision.existentes === 1 ? 'Borra la venta' : `Borra las ${fmtEntero(revision.existentes)} ventas`} de ese día y deja solo lo del archivo.`],
                                        ['agregar', 'Agregar', `Conserva lo que hay: el día quedará con ${plural(revision.existentes + aImportar, 'venta', 'ventas')}.`],
                                    ].map(([valor, titulo, texto]) => (
                                        <label key={valor} className="flex cursor-pointer items-start gap-3 py-1.5">
                                            <input
                                                id={`modo-${valor}`}
                                                type="radio"
                                                name="si-existen"
                                                value={valor}
                                                checked={siExisten === valor}
                                                aria-describedby={faltan.modo ? 'error-modo' : undefined}
                                                onChange={() => { setSiExisten(valor); setFaltan((f) => ({ ...f, modo: false })); }}
                                                className="mt-0.5 size-4 shrink-0 accent-form"
                                            />
                                            <span><strong>{titulo}.</strong> {texto}</span>
                                        </label>
                                    ))}
                                </div>
                                {faltan.modo && <p id="error-modo" role="alert" className="mt-1 text-[13px] font-medium text-faltante">Elige qué hacer con las ventas que ya hay.</p>}
                            </fieldset>
                        )}

                        {revision.sin_receta.length > 0 && (
                            <div className="mt-5 border-t border-regla pt-4">
                                <Subtitulo>
                                    {plural(revision.sin_receta.length, 'nombre no coincide', 'nombres no coinciden')} con ninguna receta
                                </Subtitulo>
                                <p className="mt-1 max-w-[70ch]">
                                    Si es una receta que ya tienes, elígela. Si es nueva, se creará sin ingredientes y
                                    no descontará nada del inventario hasta que se los pongas.
                                </p>
                            </div>
                        )}
                    </div>

                    {revision.sin_receta.length > 0 && (
                        <table className="tabla tabla-pagina border-t border-form sm:[&_:is(td,th):first-child]:pl-6 sm:[&_:is(td,th):last-child]:pr-6">
                            <thead>
                                <tr>
                                    <th scope="col">Nombre en el Excel</th>
                                    <th scope="col" className="num max-sm:hidden">Unidades</th>
                                    <th scope="col">Qué receta es</th>
                                </tr>
                            </thead>
                            <tbody>
                                {revision.sin_receta.map((n, i) => {
                                    const pendiente = faltan.nombres && !elecciones[n.nombre];
                                    const sugeridas = [n.igual, ...n.parecidas].filter(Boolean);
                                    return (
                                        <tr key={n.nombre}>
                                            <td className="py-1.5 font-semibold wrap-anywhere">{n.nombre}</td>
                                            <td className="num max-sm:hidden">{fmtEntero(n.unidades)}</td>
                                            <td className="w-[60%] py-1.5 sm:w-[46%]">
                                                <Selector
                                                    id={`eleccion-${i}`}
                                                    aria-label={`Receta para ${n.nombre}`}
                                                    invalid={pendiente}
                                                    aria-describedby={pendiente ? `error-eleccion-${i}` : undefined}
                                                    value={elecciones[n.nombre]}
                                                    onChange={(e) => setElecciones((prev) => ({ ...prev, [n.nombre]: e.target.value }))}
                                                >
                                                    {!elecciones[n.nombre] && <option value="">{n.es_total ? 'Parece un total: elige…' : 'Elige cuál es…'}</option>}
                                                    {sugeridas.length > 0 && (
                                                        <optgroup label="Se parece a">
                                                            {sugeridas.map((r) => <option key={r} value={usar(r)}>{r}</option>)}
                                                        </optgroup>
                                                    )}
                                                    <option value={CREAR}>Crear receta nueva</option>
                                                    <option value={OMITIR}>No importar</option>
                                                    {recetas.length > sugeridas.length && (
                                                        <optgroup label="Otras recetas">
                                                            {recetas.filter((r) => !sugeridas.includes(r)).map((r) => <option key={r} value={usar(r)}>{r}</option>)}
                                                        </optgroup>
                                                    )}
                                                </Selector>
                                                {pendiente && <p id={`error-eleccion-${i}`} className="mt-1 text-[13px] font-medium text-faltante">Elige una receta, crea una nueva o no la importes.</p>}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}

                    <div className="z-[3] flex sm:sticky sm:bottom-0 flex-wrap items-center gap-x-4 gap-y-2 border-t border-form bg-hoja px-5 py-4 sm:px-6">
                        <BotonAccion ocupado={ocupado === 'importar'} icono={<Check />} textoOcupado="Importando…" onClick={importar}>
                            {siExisten === 'reemplazar' ? `Borrar ${fmtEntero(revision.existentes)} e importar` : 'Importar'} {plural(aImportar, 'venta', 'ventas')}
                        </BotonAccion>
                        <Button variant="secondary" disabled={!!ocupado} onClick={() => { vaciarArchivo(); archivoRef.current?.focus(); }}>
                            Elegir otro archivo
                        </Button>
                        <p className="text-[13px] text-tinta-2" aria-live="polite">
                            {sinDecidir.length > 0
                                ? `${sinDecidir.length === 1 ? 'Falta' : 'Faltan'} ${plural(sinDecidir.length, 'nombre', 'nombres')} por decidir.`
                                : aCrear.length > 0 ? `Se ${aCrear.length === 1 ? 'creará 1 receta' : `crearán ${aCrear.length} recetas`} sin ingredientes.` : ''}
                        </p>
                    </div>
                </section>
            )}
        </Pagina>
    );
};

export default ImportarVentas;
