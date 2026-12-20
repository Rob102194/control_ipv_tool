import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Aviso, Spinner } from '@/components/app';
import ipvApi from '../../api/ipvApi';
import { formatDateEs } from '../../utils/date';

function IPVRegistrosList({ onSelectRegistro }) {
    const [registros, setRegistros] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const fetchRegistros = async () => {
        setLoading(true);
        setError('');
        try {
            const response = await ipvApi.getRegistros();
            const ordenados = [...response.data].sort((a, b) => b.fecha.localeCompare(a.fecha));
            setRegistros(ordenados);
        } catch (err) {
            setError('Error al cargar los registros.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchRegistros();
    }, []);

    if (error) {
        return (
            <Aviso>
                {error}{' '}
                <Button variant="link" onClick={fetchRegistros}>Reintentar</Button>
            </Aviso>
        );
    }

    return (
        <div className="border border-regla">
            <table className="tabla">
                <tbody>
                    {loading ? (
                        <tr><td className="vacio"><Spinner className="text-form" /></td></tr>
                    ) : registros.length === 0 ? (
                        <tr><td className="vacio">Todavía no hay hojas guardadas.</td></tr>
                    ) : registros.map(registro => (
                        <tr key={registro.fecha}>
                            <td className="font-semibold">{formatDateEs(registro.fecha)}</td>
                            <td className="w-[1%] text-right whitespace-nowrap">
                                <Button variant="link" onClick={() => onSelectRegistro(registro.fecha)}>
                                    Ver o editar
                                </Button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export default IPVRegistrosList;
