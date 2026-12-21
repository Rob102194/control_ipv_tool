import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Aviso, Campo, Cargando, Encabezado, Marca, Pagina } from '@/components/app';
import { getDiasVentas } from '../../api/ventaApi';
import { esFechaISO, formatDateEs, formatDateLocal, formatDiaCorto, formatDiaSemana, sumarDias } from '../../utils/date';
import { recordarPeriodo } from '../../utils/periodoVentas';
import { fmtEntero } from '../../utils/numero';
import { motivoDe } from '../../utils/texto';

const DIAS = 30;

// Estado de la hoja IPV frente a las ventas del día.
export const MarcaHoja = ({ hoja, ventas }) => {
    if (hoja === 'desactualizada') return <Marca tipo="aviso">Desactualizada</Marca>;
    if (hoja === 'al_dia') return <Marca tipo="exito">Al día</Marca>;
    return ventas > 0 ? <Marca>Sin hoja</Marca> : null;
};

// Fecha final del periodo. Mientras se teclea no se aplica: cada tecla ya da una
// fecha completa (06/12/0002…) y la lista saltaría a ella. Se aplica con Enter o
// al salir del campo; al elegir en el calendario, al momento.
const CampoHasta = ({ id, hoy, hasta, onCambiar }) => {
    const [texto, setTexto] = useState(hasta);
    const tecleando = useRef(false);
    useEffect(() => { setTexto(hasta); }, [hasta]);

    const aplicar = (valor) => {
        tecleando.current = false;
        if (!esFechaISO(valor)) { setTexto(hasta); return; }
        const fecha = valor > hoy ? hoy : valor;
        setTexto(fecha);
        if (fecha !== hasta) onCambiar(fecha);
    };

    return (
        <Input
            id={id}
            type="date"
            className="w-[170px]"
            max={hoy}
            value={texto}
            onPointerDown={() => { tecleando.current = false; }}
            onKeyDown={(e) => {
                if (e.key === 'Enter') aplicar(texto);
                else if (e.key !== 'Tab') tecleando.current = true;
            }}
            onChange={(e) => {
                setTexto(e.target.value);
                if (!tecleando.current) aplicar(e.target.value);
            }}
            onBlur={() => aplicar(texto)}
        />
    );
};

