import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import { clienteServicio, enviarAvisos, pushDisponible } from "@/lib/push";
import { correoDisponible, correoRevision, enviarCorreo } from "@/lib/correo";

export const dynamic = "force-dynamic";

/**
 * Recordatorio de la revisión semanal, a mano desde Revisiones ›
 * Cuestionarios. Solo el entrenador. Aviso al móvil a quien lo tiene
 * activado; a quien no, por correo (si está configurado). Devuelve a
 * quién le ha llegado por correo y a quién por ninguna vía.
 */
export async function POST(request: Request) {
  const usuario = await obtenerUsuario();
  if (!usuario) return Response.json({ ok: false }, { status: 401 });
  const supabase = await crearClienteServidor();
  const { data: yo } = await supabase.from("profiles").select("rol").eq("id", usuario.id).maybeSingle();
  if (yo?.rol !== "entrenador") return Response.json({ ok: false }, { status: 403 });

  const cuerpo = (await request.json().catch(() => ({}))) as { clienteIds?: unknown; ultimoDia?: unknown };
  const ids = Array.isArray(cuerpo.clienteIds)
    ? cuerpo.clienteIds.filter((x): x is string => typeof x === "string").slice(0, 200)
    : [];
  if (ids.length === 0) return Response.json({ ok: true, enviados: 0, sinAvisos: [] });

  const db = clienteServicio();
  const [{ data: perfiles }, { data: subs }] = await Promise.all([
    db.from("profiles").select("id, nombre, email, avisos").in("id", ids),
    db.from("push_suscripciones").select("usuario_id").in("usuario_id", ids),
  ]);
  const pila = new Map((perfiles ?? []).map((p) => [p.id as string, String(p.nombre).split(" ")[0]]));
  const conSub = new Set((subs ?? []).map((s) => s.usuario_id as string));
  const apagado = new Set(
    (perfiles ?? [])
      .filter((p) => (p.avisos as Record<string, boolean> | null)?.revision === false)
      .map((p) => p.id as string)
  );
  const sinAvisos = ids.filter((id) => !pushDisponible() || !conSub.has(id) || apagado.has(id));

  const ultimoDia = cuerpo.ultimoDia === true;
  const enviados = await enviarAvisos(ids, "revision", (id) => ({
    titulo: ultimoDia ? `Último día para tu revisión, ${pila.get(id)} 📋` : `Te falta tu revisión de la semana, ${pila.get(id)} 📋`,
    cuerpo: ultimoDia
      ? "Hoy hasta las 23:59. Son un par de minutos y la necesito para ajustar tu semana."
      : "Son un par de minutos y la necesito para ajustar tu semana. ¡Gracias!",
    url: "/mi-progreso?revision=1",
    etiqueta: "revision",
  }));
  /* Sin avisos en el móvil: por correo */
  const porCorreo: string[] = [];
  if (correoDisponible() && sinAvisos.length) {
    const perfil = new Map((perfiles ?? []).map((p) => [p.id as string, p]));
    await Promise.all(
      sinAvisos.map(async (id) => {
        const p = perfil.get(id);
        if (!p?.email) return;
        const c = correoRevision(String(p.nombre), ultimoDia);
        if (await enviarCorreo(String(p.email), c.asunto, c.html, c.texto)) porCorreo.push(id);
      })
    );
  }
  const sinNada = sinAvisos.filter((id) => !porCorreo.includes(id));
  return Response.json({ ok: true, enviados, sinAvisos, porCorreo, sinNada });
}
