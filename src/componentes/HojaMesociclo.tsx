"use client";

/* La hoja del mesociclo, como el Excel de Liviu: por cada sesión de la
 * rutina, los ejercicios en filas y los microciclos (S1…S12) en columnas.
 * En cada casilla, la mejor serie de esa semana (kg × reps · series
 * hechas), en verde si mejora la fuerza estimada de la semana anterior y
 * en ámbar si empeora. Se abre en la semana en curso. */
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import AvatarEjercicio from "@/componentes/AvatarEjercicio";
import { asignarMicrociclos, fuerzaEstimada } from "@/lib/microciclos";
import type { RutinaUI } from "@/lib/tipos";
import { semanasDelMeso } from "@/lib/semanasMeso";

export type FilaSesionHoja = {
  id: string;
  fecha_inicio: string;
  dia_id: string;
  series_realizadas: { ejercicio_id: string | null; kg: number | null; reps: number | null; completada: boolean; tipo: string }[];
};
type Casilla = { kg: number | null; reps: number | null; series: number };

const COL = 66;
const ANCHO_NOMBRE = 150;
const num = (n: number | null) => (n === null ? "–" : String(Number(n)).replace(".", ","));
const bonito = (s: string) => {
  const t = s.trim().toLowerCase();
  return (t.charAt(0).toUpperCase() + t.slice(1)).replace(/ ([a-z])$/, (m) => m.toUpperCase());
};

export function BarraMesociclo({ semana, total, alto = 8 }: { semana: number; total: number; alto?: number }) {
  return (
    <div className="flex gap-[3px]" role="img" aria-label={`Semana ${semana} de ${total}`}>
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1;
        const color = n < semana ? "var(--color-verde)" : n === semana ? "var(--color-acento)" : "var(--color-borde-2)";
        return <span key={n} className="flex-1 rounded-full" style={{ height: alto, background: color }} />;
      })}
    </div>
  );
}