// Ventas por día: qué días están importados, cuáles faltan y si su hoja IPV
// sigue cuadrando con ellas. El detalle de cada día está en VentasDia.
const VentaList = () => {
    const hoy = formatDateLocal(new Date());
    const [searchParams, setSearchParams] = useSearchParams();
    const pedida = searchParams.get('hasta');
    const hasta = esFechaISO(pedida) && pedida < hoy ? pedida : hoy;
    const desde = sumarDias(hasta, 1 - DIAS);

    // Los días se guardan con su periodo: al cambiarlo no se enseñan los de
    // antes bajo el título nuevo.
    const [carga, setCarga] = useState({ hasta: null, dias: null });
    const dias = carga.hasta === hasta ? carga.dias : null;
    const [error, setError] = useState('');

    const cargar = useCallback(async (vigente = () => true) => {
        setError('');
        try {
            const { data } = await getDiasVentas(desde, hasta);
            if (vigente()) setCarga({ hasta, dias: data });
        } catch (err) {
            console.error(err);
            if (vigente()) setError(`No se pudieron cargar las ventas. ${motivoDe(err)}`);
        }
    }, [desde, hasta]);

    useEffect(() => {
        let activo = true;
        cargar(() => activo);
        return () => { activo = false; };
    }, [cargar]);

    useEffect(() => { recordarPeriodo(hasta === hoy ? '' : hasta); }, [hasta, hoy]);

    const irHasta = (fecha) => {
        setSearchParams(fecha < hoy ? { hasta: fecha } : {}, { replace: true });
    };

    const importados = (dias || []).filter((d) => d.ventas > 0).map((d) => d.fecha);
    const vacio = dias && importados.length === 0;
    // Un día sin ventas entre dos importados suele ser un olvido; los de los
    // extremos, simplemente días que aún no tocan.
    const esHueco = (f) => importados.length > 1 && f < importados[0] && f > importados[importados.length - 1];

    return (
        <Pagina>
            <Encabezado titulo="Ventas" descripcion="Qué días están importados y si su hoja IPV sigue cuadrando. Abre un día para ver o corregir sus ventas.">
                <Button asChild>
                    <Link to="/ventas/importar"><Upload /> Importar ventas</Link>
                </Button>
            </Encabezado>

            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon-sm" className="text-form" aria-label={`${DIAS} días anteriores`} title={`${DIAS} días anteriores`} onClick={() => irHasta(sumarDias(hasta, -DIAS))}>
                        <ChevronLeft />
                    </Button>
                    <Button variant="ghost" size="icon-sm" className="text-form" aria-label={`${DIAS} días siguientes`} title={`${DIAS} días siguientes`} disabled={hasta === hoy} onClick={() => irHasta(sumarDias(hasta, DIAS))}>
                        <ChevronRight />
                    </Button>
                    {hasta !== hoy && (
                        <Button variant="secondary" size="sm" onClick={() => irHasta(hoy)}>Hoy</Button>
                    )}
                    <h2 className="ml-1 text-[15px] font-bold" aria-live="polite">
                        {hasta === hoy ? `Últimos ${DIAS} días` : `Del ${formatDateEs(desde)} al ${formatDateEs(hasta)}`}
                    </h2>
                </div>
                <Campo etiqueta="Ver hasta el día">
                    {({ id }) => (
                        <CampoHasta id={id} hoy={hoy} hasta={hasta} onCambiar={irHasta} />
                    )}
                </Campo>
            </div>

            {error && (
                <Aviso>
                    {error}{' '}
                    <Button variant="link" onClick={() => cargar()}>Reintentar</Button>
                </Aviso>
            )}
            {!dias && !error && <Cargando texto="Cargando los días…" />}
            {vacio && (
                <Aviso tipo="info">
                    No hay ventas importadas en estos {DIAS} días.
                    {hasta === hoy && ' Importa el Excel de un día: solo necesita dos columnas, «Nombre» y «Cantidad».'}
                </Aviso>
            )}
            {dias && (
                <div className="hoja">
                    <table className="tabla tabla-pagina max-[380px]:[&_:is(td,th)]:px-1">
                        <thead>
                            <tr>
                                <th scope="col">Día</th>
                                <th scope="col" className="num">Ventas</th>
                                <th scope="col" className="num max-sm:hidden">Unidades</th>
                                <th scope="col">Hoja IPV</th>
                                <th scope="col"><span className="sr-only">Acción</span></th>
                            </tr>
                        </thead>
                        <tbody>
                            {dias.map((d) => {
                                const nombre = formatDiaSemana(d.fecha);
                                const conVentas = d.ventas > 0;
                                // Sin ventas pero con la hoja atrás: también hay algo que ver.
                                const seAbre = conVentas || d.hoja === 'desactualizada';
                                const hueco = !conVentas && esHueco(d.fecha);
                                const sinIngredientes = d.recetas_sin_ingredientes.length;
                                return (
                                    <tr key={d.fecha}>
                                        <td className={conVentas ? 'font-semibold' : hueco ? '' : 'text-tinta-2'}>
                                            <span className="inline-block first-letter:uppercase max-sm:hidden">{nombre}</span>
                                            <span className="inline-block whitespace-nowrap first-letter:uppercase sm:hidden max-[340px]:whitespace-normal">{formatDiaCorto(d.fecha)}</span>
                                            {d.fecha === hoy && <span className="font-normal text-tinta-2"> (hoy)</span>}
                                        </td>
                                        <td className="num">{conVentas ? fmtEntero(d.ventas) : hueco ? (
                                            <Marca><span className="max-sm:hidden">Sin ventas</span><span className="sm:hidden">Falta</span></Marca>
                                        ) : <span className="text-tinta-2 max-sm:sr-only">Sin ventas</span>}</td>
                                        <td className="num max-sm:hidden">{conVentas && fmtEntero(d.unidades)}</td>
                                        <td>
                                            <span className="inline-flex flex-wrap items-center gap-x-3 py-1">
                                                <MarcaHoja hoja={d.hoja} ventas={d.ventas} />
                                                {sinIngredientes > 0 && (
                                                    <span className="text-[12.5px] text-aviso max-[380px]:text-[11px]" title="Recetas vendidas que no descuentan nada del inventario">
                                                        {sinIngredientes} sin ingredientes
                                                    </span>
                                                )}
                                            </span>
                                        </td>
                                        <td className="w-[1%] text-right whitespace-nowrap">
                                            <Button asChild variant="link" className="h-8 min-w-11 justify-end max-sm:h-11 max-sm:text-[13px]">
                                                {seAbre ? (
                                                    <Link to={`/ventas/${d.fecha}`} aria-label={`Ver el ${nombre}`}>
                                                        <span>Ver</span> <ChevronRight className="max-sm:hidden" />
                                                    </Link>
                                                ) : (
                                                    <Link to={`/ventas/importar?fecha=${d.fecha}`} aria-label={`Importar ventas del ${nombre}`}>Importar</Link>
                                                )}
                                            </Button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </Pagina>
    );
};

export default VentaList;
