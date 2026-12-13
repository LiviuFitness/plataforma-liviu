"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Scale, AlertCircle } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { fechaCorta, IconoTarjeta } from "@/componentes/ui";
import GraficaPeso from "@/componentes/GraficaPeso";
import { aNumero } from "@/lib/rutinas";
import { useCountUp } from "@/lib/useCountUp";
import FotosProgreso from "@/componentes/FotosProgreso";
import PanelMedidas from "@/componentes/PanelMedidas";
import HistorialProgreso from "@/componentes/HistorialProgreso";
import MapaMuscular from "@/componentes/MapaMuscular";
import GridLogros from "@/componentes/GridLogros";
import HabitosSemana from "@/componentes/HabitosSemana";
import ConstanciaEntrenos from "@/componentes/ConstanciaEntrenos";
import ComparadorFotos from "@/componentes/ComparadorFotos";
import CuestionarioSemanal from "./CuestionarioSemanal";
import type { PreguntaSemanal } from "@/lib/revisionSemanal";
import type { SemanaRevision } from "@/lib/revision";
import type { PR, PuntoProgresion, SesionHistorial } from "@/lib/progresoEntreno";
import type { VolumenMuscular } from "@/lib/musculos";
import type {
  EntradaFotosProgreso,
  Habito,
  HabitoRegistro,
  Medida,
  RespuestaRevision,
  RevisionKcal,
} from "@/lib/tipos";

/** Progreso del cliente: registra su peso, ve PRs e historial. */
/* El peso y las medidas responden a "cómo voy"; los récords y el
 * historial a "qué he hecho". Son dos visitas distintas a la pantalla. */
const PESTANAS = [
  ["cuerpo", "Cuerpo"],
  ["entrenos", "Entrenos"],
] as const;

type Pestana = (typeof PESTANAS)[number][0];

