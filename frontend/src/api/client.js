import axios from 'axios';

// URL base de la API. Por defecto es relativa ('/api'): funciona igual dentro
// del escritorio (Wails sirve el SPA y la API en el mismo origen) y en un
// despliegue web. En `npm run dev` el proxy de Vite (vite.config.js) redirige
// '/api' al servidor Go local. VITE_API_BASE_URL permite apuntar a otro host.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Id del negocio al que pertenece lo que se ve en pantalla: el de la primera
// respuesta tras cargar la página. Se devuelve en cada petición para que el
// backend rechace las de una pantalla que quedó abierta de otro negocio. Al
// cambiar de negocio se recarga la página entera, y esto vuelve a empezar.
let negocioId = null;

apiClient.interceptors.request.use(config => {
  if (negocioId) config.headers['X-Negocio-ID'] = negocioId;
  return config;
});

// Interceptor para manejar errores de respuesta de forma centralizada.
apiClient.interceptors.response.use(
  response => {
    negocioId ??= response.headers['x-negocio-id'] || null;
    return response;
  },
  error => {
    // Aquí se podrían manejar errores específicos, como 401, 403, 500, etc.
    // Por ejemplo, redirigir al login si se recibe un 401 Unauthorized.
    console.error('Error en la llamada a la API:', error.response?.data || error.message);
    
    // Rechaza la promesa para que el error pueda ser capturado por el llamador.
    return Promise.reject(error);
  }
);

export default apiClient;
