import Link from "next/link";
import {
  CalendarCheck,
  ClipboardCheck,
  ChevronRight,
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
import RenuevanSemana, { type FilaRenovacion } from "./RenuevanSemana";
import ListosSubir from "./ListosSubir";
import MensajesSugeridos from "./MensajesSugeridos";
import Recordatorios, { type Recordatorio } from "./Recordatorios";
import GrupoPanel from "@/componentes/GrupoPanel";
import EntrenosPorVer from "./EntrenosPorVer";
import BandejaHoy, { type TareaHoy } from "./BandejaHoy";
import { fechaLarga, mensajeQueToca, type DatosMensaje } from "@/lib/mensajesGuardados";
import { cargarMensajesGuardados } from "@/lib/mensajesGuardadosServidor";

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
 * Pantalla "Hoy". Dos vistas: «Pendiente», solo lo que pide hacer algo y
 * por orden de urgencia (responder, entrenos por ver, revisiones,
 * seguimiento, cobros), y «Resumen», las cifras y lo informativo.
 */
export default async function PaginaHoy({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const resumen = (await searchParams).vista === "resumen";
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
    { data: pausadosRaw },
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
      .select("cliente_id, remitente, creado_en")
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
    supabase
      .from("profiles")
      .select("id, nombre, pausa_hasta, pausa_motivo")
      .eq("rol", "cliente")
      .eq("estado", "pausado")
      .order("nombre"),
  ]);
  const compartidosSemana = compartidos ?? 0;

  const listaClientes = clientes ?? [];

  /* Terminan mesociclo: en la penúltima semana de una rutina de 4 o más
   * (o ya en la última). Se quita solo al cambiarle la rutina. */
  const activosIds = new Set(listaClientes.map((c) => c.id as string));
  const rutinasFin = (rutinasMeso ?? [])
    .map((r) => {
      const dias = (r.rutina_dias ?? []) as { id: string; semana: number }[];
      return { ...r, dias, total: Math.max(0, ...dias.map((d) => d.semana)) };
    })
    .filter((r) => activosIds.has(r.cliente_id as string) && r.total >= 4 && Number(r.semana_actual) >= r.total - 1);
  const diasPenultima = rutinasFin.flatMap((r) => r.dias.filter((d) => d.semana === r.total - 1).map((d) => d.id));
  const { data: sesionesPenultima } = diasPenultima.length
    ? await supabase.from("sesiones").select("dia_id").in("dia_id", diasPenultima)
    : { data: [] as { dia_id: string }[] };
  const hechosPenultima = new Set((sesionesPenultima ?? []).map((x) => x.dia_id as string));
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
      estado:
        Number(r.semana_actual) >= r.total
          ? `En la última semana (${r.total} de ${r.total})`
          : completa
            ? `Semana ${r.total - 1} de ${r.total} completada · le queda 1`
            : `En la semana ${r.total - 1} de ${r.total}`,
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
  const esperandoRespuesta = listaClientes.filter((c) => chatSinResponder.get(c.id));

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
      if (e.pendiente.enDias <= 6) {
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
      if (e.cobrada && e.cobrada.enDias >= 0 && e.cobrada.enDias <= 6) {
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

  const revisionesYa = revisionesSemana.filter((r) => r.dias <= 0);

  /* ---------- Bandeja «Hoy» ---------- */
  const tareas: TareaHoy[] = [];
  if ((leadsNuevos ?? 0) > 0) {
    tareas.push({
      clave: `leads:${hoyIso}`,
      grupo: "urgente",
      clienteId: null,
      nombre: `${leadsNuevos} ${leadsNuevos === 1 ? "lead nuevo" : "leads nuevos"}`,
      texto: "Sin contestar, del QR de planes.",
      accion: { texto: "Ver", href: "/leads", tono: "azul" },
    });
  }
  const ultimoMensaje = new Map<string, string>();
  for (const m of mensajes ?? []) if (!ultimoMensaje.has(m.cliente_id)) ultimoMensaje.set(m.cliente_id, m.creado_en as string);
  for (const c of esperandoRespuesta) {
    tareas.push({
      clave: `chat:${c.id}:${ultimoMensaje.get(c.id) ?? ""}`,
      grupo: "urgente",
      clienteId: c.id,
      nombre: c.nombre,
      texto: "Te ha escrito y espera respuesta.",
      accion: { texto: "Responder", href: `/clientes/${c.id}?vista=chat`, tono: "verde" },
    });
  }
  for (const r of revisionesYa) {
    tareas.push({
      clave: `rev:${r.id}:${r.fecha}`,
      grupo: "urgente",
      clienteId: r.id,
      nombre: r.nombre,
      texto: r.dias < 0 ? `Revisión atrasada (${r.corto}).` : "Le toca la revisión hoy.",
      pill: r.dias < 0 ? { tono: "rojo", texto: r.corto } : undefined,
      accion: { texto: "Revisar", href: "/revision", tono: "azul" },
    });
  }
  /* Vuelven de su pausa (el aviso diario les quita la pausa ese día) */
  for (const c of listaClientes) {
    const hasta = c.pausa_hasta as string | null;
    if (!hasta || hasta > hoyIso || hasta < sumarDias(hoyIso, -3)) continue;
    tareas.push({
      clave: `vuelve:${c.id}:${hasta}`,
      grupo: "urgente",
      clienteId: c.id,
      nombre: c.nombre,
      texto: `Vuelve de su pausa${c.pausa_motivo ? ` (${String(c.pausa_motivo).toLowerCase()})` : ""}. Escríbele para arrancar.`,
      accion: { texto: "Mensaje", href: `/clientes/${c.id}?vista=chat`, tono: "verde" },
    });
  }
  const diasSinEntrenar = new Map<string, number>();
  for (const c of listaClientes) {
    const ses = sesionesPorCliente.get(c.id);
    if (ses?.length) diasSinEntrenar.set(c.id, Math.floor((ahora - new Date(ses[0].fecha).getTime()) / DIA_MS));
  }
  for (const m of mesociclos) {
    const acabado = m.semana >= m.total;
    const sin = diasSinEntrenar.get(m.clienteId) ?? 0;
    tareas.push({
      clave: `meso:${m.rutinaId}:${m.semana}`,
      grupo: acabado || m.completa ? "urgente" : "semana",
      clienteId: m.clienteId,
      nombre: m.nombre,
      texto: acabado
        ? `En la última semana del meso (${m.semana} de ${m.total}). Prepárale el siguiente.`
        : m.completa
          ? `Ha completado la semana ${m.semana} de ${m.total}: le queda 1. Prepárale el siguiente.`
          : `Va por la semana ${m.semana} de ${m.total}. Ve pensando el siguiente.${sin >= 5 ? ` Lleva ${sin} días sin apuntar.` : ""}`,
      accion: { texto: "Crear meso", href: `/clientes/${m.clienteId}?vista=entreno`, tono: "azul" },
    });
  }
  const conTarea = new Set<string>();
  for (const c of listaClientes) {
    const ses = sesionesPorCliente.get(c.id) ?? [];
    const dias = diasSinEntrenar.get(c.id);
    const desdeAlta = c.fecha_alta ? Math.floor((ahora - new Date(c.fecha_alta).getTime()) / DIA_MS) : 0;
    if (dias === undefined ? desdeAlta < 7 : dias < 5) continue;
    conTarea.add(c.id);
    tareas.push({
      clave: `apunta:${c.id}:${ses[0]?.fecha ?? "nunca"}`,
      grupo: dias === undefined || dias >= 10 ? "urgente" : "seguimiento",
      clienteId: c.id,
      nombre: c.nombre,
      texto: dias === undefined ? "Aún no ha apuntado ningún entreno." : `${dias} días sin apuntar entreno.`,
      pill: dias === undefined ? undefined : { tono: dias >= 10 ? "rojo" : "ambar", texto: `${dias} d` },
      accion: { texto: "Mensaje", href: `/clientes/${c.id}?vista=chat`, tono: "verde" },
      pausar: `/clientes/${c.id}?pausar=1`,
    });
  }
  for (const r of enRiesgo) {
    if (conTarea.has(r.clienteId)) continue;
    tareas.push({
      clave: `riesgo:${r.clienteId}:${hoyIso.slice(0, 7)}`,
      grupo: "seguimiento",
      clienteId: r.clienteId,
      nombre: r.nombre,
      texto: `En riesgo: ${r.motivos.slice(0, 2).join(" · ")}.`,
      accion: { texto: "Ver", href: `/clientes/${r.clienteId}`, tono: "azul" },
    });
  }
  /* Mensajes guardados: las tareas con «Mensaje» (y las de fin de meso)
   * llevan lo de su cliente para rellenar la plantilla que le toca */
  const mensajesGuardados = await cargarMensajesGuardados(supabase);
  const idDeClave = new Map(mensajesGuardados.filter((m) => m.clave).map((m) => [m.clave!, m.id]));
  const datosMensaje = (clienteId: string): DatosMensaje | null => {
    const c = listaClientes.find((x) => x.id === clienteId);
    if (!c) return null;
    const r = (rutinasMeso ?? []).find((x) => x.cliente_id === clienteId);
    const semanas = ((r?.rutina_dias ?? []) as { semana: number }[]).map((d) => d.semana);
    const ren = estadoRenovacion(
      { fecha_alta: c.fecha_alta, plan: c.plan as Plan | null, renovacion_base: c.renovacion_base },
      listaPagos.filter((p) => p.clienteId === clienteId).map((p) => p.fecha),
      hoyFecha
    );
    return {
      nombre: c.nombre as string,
      diasSinApuntar: diasSinEntrenar.get(clienteId) ?? null,
      diasDeAlta: c.fecha_alta ? Math.floor((ahora - new Date(c.fecha_alta).getTime()) / DIA_MS) : 0,
      meso: (r?.nombre as string | null) ?? null,
      semana: r ? Number(r.semana_actual) : null,
      total: semanas.length ? Math.max(...semanas) : null,
      plan: (c.plan as string | null) ?? null,
      fechaRenovacion: ren ? fechaLarga(ren.pendiente.fecha) : null,
      renuevaEn: ren ? ren.pendiente.enDias : null,
    };
  };
  for (const t of tareas) {
    if (!t.clienteId) continue;
    const esMeso = t.clave.startsWith("meso:");
    if (!esMeso && t.accion.texto !== "Mensaje") continue;
    const datos = datosMensaje(t.clienteId);
    if (!datos) continue;
    const clave = esMeso ? "fin_meso" : t.clave.startsWith("apunta:") ? "no_apunta" : mensajeQueToca(datos);
    t.mensaje = { datos, sugerido: clave ? (idDeClave.get(clave) ?? null) : null };
  }

  const claves = tareas.map((t) => t.clave);
  const { data: marcadas } = claves.length
    ? await supabase.from("tareas_hoy").select("clave, fecha, estado").in("clave", claves)
    : { data: [] as { clave: string; fecha: string; estado: string }[] };
  const hechasAntes: string[] = [];
  const hechasHoy: string[] = [];
  const apartadas: string[] = [];
  for (const m of marcadas ?? []) {
    if (m.estado === "hecha") (m.fecha === hoyIso ? hechasHoy : hechasAntes).push(m.clave as string);
    else if (m.fecha === hoyIso) apartadas.push(m.clave as string);
  }
  const pausados = (pausadosRaw ?? []).map((p) => ({
    id: p.id as string,
    nombre: p.nombre as string,
    detalle: [p.pausa_motivo, p.pausa_hasta ? `hasta el ${new Date(`${p.pausa_hasta}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "")}` : null]
      .filter(Boolean)
      .join(", ")
      .toLowerCase(),
  }));
  const haySeguimiento =
    enfrian.length + alegrias.length + listos.length + listosParaAvanzar.length + recordatorios.length > 0;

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
          <BandejaHoy
            tareas={tareas}
            hechasAntes={hechasAntes}
            hechasHoy={hechasHoy}
            apartadas={apartadas}
            hoy={hoyIso}
            pausados={pausados}
            mensajesGuardados={mensajesGuardados}
          />

          <EntrenosPorVer
            nombres={new Map(listaClientes.map((c) => [c.id as string, c.nombre as string]))}
            fotos={fotoDe}
            records={recordPorCliente}
          />

          <GrupoPanel titulo="REVISIONES" Icono={ClipboardCheck} color="var(--color-verde)">
            <Link href="/revision" className="tarjeta tarjeta-verde !p-4 mb-5 block anim-pulsable">
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-[14.5px] leading-tight">
                    {revisionesSemana.length === 0
                      ? "Ninguna con fecha esta semana"
                      : `${revisionesSemana.length} ${revisionesSemana.length === 1 ? "revisión" : "revisiones"} esta semana`}
                  </div>
                  <div className="text-texto-2 text-[12.5px] leading-snug break-words">
                    {revisionesYa.length > 0
                      ? `${revisionesYa.length === 1 ? "Toca ya" : "Tocan ya"}: ${revisionesYa.map((r) => r.nombre.split(" ")[0]).join(", ")}`
                      : "Abrir el tablero de la semana"}
                  </div>
                </div>
                {revisionesYa.length > 0 && <span className="text-[11px] font-bold rounded-full px-2 py-0.5 bg-campo border border-borde-2 text-texto-2 tabular-nums">{revisionesYa.length}</span>}
                <ChevronRight size={16} className="text-atenuado shrink-0" />
              </div>
            </Link>
            {tocaRevisar.length > 0 && (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="titulo-seccion">Dieta sin tocar</div>
                  <span className="text-atenuado text-[12px] shrink-0">4 semanas o más</span>
                </div>
                <div className="superficie px-4 mb-6">
                  {tocaRevisar.map((r) => (
                    <Link key={r.clienteId} href={`/clientes/${r.clienteId}?vista=progreso`} className="fila">
                      <Avatar nombre={r.nombre} tamano={34} foto={fotoDe.get(r.clienteId)} />
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-[14.5px] leading-tight break-words">{r.nombre}</div>
                        <div className="text-texto-2 text-[12.5px] leading-snug break-words">
                          {r.nuncaAjustada ? `Sin ajustes en ${r.dias} días` : `Último ajuste hace ${r.dias} días`}
                        </div>
                        {r.estancadoSemanas > 0 && (
                          <div className="text-aviso text-[12px] font-semibold">Peso estancado {r.estancadoSemanas} semanas</div>
                        )}
                      </div>
                      <ChevronRight size={16} className="text-atenuado shrink-0" />
                    </Link>
                  ))}
                </div>
              </>
            )}
          </GrupoPanel>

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
              <Recordatorios items={recordatorios} />
            </GrupoPanel>
          )}

          {filasRenovacion.length > 0 && (
            <GrupoPanel titulo="COBROS" Icono={Wallet} color="var(--color-dorado)">
              <div className="flex items-baseline justify-between gap-2">
                <div className="titulo-seccion">Renuevan esta semana</div>
                <span className="text-atenuado text-[12px] shrink-0">próximos 7 días</span>
              </div>
              <RenuevanSemana filas={filasRenovacion} />
            </GrupoPanel>
          )}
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
                    "Nada pendiente esta semana"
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
