import { clienteServicio } from "@/lib/push";
import { emailValido, esSinAcceso } from "@/lib/accesoClientes";
import { ponerCorreo, soyEntrenador } from "@/lib/accesoServidor";

export const dynamic = "force-dynamic";

/**
 * El enlace de acceso para mandarlo tú por WhatsApp (sin email): le
 * guarda su correo, que es con el que entrará después, y devuelve el
 * enlace a nuestra página /restablecer con el token sin gastar: solo se
 * gasta cuando el cliente pulsa «Crear mi contraseña», así la vista
 * previa de WhatsApp o un doble toque no lo caducan. No envía nada.
 * Pedir uno nuevo anula el anterior (y el del email).
 */
export async function POST(request: Request) {
  if (!(await soyEntrenador())) return Response.json({ error: "Solo el entrenador" }, { status: 403 });

  const { clienteId, email } = (await request.json().catch(() => ({}))) as { clienteId?: string; email?: string };
  const correo = String(email ?? "").trim().toLowerCase();
  if (!clienteId || !emailValido(correo) || esSinAcceso(correo)) {
    return Response.json({ error: "Pon antes su correo: es con el que entrará." }, { status: 400 });
  }

  const fallo = await ponerCorreo(clienteId, correo);
  if (fallo) return Response.json({ error: fallo.error }, { status: fallo.status });

  const { data, error } = await clienteServicio().auth.admin.generateLink({
    type: "recovery",
    email: correo,
    options: { redirectTo: `${new URL(request.url).origin}/restablecer` },
  });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) {
    return Response.json({ error: "No se ha podido crear el enlace. Inténtalo de nuevo." }, { status: 500 });
  }
  const origen = new URL(request.url).origin;
  return Response.json({ enlace: `${origen}/restablecer?token_hash=${encodeURIComponent(hash)}&type=recovery` });
}
