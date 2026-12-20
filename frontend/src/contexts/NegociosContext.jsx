import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Button, Spinner } from 'react-bootstrap';
import negocioApi from '../api/negocioApi';
import { hayCambiosSinGuardar } from '../utils/cambiosSinGuardar';
import { useConfirm } from './ConfirmContext';
import { useToast } from './ToastContext';

const NegociosContext = createContext(null);

const INICIAL = { disponible: false, activo: '', aviso: '', negocios: [] };

export const nombreVisible = (negocio) => negocio.nombre || 'Negocio sin nombre';

// Se recarga la página entera, no solo los datos: así no queda en memoria nada
// del otro negocio (listas, formularios, el id que se envía en cada petición).
function recargarDesdeInicio() {
    // Las posiciones de scroll guardadas son de las listas del otro negocio.
    Object.keys(sessionStorage)
        .filter((clave) => clave.includes('-scroll:'))
        .forEach((clave) => sessionStorage.removeItem(clave));
    window.location.assign('/');
}

export function NegociosProvider({ children }) {
    const confirmar = useConfirm();
    const showToast = useToast();
    const [estado, setEstado] = useState(INICIAL);
    const [cambiando, setCambiando] = useState(false);
    const [pantallaAntigua, setPantallaAntigua] = useState(false);

    const recargarLista = useCallback(async () => {
        try {
            const { data } = await negocioApi.listar();
            setEstado(data);
        } catch (err) {
            // Sin la lista la app sigue funcionando con el negocio abierto.
            console.error('Error al cargar los negocios', err);
        }
    }, []);

    useEffect(() => { recargarLista(); }, [recargarLista]);

    // Avisos del resto de la app: se renombró el negocio abierto (ver
    // ConfiguracionPage), o el backend rechazó una petición porque el negocio
    // abierto ya no es el de esta pantalla (ver api/client.js).
    useEffect(() => {
        const onDistinto = () => setPantallaAntigua(true);
        window.addEventListener('negocio-actualizado', recargarLista);
        window.addEventListener('negocio-distinto', onDistinto);
        return () => {
            window.removeEventListener('negocio-actualizado', recargarLista);
            window.removeEventListener('negocio-distinto', onDistinto);
        };
    }, [recargarLista]);

    const cambiar = useCallback(async (negocio) => {
        if (hayCambiosSinGuardar()) {
            const ok = await confirmar(
                `Tienes cambios sin guardar en esta hoja y se perderán al abrir «${nombreVisible(negocio)}». ¿Continuar?`,
                { confirmLabel: 'Cambiar sin guardar' }
            );
            if (!ok) return;
        }
        setCambiando(true);
        try {
            await negocioApi.activar(negocio.id);
            recargarDesdeInicio(); // la pantalla de espera sigue hasta que recargue
        } catch (err) {
            setCambiando(false);
            showToast(err.response?.data?.error || 'No se pudo cambiar de negocio.', 'danger');
        }
    }, [confirmar, showToast]);

    const cerrarAviso = useCallback(() => setEstado((e) => ({ ...e, aviso: '' })), []);

    return (
        <NegociosContext.Provider value={{ ...estado, cambiar, recargarLista, cerrarAviso }}>
            {children}
            {(cambiando || pantallaAntigua) && (
                <div className="app-bloqueo" role="alertdialog" aria-live="assertive">
                    {pantallaAntigua ? (
                        <div className="card" style={{ maxWidth: '420px', textAlign: 'center' }}>
                            <h2 style={{ fontSize: '1.125rem', fontWeight: 700, marginBottom: '8px' }}>
                                Se abrió otro negocio
                            </h2>
                            <p style={{ color: 'var(--text-secondary)' }}>
                                Esta pantalla es del negocio anterior. Lo último que intentaste hacer no se guardó.
                            </p>
                            <div>
                                <Button variant="primary" onClick={recargarDesdeInicio}>Ir al negocio abierto</Button>
                            </div>
                        </div>
                    ) : (
                        <div className="d-inline-flex align-items-center gap-3">
                            <Spinner animation="border" size="sm" /> Cambiando de negocio…
                        </div>
                    )}
                </div>
            )}
        </NegociosContext.Provider>
    );
}

// { disponible, activo, aviso, negocios, cambiar(negocio), recargarLista(), cerrarAviso() }
export function useNegocios() {
    return useContext(NegociosContext);
}
