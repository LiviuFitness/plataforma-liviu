"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/componentes/ui";
import BotonSalir from "@/componentes/BotonSalir";
import { PESTANAS_CLIENTE, PESTANAS_SECUNDARIAS } from "./navegacionCliente";

/** Navegación lateral de la app del cliente en pantallas de escritorio
 * (md+); en móvil la sustituye BarraCliente (barra inferior). */
export default function BarraLateralCliente({
  chatSinLeer = false,
  revisionSinLeer = false,
  sinDieta = false,
}: {
  chatSinLeer?: boolean;
  revisionSinLeer?: boolean;
  /** «Solo entrenamiento»: sin pestaña de dieta */
  sinDieta?: boolean;
}) {
  const ruta = usePathname();
  return (
    <aside className="hidden md:flex flex-col w-[220px] shrink-0 border-r border-borde px-4 py-6 min-h-screen sticky top-0">
      <div className="mb-8 px-1">
        <Logo tamano={34} />
      </div>
      <nav className="flex flex-col gap-1 flex-1">
        {[...PESTANAS_CLIENTE, ...PESTANAS_SECUNDARIAS].filter((p) => !(sinDieta && p.ruta === "/mi-dieta")).map((p) => {
          const activa = ruta === p.ruta || ruta.startsWith(p.ruta + "/");
          return (
            <Link
              key={p.ruta}
              href={p.ruta}
              className={`relative flex items-center gap-3 px-3.5 py-2.5 rounded-full border font-semibold text-[14px] transition-all duration-200 ${
                activa
                  ? "text-acento bg-acento/12 border-acento/30"
                  : "text-atenuado border-transparent hover:text-texto-2"
              }`}
            >
              <p.Icono size={19} strokeWidth={1.75} />
              {p.etiqueta}
              {((p.ruta === "/chat" && chatSinLeer) ||
                (p.ruta === "/mi-progreso" && revisionSinLeer)) && (
                <span className="absolute top-2 left-7 w-2 h-2 rounded-full bg-peligro" />
              )}
            </Link>
          );
        })}
      </nav>
      <div className="px-1">
        <BotonSalir />
      </div>
    </aside>
  );
}
