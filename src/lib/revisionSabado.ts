import type { crearClienteServidor } from "@/lib/supabase/servidor";
import { calcularRevisionSemanal, lunesDe, ritmoPorDefecto, sugerenciaAjusteKcal } from "@/lib/revision";
import { estadoRenovacion } from "@/lib/renovaciones";
import { fechaLarga, type DatosMensaje, type MensajeGuardado } from "@/lib/mensajesGuardados";
import { cargarMensajesGuardados } from "@/lib/mensajesGuardadosServidor";
import type { Plan } from "@/lib/tipos";
import { faltanSemanas, semanasDelMeso, textoSemanas } from "@/lib/semanasMeso";

type Db = Awaited<ReturnType<typeof crearClienteServidor>>;

const DIA = 86400000;
const sumarDias = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10);

export type BloqueSabado = "dieta" | "contactar" | "entreno" | "cobros" | "bajas";
export const BLOQUES_SABADO: BloqueSabado[] = ["dieta", "contactar", "entreno", "cobros", "bajas"];
/** Clave en `tareas_hoy` del «Marcar hecho» de un bloque en una semana */
export const claveBloque = (bloque: BloqueSabado, sabado: string) => `sabado:${bloque}:${sabado}`;

export interface DatosSabado {
  /** «AAAA-MM-DD» del sábado de esta semana y su lunes y domingo */
  sabado: string;
  lunes: string;
  domingo: string;
  dieta: { id: string; nombre: string; motivo: string; accion: string }[];
  contactar: { id: string; nombre: string; dias: number | null; datos: DatosMensaje }[];
  mesosYa: { id: string; nombre: string; semana: number; total: number }[];
  mesosLuego: { id: string; nombre: string; semana: number; total: number }[];
  /** Van por su última semana cargada (o una sin cargar): faltan semanas hasta la 12 */
  faltanCargar: { id: string; nombre: string; texto: string }[];
  /** Renovaciones del mes: pendientes (o vencidas) y ya cobradas */
  cobros: { id: string; nombre: string; fecha: string; importe: number | null; vencida: boolean; pagado: boolean }[];
  nombreMes: string;
  bajas: { id: string; nombre: string; dias: number | null }[];
  vuelven: { id: string; nombre: string; motivo: string | null }[];
  /** Bloques marcados como hechos esta semana */
  hechos: BloqueSabado[];
  mensajes: MensajeGuardado[];
  /** id del mensaje guardado «no apunta» (el que se propone en Contactar) */
  sugeridoContactar: string | null;
}

/**
 * La revisión del sábado, como el documento de REVISIONES SEMANALES: lo
 * que ya no sale suelto en «Hoy», agrupado en cinco bloques.
 *
 * - DIETA: valorar ajuste (ritmo de peso lejos del objetivo, peso
 *   estancado 3 semanas o 4+ semanas sin tocar la dieta).
 * - CONTACTAR: 5+ días sin apuntar entreno (o nunca), con su mensaje.
 * - ENTRENO: mesos que acaban esta semana y la siguiente.
 * - COBROS: renovaciones del mes.
 * - BAJAS: 3+ semanas sin entrenar: ¿pasarlos a pausa? Y quién vuelve.
 *
 * Solo lee: no cambia nada de dietas, rutinas ni clientes.
 */
