import React, { Suspense, lazy, useContext, useEffect, useRef, useState } from 'react';
import { createBrowserRouter, RouterProvider, Link, Outlet, useLocation } from 'react-router-dom';
import { Alert, Navbar, Nav, Container, Spinner } from 'react-bootstrap';
import { ThemeContext } from './contexts/ThemeContext';
import { nombreVisible, useNegocios } from './contexts/NegociosContext';
import configuracionApi from './api/configuracionApi';
import { SunIcon, MoonIcon, PlusIcon, SettingsIcon, CheckIcon, ChevronDownIcon } from './components/icons';

// Carga diferida de componentes de las vistas
const ProductoList = lazy(() => import('./views/productos/ProductoList'));
const ProductoForm = lazy(() => import('./views/productos/ProductoForm'));
const AreaList = lazy(() => import('./views/areas/AreaList'));
const AreaForm = lazy(() => import('./views/areas/AreaForm'));
const RecetaList = lazy(() => import('./views/recetas/RecetaList'));
const RecetaForm = lazy(() => import('./views/recetas/RecetaForm'));
const VentaList = lazy(() => import('./views/ventas/VentaList'));
const IPVControl = lazy(() => import('./views/ipv/IPVControl'));
const RegistroIPV = lazy(() => import('./views/ipv/RegistroIPV'));
const ConfiguracionPage = lazy(() => import('./views/configuracion/ConfiguracionPage'));

// Componente para mostrar mientras se cargan los componentes diferidos
const Loading = () => (
  <div className="d-flex justify-content-center mt-5">
    <Spinner animation="border" role="status">
      <span className="visually-hidden">Cargando...</span>
    </Spinner>
  </div>
);

// Nombre del negocio abierto y, en escritorio, selector para cambiar a otro
// (cada uno con su propia base de datos). También actualiza el título de la
// pestaña en el despliegue web, donde no hay ventana nativa que lo muestre.
// Crear, renombrar y quitar negocios se hace en /configuracion: todos los
// ajustes de la app viven en un único lugar.
const NegocioBadge = () => {
  const { disponible, activo, negocios, cambiar } = useNegocios();
  const [nombre, setNombre] = useState(null); // null = aún no cargó
  const [abierto, setAbierto] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    configuracionApi.obtener()
      .then(({ data }) => setNombre(data.nombre_negocio || ''))
      .catch(() => setNombre(''));
  }, []);

  // Este componente vive en AppLayout y no se remonta al navegar dentro de
  // la SPA, así que no vuelve a pedir /configuracion solo porque el usuario
  // haya guardado un cambio en /configuracion. ConfiguracionPage avisa con
  // este evento tras guardar el nombre con éxito.
  useEffect(() => {
    const onActualizado = (e) => setNombre(e.detail.nombre || '');
    window.addEventListener('negocio-actualizado', onActualizado);
    return () => window.removeEventListener('negocio-actualizado', onActualizado);
  }, []);

  useEffect(() => {
    document.title = nombre ? `${nombre} · Control IPV` : 'Control IPV';
  }, [nombre]);

  // Menú propio, sin Dropdown de react-bootstrap: choca con bootstrap.bundle
  // (ver RegistroIPV.jsx).
  useEffect(() => {
    if (!abierto) return;
    const onClick = (e) => { if (!ref.current?.contains(e.target)) setAbierto(false); };
    const onKey = (e) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [abierto]);

  if (nombre === null) return null; // evita un parpadeo mientras carga

  const clase = `negocio-badge${nombre ? '' : ' sin-nombre'}`;
  if (!disponible) {
    return (
      <Link to="/configuracion" className={clase}>
        {nombre || <><PlusIcon size={12} /> Nombre del negocio</>}
      </Link>
    );
  }

  return (
    <div className="position-relative" ref={ref}>
      <button
        type="button"
        className={clase}
        onClick={() => setAbierto((v) => !v)}
        aria-haspopup="true"
        aria-expanded={abierto}
        title="Cambiar de negocio"
      >
        <span className="negocio-nombre">{nombreVisible({ nombre })}</span> <ChevronDownIcon size={13} />
      </button>
      {abierto && (
        <div className="negocio-menu">
          {negocios.map((n) => (
            <button
              key={n.id}
              type="button"
              aria-current={n.id === activo || undefined}
              onClick={() => {
                setAbierto(false);
                if (n.id !== activo) cambiar(n);
              }}
            >
              <span className="negocio-nombre">{nombreVisible(n)}</span>
              {n.id === activo && <CheckIcon size={14} />}
            </button>
          ))}
          <Link to="/configuracion" onClick={() => setAbierto(false)}>
            <PlusIcon size={13} /> Añadir o gestionar negocios
          </Link>
        </div>
      )}
    </div>
  );
};

