import type { SupabaseClient } from "@supabase/supabase-js";
import { parsearReps, parsearRir, esRir } from "@/lib/rutinas";
import type { RutinaUI, TipoSerie } from "@/lib/tipos";

/**
 * Creador de mesociclos como la plantilla MESOCICLO del Excel de Liviu:
 * cabecera, una hoja con los días de la semana 1 (cada serie con su
 * mín-máx y RIR, como sus 5 filas), y las demás semanas copiadas de la
 * primera como hacen las fórmulas de MICRO_02, 03…
 */

/** Una serie pautada: reps "6-8" y RIR "0", "1-2" o técnica ("P", "F"…). */
export interface SerieMeso {
  reps: string;
  rir: string;
  tipo: TipoSerie;
}

export interface EjMeso {
  uid: string;
  ejercicio_id: string;
  nombre: string;
  grupo: string;
  video: string | null;
  notas: string;
  descanso_seg: number;
  grupoSuperserie: string | null;
  series: SerieMeso[];
  /** Si se cambió por otro: el ejercicio que había en el meso anterior */
  antes?: { id: string; nombre: string } | null;
  /** Carga de partida (kg) de sus series efectivas: el cliente empieza
   * el meso sabiendo qué poner y gasta menos series de aproximación. */
  kgInicio?: string | null;
  /** De dónde sale: "del meso anterior: 80 × 9" */
  kgOrigen?: string | null;
  /** El ejercicio al que se puso esa carga: si luego se cambia por otro,
   * la carga deja de valer (no se hereda el peso de otro ejercicio). */
  kgDe?: string | null;
}

export interface DiaMeso {
  uid: string;
  nombre: string;
  opcional: boolean;
  ejercicios: EjMeso[];
}

export type Nivel = "INICIADO/A" | "INTERMEDIO" | "AVANZADO/A";

export interface CabeceraMeso {
  nombre: string;
  nivel: Nivel;
  orden: "Secuencial" | "Semanal";
  sesiones: number;
  descansos: number;
  semanas: number;
  objetivo: string;
  macro: string;
  comentarios: string;
  cuando: "al_terminar" | "ya";
  /** La última semana, de descarga: −1 serie y RIR +2 */
  descarga: boolean;
}

/** Técnicas que se escriben en lugar del RIR, como en su Excel */
export const TECNICAS: { codigo: string; etiqueta: string }[] = [
  { codigo: "P", etiqueta: "Parciales" },
  { codigo: "F", etiqueta: "Al fallo" },
  { codigo: "RP", etiqueta: "Rest-pause" },
  { codigo: "D", etiqueta: "Drop set" },
];

export const uid = () => Math.random().toString(36).slice(2, 10);

/** "2" → "RIR 2" · "P" → "parciales" · "" → "sin RIR" */
export function etiquetaRir(s: SerieMeso): string {
  if (s.tipo === "calentamiento") return "calent.";
  const t = s.rir.trim();
  if (!t) return "sin RIR";
  if (esRir(t)) return `RIR ${t}`;
  return TECNICAS.find((x) => x.codigo === t.toUpperCase())?.etiqueta.toLowerCase() ?? t;
}

/** Texto de escritura rápida de unas series: "6-8@0, 8-10@0, 8-10@P" (iguales seguidas: "3× 8-10@1") */
export function textoSeries(series: SerieMeso[]): string {
  const trozos: { t: string; n: number }[] = [];
  for (const s of series) {
    const t = `${s.tipo === "calentamiento" ? "C " : ""}${s.reps || "?"}@${s.rir || "-"}`;
    const ultimo = trozos[trozos.length - 1];
    if (ultimo && ultimo.t === t) ultimo.n++;
    else trozos.push({ t, n: 1 });
  }
  return trozos.map((x) => (x.n > 1 ? `${x.n}× ${x.t}` : x.t)).join(", ");
}

/**
 * Escritura rápida, como lo diría él:
 *  · "3× 8-10 @1" o "3x8-10@1-2" → tres series iguales
 *  · "6-8@0, 8-10@0, 8-10@P" → serie a serie
 *  · "3x10" → sin RIR · "C 12@-" → calentamiento
 *  · "+1" / "+2" → añade series iguales a la última
 * Devuelve null si no entiende el texto.
 */
