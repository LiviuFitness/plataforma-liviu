import { clienteServicio } from "@/lib/push";
import { obtenerUsuario, crearClienteServidor } from "@/lib/supabase/servidor";
import { esSinAcceso } from "@/lib/accesoClientes";

/** Solo en el servidor: lee las cuentas con la clave de servicio. */

export type EstadoAcceso = {
  /** sin: aún con el correo de relleno · pendiente: con su correo, sin entrar nunca · ok: ya ha entrado */
  estado: "sin" | "pendiente" | "ok";
  email: string | null;
  /** Último correo/enlace de acceso enviado */
  enviado: string | null;
  /** Última vez que entró */
  entro: string | null;
};

export async function soyEntrenador() {
  const usuario = await obtenerUsuario();
  if (!usuario) return false;
  const supabase = await crearClienteServidor();
  const { data: yo } = await supabase.from("profiles").select("rol").eq("id", usuario.id).maybeSingle();
  return yo?.rol === "entrenador";
}

/** Estado de acceso de todas las cuentas, por id. */
export async function estadosAcceso(): Promise<Record<string, EstadoAcceso>> {
  const db = clienteServicio();
  const out: Record<string, EstadoAcceso> = {};
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) {
      const email = u.email ?? null;
      const sin = esSinAcceso(email);
      out[u.id] = {
        estado: sin ? "sin" : u.last_sign_in_at ? "ok" : "pendiente",
        email: sin ? null : email,
        enviado: u.recovery_sent_at ?? null,
        entro: u.last_sign_in_at ?? null,
      };
    }
    if (data.users.length < 1000) break;
  }
  return out;
}

/** Le pone al cliente su correo (si aún tenía el de relleno o cambia). */
export async function ponerCorreo(clienteId: string, correo: string): Promise<{ error: string; status: number } | null> {
  const db = clienteServicio();
  const { data: perfil } = await db.from("profiles").select("rol, email").eq("id", clienteId).maybeSingle();
  if (perfil?.rol !== "cliente") return { error: "Cliente no encontrado", status: 404 };
  if (String(perfil.email).toLowerCase() === correo) return null;
  const { error } = await db.auth.admin.updateUserById(clienteId, { email: correo, email_confirm: true });
  if (error) {
    const yaExiste = /already|registered|exists/i.test(error.message);
    return { error: yaExiste ? "Ya hay otra cuenta con ese correo." : "No se ha podido guardar el correo.", status: yaExiste ? 409 : 500 };
  }
  await db.from("profiles").update({ email: correo }).eq("id", clienteId);
  return null;
}
