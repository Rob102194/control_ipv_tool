import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Check, PackagePlus, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Aviso, BotonAccion, Campo, Cargando, Combobox, Encabezado, Modal, Pagina, Selector } from '@/components/app';
import { Formik } from 'formik';
import * as Yup from 'yup';
// Importaciones de la API
import recetaApi from '../../api/recetaApi';
import { paraEditar } from '../../utils/numero';
import * as productoApi from '../../api/productoApi';
import areaApi from '../../api/areaApi';
import ProductoForm from '../productos/ProductoForm';
import { GuardaSalida } from '../../utils/cambiosSinGuardar';

// Cantidad por receta: con coma o punto y los decimales que hagan falta. No se
// redondea, para no cambiar al guardar una receta que ya los tenga.
const aNumero = (texto) => Number(String(texto).trim().replace(',', '.'));
const errorDeCantidad = (texto) => {
  const t = String(texto ?? '').trim();
  if (!t) return null; // lo dice `required`
  // «1.000» puede ser mil o uno: no se adivina (igual que en la hoja).
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) return 'Escríbela sin punto de miles, o con coma decimal';
  if (!/^(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) return 'Escribe un número, por ejemplo 0,25';
  return aNumero(t) > 0 ? null : 'La cantidad debe ser mayor que 0';
};

// Esquema de validación con Yup para el formulario de recetas
const recetaSchema = Yup.object().shape({
  nombre: Yup.string().required('El nombre es requerido'),
  activa: Yup.boolean().required(),
  ingredientes: Yup.array().of(
    Yup.object().shape({
      producto_id: Yup.string().required('Seleccione un producto'),
      area_id: Yup.string().required('Seleccione un área'),
      cantidad: Yup.string()
        .required('Ingrese la cantidad')
        .test('cantidad', function (valor) {
          const motivo = errorDeCantidad(valor);
          return motivo ? this.createError({ message: motivo }) : true;
        })
    })
  )
});

