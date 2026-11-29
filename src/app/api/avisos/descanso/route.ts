import { after } from "next/server";
import { obtenerUsuario } from "@/lib/supabase/servidor";
import { clienteServicio, enviarAvisos, pushDisponible } from "@/lib/push";

export const dynamic = "force-dynamic";
/* La función se queda esperando a que acabe el descanso (como mucho
 * ~4 min y medio): necesita más que el tiempo por defecto. */
export const maxDuration = 300;

const esperar = (ms: number) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

/**
 * Aviso de fin de descanso con el móvil bloqueado.
 *
 * La sesión lo pide al ocultarse la app a mitad de un descanso
 * ({ segundos, cuerpo, proxima, url }) y lo cancela al volver
 * ({ cancelar: true }). Cada petición deja una fila con un token nuevo
 * en avisos_descanso; antes de mandar cada aviso se comprueba que la
 * fila siga siendo la misma: si volvió a la app o empezó otro descanso,
 * no se manda. El texto es de la propia sesión del cliente y solo le
 * llega a él.
 */
export async function POST(request: Request) {
  if (!pushDisponible()) return Response.json({ ok: true });
  const usuario = await obtenerUsuario();
  if (!usuario) return Response.json({ ok: false }, { status: 401 });

  const cuerpoPeticion = (await request.json().catch(() => ({}))) as {
    cancelar?: boolean;
    segundos?: number;
    cuerpo?: string;
    proxima?: string;
    url?: string;
  };
  const db = clienteServicio();

  if (cuerpoPeticion.cancelar) {
    await db.from("avisos_descanso").delete().eq("cliente_id", usuario.id);
    return Response.json({ ok: true });
  }

  const segundos = Math.round(Number(cuerpoPeticion.segundos));
  if (!Number.isFinite(segundos) || segundos < 5 || segundos > 280) {
    return Response.json({ ok: false }, { status: 400 });
  }
  const texto = String(cuerpoPeticion.cuerpo ?? "").slice(0, 200) || "Toca la siguiente serie 💪";
  const proxima = String(cuerpoPeticion.proxima ?? "").slice(0, 140);
  const url =
    typeof cuerpoPeticion.url === "string" && /^\/sesion\/[\w-]+$/.test(cuerpoPeticion.url)
      ? cuerpoPeticion.url
      : "/inicio";

  const token = crypto.randomUUID();
  const inicio = Date.now();
  const { error } = await db
    .from("avisos_descanso")
    .upsert({ cliente_id: usuario.id, token, fin: new Date(inicio + segundos * 1000).toISOString() });
  if (error) return Response.json({ ok: false }, { status: 500 });

  const sigueVigente = async () => {
    const { data } = await db.from("avisos_descanso").select("token").eq("cliente_id", usuario.id).maybeSingle();
    return data?.token === token;
  };

  after(async () => {
    /* Medio minuto antes, si el descanso es largo */
    if (segundos > 50) {
      await esperar(inicio + (segundos - 30) * 1000 - Date.now());
      if (!(await sigueVigente())) return;
      await enviarAvisos([usuario.id], "descanso", () => ({
        titulo: "⏱️ Te quedan 30 s",
        cuerpo: proxima ? `Ve preparándote para ${proxima}.` : "Ve preparándote para la siguiente serie.",
        url,
        etiqueta: "descanso",
      })).catch(() => 0);
    }
    await esperar(inicio + segundos * 1000 - Date.now());
    if (!(await sigueVigente())) return;
    await enviarAvisos([usuario.id], "descanso", () => ({
      titulo: "⏱️ Descanso terminado",
      cuerpo: texto,
      url,
      etiqueta: "descanso",
    })).catch(() => 0);
    await db.from("avisos_descanso").delete().eq("cliente_id", usuario.id).eq("token", token);
  });

  return Response.json({ ok: true });
}
