import React, { useState, useEffect } from 'react';
import { MessageSquare, MessageSquareText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import CommentModal from './CommentModal';

// Evalúa expresiones aritméticas simples (+ - * / y paréntesis) sin usar
// eval(): evita ejecutar JS arbitrario y el bug de los literales octales
// legacy de JS (eval("013") da 11, no 13).
function evaluarExpresion(expr) {
    let i = 0;
    const skipSpaces = () => { while (expr[i] === ' ') i++; };
    const parseNumber = () => {
        skipSpaces();
        const start = i;
        if (expr[i] === '+' || expr[i] === '-') i++;
        const digitsStart = i;
        while (i < expr.length && /[0-9.]/.test(expr[i])) i++;
        if (i === digitsStart) throw new Error('número esperado');
        return parseFloat(expr.slice(start, i));
    };
    const parseFactor = () => {
        skipSpaces();
        if (expr[i] === '(') {
            i++;
            const value = parseExpr();
            skipSpaces();
            if (expr[i] !== ')') throw new Error('paréntesis sin cerrar');
            i++;
            return value;
        }
        return parseNumber();
    };
    const parseTerm = () => {
        let value = parseFactor();
        skipSpaces();
        while (expr[i] === '*' || expr[i] === '/') {
            const op = expr[i]; i++;
            const rhs = parseFactor();
            value = op === '*' ? value * rhs : value / rhs;
            skipSpaces();
        }
        return value;
    };
    const parseExpr = () => {
        let value = parseTerm();
        skipSpaces();
        while (expr[i] === '+' || expr[i] === '-') {
            const op = expr[i]; i++;
            const rhs = parseTerm();
            value = op === '+' ? value + rhs : value - rhs;
            skipSpaces();
        }
        return value;
    };
    const result = parseExpr();
    skipSpaces();
    if (i !== expr.length) throw new Error('expresión inválida');
    return result;
}

function EditableCell({ value, onChange, onCommentChange, comment, label }) {
    const [inputValue, setInputValue] = useState(value);
    const [showCommentModal, setShowCommentModal] = useState(false);
    const [enfocada, setEnfocada] = useState(false);

    // Fuera de edición, la cifra se muestra con tres decimales, como las
    // columnas calculadas; el valor guardado no cambia.
    const mostrado = enfocada || inputValue === '' || isNaN(Number(inputValue))
        ? inputValue
        : Number(inputValue).toFixed(3);

    useEffect(() => {
        setInputValue(value);
    }, [value]);

    const handleFocus = (e) => {
        setEnfocada(true);
        if (parseFloat(e.target.value) === 0) {
            setInputValue('');
        }
    };

    const handleBlur = (e) => {
        setEnfocada(false);
        if (e.target.value === '') {
            setInputValue(0);
            onChange(0);
        } else {
            onChange(e.target.value);
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter') {
            try {
                const result = evaluarExpresion(inputValue);
                if (!isNaN(result)) {
                    const fixedResult = parseFloat(result).toFixed(3);
                    setInputValue(fixedResult);
                    onChange(fixedResult);
                }
            } catch (error) {
                // Ignore evaluation errors
            }
        }
    };

    const handleChange = (e) => {
        setInputValue(e.target.value);
    };

    const handleSaveComment = (text) => {
        onCommentChange(text);
    };

    const handleDeleteComment = () => {
        onCommentChange('');
    };

    const input = (
        <input
            type="text"
            inputMode="decimal"
            className="celda-input"
            value={mostrado}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            aria-label={label}
        />
    );

    return (
        <div className="flex items-center justify-end gap-1">
            {comment ? (
                <Tooltip>
                    <TooltipTrigger asChild>{input}</TooltipTrigger>
                    <TooltipContent side="top" className="max-w-[280px]">{comment}</TooltipContent>
                </Tooltip>
            ) : input}
            <button
                type="button"
                className={cn(
                    'inline-flex size-6 shrink-0 items-center justify-center',
                    comment
                        ? 'bg-form text-white hover:bg-form-hover'
                        : 'text-form-media hover:bg-form-suave hover:text-form'
                )}
                onClick={() => setShowCommentModal(true)}
                aria-label={comment ? `Editar comentario de ${label}` : `Agregar comentario a ${label}`}
                title={comment ? 'Editar comentario' : 'Agregar comentario'}
            >
                {comment ? <MessageSquareText className="size-3.5" /> : <MessageSquare className="size-3.5" />}
            </button>
            <CommentModal
                show={showCommentModal}
                onHide={() => setShowCommentModal(false)}
                onSave={handleSaveComment}
                onDelete={handleDeleteComment}
                comment={comment}
                label={label}
            />
        </div>
    );
}

export default EditableCell;
