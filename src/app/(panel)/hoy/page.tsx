import Link from "next/link";
import {
  CalendarCheck,
  ChevronRight,
  Star,
  Wallet,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  Dumbbell,
  HeartPulse,
  Flame,
} from "lucide-react";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import TarjetaAvisos from "@/componentes/TarjetaAvisos";
import { Avatar, IconoTarjeta } from "@/componentes/ui";
import { estadoRevision, hoyMadrid } from "@/lib/revisionCliente";
import type { Alerta } from "@/lib/tipos";
import { calcularRevisionSemanal } from "@/lib/revision";
import { cuandoRenueva, estadoRenovacion, fechaCorta } from "@/lib/renovaciones";
import type { Plan } from "@/lib/tipos";
import { listosParaSubir, type RutinaParaSubir, type SesionParaSubir } from "@/lib/listosSubir";
import { calcularSugerencias } from "@/lib/sugerencias";
import { type FilaRenovacion } from "./RenuevanSemana";
import ListosSubir from "./ListosSubir";
import TecnicaPorRevisar, { type VideoTecnica } from "./TecnicaPorRevisar";
import { leerTecnica } from "@/lib/videoChat";
import MensajesSugeridos from "./MensajesSugeridos";
import { type Recordatorio } from "./Recordatorios";
import GrupoPanel from "@/componentes/GrupoPanel";
import EntrenosPorVer from "./EntrenosPorVer";
import VistaPendiente, { type MesoPorPreparar } from "./VistaPendiente";
import { clientesSinLeer } from "@/lib/chatSinLeer";
import { faltanSemanas, semanasDelMeso, textoSemanas } from "@/lib/semanasMeso";

interface RecordSemana {
  cliente_id: string;
  nombre: string;
  ejercicio: string;
  kg_nuevo: number;
  kg_previo: number;
}

export const dynamic = "force-dynamic";

interface Riesgo {
  clienteId: string;
  nombre: string;
  score: number;
  motivos: string[];
}

const DIA_MS = 86400000;

/** «2026-12-07» + n días */
const sumarDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);

/** Fechas por cliente */
function agrupar(filas: { cliente_id: string; fecha: string }[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const f of filas) m.set(f.cliente_id, [...(m.get(f.cliente_id) ?? []), String(f.fecha)]);
  return m;
}

/**
 * Pantalla "Hoy". Dos vistas: «Pendiente», solo lo que no puede esperar
 * (quien te ha escrito) y cuatro carpetas (mesos por preparar, revisión
 * semanal, cobros del mes, entrenos de hoy) que se abren aquí mismo; y
 * «Resumen», las cifras, el seguimiento y lo informativo. Quién no apunta,
 * dietas sin tocar y peso estancado esperan a la revisión del sábado.
 */