export function parsearRapido(texto: string, actuales: SerieMeso[]): SerieMeso[] | null {
  const t = texto.trim();
  if (!t) return null;
  const mas = t.match(/^\+\s*(\d+)?$/);
  if (mas) {
    const base = actuales[actuales.length - 1] ?? { reps: "8-10", rir: "1", tipo: "efectiva" as TipoSerie };
    return [...actuales, ...Array.from({ length: Number(mas[1] ?? 1) }, () => ({ ...base }))];
  }
  const out: SerieMeso[] = [];
  for (const trozo of t.split(/[,;\n]+/)) {
    const x = trozo.trim();
    if (!x) continue;
    const m = x.match(/^(c\s+)?(?:(\d+)\s*[x×*]\s*)?(\d+)(?:\s*[-–]\s*(\d+))?\s*(?:@\s*([0-9]+(?:\s*[-–]\s*[0-9]+)?|[a-z+ ]+|-))?$/i);
    if (!m) return null;
    const n = Number(m[2] ?? 1);
    if (n < 1 || n > 10) return null;
    const reps = m[4] ? `${m[3]}-${m[4]}` : m[3];
    const rirCrudo = (m[5] ?? "").trim();
    const rir = rirCrudo === "-" ? "" : rirCrudo.replace(/\s*[-–]\s*/, "-").toUpperCase();
    const tipo: TipoSerie = m[1] ? "calentamiento" : rir === "F" ? "fallo" : rir === "D" ? "dropset" : "efectiva";
    for (let i = 0; i < n; i++) out.push({ reps, rir, tipo });
  }
  return out.length ? out : null;
}

/** RIR +2 para la descarga ("0" → "2", "1-2" → "3-4", técnica → "3") */
function rirDescarga(s: SerieMeso): string {
  const t = s.rir.trim();
  if (/^\d+$/.test(t)) return String(Number(t) + 2);
  const r = t.match(/^(\d+)-(\d+)$/);
  if (r) return `${Number(r[1]) + 2}-${Number(r[2]) + 2}`;
  return t ? "3" : "";
}

/** Los días de una semana concreta: igual que la 1, salvo la descarga */
export function diasDeSemana(dias: DiaMeso[], semana: number, cab: Pick<CabeceraMeso, "semanas" | "descarga">): DiaMeso[] {
  const esDescarga = cab.descarga && cab.semanas > 1 && semana === cab.semanas;
  if (!esDescarga) return dias;
  return dias.map((d) => ({
    ...d,
    ejercicios: d.ejercicios.map((e) => {
      const efectivas = e.series.filter((s) => s.tipo !== "calentamiento");
      const quitar = efectivas.length > 1 ? 1 : 0;
      let quitadas = 0;
      const series = [...e.series]
        .reverse()
        .filter((s) => {
          if (quitadas < quitar && s.tipo !== "calentamiento") {
            quitadas++;
            return false;
          }
          return true;
        })
        .reverse()
        .map((s) => (s.tipo === "calentamiento" ? s : { ...s, tipo: "efectiva" as TipoSerie, rir: rirDescarga(s) }));
      return { ...e, series };
    }),
  }));
}

/** Resumen corto de un ejercicio en una semana: "3 · 2/1/1" (nº series · RIR de cada una) */
export function resumenSemana(e: EjMeso): string {
  const s = e.series.filter((x) => x.tipo !== "calentamiento");
  return `${s.length} · ${s.map((x) => x.rir || "–").join("/")}`;
}

/** Series efectivas a la semana por grupo muscular */
export function volumen(dias: DiaMeso[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of dias)
    for (const e of d.ejercicios) {
      const n = e.series.filter((s) => s.tipo !== "calentamiento").length;
      if (n) m.set(e.grupo || "Otros", (m.get(e.grupo || "Otros") ?? 0) + n);
    }
  return m;
}

/** De un mesociclo de la app a la hoja (su primera semana) */
export function desdeRutina(r: RutinaUI): DiaMeso[] {
  const primera = Math.min(...r.dias.map((d) => d.semana));
  return r.dias
    .filter((d) => d.semana === primera)
    .sort((a, b) => a.orden - b.orden)
    .map((d) => ({
      uid: uid(),
      nombre: d.nombre,
      opcional: !!d.opcional,
      ejercicios: d.ejercicios.map((e) => ({
        uid: uid(),
        ejercicio_id: e.ejercicio_id,
        nombre: e.nombre,
        grupo: e.grupo_muscular,
        video: e.video_url ?? null,
        notas: e.notas ?? "",
        descanso_seg: e.descanso_seg,
        grupoSuperserie: e.grupoSuperserie,
        series: e.series.map((s) => ({ reps: s.reps, rir: s.rir, tipo: s.tipo })),
      })),
    }));
}

/** "Mesociclo 2" → "Mesociclo 3" */
export function nombreSiguiente(nombre: string | null | undefined): string {
  const m = (nombre ?? "").match(/^(.*?)(\d+)(\D*)$/);
  return m && /meso/i.test(nombre ?? "") ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : "Mesociclo 2";
}

