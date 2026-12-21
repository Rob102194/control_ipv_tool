import React, { useState, useRef } from 'react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '../../contexts/ToastContext';
import { fmtCantidad, leerCantidad, paraEditar } from '../../utils/numero';
import ComentarioCelda from './ComentarioCelda';

// Casilla editable de la hoja. Fuera de edición muestra la cifra con coma y
// tres decimales (28,000); al entrar se selecciona para escribir encima.
// Acepta coma o punto y operaciones (12+6). La cifra se confirma al salir de
// la casilla de cualquier forma (Tab, clic fuera, Enter, flechas); si lo
// escrito no es una cantidad válida se avisa y se mantiene la cifra anterior.
//
// Teclado: Enter o ↓ bajan a la misma columna del renglón siguiente, ↑ (o
// Mayús+Enter) sube, Esc deshace lo escrito y Alt+C abre el comentario.
//
// Una cifra no válida deja la casilla en rojo (aria-invalid, con el motivo)
// hasta que se escribe una válida. `referencia` ({ valor, texto }) marca en
// ámbar la casilla si su cifra no coincide con ella (el inicio frente al
// cierre del día anterior).
function EditableCell({ value, onChange, onCommentChange, comment, label, campo, renglon, referencia }) {
    const showToast = useToast();
    const inputRef = useRef(null);
    // null = no se está editando; mientras se edita, el texto tal cual.
    const [texto, setTexto] = useState(null);
    const [showCommentModal, setShowCommentModal] = useState(false);
    // Enter/flechas ya confirmaron la cifra: el blur que sigue no repite.
    const confirmadaRef = useRef(false);
    // Motivo de la última cifra rechazada en esta casilla; null si no hay.
    const [invalida, setInvalida] = useState(null);

    const actual = Number(value) || 0;
    const mostrado = texto ?? fmtCantidad(actual);

    const confirmar = () => {
        if (texto === null) return true;
        const r = leerCantidad(texto);
        if (r.error) {
            const motivo = `«${texto.trim()}» ${r.error}. Se mantiene ${fmtCantidad(actual)}.`;
            setInvalida(motivo);
            showToast(`${label}: ${motivo}`, 'warning');
            return false;
        }
        setInvalida(null);
        if (r.valor !== actual) onChange(r.valor);
        return true;
    };

    const moverA = (delta) => {
        const tabla = inputRef.current?.closest('table');
        const destino = tabla?.querySelector(
            `input[data-campo="${campo}"][data-renglon="${renglon + delta}"]`
        );
        if (!destino) return false;
        destino.focus();
        return true;
    };

    // Pone el texto de edición y lo selecciona en el mismo instante (no en el
    // siguiente fotograma): lo que se escriba enseguida reemplaza la cifra.
    const editar = (el, t) => {
        el.value = t;
        el.select();
        setTexto(t);
    };

    const handleFocus = (e) => {
        confirmadaRef.current = false;
        editar(e.target, actual === 0 ? '' : paraEditar(actual));
    };

    const handleBlur = () => {
        if (!confirmadaRef.current) confirmar();
        confirmadaRef.current = false;
        setTexto(null);
    };

    const handleKeyDown = (e) => {
        if (e.altKey && e.code === 'KeyC') {
            e.preventDefault();
            setShowCommentModal(true);
            return;
        }
        if (e.key === 'Escape' && texto !== null) {
            e.preventDefault();
            setInvalida(null);
            editar(e.currentTarget, actual === 0 ? '' : paraEditar(actual));
            return;
        }
        let delta = 0;
        if (e.key === 'Enter') delta = e.shiftKey ? -1 : 1;
        else if (e.key === 'ArrowDown') delta = 1;
        else if (e.key === 'ArrowUp') delta = -1;
        if (!delta) return;

        e.preventDefault();
        if (!confirmar()) {
            // Cifra no válida: se queda en la casilla para corregirla.
            e.currentTarget.select();
            return;
        }
        confirmadaRef.current = true;
        if (!moverA(delta)) {
            // Último (o primer) renglón: se queda aquí con la cifra confirmada.
            confirmadaRef.current = false;
            const r = leerCantidad(texto ?? '');
            editar(e.currentTarget, r.valor ? paraEditar(r.valor) : '');
        }
    };

    const noCuadra = referencia && !invalida && Math.abs(actual - referencia.valor) > 0.0005;
    const idNota = `nota-${campo}-${renglon}`;
    const nota = invalida
        ? `Cifra no válida: ${invalida}`
        : noCuadra ? `No coincide con ${referencia.texto}: ${fmtCantidad(referencia.valor)}.` : null;

    const input = (
        <input
            ref={inputRef}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className={cn(
                'celda-input',
                texto === null && actual === 0 && 'cero',
                invalida && 'invalida',
                noCuadra && 'no-cuadra'
            )}
            aria-invalid={invalida ? true : undefined}
            aria-describedby={nota ? idNota : undefined}
            title={nota || undefined}
            value={mostrado}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={handleKeyDown}
            aria-label={label}
            aria-keyshortcuts="Alt+C"
            data-campo={campo}
            data-renglon={renglon}
        />
    );

    return (
        <div className="flex items-center justify-end gap-1">
            {nota && <span id={idNota} className="sr-only">{nota}</span>}
            {comment && !nota ? (
                <Tooltip>
                    <TooltipTrigger asChild>{input}</TooltipTrigger>
                    <TooltipContent side="top" className="max-w-[280px]">{comment}</TooltipContent>
                </Tooltip>
            ) : input}
            <ComentarioCelda
                comment={comment}
                label={label}
                onChange={onCommentChange}
                abierto={showCommentModal}
                onAbrir={() => setShowCommentModal(true)}
                onCerrar={() => setShowCommentModal(false)}
                focoAlCerrar={inputRef}
            />
        </div>
    );
}

export default EditableCell;