export default function HojaMesociclo({
  rutina,
  adherencia,
  sesionesIniciales,
}: {
  rutina: RutinaUI;
  adherencia: number | null;
  /** Ya cargadas (si no, las pide al montarse) */
  sesionesIniciales?: FilaSesionHoja[];
}) {
  const [sesiones, setSesiones] = useState<FilaSesionHoja[] | null>(sesionesIniciales ?? null);
  const [dia, setDia] = useState(0);
  const hoja = useRef<HTMLDivElement>(null);

  const total = semanasDelMeso(rutina.dias.map((d) => d.semana));
  const semana = Math.min(rutina.semana_actual, total);
  /* Las sesiones de la semana en curso, en su orden: son las pestañas */
  const diasSemana = rutina.dias
    .filter((d) => d.semana === semana && !d.opcional)
    .sort((a, b) => a.orden - b.orden);
  const obligatorios = diasSemana.length;
  const infoDia = new Map(rutina.dias.map((d) => [d.id, d]));

  useEffect(() => {
    const ids = rutina.dias.map((d) => d.id);
    if (ids.length === 0 || sesionesIniciales) return;
    void crearClienteNavegador()
      .from("sesiones")
      .select("id, fecha_inicio, dia_id, series_realizadas ( ejercicio_id, kg, reps, completada, tipo )")
      .in("dia_id", ids)
      .order("fecha_inicio")
      .then(({ data }) => setSesiones((data ?? []) as unknown as FilaSesionHoja[]));
  }, [rutina.dias, sesionesIniciales]);

  /* microciclo de cada sesión y, por día (posición) y ejercicio, la mejor
   * serie de cada semana */
  const { tabla, estaSemana, records } = (() => {
    const tabla = new Map<number, Map<string, Map<number, Casilla>>>();
    let estaSemana = 0;
    let records = 0;
    if (!sesiones) return { tabla, estaSemana, records };
    const micro = asignarMicrociclos(
      sesiones.map((s) => {
        const d = infoDia.get(s.dia_id);
        return { id: s.id, fecha: s.fecha_inicio, semana: d?.semana ?? 1, opcional: !!d?.opcional };
      }),
      obligatorios
    );
    const mejor = new Map<string, number>();
    for (const s of sesiones) {
      const d = infoDia.get(s.dia_id);
      const m = micro.get(s.id) ?? 1;
      if (!d || d.opcional) continue;
      if (m === semana) estaSemana++;
      const porEj = tabla.get(d.orden) ?? new Map<string, Map<number, Casilla>>();
      const grupos = new Map<string, FilaSesionHoja["series_realizadas"]>();
      for (const x of s.series_realizadas ?? []) {
        if (!x.ejercicio_id || !x.completada || x.tipo === "calentamiento") continue;
        grupos.set(x.ejercicio_id, [...(grupos.get(x.ejercicio_id) ?? []), x]);
      }
      for (const [ej, series] of grupos) {
        const top = series.reduce((a, b) => (Number(b.kg ?? 0) > Number(a.kg ?? 0) ? b : a));
        const kg = top.kg === null ? null : Number(top.kg);
        const porSemana = porEj.get(ej) ?? new Map<number, Casilla>();
        porSemana.set(m, { kg, reps: top.reps, series: series.length });
        porEj.set(ej, porSemana);
        if (kg !== null) {
          if (mejor.has(ej) && kg > mejor.get(ej)!) records++;
          mejor.set(ej, Math.max(mejor.get(ej) ?? 0, kg));
        }
      }
      tabla.set(d.orden, porEj);
    }
    return { tabla, estaSemana, records };
  })();

  /* Se abre en la semana en curso (con las dos anteriores a la vista) */
  useEffect(() => {
    if (hoja.current) hoja.current.scrollLeft = Math.max(0, (semana - 3) * COL);
  }, [dia, semana, sesiones]);

  if (diasSemana.length === 0) return null;
  const elegido = diasSemana[Math.min(dia, diasSemana.length - 1)];
  const datosDia = tabla.get(elegido.orden);

  return (
    <>
      <section className="tarjeta !p-4">
        <div className="flex items-start justify-between gap-3 mb-1">
          <div className="font-bold text-[14px] leading-snug break-words min-w-0">{rutina.nombre}</div>
          <div className="text-[13px] tabular-nums shrink-0">
            <b className="text-acento">Semana {semana}</b>
            <span className="text-atenuado"> de {total}</span>
          </div>
        </div>
        {rutina.objetivo && <div className="text-atenuado text-[12.5px] leading-snug break-words">{rutina.objetivo}</div>}
        <div className="mt-2">
          <BarraMesociclo semana={semana} total={total} />
        </div>
        <div className="grid grid-cols-3 gap-2 mt-3">
          {(
            [
              ["Adherencia", adherencia === null ? "–" : `${adherencia} %`, "var(--color-verde)"],
              ["Sesiones", `${estaSemana} / ${obligatorios}`, "var(--color-acento)"],
              ["Récords", String(records), "var(--color-dorado)"],
            ] as const
          ).map(([t, v, c]) => (
            <div key={t} className="rounded-[10px] bg-campo border border-borde px-2.5 py-2 min-w-0">
              <div className="text-atenuado text-[10.5px] font-semibold uppercase tracking-wide truncate">{t}</div>
              <div className="text-[17px] font-bold tabular-nums" style={{ color: c }}>{v}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Una pestaña por sesión, como las hojas del Excel */}
      <div className="flex gap-1.5 mb-3 w-0 min-w-full overflow-x-auto pb-1 scroll-sin-barra">
        {diasSemana.map((d, i) => (
          <button
            key={d.id}
            type="button"
            onClick={() => setDia(i)}
            className={`chip shrink-0 ${i === Math.min(dia, diasSemana.length - 1) ? "chip-activo" : ""}`}
          >
            {bonito(d.nombre)}
          </button>
        ))}
      </div>

      <section className="tarjeta !p-0 overflow-hidden">
        <div ref={hoja} className="w-0 min-w-full overflow-x-auto">
          <table className="text-[12.5px]" style={{ minWidth: ANCHO_NOMBRE + COL * total, borderCollapse: "collapse" }}>
            <thead>
              <tr className="bg-campo">
                <th
                  className="sticky left-0 z-10 bg-campo text-left px-3 py-2 text-atenuado text-[10.5px] font-semibold uppercase tracking-wide border-b border-r border-borde"
                  style={{ width: ANCHO_NOMBRE, minWidth: ANCHO_NOMBRE }}
                >
                  Ejercicio
                </th>
                {Array.from({ length: total }, (_, i) => {
                  const n = i + 1;
                  const actual = n === semana;
                  return (
                    <th
                      key={n}
                      className={`py-2 text-[11px] font-bold border-b border-borde tabular-nums ${actual ? "text-acento" : n < semana ? "text-texto-2" : "text-atenuado"}`}
                      style={{
                        width: COL,
                        minWidth: COL,
                        opacity: n > semana ? 0.5 : 1,
                        background: actual ? "color-mix(in srgb, var(--color-acento) 12%, var(--color-campo))" : undefined,
                      }}
                    >
                      S{n}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {elegido.ejercicios.map((e, ei) => {
                const fila = datosDia?.get(e.ejercicio_id);
                const pautadas = e.series.filter((s) => s.tipo !== "calentamiento");
                const p = pautadas[0];
                const pauta = `${pautadas.length}×${p?.reps ?? ""}${p?.rir ? ` · ${/^\d/.test(p.rir) ? "RIR " : ""}${p.rir}` : ""}`;
                return (
                  <tr key={`${e.ejercicio_id}-${ei}`}>
                    <td
                      className="sticky left-0 z-10 bg-panel px-3 py-2 border-b border-r border-borde"
                      style={{ width: ANCHO_NOMBRE, minWidth: ANCHO_NOMBRE, verticalAlign: "top" }}
                    >
                      <div className="flex gap-2 items-start">
                        <AvatarEjercicio videoUrl={e.video_url ?? null} tamano={26} />
                        <div className="min-w-0">
                          <div className="font-semibold text-[12px] leading-tight break-words">{e.nombre}</div>
                          <div className="text-atenuado text-[10.5px] mt-0.5 tabular-nums">{pauta}</div>
                        </div>
                      </div>
                    </td>
                    {Array.from({ length: total }, (_, i) => {
                      const n = i + 1;
                      const c = fila?.get(n) ?? null;
                      const antes = fila?.get(n - 1) ?? null;
                      const fAhora = c ? fuerzaEstimada(c.kg, c.reps) : null;
                      const fAntes = antes ? fuerzaEstimada(antes.kg, antes.reps) : null;
                      const sube = fAhora !== null && fAntes !== null && fAhora > fAntes * 1.005;
                      const baja = fAhora !== null && fAntes !== null && fAhora < fAntes * 0.995;
                      const fondo = sube
                        ? "color-mix(in srgb, var(--color-verde) 16%, transparent)"
                        : baja
                          ? "color-mix(in srgb, var(--color-aviso) 14%, transparent)"
                          : n === semana
                            ? "color-mix(in srgb, var(--color-acento) 7%, transparent)"
                            : undefined;
                      return (
                        <td key={n} className="text-center border-b border-borde px-1" style={{ background: fondo, height: 52, verticalAlign: "middle" }}>
                          {c ? (
                            <div className="leading-tight">
                              <div className="font-bold tabular-nums text-white inline-flex items-center gap-0.5">
                                {num(c.kg)}
                                {sube && <ArrowUp size={10} strokeWidth={3} className="text-verde" aria-label="mejor" />}
                                {baja && <ArrowDown size={10} strokeWidth={3} className="text-aviso" aria-label="peor" />}
                              </div>
                              <div className="text-atenuado text-[10.5px] tabular-nums">
                                ×{c.reps ?? "–"} · {c.series}s
                              </div>
                            </div>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-atenuado -mt-1 mb-4">
        <span className="inline-flex items-center gap-1">
          <span className="w-3 h-3 rounded-[3px]" style={{ background: "color-mix(in srgb, var(--color-verde) 35%, transparent)" }} />
          Mejor que la semana anterior
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-3 h-3 rounded-[3px]" style={{ background: "color-mix(in srgb, var(--color-aviso) 35%, transparent)" }} />
          Peor
        </span>
        <span>{sesiones === null ? "Cargando entrenos…" : "Mejor serie de cada semana · kg × reps · series hechas"}</span>
      </div>
    </>
  );
}
