import Link from "next/link";
import SubidaPendientes from "@/componentes/SubidaPendientes";
import { redirect } from "next/navigation";
import { CircleUserRound } from "lucide-react";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import { Logo } from "@/componentes/ui";
import BarraCliente from "@/componentes/BarraCliente";
import BarraLateralCliente from "@/componentes/BarraLateralCliente";
import BotonSalir from "@/componentes/BotonSalir";
import InsigniaApp from "@/componentes/InsigniaApp";
import { esSoloEntreno } from "@/lib/soloEntreno";
import GuardarSinCobertura from "@/componentes/GuardarSinCobertura";

/** Armazón de la app del cliente (móvil primero). */
export default async function LayoutCliente({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await crearClienteServidor();
  const user = await obtenerUsuario();

  if (!user) redirect("/login");

  const { data: perfil } = await supabase
    .from("profiles")
    .select("rol, estado, consentimiento_salud, fecha_nacimiento, altura_cm, sexo, chat_visto_en, revisiones_visto_en")
    .eq("id", user.id)
    .maybeSingle();

  // El entrenador tiene su panel; los clientes de baja no acceden
  if (perfil?.rol === "entrenador") redirect("/hoy");
  // Sin consentimiento de datos de salud (altas desde el panel o importadas) no entra a nada
  if (perfil && !perfil.consentimiento_salud) redirect("/consentimiento");
  // Primera vez del cliente: completa sus datos físicos antes de entrar
  if (!perfil?.fecha_nacimiento || !perfil?.altura_cm || !perfil?.sexo) {
    redirect("/onboarding");
  }
  if (perfil?.estado === "baja") {
    return (
      <div className="max-w-[480px] w-full mx-auto px-[18px] min-h-screen flex flex-col items-center justify-center text-center gap-6">
        <Logo tamano={72} />
        <p className="text-texto-2 text-[15px]">
          Tu cuenta está dada de baja. Si crees que es un error, habla con tu
          entrenador.
        </p>
        <BotonSalir />
      </div>
    );
  }

  const [{ count: mensajesSinLeer }, { count: revisionesSinLeer }, soloEntreno, { data: rutinaActiva }] = await Promise.all([
    supabase
      .from("mensajes")
      .select("id", { count: "exact", head: true })
      .eq("cliente_id", user.id)
      .eq("remitente", "entrenador")
      .gt("creado_en", perfil?.chat_visto_en ?? "1970-01-01"),
    supabase
      .from("revisiones_kcal")
      .select("id", { count: "exact", head: true })
      .eq("cliente_id", user.id)
      .gt("creado_en", perfil?.revisiones_visto_en ?? "1970-01-01"),
    esSoloEntreno(supabase, user.id),
    /* Los días del meso activo: se guardan en el móvil para entrenar sin cobertura */
    supabase
      .from("rutinas")
      .select("semana_actual, rutina_dias ( id, semana, orden )")
      .eq("cliente_id", user.id)
      .eq("activa", true)
      .order("creada_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const semanaActual = (rutinaActiva?.semana_actual as number | null) ?? null;
  const diasSinCobertura = ((rutinaActiva?.rutina_dias ?? []) as { id: string; semana: number | null; orden: number }[])
    .filter((d) => d.semana === null || semanaActual === null || d.semana === semanaActual)
    .sort((a, b) => a.orden - b.orden)
    .slice(0, 8)
    .map((d) => d.id);

  const hayChatSinLeer = (mensajesSinLeer ?? 0) > 0;
  const hayRevisionSinLeer = (revisionesSinLeer ?? 0) > 0;

  return (
    <div className="w-full min-h-screen md:flex">
      <BarraLateralCliente chatSinLeer={hayChatSinLeer} revisionSinLeer={hayRevisionSinLeer} sinDieta={soloEntreno} />

      <div className="max-w-[480px] md:max-w-[640px] w-full mx-auto md:flex-1 relative min-h-screen">
        {/* Perfil salió de la barra inferior al bajarla a cuatro
          * pestañas, y aquí arriba es donde se busca. El botón de salir
          * no se pierde: vive dentro de Perfil, que además es donde uno
          * lo va a buscar de verdad. */}
        <header className="md:hidden flex justify-between items-center px-[18px] pt-4 pb-2.5 sticky top-0 z-30 cabecera-solida border-b border-borde">
          <Logo tamano={38} />
          <Link
            href="/perfil"
            aria-label="Mi perfil"
            className="w-10 h-10 rounded-full border border-borde-2 bg-campo flex items-center justify-center text-texto-2 anim-pulsable"
          >
            <CircleUserRound size={20} strokeWidth={1.75} />
          </Link>
        </header>

        <main className="p-[18px] pb-32 md:pb-[18px]">
          <SubidaPendientes />
          <GuardarSinCobertura diasIds={diasSinCobertura} />
          {children}
        </main>

        <InsigniaApp n={mensajesSinLeer ?? 0} />
        <BarraCliente chatSinLeer={mensajesSinLeer ?? 0} revisionSinLeer={hayRevisionSinLeer} sinDieta={soloEntreno} />
      </div>
    </div>
  );
}
