import { notFound } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import { estadosAcceso, soyEntrenador } from "@/lib/accesoServidor";
import DarAcceso, { type FilaAcceso } from "./DarAcceso";

export const dynamic = "force-dynamic";

/** Dar acceso a la app de golpe a los clientes que diste de alta tú. */
export default async function PaginaDarAcceso() {
  if (!(await soyEntrenador())) notFound();
  const supabase = await crearClienteServidor();
  const [{ data: clientes }, estados] = await Promise.all([
    supabase.from("profiles").select("id, nombre, estado").eq("rol", "cliente").order("nombre"),
    estadosAcceso(),
  ]);
  const filas: FilaAcceso[] = (clientes ?? []).map((c) => {
    const e = estados[c.id] ?? { estado: "ok" as const, email: null, enviado: null, entro: null };
    return { id: c.id, nombre: c.nombre as string, activo: c.estado === "activo", ...e };
  });
  return <DarAcceso filas={filas} />;
}
