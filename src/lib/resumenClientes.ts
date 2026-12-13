import type { crearClienteServidor } from "@/lib/supabase/servidor";
import { ritmoPorDefecto } from "@/lib/revision";
import { semanaDelInforme, suSemana, type EntradaCliente, type SuSemana } from "@/lib/informeSemanal";
import { semanasDelMeso } from "@/lib/semanasMeso";
import { adherenciaDieta } from "@/lib/adherenciaDieta";
import { clientesSinLeer } from "@/lib/chatSinLeer";

type Db = Awaited<ReturnType<typeof crearClienteServidor>>;

const DIA = 86400000;
const sumarDias = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10);
const enMadrid = (t: string) => new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

/** Lo que sale de cada cliente en «Por cliente» de Revisiones. */
export interface FilaResumen {
  id: string;
  nombre: string;
  avatar: string | null;
  semana: SuSemana;
  /** Media de la semana anterior, para poner «82,4 → 82,1» */
  mediaAnterior: number | null;
  /** Sensación media de sus entrenos de la semana (1–5) */
  sensacion: number | null;
  /** Comidas marcadas en los últimos 7 días (null si no usa el check) */
  dietaPct: number | null;
  fotoSemana: boolean;
  chatSinLeer: boolean;
  semanaMeso: number | null;
  totalMeso: number;
}

export interface DatosResumen {
  lunes: string;
  domingo: string;
  hoy: string;
  filas: FilaResumen[];
}

/**
 * Resumen de la semana de cada cliente activo: entrenos, media de peso y
 * ritmo, formulario, dieta, foto y chat. La semana es la misma que la del
 * informe: la en curso a partir del jueves; antes, la pasada.
 */
