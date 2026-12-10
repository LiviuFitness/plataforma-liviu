import { crearClienteServidor } from "@/lib/supabase/servidor";
import ListaClientes from "./ListaClientes";
import SeccionesPanel from "@/componentes/SeccionesPanel";
import { contadoresPanel } from "@/lib/contadoresPanel";
import type { Perfil } from "@/lib/tipos";
import { estadoRenovacion, fechaCorta } from "@/lib/renovaciones";
import { estadosAcceso } from "@/lib/accesoServidor";
import { ritmoPorDefecto } from "@/lib/revision";
import { clientesSinLeer } from "@/lib/chatSinLeer";
import { semanasDelMeso } from "@/lib/semanasMeso";

export const dynamic = "force-dynamic";

/** Pantalla "Clientes": una carpeta por cliente, con las carpetas
 * especiales «Pausados y bajas» y «Sin acceso a la app» arriba. */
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
    { data: etiquetasBruto },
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
      .select("id, cliente_id, remitente")
      .order("creado_en", { ascending: false })
      .limit(500),
    /* Quién tiene ya plan: con el traspaso de clientes, "a quién le
     * falta la rutina o la dieta" es la pregunta del día. */
    supabase
      .from("rutinas")
      .select("cliente_id, nombre, semana_actual, rutina_dias ( semana )")
      .eq("activa", true)
      .not("cliente_id", "is", null),
    supabase
      .from("dietas")
      .select("cliente_id, numero")
      .eq("activa", true)
      .eq("tipo", "entreno")
      .not("cliente_id", "is", null),
    supabase.from("pagos").select("cliente_id, fecha"),
    contadoresPanel(supabase),
    supabase.from("cliente_etiquetas").select("cliente_id, texto, color").order("creado_en"),
  ]);
  /* Cuántos mesociclos (bloques de entreno) lleva cada uno contigo */
  const { data: todasRutinas } = await supabase.from("rutinas").select("cliente_id").not("cliente_id", "is", null);

  /* Pesos de las 3 últimas semanas (de lunes a domingo, hora de Madrid):
   * la media de esta semana frente a la anterior, como en el Excel */
  const hoyISO = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const diaISO = (iso: string, n: number) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const lunes = diaISO(hoyISO, -((new Date(`${hoyISO}T12:00:00Z`).getUTCDay() + 6) % 7));
  const lunesPasado = diaISO(lunes, -7);
  const { data: pesos } = await supabase
    .from("medidas")
    .select("cliente_id, fecha, peso")
    .not("peso", "is", null)
    .gte("fecha", lunesPasado);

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

  /* «Te escribe»: te ha escrito y aún no has abierto su chat (lo
   * mismo que cuenta «Te esperan» en Hoy y el número de la barra) */
  const sinLeer = await clientesSinLeer(supabase, (mensajes ?? []) as { id: string; cliente_id: string; remitente: string }[]);
  const chatSinLeer = new Map<string, boolean>([...sinLeer].map((id) => [id, true]));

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
    const total = semanasDelMeso(((r.rutina_dias ?? []) as { semana: number }[]).map((d) => d.semana));
    mesociclo[r.cliente_id as string] = { semana: Math.min(r.semana_actual as number, total), total };
  }
  /* Nº de mesociclos: el del nombre del actual («Mesociclo 7») o, si se
   * han hecho más bloques (full body de verano…), los que tiene */
  const cuantas = new Map<string, number>();
  for (const r of todasRutinas ?? []) cuantas.set(r.cliente_id as string, (cuantas.get(r.cliente_id as string) ?? 0) + 1);
  const mesos: Record<string, number> = {};
  for (const [id, n] of cuantas) mesos[id] = n;
  for (const r of rutinasActivas ?? []) {
    const num = Number(String(r.nombre).match(/mesociclo\s*(\d+)/i)?.[1] ?? 0);
    mesos[r.cliente_id as string] = Math.max(num, cuantas.get(r.cliente_id as string) ?? 1);
  }

  /* Peso: media de esta semana y su cambio (en %) frente a la anterior.
   * Si esta semana aún no se ha pesado, la media de la pasada, en gris. */
  const acum = new Map<string, { a: number[]; b: number[] }>();
  for (const m of pesos ?? []) {
    const x = acum.get(m.cliente_id) ?? { a: [], b: [] };
    (m.fecha >= lunes ? x.a : x.b).push(Number(m.peso));
    acum.set(m.cliente_id, x);
  }
  const media = (v: number[]) => v.reduce((s, n) => s + n, 0) / v.length;
  const pesoSemana: Record<string, { media: number; cambioPct: number | null; pasada: boolean; bien: boolean | null }> = {};
  for (const c of (clientes ?? []) as Perfil[]) {
    const x = acum.get(c.id);
    if (!x) continue;
    const ritmo = c.objetivo_ritmo_semanal_pct ?? ritmoPorDefecto(c.objetivo);
    if (x.a.length) {
      const m = media(x.a);
      const cambioPct = x.b.length ? Math.round(((m - media(x.b)) / media(x.b)) * 10000) / 100 : null;
      const bien =
        cambioPct === null ? null : ritmo < 0 ? cambioPct <= -0.1 : ritmo > 0 ? cambioPct >= 0.1 : Math.abs(cambioPct) <= 0.5;
      pesoSemana[c.id] = { media: Math.round(m * 10) / 10, cambioPct, pasada: false, bien };
    } else if (x.b.length) {
      pesoSemana[c.id] = { media: Math.round(media(x.b) * 10) / 10, cambioPct: null, pasada: true, bien: null };
    }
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
      pesoSemana={pesoSemana}
      mesos={mesos}
      renovacion={renovacion}
      sinAcceso={sinAcceso}
      conDieta={[...new Set((dietasActivas ?? []).map((d) => d.cliente_id as string))]}
      /* Dieta_16: el número de su dieta activa, como en tus carpetas */
      dietaNum={Object.fromEntries(
        (dietasActivas ?? []).filter((d) => d.numero != null).map((d) => [d.cliente_id as string, d.numero as number])
      )}
      etiquetas={(etiquetasBruto ?? []).reduce<Record<string, { texto: string; color: string }[]>>((m, e) => {
        (m[e.cliente_id as string] ??= []).push({ texto: e.texto as string, color: e.color as string });
        return m;
      }, {})}
    />
    </>
  );
}
