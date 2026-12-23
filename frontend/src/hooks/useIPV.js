import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import ipvApi from '../api/ipvApi';
import { obtenerProductos } from '../api/productoApi';
import { formatDateLocal } from '../utils/date';
import { fmtCantidad, fmtDiferencia } from '../utils/numero';
import { useToast } from '../contexts/ToastContext';

// Cifras del reporte con tres decimales y coma, como en pantalla: los valores
// crudos (sobre todo el consumo calculado por el backend) pueden traer muchas
// cifras de coma flotante.
const fmt3 = fmtCantidad;

// Nombre legible de cada campo, para las notas del reporte.
const ETIQUETA_CAMPO = {
    inicio: 'Inicio',
    entradas: 'Entradas',
    consumo: 'Consumo',
    merma: 'Merma',
    otras_salidas: 'Otras salidas',
    final_fisico: 'Final físico',
    diferencia: 'Diferencia',
};

// Los campos con los que el servidor calcula final_teorico y diferencia.
const CAMPOS_ENTRADA = ['inicio', 'entradas', 'consumo', 'merma', 'otras_salidas', 'final_fisico'];

const clave = (item) => `${item.area_id}|${item.producto_id}`;

const filaParaApi = (item) => {
    const it = { ...item };
    if (it.comentarios) it.comentario = JSON.stringify(it.comentarios);
    return it;
};

// "No se pudo guardar la hoja: <motivo>. <qué hacer>". El motivo es el
// mensaje del servidor (errores de dominio) o la falta de conexión.
const mensajeError = (err, accion, siguiente) => {
    const motivo = err?.response?.data?.error
        || (err?.response ? `el servidor respondió con un error (${err.response.status})` : 'no hay conexión con el servidor');
    return `No se pudo ${accion}: ${motivo}. ${siguiente}`;
};

const mismaCifra = (a, b) => Math.abs(Number(a || 0) - Number(b || 0)) <= 0.0005;

