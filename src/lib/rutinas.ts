import { leerIntervalos, type ConIntervalos } from "./intervalos";
import type { DiaUI, RutinaUI, SerieUI, TipoSerie } from "./tipos";

/* Forma de la fila anidada que devuelve Supabase al pedir una rutina completa */
export const SELECT_RUTINA_COMPLETA = `
  id, nombre, notas, objetivo, semana_actual,
  rutina_dias (
    id, orden, nombre, semana, opcional, intervalos,
    rutina_ejercicios (
      id, orden, descanso_seg, notas, ejercicio_id, grupo_superserie,
      ejercicios ( nombre, grupo_muscular, video_url ),
      series_prescritas ( id, orden, tipo, kg, reps, rir, reps_max, tecnica, carga_texto )
    )
  )
`;

interface FilaSerie {
  orden: number;
  tipo: TipoSerie;
  kg: number | null;
  reps: number | null;
  rir: number | null;
  reps_max: number | null;
  tecnica: string | null;
  carga_texto: string | null;
}

interface FilaRutinaEjercicio {
  orden: number;
  descanso_seg: number;
  notas: string | null;
  ejercicio_id: string;
  grupo_superserie: string | null;
  ejercicios: { nombre: string; grupo_muscular: string; video_url: string | null } | null;
  series_prescritas: FilaSerie[];
}

interface FilaDia {
  id: string;
  orden: number;
  nombre: string;
  opcional?: boolean | null;
  /** Tabata / circuito (null: series normales) */
  intervalos?: unknown;
  semana: number;
  rutina_ejercicios: FilaRutinaEjercicio[];
}

export interface FilaRutina {
  id: string;
  nombre: string;
  notas: string | null;
  objetivo?: string | null;
  semana_actual: number;
  rutina_dias: FilaDia[];
}

/* ============================================================
   Campos flexibles (como en el Excel de Liviu):
   · Reps admite "8" o "6-10" (rango)
   · Carga admite "90", "90 goma azul" o "goma azul"
   · RIR admite "2" o una técnica: "P", "P+ISO HOLD", "myo"…
   Se escriben como texto y se descomponen al guardar.
   ============================================================ */

/** "6-10" → {reps: 6, reps_max: 10} · "8" → {reps: 8, reps_max: null} */
export function parsearReps(texto: string): { reps: number | null; reps_max: number | null } {
  const limpio = texto.trim();
  const rango = limpio.match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (rango) return { reps: Number(rango[1]), reps_max: Number(rango[2]) };
  const unico = limpio.match(/^\d+$/);
  return { reps: unico ? Number(limpio) : null, reps_max: null };
}

export function componerReps(reps: number | null, reps_max: number | null): string {
  if (reps === null) return "";
  return reps_max === null ? String(reps) : `${reps}-${reps_max}`;
}

/** "90 goma azul" → {kg: 90, carga_texto: "goma azul"} · "goma azul" → {kg: null, ...} */
export function parsearCarga(texto: string): { kg: number | null; carga_texto: string | null } {
  const limpio = texto.trim().replace(",", ".");
  if (limpio === "") return { kg: null, carga_texto: null };
  const con = limpio.match(/^(\d+(?:\.\d+)?)\s*(?:\(([^)]*)\)|(.*))?$/);
  if (con && con[1]) {
    const resto = (con[2] ?? con[3] ?? "").trim();
    return { kg: Number(con[1]), carga_texto: resto || null };
  }
  return { kg: null, carga_texto: limpio };
}

export function componerCarga(kg: number | null, carga_texto: string | null): string {
  if (kg !== null && carga_texto) return `${kg} ${carga_texto}`;
  if (kg !== null) return String(kg);
  return carga_texto ?? "";
}

