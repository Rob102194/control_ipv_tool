import React from 'react';
import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Pagina } from '@/components/app';

function Hoja({ titulo, children, acciones }) {
    return (
        <Pagina ancho="max-w-[640px]">
            <section className="hoja px-6 py-6">
                <h1 className="text-[21px] leading-tight font-bold">{titulo}</h1>
                <div className="mt-2 text-tinta-2">{children}</div>
                <div className="mt-5 flex flex-wrap gap-2">{acciones}</div>
            </section>
        </Pagina>
    );
}

// Dirección que no existe en la app (un enlace viejo o mal escrito).
export function NoEncontrada() {
    return (
        <Hoja
            titulo="Esta página no existe"
            acciones={<Button asChild><Link to="/">Ir a Control IPV</Link></Button>}
        >
            <p>La dirección no corresponde a ninguna pantalla de Control IPV. Puede que el enlace esté mal escrito o sea de una versión anterior.</p>
        </Hoja>
    );
}

// Fallo inesperado al pintar una pantalla. Sustituye la página de error en
// inglés de React Router; el menú superior sigue disponible.
export function ErrorRuta() {
    const error = useRouteError();
    if (isRouteErrorResponse(error) && error.status === 404) return <NoEncontrada />;
    const detalle = error instanceof Error ? error.message : String(error ?? '');
    return (
        <Hoja
            titulo="No se pudo mostrar esta pantalla"
            acciones={(
                <>
                    <Button onClick={() => window.location.reload()}>Recargar la página</Button>
                    <Button variant="outline" asChild><Link to="/">Ir a Control IPV</Link></Button>
                </>
            )}
        >
            <p>Algo falló al abrir esta pantalla. Los datos ya guardados no se han perdido; recarga la página para intentarlo de nuevo.</p>
            {detalle && (
                <p className="mt-3 text-[12.5px]">
                    Si vuelve a pasar, comunica este detalle: <span className="font-semibold text-tinta">{detalle}</span>
                </p>
            )}
        </Hoja>
    );
}
