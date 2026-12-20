import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Aviso, Cargando, Encabezado, Pagina } from '@/components/app';
// Importación de la API de áreas
import areaApi from '../../api/areaApi';
import { useConfirm } from '../../contexts/ConfirmContext';

// Componente para mostrar la lista de áreas
const AreaList = () => {
  const confirmar = useConfirm();
  // Estados para manejar las áreas, la carga y los errores
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Carga las áreas cuando el componente se monta
  useEffect(() => {
    cargarAreas();
  }, []);

  // Función asíncrona para cargar las áreas desde la API
  const cargarAreas = async () => {
    try {
      setLoading(true);
      const response = await areaApi.obtenerTodos();
      setAreas(response.data);
      setError('');
    } catch (err) {
      setError('Error al cargar las áreas');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Maneja la eliminación de un área
  const handleEliminar = async (id) => {
    // Pide confirmación al usuario
    if (await confirmar('¿Estás seguro de eliminar esta área?')) {
      try {
        await areaApi.eliminar(id);
        cargarAreas(); // Recarga la lista después de eliminar
      } catch (err) {
        setError(err.response?.data?.error || 'Error al eliminar el área');
        console.error(err);
      }
    }
  };

  if (loading) return <Cargando />;

  // Muestra un mensaje de error a pantalla completa solo si no hay nada que mostrar.
  if (error && areas.length === 0) {
    return (
      <Pagina>
        <Aviso>
          {error}{' '}
          <Button variant="link" onClick={cargarAreas}>Reintentar</Button>
        </Aviso>
      </Pagina>
    );
  }

  return (
    <Pagina ancho="max-w-[900px]">
      <Encabezado titulo="Áreas" descripcion="Las áreas agrupan qué productos aparecen en la hoja de IPV de cada una.">
        <Button asChild>
          <Link to="/areas/nuevo"><Plus /> Nueva área</Link>
        </Button>
      </Encabezado>

      {error && <Aviso onClose={() => setError('')}>{error}</Aviso>}

      <div className="hoja">
        <table className="tabla tabla-apilable">
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Código</th>
              <th scope="col"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {areas.length === 0 ? (
              <tr><td colSpan="3" className="vacio">Todavía no hay áreas. Crea la primera con «Nueva área».</td></tr>
            ) : areas.map((area) => (
              <tr key={area.id}>
                <td data-label="Nombre" className="font-semibold">{area.nombre}</td>
                <td data-label="Código" className="text-tinta-2">{area.codigo || '— sin código —'}</td>
                <td data-label="" className="w-[1%] whitespace-nowrap">
                  <div className="flex justify-end gap-2">
                    <Button asChild variant="secondary" size="sm">
                      <Link to={`/areas/editar/${area.id}`}><Pencil /> Editar</Link>
                    </Button>
                    <Button variant="destructive-outline" size="sm" onClick={() => handleEliminar(area.id)}>
                      <Trash2 /> Eliminar
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Pagina>
  );
};

export default AreaList;
