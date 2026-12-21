import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Aviso, BotonAccion, Campo, Cargando, Encabezado, Pagina, Selector } from '@/components/app';
// Importaciones de la API de productos
import { obtenerProductoPorId, actualizarProducto, crearProducto } from '../../api/productoApi';
import { GuardaSalida } from '../../utils/cambiosSinGuardar';

// Lista de unidades de medida disponibles. "unidades" es la etiqueta
// canónica para ítems contables (bebidas, platos, etc.); "u" quedó
// unificado en ella (eran dos etiquetas para lo mismo, ver migración
// 00002_unifica_unidad_medida_unidades.sql).
const unidadesMedida = [
  'unidades',
  'kg',
  'l',
  'trago',
  'copa'
];

// "u" ya no se ofrece como opción (unificado en "unidades"), pero se
// traduce por si quedara algún valor así en datos no migrados.
const unidadAliases = { u: 'unidades' };

// Normaliza a minúsculas para que coincida con una opción del <select>: el
// backend siempre devuelve la unidad en MAYÚSCULAS, así que sin esto el
// valor cargado nunca calza con ninguna <option> (comparación sensible a
// mayúsculas) y el desplegable queda mostrando la primera opción en vez del
// valor real guardado.
function normalizarUnidad(valor) {
  const v = (valor || '').trim().toLowerCase();
  return unidadAliases[v] || v;
}

// Componente de formulario para crear y editar productos
const ProductoForm = ({ onProductoCreado }) => {
  // Hooks para navegación y parámetros de URL
  const navigate = useNavigate();
  // useParams() toma los parámetros de la ruta que más cerca coincide en el
  // árbol, aunque este componente esté embebido como modal (p. ej. el botón
  // "Crear Producto" de RecetaForm en /recetas/editar/:id) — en ese caso
  // devolvería el id de la RECETA, no de un producto. Cuando se usa como
  // modal de creación rápida (onProductoCreado presente), ignoramos el
  // parámetro de ruta: este formulario siempre crea, nunca edita.
  const params = useParams();
  const id = onProductoCreado ? undefined : params.id;

  // Estado para el producto, carga, guardado y errores
  const [producto, setProducto] = useState({
    nombre: '',
    unidad_medida: unidadesMedida[0]
  });
  const [loading, setLoading] = useState(false);
  // Lo que hay guardado, para preguntar antes de salir con cambios.
  const [inicial, setInicial] = useState(producto);
  const permitirSalirRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Carga los datos del producto si se está editando
  useEffect(() => {
    if (id) {
      cargarProducto();
    }
  }, [id]);

  // Función para cargar un producto por su ID
  const cargarProducto = async () => {
    try {
      setLoading(true);
      const response = await obtenerProductoPorId(id);
      const cargado = {
        ...response.data,
        unidad_medida: normalizarUnidad(response.data.unidad_medida),
      };
      setProducto(cargado);
      setInicial(cargado);
      setError('');
    } catch (err) {
      setError('Error al cargar el producto');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Maneja los cambios en los campos del formulario
  const handleChange = (e) => {
    const { name, value } = e.target;
    setProducto({
      ...producto,
      [name]: value
    });
  };

  // Maneja el envío del formulario
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    
    try {
      if (id) {
        // Actualiza si hay ID
        await actualizarProducto(id, producto);
      } else {
        // Crea si no hay ID
        await crearProducto(producto);
      }
      
      if (onProductoCreado) {
        onProductoCreado(); // Llama al callback si existe
      } else {
        // navigate(-1) (no to('/productos')) para volver exactamente a la
        // URL de origen, con su búsqueda/orden tal como se dejaron.
        permitirSalirRef.current?.();
        navigate(-1);
      }
    } catch (err) {
      // Muestra el mensaje de error específico del backend si está disponible
      const errorMessage = err.response?.data?.error || 'Error al guardar el producto';
      setError(errorMessage);
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Cargando />;

  const formulario = (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Campo etiqueta="Nombre">
        {({ id: campoId }) => (
          <Input
            id={campoId}
            type="text"
            name="nombre"
            value={producto.nombre}
            onChange={handleChange}
            required
            placeholder="Ej: Queso Gouda"
            autoFocus={!id}
          />
        )}
      </Campo>

      <Campo etiqueta="Unidad de medida">
        {({ id: campoId }) => (
          <Selector id={campoId} name="unidad_medida" value={producto.unidad_medida} onChange={handleChange} required>
            {/* Si el valor cargado no es ninguna opción conocida (otro alias
                legado no mapeado), se muestra igualmente en vez de
                reemplazarlo en silencio por la primera opción. */}
            {!unidadesMedida.includes(producto.unidad_medida) && producto.unidad_medida && (
              <option value={producto.unidad_medida}>{producto.unidad_medida} (desconocida)</option>
            )}
            {unidadesMedida.map((um) => (
              <option key={um} value={um}>{um}</option>
            ))}
          </Selector>
        )}
      </Campo>

      <div className="mt-2 flex justify-end gap-2 border-t border-regla pt-4">
        {!onProductoCreado && (
          <Button type="button" variant="secondary" onClick={() => navigate(-1)} disabled={saving}>
            Cancelar
          </Button>
        )}
        <BotonAccion type="submit" ocupado={saving} icono={<Check />} textoOcupado="Guardando…">
          Guardar producto
        </BotonAccion>
      </div>
    </form>
  );

  // Embebido en el diálogo "Crear producto" de RecetaForm.
  if (onProductoCreado) {
    return (
      <>
        {error && <Aviso>{error}</Aviso>}
        {formulario}
      </>
    );
  }

  return (
    <Pagina ancho="max-w-[620px]">
      <Encabezado
        titulo={id ? 'Editar producto' : 'Nuevo producto'}
        migas={<><Link to="/productos" className="hover:text-form hover:underline">Productos</Link> / {id ? 'Editar' : 'Nuevo'}</>}
      />
      {error && <Aviso>{error}</Aviso>}
      <GuardaSalida
        hay={producto.nombre !== inicial.nombre || producto.unidad_medida !== inicial.unidad_medida}
        permitirRef={permitirSalirRef}
      />
      <div className="hoja px-6 py-5">{formulario}</div>
    </Pagina>
  );
};

export default ProductoForm;
