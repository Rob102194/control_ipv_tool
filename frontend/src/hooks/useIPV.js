import { useState, useEffect, useCallback } from 'react';
import ipvApi from '../api/ipvApi';
import { obtenerProductos } from '../api/productoApi';
import { formatDateLocal } from '../utils/date';
import { useToast } from '../contexts/ToastContext';

// Redondea a 3 decimales para el reporte: los valores crudos del inventario
// (sobre todo el consumo calculado por el backend) pueden traer muchas
// cifras de coma flotante.
const fmt3 = (n) => (Number(n) || 0).toFixed(3);

export const useIPV = () => {
    const showToast = useToast();
    const [fecha, setFecha] = useState('');
    const [inventario, setInventario] = useState({});
    const [productos, setProductos] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [inventarioAnterior, setInventarioAnterior] = useState(null);
    // Si el día anterior NO tiene un registro guardado, /ipv/estado igual
    // responde 200 con una plantilla (inicio arrastrado del último cierre
    // real, pero final_fisico en 0 porque no hay cierre que poner). Sin esta
    // bandera, esa plantilla se confundiría con un cierre real de 0 y
    // generaría una falsa "Diferencia con cierre anterior" en el reporte.
    const [diaAnteriorConRegistro, setDiaAnteriorConRegistro] = useState(false);

    useEffect(() => {
        const fetchProductos = async () => {
            try {
                const response = await obtenerProductos();
                setProductos(response.data);
            } catch (error) {
                console.error("Error al cargar productos", error);
                setError("No se pudieron cargar los productos, la UM no aparecerá en el reporte.");
            }
        };
        fetchProductos();
    }, []);

    const handleCargarDatos = useCallback(async (fechaACargar) => {
        if (!fechaACargar) {
            setError('Por favor, seleccione una fecha.');
            return null;
        }
        setLoading(true);
        setError('');

        const fechaParts = fechaACargar.split('-');
        const fechaObj = new Date(fechaParts[0], fechaParts[1] - 1, fechaParts[2]);
        fechaObj.setDate(fechaObj.getDate() - 1);
        const fechaAnteriorString = formatDateLocal(fechaObj);

        try {
            const [response, responseAnterior, responseRegistros] = await Promise.all([
                ipvApi.getEstado(fechaACargar),
                ipvApi.getEstado(fechaAnteriorString).catch(e => { console.error(e); return null; }),
                ipvApi.getRegistros().catch(e => { console.error(e); return null; }),
            ]);
            setDiaAnteriorConRegistro(
                !!responseRegistros?.data?.some(r => r.fecha === fechaAnteriorString)
            );

            const inventarioConComentariosParseados = response.data;
            for (const areaNombre in inventarioConComentariosParseados) {
                inventarioConComentariosParseados[areaNombre] = inventarioConComentariosParseados[areaNombre].map(item => {
                    try {
                        const comentarios = item.comentario ? JSON.parse(item.comentario) : {};
                        return { ...item, comentarios };
                    } catch (e) {
                        return { ...item, comentarios: {} };
                    }
                });
            }
            setInventario(inventarioConComentariosParseados);

            if (responseAnterior) {
                setInventarioAnterior(responseAnterior.data);
            } else {
                setInventarioAnterior(null);
            }
            return inventarioConComentariosParseados;
        } catch (err) {
            setError('Error al cargar los datos del inventario.');
            console.error(err);
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    const handleCalcularConsumo = useCallback(async () => {
        if (!fecha) {
            setError('Por favor, seleccione una fecha antes de calcular el consumo.');
            return false;
        }
        setLoading(true);
        try {
            const response = await ipvApi.calcularConsumo(fecha);
            const consumos = response.data;

            if (Object.keys(consumos).length === 0) {
                showToast('No se encontraron ventas para la fecha seleccionada. El consumo se mantendrá en cero.', 'warning');
            }
            
            setInventario(prevInventario => {
                const nuevoInventario = { ...prevInventario };
                Object.keys(consumos).forEach(key => {
                    const [productoId, areaId] = key.split('|');
                    for (const areaNombre in nuevoInventario) {
                        const area = nuevoInventario[areaNombre];
                        const itemIndex = area.findIndex(item => item.producto_id === productoId && item.area_id === areaId);
                        if (itemIndex > -1) {
                            area[itemIndex].consumo = consumos[key];
                        }
                    }
                });
                return nuevoInventario;
            });
            return Object.keys(consumos).length > 0;
        } catch (err) {
            setError('Error al calcular el consumo.');
            return false;
        } finally {
            setLoading(false);
        }
    }, [fecha, showToast]);

    // El cálculo de final_teorico y diferencia lo hace el backend (única fuente
    // de verdad). Antes se recalculaba aquí, duplicando la regla del servidor.
    const handleCalcularDiferencias = useCallback(async () => {
        const filas = Object.values(inventario).flat().map(item => {
            const it = { ...item };
            if (it.comentarios) it.comentario = JSON.stringify(it.comentarios);
            return it;
        });
        try {
            const { data } = await ipvApi.calcular(filas);
            const porClave = new Map(
                data.map(d => [`${d.area_id}|${d.producto_id}`, d])
            );
            setInventario(prevInventario => {
                const nuevoInventario = {};
                for (const areaNombre in prevInventario) {
                    nuevoInventario[areaNombre] = prevInventario[areaNombre].map(item => {
                        const d = porClave.get(`${item.area_id}|${item.producto_id}`);
                        if (!d) return item;
                        return { ...item, final_teorico: d.final_teorico, diferencia: d.diferencia };
                    });
                }
                return nuevoInventario;
            });
        } catch (err) {
            setError('Error al calcular las diferencias.');
            console.error(err);
        }
    }, [inventario]);

    const handleLimpiarDatos = useCallback(() => {
        setInventario(prevInventario => {
            const inventarioLimpio = { ...prevInventario };
            for (const areaNombre in inventarioLimpio) {
                inventarioLimpio[areaNombre] = inventarioLimpio[areaNombre].map(item => ({
                    ...item,
                    inicio: 0,
                    entradas: 0,
                    consumo: 0,
                    merma: 0,
                    otras_salidas: 0,
                    final_fisico: 0,
                    final_teorico: 0,
                    diferencia: 0,
                    comentarios: {}
                }));
            }
            return inventarioLimpio;
        });
    }, []);

    const handleGuardar = useCallback(async () => {
        setLoading(true);
        try {
            const dataToSave = Object.values(inventario).flat().map(item => {
                const newItem = { ...item };
                if (newItem.comentarios) {
                    newItem.comentario = JSON.stringify(newItem.comentarios);
                }
                return newItem;
            });

            await ipvApi.guardar(dataToSave);
            showToast('¡Registro de inventario guardado con éxito!');
            return true;
        } catch (err) {
            setError('Error al guardar el registro.');
            return false;
        } finally {
            setLoading(false);
        }
    }, [inventario, showToast]);

    const handleItemChange = useCallback((areaNombre, productoId, field, value) => {
        setInventario(prevInventario => {
            const area = prevInventario[areaNombre];
            const itemIndex = area ? area.findIndex(item => item.producto_id === productoId) : -1;
            if (itemIndex === -1) return prevInventario;
            const numericValue = Math.max(0, parseFloat(value) || 0);
            const nuevaArea = [...area];
            nuevaArea[itemIndex] = { ...nuevaArea[itemIndex], [field]: numericValue };
            return { ...prevInventario, [areaNombre]: nuevaArea };
        });
    }, []);

    const handleCommentChange = useCallback((areaNombre, productoId, field, comment) => {
        setInventario(prevInventario => {
            const area = prevInventario[areaNombre];
            const itemIndex = area ? area.findIndex(item => item.producto_id === productoId) : -1;
            if (itemIndex === -1) return prevInventario;
            const nuevaArea = [...area];
            const item = nuevaArea[itemIndex];
            nuevaArea[itemIndex] = { ...item, comentarios: { ...item.comentarios, [field]: comment } };
            return { ...prevInventario, [areaNombre]: nuevaArea };
        });
    }, []);

    const buildReportData = useCallback(() => {
        const reporte = { fecha, areas: {}, resumen: {}, notas: {} };
        const productosMap = new Map(productos.map(p => [p.id, p]));

        for (const areaNombre in inventario) {
            if (!reporte.areas[areaNombre]) reporte.areas[areaNombre] = [];
            if (!reporte.resumen[areaNombre]) {
                reporte.resumen[areaNombre] = { faltantes: [], sobrantes: [], mermas: [] };
            }

            inventario[areaNombre].forEach(item => {
                const producto = productosMap.get(item.producto_id);
                const um = producto ? producto.unidad_medida : 'N/A';

                if (item.comentarios) {
                    if (!reporte.notas[areaNombre]) reporte.notas[areaNombre] = [];
                    for (const [campo, texto] of Object.entries(item.comentarios)) {
                        if (texto && texto.trim()) {
                            const cantidad = fmt3(item[campo]);
                            const nota = `${item.producto_nombre} ${cantidad} ${um} ${campo}: ${texto}`;
                            reporte.notas[areaNombre].push(nota);
                        }
                    }
                }

                if (diaAnteriorConRegistro && inventarioAnterior && inventarioAnterior[areaNombre]) {
                    const itemAnterior = inventarioAnterior[areaNombre].find(p => p.producto_id === item.producto_id);
                    if (itemAnterior && item.inicio !== itemAnterior.final_fisico) {
                        if (!reporte.notas[areaNombre]) reporte.notas[areaNombre] = [];
                        const diffNota = `Diferencia con cierre anterior para ${item.producto_nombre}: Inicio: ${fmt3(item.inicio)}, Cierre anterior: ${fmt3(itemAnterior.final_fisico)}`;
                        reporte.notas[areaNombre].push(diffNota);
                    }
                }

                reporte.areas[areaNombre].push({
                    producto: item.producto_nombre, um, inicio: fmt3(item.inicio), entradas: fmt3(item.entradas),
                    consumo: fmt3(item.consumo), merma: fmt3(item.merma), otras_salidas: fmt3(item.otras_salidas),
                    final_teorico: fmt3(item.final_teorico), final_fisico: fmt3(item.final_fisico), diferencia: fmt3(item.diferencia)
                });

                if (item.diferencia < 0) {
                    reporte.resumen[areaNombre].faltantes.push({ producto: item.producto_nombre, cantidad: fmt3(Math.abs(item.diferencia)), um });
                } else if (item.diferencia > 0) {
                    reporte.resumen[areaNombre].sobrantes.push({ producto: item.producto_nombre, cantidad: fmt3(item.diferencia), um });
                }
                if (item.merma > 0) {
                    reporte.resumen[areaNombre].mermas.push({ producto: item.producto_nombre, cantidad: fmt3(item.merma), um });
                }
            });
        }
        return reporte;
    }, [inventario, inventarioAnterior, diaAnteriorConRegistro, productos, fecha]);

    return {
        fecha,
        setFecha,
        inventario,
        loading,
        error,
        handleCargarDatos,
        handleCalcularConsumo,
        handleCalcularDiferencias,
        handleLimpiarDatos,
        handleGuardar,
        handleItemChange,
        handleCommentChange,
        buildReportData
    };
};
