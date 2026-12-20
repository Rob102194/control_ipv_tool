import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Modal } from '@/components/app';

// Comentario de una celda de la hoja: explica una cifra (p. ej. por qué hay
// una diferencia) y aparece en las notas del informe.
function CommentModal({ show, onHide, onSave, onDelete, comment, label }) {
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
            descripcion={label}
            pie={(
                <>
                    {comment && (
                        <Button variant="destructive-outline" className="sm:mr-auto" onClick={handleDelete}>
                            Eliminar comentario
                        </Button>
                    )}
                    <Button variant="secondary" onClick={onHide}>Cancelar</Button>
                    <Button onClick={handleSave}>Guardar comentario</Button>
                </>
            )}
        >
            <Textarea
                rows={4}
                value={text}
                onChange={(e) => setText(e.target.value)}
                aria-label="Texto del comentario"
                placeholder="Por ejemplo: se rompió una botella al descargar."
                autoFocus
            />
        </Modal>
    );
}

export default CommentModal;
