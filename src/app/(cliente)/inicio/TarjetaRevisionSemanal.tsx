import Link from "next/link";
import { Check, ClipboardCheck } from "lucide-react";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import { semanaDeRevision } from "@/lib/revision";

/**
 * Sábado, domingo y (último día, con retraso) lunes, arriba en Inicio: su revisión semanal. El cuestionario
 * vive en Mi progreso y desde Inicio no se veía; este botón lo abre ya
 * desplegado (/mi-progreso?revision=1). Si ya la ha enviado, queda una
 * línea pequeña para verla. El resto de la semana no sale.
 */
export default async function TarjetaRevisionSemanal({ clienteId }: { clienteId: string }) {
  /* El día en España: el servidor va en UTC */
  const ahora = new Date();
  const hoy = ahora.toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const diaSemana = new Date(`${hoy}T12:00:00Z`).getUTCDay(); // 0 domingo, 6 sábado
  if (diaSemana !== 0 && diaSemana !== 6 && diaSemana !== 1) return null;

  /* El lunes todavía es la de la semana pasada */
  const semana = semanaDeRevision(hoy);
  const supabase = await crearClienteServidor();
  const [{ count: preguntas }, { count: respuestas }] = await Promise.all([
    supabase.from("preguntas_revision").select("id", { count: "exact", head: true }),
    supabase
      .from("respuestas_revision")
      .select("pregunta_id", { count: "exact", head: true })
      .eq("cliente_id", clienteId)
      .eq("semana", semana),
  ]);
  if (!preguntas) return null;

  if ((respuestas ?? 0) > 0) {
    return (
      <Link
        href="/mi-progreso?revision=1"
        className="flex items-center gap-3 rounded-2xl border border-verde/35 bg-verde/10 px-4 py-3 mb-3 anim-pulsable"
      >
        <span className="w-8 h-8 rounded-full bg-verde/20 grid place-items-center shrink-0">
          <Check size={16} className="text-verde" strokeWidth={3} />
        </span>
        <span className="flex-1 text-[13.5px] leading-snug">
          <b className="text-white">Revisión enviada.</b>
          <span className="text-atenuado"> Tu entrenador la mira y te dice algo esta semana.</span>
        </span>
        <span className="text-atenuado text-[12.5px] shrink-0">Ver</span>
      </Link>
    );
  }

  const domingo = diaSemana === 0;
  const lunes = diaSemana === 1;
  return (
    <section className="tarjeta tarjeta-verde !mb-3 !p-4 anim-entrada-1">
      <div className="flex items-start gap-3.5">
        <span className="w-11 h-11 rounded-xl grid place-items-center shrink-0 bg-verde/15">
          <ClipboardCheck size={22} className="text-verde" />
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-verde text-[11.5px] font-bold tracking-[0.08em] uppercase">
            {lunes ? "Último día · lunes" : domingo ? "Hoy toca · domingo" : "Ya puedes · sábado"}
          </div>
          <div className="font-bold text-[18px] leading-tight mt-0.5">Tu revisión semanal</div>
          <div className="text-atenuado text-[13px] leading-snug mt-1">
            Cuéntale a tu entrenador cómo ha ido tu semana. Son unos 3 minutos.
          </div>
        </div>
      </div>
      <Link
        href="/mi-progreso?revision=1"
        className="cta anim-pulsable !mb-0 !mt-3.5 block text-center !bg-verde !text-fondo !border-verde"
      >
        Rellenar mi revisión →
      </Link>
      <div className="text-atenuado text-[12px] text-center mt-2">
        {lunes
          ? "Tienes hasta esta noche a las 23:59"
          : domingo
            ? "Si hoy no te da tiempo, tienes hasta mañana lunes a las 23:59"
            : "Abierta hasta el lunes a las 23:59"}
      </div>
    </section>
  );
}
