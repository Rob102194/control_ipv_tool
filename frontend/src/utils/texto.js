import { fmtEntero } from './numero';

// "1 venta", "3 ventas", "1.250 ventas"
export const plural = (n, uno, varios) => `${fmtEntero(n)} ${n === 1 ? uno : varios}`;

// Para buscar sin importar tildes ni mayúsculas: «Tónica» = «tonica».
export const normalizar = (t) =>
    String(t || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

// Motivo de un fallo de la API en español llano.
export const motivoDe = (err) =>
    err?.response?.data?.error || 'No hay conexión con el servidor. Inténtalo de nuevo.';
