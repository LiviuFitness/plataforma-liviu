import type { SupabaseClient } from "@supabase/supabase-js";
import type { CabeceraMeso, DiaMeso } from "@/lib/creadorMeso";

/**
 * El borrador del creador de mesociclo: se guarda en la cuenta
 * (tabla borradores_meso, uno por cliente) y, de respaldo, en este
 * navegador. Al abrir el creador gana el más reciente de los dos.
 * Si la tabla aún no existe (migración sin aplicar), sigue funcionando
 * solo con el navegador, como antes.
 */

export type OrigenMeso = "anterior" | "plantilla" | "blanco";

export interface BorradorMeso {
  cab: CabeceraMeso;
  dias: DiaMeso[];
  origen: OrigenMeso;
  /** ISO: cuándo se guardó por última vez */
  guardado: string;
}

export const claveLocal = (clienteId: string) => `meso-borrador:${clienteId}`;

const valido = (b: unknown): b is BorradorMeso =>
  !!b && typeof b === "object" && Array.isArray((b as BorradorMeso).dias) && (b as BorradorMeso).dias.length > 0 && !!(b as BorradorMeso).cab;

export function leerLocal(clienteId: string): BorradorMeso | null {
  try {
    const b = JSON.parse(localStorage.getItem(claveLocal(clienteId)) ?? "null");
    return valido(b) ? b : null;
  } catch {
    return null;
  }
}

export function guardarLocal(clienteId: string, b: BorradorMeso) {
  try {
    localStorage.setItem(claveLocal(clienteId), JSON.stringify(b));
  } catch {
    /* sin espacio o modo privado: queda el de la cuenta */
  }
}

/** El de la cuenta, o null (también si la tabla no existe todavía) */
export async function leerCuenta(supabase: SupabaseClient, clienteId: string): Promise<BorradorMeso | null> {
  const { data, error } = await supabase.from("borradores_meso").select("datos").eq("cliente_id", clienteId).maybeSingle();
  if (error || !data) return null;
  return valido(data.datos) ? (data.datos as BorradorMeso) : null;
}

/** true si quedó guardado en la cuenta */
export async function guardarCuenta(supabase: SupabaseClient, clienteId: string, b: BorradorMeso): Promise<boolean> {
  const { error } = await supabase
    .from("borradores_meso")
    .upsert({ cliente_id: clienteId, datos: b, actualizado_en: b.guardado }, { onConflict: "cliente_id" });
  return !error;
}

/**
 * ¿Lo ve el cliente? null = no se sabe (sin borrador en la cuenta o la
 * migración del 13-dic sin aplicar).
 */
export async function leerVisible(supabase: SupabaseClient, clienteId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from("borradores_meso").select("visible_cliente").eq("cliente_id", clienteId).maybeSingle();
  if (error || !data) return null;
  return data.visible_cliente === true;
}

/** Enseñar u ocultar el borrador al cliente. "sin-columna": falta la migración. */
export async function cambiarVisible(
  supabase: SupabaseClient,
  clienteId: string,
  b: BorradorMeso,
  visible: boolean
): Promise<"ok" | "sin-columna" | "error"> {
  const { error } = await supabase
    .from("borradores_meso")
    .upsert({ cliente_id: clienteId, datos: b, actualizado_en: b.guardado, visible_cliente: visible }, { onConflict: "cliente_id" });
  if (!error) return "ok";
  return /visible_cliente/.test(error.message ?? "") ? "sin-columna" : "error";
}

export async function borrarBorrador(supabase: SupabaseClient, clienteId: string) {
  try {
    localStorage.removeItem(claveLocal(clienteId));
  } catch {
    /* nada */
  }
  await supabase.from("borradores_meso").delete().eq("cliente_id", clienteId);
}

/** El más reciente de los dos */
export function masReciente(a: BorradorMeso | null, b: BorradorMeso | null): BorradorMeso | null {
  if (!a) return b;
  if (!b) return a;
  return a.guardado >= b.guardado ? a : b;
}
