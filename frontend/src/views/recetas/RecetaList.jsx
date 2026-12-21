import React, { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, History, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Aviso, Cargando, Combobox, Encabezado, Marca, Modal, Pagina, Selector, Spinner } from '@/components/app';
import TablaHistorial from '@/components/TablaHistorial';
import recetaApi from '../../api/recetaApi';
import * as productoApi from '../../api/productoApi';
import { obtenerHistorial } from '../../api/historialApi';
import { useScrollRestore } from '../../hooks/useScrollRestore';
import { useConfirm } from '../../contexts/ConfirmContext';
import { normalizar } from '../../utils/texto';

// Componente para listar, gestionar e importar recetas
const RecetaList = () => {
  const confirmar = useConfirm();
  // Búsqueda, orden y filtro viven en la URL (no en useState): al entrar a
  // editar una receta y volver, React Router desmonta y remonta este
  // componente, y un useState perdería el filtro elegido. Con la URL como
  // fuente de verdad, basta con que "Cancelar"/guardar en RecetaForm regrese
  // con navigate(-1) para que se restaure tal cual se dejó.
  const [searchParams, setSearchParams] = useSearchParams();
  const filtro = searchParams.get('q') || '';
  const sortBy = searchParams.get('sort') || 'nombre';
  const filterBy = searchParams.get('filter') || '';
  const productoFiltroId = searchParams.get('producto') || '';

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
  const setFilterBy = (valor) => actualizarParam('filter', valor);
  const setProductoFiltroId = (valor) => actualizarParam('producto', valor);

  // Estados del componente
  const [recetas, setRecetas] = useState([]); // Almacena la lista de recetas
  const [productos, setProductos] = useState([]); // Productos, para resolver el nombre de cada ingrediente
  const [loading, setLoading] = useState(true); // Indica si se están cargando los datos
  const [error, setError] = useState(''); // Almacena mensajes de error
  const [importing, setImporting] = useState(false); // Indica si hay una importación en curso
  const [importResult, setImportResult] = useState(null); // Almacena el resultado de la importación
  const fileInputRef = useRef(null); // Referencia al input de archivo para importación
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState([]);

  // Restaura la posición de scroll al volver de editar una receta (ver
  // hooks/useScrollRestore.js para el porqué del tracking continuo).
  useScrollRestore('recetas', !loading);

  // Catálogo para el selector de "filtrar por producto". Si falla, el selector
  // queda vacío (el resto de la vista sigue funcionando).
  useEffect(() => {
    productoApi.obtenerProductos()
      .then(res => setProductos(res.data))
      .catch(err => console.error(err));
  }, []);

  // Carga las recetas cuando el componente se monta
  useEffect(() => {
    cargarRecetas();
  }, [sortBy, filterBy]);

  // Función para obtener las recetas desde la API
  const cargarRecetas = async () => {
    try {
      setLoading(true);
      const params = { sort_by: sortBy };
      if (filterBy) {
        params.filter_by = filterBy;
      }
      const response = await recetaApi.obtenerTodos(params);
      setRecetas(response.data);
      setError('');
    } catch (err) {
      setError('Error al cargar las recetas');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Maneja la eliminación de una receta
  const handleEliminar = async (id) => {
    if (await confirmar('¿Estás seguro de eliminar esta receta?')) {
      try {
        await recetaApi.eliminar(id);
        cargarRecetas(); // Recarga la lista después de eliminar
      } catch (err) {
        setError(err.response?.data?.error || 'Error al eliminar la receta');
        console.error(err);
      }
    }
  };

  const handleShowHistory = async () => {
    try {
      const response = await obtenerHistorial('Receta');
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
  if (error && recetas.length === 0) {
    return (
      <Pagina>
        <Aviso>
          {error}{' '}
          <Button variant="link" onClick={cargarRecetas}>Reintentar</Button>
        </Aviso>
      </Pagina>
    );
  }

  // Simula un clic en el input de archivo oculto
  const handleImportClick = () => {
    fileInputRef.current.click();
  };

  // Descarga la plantilla de Excel para importar recetas
  const handleExportar = async () => {
    try {
      const response = await recetaApi.exportar();
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'recetas.xlsx');
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      setError('Error al exportar las recetas');
      console.error(error);
    }
  };

  // Filtra las recetas basándose en el término de búsqueda
  // y, si se eligió un producto, por las que lo usan como ingrediente
  const recetasFiltradas = recetas.filter(receta =>
    normalizar(receta.nombre).includes(normalizar(filtro)) &&
    (!productoFiltroId || receta.ingredientes.some(ing => ing.producto_id === productoFiltroId))
  );

  // Maneja el cambio en el input de archivo y procesa la importación
  const handleFileChange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setImporting(true);
    setImportResult(null);
    setError('');

    try {
      const response = await recetaApi.importar(file);
      setImportResult(response.data);
      cargarRecetas(); // Recarga la lista para mostrar las nuevas recetas
    } catch (err) {
      setError(err.response?.data?.error || 'Error al importar el archivo');
      console.error(err);
    } finally {
      setImporting(false);
      event.target.value = null; // Resetea el input de archivo
    }
  };

  const soloSinIngredientes = filterBy === 'sin_ingredientes';

  return (
    <Pagina>
      <Encabezado titulo="Recetas" descripcion="Cada receta convierte una venta en consumo de ingredientes por área.">
        <Button variant="secondary" onClick={handleExportar}><Download /> Exportar</Button>
        <Button variant="secondary" onClick={handleImportClick} disabled={importing}>
          {importing ? <><Spinner label="Importando…" /> Importando…</> : <><Upload /> Importar</>}
        </Button>
        <Button variant="secondary" onClick={handleShowHistory}><History /> Historial</Button>
        <input
          type="file"
          ref={fileInputRef}
          className="hidden"
          onChange={handleFileChange}
          accept=".xlsx, .xls"
        />
        <Button asChild>
          <Link to="/recetas/nuevo"><Plus /> Nueva receta</Link>
        </Button>
      </Encabezado>

      {error && <Aviso onClose={() => setError('')}>{error}</Aviso>}

      {importResult && (
        <Aviso tipo="exito" onClose={() => setImportResult(null)}>
          {importResult.message}
        </Aviso>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-form-media" aria-hidden="true" />
          <Input
            type="search"
            className="pl-9"
            placeholder="Buscar receta por nombre…"
            aria-label="Buscar receta por nombre"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
          />
        </div>
        <Combobox
          className="min-w-[220px] flex-1"
          opciones={productos}
          value={productoFiltroId}
          etiquetaDe={(o) => `${o.nombre} (${o.unidad_medida})`}
          onChange={(productoId) => setProductoFiltroId(productoId)}
          placeholder="Filtrar por ingrediente…"
          vacio="No se encontraron productos."
          aria-label="Filtrar por ingrediente"
          limpiable
        />
        <Selector value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="w-[220px]" aria-label="Orden">
          <option value="nombre">Ordenar por nombre</option>
          <option value="modificado">Ordenar por última modificación</option>
        </Selector>
        <Button
          variant={soloSinIngredientes ? 'outline' : 'secondary'}
          aria-pressed={soloSinIngredientes}
          onClick={() => setFilterBy(soloSinIngredientes ? '' : 'sin_ingredientes')}
          className={cn(soloSinIngredientes && 'bg-form-suave')}
        >
          <span
            className={cn('size-3 border-2 border-current', soloSinIngredientes && 'bg-current')}
            aria-hidden="true"
          />
          Sin ingredientes
        </Button>
      </div>

      <div className="hoja">
        <table className="tabla tabla-apilable">
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Estado</th>
              <th scope="col">Ingredientes</th>
              <th scope="col"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {recetasFiltradas.length === 0 ? (
              <tr><td colSpan="4" className="vacio">No se encontraron recetas con estos filtros.</td></tr>
            ) : recetasFiltradas.map((receta) => (
              <tr key={receta.id}>
                <td data-label="Nombre" className="font-semibold">{receta.nombre}</td>
                <td data-label="Estado">
                  {receta.activa ? <Marca tipo="exito">Activa</Marca> : <Marca>Inactiva</Marca>}
                </td>
                <td data-label="Ingredientes">
                  {receta.ingredientes.length === 0 ? (
                    <Marca tipo="aviso">Sin ingredientes</Marca>
                  ) : (
                    <span className="text-tinta-2">
                      {receta.ingredientes.length} {receta.ingredientes.length === 1 ? 'ingrediente' : 'ingredientes'}
                    </span>
                  )}
                </td>
                <td data-label="" className="w-[1%] whitespace-nowrap">
                  <div className="flex justify-end gap-2">
                    <Button asChild variant="secondary" size="sm">
                      <Link to={`/recetas/editar/${receta.id}`}><Pencil /> Editar</Link>
                    </Button>
                    <Button variant="destructive-outline" size="sm" onClick={() => handleEliminar(receta.id)}>
                      <Trash2 /> Eliminar
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        abierto={showHistory}
        onCerrar={handleCloseHistory}
        titulo="Historial de cambios de recetas"
        ancho="lg"
        pie={<Button variant="secondary" onClick={handleCloseHistory}>Cerrar</Button>}
      >
        <TablaHistorial historial={history} />
      </Modal>
    </Pagina>
  );
};

export default RecetaList;
