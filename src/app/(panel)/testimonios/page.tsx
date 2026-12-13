import { crearClienteServidor } from "@/lib/supabase/servidor";
import SeccionesPanel from "@/componentes/SeccionesPanel";
import { contadoresPanel } from "@/lib/contadoresPanel";
import ListaTestimonios, { type Testimonio } from "./ListaTestimonios";

export const dynamic = "force-dynamic";

/** Opiniones que dejan los clientes al terminar un buen meso. */
export default async function PaginaTestimonios() {
  const supabase = await crearClienteServidor();
  const [{ data, error }, contadores] = await Promise.all([
    supabase
      .from("testimonios")
      .select("id, cliente_id, estrellas, texto, permiso_publicar, resumen, visto_en, creado_en, profiles ( nombre, avatar_url )")
      .order("creado_en", { ascending: false })
      .limit(200),
    contadoresPanel(supabase),
  ]);

  /* Al abrir la pantalla quedan vistas (deja de salir el aviso en Hoy) */
  const sinVer = (data ?? []).filter((t) => !t.visto_en).map((t) => t.id as string);
  if (sinVer.length) await supabase.from("testimonios").update({ visto_en: new Date().toISOString() }).in("id", sinVer);

  const lista: Testimonio[] = (data ?? []).map((t) => {
    const p = (Array.isArray(t.profiles) ? t.profiles[0] : t.profiles) as { nombre?: string; avatar_url?: string | null } | null;
    return {
      id: t.id as string,
      clienteId: t.cliente_id as string,
      nombre: p?.nombre ?? "Cliente",
      foto: p?.avatar_url ?? null,
      estrellas: Number(t.estrellas),
      texto: (t.texto as string) ?? "",
      permiso: !!t.permiso_publicar,
      resumen: (t.resumen as string) ?? "",
      nuevo: sinVer.includes(t.id as string),
      fecha: (t.creado_en as string).slice(0, 10),
    };
  });

  return (
    <>
      <SeccionesPanel grupo="personas" contadores={contadores} />
      <h1 className="h1 !mb-0">Testimonios</h1>
      <div className="sub mb-4">Lo que opinan tus clientes al terminar un buen meso</div>
      {error ? (
        <div className="superficie px-4 py-3.5 text-[13px] text-texto-2 leading-relaxed">
          Falta un paso para activarlos: pegar en Supabase el SQL <b>20261214100000_testimonios.sql</b>.
        </div>
      ) : (
        <ListaTestimonios testimonios={lista} />
      )}
    </>
  );
}