export default async function PaginaHoy({ searchParams }: { searchParams: Promise<{ vista?: string; carpeta?: string }> }) {
  const parametros = await searchParams;
  const resumen = parametros.vista === "resumen";
  const carpeta = parametros.carpeta ?? null;
  const supabase = await crearClienteServidor();
  const yo = await obtenerUsuario();
  /* ¿Tiene los avisos activados en algún dispositivo? Sin ellos no le
   * llega el de fin de meso ni ninguno */
  const { count: misAvisos } = yo
    ? await supabase.from("push_suscripciones").select("endpoint", { count: "exact", head: true }).eq("usuario_id", yo.id)
    : { count: 1 };

  const [
    { data: clientes },
    { data: adherencias },
    { data: alertas },
    { data: sesiones },
    { data: medidas },
    { data: records },
    { count: leadsNuevos },
    { data: mensajes },
    { data: dietasActivas },
    { data: revisiones },
    { data: pesosRecientes },
    { data: pagos },
    { data: notas },
    { data: rutinasActivas },
    { data: sesionesSeries },
    { data: comidasRecientes },
    { count: compartidos },
    { data: rutinasMeso },
    { count: porVer },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, nombre, fecha_alta, objetivo, plan, avatar_url, proxima_revision, renovacion_base, pausa_hasta, pausa_motivo")
      .eq("rol", "cliente")
      .eq("estado", "activo")
      .order("nombre"),
    supabase.from("v_adherencia").select("cliente_id, adherencia"),
    supabase.from("v_alertas").select("cliente_id, nombre, tipo, mensaje"),
    supabase
      .from("sesiones")
      .select("cliente_id, fecha_inicio, sensacion")
      .order("fecha_inicio", { ascending: false })
      .limit(300),
    supabase
      .from("medidas")
      .select("cliente_id, fecha")
      .order("fecha", { ascending: false })
      .limit(300),
    supabase
      .from("v_records_semana")
      .select("*")
      .order("kg_nuevo", { ascending: false })
      .limit(20),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("estado", "nuevo"),
    supabase
      .from("mensajes")
      .select("id, cliente_id, remitente, creado_en, texto, imagen")
      .order("creado_en", { ascending: false })
      .limit(500),
    /* "Toca revisar la dieta": la dieta de entreno activa de cada uno,
     * sus ajustes de kcal y los pesos de las últimas semanas. */
    supabase
      .from("dietas")
      .select("cliente_id, kcal_obj, creada_en")
      .eq("activa", true)
      .eq("tipo", "entreno")
      .not("cliente_id", "is", null),
    supabase
      .from("revisiones_kcal")
      .select("cliente_id, creado_en")
      .order("creado_en", { ascending: false }),
    supabase
      .from("medidas")
      .select("cliente_id, fecha, peso")
      .not("peso", "is", null)
      .gte("fecha", new Date(new Date().setDate(new Date().getDate() - 42)).toLocaleDateString("sv-SE"))
      .limit(3000),
    /* Cobros: todos, porque cada uno cuenta como una renovación pagada
     * (es una tabla pequeña: un apunte por cliente y mes). */
    supabase
      .from("pagos")
      .select("id, cliente_id, importe, fecha")
      .order("fecha", { ascending: false }),
    /* Recordatorios que ya tocan */
    supabase
      .from("notas_cliente")
      .select("id, cliente_id, texto, recordar_en, creada_en")
      .eq("hecha", false)
      .lte("recordar_en", new Date().toLocaleDateString("sv-SE"))
      .order("recordar_en"),
    /* Listos para subir: lo pautado de cada rutina activa… */
    supabase
      .from("rutinas")
      .select(
        `cliente_id, semana_actual,
         rutina_dias ( semana, orden,
           rutina_ejercicios ( id, ejercicio_id, ejercicios ( nombre ),
             series_prescritas ( tipo, kg, reps, reps_max, rir ) ) )`
      )
      .eq("activa", true)
      .not("cliente_id", "is", null),
    /* …y lo hecho en las últimas cuatro semanas */
    supabase
      .from("sesiones")
      .select(
        `cliente_id, fecha_inicio,
         series_realizadas ( kg, reps, rir, completada, tipo, ejercicio_sustituto_id,
           ejercicio_id )`
      )
      .gte("fecha_inicio", new Date(new Date().setDate(new Date().getDate() - 28)).toISOString()),
    /* Comidas marcadas en 3 semanas: quien deja de marcarlas se enfría */
    supabase
      .from("comidas_hechas")
      .select("cliente_id, fecha")
      .gte("fecha", new Date(new Date().setDate(new Date().getDate() - 21)).toLocaleDateString("sv-SE"))
      .limit(5000),
    /* Entrenos compartidos en la comunidad en 7 días */
    supabase
      .from("entrenos_compartidos")
      .select("id", { count: "exact", head: true })
      .gte("creado_en", new Date(new Date().setDate(new Date().getDate() - 7)).toISOString()),
    /* Mesociclos: semanas de cada rutina activa, para ver quién termina */
    supabase
      .from("rutinas")
      .select("id, nombre, semana_actual, cliente_id, rutina_dias ( id, semana )")
      .eq("activa", true)
      .eq("es_plantilla", false)
      .not("cliente_id", "is", null),
    /* Entrenos de los últimos 3 días que aún no has visto (si falta la
     * columna vista_en, la cuenta sale vacía y la carpeta dice 0) */
    supabase
      .from("sesiones")
      .select("id", { count: "exact", head: true })
      .is("vista_en", null)
      .not("fecha_fin", "is", null)
      .gte("fecha_inicio", new Date(new Date().setDate(new Date().getDate() - 3)).toISOString()),
  ]);
  const compartidosSemana = compartidos ?? 0;

  const listaClientes = clientes ?? [];

  /* Terminan mesociclo: en la penúltima semana de una rutina de 4 o más
   * (o ya en la última). Se quita solo al cambiarle la rutina. */
  const activosIds = new Set(listaClientes.map((c) => c.id as string));
  const rutinasFin = (rutinasMeso ?? [])
    .map((r) => {
      const dias = (r.rutina_dias ?? []) as { id: string; semana: number }[];
      return { ...r, dias, total: dias.length ? semanasDelMeso(dias.map((d) => d.semana)) : 0 };
    })
    .filter((r) => activosIds.has(r.cliente_id as string) && r.total >= 4 && Number(r.semana_actual) >= r.total - 1);
  const diasPenultima = rutinasFin.flatMap((r) => r.dias.filter((d) => d.semana === r.total - 1).map((d) => d.id));
  const { data: sesionesPenultima } = diasPenultima.length
    ? await supabase.from("sesiones").select("dia_id").in("dia_id", diasPenultima)
    : { data: [] as { dia_id: string }[] };
  const hechosPenultima = new Set((sesionesPenultima ?? []).map((x) => x.dia_id as string));
  /* Borradores de meso ya empezados (guardados en la cuenta); sin la
   * tabla todavía, la consulta falla y no se marca ninguno */
  const { data: borradoresMeso } = rutinasFin.length
    ? await supabase.from("borradores_meso").select("cliente_id").in("cliente_id", rutinasFin.map((r) => r.cliente_id as string))
    : { data: [] as { cliente_id: string }[] };
  const conBorrador = new Set((borradoresMeso ?? []).map((b) => b.cliente_id as string));
  const mesociclos = rutinasFin.map((r) => {
    const penultima = r.dias.filter((d) => d.semana === r.total - 1);
    const completa = penultima.length > 0 && penultima.every((d) => hechosPenultima.has(d.id));
    return {
      clienteId: r.cliente_id as string,
      rutinaId: r.id as string,
      semana: Number(r.semana_actual),
      total: r.total,
      completa,
      nombre: (listaClientes.find((c) => c.id === r.cliente_id)?.nombre as string) ?? "Cliente",
      borrador: conBorrador.has(r.cliente_id as string),
      estado:
        (Number(r.semana_actual) >= r.total
          ? `En la última semana (${r.total} de ${r.total})`
          : completa
            ? `Semana ${r.total - 1} de ${r.total} completada · le queda 1`
            : `En la semana ${r.total - 1} de ${r.total}`) + (conBorrador.has(r.cliente_id as string) ? " · meso nuevo empezado" : ""),
    };
  });
  const fotoDe = new Map(listaClientes.map((c) => [c.id as string, (c.avatar_url as string | null) ?? null]));
  const listaAlertas = (alertas ?? []) as Alerta[];

  // Adherencia media de los clientes activos
  const mapaAdh = new Map(
    (adherencias ?? []).map((a) => [a.cliente_id, a.adherencia as number])
  );
  const media =
    listaClientes.length > 0
      ? Math.round(
          listaClientes.reduce((s, c) => s + (mapaAdh.get(c.id) ?? 0), 0) /
            listaClientes.length
        )
      : 0;

  // Sesiones y última medida por cliente
  const sesionesPorCliente = new Map<
    string,
    { fecha: string; sensacion: number | null }[]
  >();
  for (const s of sesiones ?? []) {
    const lista = sesionesPorCliente.get(s.cliente_id) ?? [];
    lista.push({ fecha: s.fecha_inicio, sensacion: s.sensacion });
    sesionesPorCliente.set(s.cliente_id, lista);
  }
  const ultimaMedida = new Map<string, string>();
  for (const m of medidas ?? []) {
    if (!ultimaMedida.has(m.cliente_id)) ultimaMedida.set(m.cliente_id, m.fecha);
  }

  /* "Última actividad" se ha ido con la lista que lo usaba: ahora la
   * rejilla de la semana enseña lo mismo y con más detalle. */

  // Alertas agrupadas por cliente
  const alertasPorCliente = new Map<string, Alerta[]>();
  for (const a of listaAlertas) {
    const lista = alertasPorCliente.get(a.cliente_id) ?? [];
    lista.push(a);
    alertasPorCliente.set(a.cliente_id, lista);
  }

  /* --------- Radar de riesgo de abandono ---------
     Puntúa señales negativas por cliente con los datos que ya hay:
     inactividad, adherencia baja, sensaciones bajas, sin pesarse
     y peso estancado. No usa IA: es un cálculo directo. */
  const riesgos: Riesgo[] = listaClientes.map((c) => {
    const motivos: string[] = [];
    let score = 0;

    const ses = sesionesPorCliente.get(c.id) ?? [];
    if (ses.length === 0) {
      const diasAlta = c.fecha_alta
        ? Math.floor((Date.now() - new Date(c.fecha_alta).getTime()) / DIA_MS)
        : 0;
      if (diasAlta >= 7) {
        score += 2;
        motivos.push("Nunca ha registrado una sesión");
      }
    } else {
      const dias = Math.floor(
        (Date.now() - new Date(ses[0].fecha).getTime()) / DIA_MS
      );
      if (dias >= 7) {
        score += 3;
        motivos.push(`Sin entrenar ${dias} días`);
      } else if (dias >= 5) {
        score += 2;
        motivos.push(`Sin entrenar ${dias} días`);
      } else if (dias >= 3) {
        score += 1;
        motivos.push(`Sin entrenar ${dias} días`);
      }
      const sens = ses
        .map((x) => x.sensacion)
        .filter((v): v is number => v !== null)
        .slice(0, 3);
      if (sens.length >= 2 && sens.reduce((a, b) => a + b, 0) / sens.length <= 2.4) {
        score += 2;
        motivos.push("Sensaciones bajas en sus últimos entrenos");
      }
    }

    const adh = mapaAdh.get(c.id) ?? 0;
    if (adh < 40) {
      score += 2;
      motivos.push(`Adherencia ${adh}% (últimas 4 semanas)`);
    } else if (adh < 70) {
      score += 1;
      motivos.push(`Adherencia ${adh}% (últimas 4 semanas)`);
    }

    const medida = ultimaMedida.get(c.id);
    if (medida && (Date.now() - new Date(medida).getTime()) / DIA_MS >= 14) {
      score += 1;
      motivos.push("Sin registrar peso en 2+ semanas");
    }

    for (const a of alertasPorCliente.get(c.id) ?? []) {
      if (a.tipo === "peso_estancado") {
        score += 1;
        motivos.push(a.mensaje);
      }
      if (a.tipo === "sin_valoracion") motivos.push(a.mensaje);
    }

    return { clienteId: c.id, nombre: c.nombre, score, motivos };
  });

  const enRiesgo = riesgos
    .filter((r) => r.score >= 3)
    .sort((a, b) => b.score - a.score);

  // Avisos positivos: semanas completadas listas para avanzar
  const listosParaAvanzar = listaAlertas.filter((a) => a.tipo === "semana_completa");
  const recordsSemana = (records ?? []) as RecordSemana[];
  /* El mejor récord de la semana de cada uno (vienen de mayor a menor kg) */
  const recordPorCliente = new Map<string, { ejercicio: string; kg: number }>();
  for (const r of recordsSemana) {
    if (!recordPorCliente.has(r.cliente_id)) recordPorCliente.set(r.cliente_id, { ejercicio: r.ejercicio, kg: Number(r.kg_nuevo) });
  }

  /* Chat pendiente: el último mensaje del hilo lo mandó el cliente.
   * Mismo criterio que la lista de clientes, para que no digan cosas
   * distintas. */
  const chatSinResponder = new Map<string, boolean>();
  const ultimoMensajeTuyo = new Map<string, number>();
  for (const m of mensajes ?? []) {
    if (!chatSinResponder.has(m.cliente_id)) {
      chatSinResponder.set(m.cliente_id, m.remitente === "cliente");
    }
    if (m.remitente === "entrenador" && !ultimoMensajeTuyo.has(m.cliente_id)) {
      ultimoMensajeTuyo.set(m.cliente_id, new Date(m.creado_en).getTime());
    }
  }
  /* «Te esperan»: te han escrito y aún no has abierto su chat (en
   * cuanto lo abres, sale de aquí y del número de la barra) */
  const sinLeer = await clientesSinLeer(supabase, (mensajes ?? []) as { id: string; cliente_id: string; remitente: string }[]);
  const esperandoRespuesta = listaClientes.filter((c) => chatSinResponder.get(c.id) && sinLeer.has(c.id));

  /* La semana, cliente a cliente: siete casillas de lunes a domingo.
   * Sustituye a "Actividad reciente", que repetía los mismos nombres que
   * "Para hoy" con otras palabras. */
  const lunes = new Date();
  lunes.setHours(0, 0, 0, 0);
  lunes.setDate(lunes.getDate() - ((lunes.getDay() + 6) % 7));
  const lunesPasado = new Date(lunes.getTime() - 7 * DIA_MS);

  const semanaPorCliente = new Map<string, boolean[]>();
  let entrenosEstaSemana = 0;
  let entrenosSemanaPasada = 0;
  for (const c of listaClientes) semanaPorCliente.set(c.id, [false, false, false, false, false, false, false]);
  for (const ses of sesiones ?? []) {
    const t = new Date(ses.fecha_inicio);
    if (t >= lunes) {
      entrenosEstaSemana++;
      const fila = semanaPorCliente.get(ses.cliente_id);
      if (fila) fila[(t.getDay() + 6) % 7] = true;
    } else if (t >= lunesPasado) {
      entrenosSemanaPasada++;
    }
  }

  const fecha = new Date().toLocaleDateString("es-ES", { weekday: "long" });

  const DIAS_SEMANA = ["L", "M", "X", "J", "V", "S", "D"];

  /* Toca revisar la dieta: 4 semanas o más desde el último ajuste de
   * kcal. Si nunca se ha ajustado, cuenta desde que se le puso la dieta:
   * así un cliente recién llegado no sale aquí el primer día. */
  const ahora = new Date().getTime();

  /* Revisiones de esta semana (hasta el domingo) y las atrasadas */
  const hoyIso = hoyMadrid(ahora);
  const hastaDomingo = 6 - ((new Date(`${hoyIso}T12:00:00Z`).getUTCDay() + 6) % 7);
  const revisionesSemana = listaClientes
    .filter((c) => c.proxima_revision)
    .map((c) => ({ id: c.id as string, nombre: c.nombre as string, fecha: c.proxima_revision as string, ...estadoRevision(c.proxima_revision as string, hoyIso) }))
    .filter((r) => r.dias <= hastaDomingo)
    .sort((a, b) => a.dias - b.dias);
  const ultimoAjuste = new Map<string, string>();
  for (const r of revisiones ?? []) {
    if (!ultimoAjuste.has(r.cliente_id)) ultimoAjuste.set(r.cliente_id, r.creado_en);
  }
  const pesosDe = new Map<string, { fecha: string; peso: number }[]>();
  for (const m of pesosRecientes ?? []) {
    const arr = pesosDe.get(m.cliente_id) ?? [];
    arr.push({ fecha: m.fecha, peso: Number(m.peso) });
    pesosDe.set(m.cliente_id, arr);
  }
  const nombreDe = new Map(listaClientes.map((c) => [c.id, c.nombre as string]));
  const objetivoDe = new Map(
    listaClientes.map((c) => [c.id, ((c.objetivo as string | null) ?? "").toLowerCase()])
  );
  const tocaRevisar = (dietasActivas ?? [])
    .filter((d) => nombreDe.has(d.cliente_id))
    .map((d) => {
      const ajuste = ultimoAjuste.get(d.cliente_id) ?? null;
      const desde = ajuste ?? d.creada_en;
      const dias = Math.floor((ahora - new Date(desde).getTime()) / DIA_MS);
      /* Estancado: las medias de las 3 últimas semanas con peso se
       * mueven menos de 0,2 kg de la primera a la última. Solo importa
       * si busca perder o ganar: en salud general o recomposición, que
       * el peso no se mueva es lo esperado. */
      const objetivo = objetivoDe.get(d.cliente_id) ?? "";
      const buscaCambio = objetivo.includes("pérdida") || objetivo.includes("ganancia");
      const semanas = calcularRevisionSemanal(pesosDe.get(d.cliente_id) ?? []);
      const ultimas = semanas.slice(-3);
      const estancadoSemanas =
        buscaCambio &&
        ultimas.length === 3 &&
        Math.abs(ultimas[2].mediaPeso - ultimas[0].mediaPeso) < 0.2
          ? 3
          : 0;
      return {
        clienteId: d.cliente_id as string,
        nombre: nombreDe.get(d.cliente_id)!,
        kcal: d.kcal_obj as number,
        dias,
        nuncaAjustada: ajuste === null,
        estancadoSemanas,
      };
    })
    .filter((r) => r.dias >= 28)
    .sort((a, b) => b.dias - a.dias);

  /* Cobros. Cada pago apuntado cubre una renovación (lib/renovaciones):
   * salen las que tocan en los próximos 7 días o ya pasaron sin cobrar,
   * y las recién cobradas de esta semana, con su "Pagado" para deshacer. */
  const hoyFecha = new Date();
  const listaPagos = (pagos ?? []).map((p) => ({
    id: p.id as string,
    clienteId: p.cliente_id as string,
    importe: Number(p.importe),
    fecha: p.fecha as string,
  }));
  const hoyISO = hoyFecha.toLocaleDateString("sv-SE");
  const mesActual = hoyISO.slice(0, 7);
  const mesAnteriorFecha = new Date(hoyFecha.getFullYear(), hoyFecha.getMonth() - 1, 1);
  const mesAnterior = mesAnteriorFecha.toLocaleDateString("sv-SE").slice(0, 7);
  const cobradoMes = listaPagos.filter((p) => p.fecha.startsWith(mesActual)).reduce((a, p) => a + p.importe, 0);
  const cobradoAnterior = listaPagos
    .filter((p) => p.fecha.startsWith(mesAnterior))
    .reduce((a, p) => a + p.importe, 0);
  const filasRenovacion: FilaRenovacion[] = listaClientes
    .flatMap((c): FilaRenovacion[] => {
      const clienteId = c.id as string;
      const suyos = listaPagos.filter((p) => p.clienteId === clienteId);
      const e = estadoRenovacion(
        { fecha_alta: c.fecha_alta, plan: c.plan as Plan | null, renovacion_base: c.renovacion_base },
        suyos.map((p) => p.fecha),
        hoyFecha
      );
      if (!e) return [];
      const comun = {
        clienteId,
        nombre: c.nombre as string,
        plan: c.plan as Plan | null,
        foto: fotoDe.get(clienteId) ?? null,
        ultimoImporte: suyos[0]?.importe ?? null,
      };
      /* «Cobros del mes»: lo pendiente hasta fin de mes (o en 7 días, si
       * el mes acaba antes) y lo ya cobrado de este mes */
      const finMes = new Date(hoyFecha.getFullYear(), hoyFecha.getMonth() + 1, 0);
      const delMes = (f: Date) => f.getFullYear() === hoyFecha.getFullYear() && f.getMonth() === hoyFecha.getMonth();
      if (e.pendiente.enDias <= 6 || e.pendiente.fecha <= finMes) {
        const r = e.pendiente;
        return [{
          ...comun,
          cuando: e.vencida ? `desde el ${fechaCorta(r)}` : cuandoRenueva(r),
          vencida: e.vencida,
          enDias: r.enDias,
          pronto: r.enDias <= 1,
          meses: r.meses,
          pagoId: null,
          pagoImporte: null,
        }];
      }
      if (e.cobrada && (delMes(e.cobrada.fecha) || (e.cobrada.enDias >= 0 && e.cobrada.enDias <= 6))) {
        const r = e.cobrada;
        return [{
          ...comun,
          cuando: cuandoRenueva(r),
          vencida: false,
          enDias: r.enDias,
          pronto: r.enDias <= 1,
          meses: r.meses,
          pagoId: suyos[0]?.id ?? null,
          pagoImporte: suyos[0]?.importe ?? null,
        }];
      }
      return [];
    })
    .sort((a, b) => a.enDias - b.enDias);
  const sinCobrar = filasRenovacion.filter((f) => !f.pagoId);
  const pendienteImporte = sinCobrar.reduce((a, f) => a + (f.ultimoImporte ?? 0), 0);
  const euros = (n: number) => `${n.toLocaleString("es-ES", { maximumFractionDigits: 0 })} €`;
  const nombreMes = hoyFecha.toLocaleDateString("es-ES", { month: "long" });

  /* Objetivo semanal de cada uno (días de su semana actual de rutina) */
  const rutinasSubir = (rutinasActivas ?? []) as unknown as RutinaParaSubir[];
  const objetivoCliente = new Map(
    rutinasSubir.map((r) => [
      r.cliente_id,
      (r.rutina_dias ?? []).filter((d) => d.semana === r.semana_actual).length,
    ])
  );
  const listos = listosParaSubir(
    rutinasSubir,
    (sesionesSeries ?? []) as unknown as SesionParaSubir[],
    new Map(listaClientes.map((c) => [c.id as string, c.nombre as string]))
  );

  const sugerencias = calcularSugerencias({
    ahora: hoyFecha.getTime(),
    clientes: listaClientes.map((c) => ({ id: c.id, nombre: c.nombre, fechaAlta: c.fecha_alta })),
    records: recordsSemana.map((r) => ({
      cliente_id: r.cliente_id,
      ejercicio: r.ejercicio,
      kg_nuevo: Number(r.kg_nuevo),
    })),
    sesiones: new Map(
      [...sesionesPorCliente.entries()].map(([id, lista]) => [id, lista.map((x) => x.fecha)])
    ),
    ultimoMensajeTuyo,
    objetivo: objetivoCliente,
    lunes,
    lunesPasado,
    comidas: agrupar((comidasRecientes ?? []) as { cliente_id: string; fecha: string }[]),
    pesajes: agrupar((medidas ?? []) as { cliente_id: string; fecha: string }[]),
    sesiones28: agrupar(
      ((sesionesSeries ?? []) as { cliente_id: string; fecha_inicio: string }[]).map((x) => ({ cliente_id: x.cliente_id, fecha: x.fecha_inicio }))
    ),
    chat: (mensajes ?? []).reduce((m, x) => {
      const id = x.cliente_id as string;
      if (!m.has(id)) m.set(id, []);
      m.get(id)!.push({ deCliente: x.remitente === "cliente", t: new Date(x.creado_en as string).getTime() });
      return m;
    }, new Map<string, { deCliente: boolean; t: number }[]>()),
  });
  const enfrian = sugerencias.filter((s) => s.tipo === "inactivo");
  const alegrias = sugerencias.filter((s) => s.tipo !== "inactivo");

  /* Recordatorios que ya tocan (o se pasaron) */
  const recordatorios: Recordatorio[] = (notas ?? [])
    .filter((n) => nombreDe.has(n.cliente_id))
    .map((n) => {
      const dias = Math.floor((ahora - new Date(n.creada_en).getTime()) / DIA_MS);
      const cuando =
        dias <= 0
          ? "lo apuntaste hoy"
          : dias === 1
            ? "lo apuntaste ayer"
            : dias < 7
              ? `lo apuntaste el ${new Date(n.creada_en).toLocaleDateString("es-ES", { weekday: "long" })}`
              : dias < 14
                ? "lo apuntaste hace una semana"
                : `lo apuntaste hace ${Math.floor(dias / 7)} semanas`;
      return {
        id: n.id as string,
        clienteId: n.cliente_id as string,
        nombre: nombreDe.get(n.cliente_id)!,
        texto: n.texto as string,
        cuando,
        atrasado: (n.recordar_en as string) < hoyISO,
      };
    });


  /* Seguimiento (sugerencias, listos para subir…): ahora en «Resumen» */
  const haySeguimiento = enfrian.length + alegrias.length + listos.length + listosParaAvanzar.length > 0;

  /* ---------- «Te esperan»: solo quien te ha escrito ---------- */
  const ultimoMensaje = new Map<string, { texto: string; imagen: boolean; creado: string }>();
  for (const m of mensajes ?? []) {
    if (!ultimoMensaje.has(m.cliente_id)) {
      ultimoMensaje.set(m.cliente_id, {
        texto: String(m.texto ?? "").trim(),
        imagen: !!m.imagen,
        creado: m.creado_en as string,
      });
    }
  }
  const horaMensaje = (iso: string) => {
    const dia = new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
    return dia === hoyIso
      ? new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" })
      : new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" }).replace(".", "");
  };
  const teEsperan = esperandoRespuesta
    .map((c) => {
      const u = ultimoMensaje.get(c.id);
      return {
        id: c.id as string,
        nombre: c.nombre as string,
        texto: u?.texto || (u?.imagen ? "Foto o vídeo" : ""),
        hora: u ? horaMensaje(u.creado) : "",
        creado: u?.creado ?? "",
      };
    })
    /* Quien lleva más rato esperando, primero */
    .sort((a, b) => a.creado.localeCompare(b.creado));

  /* ---------- Técnica por revisar ----------
   * Vídeos de técnica de las últimas 3 semanas a los que aún no has
   * contestado (ningún mensaje tuyo después) ni marcado «Ya está». */
  const { data: tecnicaHecha } = await supabase.from("tareas_hoy").select("clave").like("clave", "tecnica:%");
  const tecnicaVista = new Set((tecnicaHecha ?? []).map((t) => String(t.clave).slice("tecnica:".length)));
  const ultimoTuyo = new Map<string, string>();
  for (const m of mensajes ?? []) {
    if (m.remitente === "entrenador" && !ultimoTuyo.has(m.cliente_id)) ultimoTuyo.set(m.cliente_id, m.creado_en as string);
  }
  const hace21 = new Date(ahora - 21 * DIA_MS).toISOString();
  const videosTecnica: VideoTecnica[] = (mensajes ?? [])
    .filter((m) => m.remitente === "cliente" && (m.creado_en as string) >= hace21 && nombreDe.has(m.cliente_id))
    .flatMap((m) => {
      const t = leerTecnica(String(m.texto ?? ""));
      if (!t || tecnicaVista.has(m.id as string)) return [];
      const tuyo = ultimoTuyo.get(m.cliente_id);
      if (tuyo && tuyo > (m.creado_en as string)) return [];
      return [
        {
          id: m.id as string,
          clienteId: m.cliente_id as string,
          nombre: nombreDe.get(m.cliente_id)!,
          titulo: t.titulo,
          nota: t.nota,
          hora: horaMensaje(m.creado_en as string),
        },
      ];
    })
    .reverse();

  /* ---------- Opiniones nuevas (testimonios sin ver) ----------
   * Sin la tabla todavía, la consulta falla y no sale nada. */
  const { data: opinionesNuevas } = await supabase
    .from("testimonios")
    .select("id, cliente_id, estrellas")
    .is("visto_en", null)
    .limit(50);
  const nOpiniones = (opinionesNuevas ?? []).length;
  const opinionesBajas = (opinionesNuevas ?? [])
    .filter((o) => Number(o.estrellas) <= 3)
    .map((o) => nombreDe.get(o.cliente_id as string))
    .filter(Boolean) as string[];

  /* ---------- Carpetas ---------- */
  const diasSinEntrenar = new Map<string, number>();
  for (const c of listaClientes) {
    const ses = sesionesPorCliente.get(c.id);
    if (ses?.length) diasSinEntrenar.set(c.id, Math.floor((ahora - new Date(ses[0].fecha).getTime()) / DIA_MS));
  }

  /* Mesos por preparar: los que acaban ya y los de la semana que viene */
  const mesosYa = mesociclos.filter((m) => m.semana >= m.total || m.completa);
  const mesosLuego = mesociclos.filter((m) => !(m.semana >= m.total || m.completa));

  /* Semanas sin cargar: todos los mesos son de 12 semanas. Si va por su
   * última semana cargada (o por una que no tiene días), avisa para que
   * no se quede sin entreno sin que te enteres. */
  const faltanCargar: MesoPorPreparar[] = (rutinasMeso ?? []).flatMap((r) => {
    if (!activosIds.has(r.cliente_id as string)) return [];
    const semana = Number(r.semana_actual);
    const f = faltanSemanas(((r.rutina_dias ?? []) as { semana: number }[]).map((d) => d.semana), semana);
    if (!f) return [];
    return [{
      clienteId: r.cliente_id as string,
      rutinaId: r.id as string,
      nombre: (listaClientes.find((c) => c.id === r.cliente_id)?.nombre as string) ?? "Cliente",
      estado: f.sinEntreno
        ? `Va por la semana ${semana} y no está cargada: no tiene qué entrenar`
        : `Va por la semana ${semana}, la última cargada · faltan la ${textoSemanas(f.faltan)}`,
    }];
  });

  /* Lo que espera a la revisión del sábado (ya no sale suelto en Hoy) */
  const noApuntan = listaClientes
    .map((c) => {
      const dias = diasSinEntrenar.get(c.id);
      const desdeAlta = c.fecha_alta ? Math.floor((ahora - new Date(c.fecha_alta).getTime()) / DIA_MS) : 0;
      if (dias === undefined ? desdeAlta < 7 : dias < 5) return null;
      return { id: c.id as string, nombre: c.nombre as string, dias: dias ?? null };
    })
    .filter((x): x is { id: string; nombre: string; dias: number | null } => x !== null)
    .sort((a, b) => (b.dias ?? 999) - (a.dias ?? 999));
  const vuelvenPausa = listaClientes.filter((c) => {
    const hasta = c.pausa_hasta as string | null;
    return !!hasta && hasta <= hoyIso && hasta >= sumarDias(hoyIso, -3);
  });
  const idxHoy = (new Date(`${hoyIso}T12:00:00Z`).getUTCDay() + 6) % 7;
  const hastaSabado = (5 - idxHoy + 7) % 7;
  const sabado = sumarDias(hoyIso, hastaSabado);
  const diaSabado = Number(sabado.slice(8, 10));
  const avisosRevision = revisionesSemana.length + noApuntan.length + tocaRevisar.length + vuelvenPausa.length;

  /* Entrenos de hoy */
  const entrenosHoy = (sesiones ?? []).filter(
    (s) => new Date(s.fecha_inicio).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }) === hoyIso
  ).length;
  const nPorVer = porVer ?? 0;

  const carpetas = [
    {
      clave: "mesos",
      titulo: "Mesos por preparar",
      color: "var(--color-dorado)",
      sub:
        (mesociclos.length === 0
          ? "Ninguno acaba pronto"
          : `${mesosYa.length} ${mesosYa.length === 1 ? "acaba" : "acaban"} · ${mesosLuego.length} la semana que viene`) +
        (faltanCargar.length ? ` · ${faltanCargar.length} sin semanas cargadas` : ""),
    },
    {
      clave: "revision",
      titulo: "Revisión semanal",
      color: "var(--color-verde)",
      sub: `${hastaSabado === 0 ? "Hoy, sábado" : `Sábado ${diaSabado}`} · ${avisosRevision} ${avisosRevision === 1 ? "cosa" : "cosas"}`,
    },
    {
      clave: "cobros",
      titulo: `Cobros de ${nombreMes}`,
      color: "var(--color-turquesa)",
      sub: sinCobrar.length === 0 ? `${euros(cobradoMes)} cobrados` : `${sinCobrar.length} por cobrar · ${euros(cobradoMes)} cobrados`,
    },
    {
      clave: "entrenos",
      titulo: "Entrenos de hoy",
      color: "var(--color-acento)",
      sub: `${entrenosHoy} ${entrenosHoy === 1 ? "subido" : "subidos"}${nPorVer > 0 ? ` · ${nPorVer} por ver` : ""} · sin prisa`,
    },
  ] as const;
  const abierta = carpetas.find((c) => c.clave === carpeta) ?? null;

  return (
    <>
      <h1 className="h1">Hoy</h1>
      <div className="sub mb-4 first-letter:uppercase">{fecha}</div>

      {yo && (misAvisos ?? 0) === 0 && <TarjetaAvisos usuarioId={yo.id} entrenador />}

      <div className="flex gap-1 p-1 rounded-[12px] bg-campo border border-borde-2 mb-4">
        {(
          [
            ["/hoy", "Pendiente", !resumen],
            ["/hoy?vista=resumen", "Resumen", resumen],
          ] as const
        ).map(([href, t, activa]) => (
          <Link
            key={href}
            href={href}
            className={`flex-1 text-center text-[13px] font-semibold py-2 rounded-[9px] ${
              activa ? "bg-panel text-white border border-borde" : "text-atenuado"
            }`}
          >
            {t}
          </Link>
        ))}
      </div>

      {!resumen ? (
        <>
          <VistaPendiente
            teEsperan={teEsperan}
            tecnica={
              <>
                <TecnicaPorRevisar videos={videosTecnica} fotos={Object.fromEntries(fotoDe)} hoy={hoyIso} />
                {nOpiniones > 0 && (
                  <Link href="/testimonios" className="superficie px-4 py-3 mb-5 flex items-center gap-3">
                    <Star size={18} className="text-dorado shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-[14.5px]">
                        {nOpiniones === 1 ? "1 opinión nueva" : `${nOpiniones} opiniones nuevas`}
                      </div>
                      {opinionesBajas.length > 0 && (
                        <div className="text-aviso text-[12.5px] leading-snug break-words">
                          Puntuación baja de {opinionesBajas.join(", ")}: escríbele
                        </div>
                      )}
                    </div>
                    <ChevronRight size={16} className="text-atenuado shrink-0" />
                  </Link>
                )}
              </>
            }
            carpetas={[...carpetas]}
            abierta={abierta?.clave ?? null}
            mesosYa={mesosYa}
            mesosLuego={mesosLuego}
            faltanCargar={faltanCargar}
            revisionesSemana={revisionesSemana}
            noApuntan={noApuntan}
            tocaRevisar={tocaRevisar}
            vuelvenPausa={vuelvenPausa.map((c) => ({ id: c.id as string, nombre: c.nombre as string, pausa_motivo: (c.pausa_motivo as string | null) ?? null }))}
            nombreMes={nombreMes}
            cobradoMes={cobradoMes}
            pendienteImporte={pendienteImporte}
            nSinCobrar={sinCobrar.length}
            filasRenovacion={filasRenovacion}
            nPorVer={nPorVer}
            recordatorios={recordatorios}
            leadsNuevos={leadsNuevos ?? 0}
            fotos={Object.fromEntries(fotoDe)}
            entrenosPorVer={
              abierta?.clave === "entrenos" ? (
                <EntrenosPorVer
                  nombres={new Map(listaClientes.map((c) => [c.id as string, c.nombre as string]))}
                  fotos={fotoDe}
                  records={recordPorCliente}
                />
              ) : null
            }
          />
        </>
      ) : (
        <>
          {/* Las cifras, cada una con de qué habla */}
          <div className="grid grid-cols-3 gap-2 mb-5">
            <div className="tarjeta !mb-0 min-w-0 !p-3 text-center">
              <div className="titulo-tarjeta !text-[10px] !mb-1.5">Clientes</div>
              <div className="num-grande !text-[23px]">{listaClientes.length}</div>
            </div>
            <div className="tarjeta !mb-0 min-w-0 !p-3 text-center">
              <div className="titulo-tarjeta !text-[10px] !mb-1.5">Entrenos</div>
              <div className="flex items-baseline gap-1.5 justify-center flex-wrap">
                <span className="num-grande !text-[23px]">{entrenosEstaSemana}</span>
                {entrenosSemanaPasada > 0 && (
                  <span
                    className="flex items-center gap-0.5 text-[11.5px] font-semibold"
                    style={{ color: entrenosEstaSemana >= entrenosSemanaPasada ? "var(--color-verde)" : "var(--color-aviso)" }}
                  >
                    {entrenosEstaSemana >= entrenosSemanaPasada ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                    {entrenosEstaSemana - entrenosSemanaPasada > 0 ? "+" : ""}
                    {entrenosEstaSemana - entrenosSemanaPasada}
                  </span>
                )}
              </div>
            </div>
            <div className="tarjeta !mb-0 min-w-0 !p-3 text-center">
              <div className="titulo-tarjeta !text-[10px] !mb-1.5">En riesgo</div>
              <div className={`num-grande !text-[23px] ${enRiesgo.length > 0 ? "text-aviso" : ""}`}>{enRiesgo.length}</div>
            </div>
          </div>
          <div className="text-atenuado text-[12px] -mt-3 mb-5 px-1 leading-snug">
            Entrenos de esta semana (la pasada, {entrenosSemanaPasada}) · adherencia media {media}% en 28 días
          </div>

          {haySeguimiento && (
            <GrupoPanel titulo="SEGUIMIENTO" Icono={HeartPulse} color="var(--color-turquesa)">
              <MensajesSugeridos items={enfrian} titulo="Se están enfriando" />
              <MensajesSugeridos items={alegrias} titulo="Mensajes sugeridos" />
              {listosParaAvanzar.length > 0 && (
                <>
                  <div className="titulo-seccion">Rutinas</div>
                  <div className="superficie px-4 mb-6">
                    {listosParaAvanzar.map((a, i) => (
                      <Link key={`av-${i}`} href={`/clientes/${a.cliente_id}`} className="fila">
                        <Avatar nombre={a.nombre} tamano={34} foto={fotoDe.get(a.cliente_id)} />
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-[14.5px] leading-tight break-words">{a.nombre}</div>
                          <div className="text-texto-2 text-[12.5px] break-words">{a.mensaje}</div>
                        </div>
                        <CalendarCheck size={17} className="text-acento shrink-0" />
                      </Link>
                    ))}
                  </div>
                </>
              )}
              {listos.length > 0 && (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="titulo-seccion">Listos para subir</div>
                    <span className="text-atenuado text-[12px] shrink-0">tope del rango 2 veces</span>
                  </div>
                  <ListosSubir items={listos} fotos={Object.fromEntries(fotoDe)} />
                </>
              )}
            </GrupoPanel>
          )}

          <GrupoPanel titulo="ENTRENAMIENTO" Icono={Dumbbell}>
            <div className="titulo-seccion">La semana</div>
            <div className="superficie px-4 mb-6">
              {listaClientes.length === 0 ? (
                <div className="text-atenuado text-[13.5px] py-3">
                  Sin clientes todavía. Crea la primera desde Clientes › Invitaciones.
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 py-2 border-b border-borde">
                    <span className="flex-1" />
                    {DIAS_SEMANA.map((d, i) => (
                      <span key={i} className="w-5 text-center text-atenuado text-[10.5px] font-bold">
                        {d}
                      </span>
                    ))}
                  </div>
                  {listaClientes.map((c) => (
                    <Link key={c.id} href={`/clientes/${c.id}`} className="flex items-center gap-2 py-2">
                      <span className="flex-1 min-w-0 text-[13px] leading-tight break-words">{c.nombre.split(" ")[0]}</span>
                      {(semanaPorCliente.get(c.id) ?? []).map((hecho, i) => (
                        <span
                          key={i}
                          className="w-5 h-5 rounded-[6px] shrink-0"
                          style={{
                            background: hecho ? "var(--color-acento)" : "var(--color-campo)",
                            border: hecho ? "none" : "1px solid var(--color-borde-2)",
                            opacity: hecho ? 0.9 : 1,
                          }}
                        />
                      ))}
                    </Link>
                  ))}
                </>
              )}
            </div>
            {recordsSemana.length > 0 && (
              <>
                <div className="titulo-seccion">Récords de la semana</div>
                <div className="superficie px-4 mb-6">
                  {recordsSemana.slice(0, 5).map((rec, i) => (
                    <Link key={i} href={`/clientes/${rec.cliente_id}?vista=progreso`} className="fila">
                      <Trophy size={15} className="text-dorado shrink-0" />
                      <span className="flex-1 min-w-0 text-[13px] leading-snug break-words">
                        <b>{rec.nombre.split(" ")[0]}</b>
                        <span className="text-texto-2"> · {rec.ejercicio}</span>
                      </span>
                      <span className="shrink-0 text-[13px]">
                        <span className="text-atenuado">{String(Number(rec.kg_previo)).replace(".", ",")} → </span>
                        <b className="text-dorado">{String(Number(rec.kg_nuevo)).replace(".", ",")} kg</b>
                      </span>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </GrupoPanel>

          <GrupoPanel titulo="NEGOCIO" Icono={Wallet} color="var(--color-dorado)">
            <section className="tarjeta tarjeta-dorado !p-4">
              <div className="flex items-center gap-3">
                <IconoTarjeta Icono={Wallet} color="var(--color-dorado)" tamano={38} />
                <div className="flex-1 min-w-0">
                  <div className="titulo-tarjeta !mb-0.5">{nombreMes.toUpperCase()}</div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="num-grande !text-[26px]" style={{ color: "var(--color-dorado)" }}>
                      {euros(cobradoMes)}
                    </span>
                    <span className="text-atenuado text-[12.5px]">cobrados</span>
                  </div>
                </div>
              </div>
              <div className="flex justify-between gap-3 flex-wrap text-[12.5px] mt-3 pt-3 border-t border-borde">
                <span className="text-atenuado">
                  {sinCobrar.length === 0 ? (
                    "Nada pendiente este mes"
                  ) : (
                    <>
                      Pendiente {pendienteImporte > 0 && <b className="text-aviso">{euros(pendienteImporte)} </b>}·{" "}
                      {sinCobrar.length} {sinCobrar.length === 1 ? "cliente" : "clientes"}
                    </>
                  )}
                </span>
                <span className="text-atenuado first-letter:uppercase">
                  {mesAnteriorFecha.toLocaleDateString("es-ES", { month: "long" })}: {euros(cobradoAnterior)}
                </span>
              </div>
              <Link href="/estadisticas" className="text-acento text-[13px] font-semibold inline-flex items-center gap-1 mt-2.5">
                Ver estadísticas del negocio <ChevronRight size={14} />
              </Link>
            </section>
          </GrupoPanel>

          {compartidosSemana > 0 && (
            <GrupoPanel titulo="COMUNIDAD" Icono={Flame} color="var(--color-naranja)">
              <Link href="/muro" className="fila anim-pulsable !py-3">
                <Users size={17} className="text-acento shrink-0" />
                <div className="flex-1 min-w-0 text-[13.5px] text-texto-2">
                  {compartidosSemana} {compartidosSemana === 1 ? "entreno compartido" : "entrenos compartidos"} en la comunidad esta semana
                </div>
                <ChevronRight size={16} className="text-atenuado shrink-0" />
              </Link>
            </GrupoPanel>
          )}
        </>
      )}
    </>
  );
}
