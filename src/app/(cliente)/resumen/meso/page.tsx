import { notFound, redirect } from "next/navigation";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import { aRutinaUI, SELECT_RUTINA_COMPLETA, type FilaRutina } from "@/lib/rutinas";
import { calcularInformeMeso, mesoFueBien, resumenInforme, type MedidaInforme } from "@/lib/informeMeso";
import type { SesionComparar } from "@/lib/comparaMeso";
import InformeMesoVista from "./InformeMesoVista";
import TarjetaOpinion from "./TarjetaOpinion";

export const dynamic = "force-dynamic";

/**
 * Informe de fin de meso (?r=rutina). Sin r, el meso activo. Lo abre el
 * cliente desde su Inicio al llegar a la última semana y durante las dos
 * primeras del meso siguiente. RLS: solo lee sus propias rutinas.
 */
export default async function PaginaInformeMeso({
  searchParams,
}: {
  searchParams: Promise<{ r?: string }>;
}) {
  const supabase = await crearClienteServidor();
  const user = await obtenerUsuario();
  if (!user) redirect("/login");
  const { r } = await searchParams;

  const consulta = supabase.from("rutinas").select(SELECT_RUTINA_COMPLETA).eq("cliente_id", user.id);
  const { data: fila } = r
    ? await consulta.eq("id", r).maybeSingle()
    : await consulta.eq("activa", true).order("creada_en", { ascending: false }).limit(1).maybeSingle();
  if (!fila) notFound();
  const rutina = aRutinaUI(fila as unknown as FilaRutina);

  const [{ data: sesiones }, { data: medidas }, { data: siguiente }, { data: perfil }, opinion] = await Promise.all([
    supabase
      .from("sesiones")
      .select("id, fecha_inicio, dia_id, series_realizadas ( ejercicio_id, kg, reps, completada, tipo )")
      .in("dia_id", rutina.dias.map((d) => d.id))
      .order("fecha_inicio"),
    supabase
      .from("medidas")
      .select("fecha, peso, cintura")
      .eq("cliente_id", user.id)
      .order("fecha"),
    /* ¿Ya tiene el siguiente meso activo? Entonces «Ver meso nuevo» */
    supabase
      .from("rutinas")
      .select("id, nombre")
      .eq("cliente_id", user.id)
      .eq("activa", true)
      .neq("id", rutina.id)
      .limit(1)
      .maybeSingle(),
    supabase.from("profiles").select("nombre").eq("id", user.id).maybeSingle(),
    /* ¿Ya opinó de este meso? (sin la tabla de testimonios aún, error:
     * entonces no se pide nada) */
    supabase.from("testimonios").select("id").eq("cliente_id", user.id).eq("rutina_id", rutina.id).limit(1),
  ]);

  const nombreDe = new Map(rutina.dias.flatMap((d) => d.ejercicios.map((e) => [e.ejercicio_id, e.nombre] as const)));
  const informe = calcularInformeMeso(
    rutina,
    (sesiones ?? []) as unknown as SesionComparar[],
    ((medidas ?? []) as { fecha: string; peso: number | null; cintura: number | null }[]).map(
      (m): MedidaInforme => ({ fecha: m.fecha, peso: m.peso === null ? null : Number(m.peso), cintura: m.cintura === null ? null : Number(m.cintura) })
    ),
    nombreDe
  );

  /* Opinión: solo si el meso fue bien, ya está en su última semana o
   * terminado, y aún no ha opinado de él */
  const terminado = rutina.semana_actual >= informe.semanas || !!siguiente || r !== undefined;
  const pedirOpinion =
    !opinion.error && (opinion.data ?? []).length === 0 && terminado && mesoFueBien(informe);

  return (
    <InformeMesoVista
      informe={informe}
      siguiente={siguiente ? (siguiente.nombre as string) : null}
      opinion={
        pedirOpinion ? (
          <TarjetaOpinion
            clienteId={user.id}
            rutinaId={rutina.id}
            nombre={(perfil?.nombre as string | undefined) ?? ""}
            semanas={informe.semanas}
            resumen={resumenInforme(informe)}
          />
        ) : null
      }
    />
  );
}
