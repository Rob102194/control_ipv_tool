import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BotonAccion, Marca } from '@/components/app';
import negocioApi from '../../api/negocioApi';
import { useConfirm } from '../../contexts/ConfirmContext';
import { nombreVisible, useNegocios } from '../../contexts/NegociosContext';
import { useToast } from '../../contexts/ToastContext';

// Lista de negocios de esta instalación: abrir, añadir y quitar de la lista.
// El abierto se renombra en la tarjeta de encima.
const NegociosCard = () => {
  const { activo, negocios, cambiar, recargarLista } = useNegocios();
  const confirmar = useConfirm();
  const showToast = useToast();
  const [nombre, setNombre] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const ejecutar = async (accion, exito, fallo) => {
    setOcupado(true);
    try {
      await accion();
      showToast(exito);
      return true;
    } catch (err) {
      showToast(err.response?.data?.error || fallo, 'danger');
      return false;
    } finally {
      await recargarLista();
      setOcupado(false);
    }
  };

  const crear = async (e) => {
    e.preventDefault();
    const limpio = nombre.trim();
    if (!limpio || ocupado) return;
    const ok = await ejecutar(
      () => negocioApi.crear(limpio),
      `«${limpio}» creado. Ábrelo cuando quieras empezar a usarlo.`,
      'Error al crear el negocio.'
    );
    if (ok) setNombre('');
  };

  const quitar = async (n) => {
    const ok = await confirmar(
      `«${nombreVisible(n)}» dejará de aparecer en la lista. Sus datos no se borran, pero no podrás volver a añadirlo desde la aplicación. ¿Continuar?`,
      { confirmLabel: 'Quitar de la lista' }
    );
    if (!ok) return;
    await ejecutar(
      () => negocioApi.quitar(n.id),
      `«${nombreVisible(n)}» se quitó de la lista.`,
      'Error al quitar el negocio.'
    );
  };

  return (
    <section className="hoja mb-6" aria-labelledby="cfg-negocios">
      <div className="border-b border-form px-6 py-3">
        <h2 id="cfg-negocios" className="text-[15px] font-bold">Negocios</h2>
        <p className="mt-0.5 text-[13px] text-tinta-2">
          Cada negocio guarda sus productos, recetas, ventas e inventario por separado.
        </p>
      </div>
      <ul>
        {negocios.map((n) => (
          <li key={n.id} className="flex min-h-11 items-center gap-2 border-b border-regla-fina px-6 py-1.5">
            <span className="mr-auto min-w-0 truncate font-semibold">{nombreVisible(n)}</span>
            {n.id === activo ? (
              <Marca tipo="exito">Abierto</Marca>
            ) : (
              <>
                <Button variant="secondary" size="sm" disabled={ocupado} onClick={() => cambiar(n)}>
                  Abrir
                </Button>
                {!n.principal && (
                  <Button variant="destructive-outline" size="sm" disabled={ocupado} onClick={() => quitar(n)}>
                    Quitar
                  </Button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={crear} className="flex gap-2 bg-papel px-6 py-4">
        <Input
          type="text"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Nombre del nuevo negocio"
          aria-label="Nombre del nuevo negocio"
          maxLength={80}
        />
        <BotonAccion type="submit" ocupado={ocupado} icono={<Plus />} disabled={!nombre.trim()}>
          Añadir negocio
        </BotonAccion>
      </form>
    </section>
  );
};

export default NegociosCard;
