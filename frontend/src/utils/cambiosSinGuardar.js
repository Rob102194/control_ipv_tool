import { useCallback, useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';
import { useConfirm } from '../contexts/ConfirmContext';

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

// Pregunta antes de ir a otra pantalla (enlaces, menú o botón Atrás) si `hay`
// algo que se perdería. Devuelve una función que lo desactiva, para navegar
// después de guardar.
export function useAvisoAlSalir(hay, mensaje, opciones) {
    const confirmar = useConfirm();
    const hayRef = useRef(hay);
    useEffect(() => { hayRef.current = hay; }, [hay]);
    const textoRef = useRef();
    textoRef.current = { mensaje, opciones };

    const blocker = useBlocker(({ currentLocation, nextLocation }) =>
        hayRef.current && currentLocation.pathname !== nextLocation.pathname);
    const preguntando = useRef(false);

    useEffect(() => {
        if (blocker.state !== 'blocked' || preguntando.current) return;
        preguntando.current = true;
        confirmar(textoRef.current.mensaje, textoRef.current.opciones).then((salir) => {
            preguntando.current = false;
            if (salir) blocker.proceed();
            else blocker.reset();
        });
    }, [blocker, confirmar]);

    return useCallback(() => { hayRef.current = false; }, []);
}
