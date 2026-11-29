import { redirect } from "next/navigation";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import { calcularRachaSemanas } from "@/lib/racha";
import PerfilCliente from "./PerfilCliente";
import MisGimnasios from "./MisGimnasios";
import { aGimnasio } from "@/lib/gimnasios";
import type { Guia } from "@/lib/guias";
import type { Ejercicio, Perfil } from "@/lib/tipos";

export const dynamic = "force-dynamic";

/** Perfil del cliente: dashboard (racha/sesiones/peso), datos, contraseña,
 * ejercicios a evitar y RGPD. */
export default async function PaginaPerfil() {
  const supabase = await crearClienteServidor();
  const user = await obtenerUsuario();
  if (!user) redirect("/login");

  /* Medio año: lo mismo que mira Inicio para la racha por semanas */
  const hace26semanas = new Date();
  hace26semanas.setDate(hace26semanas.getDate() - 26 * 7);

  const [
    { data: perfil },
    { data: biblioteca },
    { data: exclusiones },
    { data: sesionesRecientes },
    { count: totalSesiones },
    { data: ultimaMedida },
    { data: rutina },
    { data: guias },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase
      .from("ejercicios")
      .select("id, nombre, nombre_en, grupo_muscular, material, instrucciones, video_url, creado_por")
      .order("nombre"),
    supabase
      .from("ejercicios_excluidos")
      .select("ejercicio_id")
      .eq("cliente_id", user.id),
    supabase
      .from("sesiones")
      .select("fecha_inicio")
      .eq("cliente_id", user.id)
      .gte("fecha_inicio", hace26semanas.toISOString()),
    supabase.from("sesiones").select("id", { count: "exact", head: true }).eq("cliente_id", user.id),
    supabase
      .from("medidas")
      .select("peso")
      .eq("cliente_id", user.id)
      .not("peso", "is", null)
      .order("fecha", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("rutinas")
      .select("semana_actual, rutina_dias ( semana )")
      .eq("cliente_id", user.id)
      .eq("activa", true)
      .order("creada_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("guias").select("id, titulo, contenido, video_url, orden").order("orden").order("creada_en"),
  ]);

  /* Objetivo de la semana: los días de su semana actual de rutina */
  const objetivoSemana = rutina
    ? ((rutina.rutina_dias ?? []) as { semana: number }[]).filter(
        (d) => d.semana === rutina.semana_actual
      ).length
    : 0;

  if (!perfil) redirect("/login");

  /* Sus gimnasios y el del último entreno ("Habitual") */
  const [{ data: filasGym }, { data: ultimaConGym }] = await Promise.all([
    supabase.from("gimnasios").select("id, nombre, agujeros").eq("cliente_id", user.id).order("orden").order("creado_en"),
    supabase
      .from("sesiones")
      .select("gimnasio_id")
      .eq("cliente_id", user.id)
      .not("gimnasio_id", "is", null)
      .order("fecha_inicio", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return (
    <PerfilCliente
      perfil={perfil as Perfil}
      biblioteca={(biblioteca ?? []) as Ejercicio[]}
      ejerciciosExcluidos={(exclusiones ?? []).map((e) => e.ejercicio_id)}
      rachaSemanas={calcularRachaSemanas(
        (sesionesRecientes ?? []).map((s) => s.fecha_inicio),
        objetivoSemana
      )}
      totalSesiones={totalSesiones ?? 0}
      ultimoPeso={ultimaMedida?.peso ? Number(ultimaMedida.peso) : null}
      guias={(guias ?? []) as Guia[]}
      gimnasios={
        <MisGimnasios
          clienteId={user.id}
          iniciales={(filasGym ?? []).map(aGimnasio)}
          habitual={(ultimaConGym?.gimnasio_id as string | undefined) ?? null}
        />
      }
    />
  );
}
