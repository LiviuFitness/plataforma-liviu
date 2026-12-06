import { crearClienteServidor } from "@/lib/supabase/servidor";
import ListaClientes from "./ListaClientes";
import SeccionesPanel from "@/componentes/SeccionesPanel";
import { contadoresPanel } from "@/lib/contadoresPanel";
import type { Perfil } from "@/lib/tipos";
import { estadoRenovacion, fechaCorta } from "@/lib/renovaciones";
import { estadosAcceso } from "@/lib/accesoServidor";

export const dynamic = "force-dynamic";

/** Pantalla "Clientes": listado con buscador y filtros. */
export default async function PaginaClientes() {
  const supabase = await crearClienteServidor();

  const [
    { data: clientes },
    { data: adherencias },
    { data: alertas },
    { data: sesiones },
    { data: mensajes },
    { data: rutinasActivas },
    { data: dietasActivas },
    { data: pagos },
    contadores,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("*")
      .eq("rol", "cliente")
      .order("nombre"),
    supabase.from("v_adherencia").select("cliente_id, adherencia"),
    supabase.from("v_alertas").select("cliente_id"),
    supabase
      .from("sesiones")
      .select("cliente_id, fecha_inicio")
      .order("fecha_inicio", { ascending: false })
      .limit(300),
    supabase
      .from("mensajes")
      .select("cliente_id, remitente")
      .order("creado_en", { ascending: false })
      .limit(500),
    /* Quién tiene ya plan: con el traspaso de clientes, "a quién le
     * falta la rutina o la dieta" es la pregunta del día. */
    supabase
      .from("rutinas")
      .select("cliente_id, semana_actual, rutina_dias ( semana )")
      .eq("activa", true)
      .not("cliente_id", "is", null),
    supabase
      .from("dietas")
      .select("cliente_id")
      .eq("activa", true)
      .eq("tipo", "entreno")
      .not("cliente_id", "is", null),
    supabase.from("pagos").select("cliente_id, fecha"),
    contadoresPanel(supabase),
  ]);

  /* Pesos de las dos últimas semanas: el cambio de la media de 7 días */
  const hace14 = new Date();
  hace14.setDate(hace14.getDate() - 14);
  const { data: pesos } = await supabase
    .from("medidas")
    .select("cliente_id, fecha, peso")
    .not("peso", "is", null)
    .gte("fecha", hace14.toLocaleDateString("sv-SE"));

  /* Una sola lectura del reloj para toda la pantalla: los días sin
   * entrenar y los días desde el alta se cuentan contra el mismo
   * instante, y bajan ya calculados al componente de cliente para que el
   * navegador no vuelva a mirar la hora al hidratar. */
  const ahora = new Date().getTime();

  const mapaAdh = new Map(
    (adherencias ?? []).map((a) => [a.cliente_id, a.adherencia as number])
  );
  const numAlertas = new Map<string, number>();
  for (const a of alertas ?? []) {
    numAlertas.set(a.cliente_id, (numAlertas.get(a.cliente_id) ?? 0) + 1);
  }

  // Semáforo de cumplimiento: días desde la última sesión de cada cliente
  const diasSinEntrenar = new Map<string, number>();
  for (const s of sesiones ?? []) {
    if (!diasSinEntrenar.has(s.cliente_id)) {
      diasSinEntrenar.set(
        s.cliente_id,
        Math.floor((ahora - new Date(s.fecha_inicio).getTime()) / 86400000)
      );
    }
  }

  // Chat pendiente de responder: el último mensaje del hilo lo mandó el cliente
  const chatSinLeer = new Map<string, boolean>();
  for (const m of mensajes ?? []) {
    if (!chatSinLeer.has(m.cliente_id)) {
      chatSinLeer.set(m.cliente_id, m.remitente === "cliente");
    }
  }

  /* Para el mensaje a varios: quién no ha entrenado desde el lunes */
  const diasDesdeLunes = (new Date(ahora).getDay() + 6) % 7;
  const sinEntrenarSemana = (clientes ?? [])
    .filter((c) => {
      const d = diasSinEntrenar.get(c.id);
      return d === undefined || d > diasDesdeLunes;
    })
    .map((c) => c.id as string);

  // Días desde el alta — para no marcar "riesgo" a quien acaba de entrar
  // y todavía no ha tenido tiempo de registrar su primera sesión.
  const diasDesdeAlta = new Map<string, number>();
  for (const c of clientes ?? []) {
    diasDesdeAlta.set(
      c.id,
      Math.floor((ahora - new Date(c.fecha_alta).getTime()) / 86400000)
    );
  }

  /* Mesociclo de cada cliente: semana en curso y semanas que tiene */
  const mesociclo: Record<string, { semana: number; total: number }> = {};
  for (const r of rutinasActivas ?? []) {
    const total = Math.max(1, ...((r.rutina_dias ?? []) as { semana: number }[]).map((d) => d.semana));
    mesociclo[r.cliente_id as string] = { semana: Math.min(r.semana_actual as number, total), total };
  }

  /* Peso: media de los últimos 7 días menos la de los 7 anteriores */
  const corte = new Date(ahora - 7 * 86400000).toLocaleDateString("sv-SE");
  const acum = new Map<string, { a: number[]; b: number[] }>();
  for (const m of pesos ?? []) {
    const x = acum.get(m.cliente_id) ?? { a: [], b: [] };
    (m.fecha >= corte ? x.a : x.b).push(Number(m.peso));
    acum.set(m.cliente_id, x);
  }
  const media = (v: number[]) => v.reduce((s, n) => s + n, 0) / v.length;
  const cambioPeso: Record<string, number> = {};
  for (const [id, { a, b }] of acum) {
    if (a.length && b.length) cambioPeso[id] = Math.round((media(a) - media(b)) * 10) / 10;
  }

  /* Renovación: cada cobro apuntado cubre una (lib/renovaciones) */
  const fechasPago = new Map<string, string[]>();
  for (const p of pagos ?? []) {
    fechasPago.set(p.cliente_id, [...(fechasPago.get(p.cliente_id) ?? []), p.fecha as string]);
  }
  const renovacion: Record<string, { texto: string; tono: "normal" | "aviso" | "peligro"; enDias: number }> = {};
  for (const c of (clientes ?? []) as Perfil[]) {
    const e = estadoRenovacion(c, fechasPago.get(c.id) ?? [], new Date(ahora));
    if (!e) continue;
    const r = e.pendiente;
    renovacion[c.id] = e.vencida
      ? { texto: `sin cobrar desde el ${fechaCorta(r)}`, tono: "peligro", enDias: r.enDias }
      : { texto: `renueva ${fechaCorta(r)}`, tono: r.enDias <= 7 ? "aviso" : "normal", enDias: r.enDias };
  }

  /* Quién no ha entrado nunca en la app (los que diste de alta tú) */
  const estados = await estadosAcceso().catch(() => ({}) as Awaited<ReturnType<typeof estadosAcceso>>);
  const sinAcceso = ((clientes ?? []) as Perfil[]).filter(
    (c) => c.estado === "activo" && estados[c.id] && estados[c.id].estado !== "ok"
  ).length;

  return (
    <>
    <SeccionesPanel grupo="personas" contadores={contadores} />
    <ListaClientes
      clientes={(clientes ?? []) as Perfil[]}
      adherencias={Object.fromEntries(mapaAdh)}
      alertas={Object.fromEntries(numAlertas)}
      diasSinEntrenar={Object.fromEntries(diasSinEntrenar)}
      diasDesdeAlta={Object.fromEntries(diasDesdeAlta)}
      chatSinLeer={Object.fromEntries(chatSinLeer)}
      sinEntrenarSemana={sinEntrenarSemana}
      hoy={new Date(ahora).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" })}
      conRutina={[...new Set((rutinasActivas ?? []).map((r) => r.cliente_id as string))]}
      mesociclo={mesociclo}
      cambioPeso={cambioPeso}
      renovacion={renovacion}
      sinAcceso={sinAcceso}
      conDieta={[...new Set((dietasActivas ?? []).map((d) => d.cliente_id as string))]}
    />
    </>
  );
}
