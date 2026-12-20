import React, { useState, useEffect } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { Check, GripVertical, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Aviso, BotonAccion, Cargando, Combobox } from '@/components/app';
import ipvApi from '../../api/ipvApi';
import * as productoApi from '../../api/productoApi';
import areaApi from '../../api/areaApi';
import { useToast } from '../../contexts/ToastContext';

const ModeloIPV = () => {
    const showToast = useToast();
    const [areas, setAreas] = useState([]);
    const [productos, setProductos] = useState([]);
    const [modelos, setModelos] = useState({});
    const [selectedArea, setSelectedArea] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [saveError, setSaveError] = useState('');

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

    const handleSelectArea = (area) => {
        setSelectedArea(area);
    };

    const handleAddProducto = (productoId, producto) => {
        if (producto) {
            const areaId = selectedArea.id;
            const currentModel = modelos[areaId] || [];
            if (!currentModel.find(p => p.id === producto.id)) {
                const newModel = [...currentModel, { id: producto.id, orden: currentModel.length }];
                setModelos(prev => ({ ...prev, [areaId]: newModel }));
            }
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

    const handleOnDragEnd = (result) => {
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
        try {
            await ipvApi.guardarModelo({
                area_id: selectedArea.id,
                productos: modelos[selectedArea.id] || []
            });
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
                                <span className="truncate">{area.nombre}</span>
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
                        <div className="mt-3 border border-regla">
                            <table className="tabla">
                                <thead>
                                    <tr>
                                        <th scope="col" className="w-10"><span className="sr-only">Orden</span></th>
                                        <th scope="col">Producto</th>
                                        <th scope="col"><span className="sr-only">Acciones</span></th>
                                    </tr>
                                </thead>
                                <DragDropContext onDragEnd={handleOnDragEnd}>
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
                                                                {...provided.draggableProps}
                                                                {...provided.dragHandleProps}
                                                                className={cn('cursor-grab bg-hoja', snapshot.isDragging && 'outline outline-form')}
                                                            >
                                                                <td className="text-[12px] text-form-media">
                                                                    <span className="inline-flex items-center gap-1">
                                                                        <GripVertical className="size-3.5" aria-hidden="true" />
                                                                        {String(index + 1).padStart(2, '0')}
                                                                    </span>
                                                                </td>
                                                                <td className="font-semibold">{getProductoNombre(producto.id)}</td>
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
                        <p className="mt-2 text-[13px] text-tinta-2">Arrastra los renglones para cambiar el orden en la hoja.</p>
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
