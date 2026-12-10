import type { SupabaseClient } from "@supabase/supabase-js";

/* «Te esperan» cuenta chats SIN LEER, no sin responder: en cuanto abres
 * el chat de un cliente, sale de la tarjeta y del número de la barra.
 * Si vuelve a escribirte, vuelve a salir.
 *
 * Sin tocar la base de datos: al abrir el chat se apunta en tareas_hoy
 * (la misma tabla de «Marcar hecho») la clave chat_visto:<id del último
 * mensaje del cliente>. Un mensaje nuevo tiene otro id, así que vuelve
 * a contar. */

export const claveChatVisto = (mensajeId: string) => `chat_visto:${mensajeId}`;

/**
 * Clientes con chat sin leer. `mensajes` va del más nuevo al más viejo
 * (como lo pide cada pantalla); cuenta el último de cada hilo: si es del
 * cliente y no lo has visto, te espera.
 */
export async function clientesSinLeer(
  supabase: SupabaseClient,
  mensajes: { id: string; cliente_id: string; remitente: string }[]
): Promise<Set<string>> {
  const ultimo = new Map<string, { id: string; remitente: string }>();
  for (const m of mensajes) if (!ultimo.has(m.cliente_id)) ultimo.set(m.cliente_id, m);
  const delCliente = [...ultimo.entries()].filter(([, m]) => m.remitente === "cliente");
  if (delCliente.length === 0) return new Set();
  const { data } = await supabase
    .from("tareas_hoy")
    .select("clave")
    .in("clave", delCliente.map(([, m]) => claveChatVisto(m.id)));
  const vistos = new Set((data ?? []).map((t) => t.clave as string));
  return new Set(delCliente.filter(([, m]) => !vistos.has(claveChatVisto(m.id))).map(([id]) => id));
}
