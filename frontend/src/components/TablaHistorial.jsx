import React from 'react';

// Tabla del historial de cambios (productos y recetas).
export default function TablaHistorial({ historial }) {
    return (
        <div className="max-h-[60vh] overflow-auto border border-regla">
            <table className="tabla">
                <thead>
                    <tr>
                        <th scope="col">Fecha</th>
                        <th scope="col">Campo modificado</th>
                        <th scope="col">Valor anterior</th>
                        <th scope="col">Valor nuevo</th>
                    </tr>
                </thead>
                <tbody>
                    {historial.length === 0 ? (
                        <tr><td colSpan="4" className="vacio">No hay cambios registrados.</td></tr>
                    ) : historial.map((h) => (
                        <tr key={h.id}>
                            <td className="whitespace-nowrap">{new Date(h.fecha_cambio).toLocaleString('es-ES')}</td>
                            <td className="font-semibold">{h.campo_modificado}</td>
                            <td className="text-tinta-2">{h.valor_anterior}</td>
                            <td>{h.valor_nuevo}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
