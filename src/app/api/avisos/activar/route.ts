import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import { clienteServicio } from "@/lib/push";
import { correoActivarAvisos, correoDisponible, enviarCorreo } from "@/lib/correo";

export const dynamic = "force-dynamic";

/**
 * Correo «Activa los avisos de LivFit», desde Clientes › Acceso. Solo el
 * entrenador, y solo a quien de verdad no tiene avisos en ningún móvil.
 */
export async function POST(request: Request) {
  const usuario = await obtenerUsuario();
  if (!usuario) return Response.json({ ok: false }, { status: 401 });
  const supabase = await crearClienteServidor();
  const { data: yo } = await supabase.from("profiles").select("rol").eq("id", usuario.id).maybeSingle();
  if (yo?.rol !== "entrenador") return Response.json({ ok: false }, { status: 403 });
  if (!correoDisponible()) return Response.json({ ok: false, motivo: "sin-correo" });

  const cuerpo = (await request.json().catch(() => ({}))) as { clienteIds?: unknown };
  const ids = Array.isArray(cuerpo.clienteIds)
    ? cuerpo.clienteIds.filter((x): x is string => typeof x === "string").slice(0, 200)
    : [];
  if (ids.length === 0) return Response.json({ ok: true, enviados: [] });

  const db = clienteServicio();
  const [{ data: perfiles }, { data: subs }] = await Promise.all([
    db.from("profiles").select("id, nombre, email, rol").in("id", ids),
    db.from("push_suscripciones").select("usuario_id").in("usuario_id", ids),
  ]);
  const conAvisos = new Set((subs ?? []).map((s) => s.usuario_id as string));
  const enviados: string[] = [];
  await Promise.all(
    (perfiles ?? [])
      .filter((p) => p.rol === "cliente" && !conAvisos.has(p.id as string) && String(p.email ?? "").includes("@"))
      .map(async (p) => {
        const c = correoActivarAvisos(String(p.nombre));
        if (await enviarCorreo(String(p.email), c.asunto, c.html, c.texto)) enviados.push(p.id as string);
      })
  );
  return Response.json({ ok: true, enviados });
}
