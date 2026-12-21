import React, { cloneElement, isValidElement, useId, useState } from 'react';
import { Check, ChevronsUpDown, Loader2, X, AlertTriangle, CircleCheck, Info, OctagonX } from 'lucide-react';
import { defaultFilter } from 'cmdk';
import { cn } from '@/lib/utils';
import { normalizar } from '@/utils/texto';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';

// Piezas compartidas por todas las pantallas, construidas sobre shadcn/ui con
// el mundo visual "Formulario normalizado" (ver index.css).

export function Spinner({ className, label = 'Cargando…' }) {
  return (
    <span role="status" className="inline-flex">
      <Loader2 className={cn('size-4 animate-spin', className)} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

// Estado de carga de una pantalla entera.
export function Cargando({ texto = 'Cargando…' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-tinta-2">
      <Spinner className="size-5 text-form" label={texto} />
      <span aria-hidden="true">{texto}</span>
    </div>
  );
}

// Contenedor de página: ancho máximo y márgenes comunes.
export function Pagina({ className, ancho = 'max-w-[1200px]', children }) {
  return <div className={cn('mx-auto w-full px-6 py-6', ancho, className)}>{children}</div>;
}

// Título de pantalla, descripción y acciones a la derecha. `junto` va al lado del
// título sin formar parte de él (p. ej. las flechas de día).
export function Encabezado({ titulo, junto, descripcion, migas, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-form pb-4">
      <div className="min-w-0">
        {migas && <nav aria-label="Ruta" className="mb-1.5 text-[13px] text-tinta-2 [&_a]:-my-2 [&_a]:inline-block [&_a]:py-2">{migas}</nav>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-[26px] leading-tight font-bold text-balance">{titulo}</h1>
          {junto}
        </div>
        {descripcion && <p className="mt-1 max-w-[70ch] text-tinta-2">{descripcion}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

// Encabezado de un bloque dentro de una página.
export function Subtitulo({ className, children }) {
  return <h2 className={cn('text-[15px] font-bold', className)}>{children}</h2>;
}

const AVISO = {
  error: { icono: OctagonX, clases: 'border-faltante bg-faltante-suave text-tinta [&_.aviso-icono]:text-faltante' },
  aviso: { icono: AlertTriangle, clases: 'border-aviso bg-aviso-suave text-tinta [&_.aviso-icono]:text-aviso' },
  exito: { icono: CircleCheck, clases: 'border-form bg-form-suave text-tinta [&_.aviso-icono]:text-form' },
  info: { icono: Info, clases: 'border-regla bg-hoja text-tinta [&_.aviso-icono]:text-form-media' },
};

// Mensaje en línea (reemplaza a <Alert> de Bootstrap).
export function Aviso({ tipo = 'error', onClose, className, children }) {
  const { icono: Icono, clases } = AVISO[tipo] || AVISO.error;
  return (
    <div
      role={tipo === 'error' ? 'alert' : 'status'}
      className={cn('mb-4 flex items-start gap-3 border px-4 py-3', clases, className)}
    >
      <Icono className="aviso-icono mt-px size-[18px] shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="-mr-1 inline-flex size-6 shrink-0 items-center justify-center text-tinta-2 hover:text-tinta"
          aria-label="Cerrar aviso"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

const MARCA = {
  neutro: 'border-regla text-tinta-2',
  exito: 'border-form text-form',
  aviso: 'border-aviso text-aviso',
  faltante: 'border-faltante text-faltante',
  sobrante: 'border-sobrante text-sobrante',
};

// Marca de estado: rectángulo con regla de 1px y texto en la tinta del estado.
export function Marca({ tipo = 'neutro', className, children }) {
  return (
    <span className={cn('inline-flex h-6 items-center border bg-hoja px-2 text-[12.5px] font-semibold whitespace-nowrap', MARCA[tipo], className)}>
      {children}
    </span>
  );
}

// Etiqueta + control + ayuda o error. `children` recibe el id del control. La
// ayuda o el error quedan unidos al control: el lector de pantalla los lee al
// enfocarlo.
export function Campo({ etiqueta, ayuda, error, className, children }) {
  const id = useId();
  const idTexto = `${id}-texto`;
  let control = typeof children === 'function' ? children({ id, invalid: !!error }) : children;
  if ((error || ayuda) && isValidElement(control)) {
    control = cloneElement(control, { 'aria-describedby': idTexto });
  }
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {etiqueta && <Label htmlFor={id} className="etiqueta">{etiqueta}</Label>}
      {control}
      {error ? (
        <p id={idTexto} className="text-[13px] font-medium text-faltante">{error}</p>
      ) : ayuda ? (
        <p id={idTexto} className="text-[13px] text-tinta-2">{ayuda}</p>
      ) : null}
    </div>
  );
}

// <select> nativo con el aspecto de los campos: es el control que mejor
// conoce un usuario poco técnico y funciona igual en todos los webviews.
export const Selector = React.forwardRef(function Selector({ className, invalid, children, ...props }, ref) {
  return (
    <div className={cn('relative', className)}>
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className="h-9 w-full appearance-none rounded-sm border border-input bg-hoja pr-9 pl-3 text-sm text-tinta outline-none hover:border-form focus-visible:border-form focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-form aria-invalid:border-faltante"
        {...props}
      >
        {children}
      </select>
      <ChevronsUpDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-form-media" aria-hidden="true" />
    </div>
  );
});

// Diálogo con cabecera, cuerpo desplazable y pie de acciones. `focoAlCerrar`
// (ref) es adónde vuelve el foco al cerrarse cuando el diálogo no se abrió con
// un DialogTrigger: sin él, el foco cae en <body> y quien usa el teclado
// pierde su sitio.
export function Modal({ abierto, onCerrar, titulo, descripcion, ancho = 'md', pie, focoAlCerrar, children }) {
  const anchos = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-3xl', xl: 'sm:max-w-5xl' };
  return (
    <Dialog open={abierto} onOpenChange={(v) => { if (!v) onCerrar?.(); }}>
      <DialogContent
        // Centrado sin `translate`: con él, lo que se arrastra dentro (Modelos
        // de área) se coloca respecto al diálogo y salta lejos del puntero.
        className={cn('inset-0 m-auto flex h-fit max-h-[calc(100vh-4rem)] translate-none! flex-col gap-0 p-0', anchos[ancho])}
        onCloseAutoFocus={(e) => {
          if (focoAlCerrar?.current) {
            e.preventDefault();
            focoAlCerrar.current.focus();
          }
        }}
      >
        <DialogHeader className="border-b border-form px-6 py-4 pr-12">
          <DialogTitle className="text-[17px] font-bold">{titulo}</DialogTitle>
          {descripcion ? (
            <DialogDescription className="text-tinta-2">{descripcion}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{titulo}</DialogDescription>
          )}
        </DialogHeader>
        <div className="min-h-0 flex-auto overflow-y-auto px-6 py-5">{children}</div>
        {pie && <DialogFooter className="border-t border-regla bg-papel px-6 py-3">{pie}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

// Buscador con lista desplegable (reemplaza a react-bootstrap-typeahead).
// value: id elegido ('' si ninguno). onChange(id, opcion). Con `fijo` el
// control no conserva la selección (para "buscar y agregar").
export function Combobox({
  id,
  opciones,
  value = '',
  onChange,
  etiquetaDe = (o) => o.nombre,
  placeholder = 'Buscar…',
  vacio = 'No hay coincidencias.',
  limpiable = false,
  fijo = false,
  invalid = false,
  className,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedby,
}) {
  const [abierto, setAbierto] = useState(false);
  const elegida = fijo ? null : opciones.find((o) => o.id === value);

  return (
    <div className={cn('relative', className)}>
      <Popover open={abierto} onOpenChange={setAbierto}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            role="combobox"
            aria-expanded={abierto}
            aria-label={ariaLabel}
            aria-describedby={ariaDescribedby}
            aria-invalid={invalid || undefined}
            className={cn(
              'flex h-9 w-full items-center gap-2 rounded-sm border border-input bg-hoja pl-3 text-left text-sm outline-none hover:border-form focus-visible:border-form focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-form aria-invalid:border-faltante',
              limpiable && elegida ? 'pr-16' : 'pr-9'
            )}
          >
            <span className={cn('min-w-0 flex-1 truncate', !elegida && 'text-tinta-2')}>
              {elegida ? etiquetaDe(elegida) : placeholder}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-[260px] p-0" align="start">
          {/* Busca sin importar tildes: «azucar» encuentra «AZÚCAR». */}
          <Command filter={(_, busqueda, [etiqueta]) => defaultFilter(normalizar(etiqueta), normalizar(busqueda))}>
            <CommandInput placeholder={placeholder} />
            <CommandList>
              <CommandEmpty>{vacio}</CommandEmpty>
              <CommandGroup>
                {opciones.map((o) => (
                  <CommandItem
                    key={o.id}
                    value={o.id}
                    keywords={[etiquetaDe(o)]}
                    onSelect={() => {
                      onChange(o.id, o);
                      setAbierto(false);
                    }}
                  >
                    <span className="min-w-0 flex-1 truncate">{etiquetaDe(o)}</span>
                    {!fijo && o.id === value && <Check className="size-4 text-form" />}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {limpiable && elegida && (
        <button
          type="button"
          onClick={() => onChange('', null)}
          className="absolute top-1/2 right-8 inline-flex size-6 -translate-y-1/2 items-center justify-center text-tinta-2 hover:text-tinta"
          aria-label="Quitar filtro"
        >
          <X className="size-3.5" />
        </button>
      )}
      <ChevronsUpDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-form-media" aria-hidden="true" />
    </div>
  );
}

// Botón con estado de "trabajando": muestra el spinner en lugar del icono.
export function BotonAccion({ ocupado, icono, textoOcupado, children, disabled, ...props }) {
  return (
    <Button disabled={ocupado || disabled} {...props}>
      {ocupado ? <Spinner /> : icono}
      {ocupado && textoOcupado ? textoOcupado : children}
    </Button>
  );
}