export default function MiProgreso({
  clienteId,
  medidas,
  prs,
  historial,
  semanaActual,
  progresiones,
  entradasFotos,
  volumenMuscular,
  logrosDesbloqueados,
  revisiones,
  preguntas,
  rotativasIds = [],
  respuestasSemana,
  semanaActualISO,
  habitos,
  registrosHabitos,
  constancia,
}: {
  clienteId: string;
  medidas: Medida[];
  prs: PR[];
  historial: SesionHistorial[];
  semanaActual: SemanaRevision | null;
  progresiones: Record<string, PuntoProgresion[]>;
  entradasFotos: EntradaFotosProgreso[];
  volumenMuscular: VolumenMuscular[];
  logrosDesbloqueados: string[];
  revisiones: RevisionKcal[];
  preguntas: PreguntaSemanal[];
  rotativasIds?: string[];
  respuestasSemana: RespuestaRevision[];
  semanaActualISO: string;
  habitos: Habito[];
  registrosHabitos: HabitoRegistro[];
  constancia: { diasEntrenados: string[]; hoyISO: string; objetivo: number };
}) {
  const router = useRouter();
  const [pestana, setPestana] = useState<Pestana>("cuerpo");
  const [peso, setPeso] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const pesos = medidas.filter((m) => m.peso !== null).map((m) => Number(m.peso));
  const pesoAnimado = useCountUp(pesos[pesos.length - 1] ?? 0, 1);

  // El cliente ve el historial de ajustes de kcal sin que Liviu tenga que
  // avisarle a mano — al entrar a esta pantalla se marca como visto (mismo
  // patrón que marcar_chat_visto).
  useEffect(() => {
    if (revisiones.length === 0) return;
    (async () => {
      const supabase = crearClienteNavegador();
      await supabase.rpc("marcar_revisiones_vistas");
    })();
    // Solo al montar: no hace falta repetirlo si `revisiones` cambia por otra razón.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function guardarPeso() {
    const valor = aNumero(peso);
    if (!valor || valor < 25 || valor > 350) {
      setError("Escribe un peso válido en kg (por ejemplo 78,4).");
      return;
    }
    setGuardando(true);
    setError("");
    const supabase = crearClienteNavegador();
    // Vía RPC en vez de insert directo: así pesarse dos veces el mismo
    // día actualiza la fila de hoy en lugar de crear otra (que duplicaba
    // el día en la media semanal de `lib/revision.ts`).
    const { error } = await supabase.rpc("guardar_medidas", {
      p_cliente_id: clienteId,
      p_peso: valor,
    });
    setGuardando(false);
    if (error) {
      setError("No se pudo guardar. Inténtalo de nuevo.");
      return;
    }
    setPeso("");
    router.refresh();
  }

  async function borrarSesion(id: string) {
    if (
      !confirm(
        "¿Borrar esta sesión? Desaparecerá de tu historial, racha y récords. Útil si la empezaste por error."
      )
    )
      return;
    const supabase = crearClienteNavegador();
    await supabase.from("sesiones").delete().eq("id", id);
    router.refresh();
  }

  return (
    <>
      <h1 className="h1">Mi progreso</h1>
      <div className="sub mb-4">Cada semana cuenta</div>

      <CuestionarioSemanal
        clienteId={clienteId}
        preguntas={preguntas}
        rotativasIds={rotativasIds}
        respuestasSemana={respuestasSemana}
        semanaActualISO={semanaActualISO}
      />

      {/* Dos pestañas, no nueve tarjetas seguidas. Antes había que pasar
       * por el cuestionario, el peso, las medidas, las fotos, el mapa
       * muscular y los logros para llegar al historial: la pantalla
       * respondía a tres preguntas distintas ("cómo voy", "qué he hecho"
       * y "cómo estoy") apiladas en un scroll único. Mismo componente de
       * pestañas que la ficha del entrenador, para no inventar otro. */}
      <nav className="tabs-texto my-4">
        {PESTANAS.map(([clave, etiqueta]) => (
          <button
            key={clave}
            className={pestana === clave ? "tab-texto tab-texto-activa" : "tab-texto"}
            onClick={() => setPestana(clave)}
          >
            {etiqueta}
          </button>
        ))}
      </nav>

      {pestana === "cuerpo" && (
        <>
      <section className="tarjeta tarjeta-turquesa">
        <div className="flex items-center gap-3.5 mb-1">
          <IconoTarjeta Icono={Scale} color="var(--color-turquesa)" />
          <div className="flex-1 min-w-0">
            <div className="titulo-tarjeta !mb-0.5">PESO</div>
            {pesos.length >= 1 ? (
              <div className="flex items-baseline gap-1.5">
                <span
                  className="num-grande !text-[26px]"
                  style={{ color: "var(--color-turquesa)" }}
                >
                  {pesoAnimado.toFixed(1).replace(".", ",")}
                </span>
                <span className="text-atenuado text-[13px]">kg</span>
              </div>
            ) : (
              <div className="text-atenuado text-[13.5px]">Sin registrar todavía</div>
            )}
          </div>
          {pesos.length >= 2 && (
            <span className="texto-secundario shrink-0">Inicio {String(pesos[0]).replace(".", ",")} kg</span>
          )}
        </div>
        <div className="mt-2 mb-3">
          <GraficaPeso
            medidas={medidas
              .filter((m) => m.peso !== null)
              .map((m) => ({ fecha: m.fecha, peso: Number(m.peso) }))}
          />
        </div>
        <div className="flex gap-2">
          <input
            className="input !mb-0 flex-1"
            inputMode="decimal"
            placeholder="Tu peso de hoy (kg)"
            value={peso}
            onChange={(e) => setPeso(e.target.value)}
          />
          <button
            className="cta cta-mini !mb-0"
            onClick={guardarPeso}
            disabled={guardando || peso.trim() === ""}
          >
            {guardando ? "…" : "Guardar"}
          </button>
        </div>
        {error && (
          <div className="text-peligro text-[13.5px] mt-2 flex items-start gap-1.5"><AlertCircle size={14} className="shrink-0 mt-[3px]" /><span className="min-w-0">{error}</span></div>
        )}
        <p className="text-atenuado text-[12px] mt-2">
          Pésate siempre en las mismas condiciones (por la mañana, en ayunas).
        </p>
      </section>

      {semanaActual && semanaActual.variacionPct !== null && (
        <section
          className={`tarjeta ${semanaActual.variacionPct < 0 ? "tarjeta-turquesa" : semanaActual.variacionPct > 0 ? "tarjeta-dorado" : ""}`}
        >
          <div className="titulo-tarjeta">ESTA SEMANA</div>
          <div className="text-[14px] text-texto-2">
            Media de peso{" "}
            <b className="text-white">{semanaActual.mediaPeso.toFixed(1).replace(".", ",")} kg</b>
            {" · "}
            <span
              className={
                semanaActual.variacionPct < 0
                  ? "text-turquesa"
                  : semanaActual.variacionPct > 0
                    ? "text-dorado"
                    : "text-atenuado"
              }
            >
              {semanaActual.variacionPct > 0 ? "+" : ""}
              {semanaActual.variacionPct.toFixed(2).replace(".", ",")} % respecto a la semana pasada
            </span>
          </div>
        </section>
      )}

      <HabitosSemana habitos={habitos} registros={registrosHabitos} />

      {revisiones.length > 0 && (
        <section className="tarjeta">
          <div className="titulo-tarjeta">REVISIONES</div>
          {revisiones.map((r) => (
            <div key={r.id} className="border-b border-borde last:border-0 py-2">
              <div className="text-[13.5px]">
                Ajuste de dieta: {r.kcal_anterior} → <b>{r.kcal_nuevo} kcal</b>{" "}
                <span className={r.delta < 0 ? "text-turquesa" : "text-dorado"}>
                  ({r.delta > 0 ? "+" : ""}
                  {r.delta} kcal/día)
                </span>
              </div>
              <div className="text-atenuado text-[12px] mt-0.5">
                {fechaCorta(r.creado_en.slice(0, 10))}
                {r.motivo ? ` · ${r.motivo}` : ""}
              </div>
            </div>
          ))}
        </section>
      )}

      <PanelMedidas clienteId={clienteId} medidas={medidas} />

      <ComparadorFotos entradas={entradasFotos} medidas={medidas} />

      <FotosProgreso clienteId={clienteId} entradasIniciales={entradasFotos} />

        </>
      )}

      {pestana === "entrenos" && (
        <>
      <ConstanciaEntrenos {...constancia} />
      <HistorialProgreso
        prs={prs}
        progresiones={progresiones}
        historial={historial}
        onBorrarSesion={borrarSesion}
        enlaceSesion={(id) => `/mi-progreso/sesion/${id}`}
      />
      <MapaMuscular volumen={volumenMuscular} />

      <GridLogros desbloqueados={logrosDesbloqueados} />

        </>
      )}

    </>
  );
}
