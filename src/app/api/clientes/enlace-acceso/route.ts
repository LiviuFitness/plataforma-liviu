import { clienteServicio } from "@/lib/push";
import { emailValido, esSinAcceso } from "@/lib/accesoClientes";
import { ponerCorreo, soyEntrenador } from "@/lib/accesoServidor";

export const dynamic = "force-dynamic";

/**
 * El enlace de acceso para mandarlo tú por WhatsApp (sin email): le
 * guarda su correo, que es con el que entrará después, y devuelve el
 * mismo enlace que llevaría el email para crear la contraseña. No envía
 * nada. Pedir uno nuevo anula el anterior (y el del email).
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
  if (error || !data.properties?.action_link) {
    return Response.json({ error: "No se ha podido crear el enlace. Inténtalo de nuevo." }, { status: 500 });
  }
  return Response.json({ enlace: data.properties.action_link });
}
