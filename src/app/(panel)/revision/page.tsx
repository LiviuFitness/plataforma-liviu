import { crearClienteServidor } from "@/lib/supabase/servidor";
import {
  calcularRevisionSemanal,
  lunesDe,
  ritmoPorDefecto,
  sugerenciaAjusteKcal,
} from "@/lib/revision";
import RondaRevision, { type FichaRonda } from "./RondaRevision";
import RevisionSabado from "./RevisionSabado";
import { cargarRevisionSabado } from "@/lib/revisionSabado";
import { adherenciaDieta } from "@/lib/adherenciaDieta";

import { SELECT_DIETA_COMPLETA, type ComidaEstructurada } from "@/lib/dietas";
import type { Dieta } from "@/lib/tipos";
import { listosParaSubir, type RutinaParaSubir, type SesionParaSubir } from "@/lib/listosSubir";
import { hoyMadrid } from "@/lib/revisionCliente";
import { informe as calcularInforme, semanaDelInforme, type EntradaCliente } from "@/lib/informeSemanal";
import { semanasDelMeso } from "@/lib/semanasMeso";
import { cargarResumenClientes } from "@/lib/resumenClientes";
import ResumenClientes from "./ResumenClientes";
import Cuestionarios from "./Cuestionarios";
import { cargarCuestionarios } from "@/lib/cuestionariosPanel";
export const dynamic = "force-dynamic";

const DIA = 86400000;

/**
 * Revisiones. Por defecto, la revisión semanal del sábado por bloques
 * (DIETA, CONTACTAR, ENTRENO, COBROS, BAJAS). Con ?vista=ronda, el tablero
 * de la semana y, al abrir a alguien, todo lo que hace falta para decidir
 * su ajuste de dieta y de entreno.
 */
