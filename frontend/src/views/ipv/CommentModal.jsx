import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Modal } from '@/components/app';

// Comentario de una celda de la hoja: explica una cifra (p. ej. por qué hay
// una diferencia) y aparece en las notas del informe. `contexto` es la cifra
// que se explica (el diálogo tapa el renglón) y `ejemplo`, un ejemplo que
// encaje con ella.
function CommentModal({ show, onHide, onSave, onDelete, comment, label, contexto, ejemplo, focoAlCerrar }) {
    const [text, setText] = useState(comment || '');

    useEffect(() => {
        setText(comment || '');
    }, [comment, show]);

    const handleSave = () => {
        onSave(text);
        onHide();
    };

    const handleDelete = () => {
        onDelete();
        onHide();
    };

    return (
        <Modal
            abierto={show}
            onCerrar={onHide}
            titulo="Comentario"
            descripcion={contexto || label}
            focoAlCerrar={focoAlCerrar}
            pie={(
                <>
                    {comment && (
                        <Button variant="destructive-outline" className="sm:mr-auto" onClick={handleDelete}>
                            Eliminar comentario
                        </Button>
                    )}
                    <Button variant="secondary" onClick={onHide}>Cancelar</Button>
                    <Button onClick={handleSave}>Aplicar comentario</Button>
                </>
            )}
        >
            <Textarea
                rows={4}
                value={text}
                onChange={(e) => setText(e.target.value)}
                aria-label="Texto del comentario"
                placeholder={`Por ejemplo: ${ejemplo || 'por qué esta cifra es así'}.`}
                autoFocus
            />
            <p className="mt-2 text-[13px] text-tinta-2">
                Aparece en las notas del reporte. Se guarda con la hoja, al pulsar «Guardar hoja».
            </p>
        </Modal>
    );
}

export default CommentModal;
