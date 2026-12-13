"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, History, Trophy } from "lucide-react";
import { fechaCorta, Sparkline } from "@/componentes/ui";
import EstadoVacio from "@/componentes/EstadoVacio";
import type { PR, PuntoProgresion, SesionHistorial } from "@/lib/progresoEntreno";

const EMOJIS: Record<number, string> = { 1: "😖", 2: "😕", 3: "😐", 4: "🙂", 5: "🔥" };

/** Récords personales (con evolución al expandir) e historial de sesiones.
 * Lo usa el propio cliente en "Mi progreso" y el entrenador en la ficha
 * del cliente — pasando onBorrarSesion solo donde se permita borrar. */
export default function HistorialProgreso({
  prs,
  progresiones,
  historial,
  onBorrarSesion,
  enlaceSesion,
}: {
  prs: PR[];
  progresiones: Record<string, PuntoProgresion[]>;
  historial: SesionHistorial[];
  onBorrarSesion?: (id: string) => void;
  /** Si se pasa, cada sesión se puede tocar para ver su resumen */
  enlaceSesion?: (id: string) => string;
}) {
  const [expandido, setExpandido] = useState<string | null>(null);

  return (
    <>
      <section className="tarjeta tarjeta-dorado">
        <div className="titulo-tarjeta flex items-center gap-1.5"><Trophy size={13} className="text-dorado" /> RÉCORDS PERSONALES</div>
        {prs.length === 0 && (
          <EstadoVacio
            Icono={Trophy}
            color="var(--color-dorado)"
            imagen="/vacios/records.webp"
            titulo="Todavía no hay récords"
            descripcion="Completa tu primera sesión y las mejores marcas de cada ejercicio empezarán a aparecer aquí."
          />
        )}
        {prs.map((pr) => {
          const puntos = progresiones[pr.ejercicio] ?? [];
          const abierto = expandido === pr.ejercicio;
          return (
            <div key={pr.ejercicio} className="border-b border-borde last:border-0">
              <button
                className="flex justify-between items-start gap-2 py-2.5 w-full text-left cursor-pointer"
                onClick={() =>
                  setExpandido(abierto ? null : puntos.length >= 2 ? pr.ejercicio : null)
                }
              >
                {/* El nombre se lleva el espacio sobrante y parte en varias
                 * líneas si hace falta; la marca nunca se parte. Sin esto,
                 * un nombre largo comprimía la columna de la derecha y
                 * dejaba "120 / kg × 6 / ~1RM 144 kg" en tres líneas. */}
                <span className="text-[14px] flex-1 min-w-0 pr-3">{pr.ejercicio}</span>
                <span className="text-right shrink-0 whitespace-nowrap">
                  <span className="text-[14px] block">
                    <b className="text-acento">{pr.kg} kg</b>
                    <span className="text-atenuado"> × {pr.reps}</span>
                    {puntos.length >= 2 && (
                      <span className="text-atenuado text-[12px] ml-1.5">
                        {abierto ? "▲" : "▼"}
                      </span>
                    )}
                  </span>
                  {pr.reps > 1 && (
                    <span className="text-atenuado text-[11.5px] block">
                      ~1RM {pr.unRM} kg
                    </span>
                  )}
                </span>
              </button>
              {abierto && puntos.length >= 2 && (
                <div className="pb-3">
                  <Sparkline datos={puntos.map((p) => p.kg)} />
                  <div className="flex justify-between text-[12px] text-atenuado -mt-1">
                    <span>{fechaCorta(puntos[0].fecha.slice(0, 10))}</span>
                    <span>{fechaCorta(puntos[puntos.length - 1].fecha.slice(0, 10))}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section className="tarjeta">
        <div className="titulo-tarjeta">HISTORIAL DE SESIONES</div>
        {historial.length === 0 && (
          <EstadoVacio
            Icono={History}
            imagen="/vacios/sesiones.webp"
            titulo="Sin sesiones todavía"
            descripcion="Cuando completes entrenamientos, aparecerán aquí con la fecha, las series hechas y cómo te sentiste."
          />
        )}
        {historial.map((s) => (
          <div
            key={s.id}
            className="flex justify-between items-center gap-2 border-b border-borde last:border-0 py-2.5"
          >
            {/* Lo de la izquierda abre el resumen; la ✕ de borrar queda fuera del enlace */}
            <Contenedor href={enlaceSesion?.(s.id)}>
              <div className="font-bold text-[14px]">{s.nombreDia}</div>
              <div className="text-atenuado text-[12.5px]">
                {new Date(s.fecha).toLocaleDateString("es-ES", {
                  weekday: "short",
                  day: "2-digit",
                  month: "short",
                })}
                {" · "}
                {s.seriesHechas} series
                {s.expres && <span className="text-acento font-semibold"> · ⚡ exprés</span>}
              </div>
            </Contenedor>
            <span className="text-[18px] flex items-center gap-2 shrink-0">
              {/* Comparación explícita con null: `{numero && <jsx>}` pinta un
                * "0" literal si el número es 0 — React trata el 0 como hijo
                * válido, no como "no pintes nada". Hoy la escala va de 1 a 5
                * y no se dispara, pero basta un 0 en la base de datos para
                * que aparezcan ceros sueltos en el historial. */}
              {s.prsPre != null && <span title="Cómo llegó">{EMOJIS[s.prsPre]}</span>}
              {s.prsPre != null && s.sensacion != null && (
                <span className="text-atenuado text-[11px]">→</span>
              )}
              {s.sensacion != null && <span title="Cómo fue">{EMOJIS[s.sensacion]}</span>}
              {enlaceSesion && (
                <Link href={enlaceSesion(s.id)} aria-label={`Ver el resumen de ${s.nombreDia}`} className="text-atenuado">
                  <ChevronRight size={18} />
                </Link>
              )}
              {onBorrarSesion && (
                <button
                  className="mini mini-peligro"
                  onClick={() => onBorrarSesion(s.id)}
                  aria-label="Borrar sesión"
                >
                  ✕
                </button>
              )}
            </span>
          </div>
        ))}
      </section>
    </>
  );
}

function Contenedor({ href, children }: { href?: string; children: React.ReactNode }) {
  if (!href) return <div className="min-w-0">{children}</div>;
  return (
    <Link href={href} className="flex-1 min-w-0 anim-pulsable">
      {children}
    </Link>
  );
}
