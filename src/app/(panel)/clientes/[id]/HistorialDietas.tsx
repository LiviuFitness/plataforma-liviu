"use client";

import { History } from "lucide-react";
import type { DietaHistorial } from "@/lib/tipos";

const dos = (n: number) => String(n).padStart(2, "0");
const miles = (n: number) => Math.round(Number(n)).toLocaleString("es-ES");

/**
 * Sus dietas como las pestañas de su Excel (Dieta_01, 02, 03…): la más
 * reciente arriba, con fecha, kcal, macros y por qué se hizo. Cada
 * número junta su día de entreno y su día de descanso.
 */
export default function HistorialDietas({ dietas }: { dietas: DietaHistorial[] }) {
  const porNumero = new Map<number, { entreno?: DietaHistorial; descanso?: DietaHistorial }>();
  for (const d of dietas) {
    if (d.numero === null) continue;
    const g = porNumero.get(d.numero) ?? {};
    /* Si hay varias del mismo número y tipo, manda la activa o la última */
    const previa = g[d.tipo];
    if (!previa || d.activa || (!previa.activa && d.creada_en > previa.creada_en)) g[d.tipo] = d;
    porNumero.set(d.numero, g);
  }
  const filas = [...porNumero.entries()].sort((a, b) => b[0] - a[0]);
  if (filas.length === 0) return null;

  return (
    <>
      <div className="titulo-seccion flex items-center gap-2 mt-6">
        <History size={16} className="text-acento" /> Historial de dietas
      </div>
      <section className="tarjeta !py-1">
        {filas.map(([n, g]) => {
          const p = g.entreno ?? g.descanso!;
          const activa = !!(g.entreno?.activa || g.descanso?.activa);
          return (
            <div key={n} className="flex items-stretch gap-3 py-2.5 border-b border-borde last:border-0">
              <div className={`w-1.5 rounded-full shrink-0 ${activa ? "bg-acento" : "bg-borde-2"}`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2">
                  <b className="text-[14.5px]">Dieta {dos(n)}</b>
                  {activa && <span className="text-[11px] font-bold text-acento">ACTUAL</span>}
                  <span className="text-atenuado text-[12px] ml-auto shrink-0">
                    {new Date(p.creada_en).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "2-digit" })}
                  </span>
                </div>
                <div className="text-[12.5px] tabular-nums break-words">
                  <b>{miles(p.kcal_obj)} kcal</b>
                  {g.entreno && g.descanso && <span className="text-atenuado"> · descanso {miles(g.descanso.kcal_obj)}</span>}
                </div>
                <div className="text-atenuado text-[12px] tabular-nums">
                  P {miles(p.prot_obj)} · HC {miles(p.carb_obj)} · G {miles(p.gras_obj)}
                </div>
                <div className="text-atenuado text-[12px] break-words">{p.motivo ?? (n === 1 ? "Dieta inicial" : "Cambiada en el editor")}</div>
              </div>
            </div>
          );
        })}
      </section>
    </>
  );
}
