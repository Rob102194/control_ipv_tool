import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Aviso, Campo, Cargando, Encabezado, Marca, Pagina } from '@/components/app';
import { getDiasVentas } from '../../api/ventaApi';
import { esFechaISO, formatDateEs, formatDateLocal, formatDiaCorto, formatDiaSemana, sumarDias } from '../../utils/date';
import { motivoDe } from '../../utils/texto';

const DIAS = 30;

// Estado de la hoja IPV frente a las ventas del día.
export const MarcaHoja = ({ hoja, ventas }) => {
    if (hoja === 'desactualizada') return <Marca tipo="aviso">Desactualizada</Marca>;
    if (hoja === 'al_dia') return <Marca tipo="exito">Al día</Marca>;
    return ventas > 0 ? <Marca>Sin hoja</Marca> : <span className="text-tinta-2">—</span>;
};

// Ventas por día: qué días están importados, cuáles faltan y si su hoja IPV
// sigue cuadrando con ellas. El detalle de cada día está en VentasDia.
const VentaList = () => {
    const hoy = formatDateLocal(new Date());
    const [searchParams, setSearchParams] = useSearchParams();
    const pedida = searchParams.get('hasta');
    const hasta = esFechaISO(pedida) && pedida < hoy ? pedida : hoy;
    const desde = sumarDias(hasta, 1 - DIAS);

    const [dias, setDias] = useState(null);
    const [error, setError] = useState('');

    const cargar = useCallback(async (vigente = () => true) => {
        setError('');
        try {
            const { data } = await getDiasVentas(desde, hasta);
            if (vigente()) setDias(data);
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

    const irHasta = (fecha) => {
        setSearchParams(fecha < hoy ? { hasta: fecha } : {}, { replace: true });
    };

    const vacio = dias?.every((d) => d.ventas === 0);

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
                    <h2 className="ml-1 text-[15px] font-bold" aria-live="polite">
                        {hasta === hoy ? `Últimos ${DIAS} días` : `Del ${formatDateEs(desde)} al ${formatDateEs(hasta)}`}
                    </h2>
                </div>
                <Campo etiqueta="Ver hasta el día">
                    {({ id }) => (
                        <Input id={id} type="date" className="w-[170px]" max={hoy} value={hasta} onChange={(e) => { if (esFechaISO(e.target.value)) irHasta(e.target.value); }} />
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
                    No hay ventas importadas en estos {DIAS} días. Para empezar, importa el Excel de un día: solo necesita
                    dos columnas, «Nombre» y «Cantidad».
                </Aviso>
            )}
            {dias && (
                <div className="hoja">
                    <table className="tabla tabla-pagina">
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
                                return (
                                    <tr key={d.fecha}>
                                        <td className={conVentas ? 'font-semibold' : 'text-tinta-2'}>
                                            <span className="inline-block first-letter:uppercase max-sm:hidden">{nombre}</span>
                                            <span className="inline-block whitespace-nowrap first-letter:uppercase sm:hidden">{formatDiaCorto(d.fecha)}</span>
                                            {d.fecha === hoy && <span className="font-normal text-tinta-2"> (hoy)</span>}
                                        </td>
                                        <td className="num">{conVentas ? d.ventas : <span className="text-tinta-2"><span className="max-sm:hidden">Sin ventas</span><span className="sm:hidden" aria-label="Sin ventas">0</span></span>}</td>
                                        <td className="num max-sm:hidden">{conVentas ? d.unidades : <span className="text-tinta-2">—</span>}</td>
                                        <td><MarcaHoja hoja={d.hoja} ventas={d.ventas} /></td>
                                        <td className="w-[1%] text-right whitespace-nowrap">
                                            <Button asChild variant="link">
                                                {conVentas ? (
                                                    <Link to={`/ventas/${d.fecha}`} aria-label={`Ver ventas del ${nombre}`}>
                                                        <span>Ver<span className="max-sm:hidden"> ventas</span></span> <ChevronRight className="max-sm:hidden" />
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
