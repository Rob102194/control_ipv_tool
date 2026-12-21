import * as React from "react"
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-sm border text-sm font-semibold whitespace-nowrap transition-colors duration-150 outline-none active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-form disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Acción principal: tinta de formulario llena.
        default: "border-form bg-form text-white hover:border-form-hover hover:bg-form-hover",
        // Acción secundaria: impresa en tinta, sin relleno.
        outline: "border-form bg-hoja text-form hover:bg-form-suave",
        // Acción terciaria: regla neutra.
        secondary: "border-regla bg-hoja text-tinta hover:border-caja hover:bg-form-suave",
        destructive: "border-faltante bg-faltante text-white hover:bg-faltante-hover",
        // Acción de quitar en renglones: neutra en reposo; el rojo se reserva
        // para el faltante y aparece solo al pasar el ratón o en la confirmación.
        "destructive-outline": "border-transparent text-tinta-2 hover:border-faltante hover:bg-faltante-suave hover:text-faltante",
        ghost: "border-transparent text-tinta-2 hover:bg-form-suave hover:text-tinta",
        link: "h-auto border-transparent p-0 text-form underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 has-[>svg]:px-3",
        xs: "h-6 gap-1 px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 px-3 text-[13px] has-[>svg]:px-2.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
        // Los enlaces no llevan caja: sin altura ni relleno.
        none: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const Button = React.forwardRef(function Button({
  className,
  variant = "default",
  size,
  asChild = false,
  ...props
}, ref) {
  const Comp = asChild ? Slot.Root : "button"
  size ??= variant === "link" ? "none" : "default"

  return (
    <Comp ref={ref}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
})

export { Button, buttonVariants }
