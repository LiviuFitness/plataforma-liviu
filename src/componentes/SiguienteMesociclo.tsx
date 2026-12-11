"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CopyPlus } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { avisarCambio } from "@/lib/avisos";
import CreadorMesociclo from "@/componentes/CreadorMesociclo";
import type { PlantillaResumen } from "@/componentes/AsignarPlantilla";
import type { Ejercicio, RutinaUI } from "@/lib/tipos";
import { semanasDelMeso } from "@/lib/semanasMeso";

/** "Press de banca inclinado 30º con mancuernas" → "press de banca inclinado 30º" */
const corto = (s: string) => {
  const t = s.split(/\s+(?:con|en|desde|sentad[oa]|tumbad[oa]|de pie)\s+/i)[0].trim();
  return t.charAt(0).toLowerCase() + t.slice(1);
};

/** La frase del objetivo según el del cliente (el de su ficha) */
function fraseObjetivo(obj: string | null | undefined): string {
  const t = (obj ?? "").toLowerCase();
  if (t.includes("grasa")) return "Pérdida de grasa: mantener fuerza y masa muscular";
  if (t.includes("recomp")) return "Recomposición: ganar fuerza mientras baja la grasa";
  if (t.includes("ganancia") || t.includes("masa") || t.includes("volumen")) return "Ganancia muscular: subir cargas y volumen";
  return obj?.trim() ? `${obj.trim()}: seguir progresando` : "Seguir progresando";
}

/**
 * Propuesta de objetivo para el siguiente mesociclo, con lo que ya hay en
 * la app: el objetivo del cliente, sus días y los ejercicios que no han
 * mejorado en sus últimas 3 sesiones (fuerza estimada, Epley) respecto a
 * su mejor marca anterior del mesociclo.
 */
export function proponerObjetivo(
  objCliente: string | null | undefined,
  diasOblig: number,
  sesiones: { fecha_inicio: string; series_realizadas: { ejercicio_id: string | null; kg: number | null; reps: number | null; completada: boolean; tipo: string }[] }[],
  nombres: Map<string, string>
): string {
  const porEj = new Map<string, number[]>();
  for (const s of [...sesiones].sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio))) {
    const mejor = new Map<string, number>();
    for (const x of s.series_realizadas ?? []) {
      if (!x.ejercicio_id || !x.completada || x.tipo === "calentamiento" || !x.kg || !x.reps) continue;
      const e1 = Number(x.kg) * (1 + Number(x.reps) / 30);
      mejor.set(x.ejercicio_id, Math.max(mejor.get(x.ejercicio_id) ?? 0, e1));
    }
    for (const [ej, v] of mejor) porEj.set(ej, [...(porEj.get(ej) ?? []), v]);
  }
  const estancados = [...porEj]
    .filter(([ej, v]) => nombres.has(ej) && v.length >= 4 && Math.max(...v.slice(-3)) <= Math.max(...v.slice(0, -3)))
    .map(([ej]) => corto(nombres.get(ej)!))
    .slice(0, 3);
  const base = `${fraseObjetivo(objCliente)} en ${diasOblig} ${diasOblig === 1 ? "día" : "días"}.`;
  return estancados.length
    ? `${base} Rotar lo que se estancó (${estancados.join(", ")}) y subir cargas en el resto.`
    : `${base} Subir cargas con la misma pauta.`;
}


/**
 * La tarjeta «Nuevo mesociclo» de la ficha: abre el creador (como la
 * plantilla MESOCICLO de su Excel) y, si ya hay uno preparado que espera
 * a que termine el actual, deja empezarlo ya, rehacerlo o borrarlo.
 * El mesociclo anterior queda guardado en su historial.
 */