/** RIR en rango, como en su Excel: "1-2" → [1, 2] · "1-0" → [1, 0] */
export function rangoRir(texto: string | null | undefined): [number, number] | null {
  const m = (texto ?? "").trim().match(/^(\d+)\s*[-–]\s*(\d+)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** ¿Es un RIR (número o rango) y no una técnica ("P+ISO HOLD", "Myo")? */
export function esRir(texto: string | null | undefined): boolean {
  const t = (texto ?? "").trim();
  return /^\d+$/.test(t) || rangoRir(t) !== null;
}

/** "2" → {rir: 2} · "1-2" → {rir: 1, tecnica: "1-2"} (RIR en rango: en
 * rir va el más cercano al fallo y el rango tal cual lo escribió) ·
 * "P+ISO HOLD" → {tecnica: "P+ISO HOLD"} */
export function parsearRir(texto: string): { rir: number | null; tecnica: string | null } {
  const limpio = texto.trim();
  if (limpio === "" || limpio === "—" || limpio === "-") return { rir: null, tecnica: null };
  if (/^\d+$/.test(limpio)) return { rir: Number(limpio), tecnica: null };
  const rango = rangoRir(limpio);
  if (rango) return { rir: Math.min(...rango), tecnica: `${rango[0]}-${rango[1]}` };
  return { rir: null, tecnica: limpio };
}

export function componerRir(rir: number | null, tecnica: string | null): string {
  if (tecnica && rangoRir(tecnica)) return tecnica;
  if (rir !== null) return String(rir);
  return tecnica ?? "";
}

/**
 * Reps realizadas: "8+3" o "8 (+3)" → reps 8 con 3 extra de rest-pause;
 * "8 [3]" → 8 completas y 3 parciales (no cuentan como reps). Se pueden
 * juntar: "8+2 [3]".
 */
export function parsearRepsRealizadas(texto: string): {
  reps: number | null;
  reps_extra: number | null;
  reps_parciales: number | null;
} {
  const m = texto.trim().match(/^(\d+)(?:\s*\(?\+\s*(\d+)\)?)?(?:\s*\[\s*(\d*)\s*\])?$/);
  if (!m) return { reps: null, reps_extra: null, reps_parciales: null };
  return {
    reps: Number(m[1]),
    reps_extra: m[2] ? Number(m[2]) : null,
    reps_parciales: m[3] ? Number(m[3]) : null,
  };
}

/** Lo contrario: "8+2 [3]" a partir de lo guardado, "?" si no hay reps */
export function textoRepsRealizadas(
  reps: number | null,
  extra: number | null,
  parciales: number | null | undefined
): string {
  if (reps === null) return "?";
  return `${reps}${extra ? `+${extra}` : ""}${parciales ? ` [${parciales}]` : ""}`;
}

/**
 * El día que toca: el siguiente día obligatorio al último obligatorio que
 * entrenó. Los opcionales no entran en la rotación (hacer el día de MMA
 * no se salta el Torso B). `sesiones` va de la más reciente a la más vieja.
 */
export function diaQueToca<T extends { id: string; opcional?: boolean }>(
  dias: T[],
  sesiones: { dia_id: string | null }[]
): T | null {
  const obligatorios = dias.filter((d) => !d.opcional);
  if (obligatorios.length === 0) return null;
  const ids = new Set(obligatorios.map((d) => d.id));
  const ultimo = sesiones.find((s) => s.dia_id && ids.has(s.dia_id))?.dia_id;
  const i = obligatorios.findIndex((d) => d.id === ultimo);
  return obligatorios[i >= 0 ? (i + 1) % obligatorios.length : 0];
}

/** Convierte la fila anidada de Supabase en la estructura del editor. */
export function aRutinaUI(fila: FilaRutina): RutinaUI {
  const dias: (DiaUI & ConIntervalos)[] = (fila.rutina_dias ?? [])
    .slice()
    .sort((a, b) => a.semana - b.semana || a.orden - b.orden)
    .map((d) => ({
      id: d.id,
      orden: d.orden,
      nombre: d.nombre,
      semana: d.semana ?? 1,
      opcional: !!d.opcional,
      intervalos: leerIntervalos(d.intervalos),
      ejercicios: (d.rutina_ejercicios ?? [])
        .slice()
        .sort((a, b) => a.orden - b.orden)
        .map((e) => ({
          ejercicio_id: e.ejercicio_id,
          nombre: e.ejercicios?.nombre ?? "Ejercicio",
          grupo_muscular: e.ejercicios?.grupo_muscular ?? "",
          video_url: e.ejercicios?.video_url ?? null,
          descanso_seg: e.descanso_seg,
          notas: e.notas ?? "",
          grupoSuperserie: e.grupo_superserie,
          series: (e.series_prescritas ?? [])
            .slice()
            .sort((a, b) => a.orden - b.orden)
            .map(
              (s): SerieUI => ({
                tipo: s.tipo,
                kg: componerCarga(s.kg === null ? null : Number(s.kg), s.carga_texto),
                reps: componerReps(s.reps, s.reps_max),
                rir: componerRir(s.rir, s.tecnica),
              })
            ),
        })),
    }));

  return {
    id: fila.id,
    nombre: fila.nombre,
    notas: fila.notas,
    objetivo: fila.objetivo ?? null,
    semana_actual: fila.semana_actual ?? 1,
    dias,
  };
}

/** true si el enlace del ejercicio es un gif propio (Supabase Storage) en vez
 * de un vídeo de YouTube — se muestra como imagen animada, no como iframe. */
export function esGif(url: string | null): boolean {
  return !!url && /\.gif(\?|$)/i.test(url);
}

/** Miniatura automática de YouTube a partir del enlace del ejercicio (sin API, gratis). */
export function miniaturaYoutube(url: string | null): string | null {
  if (!url) return null;
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return m ? `https://img.youtube.com/vi/${m[1]}/mqdefault.jpg` : null;
}

/** URL de embed de YouTube para reproducir el vídeo DENTRO de la app
 * (sin mandar al cliente fuera, estilo Harbiz). */
export function embedYoutube(url: string | null): string | null {
  if (!url) return null;
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return m ? `https://www.youtube.com/embed/${m[1]}` : null;
}

/* ============================================================
   Superseries / circuitos: ejercicios consecutivos del mismo
   día que comparten grupoSuperserie se hacen sin descanso entre
   ellos; el descanso real llega solo al terminar el último.
   ============================================================ */

/** Agrupa ejercicios consecutivos que comparten grupoSuperserie. */
export function agruparPorSuperserie<T extends { grupoSuperserie: string | null }>(
  ejercicios: T[]
): T[][] {
  const grupos: T[][] = [];
  for (const ej of ejercicios) {
    const anterior = grupos[grupos.length - 1];
    if (
      ej.grupoSuperserie &&
      anterior &&
      anterior[0].grupoSuperserie === ej.grupoSuperserie
    ) {
      anterior.push(ej);
    } else {
      grupos.push([ej]);
    }
  }
  return grupos;
}

/** Quita el grupoSuperserie a cualquier ejercicio que se haya quedado solo. */
export function limpiarGruposSolitarios<T extends { grupoSuperserie: string | null }>(
  ejercicios: T[]
): T[] {
  const conteo = new Map<string, number>();
  for (const e of ejercicios) {
    if (e.grupoSuperserie) conteo.set(e.grupoSuperserie, (conteo.get(e.grupoSuperserie) ?? 0) + 1);
  }
  return ejercicios.map((e) =>
    e.grupoSuperserie && (conteo.get(e.grupoSuperserie) ?? 0) < 2
      ? { ...e, grupoSuperserie: null }
      : e
  );
}

/** Convierte el texto de un campo numérico del editor ("72,5") a número o null. */
export function aNumero(texto: string): number | null {
  const limpio = String(texto).trim().replace(",", ".");
  if (limpio === "") return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}
