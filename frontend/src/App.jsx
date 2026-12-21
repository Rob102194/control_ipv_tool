import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { createBrowserRouter, RouterProvider, Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Check, ChevronDown, Plus, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Aviso, Cargando } from '@/components/app';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { nombreVisible, useNegocios } from './contexts/NegociosContext';
import configuracionApi from './api/configuracionApi';
import { esFechaISO, formatDateEs } from './utils/date';
import { ErrorRuta, NoEncontrada } from './components/PaginaError';

// Carga diferida de componentes de las vistas
const ProductoList = lazy(() => import('./views/productos/ProductoList'));
const ProductoForm = lazy(() => import('./views/productos/ProductoForm'));
const AreaList = lazy(() => import('./views/areas/AreaList'));
const AreaForm = lazy(() => import('./views/areas/AreaForm'));
const RecetaList = lazy(() => import('./views/recetas/RecetaList'));
const RecetaForm = lazy(() => import('./views/recetas/RecetaForm'));
const VentaList = lazy(() => import('./views/ventas/VentaList'));
const VentasDia = lazy(() => import('./views/ventas/VentasDia'));
const ImportarVentas = lazy(() => import('./views/ventas/ImportarVentas'));
const IPVControl = lazy(() => import('./views/ipv/IPVControl'));
const RegistroIPV = lazy(() => import('./views/ipv/RegistroIPV'));
const ConfiguracionPage = lazy(() => import('./views/configuracion/ConfiguracionPage'));

// Nombre del negocio abierto y, en escritorio, selector para cambiar a otro
// (cada uno con su propia base de datos). También actualiza el título de la
// pestaña en el despliegue web, donde no hay ventana nativa que lo muestre.
// Crear, renombrar y quitar negocios se hace en /configuracion: todos los
// ajustes de la app viven en un único lugar.
const claseNegocio =
  'inline-flex h-8 max-w-[260px] min-w-0 items-center gap-2 border whitespace-nowrap border-white/40 px-2.5 text-[13px] font-semibold text-white hover:border-white hover:bg-white/10 focus-visible:outline-white';

// Título de la pestaña: la pantalla y el negocio, para distinguir varias
// pestañas y las entradas del historial.
const tituloDeRuta = (ruta) => {
  if (ruta === '/ventas/importar') return 'Importar ventas';
  const dia = ruta.match(/^\/(ventas|ipv\/registro)\/([^/]+)$/);
  if (dia && esFechaISO(dia[2])) {
    return `${dia[1] === 'ventas' ? 'Ventas' : 'Hoja'} del ${formatDateEs(dia[2])}`;
  }
  if (ruta.startsWith('/configuracion')) return 'Configuración';
  return SECCIONES.find((s) => s.to !== '/' && ruta.startsWith(s.to))?.texto;
};

