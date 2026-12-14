import Link from "next/link";
import { ChevronRight, ListPlus } from "lucide-react";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import { desdeParaCompletar, delCuando, ejerciciosQueFaltan } from "@/lib/completarSesion";

/**
 * Arriba en Inicio: si en los últimos 3 días guardó un entreno sin hacer
 * algún ejercicio («Terminar antes de tiempo»), puede completarlo. Lo que
 * haga se suma a esa misma sesión.
 */
export default async function TarjetaCompletarSesion({ clienteId }: { clienteId: string }) {
  const supabase = await crearClienteServidor();
  const desde = desdeParaCompletar();
  const { data } = await supabase
    .from("sesiones")
    .select(
      `id, dia_id, fecha_inicio,
       series_realizadas ( rutina_ejercicio_id, completada ),
       rutina_dias ( nombre, rutina_ejercicios ( id ) )`
    )
    .eq("cliente_id", clienteId)
    .gte("fecha_inicio", desde)
    .order("fecha_inicio", { ascending: false })
    .limit(6);

  for (const s of data ?? []) {
    const dia = s.rutina_dias as unknown as { nombre: string; rutina_ejercicios: { id: string }[] } | null;
    if (!dia || !s.dia_id) continue;
    const faltan = ejerciciosQueFaltan(
      (dia.rutina_ejercicios ?? []).map((e) => e.id),
      (s.series_realizadas ?? []) as { rutina_ejercicio_id: string | null; completada: boolean }[]
    );
    if (faltan.length === 0) continue;
    return (
      <Link
        href={`/sesion/${s.dia_id}?completar=${s.id}`}
        className="tarjeta tarjeta-acento !mb-3 flex items-center gap-3 anim-pulsable"
      >
        <ListPlus size={20} className="text-acento shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-bold text-[14.5px] leading-tight break-words">
            Te {faltan.length === 1 ? "faltó 1 ejercicio" : `faltaron ${faltan.length} ejercicios`} de {dia.nombre}
          </div>
          <div className="text-atenuado text-[12.5px] leading-snug">
            Del entreno {delCuando(s.fecha_inicio as string)}. Complétalos y se suman a esa sesión.
          </div>
        </div>
        <ChevronRight size={16} className="text-atenuado shrink-0" />
      </Link>
    );
  }
  return null;
}
