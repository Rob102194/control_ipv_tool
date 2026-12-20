import React, { createContext, useContext, useState } from 'react';
import { CircleCheck } from 'lucide-react';

// Tras restaurar un backup, el backend cierra la conexión a la BD a
// propósito (ver internal/appboot/backup.go: no se intenta un hot-swap de la
// conexión compartida con todos los casos de uso, es más seguro pedir un
// reinicio limpio). Desde ese momento CUALQUIER llamada a la API fallaría de
// forma confusa, así que se bloquea toda la app con una pantalla fija —
// vive a nivel de la app entera (no de la página de Configuración) para que
// cubra la pantalla aunque el usuario navegue a otra ruta.
const RestoreLockContext = createContext(null);

// sessionStorage (no solo estado de React): si el usuario recarga la página
// a mano (F5) tras ver el aviso, la pantalla de bloqueo debe seguir ahí —
// sin esto, la recarga perdería el estado en memoria y el usuario vería los
// errores de conexión genéricos de cada vista en vez de un mensaje claro.
// sessionStorage se limpia solo al cerrar la ventana/pestaña, justo cuando
// corresponde que el bloqueo desaparezca (reabrir = reiniciar la app).
const STORAGE_KEY = 'controlipv-restored';

function leerBloqueadoInicial() {
    try {
        return sessionStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        return false; // sessionStorage puede no estar disponible (modo privado, etc.)
    }
}

export function RestoreLockProvider({ children }) {
    const [bloqueado, setBloqueado] = useState(leerBloqueadoInicial);

    const bloquear = () => {
        try {
            sessionStorage.setItem(STORAGE_KEY, '1');
        } catch {
            // si falla, el bloqueo sigue funcionando en memoria para esta sesión
        }
        setBloqueado(true);
    };

    return (
        <RestoreLockContext.Provider value={bloquear}>
            {children}
            {bloqueado && (
                <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-papel p-6">
                    <div className="hoja w-full max-w-[440px] px-8 py-7">
                        <span className="sello mb-4 text-form">
                            <CircleCheck className="size-4" aria-hidden="true" /> Restaurada
                        </span>
                        <h2 className="text-[19px] font-bold">Base de datos restaurada</h2>
                        <p className="mt-2 text-tinta-2">
                            Cierra esta ventana y vuelve a abrir la aplicación para continuar.
                        </p>
                    </div>
                </div>
            )}
        </RestoreLockContext.Provider>
    );
}

// Devuelve una función sin argumentos: llamarla bloquea la app entera.
export function useRestoreLock() {
    return useContext(RestoreLockContext);
}
