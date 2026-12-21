import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Aviso, BotonAccion, Campo, Cargando, Encabezado, Pagina } from '@/components/app';
// Importación de la API de áreas
import areaApi from '../../api/areaApi';
import { GuardaSalida } from '../../utils/cambiosSinGuardar';

// Componente de formulario para crear y editar áreas
const AreaForm = () => {
  // Hooks para navegación y parámetros de URL
  const navigate = useNavigate();
  const { id } = useParams();

  // Estado para el área, carga, guardado y errores
  const [area, setArea] = useState({
    nombre: '',
    codigo: ''
  });
  const [loading, setLoading] = useState(false);
  // Lo que hay guardado, para preguntar antes de salir con cambios.
  const [inicial, setInicial] = useState({ nombre: '', codigo: '' });
  const permitirSalirRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Carga los datos del área si se está editando
  useEffect(() => {
    if (id) {
      cargarArea();
    }
  }, [id]);

  // Función para cargar un área por su ID
  const cargarArea = async () => {
    try {
      setLoading(true);
      const response = await areaApi.obtenerPorId(id);
      setArea(response.data);
      setInicial(response.data);
      setError('');
    } catch (err) {
      setError('Error al cargar el área');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Maneja los cambios en los campos del formulario
  const handleChange = (e) => {
    const { name, value } = e.target;
    setArea({
      ...area,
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
        await areaApi.actualizar(id, area);
      } else {
        // Crea si no hay ID
        await areaApi.crear(area);
      }
      permitirSalirRef.current?.();
      navigate('/areas'); // Redirige a la lista
    } catch (err) {
      setError(err.response?.data?.error || 'Error al guardar el área');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Cargando />;

  return (
    <Pagina ancho="max-w-[620px]">
      <Encabezado
        titulo={id ? 'Editar área' : 'Nueva área'}
        migas={<><Link to="/areas" className="hover:text-form hover:underline">Áreas</Link> / {id ? 'Editar' : 'Nueva'}</>}
      />

      {error && <Aviso>{error}</Aviso>}
      <GuardaSalida
        hay={(area.nombre || '') !== (inicial.nombre || '') || (area.codigo || '') !== (inicial.codigo || '')}
        permitirRef={permitirSalirRef}
      />

      <form onSubmit={handleSubmit} className="hoja flex flex-col gap-4 px-6 py-5">
        <Campo etiqueta="Nombre">
          {({ id: campoId }) => (
            <Input id={campoId} type="text" name="nombre" value={area.nombre} onChange={handleChange} required placeholder="Ej: Pizzería" />
          )}
        </Campo>

        <Campo etiqueta="Código (opcional)">
          {({ id: campoId }) => (
            <Input id={campoId} type="text" name="codigo" value={area.codigo} onChange={handleChange} placeholder="Ej: PZ" className="w-40" />
          )}
        </Campo>

        <div className="mt-2 flex justify-end gap-2 border-t border-regla pt-4">
          <Button type="button" variant="secondary" onClick={() => navigate('/areas')} disabled={saving}>
            Cancelar
          </Button>
          <BotonAccion type="submit" ocupado={saving} icono={<Check />} textoOcupado="Guardando…">
            Guardar área
          </BotonAccion>
        </div>
      </form>
    </Pagina>
  );
};

export default AreaForm;
