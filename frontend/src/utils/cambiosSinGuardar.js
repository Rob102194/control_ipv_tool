import { useEffect } from 'react';

// Indica si la pantalla actual tiene cambios que se perderían al recargar. Es
// un módulo y no un contexto porque solo se consulta en el momento de cambiar de
// negocio: nadie necesita volver a dibujarse cuando cambia.
let pendientes = false;

export const hayCambiosSinGuardar = () => pendientes;

export function useCambiosSinGuardar(hay) {
    useEffect(() => {
        pendientes = hay;
        return () => { pendientes = false; };
    }, [hay]);
}