export const useIPV = () => {
    const showToast = useToast();
    const [fecha, setFecha] = useState('');
    const [inventario, setInventario] = useState({});
    const [productos, setProductos] = useState([]);
    const [loading, setLoading] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState('');
    const [inventarioAnterior, setInventarioAnterior] = useState(null);
    // ¿Hay una hoja guardada para `fecha`? Distingue "nueva" de "guardada".
    const [existeRegistro, setExisteRegistro] = useState(false);
    // Si el día anterior NO tiene un registro guardado, /ipv/estado igual
    // responde 200 con una plantilla (inicio arrastrado del último cierre
    // real, pero final_fisico en 0 porque no hay cierre que poner). Sin esta
    // bandera, esa plantilla se confundiría con un cierre real de 0 y
    // generaría una falsa "Diferencia con cierre anterior" en el reporte.
    const [diaAnteriorConRegistro, setDiaAnteriorConRegistro] = useState(false);

    // Copia siempre al día de la hoja. Todo cambio pasa por `actualizar`, que
    // la pone al momento: así guardar (o recalcular) justo después de escribir
    // en una casilla lee la última cifra aunque React aún no haya repintado.
    const inventarioRef = useRef(inventario);
    const actualizar = useCallback((fn) => {
        const nuevo = typeof fn === 'function' ? fn(inventarioRef.current) : fn;
        inventarioRef.current = nuevo;
        setInventario(nuevo);
    }, []);

    useEffect(() => {
        const fetchProductos = async () => {
            try {
                const response = await obtenerProductos();
                setProductos(response.data);
            } catch (error) {
                console.error("Error al cargar productos", error);
                setError("No se pudieron cargar los productos: la unidad de medida no aparecerá en la hoja ni en el reporte. Recarga la página para intentarlo de nuevo.");
            }
        };
        fetchProductos();
    }, []);

    // Pone en la hoja final_teorico y diferencia calculados por el servidor.
    // Solo en los renglones cuyas cifras siguen siendo las que se enviaron: si
    // se volvió a editar mientras tanto, ese renglón ya tiene otro cálculo en
    // camino. Con `conId`, además el id asignado al guardar.
    const aplicarCalculados = useCallback((filas, conId = false) => {
        const porClave = new Map(filas.map(d => [clave(d), d]));
        actualizar(prev => {
            const nuevo = {};
            for (const areaNombre in prev) {
                nuevo[areaNombre] = prev[areaNombre].map(item => {
                    const d = porClave.get(clave(item));
                    if (!d) return item;
                    const conId_ = conId && d.id ? { id: d.id } : {};
                    const vigente = CAMPOS_ENTRADA.every(c => Number(item[c] || 0) === Number(d[c] || 0));
                    if (!vigente) return { ...item, ...conId_ };
                    return { ...item, ...conId_, final_teorico: d.final_teorico, diferencia: d.diferencia };
                });
            }
            return nuevo;
        });
    }, [actualizar]);

    // Recálculo de las columnas (7) y (8) en el servidor, que es la única
    // fuente de la fórmula. Se agrupan los cambios de un instante en una sola
    // petición con solo los renglones tocados.
    const pendientesRef = useRef(new Set());
    const temporizadorRef = useRef(null);

    // Recálculo en curso, para poder esperarlo (ver esperarRecalculo).
    const enCursoRef = useRef(null);

    const recalcularPendientes = useCallback(async () => {
        temporizadorRef.current = null;
        const claves = pendientesRef.current;
        pendientesRef.current = new Set();
        const filas = Object.values(inventarioRef.current).flat().filter(it => claves.has(clave(it)));
        if (filas.length === 0) return;
        const peticion = (async () => {
            try {
                const { data } = await ipvApi.calcular(filas.map(filaParaApi));
                aplicarCalculados(data);
            } catch (err) {
                console.error(err);
                setError(mensajeError(err, 'recalcular las diferencias', 'Vuelve a escribir la última cifra o recarga la hoja.'));
            }
        })();
        enCursoRef.current = peticion;
        await peticion;
        if (enCursoRef.current === peticion) enCursoRef.current = null;
    }, [aplicarCalculados]);

    // Espera a que las columnas (7) y (8) estén al día: lanza ya el recálculo
    // que esperaba su pausa y aguarda el que esté en curso. Para el reporte,
    // que no debe salir con la diferencia de antes de la última cifra.
    const esperarRecalculo = useCallback(async () => {
        if (temporizadorRef.current) {
            clearTimeout(temporizadorRef.current);
            await recalcularPendientes();
        }
        while (enCursoRef.current) await enCursoRef.current;
    }, [recalcularPendientes]);

    const programarRecalculo = useCallback((claves) => {
        claves.forEach(c => pendientesRef.current.add(c));
        clearTimeout(temporizadorRef.current);
        temporizadorRef.current = setTimeout(recalcularPendientes, 150);
    }, [recalcularPendientes]);

    useEffect(() => () => clearTimeout(temporizadorRef.current), []);

    const handleCargarDatos = useCallback(async (fechaACargar) => {
        if (!fechaACargar) {
            setError('Elige una fecha para abrir su hoja.');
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
            const registros = responseRegistros?.data || [];
            setDiaAnteriorConRegistro(registros.some(r => r.fecha === fechaAnteriorString));
            const existe = registros.some(r => r.fecha === fechaACargar);
            setExisteRegistro(existe);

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
            quitarRef.current = [];
            actualizar(inventarioConComentariosParseados);

            if (responseAnterior) {
                setInventarioAnterior(responseAnterior.data);
            } else {
                setInventarioAnterior(null);
            }
            return { datos: inventarioConComentariosParseados, existe };
        } catch (err) {
            console.error(err);
            setError(mensajeError(err, 'abrir la hoja', 'Recarga la página para intentarlo de nuevo.'));
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    // Pone el consumo calculado (clave "producto|área") en la hoja y
    // recalcula los renglones que cambiaron. Lo que no viene es cero: ninguna
    // venta del día lo gasta.
    const aplicarConsumo = useCallback((consumos) => {
        const cambiados = [];
        actualizar(prev => {
            const nuevo = {};
            for (const areaNombre in prev) {
                nuevo[areaNombre] = prev[areaNombre].map(item => {
                    const k = `${item.producto_id}|${item.area_id}`;
                    const consumo = consumos[k] || 0;
                    if (mismaCifra(item.consumo, consumo)) return item;
                    cambiados.push(clave(item));
                    return { ...item, consumo };
                });
            }
            return nuevo;
        });
        if (cambiados.length) programarRecalculo(cambiados);
    }, [actualizar, programarRecalculo]);

    // Mismo criterio que estadoHoja en venta_dias.go.
    const consumoDistinto = (inv, consumos) => Object.values(inv).some(area => area.some(item =>
        !mismaCifra(item.consumo, consumos[`${item.producto_id}|${item.area_id}`])
    ));

    // Al abrir la hoja: si el día no tiene hoja guardada, el consumo sale de
    // las ventas sin que nadie tenga que pedirlo. Si ya está guardada y las
    // ventas cambiaron después, no se toca: se avisa para que se decida.
    // Devuelve 'aplicado' | 'cambiado' | 'igual' | null.
    const abrirHoja = useCallback(async (fechaACargar) => {
        const cargado = await handleCargarDatos(fechaACargar);
        if (!cargado) return null;
        let consumos;
        try {
            ({ data: consumos } = await ipvApi.calcularConsumo(fechaACargar));
        } catch (err) {
            console.error(err);
            setError(mensajeError(err, 'calcular el consumo de las ventas', 'Usa «Más acciones › Recalcular consumo» para intentarlo de nuevo.'));
            return null;
        }
        if (!consumoDistinto(cargado.datos, consumos)) return 'igual';
        if (cargado.existe) return 'cambiado';
        aplicarConsumo(consumos);
        return 'aplicado';
    }, [handleCargarDatos, aplicarConsumo]);

    const handleCalcularConsumo = useCallback(async () => {
        if (!fecha) {
            setError('Elige una fecha antes de calcular el consumo.');
            return false;
        }
        setLoading(true);
        setError('');
        try {
            const { data: consumos } = await ipvApi.calcularConsumo(fecha);
            if (Object.keys(consumos).length === 0 && !consumoDistinto(inventarioRef.current, consumos)) {
                showToast('Este día no tiene ventas importadas: el consumo se queda en cero.', 'warning');
                return false;
            }
            aplicarConsumo(consumos);
            showToast('Consumo recalculado con las ventas del día.');
            return true;
        } catch (err) {
            console.error(err);
            setError(mensajeError(err, 'calcular el consumo', 'Vuelve a intentarlo desde «Más acciones».'));
            return false;
        } finally {
            setLoading(false);
        }
    }, [fecha, showToast, aplicarConsumo]);

    // Renglones ("fecha|área|producto") que se borrarán al guardar.
    const quitarRef = useRef([]);

    // Qué habría que cambiar para que la hoja guardada siga el modelo actual.
    // No toca la hoja: devuelve null si falló.
    const consultarAjuste = useCallback(async () => {
        setError('');
        try {
            const { data } = await ipvApi.ajusteModelo(fecha);
            return data;
        } catch (err) {
            console.error(err);
            setError(mensajeError(err, 'ajustar la hoja al modelo', 'Vuelve a intentarlo desde «Más acciones».'));
            return null;
        }
    }, [fecha]);

    // Aplica en pantalla el ajuste: quita los productos que ya no están en el
    // modelo, agrega los que faltan y ordena cada área como su modelo. Las
    // cifras de los demás no se tocan. Devuelve false si ya es otra hoja.
    const aplicarAjuste = useCallback((ajuste) => {
        const actuales = Object.values(inventarioRef.current).flat();
        // Si mientras tanto se cambió de día, no se mezclan las hojas.
        if (ajuste.nuevas.some(f => actuales.some(a => a.fecha !== f.fecha))) return false;
        const claves = new Set(actuales.map(clave));
        const sobran = new Set(ajuste.sobran);
        const referencia = (item) => `${item.fecha}|${item.area_id}|${item.producto_id}`;
        quitarRef.current = ajuste.sobran;
        actualizar(prev => {
            const nuevo = {};
            for (const areaNombre in prev) {
                nuevo[areaNombre] = prev[areaNombre].filter(item => !sobran.has(referencia(item)));
            }
            ajuste.nuevas.filter(f => !claves.has(clave(f))).forEach(f => {
                nuevo[f.area_nombre] = [...(nuevo[f.area_nombre] || []), { ...f, comentarios: {} }];
            });
            for (const areaNombre in nuevo) {
                const posicion = (item) => (ajuste.orden[item.area_id] || []).indexOf(item.producto_id);
                nuevo[areaNombre].sort((a, b) => posicion(a) - posicion(b));
            }
            return nuevo;
        });
        return true;
    }, [actualizar]);

    // Pone a cero lo que se escribe a mano (y borra los comentarios) de un área,
    // o de toda la hoja si no se indica. El consumo se conserva: sale de las
    // ventas, no de lo que se cuenta. Las columnas (7) y (8) se recalculan.
    const handleLimpiarDatos = useCallback((soloArea) => {
        const tocados = [];
        actualizar(prevInventario => {
            const inventarioLimpio = { ...prevInventario };
            for (const areaNombre in inventarioLimpio) {
                if (soloArea && areaNombre !== soloArea) continue;
                inventarioLimpio[areaNombre] = inventarioLimpio[areaNombre].map(item => {
                    tocados.push(clave(item));
                    return {
                        ...item,
                        inicio: 0,
                        entradas: 0,
                        merma: 0,
                        otras_salidas: 0,
                        final_fisico: 0,
                        comentarios: {}
                    };
                });
            }
            return inventarioLimpio;
        });
        if (tocados.length) programarRecalculo(tocados);
    }, [actualizar, programarRecalculo]);

    // Cierre (final físico) del día anterior por área y producto, solo si ese
    // día tiene hoja guardada: sirve para avisar de un inicio que no cuadra.
    const cierresAnteriores = useMemo(() => {
        if (!diaAnteriorConRegistro || !inventarioAnterior) return {};
        const r = {};
        for (const areaNombre in inventarioAnterior) {
            r[areaNombre] = Object.fromEntries(
                inventarioAnterior[areaNombre].map(it => [it.producto_id, Number(it.final_fisico) || 0])
            );
        }
        return r;
    }, [diaAnteriorConRegistro, inventarioAnterior]);

    // Pone como inicio el cierre del día anterior en los productos del área
    // que no cuadran. Devuelve cuántos cambió.
    const usarCierresAnteriores = useCallback((areaNombre) => {
        const cierres = cierresAnteriores[areaNombre];
        if (!cierres) return 0;
        const tocados = [];
        actualizar(prev => ({
            ...prev,
            [areaNombre]: prev[areaNombre].map(item => {
                const c = cierres[item.producto_id];
                if (c === undefined || mismaCifra(item.inicio, c)) return item;
                tocados.push(clave(item));
                return { ...item, inicio: c };
            }),
        }));
        if (tocados.length) programarRecalculo(tocados);
        return tocados.length;
    }, [cierresAnteriores, actualizar, programarRecalculo]);

    // Vuelve a poner una copia anterior de la hoja (deshacer "Limpiar datos").
    const restaurarInventario = useCallback((copia) => {
        actualizar(copia);
    }, []);

    // Guarda la hoja y pone en pantalla lo que guardó el servidor (que
    // recalcula final_teorico y diferencia): lo que se ve es lo que quedó.
    const handleGuardar = useCallback(async () => {
        clearTimeout(temporizadorRef.current);
        pendientesRef.current = new Set();
        setGuardando(true);
        setError('');
        try {
            const dataToSave = Object.values(inventarioRef.current).flat().map(filaParaApi);
            const { data } = await ipvApi.guardar(dataToSave, quitarRef.current);
            quitarRef.current = [];
            if (Array.isArray(data)) aplicarCalculados(data, true);
            setExisteRegistro(true);
            return new Date();
        } catch (err) {
            console.error(err);
            const msg = mensajeError(err, 'guardar la hoja', 'Tus cifras siguen en pantalla: vuelve a pulsar «Guardar hoja».');
            setError(msg);
            showToast('No se pudo guardar la hoja.', 'danger');
            return null;
        } finally {
            setGuardando(false);
        }
    }, [showToast, aplicarCalculados]);

    const handleItemChange = useCallback((areaNombre, productoId, field, value) => {
        const area = inventarioRef.current[areaNombre];
        const original = area ? area.find(item => item.producto_id === productoId) : null;
        if (!original) return;
        const numericValue = Math.max(0, Number(value) || 0);
        actualizar(prevInventario => {
            const prevArea = prevInventario[areaNombre];
            const itemIndex = prevArea ? prevArea.findIndex(item => item.producto_id === productoId) : -1;
            if (itemIndex === -1) return prevInventario;
            const nuevaArea = [...prevArea];
            nuevaArea[itemIndex] = { ...nuevaArea[itemIndex], [field]: numericValue };
            return { ...prevInventario, [areaNombre]: nuevaArea };
        });
        programarRecalculo([clave(original)]);
    }, [programarRecalculo]);

    const handleCommentChange = useCallback((areaNombre, productoId, field, comment) => {
        actualizar(prevInventario => {
            const area = prevInventario[areaNombre];
            const itemIndex = area ? area.findIndex(item => item.producto_id === productoId) : -1;
            if (itemIndex === -1) return prevInventario;
            const nuevaArea = [...area];
            const item = nuevaArea[itemIndex];
            nuevaArea[itemIndex] = { ...item, comentarios: { ...item.comentarios, [field]: comment } };
            return { ...prevInventario, [areaNombre]: nuevaArea };
        });
    }, []);

    // Lee la copia al día de la hoja (no el estado de este render): se llama
    // justo después de esperarRecalculo.
    const buildReportData = useCallback(() => {
        const inventario = inventarioRef.current;
        const reporte = { fecha, areas: {}, resumen: {}, notas: {} };
        const productosMap = new Map(productos.map(p => [p.id, p]));

        for (const areaNombre in inventario) {
            if (!reporte.areas[areaNombre]) reporte.areas[areaNombre] = [];
            if (!reporte.resumen[areaNombre]) {
                reporte.resumen[areaNombre] = { faltantes: [], sobrantes: [], mermas: [] };
            }

            inventario[areaNombre].forEach(item => {
                const producto = productosMap.get(item.producto_id);
                const um = producto?.unidad_medida || '—';

                if (item.comentarios) {
                    if (!reporte.notas[areaNombre]) reporte.notas[areaNombre] = [];
                    for (const [campo, texto] of Object.entries(item.comentarios)) {
                        if (texto && texto.trim()) {
                            const cantidad = campo === 'diferencia' ? fmtDiferencia(item[campo]) : fmt3(item[campo]);
                            const etiqueta = ETIQUETA_CAMPO[campo] || campo;
                            const nota = `${item.producto_nombre}, ${etiqueta} ${cantidad} ${um}: ${texto}`;
                            reporte.notas[areaNombre].push(nota);
                        }
                    }
                }

                let inicioNoCuadra = false;
                if (diaAnteriorConRegistro && inventarioAnterior && inventarioAnterior[areaNombre]) {
                    const itemAnterior = inventarioAnterior[areaNombre].find(p => p.producto_id === item.producto_id);
                    if (itemAnterior && item.inicio !== itemAnterior.final_fisico) {
                        inicioNoCuadra = true;
                        if (!reporte.notas[areaNombre]) reporte.notas[areaNombre] = [];
                        const diffNota = `Diferencia con cierre anterior para ${item.producto_nombre}: Inicio: ${fmt3(item.inicio)}, Cierre anterior: ${fmt3(itemAnterior.final_fisico)}`;
                        reporte.notas[areaNombre].push(diffNota);
                    }
                }

                reporte.areas[areaNombre].push({
                    producto: item.producto_nombre, um, inicioNoCuadra, inicio: fmt3(item.inicio), entradas: fmt3(item.entradas),
                    consumo: fmt3(item.consumo), merma: fmt3(item.merma), otras_salidas: fmt3(item.otras_salidas),
                    final_teorico: fmt3(item.final_teorico), final_fisico: fmt3(item.final_fisico), diferencia: fmtDiferencia(item.diferencia)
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
    }, [inventarioAnterior, diaAnteriorConRegistro, productos, fecha]);

    return {
        fecha,
        setFecha,
        inventario,
        loading,
        guardando,
        error,
        setError,
        existeRegistro,
        handleCargarDatos,
        abrirHoja,
        handleCalcularConsumo,
        handleLimpiarDatos,
        consultarAjuste,
        aplicarAjuste,
        restaurarInventario,
        cierresAnteriores,
        usarCierresAnteriores,
        handleGuardar,
        handleItemChange,
        handleCommentChange,
        buildReportData,
        esperarRecalculo,
        productos
    };
};
