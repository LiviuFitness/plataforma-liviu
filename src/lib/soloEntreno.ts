import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * «Solo entrenamiento»: clientes sin servicio de nutrición, que no ven
 * nada de dieta. Se lee aparte del resto del perfil: mientras falte la
 * migración 20261213120000_solo_entreno.sql la columna no existe y la
 * consulta falla; entonces se trata como un cliente normal.
 */
export async function esSoloEntreno(supabase: SupabaseClient, clienteId: string): Promise<boolean> {
  const { data, error } = await supabase.from("profiles").select("solo_entreno").eq("id", clienteId).maybeSingle();
  if (error) return false;
  return !!(data as { solo_entreno?: boolean } | null)?.solo_entreno;
}

/** Cambia la opción desde la ficha del cliente. */
export async function cambiarSoloEntreno(
  supabase: SupabaseClient,
  clienteId: string,
  valor: boolean
): Promise<"ok" | "sin-columna" | "error"> {
  const { error } = await supabase.from("profiles").update({ solo_entreno: valor }).eq("id", clienteId);
  if (!error) return "ok";
  return /solo_entreno|column/i.test(error.message) ? "sin-columna" : "error";
}
