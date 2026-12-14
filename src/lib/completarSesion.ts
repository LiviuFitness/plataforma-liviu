import type { crearClienteNavegador } from "@/lib/supabase/cliente";

/**
 * Completar una sesión ya guardada con los ejercicios que faltaron
 * (p. ej. guardó con «Terminar antes de tiempo»). Lo nuevo se suma a la
 * MISMA sesión: no cuenta doble el volumen ni la constancia, y la semana
 * del meso no avanza otra vez.
 */

/** Días que se puede completar una sesión después de hacerla */
export const DIAS_PARA_COMPLETAR = 3;

/** Ejercicios del día (por rutina_ejercicio_id) sin ninguna serie hecha */
export function ejerciciosQueFaltan(
  idsDia: string[],
  series: { rutina_ejercicio_id: string | null; completada: boolean }[]
): string[] {
  const hechos = new Set(series.filter((s) => s.completada && s.rutina_ejercicio_id).map((s) => s.rutina_ejercicio_id));
  /* Una sesión sin nada hecho no se «completa»: se hace de nuevo */
  if (hechos.size === 0) return [];
  return idsDia.filter((id) => !hechos.has(id));
}

/** ¿Aún se puede completar? (dentro de los últimos 3 días) */
export function aTiempoDeCompletar(fechaInicio: string, ahora = Date.now()): boolean {
  return ahora - new Date(fechaInicio).getTime() <= DIAS_PARA_COMPLETAR * 86400000;
}

/** Desde cuándo se buscan sesiones para completar (ISO) */
export function desdeParaCompletar(ahora = Date.now()): string {
  return new Date(ahora - DIAS_PARA_COMPLETAR * 86400000).toISOString();
}

/** «el martes», «ayer», «hoy» */
export function cuandoFueCorto(fechaInicio: string, ahora = new Date()): string {
  const dia = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const f = new Date(fechaInicio);
  const hoy = dia(ahora);
  const ayer = dia(new Date(ahora.getTime() - 86400000));
  if (dia(f) === hoy) return "hoy";
  if (dia(f) === ayer) return "ayer";
  return `el ${f.toLocaleDateString("es-ES", { weekday: "long", timeZone: "Europe/Madrid" })}`;
}

/** «del martes», «de ayer», «de hoy» */
export function delCuando(fechaInicio: string, ahora = new Date()): string {
  const c = cuandoFueCorto(fechaInicio, ahora);
  return c.startsWith("el ") ? `del ${c.slice(3)}` : `de ${c}`;
}

type Supabase = ReturnType<typeof crearClienteNavegador>;

export async function completarSesion(
  supabase: Supabase,
  sesionId: string,
  series: Record<string, unknown>[],
  nota: string
): Promise<"ok" | "sin-red" | "error"> {
  const ids = [...new Set(series.map((s) => s.rutina_ejercicio_id as string).filter(Boolean))];
  if (ids.length === 0) return "ok";
  const red = (e: { message?: string; code?: string }) =>
    (typeof navigator !== "undefined" && !navigator.onLine) || (/fetch|network/i.test(e.message ?? "") && !e.code);

  /* Las filas «sin hacer» que se guardaron de esos ejercicios sobran */
  const { error: e1 } = await supabase
    .from("series_realizadas")
    .delete()
    .eq("sesion_id", sesionId)
    .eq("completada", false)
    .in("rutina_ejercicio_id", ids);
  if (e1) return red(e1) ? "sin-red" : "error";

  let { error: e2 } = await supabase.from("series_realizadas").insert(series.map((s) => ({ ...s, sesion_id: sesionId })));
  /* Sin las columnas nuevas (SQL aún sin pegar): sin ellas */
  if (e2 && (e2.code === "PGRST204" || e2.code === "42703")) {
    ({ error: e2 } = await supabase.from("series_realizadas").insert(
      series.map((s) => {
        const { reps_parciales: _p, ejercicio_id: _e, ...resto } = s;
        void _p;
        void _e;
        return { ...resto, sesion_id: sesionId };
      })
    ));
  }
  if (e2) return red(e2) ? "sin-red" : "error";

  /* Marca «completada después» y su nota; si falta la columna, da igual */
  const { data: previa } = await supabase.from("sesiones").select("notas_cliente").eq("id", sesionId).maybeSingle();
  const notaNueva = nota.trim()
    ? [previa?.notas_cliente as string | null, `Al completarla: ${nota.trim()}`].filter(Boolean).join("\n")
    : undefined;
  const { error: e3 } = await supabase
    .from("sesiones")
    .update({ completada_en: new Date().toISOString(), ...(notaNueva ? { notas_cliente: notaNueva } : {}) })
    .eq("id", sesionId);
  if (e3 && notaNueva) await supabase.from("sesiones").update({ notas_cliente: notaNueva }).eq("id", sesionId);
  return "ok";
}
