import apiClient from './client';

// Negocios de esta instalación, cada uno con su propia base de datos. Solo en
// escritorio: en la versión web `listar` responde { disponible: false }.
// Renombrar el negocio abierto se hace con configuracionApi.actualizarNombre.
const negocioApi = {
  listar: () => apiClient.get('/negocios'),
  crear: (nombre) => apiClient.post('/negocios', { nombre }),
  activar: (id) => apiClient.post(`/negocios/${id}/activar`),
  quitar: (id) => apiClient.delete(`/negocios/${id}`),
};

export default negocioApi;
