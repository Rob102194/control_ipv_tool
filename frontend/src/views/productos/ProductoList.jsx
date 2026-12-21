import React, { useEffect, useState, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, History, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Aviso, Cargando, Encabezado, Modal, Pagina, Selector, Spinner } from '@/components/app';
import TablaHistorial from '@/components/TablaHistorial';
// Importaciones de la API de productos
import { obtenerProductos, eliminarProducto, exportarProductos, importarProductos } from '../../api/productoApi';
import { obtenerHistorial } from '../../api/historialApi';
import { useScrollRestore } from '../../hooks/useScrollRestore';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useToast } from '../../contexts/ToastContext';
import { motivoDe, normalizar } from '../../utils/texto';

// Componente para mostrar la lista de productos
const ProductoList = () => {
  const confirmar = useConfirm();
  const showToast = useToast();
  const [importando, setImportando] = useState(false);
  // Búsqueda y orden viven en la URL (no en useState): al entrar a editar un
  // producto y volver, React Router desmonta y remonta este componente, y un
  // useState perdería el filtro elegido. Con la URL como fuente de verdad,
  // basta con que "Cancelar"/guardar en ProductoForm regrese con
  // navigate(-1) para que se restaure tal cual se dejó.
  const [searchParams, setSearchParams] = useSearchParams();
  const filtro = searchParams.get('q') || '';
  const sortBy = searchParams.get('sort') || 'nombre';

  const actualizarParam = (clave, valor, porDefecto = '') => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (valor && valor !== porDefecto) next.set(clave, valor);
      else next.delete(clave);
      return next;
    }, { replace: true });
  };
  const setFiltro = (valor) => actualizarParam('q', valor);
  const setSortBy = (valor) => actualizarParam('sort', valor, 'nombre');

  // Estados para manejar los productos, la carga y los errores
  const [productos, setProductos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState([]);

  // Restaura la posición de scroll al volver de editar un producto.
  useScrollRestore('productos', !loading);

  // Carga los productos cuando el componente se monta
  useEffect(() => {
    cargarProductos();
  }, [sortBy]);

  // Función asíncrona para cargar los productos desde la API
  const cargarProductos = async () => {
    try {
      setLoading(true);
      const response = await obtenerProductos({ sort_by: sortBy });
      setProductos(response.data);
      setError('');
    } catch (err) {
      setError('Error al cargar los productos');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Maneja la eliminación de un producto
  const handleEliminar = async (id) => {
    // Pide confirmación al usuario
    if (await confirmar('¿Estás seguro de eliminar este producto?')) {
      try {
        await eliminarProducto(id);
        cargarProductos(); // Recarga la lista después de eliminar
      } catch (err) {
        setError(err.response?.data?.error || 'Error al eliminar el producto');
        console.error(err);
      }
    }
  };

  // Maneja la exportación de productos a Excel
  const handleExportar = async () => {
    try {
      const response = await exportarProductos();
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'productos.xlsx');
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setError('Error al exportar los productos');
      console.error(err);
    }
  };

  // Maneja la importación de productos desde Excel
  const handleImportar = async (event) => {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    setImportando(true);
    setError('');
    try {
      const { data } = await importarProductos(file);
      showToast(data.message);
      cargarProductos(); // Recarga la lista después de importar
    } catch (err) {
      setError(`No se importó nada. ${motivoDe(err)}`);
      console.error(err);
    } finally {
      setImportando(false);
      // Para poder volver a elegir el mismo archivo ya corregido.
      input.value = '';
    }
  };

  const handleImportClick = () => {
    fileInputRef.current.click();
  };

  const handleShowHistory = async () => {
    try {
      const response = await obtenerHistorial('Producto');
      setHistory(response.data);
      setShowHistory(true);
    } catch (err) {
      setError('Error al cargar el historial');
      console.error(err);
    }
  };

  const handleCloseHistory = () => {
    setShowHistory(false);
    setHistory([]);
  };

  if (loading) return <Cargando />;

  // Muestra un mensaje de error a pantalla completa solo si no hay nada que mostrar.
  if (error && productos.length === 0) {
    return (
      <Pagina>
        <Aviso>
          {error}{' '}
          <Button variant="link" onClick={cargarProductos}>Reintentar</Button>
        </Aviso>
      </Pagina>
    );
  }

  // Filtra los productos basándose en el término de búsqueda
  const productosFiltrados = productos.filter(producto =>
    normalizar(producto.nombre).includes(normalizar(filtro))
  );

  return (
    <Pagina>
      <Encabezado titulo="Productos" descripcion="Busca, edita y gestiona el catálogo de productos.">
        <Button variant="secondary" onClick={handleExportar}><Download /> Exportar</Button>
        <Button variant="secondary" onClick={handleImportClick} disabled={importando}>
          {importando ? <><Spinner label="Importando…" /> Importando…</> : <><Upload /> Importar</>}
        </Button>
        <Button variant="secondary" onClick={handleShowHistory}><History /> Historial</Button>
        <input
          type="file"
          ref={fileInputRef}
          className="hidden"
          onChange={handleImportar}
          accept=".xlsx, .xls"
        />
        <Button asChild>
          <Link to="/productos/nuevo"><Plus /> Nuevo producto</Link>
        </Button>
      </Encabezado>

      {error && <Aviso onClose={() => setError('')}>{error}</Aviso>}

      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-form-media" aria-hidden="true" />
          <Input
            type="search"
            className="pl-9"
            placeholder="Buscar producto por nombre…"
            aria-label="Buscar producto por nombre"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
          />
        </div>
        <Selector value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="w-[220px]" aria-label="Orden">
          <option value="nombre">Ordenar por nombre</option>
          <option value="modificado">Ordenar por última modificación</option>
        </Selector>
      </div>

      <div className="hoja">
        <table className="tabla tabla-apilable">
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Unidad de medida</th>
              <th scope="col"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {productosFiltrados.length === 0 ? (
              <tr>
                <td colSpan="3" className="vacio">
                  {filtro ? `Ningún producto contiene «${filtro}».` : 'Todavía no hay productos.'}
                </td>
              </tr>
            ) : (
              productosFiltrados.map((producto) => (
                <tr key={producto.id}>
                  <td data-label="Nombre" className="font-semibold">{producto.nombre}</td>
                  <td data-label="Unidad de medida" className="text-tinta-2">{producto.unidad_medida}</td>
                  <td data-label="" className="w-[1%] whitespace-nowrap">
                    <div className="flex justify-end gap-2">
                      <Button asChild variant="secondary" size="sm">
                        <Link to={`/productos/editar/${producto.id}`}><Pencil /> Editar</Link>
                      </Button>
                      <Button variant="destructive-outline" size="sm" onClick={() => handleEliminar(producto.id)}>
                        <Trash2 /> Eliminar
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        abierto={showHistory}
        onCerrar={handleCloseHistory}
        titulo="Historial de cambios de productos"
        ancho="lg"
        pie={<Button variant="secondary" onClick={handleCloseHistory}>Cerrar</Button>}
      >
        <TablaHistorial historial={history} />
      </Modal>
    </Pagina>
  );
};

export default ProductoList;