// Componente de formulario para crear y editar recetas
const RecetaForm = () => {
  // Hooks de React Router para navegación y parámetros de URL
  const navigate = useNavigate();
  const { id } = useParams(); // Obtiene el ID de la receta si se está editando

  // Estados del componente
  const [loading, setLoading] = useState(!!id); // Muestra spinner si se está editando (cargando datos)
  const [saving, setSaving] = useState(false); // Muestra spinner en el botón de guardar
  const [error, setError] = useState(''); // Almacena mensajes de error
  const [productos, setProductos] = useState([]); // Lista de productos para los select
  const [areas, setAreas] = useState([]); // Lista de áreas para los select
  const [showProductoModal, setShowProductoModal] = useState(false);
  const permitirSalirRef = useRef(null);

  // Efecto para cargar datos necesarios (productos, áreas y la receta si se edita)
  useEffect(() => {
    const cargarDependencias = async () => {
      try {
        // Carga productos y áreas en paralelo
        const [productosRes, areasRes] = await Promise.all([
          productoApi.obtenerProductos(),
          areaApi.obtenerTodos()
        ]);
        
        setProductos(productosRes.data);
        setAreas(areasRes.data);
        
        // Si hay un ID, carga los datos de la receta a editar
        if (id) {
          const recetaRes = await recetaApi.obtenerPorId(id);
          setInitialValues({
            ...recetaRes.data,
            ingredientes: (recetaRes.data.ingredientes || [])
              .map(i => ({ ...i, cantidad: paraEditar(i.cantidad) }))
          });
        }
      } catch (err) {
        setError('Error al cargar datos');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    
    cargarDependencias();
  }, [id]); // Se ejecuta cuando cambia el ID

  const handleProductoCreado = async () => {
    setShowProductoModal(false);
    try {
      const productosRes = await productoApi.obtenerProductos();
      setProductos(productosRes.data);
    } catch (error) {
      setError('Error al recargar la lista de productos.');
    }
  };

  // Estado para los valores iniciales del formulario
  const [initialValues, setInitialValues] = useState({
    nombre: '',
    activa: true,
    ingredientes: []
  });

  // Maneja el envío del formulario
  const handleSubmit = async (values) => {
    setSaving(true);
    setError('');
    
    const datos = {
      ...values,
      ingredientes: values.ingredientes.map(i => ({ ...i, cantidad: aNumero(i.cantidad) })),
    };

    try {
      if (id) {
        // Actualiza la receta si existe un ID
        await recetaApi.actualizar(id, datos);
      } else {
        // Crea una nueva receta si no hay ID
        await recetaApi.crear(datos);
      }
      // navigate(-1) (no to('/recetas')) para volver exactamente a la URL de
      // origen, con su búsqueda/orden/filtro tal como se dejaron.
      permitirSalirRef.current?.();
      navigate(-1);
    } catch (err) {
      // Muestra el mensaje de error específico del backend si está disponible
      const errorMessage = err.response?.data?.error || 'Error al guardar la receta';
      setError(errorMessage);
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Cargando />;

  const errorDe = (touched, errors, index, campo) =>
    touched.ingredientes?.[index]?.[campo] && errors.ingredientes?.[index]?.[campo];

  return (
    <Pagina ancho="max-w-[900px]">
      <Encabezado
        titulo={id ? `Editar receta: ${initialValues.nombre}` : 'Nueva receta'}
        migas={<><Link to="/recetas" className="hover:text-form hover:underline">Recetas</Link> / {id ? 'Editar' : 'Nueva'}</>}
      />

      {error && <Aviso>{error}</Aviso>}

      <Formik
        initialValues={initialValues}
        validationSchema={recetaSchema}
        onSubmit={handleSubmit}
        enableReinitialize // Permite que el formulario se reinicialice si `initialValues` cambia
      >
        {({ values, errors, touched, dirty, handleChange, handleSubmit, setFieldValue }) => (
          <form onSubmit={handleSubmit} noValidate>
            <GuardaSalida hay={dirty} permitirRef={permitirSalirRef} />
            <div className="hoja mb-6 flex flex-wrap items-end gap-6 px-6 py-5">
              <Campo etiqueta="Nombre" error={touched.nombre && errors.nombre} className="min-w-[260px] flex-1">
                {({ id: campoId, invalid }) => (
                  <Input id={campoId} type="text" name="nombre" value={values.nombre} onChange={handleChange} aria-invalid={invalid || undefined} />
                )}
              </Campo>
              <div className="flex h-9 items-center gap-2.5">
                <Switch
                  id="activa"
                  checked={values.activa}
                  onCheckedChange={(v) => setFieldValue('activa', v)}
                />
                <Label htmlFor="activa" className="font-semibold">Activa</Label>
              </div>
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[17px] font-bold">Ingredientes</h2>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFieldValue('ingredientes', [...values.ingredientes, { id: crypto.randomUUID(), producto_id: '', area_id: '', cantidad: '1' }])}
                >
                  <Plus /> Agregar ingrediente
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowProductoModal(true)}>
                  <PackagePlus /> Crear producto
                </Button>
              </div>
            </div>

            {/* Muestra error general de ingredientes (ej. lista vacía) */}
            {touched.ingredientes && typeof errors.ingredientes === 'string' && (
              <Aviso>{errors.ingredientes}</Aviso>
            )}

            <div className="hoja mb-6">
              <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_120px_36px] gap-3 border-b border-form bg-form-suave px-4 py-2 max-sm:hidden">
                <span className="etiqueta">Producto</span>
                <span className="etiqueta">Área</span>
                <span className="etiqueta text-right">Cantidad</span>
                <span className="sr-only">Quitar</span>
              </div>
              {values.ingredientes.length === 0 && (
                <div className="px-6 py-8 text-center text-tinta-2">
                  Todavía no hay ingredientes. Usa «Agregar ingrediente» para empezar.
                </div>
              )}
              {values.ingredientes.map((ing, index) => {
                const errProducto = errorDe(touched, errors, index, 'producto_id');
                const errArea = errorDe(touched, errors, index, 'area_id');
                const errCantidad = errorDe(touched, errors, index, 'cantidad');
                return (
                  <div
                    className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_120px_36px] items-start gap-3 border-b border-regla-fina px-4 py-2.5 last:border-b-0 max-sm:grid-cols-[minmax(0,1fr)_96px_36px]"
                    key={ing.id ?? index}
                  >
                    <div className="max-sm:col-span-3">
                      <Combobox
                        opciones={productos}
                        value={ing.producto_id}
                        etiquetaDe={(o) => `${o.nombre} (${o.unidad_medida})`}
                        onChange={(productoId) => setFieldValue(`ingredientes.${index}.producto_id`, productoId)}
                        placeholder="Buscar un producto…"
                        vacio="No se encontraron productos."
                        aria-label={`Producto del ingrediente ${index + 1}`}
                        invalid={!!errProducto}
                      />
                      {errProducto && <p className="mt-1 text-[13px] font-medium text-faltante">{errProducto}</p>}
                    </div>
                    <div>
                      <Selector
                        name={`ingredientes.${index}.area_id`}
                        value={ing.area_id}
                        onChange={handleChange}
                        invalid={!!errArea}
                        aria-label={`Área del ingrediente ${index + 1}`}
                      >
                        <option value="">Elige un área</option>
                        {areas.map(a => (
                          <option key={a.id} value={a.id}>{a.nombre}</option>
                        ))}
                      </Selector>
                      {errArea && <p className="mt-1 text-[13px] font-medium text-faltante">{errArea}</p>}
                    </div>
                    <div>
                      <Input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        name={`ingredientes.${index}.cantidad`}
                        value={ing.cantidad}
                        onChange={handleChange}
                        aria-invalid={errCantidad ? true : undefined}
                        aria-label={`Cantidad del ingrediente ${index + 1}`}
                        className="text-right"
                      />
                      {errCantidad && <p className="mt-1 text-[13px] font-medium text-faltante">{errCantidad}</p>}
                    </div>
                    <Button
                      type="button"
                      variant="destructive-outline"
                      size="icon"
                      aria-label={`Quitar ${ing.producto_id ? 'ingrediente' : 'fila'}`}
                      title="Quitar"
                      onClick={() => {
                        const newIngs = [...values.ingredientes];
                        newIngs.splice(index, 1);
                        setFieldValue('ingredientes', newIngs);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 border-t border-form pt-4">
              <Button type="button" variant="secondary" onClick={() => navigate(-1)} disabled={saving}>
                Cancelar
              </Button>
              <BotonAccion type="submit" ocupado={saving} icono={<Check />} textoOcupado="Guardando…">
                Guardar receta
              </BotonAccion>
            </div>
          </form>
        )}
      </Formik>

      <Modal
        abierto={showProductoModal}
        onCerrar={() => setShowProductoModal(false)}
        titulo="Crear producto"
        descripcion="Queda disponible enseguida para elegirlo como ingrediente."
      >
        <ProductoForm onProductoCreado={handleProductoCreado} />
      </Modal>
    </Pagina>
  );
};

export default RecetaForm;