export async function cargarRevisionSabado(supabase: Db, hoyISO: string, ahora: number): Promise<DatosSabado> {
  const lunes = lunesDe(hoyISO);
  const sabado = sumarDias(lunes, 5);
  const domingo = sumarDias(lunes, 6);
  const hace90 = new Date(ahora - 90 * DIA).toISOString();
  const hace42 = sumarDias(hoyISO, -42);

  const [
    { data: clientes },
    { data: sesiones },
    { data: rutinas },
    { data: dietas },
    { data: ajustes },
    { data: medidas },
    { data: pagos },
    { data: marcadas },
    mensajes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, nombre, fecha_alta, objetivo, objetivo_ritmo_semanal_pct, plan, renovacion_base, pausa_hasta, pausa_motivo")
      .eq("rol", "cliente")
      .eq("estado", "activo")
      .order("nombre"),
    supabase
      .from("sesiones")
      .select("cliente_id, fecha_inicio, dia_id")
      .gte("fecha_inicio", hace90)
      .order("fecha_inicio", { ascending: false })
      .limit(5000),
    supabase
      .from("rutinas")
      .select("id, nombre, semana_actual, cliente_id, rutina_dias ( id, semana )")
      .eq("activa", true)
      .eq("es_plantilla", false)
      .not("cliente_id", "is", null),
    supabase
      .from("dietas")
      .select("cliente_id, creada_en")
      .eq("activa", true)
      .eq("tipo", "entreno")
      .not("cliente_id", "is", null),
    supabase.from("revisiones_kcal").select("cliente_id, creado_en").order("creado_en", { ascending: false }),
    supabase.from("medidas").select("cliente_id, fecha, peso").not("peso", "is", null).gte("fecha", hace42).limit(5000),
    supabase.from("pagos").select("cliente_id, importe, fecha").order("fecha", { ascending: false }),
    supabase
      .from("tareas_hoy")
      .select("clave")
      .in("clave", BLOQUES_SABADO.map((b) => claveBloque(b, sabado))),
    cargarMensajesGuardados(supabase),
  ]);

  const lista = clientes ?? [];
  const ids = new Set(lista.map((c) => c.id as string));

  /* Último entreno de cada uno; a quien no tenga en 90 días se le busca aparte */
  const ultimaSesion = new Map<string, string>();
  for (const s of sesiones ?? []) if (!ultimaSesion.has(s.cliente_id)) ultimaSesion.set(s.cliente_id, s.fecha_inicio as string);
  const sinRecientes = [...ids].filter((id) => !ultimaSesion.has(id));
  if (sinRecientes.length) {
    const { data } = await supabase
      .from("sesiones")
      .select("cliente_id, fecha_inicio")
      .in("cliente_id", sinRecientes)
      .order("fecha_inicio", { ascending: false })
      .limit(500);
    for (const s of data ?? []) if (!ultimaSesion.has(s.cliente_id)) ultimaSesion.set(s.cliente_id, s.fecha_inicio as string);
  }
  const diasSin = (id: string) => {
    const f = ultimaSesion.get(id);
    return f ? Math.floor((ahora - new Date(f).getTime()) / DIA) : null;
  };
  const diasAlta = (fecha: string | null) => (fecha ? Math.floor((ahora - new Date(fecha).getTime()) / DIA) : 0);

  /* ---------- ENTRENO ---------- */
  const hechosDias = new Set((sesiones ?? []).map((s) => s.dia_id as string | null).filter(Boolean) as string[]);
  const mesosYa: DatosSabado["mesosYa"] = [];
  const mesosLuego: DatosSabado["mesosLuego"] = [];
  const faltanCargar: DatosSabado["faltanCargar"] = [];
  const rutinaDe = new Map<string, { nombre: string | null; semana: number; total: number }>();
  for (const r of rutinas ?? []) {
    if (!ids.has(r.cliente_id as string)) continue;
    const dias = (r.rutina_dias ?? []) as { id: string; semana: number }[];
    const total = dias.length ? semanasDelMeso(dias.map((d) => d.semana)) : 0;
    const semana = Number(r.semana_actual);
    rutinaDe.set(r.cliente_id as string, { nombre: (r.nombre as string | null) ?? null, semana, total });
    const falta = faltanSemanas(dias.map((d) => d.semana), semana);
    if (falta) {
      faltanCargar.push({
        id: r.cliente_id as string,
        nombre: lista.find((c) => c.id === r.cliente_id)?.nombre as string,
        texto: falta.sinEntreno ? `S${semana} sin cargar` : `faltan ${textoSemanas(falta.faltan)}`,
      });
    }
    if (total < 4 || semana < total - 1) continue;
    const penultima = dias.filter((d) => d.semana === total - 1);
    const completa = penultima.length > 0 && penultima.every((d) => hechosDias.has(d.id));
    const nombre = lista.find((c) => c.id === r.cliente_id)?.nombre as string;
    (semana >= total || completa ? mesosYa : mesosLuego).push({ id: r.cliente_id as string, nombre, semana, total });
  }

  /* ---------- DIETA ---------- */
  const ultimoAjuste = new Map<string, string>();
  for (const a of ajustes ?? []) if (!ultimoAjuste.has(a.cliente_id)) ultimoAjuste.set(a.cliente_id, a.creado_en as string);
  const dietaDe = new Map((dietas ?? []).map((d) => [d.cliente_id as string, d.creada_en as string]));
  const dieta: DatosSabado["dieta"] = [];
  /* Orden: primero con ajuste propuesto, luego estancados, luego sin tocar */
  const prioridad = new Map<string, number>();
  for (const c of lista) {
    const creada = dietaDe.get(c.id);
    if (!creada) continue;
    const pesos = (medidas ?? [])
      .filter((m) => m.cliente_id === c.id)
      .map((m) => ({ fecha: m.fecha as string, peso: Number(m.peso) }));
    const semanas = calcularRevisionSemanal(pesos).filter((s) => s.inicioSemana < lunes);
    const ultima = semanas[semanas.length - 1] ?? null;
    const ritmo = (c.objetivo_ritmo_semanal_pct as number | null) ?? ritmoPorDefecto(c.objetivo);
    const sug = ultima && ultima.inicioSemana === sumarDias(lunes, -7) ? sugerenciaAjusteKcal(ultima.variacionPct, ritmo) : null;
    const objetivo = String(c.objetivo ?? "").toLowerCase();
    const buscaCambio = objetivo.includes("pérdida") || objetivo.includes("ganancia");
    const ult3 = semanas.slice(-3);
    const estancado = buscaCambio && ult3.length === 3 && Math.abs(ult3[2].mediaPeso - ult3[0].mediaPeso) < 0.2;
    const desde = ultimoAjuste.get(c.id) ?? creada;
    const diasDieta = Math.floor((ahora - new Date(desde).getTime()) / DIA);
    if (!sug && !estancado && diasDieta < 28) continue;
    const ritmoTxt = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(2).replace(".", ",")} %`;
    const motivo = estancado
      ? `Peso estancado 3 semanas`
      : sug && ultima
        ? `Ritmo ${ritmoTxt(ultima.variacionPct ?? 0)}/sem · objetivo ${ritmoTxt(ritmo)}`
        : `Dieta sin tocar ${Math.floor(diasDieta / 7)} semanas`;
    dieta.push({
      id: c.id as string,
      nombre: c.nombre as string,
      motivo,
      accion: sug ? `${sug.deltaKcal > 0 ? "+" : "−"}${Math.abs(sug.deltaKcal)} kcal` : "Revisar",
    });
    prioridad.set(c.id as string, sug ? 0 : estancado ? 1 : 2);
  }
  dieta.sort((a, b) => (prioridad.get(a.id) ?? 2) - (prioridad.get(b.id) ?? 2) || a.nombre.localeCompare(b.nombre));

  /* ---------- COBROS ---------- */
  const hoy = new Date(ahora);
  const finMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
  const delMes = (f: Date) => f.getFullYear() === hoy.getFullYear() && f.getMonth() === hoy.getMonth();
  const iso = (f: Date) => f.toLocaleDateString("sv-SE");
  const cobros: DatosSabado["cobros"] = [];
  const renovacionDe = new Map<string, ReturnType<typeof estadoRenovacion>>();
  for (const c of lista) {
    const suyos = (pagos ?? []).filter((p) => p.cliente_id === c.id);
    const e = estadoRenovacion(
      { fecha_alta: c.fecha_alta as string, plan: c.plan as Plan | null, renovacion_base: c.renovacion_base as string | null },
      suyos.map((p) => p.fecha as string),
      hoy
    );
    renovacionDe.set(c.id, e);
    if (!e) continue;
    const importe = suyos[0] ? Number(suyos[0].importe) : null;
    if (e.vencida || e.pendiente.fecha <= finMes) {
      cobros.push({ id: c.id, nombre: c.nombre as string, fecha: iso(e.pendiente.fecha), importe, vencida: e.vencida, pagado: false });
    } else if (e.cobrada && delMes(e.cobrada.fecha)) {
      cobros.push({ id: c.id, nombre: c.nombre as string, fecha: iso(e.cobrada.fecha), importe, vencida: false, pagado: true });
    }
  }
  cobros.sort((a, b) => a.fecha.localeCompare(b.fecha));

  /* ---------- CONTACTAR y BAJAS ---------- */
  const contactar: DatosSabado["contactar"] = [];
  const bajas: DatosSabado["bajas"] = [];
  for (const c of lista) {
    const dias = diasSin(c.id);
    const alta = diasAlta(c.fecha_alta as string | null);
    const r = rutinaDe.get(c.id);
    const ren = renovacionDe.get(c.id);
    if (dias === null ? alta >= 7 : dias >= 5) {
      contactar.push({
        id: c.id,
        nombre: c.nombre as string,
        dias,
        datos: {
          nombre: c.nombre as string,
          diasSinApuntar: dias,
          diasDeAlta: alta,
          meso: r?.nombre ?? null,
          semana: r?.semana ?? null,
          total: r?.total ?? null,
          plan: (c.plan as string | null) ?? null,
          fechaRenovacion: ren ? fechaLarga(ren.pendiente.fecha) : null,
          renuevaEn: ren ? ren.pendiente.enDias : null,
        },
      });
    }
    if (dias === null ? alta >= 21 : dias >= 21) bajas.push({ id: c.id, nombre: c.nombre as string, dias });
  }
  const porDias = (a: { dias: number | null }, b: { dias: number | null }) => (b.dias ?? 9999) - (a.dias ?? 9999);
  contactar.sort(porDias);
  bajas.sort(porDias);

  const vuelven = lista
    .filter((c) => {
      const hasta = c.pausa_hasta as string | null;
      return !!hasta && hasta >= sumarDias(lunes, -7) && hasta <= domingo;
    })
    .map((c) => ({ id: c.id as string, nombre: c.nombre as string, motivo: (c.pausa_motivo as string | null) ?? null }));

  const marcadasSet = new Set((marcadas ?? []).map((m) => m.clave as string));
  return {
    sabado,
    lunes,
    domingo,
    dieta,
    contactar,
    mesosYa: mesosYa.sort((a, b) => a.nombre.localeCompare(b.nombre)),
    mesosLuego: mesosLuego.sort((a, b) => a.nombre.localeCompare(b.nombre)),
    faltanCargar: faltanCargar.sort((a, b) => a.nombre.localeCompare(b.nombre)),
    cobros,
    nombreMes: hoy.toLocaleDateString("es-ES", { month: "long" }),
    bajas,
    vuelven,
    hechos: BLOQUES_SABADO.filter((b) => marcadasSet.has(claveBloque(b, sabado))),
    mensajes,
    sugeridoContactar: mensajes.find((m) => m.clave === "no_apunta")?.id ?? null,
  };
}
