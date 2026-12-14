import { notFound } from "next/navigation";
import { correoDisponible } from "@/lib/correo";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import { estadosAcceso, soyEntrenador } from "@/lib/accesoServidor";
import { clienteServicio } from "@/lib/push";
import DarAcceso, { type FilaAcceso } from "./DarAcceso";

export const dynamic = "force-dynamic";

/** Dar acceso a la app de golpe a los clientes que diste de alta tú. */
export default async function PaginaDarAcceso() {
  if (!(await soyEntrenador())) notFound();
  const supabase = await crearClienteServidor();
  const [{ data: clientes }, estados, { data: suscripciones }] = await Promise.all([
    supabase.from("profiles").select("id, nombre, estado").eq("rol", "cliente").order("nombre"),
    estadosAcceso(),
    /* Quién tiene los avisos activados (las suscripciones solo las ve su dueño) */
    clienteServicio().from("push_suscripciones").select("usuario_id"),
  ]);
  const conAvisos = new Set((suscripciones ?? []).map((x) => x.usuario_id as string));
  const filas: FilaAcceso[] = (clientes ?? []).map((c) => {
    const e = estados[c.id] ?? { estado: "ok" as const, email: null, enviado: null, entro: null };
    return { id: c.id, nombre: c.nombre as string, activo: c.estado === "activo", avisos: conAvisos.has(c.id), ...e };
  });
  return <DarAcceso filas={filas} correoActivo={correoDisponible()} />;
}
