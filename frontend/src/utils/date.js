// Formatea una fecha como YYYY-MM-DD usando el calendario local.
//
// No usar date.toISOString().split('T')[0]: toISOString() convierte a UTC,
// así que en husos horarios positivos (España) puede devolver el día
// anterior (o, al restar un día antes de convertir, dos días atrás).
export function formatDateLocal(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Formatea una fecha "YYYY-MM-DD" en español ("12 de junio de 2026"),
// construyendo el Date con el calendario local (ver nota de formatDateLocal).
export function formatDateEs(fechaISO) {
    if (!fechaISO) return '';
    const [y, m, d] = fechaISO.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Fecha de "ayer" (hoy - 1 día) en formato YYYY-MM-DD: el IPV se revisa a
// día vencido (un día después de que ocurrió la venta), así que es el valor
// por defecto natural al abrir Control IPV.
export function formatDateAyer() {
    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    return formatDateLocal(ayer);
}

// Formatea un timestamp ISO/RFC3339 completo (con hora) en español y hora
// local del navegador, p. ej. "4 de octubre de 2026, 15:30". A diferencia de
// formatDateEs, aquí SÍ conviene usar el Date nativo del string ISO
// directamente (trae zona horaria explícita, no hay ambigüedad que corregir).
export function formatDateTimeEs(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('es-ES', {
        day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
}

// "2026-06-12", -1 -> "2026-06-11" (calendario local).
export function sumarDias(fechaISO, delta) {
    const [y, m, d] = fechaISO.split('-').map(Number);
    return formatDateLocal(new Date(y, m - 1, d + delta));
}

// "2026-12-18" -> "viernes 18 de diciembre" (con año si no es el actual).
export function formatDiaSemana(fechaISO) {
    const [y, m, d] = fechaISO.split('-').map(Number);
    const fecha = new Date(y, m - 1, d);
    const texto = fecha.toLocaleDateString('es-ES', {
        weekday: 'long', day: 'numeric', month: 'long',
        ...(y === new Date().getFullYear() ? {} : { year: 'numeric' }),
    });
    return texto.replace(',', '');
}

// "2026-12-18" -> "vie 18 dic", para pantallas estrechas.
export function formatDiaCorto(fechaISO) {
    const [y, m, d] = fechaISO.split('-').map(Number);
    return new Date(y, m - 1, d)
        .toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })
        .replace(',', '');
}

// ¿Es una fecha "YYYY-MM-DD" que existe en el calendario?
export function esFechaISO(texto) {
    return /^\d{4}-\d{2}-\d{2}$/.test(texto || '') && sumarDias(texto, 0) === texto;
}
