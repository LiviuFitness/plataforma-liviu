import { obtenerUsuario } from "@/lib/supabase/servidor";
import { avisarEntrenadores, clienteServicio, pushDisponible } from "@/lib/push";

export const dynamic = "force-dynamic";

/**
 * «Óscar ya está dentro 🎉»: aviso al entrenador la primera vez que un
 * cliente entra en la app (al crear su contraseña o al terminar el
 * onboarding, lo que pase antes). Solo una vez por cliente: se apunta en
 * los metadatos de su cuenta, que el cliente no puede tocar.
 */
export async function POST() {
  const usuario = await obtenerUsuario();
  if (!usuario) return Response.json({ ok: false }, { status: 401 });
  if (!pushDisponible()) return Response.json({ ok: true });

  const db = clienteServicio();
  const [{ data: perfil }, { data: cuenta }] = await Promise.all([
    db.from("profiles").select("rol, nombre").eq("id", usuario.id).maybeSingle(),
    db.auth.admin.getUserById(usuario.id),
  ]);
  if (perfil?.rol !== "cliente" || !cuenta?.user) return Response.json({ ok: true });
  const meta = cuenta.user.app_metadata ?? {};
  if (meta.aviso_dentro) return Response.json({ ok: true });

  /* Primero se apunta: si dos pantallas lo piden a la vez, mejor ninguno
   * repetido que dos avisos iguales */
  const { error } = await db.auth.admin.updateUserById(usuario.id, {
    app_metadata: { ...meta, aviso_dentro: new Date().toISOString() },
  });
  if (error) return Response.json({ ok: false }, { status: 500 });

  const pila = String(perfil.nombre ?? "Un cliente").split(" ")[0];
  await avisarEntrenadores("cliente_nuevo", {
    titulo: `${pila} ya está dentro 🎉`,
    cuerpo: "Ha creado su contraseña y ha entrado en la app por primera vez.",
    url: `/clientes/${usuario.id}`,
    etiqueta: `dentro-${usuario.id}`,
  }).catch(() => 0);
  return Response.json({ ok: true });
}
