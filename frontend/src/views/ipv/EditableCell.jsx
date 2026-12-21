import React, { useState, useRef, useLayoutEffect } from 'react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '../../contexts/ToastContext';
import { fmtCantidad, leerCantidad, paraEditar } from '../../utils/numero';
import ComentarioCelda from './ComentarioCelda';
import { destellar } from '../../utils/movimiento';

// Ejemplo de comentario según la casilla.
const EJEMPLO = {
    inicio: 'no coincide con el cierre de ayer porque se recontó por la mañana',
    entradas: 'llegó del almacén central sin albarán',
    merma: 'se rompió una botella al descargar',
    otras_salidas: 'consumo del personal',
    final_fisico: 'se contó a las 23:00, con el bar aún abierto',
};

// Casilla editable de la hoja. Fuera de edición muestra la cifra con coma y
// tres decimales (28,000); al entrar se selecciona para escribir encima.
// Acepta coma o punto y operaciones (12+6). La cifra se confirma al salir de
// la casilla de cualquier forma (Tab, clic fuera, Enter, flechas); si lo
// escrito no es una cantidad válida se avisa y se mantiene la cifra anterior.
//
// Teclado, como en una hoja de cálculo: Enter o ↓ bajan a la misma columna
// del renglón siguiente, ↑ (o Mayús+Enter) sube; ← y → van a la casilla
// anterior o siguiente del renglón (saltando las calculadas). Mientras se
// escribe, ← y → mueven el cursor por el texto y solo cambian de casilla al
// llegar a su principio o a su final. Esc deshace lo escrito y Alt+C abre el
// comentario.
//
// Una cifra no válida deja la casilla en rojo (aria-invalid, con el motivo)
// hasta que se escribe una válida. `referencia` ({ valor, texto }) marca en
// ámbar la casilla si su cifra no coincide con ella (el inicio frente al
// cierre del día anterior).
function EditableCell({ value, onChange, onCommentChange, comment, label, campo, renglon, referencia, destella }) {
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

    // Destella si la cifra la cambió la app (usar el cierre, poner a cero,
    // deshacer) y no lo que se acaba de escribir aquí.
    const anterior = useRef(actual);
    const escrita = useRef(null);
    useLayoutEffect(() => {
        const cambio = anterior.current !== actual;
        anterior.current = actual;
        const propia = escrita.current === actual;
        escrita.current = null;
        if (cambio && !propia && destella) destellar(inputRef.current?.closest('td'));
    }, [actual, destella]);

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
        if (r.valor !== actual) {
            escrita.current = r.valor;
            onChange(r.valor);
        }
        return true;
    };

    // Casilla destino: otro renglón en la misma columna (filas) o la casilla
    // editable anterior/siguiente del mismo renglón (columnas).
    const destinoDe = ({ filas = 0, columnas = 0 }) => {
        const tabla = inputRef.current?.closest('table');
        if (!tabla) return null;
        if (filas) {
            return tabla.querySelector(
                `input[data-campo="${campo}"][data-renglon="${renglon + filas}"]`
            );
        }
        const delRenglon = [...tabla.querySelectorAll(`input[data-campo][data-renglon="${renglon}"]`)];
        return delRenglon[delRenglon.indexOf(inputRef.current) + columnas] || null;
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
        const t = actual === 0 ? '' : paraEditar(actual);
        // Lo que había al entrar: si no se ha escrito nada, Ctrl/Cmd+Z deshace
        // la última cifra de la hoja en vez de lo escrito (RegistroIPV).
        e.target.dataset.inicial = t;
        editar(e.target, t);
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
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const el = e.currentTarget;
        let mov = null;
        if (e.key === 'Enter') mov = { filas: e.shiftKey ? -1 : 1 };
        else if (e.shiftKey) return; // Mayús+flecha: seleccionar texto
        else if (e.key === 'ArrowDown') mov = { filas: 1 };
        else if (e.key === 'ArrowUp') mov = { filas: -1 };
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            const derecha = e.key === 'ArrowRight';
            // Sin haber escrito nada (la cifra entera seleccionada), la flecha
            // cambia de casilla; escribiendo, solo en el borde del texto.
            const sinEscribir = el.value === (el.dataset.inicial ?? '');
            const todoSeleccionado = el.selectionStart === 0 && el.selectionEnd === el.value.length;
            const enBorde = el.selectionStart === el.selectionEnd
                && el.selectionStart === (derecha ? el.value.length : 0);
            if (!(sinEscribir && todoSeleccionado) && !enBorde) return;
            mov = { columnas: derecha ? 1 : -1 };
        }
        if (!mov) return;

        e.preventDefault();
        if (!confirmar()) {
            // Cifra no válida: se queda en la casilla para corregirla.
            el.select();
            return;
        }
        const destino = destinoDe(mov);
        if (destino) {
            confirmadaRef.current = true;
            destino.focus();
        } else {
            // Borde de la hoja: se queda aquí con la cifra confirmada.
            const r = leerCantidad(texto ?? '');
            const t = r.valor ? paraEditar(r.valor) : '';
            el.dataset.inicial = t;
            editar(el, t);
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
                contexto={`${label}: ${fmtCantidad(actual)}`}
                ejemplo={EJEMPLO[campo]}
                focoAlCerrar={inputRef}
            />
        </div>
    );
}

export default EditableCell;
