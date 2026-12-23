import apiClient from './client';

// API para gestionar el Inventario Diario (IPV).
const ipvApi = {
  // Obtiene el estado del inventario para una fecha específica.
  getEstado: (fecha) => {
    return apiClient.get(`/ipv/estado?fecha=${fecha}`);
  },

  // Solicita el cálculo del consumo basado en las ventas de una fecha.
  calcularConsumo: (fecha) => {
    return apiClient.get(`/ipv/calcular-consumo?fecha=${fecha}`);
  },

  // Diferencias entre la hoja guardada de una fecha y el modelo actual.
  ajusteModelo: (fecha) => {
    return apiClient.get(`/ipv/ajuste-modelo?fecha=${fecha}`);
  },

  // Guarda el estado completo del inventario para una fecha.
  // «quitar» son los renglones que se borran de la hoja al guardar.
  guardar: (data, quitar = []) => {
    const params = new URLSearchParams(quitar.map(q => ['quitar', q]));
    return apiClient.post(quitar.length ? `/ipv/guardar?${params}` : '/ipv/guardar', data);
  },

  // Recalcula final_teorico y diferencia en el servidor (sin persistir).
  calcular: (data) => {
    return apiClient.post('/ipv/calcular', data);
  },

  // Obtiene los modelos de IPV.
  getModelos: () => {
    return apiClient.get('/ipv/modelos');
  },

  // Guarda un modelo de IPV para un área.
  guardarModelo: (modelo) => {
    return apiClient.post('/ipv/modelos', modelo);
  },

  // Obtiene todos los registros de IPV.
  getRegistros: () => {
    return apiClient.get('/ipv/registros');
  },

  // Genera un reporte de IPV para una fecha.
  generarReporte: (fecha) => {
    return apiClient.get(`/ipv/reporte?fecha=${fecha}`);
  }
};

export default ipvApi;
