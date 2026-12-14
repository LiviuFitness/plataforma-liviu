import { lunesDe, semanaDeRevision } from "@/lib/revision";
import { clienteServicio } from "@/lib/push";
import { correoDisponible } from "@/lib/correo";
import type { crearClienteServidor } from "@/lib/supabase/servidor";

type Db = Awaited<ReturnType<typeof crearClienteServidor>>;

export interface FilaCuestionario {
  id: string;
  nombre: string;
  foto: string | null;
  enviado: boolean;
  /** «sábado 10:42» */
  enviadoEn: string | null;
  /** Lo puntuado (escala), en corto: «Energía 7» */
  escalas: { titulo: string; valor: string }[];
  respuestas: { pregunta: string; respuesta: string }[];
  /** Sin avisos en el móvil: el recordatorio no le llegaría */
  sinAvisos: boolean;
  /** Para WhatsApp (34612345678) y si se le puede escribir un correo */
  telefono: string | null;
  tieneEmail: boolean;
}

export interface DatosCuestionarios {
  semana: string;
  semanas: string[];
  /** Sábado, domingo o lunes de esa semana: se puede recordar */
  abierta: boolean;
  ultimoDia: boolean;
  /** Hay correo configurado (RESEND_API_KEY) */
  correoActivo: boolean;
  filas: FilaCuestionario[];
}

const sumar = (iso: string, d: number) => {
  const f = new Date(iso + "T12:00:00Z");
  f.setUTCDate(f.getUTCDate() + d);
  return f.toISOString().slice(0, 10);
};

/** La semana que toca mirar: sábado-lunes la abierta; el resto, la pasada */
export function semanaPorDefecto(hoy: string): string {
  const dia = new Date(hoy + "T12:00:00Z").getUTCDay();
  if (dia === 6 || dia === 0 || dia === 1) return semanaDeRevision(hoy);
  return sumar(lunesDe(hoy), -7);
}

export async function cargarCuestionarios(supabase: Db, hoy: string, pedida?: string): Promise<DatosCuestionarios> {
  const porDefecto = semanaPorDefecto(hoy);
  const semanas = [0, 1, 2, 3].map((i) => sumar(porDefecto, -7 * i));
  const semana = pedida && semanas.includes(pedida) ? pedida : porDefecto;
  const dia = new Date(hoy + "T12:00:00Z").getUTCDay();
  const abierta = semana === semanaDeRevision(hoy) && (dia === 6 || dia === 0 || dia === 1);

  const [{ data: clientes }, { data: preguntas }, { data: respuestas }] = await Promise.all([
    /* «*»: el teléfono puede no existir aún si falta su SQL */
    supabase.from("profiles").select("*").eq("rol", "cliente").eq("estado", "activo").order("nombre"),
    supabase.from("preguntas_revision").select("*").order("orden"),
    supabase.from("respuestas_revision").select("cliente_id, pregunta_id, respuesta, creado_en").eq("semana", semana),
  ]);
  const ids = (clientes ?? []).map((c) => c.id as string);
  const { data: subs } = ids.length
    ? await clienteServicio().from("push_suscripciones").select("usuario_id").in("usuario_id", ids)
    : { data: [] };
  const conSub = new Set((subs ?? []).map((s) => s.usuario_id as string));

  const preg = new Map(
    (preguntas ?? []).map((p) => [
      p.id as string,
      {
        texto: p.texto as string,
        corto: ((p.titulo_corto as string | null) || (p.texto as string)).replace(/[¿?]/g, ""),
        tipo: (p.tipo as string | undefined) ?? "texto",
        orden: (p.orden as number) ?? 0,
      },
    ])
  );

  const filas: FilaCuestionario[] = (clientes ?? []).map((c) => {
    const suyas = (respuestas ?? [])
      .filter((r) => r.cliente_id === c.id && preg.has(r.pregunta_id as string))
      .sort((a, b) => preg.get(a.pregunta_id as string)!.orden - preg.get(b.pregunta_id as string)!.orden);
    const primera = suyas.map((r) => r.creado_en as string).sort()[0] ?? null;
    return {
      id: c.id as string,
      nombre: c.nombre as string,
      foto: (c.avatar_url as string | null) ?? null,
      enviado: suyas.length > 0,
      enviadoEn: primera
        ? new Date(primera).toLocaleString("es-ES", { weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" })
        : null,
      escalas: suyas
        .filter((r) => preg.get(r.pregunta_id as string)!.tipo === "escala" && String(r.respuesta).trim())
        .map((r) => ({ titulo: preg.get(r.pregunta_id as string)!.corto, valor: String(r.respuesta) })),
      respuestas: suyas
        .filter((r) => String(r.respuesta).trim())
        .map((r) => ({ pregunta: preg.get(r.pregunta_id as string)!.texto, respuesta: String(r.respuesta) })),
      sinAvisos: !conSub.has(c.id as string),
      telefono: ((c as { telefono?: string | null }).telefono ?? null) || null,
      tieneEmail: String((c as { email?: string }).email ?? "").includes("@"),
    };
  });

  return { semana, semanas, abierta, ultimoDia: abierta && dia === 1, correoActivo: correoDisponible(), filas };
}
