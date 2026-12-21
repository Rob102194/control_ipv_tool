// Último periodo visto en la lista de días, para que «Ventas» en las migas de un
// día vuelva a él. Módulo y no contexto: solo se lee al pintar el enlace.
let hasta = '';

export const recordarPeriodo = (fecha) => { hasta = fecha; };

export const rutaListaVentas = () => (hasta ? `/ventas?hasta=${hasta}` : '/ventas');
