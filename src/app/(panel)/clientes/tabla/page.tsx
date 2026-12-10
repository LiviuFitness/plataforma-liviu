import { crearClienteServidor } from "@/lib/supabase/servidor";
import type { Perfil, Plan } from "@/lib/tipos";
import { ritmoPorDefecto } from "@/lib/revision";
import type { FilaTabla } from "@/lib/tablaClientes";
import TablaClientes from "./TablaClientes";
import { semanasDelMeso } from "@/lib/semanasMeso";

export const dynamic = "force-dynamic";

/** Clientes en tabla (escritorio): como la hoja INGRESOS / CLIENTES.
 * Solo lee; desde la tabla se cambia la cuota y se apunta un cobro. */
export default async function PaginaTablaClientes() {
  const supabase = await crearClienteServidor();
  const ahora = new Date().getTime();
  const hoyISO = new Date(ahora).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const diaISO = (iso: string, n: number) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const lunes = diaISO(hoyISO, -((new Date(`${hoyISO}T12:00:00Z`).getUTCDay() + 6) % 7));
  const lunesPasado = diaISO(lunes, -7);

  const [
    { data: clientes },
    { data: rutinas },
    { data: dietas },
    { data: pagos },
    { data: sesiones },
    { data: pesos },
    { data: notas },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("rol", "cliente").order("nombre"),
    supabase
      .from("rutinas")
      .select("cliente_id, nombre, activa, semana_actual, empieza_tras, rutina_dias ( semana )")
      .eq("es_plantilla", false)
      .not("cliente_id", "is", null),
    supabase
      .from("dietas")
      .select("cliente_id, numero, creada_en")
      .eq("activa", true)
      .eq("tipo", "entreno")
      .is("variante", null)
      .not("cliente_id", "is", null),
    supabase.from("pagos").select("cliente_id, fecha, importe").order("fecha"),
    supabase
      .from("sesiones")
      .select("cliente_id, fecha_inicio")
      .gte("fecha_inicio", new Date(ahora - 120 * 86400000).toISOString())
      .order("fecha_inicio", { ascending: false })
      .limit(5000),
    supabase.from("medidas").select("cliente_id, fecha, peso").not("peso", "is", null).gte("fecha", lunesPasado),
    supabase
      .from("notas_cliente")
      .select("cliente_id, texto, hecha, creada_en")
      .eq("hecha", false)
      .order("creada_en", { ascending: false })
      .limit(500),
  ]);

  const todos = (clientes ?? []) as Perfil[];
  const activos = todos.filter((c) => c.estado === "activo");

  const ultimaSesion = new Map<string, string>();
  for (const s of sesiones ?? []) if (!ultimaSesion.has(s.cliente_id)) ultimaSesion.set(s.cliente_id, s.fecha_inicio as string);

  const nota = new Map<string, string>();
  for (const n of notas ?? []) if (!nota.has(n.cliente_id)) nota.set(n.cliente_id, n.texto as string);

  const pagosDe = new Map<string, { fecha: string; importe: number }[]>();
  for (const p of pagos ?? []) {
    const l = pagosDe.get(p.cliente_id) ?? [];
    l.push({ fecha: p.fecha as string, importe: Number(p.importe) });
    pagosDe.set(p.cliente_id, l);
  }

  /* Meso: el número del nombre («Mesociclo 7») o cuántos lleva */
  const rutinasDe = new Map<string, NonNullable<typeof rutinas>>();
  for (const r of rutinas ?? []) {
    const l = rutinasDe.get(r.cliente_id as string) ?? [];
    l.push(r);
    rutinasDe.set(r.cliente_id as string, l);
  }

  const dietaDe = new Map<string, { numero: number | null; creada_en: string }>();
  for (const d of dietas ?? []) {
    const x = dietaDe.get(d.cliente_id as string);
    if (!x || (d.creada_en as string) > x.creada_en) dietaDe.set(d.cliente_id as string, { numero: d.numero as number | null, creada_en: d.creada_en as string });
  }

  const pesosDe = new Map<string, { a: number[]; b: number[] }>();
  for (const m of pesos ?? []) {
    const x = pesosDe.get(m.cliente_id) ?? { a: [], b: [] };
    (m.fecha >= lunes ? x.a : x.b).push(Number(m.peso));
    pesosDe.set(m.cliente_id, x);
  }
  const media = (v: number[]) => v.reduce((s, n) => s + n, 0) / v.length;

  const filas: FilaTabla[] = activos.map((c) => {
    const pagosC = pagosDe.get(c.id) ?? [];
    const rs = rutinasDe.get(c.id) ?? [];
    const activa = rs.find((r) => r.activa);
    let meso: FilaTabla["meso"] = null;
    if (activa) {
      const total = semanasDelMeso(((activa.rutina_dias ?? []) as { semana: number }[]).map((d) => d.semana));
      const num = Number(String(activa.nombre ?? "").match(/mesociclo\s*(\d+)/i)?.[1] ?? 0);
      meso = { n: Math.max(num, rs.filter((r) => !r.empieza_tras || r.activa).length), semana: Math.min(Number(activa.semana_actual ?? 1), total), total };
    }
    const d = dietaDe.get(c.id);

    /* Peso: media de esta semana frente a la pasada, según su objetivo */
    let peso: FilaTabla["peso"] = null;
    const p = pesosDe.get(c.id);
    if (p) {
      const ritmo = c.objetivo_ritmo_semanal_pct ?? ritmoPorDefecto(c.objetivo);
      if (p.a.length && p.b.length) {
        const cambio = ((media(p.a) - media(p.b)) / media(p.b)) * 100;
        const mediaA = Math.round(media(p.a) * 10) / 10;
        if (ritmo === 0) peso = Math.abs(cambio) <= 0.5 ? { media: mediaA, etiqueta: "estable", tono: "bien" } : { media: mediaA, etiqueta: "se mueve", tono: "neutro" };
        else if (Math.abs(cambio) < 0.1) peso = { media: mediaA, etiqueta: "estancado", tono: "neutro" };
        else if ((ritmo < 0 && cambio < 0) || (ritmo > 0 && cambio > 0)) peso = { media: mediaA, etiqueta: "en línea", tono: "bien" };
        else peso = { media: mediaA, etiqueta: "al revés del objetivo", tono: "mal" };
      } else if (p.a.length) {
        peso = { media: Math.round(media(p.a) * 10) / 10, etiqueta: `${p.a.length} ${p.a.length === 1 ? "pesaje" : "pesajes"}`, tono: "neutro" };
      } else {
        peso = { media: Math.round(media(p.b) * 10) / 10, etiqueta: "sin pesajes esta semana", tono: "neutro" };
      }
    }

    const ult = ultimaSesion.get(c.id);
    const ultimoImporte = pagosC.length ? pagosC[pagosC.length - 1].importe : null;
    return {
      id: c.id,
      nombre: c.nombre,
      plan: (c.plan as Plan | null) ?? null,
      fecha_alta: c.fecha_alta,
      renovacion_base: c.renovacion_base ?? null,
      cuotaGuardada: c.cuota_importe != null ? Number(c.cuota_importe) : null,
      cuota: c.cuota_importe != null ? Number(c.cuota_importe) : ultimoImporte,
      pagos: pagosC,
      meso,
      preparado: rs.some((r) => !r.activa && !!r.empieza_tras),
      dieta: d ? { num: d.numero, dias: Math.floor((ahora - new Date(d.creada_en).getTime()) / 86400000) } : null,
      peso,
      diasSinEntrenar: ult ? Math.floor((ahora - new Date(ult).getTime()) / 86400000) : null,
      nota: nota.get(c.id) ?? null,
    };
  });

  return <TablaClientes filas={filas} hoyISO={hoyISO} nPausados={todos.length - activos.length} />;
}