const NegocioBadge = () => {
  const { pathname } = useLocation();
  const { disponible, activo, negocios, cambiar } = useNegocios();
  const [nombre, setNombre] = useState(null); // null = aún no cargó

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
    document.title = [tituloDeRuta(pathname), nombre, 'Control IPV'].filter(Boolean).join(' · ');
  }, [nombre, pathname]);

  if (nombre === null) return null; // evita un parpadeo mientras carga

  if (!disponible) {
    return (
      <Link to="/configuracion" className={cn(claseNegocio, !nombre && 'border-dashed font-medium text-white/80')}>
        {nombre ? <span className="truncate">{nombre}</span> : <><Plus className="size-3.5" /> Nombre del negocio</>}
      </Link>
    );
  }

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={claseNegocio} title="Cambiar de negocio">
        <span className="truncate">{nombreVisible({ nombre })}</span>
        <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="etiqueta">Negocios</DropdownMenuLabel>
        {negocios.map((n) => (
          <DropdownMenuItem
            key={n.id}
            aria-current={n.id === activo || undefined}
            onSelect={() => { if (n.id !== activo) cambiar(n); }}
            className={cn(n.id === activo && 'font-semibold text-form')}
          >
            <span className="min-w-0 flex-1 truncate">{nombreVisible(n)}</span>
            {n.id === activo && <Check className="size-4 text-form" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/configuracion" className="text-tinta-2">
            <Plus className="size-4" /> Añadir o gestionar negocios
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

// Problema al arrancar (p. ej. no se pudo abrir el último negocio usado).
const AvisoNegocios = () => {
  const { aviso, cerrarAviso } = useNegocios();
  if (!aviso) return null;
  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 pt-4">
      <Aviso tipo="aviso" onClose={cerrarAviso} className="mb-0">{aviso}</Aviso>
    </div>
  );
};

const SECCIONES = [
  { to: '/', texto: 'Control IPV' },
  { to: '/productos', texto: 'Productos' },
  { to: '/areas', texto: 'Áreas' },
  { to: '/recetas', texto: 'Recetas' },
  { to: '/ventas', texto: 'Ventas' },
];

const AppLayout = () => {
  const location = useLocation();
  const navRef = useRef(null);

  // En móvil el menú se desplaza: la sección abierta tiene que quedar a la vista.
  useEffect(() => {
    const nav = navRef.current;
    const activa = nav?.querySelector('[aria-current="page"]');
    if (activa) nav.scrollLeft = activa.offsetLeft - (nav.clientWidth - activa.offsetWidth) / 2;
  }, [location.pathname]);

  const isActive = (base) => {
    if (base === '/') return location.pathname === '/' || location.pathname.startsWith('/ipv/');
    return location.pathname.startsWith(base);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 bg-form text-white">
        <div className="flex flex-wrap items-center gap-x-5 px-4 sm:px-6 md:h-[52px] md:flex-nowrap">
          <Link
            to="/"
            className="flex h-[52px] shrink-0 items-center text-[15px] font-extrabold tracking-[0.05em] uppercase focus-visible:outline-white"
            style={{ fontStretch: '80%' }}
          >
            Control IPV
          </Link>
          <NegocioBadge />
          <nav
            ref={navRef}
            aria-label="Secciones"
            className="relative order-last -mx-4 flex h-11 w-[calc(100%+2rem)] items-stretch overflow-x-auto border-t border-white/15 px-1 md:order-none md:mx-0 md:h-full md:w-auto md:min-w-0 md:flex-1 md:border-t-0 md:px-0"
          >
            {SECCIONES.map(({ to, texto }) => (
              <NavLink
                key={to}
                to={to}
                aria-current={isActive(to) ? 'page' : undefined}
                className={cn(
                  'inline-flex items-center px-3.5 text-[14px] whitespace-nowrap text-white/80 hover:text-white focus-visible:outline-white focus-visible:-outline-offset-2',
                  isActive(to) && 'font-semibold text-white shadow-[inset_0_-3px_0_#fff]'
                )}
              >
                {texto}
              </NavLink>
            ))}
          </nav>
          <NavLink
            to="/configuracion"
            aria-label="Configuración"
            title="Configuración"
            aria-current={isActive('/configuracion') ? 'page' : undefined}
            className={cn(
              'ml-auto inline-flex h-8 shrink-0 items-center gap-2 px-2.5 text-[13px] text-white/80 md:ml-0 hover:bg-white/10 hover:text-white focus-visible:outline-white',
              isActive('/configuracion') && 'bg-white/15 text-white'
            )}
          >
            <Settings className="size-4" aria-hidden="true" />
            <span className="hidden md:inline">Configuración</span>
          </NavLink>
        </div>
      </header>
      <AvisoNegocios />
      <main className="flex-1">
        <Suspense fallback={<Cargando />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
};

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    // El error se pinta dentro del marco (con el menú superior), en español.
    children: [{
      errorElement: <ErrorRuta />,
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
      { path: "/ventas/importar", element: <ImportarVentas /> },
      { path: "/ventas/:fecha", element: <VentasDia /> },
      { path: "/configuracion", element: <ConfiguracionPage /> },
      { path: "*", element: <NoEncontrada /> },
      ],
    }],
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
