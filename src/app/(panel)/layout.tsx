import { redirect } from "next/navigation";
import SubidaPendientes from "@/componentes/SubidaPendientes";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import { Logo } from "@/componentes/ui";
import BarraInferior from "@/componentes/BarraInferior";
import BotonSalir from "@/componentes/BotonSalir";
import InsigniaApp from "@/componentes/InsigniaApp";
import { hoyMadrid } from "@/lib/revisionCliente";

/**
 * Armazón del panel de entrenador. Comprueba el rol en servidor:
 * los clientes verán su app en la Fase 2.
 */
export default async function LayoutPanel({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await crearClienteServidor();
  const user = await obtenerUsuario();

  if (!user) redirect("/login");

  /* Las tres consultas a la vez: antes iban una detrás de otra y cada
   * una era un viaje más a la base de datos en cada pantalla */
  const [{ data: perfil }, { data: ultimos }, { count: revisionesHoy }] = await Promise.all([
    supabase.from("profiles").select("rol, nombre").eq("id", user.id).maybeSingle(),
    /* Clientes cuyo último mensaje es suyo: esperan tu respuesta */
    supabase
      .from("mensajes")
      .select("cliente_id, remitente")
      .order("creado_en", { ascending: false })
      .limit(400),
    /* Revisiones que tocan hoy o van atrasadas: el número de su pestaña */
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("rol", "cliente")
      .eq("estado", "activo")
      .lte("proxima_revision", hoyMadrid(new Date().getTime())),
  ]);

  // Los clientes tienen su propia app en /inicio
  if (perfil?.rol !== "entrenador") redirect("/inicio");

  const vistos = new Set<string>();
  let esperando = 0;
  for (const m of ultimos ?? []) {
    if (vistos.has(m.cliente_id as string)) continue;
    vistos.add(m.cliente_id as string);
    if (m.remitente === "cliente") esperando++;
  }

  return (
    /* La barra del panel es más baja que la del cliente (68 px frente a
     * 89): se redefine aquí para que el chat, que comparte componente,
     * se coloque justo encima en las dos vistas. */
    <div
      className="max-w-[480px] md:max-w-[760px] w-full mx-auto relative min-h-screen"
      style={{ "--alto-barra-inferior": "68px" } as React.CSSProperties}
    >
      <header className="flex justify-between items-center px-[18px] pt-4 pb-2.5 sticky top-0 z-30 cabecera-solida border-b border-borde">
        <div>
          <Logo tamano={38} />
          <div className="text-[10px] tracking-[2.5px] uppercase text-atenuado mt-0.5">
            Panel de entrenador
          </div>
        </div>
        <BotonSalir />
      </header>

      <main className="p-[18px] pb-24">
        <SubidaPendientes />
        {children}
      </main>

      <InsigniaApp n={esperando} />
      <BarraInferior esperando={esperando} revisiones={revisionesHoy ?? 0} />
    </div>
  );
}
