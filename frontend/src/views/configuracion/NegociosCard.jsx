import React, { useState } from 'react';
import { Button, Form, Spinner } from 'react-bootstrap';
import negocioApi from '../../api/negocioApi';
import { useConfirm } from '../../contexts/ConfirmContext';
import { nombreVisible, useNegocios } from '../../contexts/NegociosContext';
import { useToast } from '../../contexts/ToastContext';
import { PlusIcon } from '../../components/icons';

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
    <div className="card mb-4" style={{ maxWidth: '560px' }}>
      <h2 style={{ fontSize: '0.9375rem', fontWeight: 700, marginBottom: '4px' }}>Negocios</h2>
      <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
        Cada negocio guarda sus productos, recetas, ventas e inventario por separado.
      </p>
      <ul className="list-unstyled mb-3">
        {negocios.map((n) => (
          <li key={n.id} className="d-flex align-items-center gap-2 py-2 border-bottom">
            <span className="negocio-nombre me-auto" style={{ fontWeight: 600 }}>{nombreVisible(n)}</span>
            {n.id === activo ? (
              <span className="ipv-badge ipv-badge-pos">Abierto</span>
            ) : (
              <>
                <Button variant="outline-secondary" size="sm" disabled={ocupado} onClick={() => cambiar(n)}>
                  Abrir
                </Button>
                {!n.principal && (
                  <Button variant="outline-danger" size="sm" disabled={ocupado} onClick={() => quitar(n)}>
                    Quitar
                  </Button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      <Form onSubmit={crear} className="d-flex gap-2">
        <Form.Control
          type="text"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Nombre del nuevo negocio"
          aria-label="Nombre del nuevo negocio"
          maxLength={80}
        />
        <Button
          type="submit"
          variant="primary"
          disabled={!nombre.trim() || ocupado}
          className="d-inline-flex align-items-center gap-2 flex-shrink-0"
        >
          {ocupado ? <Spinner animation="border" size="sm" /> : <PlusIcon size={15} />}
          Añadir
        </Button>
      </Form>
    </div>
  );
};

export default NegociosCard;