export default function SiguienteMesociclo({
  rutina,
  clienteId,
  nombreCliente,
  biblioteca,
  excluidos,
  plantillas,
  preparado,
  onConIA,
  objetivoCliente,
}: {
  rutina: RutinaUI;
  clienteId: string;
  nombreCliente?: string;
  /** El objetivo de su ficha ("Pérdida de grasa"…), para la propuesta */
  objetivoCliente?: string | null;
  biblioteca: Ejercicio[];
  excluidos: string[];
  plantillas: PlantillaResumen[];
  /** Mesociclo ya preparado que espera a que termine este */
  preparado: { id: string; nombre: string } | null;
  onConIA: () => void;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [propuesta, setPropuesta] = useState("");
  const [creando, setCreando] = useState(false);

  const total = semanasDelMeso(rutina.dias.map((d) => d.semana));
  const alFinal = rutina.semana_actual >= total - 1;

  function empezar() {
    setAbierto(true);
    /* La propuesta de objetivo: con sus sesiones de este mesociclo */
    const nombres = new Map(rutina.dias.flatMap((d) => d.ejercicios.map((e) => [e.ejercicio_id, e.nombre] as const)));
    const primera = Math.min(...rutina.dias.map((d) => d.semana));
    const oblig = rutina.dias.filter((x) => x.semana === primera && !x.opcional).length;
    void crearClienteNavegador()
      .from("sesiones")
      .select("fecha_inicio, series_realizadas ( ejercicio_id, kg, reps, completada, tipo )")
      .in("dia_id", rutina.dias.map((x) => x.id))
      .then(({ data }) => setPropuesta(proponerObjetivo(objetivoCliente, oblig, (data ?? []) as unknown as Parameters<typeof proponerObjetivo>[2], nombres)));
  }

  async function empezarYa() {
    if (!preparado) return;
    setCreando(true);
    const supabase = crearClienteNavegador();
    const { error: e1 } = await supabase.from("rutinas").update({ activa: false }).eq("id", rutina.id);
    const { error: e2 } = e1
      ? { error: e1 }
      : await supabase.from("rutinas").update({ activa: true, empieza_tras: null }).eq("id", preparado.id);
    if (e2) await supabase.from("rutinas").update({ activa: true }).eq("id", rutina.id);
    else avisarCambio(clienteId, "rutina");
    setCreando(false);
    router.refresh();
  }

  async function descartar() {
    if (!preparado || !confirm(`¿Borrar «${preparado.nombre}»? Todavía no ha empezado.`)) return;
    setCreando(true);
    await crearClienteNavegador().from("rutinas").delete().eq("id", preparado.id);
    setCreando(false);
    router.refresh();
  }

  return (
    <>
      {preparado ? (
        <div className="w-full rounded-[12px] px-3.5 py-3 mb-3 border bg-verde/10 border-verde/40">
          <div className="flex items-center gap-3">
            <CalendarClock size={18} className="text-verde shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block text-[14px] font-semibold break-words">{preparado.nombre} preparado</span>
              <span className="block text-atenuado text-[12px]">
                Empieza solo al terminar su semana {total} · va por la {rutina.semana_actual}
              </span>
            </span>
          </div>
          <div className="flex gap-2 mt-2.5">
            <button className="chip flex-1 justify-center" onClick={() => void empezarYa()} disabled={creando}>
              Empezar ya
            </button>
            <button className="chip flex-1 justify-center" onClick={empezar} disabled={creando}>
              Rehacer
            </button>
            <button className="chip justify-center !text-peligro" onClick={() => void descartar()} disabled={creando}>
              Borrar
            </button>
          </div>
        </div>
      ) : (
        <button
          className={`w-full flex items-center gap-3 rounded-[12px] px-3.5 py-3 mb-3 text-left cursor-pointer anim-pulsable border ${
            alFinal ? "bg-morado/10 border-morado/50" : "bg-panel border-borde"
          }`}
          onClick={empezar}
        >
          <CalendarClock size={18} className={alFinal ? "text-morado shrink-0" : "text-atenuado shrink-0"} />
          <span className="flex-1 min-w-0">
            <span className="block text-[14px] font-semibold">Nuevo mesociclo</span>
            <span className="block text-atenuado text-[12px]">
              Va por la semana {rutina.semana_actual} de {total}
              {alFinal ? " · toca preparar el siguiente" : ""}
            </span>
          </span>
          <CopyPlus size={16} className="text-acento shrink-0" />
        </button>
      )}

      {abierto && (
        <CreadorMesociclo
          clienteId={clienteId}
          nombreCliente={nombreCliente ?? ""}
          rutina={rutina}
          biblioteca={biblioteca}
          excluidos={excluidos}
          plantillas={plantillas}
          preparadoId={preparado?.id ?? null}
          objetivoInicial={propuesta}
          onConIA={onConIA}
          onCerrar={() => setAbierto(false)}
        />
      )}
    </>
  );
}