/**
 * Las notas del mesociclo guardan la cabecera de su Excel en texto
 * (comentarios, «Objetivos macro:» y «Nivel:»), como las trae el
 * importador, para no necesitar columnas nuevas.
 */
export function componerNotas(cab: CabeceraMeso): string {
  const partes = [cab.comentarios.trim()];
  if (cab.macro.trim()) partes.push(`Objetivos macro:\n${cab.macro.trim()}`);
  partes.push(
    `Nivel: ${cab.nivel} · ${cab.orden} · ${cab.sesiones} sesiones y ${cab.descansos} descansos por microciclo`
  );
  return partes.filter(Boolean).join("\n");
}

export function leerNotas(notas: string | null | undefined): Pick<CabeceraMeso, "comentarios" | "macro"> & { nivel: Nivel | null } {
  const t = notas ?? "";
  const iMacro = t.search(/objetivos? macro:?/i);
  const iNivel = t.search(/^nivel:/im);
  const corte = [iMacro, iNivel].filter((i) => i >= 0);
  const comentarios = (corte.length ? t.slice(0, Math.min(...corte)) : t).trim();
  const macro =
    iMacro >= 0
      ? t
          .slice(iMacro, iNivel > iMacro ? iNivel : undefined)
          .replace(/objetivos? macro:?/i, "")
          .trim()
      : "";
  const nv = iNivel >= 0 ? t.slice(iNivel).toUpperCase() : "";
  const nivel: Nivel | null = nv.includes("AVANZAD") ? "AVANZADO/A" : nv.includes("INTERMED") ? "INTERMEDIO" : nv.includes("INICIAD") ? "INICIADO/A" : null;
  return { comentarios, macro, nivel };
}

/** Mensaje de WhatsApp para el cliente: sencillo pero informativo */
export function mensajeWhatsApp(nombreCliente: string, cab: CabeceraMeso, dias: DiaMeso[], semanasQueLeQuedan: number | null): string {
  const pila = nombreCliente.split(" ")[0];
  const oblig = dias.filter((d) => !d.opcional);
  const lineas = [`¡${pila}! Ya tienes el *${cab.nombre}* en la app 💪`, ""];
  lineas.push(
    cab.cuando === "ya"
      ? "Empieza desde hoy: al abrir la app ya te sale."
      : semanasQueLeQuedan && semanasQueLeQuedan > 0
        ? `Empieza solo en cuanto acabes el mesociclo actual (te ${semanasQueLeQuedan === 1 ? "queda 1 semana" : `quedan ${semanasQueLeQuedan} semanas`}).`
        : "Empieza solo en cuanto acabes el mesociclo actual."
  );
  lineas.push(`· ${oblig.length} días: ${oblig.map((d) => d.nombre).join(", ")}`);
  if (dias.length > oblig.length) lineas.push(`· Extra opcional: ${dias.filter((d) => d.opcional).map((d) => d.nombre).join(", ")}`);
  lineas.push(`· ${cab.semanas} semanas${cab.descarga ? ", la última de descarga" : ""}`);
  if (cab.objetivo.trim()) lineas.push(`· ${cab.objetivo.trim().split("\n")[0].replace(/^-\s*/, "")}`);
  lineas.push("", "Cada ejercicio tiene su vídeo de técnica. Cualquier duda, me dices. ¡A por ello!");
  return lineas.join("\n");
}

/**
 * Guarda el mesociclo: la rutina, sus días de todas las semanas, los
 * ejercicios y las series, en cuatro inserciones. Si algo falla se borra
 * lo creado (en cascada): mejor nada que medio mesociclo.
 */
