import apiClient from '../api/client';
import { fileToBase64 } from '../api/base64';

// Guarda un archivo generado por la app. En el navegador lo descarga; en la
// ventana de escritorio, que en macOS ignora las descargas, abre «Guardar
// como». Devuelve el mensaje que hay que mostrar ('' si el navegador ya lo
// enseña) o null si la persona canceló.
export async function guardarArchivo(datos, nombre) {
    const blob = new Blob([datos]);
    const { data } = await apiClient.get('/archivos');
    if (data.disponible) {
        // Sin límite de tiempo: la respuesta espera a que se cierre el diálogo.
        const res = await apiClient.post('/archivos',
            { nombre, archivo_base64: await fileToBase64(blob) },
            { timeout: 0 });
        return res.data.ruta ? `Guardado en ${res.data.ruta}` : null;
    }
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', nombre);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
    return '';
}