// Problema al arrancar (p. ej. no se pudo abrir el último negocio usado).
const AvisoNegocios = () => {
  const { aviso, cerrarAviso } = useNegocios();
  if (!aviso) return null;
  return (
    <Container className="mt-3">
      <Alert variant="warning" onClose={cerrarAviso} dismissible className="mb-0">{aviso}</Alert>
    </Container>
  );
};

const AppLayout = () => {
  const { theme, toggleTheme } = useContext(ThemeContext);
  const location = useLocation();
  const isActive = (base) => {
    if (base === '/') return location.pathname === '/' || location.pathname.startsWith('/ipv/');
    return location.pathname.startsWith(base);
  };

  return (
    <>
      <Navbar bg={theme} variant={theme} expand="lg" className="border-bottom">
        <Container>
          <Navbar.Brand as={Link} to="/">Gestión de Inventario</Navbar.Brand>
          <NegocioBadge />
          <Navbar.Toggle aria-controls="basic-navbar-nav" className="ms-auto" />
          <Navbar.Collapse id="basic-navbar-nav">
            <Nav className="me-auto">
              <Nav.Link as={Link} to="/" active={isActive('/')}>Control IPV</Nav.Link>
              <Nav.Link as={Link} to="/productos" active={isActive('/productos')}>Productos</Nav.Link>
              <Nav.Link as={Link} to="/areas" active={isActive('/areas')}>Áreas</Nav.Link>
              <Nav.Link as={Link} to="/recetas" active={isActive('/recetas')}>Recetas</Nav.Link>
              <Nav.Link as={Link} to="/ventas" active={isActive('/ventas')}>Ventas</Nav.Link>
            </Nav>
            <Link
              to="/configuracion"
              className="ipv-icon-btn"
              aria-label="Configuración"
              title="Configuración"
            >
              <SettingsIcon size={17} />
            </Link>
            <button
              type="button"
              className="ipv-icon-btn ms-2"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
              title={theme === 'light' ? 'Modo oscuro' : 'Modo claro'}
            >
              {theme === 'light' ? <MoonIcon size={17} /> : <SunIcon size={17} />}
            </button>
          </Navbar.Collapse>
        </Container>
      </Navbar>
      <AvisoNegocios />
      <Container fluid className="mt-4 px-0">
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </Container>
    </>
  );
};

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: "/", element: <IPVControl /> },
      { path: "/ipv/registro/:fecha", element: <RegistroIPV /> },
      { path: "/productos", element: <ProductoList /> },
      { path: "/productos/nuevo", element: <ProductoForm /> },
      { path: "/productos/editar/:id", element: <ProductoForm /> },
      { path: "/areas", element: <AreaList /> },
      { path: "/areas/nuevo", element: <AreaForm /> },
      { path: "/areas/editar/:id", element: <AreaForm /> },
      { path: "/recetas", element: <RecetaList /> },
      { path: "/recetas/nuevo", element: <RecetaForm /> },
      { path: "/recetas/editar/:id", element: <RecetaForm /> },
      { path: "/ventas", element: <VentaList /> },
      { path: "/configuracion", element: <ConfiguracionPage /> },
    ],
  },
], {
  future: {
    v7_startTransition: true,
  },
});

function App() {
  return <RouterProvider router={router} />;
}

export default App;