export async function guardarMeso(
  supabase: SupabaseClient,
  clienteId: string,
  cab: CabeceraMeso,
  dias: DiaMeso[],
  empiezaTras: string | null,
  objetivo: string | null
): Promise<string | null> {
  const { data: nueva, error } = await supabase
    .from("rutinas")
    .insert({
      nombre: cab.nombre.trim(),
      cliente_id: clienteId,
      es_plantilla: false,
      activa: false,
      notas: componerNotas(cab) || null,
      objetivo,
      semana_actual: 1,
      ...(empiezaTras ? { empieza_tras: empiezaTras } : {}),
    })
    .select("id")
    .single();
  if (error || !nueva) return null;
  const rutinaId = nueva.id as string;
  const deshacer = async () => {
    await supabase.from("rutinas").delete().eq("id", rutinaId);
    return null;
  };

  const filasDias = [];
  for (let s = 1; s <= cab.semanas; s++)
    for (let i = 0; i < dias.length; i++)
      filasDias.push({ rutina_id: rutinaId, semana: s, orden: i, nombre: dias[i].nombre.trim() || `Día ${i + 1}`, opcional: dias[i].opcional });
  if (filasDias.length === 0) return rutinaId;
  const { data: diasNuevos, error: e2 } = await supabase.from("rutina_dias").insert(filasDias).select("id, semana, orden");
  if (e2 || !diasNuevos || diasNuevos.length !== filasDias.length) return deshacer();
  const idDia = new Map(diasNuevos.map((d) => [`${d.semana}:${d.orden}`, d.id as string]));

  const ejercicios: { dia_id: string; ejercicio_id: string; orden: number; descanso_seg: number; notas: string | null; grupo_superserie: string | null; series: SerieMeso[]; kg: number | null }[] = [];
  for (let s = 1; s <= cab.semanas; s++) {
    const semana = diasDeSemana(dias, s, cab);
    semana.forEach((d, i) => {
      const diaId = idDia.get(`${s}:${i}`);
      if (!diaId) return;
      d.ejercicios.forEach((e, j) =>
        ejercicios.push({
          dia_id: diaId,
          ejercicio_id: e.ejercicio_id,
          orden: j,
          descanso_seg: e.descanso_seg,
          notas: e.notas.trim() || null,
          grupo_superserie: e.grupoSuperserie,
          series: e.series,
          kg: kgVigente(e),
        })
      );
    });
  }
  if (ejercicios.length === 0) return rutinaId;
  const { data: ejNuevos, error: e3 } = await supabase
    .from("rutina_ejercicios")
    .insert(ejercicios.map((e) => ({ dia_id: e.dia_id, ejercicio_id: e.ejercicio_id, orden: e.orden, descanso_seg: e.descanso_seg, notas: e.notas, grupo_superserie: e.grupo_superserie })))
    .select("id, dia_id, orden");
  if (e3 || !ejNuevos || ejNuevos.length !== ejercicios.length) return deshacer();
  const idEj = new Map(ejNuevos.map((e) => [`${e.dia_id}:${e.orden}`, e.id as string]));

  const series = ejercicios.flatMap((e) => {
    const id = idEj.get(`${e.dia_id}:${e.orden}`)!;
    return e.series.map((s, k) => {
      const reps = parsearReps(s.reps);
      const rir = parsearRir(s.rir);
      return { rutina_ejercicio_id: id, orden: k, tipo: s.tipo, kg: s.tipo === "calentamiento" ? null : e.kg, carga_texto: null, reps: reps.reps, reps_max: reps.reps_max, rir: rir.rir, tecnica: rir.tecnica };
    });
  });
  for (let i = 0; i < series.length; i += 500) {
    const { error: e4 } = await supabase.from("series_prescritas").insert(series.slice(i, i + 500));
    if (e4) return deshacer();
  }
  return rutinaId;
}

/**
 * Carga de partida heredada del meso anterior: con su mejor serie de
 * entonces (kg × reps) se estima su 1RM y se calcula el peso que le
 * deja en el mínimo del rango nuevo con el RIR pautado. Se redondea
 * hacia abajo a 2,5 kg: la primera semana mejor quedarse corto.
 */
export function cargaHeredada(mejor: { kg: number; reps: number } | null | undefined, series: SerieMeso[]): number | null {
  if (!mejor || !mejor.kg || !mejor.reps) return null;
  const efectiva = series.find((s) => s.tipo !== "calentamiento");
  if (!efectiva) return null;
  const { reps } = parsearReps(efectiva.reps);
  if (!reps) return null;
  const rir = parsearRir(efectiva.rir).rir ?? 0;
  const e1rm = mejor.kg * (1 + mejor.reps / 30);
  const kg = e1rm / (1 + (reps + rir) / 30);
  const redondo = Math.floor(kg / 2.5) * 2.5;
  return redondo > 0 ? redondo : null;
}

/** La carga de partida que vale para este ejercicio (o null) */
export function kgVigente(e: Pick<EjMeso, "kgInicio" | "kgDe" | "ejercicio_id">): number | null {
  if (e.kgDe && e.kgDe !== e.ejercicio_id) return null;
  return kgDeTexto(e.kgInicio);
}

/** "82,5" → 82.5 · "" → null */
export function kgDeTexto(t: string | null | undefined): number | null {
  if (!t) return null;
  const n = Number(t.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Para mostrar "6–8" a partir de lo que hay guardado */
export const repsBonitas = (r: string) => r.replace("-", "–");
