import React, { useEffect, useState } from 'react';
import { Archive, Check, ChevronDown, Download, FolderOpen, Plus, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Aviso, BotonAccion, Campo, Cargando, Encabezado, Pagina, Spinner } from '@/components/app';
import configuracionApi from '../../api/configuracionApi';
import backupApi from '../../api/backupApi';
import { useToast } from '../../contexts/ToastContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useNegocios } from '../../contexts/NegociosContext';
import { useRestoreLock } from '../../contexts/RestoreLockContext';
import NegociosCard from './NegociosCard';
import { formatDateTimeEs } from '../../utils/date';

function formatearTamano(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Página de ajustes del negocio: pensada como el único lugar donde viven
// (y vivirán) todas las opciones de configuración de la app, accesible desde
// el ícono de tuerca en la barra de navegación.
const ConfiguracionPage = () => {
  const showToast = useToast();
  const confirmar = useConfirm();
  const { disponible: conNegocios } = useNegocios();
  const bloquearPorRestauracion = useRestoreLock();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [nombre, setNombre] = useState('');
  const [guardandoNombre, setGuardandoNombre] = useState(false);

  const [negocioId, setNegocioId] = useState('');
  const [backupDir, setBackupDir] = useState('');
  const [guardandoBackupDir, setGuardandoBackupDir] = useState(false);
  const [eligiendoCarpeta, setEligiendoCarpeta] = useState(false);

  const [backups, setBackups] = useState([]);
  const [cargandoBackups, setCargandoBackups] = useState(true);
  const [creandoBackup, setCreandoBackup] = useState(false);
  const [restaurando, setRestaurando] = useState(null); // nombre del backup en curso, o null
  const [mostrarBackups, setMostrarBackups] = useState(false);

  const cargarConfiguracion = async () => {
    try {
      setLoading(true);
      const { data } = await configuracionApi.obtener();
      setNombre(data.nombre_negocio || '');
      setNegocioId(data.negocio_id || '');
      setBackupDir(data.backup_dir || '');
      setError('');
    } catch (err) {
      setError('Error al cargar la configuración.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const cargarBackups = async () => {
    try {
      setCargandoBackups(true);
      const { data } = await backupApi.listar();
      setBackups(data);
    } catch (err) {
      showToast('Error al cargar la lista de backups.', 'danger');
      console.error(err);
    } finally {
      setCargandoBackups(false);
    }
  };

  useEffect(() => {
    cargarConfiguracion();
    cargarBackups();
  }, []);

  const guardarNombre = async () => {
    setGuardandoNombre(true);
    try {
      const { data } = await configuracionApi.actualizarNombre(nombre);
      // La etiqueta de la barra de navegación (NegocioBadge, en App.jsx) solo
      // carga el nombre una vez al montar y no se remonta al navegar dentro
      // de la SPA: sin avisarle, seguiría mostrando el nombre viejo hasta
      // recargar la página entera.
      window.dispatchEvent(new CustomEvent('negocio-actualizado', { detail: { nombre: data.nombre_negocio } }));
      showToast('Nombre del negocio actualizado.');
    } catch (err) {
      showToast(err.response?.data?.error || 'Error al guardar el nombre.', 'danger');
    } finally {
      setGuardandoNombre(false);
    }
  };

  const elegirCarpeta = async () => {
    setEligiendoCarpeta(true);
    try {
      const { data } = await backupApi.elegirCarpeta();
      // El usuario puede cancelar el diálogo nativo: el backend devuelve
      // path vacío (no es un error), así que simplemente no tocamos nada.
      if (!data.path) return;
      // A diferencia de escribir la ruta a mano, elegirla con el diálogo es
      // una selección deliberada y completa (nunca un valor a medio
      // escribir) — se guarda de inmediato para que "Backup ahora" la use
      // ya mismo, sin depender de que el usuario pulse "Guardar" aparte.
      // Si el guardado falla, el campo NO se toca: mostrar la ruta elegida
      // como si estuviera guardada cuando no lo está sería el mismo bug que
      // se acaba de corregir (desync entre lo que se ve y lo que usa el
      // backend), solo que más raro de disparar.
      await configuracionApi.actualizarBackupDir(data.path);
      setBackupDir(data.path);
      showToast('Carpeta de backups actualizada.');
    } catch (err) {
      if (err.response?.status === 404) {
        showToast('El selector de carpetas no está disponible en este modo; escribe la ruta a mano.', 'danger');
      } else {
        showToast(err.response?.data?.error || 'Error al guardar la carpeta elegida.', 'danger');
      }
    } finally {
      setEligiendoCarpeta(false);
    }
  };

  const guardarBackupDir = async () => {
    setGuardandoBackupDir(true);
    try {
      await configuracionApi.actualizarBackupDir(backupDir);
      showToast('Carpeta de backups actualizada.');
    } catch (err) {
      showToast(err.response?.data?.error || 'Error al guardar la carpeta de backups.', 'danger');
    } finally {
      setGuardandoBackupDir(false);
    }
  };

  const crearBackup = async () => {
    setCreandoBackup(true);
    try {
      await backupApi.crear();
      showToast('Backup creado correctamente.');
      await cargarBackups();
    } catch (err) {
      showToast(err.response?.data?.error || 'Error al crear el backup.', 'danger');
    } finally {
      setCreandoBackup(false);
    }
  };

  const descargarBackup = async (nombreArchivo) => {
    try {
      const response = await backupApi.descargar(nombreArchivo);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', nombreArchivo);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      showToast('Error al descargar el backup.', 'danger');
      console.error(err);
    }
  };

  const restaurarBackup = async (nombreArchivo) => {
    const ok = await confirmar(
      `Esto reemplazará TODOS los datos actuales por los del backup del ${formatDateTimeEs(
        backups.find((b) => b.nombre === nombreArchivo)?.creado_en
      )}. Se guardará un backup del estado actual antes de continuar, pero después deberás cerrar y volver a abrir la aplicación. ¿Continuar?`,
      { confirmLabel: 'Restaurar' }
    );
    if (!ok) return;
    setRestaurando(nombreArchivo);
    try {
      await backupApi.restaurar(nombreArchivo);
      bloquearPorRestauracion();
    } catch (err) {
      showToast(err.response?.data?.error || 'Error al restaurar el backup.', 'danger');
      setRestaurando(null);
    }
  };

  if (loading) return <Cargando />;

  return (
    <Pagina ancho="max-w-[760px]">
      <Encabezado titulo="Configuración" descripcion="Ajustes del negocio y copias de seguridad de la base de datos.">
        <BotonAccion ocupado={creandoBackup} icono={<Plus />} onClick={crearBackup} disabled={restaurando !== null}>
          Backup ahora
        </BotonAccion>
      </Encabezado>

      {error && <Aviso onClose={() => setError('')}>{error}</Aviso>}

      <section className="hoja mb-6" aria-labelledby="cfg-negocio">
        <h2 id="cfg-negocio" className="border-b border-form px-6 py-3 text-[15px] font-bold">
          {conNegocios ? 'Negocio abierto' : 'Negocio'}
        </h2>
        <div className="flex flex-wrap items-start gap-3 px-6 py-5">
          <Campo
            etiqueta="Nombre"
            className="min-w-[260px] flex-1"
            ayuda={conNegocios
              ? 'Se muestra en la barra superior y en el título de la ventana.'
              : 'Útil si operas más de un negocio con instalaciones separadas de la app: ayuda a distinguir cada ventana de un vistazo.'}
          >
            {({ id }) => (
              <Input
                id={id}
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej: Pizzería Don Mario"
                maxLength={80}
              />
            )}
          </Campo>
          <BotonAccion className="mt-[23px]" ocupado={guardandoNombre} icono={<Check />} onClick={guardarNombre}>
            Guardar nombre
          </BotonAccion>
        </div>
      </section>

      {conNegocios && <NegociosCard />}

      <section className="hoja mb-6" aria-labelledby="cfg-backups">
        <h2 id="cfg-backups" className="flex items-center gap-2 border-b border-form px-6 py-3 text-[15px] font-bold">
          <Archive className="size-4 text-form" aria-hidden="true" /> Carpeta de backups
        </h2>
        <div className="px-6 py-5">
          <Campo
            etiqueta="Ruta"
            ayuda={(
              <>
                Por defecto se guardan junto a la base de datos. Puedes apuntarla a una carpeta ya sincronizada por
                Dropbox, Google Drive o similar, para tener una copia fuera de esta máquina.
                {backupDir && negocioId && (
                  <>
                    {' '}Los backups de este negocio van en su propia subcarpeta: <code className="bg-form-suave px-1 text-tinta">{negocioId}</code>. Para ver
                    aquí backups guardados antes directamente en la carpeta, cópialos a esa subcarpeta.
                  </>
                )}
              </>
            )}
          >
            {({ id }) => (
              <div className="flex gap-2">
                <Input
                  id={id}
                  type="text"
                  value={backupDir}
                  onChange={(e) => setBackupDir(e.target.value)}
                  placeholder="Dejar en blanco para usar la carpeta por defecto"
                />
                <BotonAccion variant="secondary" ocupado={eligiendoCarpeta} icono={<FolderOpen />} onClick={elegirCarpeta}>
                  Elegir carpeta…
                </BotonAccion>
              </div>
            )}
          </Campo>
          <BotonAccion className="mt-4" variant="outline" ocupado={guardandoBackupDir} icono={<Check />} onClick={guardarBackupDir}>
            Guardar ruta
          </BotonAccion>
        </div>
      </section>

      <section aria-labelledby="cfg-lista">
        <button
          type="button"
          onClick={() => setMostrarBackups((v) => !v)}
          className="mb-2.5 flex w-full items-center gap-2 text-left"
          aria-expanded={mostrarBackups}
        >
          <h2 id="cfg-lista" className="text-[15px] font-bold">
            Backups disponibles{!cargandoBackups && ` (${backups.length})`}
          </h2>
          <ChevronDown
            className={cn('size-4 text-form-media transition-transform duration-150', mostrarBackups && 'rotate-180')}
            aria-hidden="true"
          />
        </button>
        {mostrarBackups && (
          cargandoBackups ? (
            <Cargando texto="Cargando backups…" />
          ) : backups.length === 0 ? (
            <p className="text-tinta-2">Todavía no hay backups. Usa «Backup ahora» para crear el primero.</p>
          ) : (
            <div className="hoja">
              <table className="tabla tabla-apilable">
                <thead>
                  <tr>
                    <th scope="col">Fecha</th>
                    <th scope="col" className="num">Tamaño</th>
                    <th scope="col"><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map((b) => (
                    <tr key={b.nombre}>
                      <td data-label="Fecha" className="font-semibold">{formatDateTimeEs(b.creado_en)}</td>
                      <td data-label="Tamaño" className="num text-tinta-2">{formatearTamano(b.tamano_bytes)}</td>
                      <td data-label="" className="w-[1%] whitespace-nowrap">
                        <div className="flex justify-end gap-2">
                          <Button variant="secondary" size="sm" onClick={() => descargarBackup(b.nombre)}>
                            <Download /> Descargar
                          </Button>
                          <Button
                            variant="destructive-outline"
                            size="sm"
                            onClick={() => restaurarBackup(b.nombre)}
                            disabled={restaurando !== null}
                          >
                            {restaurando === b.nombre ? <Spinner /> : <RotateCcw />}
                            Restaurar
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </section>
    </Pagina>
  );
};

export default ConfiguracionPage;
