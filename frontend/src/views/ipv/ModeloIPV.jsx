import React, { useState, useEffect, useRef } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { Check, GripVertical, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Aviso, BotonAccion, Cargando, Combobox } from '@/components/app';
import ipvApi from '../../api/ipvApi';
import * as productoApi from '../../api/productoApi';
import areaApi from '../../api/areaApi';
import { useToast } from '../../contexts/ToastContext';
import { destellar } from '../../utils/movimiento';

// Orden y productos de un modelo, para saber si cambió respecto a lo guardado.
const huella = (modelo) => [...(modelo || [])].sort((a, b) => a.orden - b.orden).map(p => p.id).join();

const ModeloIPV = ({ onSinGuardar }) => {
    const showToast = useToast();
    const [areas, setAreas] = useState([]);
    const [productos, setProductos] = useState([]);
    const [modelos, setModelos] = useState({});
    const [selectedArea, setSelectedArea] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [saveError, setSaveError] = useState('');
    // Modelos tal como están en el servidor.
    const [guardados, setGuardados] = useState({});

    // El producto recién agregado va al final de la lista, que puede no verse:
    // se dice en qué renglón quedó, sin mover la vista del buscador.
    const [agregado, setAgregado] = useState(null);
    const [recien, setRecien] = useState(null);
    const listaRef = useRef(null);
    useEffect(() => {
        if (!recien) return;
        const fila = listaRef.current?.querySelector(`[data-producto="${CSS.escape(recien)}"]`);
        fila?.querySelectorAll('td').forEach(destellar);
        setRecien(null);
    }, [recien]);

    const cargarDatos = async () => {
        try {
            setLoading(true);
            setLoadError('');
            const [areasRes, productosRes, modelosRes] = await Promise.all([
                areaApi.obtenerTodos(),
                productoApi.obtenerProductos(),
                ipvApi.getModelos()
            ]);
            setAreas(areasRes.data);
            setProductos(productosRes.data);

            const modelosConOrden = {};
            for (const areaId in modelosRes.data) {
                modelosConOrden[areaId] = modelosRes.data[areaId].map(p => ({
                    id: p.producto_id,
                    orden: p.orden
                }));
            }
            setModelos(modelosConOrden);
            setGuardados(modelosConOrden);
        } catch (err) {
            console.error(err);
            setLoadError('Error al cargar los datos iniciales.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        cargarDatos();
    }, []);

    const sinGuardar = areas.filter(a => huella(modelos[a.id]) !== huella(guardados[a.id]));
    const nombres = sinGuardar.map(a => a.nombre).join('\n');
    useEffect(() => { onSinGuardar?.(nombres ? nombres.split('\n') : []); }, [nombres, onSinGuardar]);

    const handleSelectArea = (area) => {
        setSelectedArea(area);
        setAgregado(null);
    };

    const handleAddProducto = (productoId, producto) => {
        if (producto) {
            const areaId = selectedArea.id;
            const currentModel = modelos[areaId] || [];
            const ya = currentModel.some(p => p.id === producto.id);
            setAgregado({ id: producto.id, ya });
            if (!ya) {
                const newModel = [...currentModel, { id: producto.id, orden: currentModel.length }];
                setModelos(prev => ({ ...prev, [areaId]: newModel }));
            }
            // Si ya estaba, enseña dónde.
            setRecien(producto.id);
        }
    };

    const handleRemoveProducto = (productoId) => {
        const areaId = selectedArea.id;
        const currentModel = modelos[areaId] || [];
        let newModel = currentModel.filter(p => p.id !== productoId);
        // Re-assign the 'orden' property based on the new order
        newModel = newModel.map((item, index) => ({ ...item, orden: index }));
        setModelos(prev => ({ ...prev, [areaId]: newModel }));
    };

    const nombreDe = (arrastrado) => getProductoNombre(arrastrado.draggableId.slice(selectedArea.id.length + 1));

    // Lo que oye un lector de pantalla al arrastrar; sin esto, en inglés.
    const alEmpezar = (inicio, { announce }) =>
        announce(`Has cogido ${nombreDe(inicio)}, renglón ${inicio.source.index + 1}. Muévelo con las flechas y suéltalo con la barra espaciadora.`);
    const alMover = (paso, { announce }) => announce(paso.destination
        ? `${nombreDe(paso)}, renglón ${paso.destination.index + 1}.`
        : `${nombreDe(paso)} está fuera de la lista.`);

    const handleOnDragEnd = (result, { announce }) => {
        announce(result.reason === 'CANCEL' || !result.destination
            ? `Movimiento cancelado. ${nombreDe(result)} vuelve al renglón ${result.source.index + 1}.`
            : `${nombreDe(result)} soltado en el renglón ${result.destination.index + 1}.`);
        if (!result.destination) return;
        const areaId = selectedArea.id;
        const items = Array.from(modelos[areaId]);
        const [reorderedItem] = items.splice(result.source.index, 1);
        items.splice(result.destination.index, 0, reorderedItem);

        const updatedItems = items.map((item, index) => ({ ...item, orden: index }));
        setModelos(prev => ({ ...prev, [areaId]: updatedItems }));
    };

    const handleSaveChanges = async () => {
        if (!selectedArea) return;
        setSaving(true);
        setSaveError('');
        const areaId = selectedArea.id;
        const productosDelArea = modelos[areaId] || [];
        try {
            await ipvApi.guardarModelo({ area_id: areaId, productos: productosDelArea });
            setGuardados(prev => ({ ...prev, [areaId]: productosDelArea }));
            showToast('¡Modelo guardado con éxito!');
        } catch (err) {
            console.error(err);
            setSaveError('Error al guardar el modelo.');
        } finally {
            setSaving(false);
        }
    };

    if (loading && !areas.length) return <Cargando />;
    if (loadError) {
        return (
            <Aviso>
                {loadError}{' '}
                <Button variant="link" onClick={cargarDatos}>Reintentar</Button>
            </Aviso>
        );
    }

    const getProductoNombre = (productoId) => {
        const producto = productos.find(p => p.id === productoId);
        return producto ? `${producto.nombre} (${producto.unidad_medida})` : 'Producto no encontrado';
    };

    const modelo = selectedArea ? (modelos[selectedArea.id] || []).sort((a, b) => a.orden - b.orden) : [];

    const renglon = modelo.findIndex(p => p.id === agregado?.id) + 1;

    return (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[240px_minmax(0,1fr)]">
            <div>
                <h3 className="etiqueta mb-2">Áreas</h3>
                <div className="flex flex-col border border-regla" role="listbox" aria-label="Áreas">
                    {areas.map(area => {
                        const isActive = selectedArea?.id === area.id;
                        return (
                            <button
                                key={area.id}
                                type="button"
                                role="option"
                                aria-selected={isActive}
                                onClick={() => handleSelectArea(area)}
                                className={cn(
                                    'flex h-9 items-center border-b border-regla-fina px-3 text-left last:border-b-0',
                                    isActive ? 'bg-form font-semibold text-white' : 'hover:bg-form-suave'
                                )}
                            >
                                <span className="min-w-0 flex-1 truncate">{area.nombre}</span>
                                {sinGuardar.includes(area) && (
                                    <span className={cn('ml-2 shrink-0 text-[12px] font-semibold', isActive ? 'text-white' : 'text-aviso')}>
                                        sin guardar
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
            <div className="min-w-0">
                {selectedArea ? (
                    <>
                        <h3 className="mb-3 text-[15px] font-bold">Productos de {selectedArea.nombre}</h3>
                        {saveError && <Aviso onClose={() => setSaveError('')}>{saveError}</Aviso>}
                        <Combobox
                            opciones={productos}
                            etiquetaDe={(o) => `${o.nombre} (${o.unidad_medida})`}
                            onChange={handleAddProducto}
                            placeholder="Buscar un producto para agregarlo…"
                            vacio="No se encontraron productos."
                            aria-label="Agregar producto al modelo"
                            fijo
                        />
                        <p role="status" className="mt-1 min-h-5 text-[13px] text-tinta-2">
                            {renglon > 0 && `${agregado.ya ? 'Ya estaba' : 'Agregado'} en el renglón ${renglon}: ${getProductoNombre(agregado.id)}.`}
                        </p>
                        <div ref={listaRef} className="mt-2 border border-regla">
                            <table className="tabla">
                                <thead>
                                    <tr>
                                        <th scope="col" className="w-20"><span className="sr-only">Orden</span></th>
                                        <th scope="col">Producto</th>
                                        <th scope="col"><span className="sr-only">Acciones</span></th>
                                    </tr>
                                </thead>
                                <DragDropContext
                                    onDragStart={alEmpezar}
                                    onDragUpdate={alMover}
                                    onDragEnd={handleOnDragEnd}
                                    dragHandleUsageInstructions="Pulsa la barra espaciadora para coger el producto."
                                >
                                    <Droppable droppableId="productos">
                                        {(provided) => (
                                            <tbody {...provided.droppableProps} ref={provided.innerRef}>
                                                {modelo.length === 0 ? (
                                                    <tr>
                                                        <td colSpan="3" className="vacio">
                                                            Todavía no hay productos en este modelo.
                                                        </td>
                                                    </tr>
                                                ) : modelo.map((producto, index) => (
                                                    <Draggable key={`${selectedArea.id}-${producto.id}`} draggableId={`${selectedArea.id}-${producto.id}`} index={index}>
                                                        {(provided, snapshot) => (
                                                            <tr
                                                                ref={provided.innerRef}
                                                                data-producto={producto.id}
                                                                {...provided.draggableProps}
                                                                // Al arrastrar, el renglón sale de la tabla: sin
                                                                // `flex` sus columnas perderían el ancho.
                                                                className={cn('bg-hoja', snapshot.isDragging && 'flex items-center outline outline-form')}
                                                            >
                                                                <td className="w-20 text-[12px] text-form-media">
                                                                    <span
                                                                        {...provided.dragHandleProps}
                                                                        role="button"
                                                                        aria-label={`Mover ${getProductoNombre(producto.id)}`}
                                                                        className="inline-flex h-7 cursor-grab items-center gap-1 px-1"
                                                                    >
                                                                        <GripVertical className="size-3.5" aria-hidden="true" />
                                                                        {String(index + 1).padStart(2, '0')}
                                                                    </span>
                                                                </td>
                                                                <td className="w-full font-semibold">{getProductoNombre(producto.id)}</td>
                                                                <td className="w-[1%] text-right">
                                                                    <Button
                                                                        variant="destructive-outline"
                                                                        size="sm"
                                                                        onClick={() => handleRemoveProducto(producto.id)}
                                                                    >
                                                                        <Trash2 /> Quitar
                                                                    </Button>
                                                                </td>
                                                            </tr>
                                                        )}
                                                    </Draggable>
                                                ))}
                                                {provided.placeholder}
                                            </tbody>
                                        )}
                                    </Droppable>
                                </DragDropContext>
                            </table>
                        </div>
                        <p className="mt-2 text-[13px] text-tinta-2">Arrastra por el número para cambiar el orden en la hoja.</p>
                        <BotonAccion
                            className="mt-4"
                            ocupado={saving}
                            icono={<Check />}
                            textoOcupado="Guardando…"
                            onClick={handleSaveChanges}
                        >
                            Guardar modelo de {selectedArea.nombre}
                        </BotonAccion>
                    </>
                ) : (
                    <div className="flex h-full min-h-[160px] items-center justify-center border border-dashed border-regla px-6 text-center text-tinta-2">
                        Elige un área a la izquierda para configurar su modelo.
                    </div>
                )}
            </div>
        </div>
    );
};

export default ModeloIPV;
