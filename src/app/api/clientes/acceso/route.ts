import { emailValido, enviarCorreoAcceso, esSinAcceso } from "@/lib/accesoClientes";
import { ponerCorreo, soyEntrenador } from "@/lib/accesoServidor";

export const dynamic = "force-dynamic";

/**
 * Darle acceso a la app a un cliente que dio de alta el entrenador: se
 * le pone su correo (si aún tenía el de relleno o se cambia) y le llega
 * el email para crear su contraseña. Sirve también para reenviarlo.
 */
export async function POST(request: Request) {
  if (!(await soyEntrenador())) return Response.json({ error: "Solo el entrenador" }, { status: 403 });

  const { clienteId, email } = (await request.json().catch(() => ({}))) as { clienteId?: string; email?: string };
  const correo = String(email ?? "").trim().toLowerCase();
  if (!clienteId || !emailValido(correo) || esSinAcceso(correo)) {
    return Response.json({ error: "Escribe un correo válido." }, { status: 400 });
  }

  const fallo = await ponerCorreo(clienteId, correo);
  if (fallo) return Response.json({ error: fallo.error }, { status: fallo.status });

  const { error: e2 } = await enviarCorreoAcceso(correo, new URL(request.url).origin);
  if (e2) {
    const limite = /rate|limit|seconds/i.test(e2.message);
    return Response.json(
      {
        limite,
        error: limite
          ? "Correo guardado, pero ahora mismo no se pueden enviar más emails (límite por hora). Prueba a reenviarlo en un rato."
          : "Correo guardado, pero no se ha podido enviar el email. Prueba a reenviarlo.",
      },
      { status: 502 }
    );
  }
  return Response.json({ ok: true });
}
