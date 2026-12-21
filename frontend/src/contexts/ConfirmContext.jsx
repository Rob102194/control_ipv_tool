import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';

// Reemplaza window.confirm(): igual que el toast, el diálogo nativo se ve
// distinto por plataforma y no respeta el aspecto de la app. confirmar(...)
// devuelve una Promise<boolean>, usable como `if (await confirmar(msg))`.
const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
    const [pedido, setPedido] = useState(null); // { mensaje, resolve, confirmLabel, danger }
    // El texto se conserva aparte para que no desaparezca durante la
    // animación de cierre.
    const [visible, setVisible] = useState(null);

    // Quién abrió el diálogo: al cerrarlo el foco vuelve ahí.
    const origen = useRef(null);

    const confirmar = useCallback((mensaje, opciones = {}) => {
        origen.current = document.activeElement;
        return new Promise((resolve) => {
            const p = { mensaje, resolve, ...opciones };
            setPedido(p);
            setVisible(p);
        });
    }, []);

    const resolver = (resultado) => {
        pedido?.resolve(resultado);
        setPedido(null);
    };

    const peligroso = visible?.danger !== false;

    return (
        <ConfirmContext.Provider value={confirmar}>
            {children}
            <AlertDialog open={!!pedido} onOpenChange={(abierto) => { if (!abierto) resolver(false); }}>
                <AlertDialogContent
                    className="gap-0 p-0"
                    onCloseAutoFocus={(e) => {
                        e.preventDefault();
                        // Si quien preguntó ya puso el foco en otro sitio, se respeta.
                        const libre = !document.activeElement || document.activeElement === document.body;
                        if (libre && origen.current?.isConnected) origen.current.focus();
                    }}
                >
                    <div className="flex items-start gap-4 px-6 pt-6 pb-5">
                        <span className="inline-flex size-9 shrink-0 items-center justify-center border-2 border-aviso text-aviso">
                            <AlertTriangle className="size-[18px]" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 pt-1.5 wrap-anywhere">
                            <AlertDialogTitle className="text-[15px] leading-snug font-semibold text-pretty">
                                {visible?.mensaje}
                            </AlertDialogTitle>
                            {visible?.detalle ? (
                                <AlertDialogDescription className="mt-1.5 text-[14px] text-tinta-2 text-pretty">
                                    {visible.detalle}
                                </AlertDialogDescription>
                            ) : (
                                <AlertDialogDescription className="sr-only">
                                    Confirma o cancela esta acción.
                                </AlertDialogDescription>
                            )}
                        </div>
                    </div>
                    <AlertDialogFooter className="border-t border-regla bg-papel px-6 py-3">
                        <AlertDialogCancel variant="secondary" onClick={() => resolver(false)}>
                            Cancelar
                        </AlertDialogCancel>
                        <AlertDialogAction
                            variant={peligroso ? 'destructive' : 'default'}
                            onClick={() => resolver(true)}
                        >
                            {visible?.confirmLabel || 'Eliminar'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </ConfirmContext.Provider>
    );
}

// Devuelve confirmar(mensaje, { confirmLabel?, danger?, detalle? }) -> Promise<boolean>.
// Con `detalle`, `mensaje` es el título (una pregunta corta) y `detalle` el texto.
export function useConfirm() {
    return useContext(ConfirmContext);
}
