import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CircleCheck, OctagonX, AlertTriangle, X } from 'lucide-react';
import { cn } from '@/lib/utils';

// Reemplaza alert(): los diálogos nativos del navegador/webview se ven
// distinto en cada plataforma (Windows/macOS/Linux, escritorio vs web), lo
// que rompe la identidad visual de una app multiplataforma. Este aviso
// siempre se ve igual.
const ToastContext = createContext(null);

const TIPOS = {
    success: { icono: CircleCheck, clases: 'border-form [&_.toast-icono]:text-form' },
    danger: { icono: OctagonX, clases: 'border-faltante [&_.toast-icono]:text-faltante' },
    warning: { icono: AlertTriangle, clases: 'border-aviso [&_.toast-icono]:text-aviso' },
};
const DURATION_MS = 4500;
const DURATION_SALIDA_MS = 150;
const DURATION_AVISO_MS = 10000;
// Con un botón hace falta tiempo para leer, decidir y llegar a él.
const DURATION_ACCION_MS = 12000;

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);
    const timers = useRef(new Map());

    const dismiss = useCallback((id) => {
        // Primero se desvanece y después se quita.
        setToasts(prev => prev.map(t => (t.id === id ? { ...t, saliendo: true } : t)));
        setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), DURATION_SALIDA_MS);
        const timer = timers.current.get(id);
        if (timer) {
            clearTimeout(timer);
            timers.current.delete(id);
        }
    }, []);

    const showToast = useCallback((message, variant = 'success', accion = null) => {
        const id = crypto.randomUUID();
        setToasts(prev => [...prev, { id, message, variant, accion }]);
        // Un error se queda hasta que se cierra: hay que poder leerlo entero.
        if (variant === 'danger') return;
        const espera = accion ? DURATION_ACCION_MS : variant === 'warning' ? DURATION_AVISO_MS : DURATION_MS;
        timers.current.set(id, setTimeout(() => dismiss(id), espera));
    }, [dismiss]);

    return (
        <ToastContext.Provider value={showToast}>
            {children}
            {/* Abajo a la derecha: arriba tapaban el sello de estado de la hoja. */}
            <div className="fixed right-5 bottom-5 z-[2000] flex w-[min(380px,calc(100vw-32px))] flex-col gap-2" aria-live="polite">
                {toasts.map(t => {
                    const { icono: Icono, clases } = TIPOS[t.variant] || TIPOS.success;
                    return (
                        <div
                            key={t.id}
                            role="status"
                            className={cn(
                                'flex items-start gap-3 border-2 bg-hoja px-4 py-3 text-tinta',
                                t.saliendo
                                    ? 'pointer-events-none animate-out fade-out-0 duration-150 fill-mode-forwards'
                                    : 'animate-in fade-in-0 slide-in-from-bottom-1 duration-200',
                                clases
                            )}
                        >
                            <Icono className="toast-icono mt-px size-[18px] shrink-0" aria-hidden="true" />
                            <span className="min-w-0 flex-1 wrap-anywhere">
                                {t.message}
                                {t.accion && (
                                    <button
                                        type="button"
                                        className="ml-2 font-semibold text-form underline underline-offset-4 hover:text-form-hover"
                                        onClick={() => { dismiss(t.id); t.accion.onClick(); }}
                                    >
                                        {t.accion.texto}
                                    </button>
                                )}
                            </span>
                            <button
                                type="button"
                                className="-mr-1 inline-flex size-6 shrink-0 items-center justify-center text-tinta-2 hover:text-tinta"
                                onClick={() => dismiss(t.id)}
                                aria-label="Cerrar notificación"
                            >
                                <X className="size-4" />
                            </button>
                        </div>
                    );
                })}
            </div>
        </ToastContext.Provider>
    );
}

// Devuelve showToast(mensaje, variante, accion): variante es 'success' |
// 'danger' | 'warning'; accion, opcional, { texto, onClick }.
export function useToast() {
    return useContext(ToastContext);
}
