import { asignarMicrociclos, fuerzaEstimada } from "@/lib/microciclos";
import type { RutinaUI } from "@/lib/tipos";

/**
 * Lo que pasó con cada ejercicio en un mesociclo ya hecho, para tenerlo
 * delante al preparar el siguiente (como abrir el Excel viejo en una
 * pestaña al lado del nuevo): su mejor serie, cuánto mejoró la fuerza
 * estimada de su primera a su última semana, si se estancó y cuántas
 * semanas lo saltó.
 */

export interface SesionComparar {
  id: string;
  fecha_inicio: string;
  dia_id: string;
  series_realizadas: { ejercicio_id: string | null; kg: number | null; reps: number | null; completada: boolean; tipo: string }[];
}

export interface ResumenEjercicio {
  /** Su mejor serie (la de más fuerza estimada) */
  mejor: { kg: number; reps: number } | null;
  /** % de fuerza estimada de su primera a su última semana con datos */
  pct: number | null;
  /** Semana desde la que no mejora (si lleva 3 o más sin mejorar) */
  estancadoDesde: number | null;
  /** Semanas en que tocaba (hasta la última entrenada) y en cuántas lo hizo */
  pautadas: number;
  hechas: number;
}

export interface ComparaMeso {
  porEjercicio: Map<string, ResumenEjercicio>;
  /** Entrenos hechos y pautados hasta su última semana entrenada */
  entrenos: number;
  entrenosPautados: number;
  ultimaSemana: number;
}

export function compararMeso(rutina: RutinaUI, sesiones: SesionComparar[]): ComparaMeso {
  const infoDia = new Map(rutina.dias.map((d) => [d.id, d]));
  const primera = Math.min(...rutina.dias.map((d) => d.semana));
  const obligatorios = rutina.dias.filter((d) => d.semana === primera && !d.opcional).length;
  const micro = asignarMicrociclos(
    sesiones.map((s) => {
      const d = infoDia.get(s.dia_id);
      return { id: s.id, fecha: s.fecha_inicio, semana: d?.semana ?? 1, opcional: !!d?.opcional };
    }),
    obligatorios
  );

  /* ejercicio → semana → mejor serie de esa semana */
  const porSemana = new Map<string, Map<number, { kg: number; reps: number; f: number }>>();
  const hechas = new Map<string, Set<number>>();
  let ultimaSemana = 0;
  let entrenos = 0;
  for (const s of sesiones) {
    const d = infoDia.get(s.dia_id);
    const m = micro.get(s.id) ?? 1;
    ultimaSemana = Math.max(ultimaSemana, m);
    if (d && !d.opcional) entrenos++;
    for (const x of s.series_realizadas ?? []) {
      if (!x.ejercicio_id || !x.completada || x.tipo === "calentamiento") continue;
      hechas.set(x.ejercicio_id, (hechas.get(x.ejercicio_id) ?? new Set()).add(m));
      const kg = x.kg === null ? null : Number(x.kg);
      const f = fuerzaEstimada(kg, x.reps);
      if (f === null || kg === null || !x.reps) continue;
      const sem = porSemana.get(x.ejercicio_id) ?? new Map();
      const ant = sem.get(m);
      if (!ant || f > ant.f) sem.set(m, { kg, reps: x.reps, f });
      porSemana.set(x.ejercicio_id, sem);
    }
  }

  /* En qué semanas tocaba cada ejercicio (días obligatorios) */
  const pautadasEn = new Map<string, Set<number>>();
  for (const d of rutina.dias) {
    if (d.opcional || d.semana > ultimaSemana) continue;
    for (const e of d.ejercicios) pautadasEn.set(e.ejercicio_id, (pautadasEn.get(e.ejercicio_id) ?? new Set()).add(d.semana));
  }

  const porEjercicio = new Map<string, ResumenEjercicio>();
  const ids = new Set([...pautadasEn.keys(), ...hechas.keys(), ...rutina.dias.flatMap((d) => d.ejercicios.map((e) => e.ejercicio_id))]);
  for (const id of ids) {
    const sem = porSemana.get(id);
    const orden = sem ? [...sem.entries()].sort((a, b) => a[0] - b[0]) : [];
    let mejor: { kg: number; reps: number; f: number } | null = null;
    let semMejor = 0;
    for (const [w, v] of orden)
      if (!mejor || v.f > mejor.f + 0.01) {
        mejor = v;
        semMejor = w;
      }
    const pct = orden.length >= 2 ? Math.round((orden[orden.length - 1][1].f / orden[0][1].f - 1) * 100) : null;
    const ultima = orden.length ? orden[orden.length - 1][0] : 0;
    const estancadoDesde = orden.length >= 4 && ultima - semMejor >= 3 ? semMejor : null;
    const p = pautadasEn.get(id) ?? new Set<number>();
    const h = hechas.get(id) ?? new Set<number>();
    porEjercicio.set(id, {
      mejor: mejor ? { kg: mejor.kg, reps: mejor.reps } : null,
      pct,
      estancadoDesde,
      pautadas: p.size,
      hechas: [...p].filter((w) => h.has(w)).length,
    });
  }

  const entrenosPautados = rutina.dias.filter((d) => !d.opcional && d.semana <= ultimaSemana).length;
  return { porEjercicio, entrenos, entrenosPautados, ultimaSemana };
}

/** 87.5 → "87,5" */
export const kgTexto = (kg: number) => (Math.round(kg * 10) / 10).toLocaleString("es-ES");

/** Lo que dice la línea de resultado: "mejor 87,5 kg × 7 · ↑9 %" */
export function textoResultado(r: ResumenEjercicio | undefined): string {
  if (!r) return "";
  const t: string[] = [];
  if (r.mejor) t.push(`mejor ${kgTexto(r.mejor.kg)} kg × ${r.mejor.reps}`);
  if (r.estancadoDesde) t.push(`sin mejorar desde la S${r.estancadoDesde}`);
  else if (r.pct !== null) t.push(r.pct > 0 ? `↑${r.pct} %` : r.pct < 0 ? `↓${-r.pct} %` : "igual");
  return t.join(" · ");
}

/** Semanas que lo saltó (solo si es llamativo: 2 o más) */
export function saltadas(r: ResumenEjercicio | undefined): number {
  return r ? Math.max(0, r.pautadas - r.hechas) : 0;
}
