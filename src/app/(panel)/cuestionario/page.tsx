import { redirect } from "next/navigation";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import GestionPreguntasRevision from "@/componentes/GestionPreguntasRevision";
import SeccionesPanel from "@/componentes/SeccionesPanel";
import { lunesDe } from "@/lib/revision";
import { hoyMadrid } from "@/lib/revisionCliente";
import { SELECT_PREGUNTA, calendarioRotativas, type PreguntaSemanal } from "@/lib/revisionSemanal";

export const dynamic = "force-dynamic";

/** Preguntas de la revisión semanal: las 14 fijas y las «de la semana»,
 * que salen de 2 en 2 cada sábado por turnos. */
export default async function PaginaCuestionario() {
  const supabase = await crearClienteServidor();
  const user = await obtenerUsuario();
  if (!user) redirect("/login");

  const lunes = lunesDe(hoyMadrid(new Date().getTime()));
  const [{ data: preguntas }, { data: rotativas }] = await Promise.all([
    supabase.from("preguntas_revision").select(SELECT_PREGUNTA).order("orden"),
    supabase.rpc("rotativas_de_semana", { p_semana: lunes }),
  ]);
  const todas = (preguntas ?? []) as unknown as PreguntaSemanal[];
  const estaSemana = ((rotativas ?? []) as string[]).filter(Boolean);
  const calendario = Object.fromEntries(calendarioRotativas(todas, lunes, estaSemana));

  return (
    <>
      <SeccionesPanel grupo="biblioteca" />
      <GestionPreguntasRevision preguntas={todas} estaSemana={estaSemana} calendario={calendario} />
    </>
  );
}
