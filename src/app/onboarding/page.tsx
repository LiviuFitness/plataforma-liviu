import { redirect } from "next/navigation";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import OnboardingCliente from "./OnboardingCliente";
import { esSoloEntreno } from "@/lib/soloEntreno";
import type { PreguntaAlta } from "@/lib/tipos";

export const dynamic = "force-dynamic";

const fechaHaceDias = (dias: number) => new Date(Date.now() - dias * 86400000).toLocaleDateString("sv-SE");

/**
 * Onboarding del cliente (estilo Hevy): al entrar por primera vez,
 * completa sus datos físicos él mismo. Alimenta directamente el
 * auto-cálculo de macros sin que el entrenador tenga que teclearlos.
 */
export default async function PaginaOnboarding() {
  const supabase = await crearClienteServidor();
  const user = await obtenerUsuario();
  if (!user) redirect("/login");

  const [{ data: perfil }, { data: preguntasAlta }] = await Promise.all([
    supabase
      .from("profiles")
      .select("rol, nombre, consentimiento_salud, fecha_nacimiento, altura_cm, sexo, fecha_alta")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("preguntas_alta")
      /* "*": solo_nutricion puede no existir aún (migración del 13-dic) */
      .select("*")
      .eq("activa", true)
      .order("orden"),
  ]);

  if (!perfil) redirect("/login");
  if (perfil.rol === "entrenador") redirect("/hoy");
  // El onboarding ya pide datos de salud: primero el consentimiento
  if (!perfil.consentimiento_salud) redirect("/consentimiento");
  // Ya completó sus datos: no repetir el onboarding
  if (perfil.fecha_nacimiento && perfil.altura_cm && perfil.sexo) {
    redirect("/inicio");
  }

  /* Las preguntas de alta son para quien empieza de cero: a quien ya
   * llevaba tiempo contigo (alta de hace más de un mes o con entrenos
   * apuntados, como los traídos del Excel) solo se le piden sus datos. */
  const { count: entrenos } = await supabase
    .from("sesiones")
    .select("id", { count: "exact", head: true })
    .eq("cliente_id", user.id);
  const haceUnMes = fechaHaceDias(30);
  const antiguo = (entrenos ?? 0) > 0 || (!!perfil.fecha_alta && String(perfil.fecha_alta).slice(0, 10) < haceUnMes);

  const soloEntreno = await esSoloEntreno(supabase, user.id);

  return (
    <OnboardingCliente
      nombre={perfil.nombre}
      soloEntreno={soloEntreno}
      preguntasAlta={
        antiguo
          ? []
          : ((preguntasAlta ?? []) as PreguntaAlta[]).filter((p) => !(soloEntreno && p.solo_nutricion))
      }
    />
  );
}