export default async function PaginaRevision({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string; semana?: string }>;
}) {
  const supabase = await crearClienteServidor();
  const ahora = new Date().getTime();
  const hoyISO = hoyMadrid(ahora);
  /* Por defecto, la revisión del sábado por bloques; la ronda cliente a
   * cliente (con el informe) sigue en ?vista=ronda */
  const { vista, semana } = await searchParams;
  if (vista === "cuestionarios") {
    return <Cuestionarios datos={await cargarCuestionarios(supabase, hoyISO, semana)} />;
  }
  if (vista === "clientes") {
    return <ResumenClientes datos={await cargarResumenClientes(supabase, hoyISO)} />;
  }
  if (vista !== "ronda") {
    return <RevisionSabado datos={await cargarRevisionSabado(supabase, hoyISO, ahora)} />;
  }
  const lunes = lunesDe(hoyISO);
  const lunesPasado = new Date(new Date(lunes + "T00:00:00").getTime() - 7 * DIA)
    .toISOString()
    .slice(0, 10);
  /* El informe mira la semana en curso desde el jueves; antes, la pasada */
  const lunesInforme = semanaDelInforme(hoyISO);
  const hace6semanas = new Date(new Date().setDate(new Date().getDate() - 42)).toLocaleDateString("sv-SE");
  const hace14dias = new Date(new Date().setDate(new Date().getDate() - 14)).toISOString();

  const [
    { data: clientes },
    { data: medidas },
    { data: sesiones },
    { data: rutinas },
    { data: dietas },
    { data: preguntas },
    { data: respuestas },
    { data: ajustes },
    { data: comidasHechas },
    { data: sesionesSeries },
    { data: hechas },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, nombre, objetivo, objetivo_ritmo_semanal_pct, avatar_url, proxima_revision, revision_cada_semanas")
      .eq("rol", "cliente")
      .eq("estado", "activo")
      .order("nombre"),
    supabase
      .from("medidas")
      .select("cliente_id, fecha, peso, foto_frontal_url")
      .gte("fecha", hace6semanas)
      .order("fecha"),
    supabase.from("sesiones").select("cliente_id, fecha_inicio, sensacion").gte("fecha_inicio", hace14dias),
    supabase
      .from("rutinas")
      .select(
        `cliente_id, semana_actual,
         rutina_dias ( semana, orden, opcional,
           rutina_ejercicios ( id, ejercicio_id, ejercicios ( nombre ),
             series_prescritas ( tipo, kg, reps, reps_max, rir ) ) )`
      )
      .eq("activa", true)
      .not("cliente_id", "is", null),
    /* Las dos dietas completas: el ajuste propone gramos concretos */
    supabase
      .from("dietas")
      .select(SELECT_DIETA_COMPLETA)
      .eq("activa", true)
      .not("cliente_id", "is", null),
    supabase.from("preguntas_revision").select("id, texto, orden, clave, titulo_corto, tipo, rotativa").order("orden"),
    supabase
      .from("respuestas_revision")
      .select("cliente_id, pregunta_id, semana, respuesta")
      .in("semana", [lunes, lunesPasado]),
    supabase.from("revisiones_kcal").select("cliente_id, delta").gte("creado_en", lunes),
    supabase
      .from("comidas_hechas")
      .select("cliente_id, fecha")
      .gte("fecha", new Date(new Date().setDate(new Date().getDate() - 14)).toLocaleDateString("sv-SE")),
    /* Lo hecho en cuatro semanas, serie a serie: de ahí salen las subidas de carga */
    supabase
      .from("sesiones")
      .select(
        `cliente_id, fecha_inicio,
         series_realizadas ( kg, reps, rir, completada, tipo, ejercicio_sustituto_id,
           ejercicio_id )`
      )
      .gte("fecha_inicio", new Date(new Date().setDate(new Date().getDate() - 28)).toISOString()),
    /* Revisiones ya cerradas esta semana (si la tabla aún no existe, viene vacío) */
    supabase.from("revisiones_hechas").select("cliente_id, delta_kcal, subidas, nota").eq("semana", lunes),
  ]);

  const listos = listosParaSubir(
    (rutinas ?? []) as unknown as RutinaParaSubir[],
    (sesionesSeries ?? []) as unknown as SesionParaSubir[],
    new Map((clientes ?? []).map((c) => [c.id as string, c.nombre as string]))
  );

  const textoPregunta = new Map((preguntas ?? []).map((p) => [p.id as string, p.texto as string]));
  const preguntaPorId = new Map((preguntas ?? []).map((p) => [p.id as string, p]));

  /* Nombres de todos los ejercicios con series en 4 semanas */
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
    const { data } = await supabase.from("ejercicios").select("id, nombre").in("id", listaIds.slice(i, i + 200));
    for (const e of data ?? []) nombresEjercicio.set(e.id as string, e.nombre as string);
  }
  const enMadrid = (t: string) => new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const entradasInforme: EntradaCliente[] = [];
  const ordenPregunta = new Map((preguntas ?? []).map((p) => [p.id as string, p.orden as number]));

  /* La foto más reciente de frente de las últimas 6 semanas */
  const ultimaFoto = new Map<string, { ruta: string; fecha: string }>();
  for (const m of medidas ?? []) {
    if (m.foto_frontal_url) ultimaFoto.set(m.cliente_id, { ruta: m.foto_frontal_url, fecha: m.fecha });
  }
  const rutas = [...ultimaFoto.values()].map((f) => f.ruta);
  const firmadas = new Map<string, string>();
  if (rutas.length > 0) {
    const { data } = await supabase.storage.from("progreso").createSignedUrls(rutas, 3600);
    (data ?? []).forEach((u, i) => u.signedUrl && firmadas.set(rutas[i], u.signedUrl));
  }

  const lunesMs = new Date(lunes + "T00:00:00").getTime();
  const lunesPasadoMs = lunesMs - 7 * DIA;

  const fichas: FichaRonda[] = (clientes ?? []).map((c) => {
    const pesos = (medidas ?? [])
      .filter((m) => m.cliente_id === c.id)
      .map((m) => ({ fecha: m.fecha as string, peso: m.peso === null ? null : Number(m.peso) }));
    /* Semanas cerradas: la en curso aún no dice nada */
    const semanas = calcularRevisionSemanal(pesos).filter((s) => s.inicioSemana < lunes);
    const ultima = semanas[semanas.length - 1] ?? null;
    const ritmo = (c.objetivo_ritmo_semanal_pct as number | null) ?? ritmoPorDefecto(c.objetivo);
    const sugerencia = ultima ? sugerenciaAjusteKcal(ultima.variacionPct, ritmo) : null;

    const suyas = (sesiones ?? []).filter((s) => s.cliente_id === c.id);
    const pasada = suyas.filter((s) => {
      const t = new Date(s.fecha_inicio).getTime();
      return t >= lunesPasadoMs && t < lunesMs;
    });
    const diasPasada = new Set(pasada.map((s) => new Date(s.fecha_inicio).toLocaleDateString("sv-SE"))).size;
    const sens = pasada.map((s) => s.sensacion).filter((v): v is number => v !== null);
    const rutina = (rutinas ?? []).find((r) => r.cliente_id === c.id);
    const objetivo = rutina
      ? ((rutina.rutina_dias ?? []) as { semana: number; opcional?: boolean }[]).filter(
          (d) => d.semana === rutina.semana_actual && !d.opcional
        ).length
      : 0;
    const susDietas = ((dietas ?? []) as unknown as Dieta[]).filter((d) => d.cliente_id === c.id);
    const plan = (tipo: "entreno" | "descanso") => {
      const d = susDietas.find((x) => x.tipo === tipo);
      if (!d) return null;
      const comidas = ((d.dieta_comidas ?? []) as unknown as ComidaEstructurada[]).slice().sort((a, b) => a.orden - b.orden);
      return { dieta: d, comidas };
    };
    const dieta = susDietas.find((d) => d.tipo === "entreno") ?? null;

    /* Sus respuestas: las de esta semana si ya contestó, si no las de la pasada */
    const suyasResp = (respuestas ?? []).filter((r) => r.cliente_id === c.id);
    const semanaResp = suyasResp.some((r) => r.semana === lunes) ? lunes : lunesPasado;
    const cuestionario = suyasResp
      .filter((r) => r.semana === semanaResp && textoPregunta.has(r.pregunta_id))
      .sort((a, b) => (ordenPregunta.get(a.pregunta_id) ?? 0) - (ordenPregunta.get(b.pregunta_id) ?? 0))
      .map((r) => ({ pregunta: textoPregunta.get(r.pregunta_id)!, respuesta: r.respuesta as string }));

    /* Para el informe de la semana */
    const respInforme = suyasResp.filter((r) => r.semana === lunesInforme);
    const respuestasClave: Record<string, string> = {};
    const textos: { titulo: string; respuesta: string }[] = [];
    for (const r of respInforme) {
      const p = preguntaPorId.get(r.pregunta_id);
      if (!p) continue;
      if (p.clave) respuestasClave[p.clave as string] = r.respuesta as string;
      if (p.tipo === "texto" && String(r.respuesta).trim())
        textos.push({ titulo: (p.titulo_corto as string | null) ?? (p.rotativa ? "Pregunta de la semana" : (p.texto as string)), respuesta: r.respuesta as string });
    }
    entradasInforme.push({
      id: c.id as string,
      nombre: c.nombre as string,
      avatar: (c.avatar_url as string | null) ?? null,
      ritmo,
      pesos,
      entrenos: (sesionesSeries ?? []).filter((s) => s.cliente_id === c.id).map((s) => enMadrid(s.fecha_inicio as string)),
      objetivoEntrenos: objetivo,
      semanaRutina: rutina ? Number(rutina.semana_actual) : null,
      totalSemanas: semanasDelMeso(((rutina?.rutina_dias ?? []) as { semana: number }[]).map((d) => d.semana)),
      respuestas: respuestasClave,
      textos,
      series: (sesionesSeries ?? [])
        .filter((s) => s.cliente_id === c.id)
        .flatMap((s) =>
          ((s.series_realizadas ?? []) as SerieRev[])
            .filter((x) => x.completada && x.tipo !== "calentamiento" && x.kg !== null && x.reps !== null && (x.ejercicio_sustituto_id ?? x.ejercicio_id))
            .map((x) => ({ fecha: enMadrid(s.fecha_inicio as string), ejercicioId: (x.ejercicio_sustituto_id ?? x.ejercicio_id)!, kg: Number(x.kg), reps: Number(x.reps) }))
        ),
      nombresEjercicio,
    });

    const foto = ultimaFoto.get(c.id);
    const ajuste = (ajustes ?? []).find((a) => a.cliente_id === c.id);
    const hecha = (hechas ?? []).find((h) => h.cliente_id === c.id);
    const diasRutina = (rutina?.rutina_dias ?? []) as { semana: number }[];

    return {
      id: c.id as string,
      nombre: c.nombre as string,
      avatar: (c.avatar_url as string | null) ?? null,
      objetivo: (c.objetivo as string | null) ?? null,
      pesoMedio: ultima?.mediaPeso ?? null,
      variacionPct: ultima?.variacionPct ?? null,
      semanas: semanas.slice(-4).map((s) => ({ inicio: s.inicioSemana, media: s.mediaPeso, variacionPct: s.variacionPct })),
      tienePeso: ultima?.inicioSemana === lunesPasado,
      tieneFoto: !!foto && foto.fecha >= lunesPasado,
      proximaRevision: (c.proxima_revision as string | null) ?? null,
      cadaSemanas: (c.revision_cada_semanas as number | null) ?? 4,
      listos: listos.filter((l) => l.clienteId === c.id),
      semanaRutina: rutina ? Number(rutina.semana_actual) : null,
      totalSemanas: semanasDelMeso(diasRutina.map((d) => d.semana)),
      hecha: hecha ? { delta: Number(hecha.delta_kcal), subidas: Number(hecha.subidas), nota: (hecha.nota as string | null) ?? null } : null,
      ritmo,
      entrenos: diasPasada,
      objetivoEntrenos: objetivo,
      sensacion: sens.length ? sens.reduce((a, b) => a + b, 0) / sens.length : null,
      cuestionario,
      foto: foto && firmadas.has(foto.ruta) ? { url: firmadas.get(foto.ruta)!, fecha: foto.fecha } : null,
      dieta: dieta ? { id: dieta.id as string, kcal: Number(dieta.kcal_obj) } : null,
      dietaPct: dieta
        ? adherenciaDieta(
            (comidasHechas ?? []).filter((h) => h.cliente_id === c.id) as { fecha: string }[],
            ((dieta.dieta_comidas ?? []) as unknown[]).length,
            hoyISO
          )
        : null,
      sugerencia,
      ajustadoEstaSemana: ajuste ? Number(ajuste.delta) : null,
      planes: { entreno: plan("entreno"), descanso: plan("descanso") },
    };
  });

  const { informe, porCliente } = calcularInforme(entradasInforme, lunesInforme, hoyISO, listos.length);
  for (const f of fichas) f.suSemana = porCliente.get(f.id) ?? null;

  return <RondaRevision fichas={fichas} hoy={hoyISO} lunes={lunes} informe={informe} />;
}