export async function cargarResumenClientes(supabase: Db, hoyISO: string): Promise<DatosResumen> {
  const lunes = semanaDelInforme(hoyISO);
  const domingo = sumarDias(lunes, 6);
  const desdePesos = sumarDias(lunes, -42);
  const desdeSeries = sumarDias(lunes, -15);

  const [
    { data: clientes },
    { data: medidas },
    { data: sesiones },
    { data: rutinas },
    { data: preguntas },
    { data: respuestas },
    { data: dietas },
    { data: comidasHechas },
    { data: ultimosMensajes },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, nombre, objetivo, objetivo_ritmo_semanal_pct, avatar_url")
      .eq("rol", "cliente")
      .eq("estado", "activo")
      .order("nombre"),
    supabase.from("medidas").select("cliente_id, fecha, peso, foto_frontal_url").gte("fecha", desdePesos).order("fecha"),
    supabase
      .from("sesiones")
      .select("cliente_id, fecha_inicio, sensacion, series_realizadas ( kg, reps, completada, tipo, ejercicio_id, ejercicio_sustituto_id )")
      .gte("fecha_inicio", `${desdeSeries}T00:00:00Z`),
    supabase
      .from("rutinas")
      .select("cliente_id, semana_actual, rutina_dias ( semana, opcional )")
      .eq("activa", true)
      .not("cliente_id", "is", null),
    supabase.from("preguntas_revision").select("id, texto, clave, titulo_corto, tipo, rotativa"),
    supabase.from("respuestas_revision").select("cliente_id, pregunta_id, respuesta").eq("semana", lunes),
    supabase
      .from("dietas")
      .select("cliente_id, tipo, dieta_comidas ( id )")
      .eq("activa", true)
      .eq("tipo", "entreno")
      .not("cliente_id", "is", null),
    supabase.from("comidas_hechas").select("cliente_id, fecha").gte("fecha", sumarDias(hoyISO, -14)),
    supabase.from("mensajes").select("id, cliente_id, remitente").order("creado_en", { ascending: false }).limit(400),
  ]);

  type Serie = { kg: number | null; reps: number | null; completada: boolean; tipo: string; ejercicio_id: string | null; ejercicio_sustituto_id: string | null };

  /* Nombres de los ejercicios con series (para «sube» y «estancado») */
  const idsEj = new Set<string>();
  for (const s of sesiones ?? [])
    for (const x of (s.series_realizadas ?? []) as Serie[]) {
      const id = x.ejercicio_sustituto_id ?? x.ejercicio_id;
      if (id) idsEj.add(id);
    }
  const nombresEjercicio = new Map<string, string>();
  const ids = [...idsEj];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from("ejercicios").select("id, nombre").in("id", ids.slice(i, i + 200));
    for (const e of data ?? []) nombresEjercicio.set(e.id as string, e.nombre as string);
  }

  const preguntaPorId = new Map((preguntas ?? []).map((p) => [p.id as string, p]));
  const sinLeer = await clientesSinLeer(supabase, (ultimosMensajes ?? []) as { id: string; cliente_id: string; remitente: string }[]);

  const filas: FilaResumen[] = (clientes ?? []).map((c) => {
    const id = c.id as string;
    const pesos = (medidas ?? [])
      .filter((m) => m.cliente_id === id)
      .map((m) => ({ fecha: m.fecha as string, peso: m.peso === null ? null : Number(m.peso) }));
    const suyas = (sesiones ?? []).filter((s) => s.cliente_id === id);
    const rutina = (rutinas ?? []).find((r) => r.cliente_id === id);
    const diasRutina = (rutina?.rutina_dias ?? []) as { semana: number; opcional?: boolean }[];
    const objetivoEntrenos = rutina ? diasRutina.filter((d) => d.semana === rutina.semana_actual && !d.opcional).length : 0;

    const respuestasClave: Record<string, string> = {};
    const textos: { titulo: string; respuesta: string }[] = [];
    const suyasResp = (respuestas ?? []).filter((r) => r.cliente_id === id && String(r.respuesta ?? "").trim());
    for (const r of suyasResp) {
      const p = preguntaPorId.get(r.pregunta_id as string);
      if (!p) continue;
      if (p.clave) respuestasClave[p.clave as string] = r.respuesta as string;
      if (p.tipo === "texto")
        textos.push({
          titulo: (p.titulo_corto as string | null) ?? (p.rotativa ? "Pregunta de la semana" : (p.texto as string)),
          respuesta: r.respuesta as string,
        });
    }

    const entrada: EntradaCliente = {
      id,
      nombre: c.nombre as string,
      avatar: (c.avatar_url as string | null) ?? null,
      ritmo: (c.objetivo_ritmo_semanal_pct as number | null) ?? ritmoPorDefecto(c.objetivo as string | null),
      pesos,
      entrenos: suyas.map((s) => enMadrid(s.fecha_inicio as string)),
      objetivoEntrenos,
      semanaRutina: rutina ? Number(rutina.semana_actual) : null,
      totalSemanas: semanasDelMeso(diasRutina.map((d) => d.semana)),
      respuestas: respuestasClave,
      textos,
      contesto: suyasResp.length > 0,
      series: suyas.flatMap((s) =>
        ((s.series_realizadas ?? []) as Serie[])
          .filter((x) => x.completada && x.tipo !== "calentamiento" && x.kg !== null && x.reps !== null && (x.ejercicio_sustituto_id ?? x.ejercicio_id))
          .map((x) => ({ fecha: enMadrid(s.fecha_inicio as string), ejercicioId: (x.ejercicio_sustituto_id ?? x.ejercicio_id)!, kg: Number(x.kg), reps: Number(x.reps) }))
      ),
      nombresEjercicio,
    };
    const { semana } = suSemana(entrada, lunes, hoyISO);

    /* Media de la semana anterior (con datos) */
    const anteriores = pesos.filter((p) => p.peso !== null && p.fecha >= sumarDias(lunes, -7) && p.fecha < lunes).map((p) => p.peso as number);
    const mediaAnterior = anteriores.length ? anteriores.reduce((a, b) => a + b, 0) / anteriores.length : null;

    const sens = suyas
      .filter((s) => {
        const f = enMadrid(s.fecha_inicio as string);
        return f >= lunes && f <= domingo;
      })
      .map((s) => s.sensacion as number | null)
      .filter((v): v is number => v !== null);

    const dieta = (dietas ?? []).find((d) => d.cliente_id === id);
    const nComidas = ((dieta?.dieta_comidas ?? []) as unknown[]).length;

    return {
      id,
      nombre: entrada.nombre,
      avatar: entrada.avatar,
      semana,
      mediaAnterior,
      sensacion: sens.length ? sens.reduce((a, b) => a + b, 0) / sens.length : null,
      dietaPct: dieta ? adherenciaDieta((comidasHechas ?? []).filter((h) => h.cliente_id === id) as { fecha: string }[], nComidas, hoyISO) : null,
      fotoSemana: (medidas ?? []).some((m) => m.cliente_id === id && m.foto_frontal_url && m.fecha >= lunes && m.fecha <= domingo),
      chatSinLeer: sinLeer.has(id),
      semanaMeso: entrada.semanaRutina,
      totalMeso: entrada.totalSemanas,
    };
  });

  return { lunes, domingo, hoy: hoyISO, filas };
}
