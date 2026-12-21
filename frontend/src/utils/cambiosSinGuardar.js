import { useCallback, useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';
import { useConfirm } from '../contexts/ConfirmContext';

// Indica si la pantalla actual tiene cambios que se perderían al recargar. Es
// un módulo y no un contexto porque solo se consulta en el momento de cambiar de
// negocio: nadie necesita volver a dibujarse cuando cambia.
let pendientes = false;

export const hayCambiosSinGuardar = () => pendientes;

// Para recargar la página después de haber preguntado ya (cambio de negocio).
export const descartarCambios = () => { avisarEscritorio(false); pendientes = false; };

// En escritorio el cierre de la ventana no dispara beforeunload: se le dice a
// cmd/desktop si tiene que preguntar antes de cerrar.
const avisarEscritorio = (hay) => window.runtime?.EventsEmit('cambios-sin-guardar', hay);

// Recargar o cerrar la pestaña (despliegue web).
window.addEventListener('beforeunload', (e) => {
    if (!pendientes) return;
    e.preventDefault();
    e.returnValue = '';
});

export function useCambiosSinGuardar(hay) {
    useEffect(() => {
        pendientes = hay;
        avisarEscritorio(hay);
        return () => { pendientes = false; avisarEscritorio(false); };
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

    // También para el aviso del navegador: tras guardar, «atrás» puede salir de
    // la página entera (se entró por la dirección del formulario).
    return useCallback(() => { hayRef.current = false; descartarCambios(); }, []);
}

const AL_SALIR = [
    'Hay cambios sin guardar. ¿Salir de todas formas?',
    { detalle: 'Se perderá lo que no hayas guardado.', confirmLabel: 'Salir sin guardar' },
];

// useAvisoAlSalir como componente, para pantallas donde `hay` solo se conoce al
// dibujar (Formik) o donde el formulario también vive dentro de un diálogo: el
// router admite un solo bloqueo a la vez. `permitirRef.current()` lo desactiva
// para navegar después de guardar.
export function GuardaSalida({ hay, permitirRef }) {
    useCambiosSinGuardar(hay);
    const permitir = useAvisoAlSalir(hay, ...AL_SALIR);
    if (permitirRef) permitirRef.current = permitir;
    return null;
}
