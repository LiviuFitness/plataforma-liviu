import type { SupabaseClient } from "@supabase/supabase-js";
import { ritmoPorDefecto } from "@/lib/revision";
import { listosParaSubir, type RutinaParaSubir, type SesionParaSubir } from "@/lib/listosSubir";
import { informe, semanaDelInforme, type EntradaCliente, type Informe } from "@/lib/informeSemanal";
import { semanasDelMeso } from "@/lib/semanasMeso";

const DIA = 86400000;
const enMadrid = (t: string) => new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

/**
 * El informe semanal de Revisiones calculado fuera de la página (para el
 * aviso de los sábados): mismas consultas y mismas reglas que la pestaña.
 */
export async function informeDeLaSemana(db: SupabaseClient, hoyISO: string): Promise<Informe> {
  const lunesInforme = semanaDelInforme(hoyISO);
  const ahora = Date.now();
  const hace6semanas = new Date(ahora - 42 * DIA).toLocaleDateString("sv-SE");
  const hace28dias = new Date(ahora - 28 * DIA).toISOString();

  const [{ data: clientes }, { data: medidas }, { data: rutinas }, { data: preguntas }, { data: respuestas }, { data: sesionesSeries }] =
    await Promise.all([
      db.from("profiles").select("id, nombre, objetivo, objetivo_ritmo_semanal_pct, avatar_url").eq("rol", "cliente").eq("estado", "activo").order("nombre"),
      db.from("medidas").select("cliente_id, fecha, peso").gte("fecha", hace6semanas).order("fecha").range(0, 9999),
      db
        .from("rutinas")
        .select(
          `cliente_id, semana_actual,
           rutina_dias ( semana, orden, opcional,
             rutina_ejercicios ( id, ejercicio_id, ejercicios ( nombre ),
               series_prescritas ( tipo, kg, reps, reps_max, rir ) ) )`
        )
        .eq("activa", true)
        .not("cliente_id", "is", null),
      db.from("preguntas_revision").select("id, texto, clave, titulo_corto, tipo, rotativa"),
      db.from("respuestas_revision").select("cliente_id, pregunta_id, respuesta").eq("semana", lunesInforme),
      db
        .from("sesiones")
        .select(
          `cliente_id, fecha_inicio,
           series_realizadas ( kg, reps, rir, completada, tipo, ejercicio_sustituto_id, ejercicio_id )`
        )
        .gte("fecha_inicio", hace28dias)
        .range(0, 9999),
    ]);

  const listos = listosParaSubir(
    (rutinas ?? []) as unknown as RutinaParaSubir[],
    (sesionesSeries ?? []) as unknown as SesionParaSubir[],
    new Map((clientes ?? []).map((c) => [c.id as string, c.nombre as string]))
  );

  type SerieRev = { kg: number | null; reps: number | null; completada: boolean; tipo: string; ejercicio_id: string | null; ejercicio_sustituto_id: string | null };
  const idsEj = new Set<string>();
  for (const s of sesionesSeries ?? [])
    for (const x of (s.series_realizadas ?? []) as SerieRev[]) {
      const id = x.ejercicio_sustituto_id ?? x.ejercicio_id;
      if (id) idsEj.add(id);
    }
  const nombresEjercicio = new Map<string, string>();
  const listaIds = [...idsEj];
  for (let i = 0; i < listaIds.length; i += 200) {
    const { data } = await db.from("ejercicios").select("id, nombre").in("id", listaIds.slice(i, i + 200));
    for (const e of data ?? []) nombresEjercicio.set(e.id as string, e.nombre as string);
  }
  const preguntaPorId = new Map((preguntas ?? []).map((p) => [p.id as string, p]));

  const entradas: EntradaCliente[] = (clientes ?? []).map((c) => {
    const pesos = (medidas ?? [])
      .filter((m) => m.cliente_id === c.id)
      .map((m) => ({ fecha: m.fecha as string, peso: m.peso === null ? null : Number(m.peso) }));
    const rutina = (rutinas ?? []).find((r) => r.cliente_id === c.id);
    const dias = (rutina?.rutina_dias ?? []) as { semana: number; opcional?: boolean }[];
    const respuestasClave: Record<string, string> = {};
    const textos: { titulo: string; respuesta: string }[] = [];
    for (const r of (respuestas ?? []).filter((r) => r.cliente_id === c.id)) {
      const p = preguntaPorId.get(r.pregunta_id);
      if (!p) continue;
      if (p.clave) respuestasClave[p.clave as string] = r.respuesta as string;
      if (p.tipo === "texto" && String(r.respuesta).trim())
        textos.push({ titulo: (p.titulo_corto as string | null) ?? (p.rotativa ? "Pregunta de la semana" : (p.texto as string)), respuesta: r.respuesta as string });
    }
    const suyas = (sesionesSeries ?? []).filter((s) => s.cliente_id === c.id);
    return {
      id: c.id as string,
      nombre: c.nombre as string,
      avatar: (c.avatar_url as string | null) ?? null,
      ritmo: (c.objetivo_ritmo_semanal_pct as number | null) ?? ritmoPorDefecto(c.objetivo),
      pesos,
      entrenos: suyas.map((s) => enMadrid(s.fecha_inicio as string)),
      objetivoEntrenos: rutina ? dias.filter((d) => d.semana === rutina.semana_actual && !d.opcional).length : 0,
      semanaRutina: rutina ? Number(rutina.semana_actual) : null,
      totalSemanas: semanasDelMeso(dias.map((d) => d.semana)),
      respuestas: respuestasClave,
      textos,
      series: suyas.flatMap((s) =>
        ((s.series_realizadas ?? []) as SerieRev[])
          .filter((x) => x.completada && x.tipo !== "calentamiento" && x.kg !== null && x.reps !== null && (x.ejercicio_sustituto_id ?? x.ejercicio_id))
          .map((x) => ({ fecha: enMadrid(s.fecha_inicio as string), ejercicioId: (x.ejercicio_sustituto_id ?? x.ejercicio_id)!, kg: Number(x.kg), reps: Number(x.reps) }))
      ),
      nombresEjercicio,
    };
  });

  return informe(entradas, lunesInforme, hoyISO, listos.length).informe;
}

/** El texto del aviso: cuántos clientes hay en cada apartado, como el informe del Excel. */
export function avisoDelInforme(inf: Informe): { titulo: string; cuerpo: string } {
  const cuenta = (tema: string) => new Set(inf.avisos.filter((a) => a.tema === tema).map((a) => a.clienteId)).size;
  const partes = [
    [cuenta("dieta"), "dieta"],
    [cuenta("contactar"), "contactar"],
    [cuenta("datos"), "corregir datos"],
    [cuenta("entreno"), "entreno"],
  ]
    .filter(([n]) => (n as number) > 0)
    .map(([n, t]) => `${n} ${t}`);
  return {
    titulo: "Tu informe de la semana 📋",
    cuerpo: `${inf.frase}${partes.length ? ` Avisos: ${partes.join(" · ")}.` : ""} Toca para verlo entero.`,
  };
}
