import type { crearClienteServidor } from "@/lib/supabase/servidor";
import { MENSAJES_BASE, unirConBase, type MensajeGuardado } from "@/lib/mensajesGuardados";

type Db = Awaited<ReturnType<typeof crearClienteServidor>>;

/**
 * Los mensajes guardados del entrenador. Si la tabla aún no existe (falta
 * pegar el SQL) se usan los cuatro de partida, así los botones «Mensaje»
 * funcionan igual; `disponible` dice si se pueden editar.
 */
export async function cargarMensajesGuardados(db: Db): Promise<MensajeGuardado[]> {
  return (await cargarMensajesGuardadosConEstado(db)).mensajes;
}

export async function cargarMensajesGuardadosConEstado(
  db: Db
): Promise<{ mensajes: MensajeGuardado[]; disponible: boolean }> {
  const { data, error } = await db
    .from("mensajes_guardados")
    .select("id, clave, titulo, texto, orden")
    .order("orden");
  if (error) return { mensajes: MENSAJES_BASE, disponible: false };
  return { mensajes: unirConBase((data ?? []) as MensajeGuardado[]), disponible: true };
}
