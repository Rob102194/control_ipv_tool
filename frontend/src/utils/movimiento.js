// Las pocas animaciones hechas a mano. Todas acompañan a algo que ya está en
// pantalla: si no corren, no se pierde nada.
const FRENADA = 'cubic-bezier(0.16, 1, 0.3, 1)';

export const pocoMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Tinte que se desvanece: «esto acaba de cambiar». Solo color, así que se
// mantiene también con «reducir movimiento».
export const destellar = (el) => el?.animate(
    [{ backgroundColor: 'color-mix(in srgb, var(--tinta-form) 24%, var(--hoja))' }, {}],
    { duration: 900, easing: 'ease-out' }
);

// El sello cae sobre el formulario. Con «reducir movimiento», solo aparece.
export const estampar = (el) => el?.animate(
    pocoMovimiento()
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: 'scale(1.35) rotate(-4deg)' }, { opacity: 1, transform: 'none' }],
    { duration: 280, easing: FRENADA }
);
