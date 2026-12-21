import client from './client';
import { fileToBase64 } from './base64';

export const getVentasDelDia = (fecha) => client.get('ventas/', { params: { fecha } });
// Resumen de cada día del periodo (también los que no tienen ventas).
export const getDiasVentas = (desde, hasta) => client.get('ventas/dias', { params: { desde, hasta } });
export const createVenta = (data) => client.post('ventas/', data);
// Todas o ninguna; para deshacer un borrado.
export const createVentas = (ventas) => client.post('ventas/multiples', { ventas });
export const updateVenta = (id, data) => client.put(`ventas/${id}/`, data);
export const deleteVenta = (id) => client.delete(`ventas/${id}/`);
export const deleteVentas = (ids) => client.post('ventas/delete-multiple/', { ids });

const cuerpoArchivo = async (file, fecha) => ({
    archivo_base64: await fileToBase64(file),
    nombre_archivo: file.name,
    fecha,
});

export const descargarEjemploVentas = () => client.get('ventas/ejemplo', { responseType: 'blob' });

// Qué pasaría al importar el archivo; no escribe nada.
export const revisarVentas = async (file, fecha) =>
    client.post('ventas/importar/revisar', await cuerpoArchivo(file, fecha));

// siExisten: 'reemplazar' | 'agregar' si la fecha ya tiene ventas; sin él, el
// backend responde 409 con `ventas_existentes` y no importa nada.
// equivalencias: { nombre del archivo: receta existente }; omitir: nombres del
// archivo que no se importan.
export const importVentas = async (file, fecha, siExisten = '', equivalencias = {}, omitir = []) =>
    client.post('ventas/importar/', {
        ...await cuerpoArchivo(file, fecha),
        si_existen: siExisten,
        equivalencias,
        omitir,
    });
