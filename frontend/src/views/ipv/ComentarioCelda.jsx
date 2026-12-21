import React, { useRef } from 'react';
import { MessageSquare, MessageSquareText } from 'lucide-react';
import { cn } from '@/lib/utils';
import CommentModal from './CommentModal';

// Botón de comentario de una cifra de la hoja y su diálogo. Lleno en verde
// cuando ya hay comentario. `enTab` lo deja en el orden de Tab: en las
// casillas editables va fuera (se abre con Alt+C desde la casilla); en la
// diferencia, que no tiene casilla, es el único modo de llegar con teclado.
// En la hoja, el botón vacío solo se ve en el renglón señalado o con foco
// (index.css, .btn-comentario): con más de cien renglones, seis iconos por
// renglón tapaban las cifras. `enTab` lo deja siempre visible.
function ComentarioCelda({ comment, label, onChange, abierto, onAbrir, onCerrar, focoAlCerrar, enTab = false, titulo, contexto, ejemplo, ...resto }) {
    const atajo = enTab ? '' : ' (Alt+C)';
    // Sin casilla a la que volver, el foco vuelve al propio botón.
    const botonRef = useRef(null);
    // El diálogo se monta la primera vez que se abre: con uno por casilla, los
    // cientos de diálogos cerrados hacían lento cambiar de área y buscar. Se
    // queda montado después, para que se cierre con su animación.
    const usado = useRef(false);
    if (abierto) usado.current = true;
    return (
        <>
            <button
                ref={botonRef}
                type="button"
                tabIndex={enTab ? 0 : -1}
                {...resto}
                className={cn(
                    'btn-comentario inline-flex size-6 shrink-0 items-center justify-center',
                    (comment || enTab) && 'visible-siempre',
                    comment
                        ? 'bg-form text-white hover:bg-form-hover'
                        : 'text-form-media hover:bg-form-suave hover:text-form'
                )}
                onClick={onAbrir}
                aria-label={comment ? `Editar comentario de ${label}` : `Agregar comentario a ${label}`}
                title={titulo || (comment ? `Editar comentario${atajo}` : `Agregar comentario${atajo}`)}
            >
                {comment ? <MessageSquareText className="size-3.5" /> : <MessageSquare className="size-3.5" />}
            </button>
            {usado.current && (
                <CommentModal
                    show={abierto}
                    onHide={onCerrar}
                    onSave={(text) => onChange(text)}
                    onDelete={() => onChange('')}
                    comment={comment}
                    label={label}
                    contexto={contexto}
                    ejemplo={ejemplo}
                    focoAlCerrar={focoAlCerrar || botonRef}
                />
            )}
        </>
    );
}

export default ComentarioCelda;
