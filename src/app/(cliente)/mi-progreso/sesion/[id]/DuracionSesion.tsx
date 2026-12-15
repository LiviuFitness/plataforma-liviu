"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Pencil, Plus } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";

/**
 * La tarjeta de «minutos» de una sesión ya guardada. Los primeros días
 * se puede corregir (si se quedó el reloj corriendo): cambia la hora de
 * fin y, si las kcal eran estimadas, se recalculan en proporción.
 */
export default function DuracionSesion({
  sesionId,
  fechaInicio,
  minutos,
  editable,
  hasta,
  kcal,
}: {
  sesionId: string;
  fechaInicio: string;
  minutos: number;
  editable: boolean;
  /** «el jueves»: hasta cuándo se puede corregir */
  hasta: string;
  /** Kcal estimadas (no del reloj) para recalcularlas; null si no hay */
  kcal: number | null;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [valor, setValor] = useState(minutos);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const inicioMs = Date.parse(fechaInicio);
  const horaInicio = new Date(inicioMs).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });
  const horaFin = new Date(inicioMs + valor * 60000).toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Madrid",
  });

  async function guardar() {
    setGuardando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const { error: e } = await supabase
      .from("sesiones")
      .update({ fecha_fin: new Date(inicioMs + valor * 60000).toISOString() })
      .eq("id", sesionId);
    if (e) {
      setGuardando(false);
      setError(navigator.onLine ? "No se ha podido guardar. Inténtalo de nuevo." : "Sin conexión: prueba cuando tengas cobertura.");
      return;
    }
    /* Kcal estimadas: van con la duración. Si falla, no pasa nada. */
    if (kcal !== null && minutos > 0) {
      await supabase
        .from("sesiones")
        .update({ kcal: Math.round((kcal * valor) / minutos) })
        .eq("id", sesionId)
        .eq("kcal_reloj", false);
    }
    setGuardando(false);
    setAbierto(false);
    router.refresh();
  }

  const tarjeta = (
    <div className={`tarjeta !mb-0 !p-3 text-center relative ${abierto ? "!border-acento/60" : ""}`}>
      {editable && <Pencil size={12} className="absolute top-2 right-2 text-acento" />}
      <div className="num-grande !text-[24px] tabular-nums">{minutos}</div>
      <div className="texto-secundario">minutos</div>
    </div>
  );

  return (
    <>
      {editable ? (
        <button
          type="button"
          className="text-left cursor-pointer anim-pulsable"
          onClick={() => {
            setValor(minutos);
            setAbierto((a) => !a);
          }}
          aria-label="Corregir la duración"
        >
          {tarjeta}
        </button>
      ) : (
        tarjeta
      )}
      {editable && (
        <div className="col-span-full">
          {!abierto && (
            <div className="text-atenuado text-[12px] text-center">
              Toca los minutos para corregirlos (hasta {hasta})
            </div>
          )}
          {abierto && (
            <section className="tarjeta !p-3.5 !mb-0 anim-aparecer">
              <div className="font-bold text-[14px] mb-1">¿Cuánto entrenaste de verdad?</div>
              <div className="text-atenuado text-[12.5px] mb-3">Empezaste a las {horaInicio}.</div>
              <div className="flex items-center justify-center gap-4 mb-3">
                <button
                  type="button"
                  className="mini !w-11 !h-11"
                  onClick={() => setValor((v) => Math.max(1, v - 5))}
                  aria-label="5 minutos menos"
                >
                  <Minus size={18} />
                </button>
                <div className="text-center min-w-[110px]">
                  <div className="num-grande !text-[30px] tabular-nums">{valor}</div>
                  <div className="texto-secundario">minutos · fin {horaFin}</div>
                </div>
                <button
                  type="button"
                  className="mini !w-11 !h-11"
                  onClick={() => setValor((v) => Math.min(300, v + 5))}
                  aria-label="5 minutos más"
                >
                  <Plus size={18} />
                </button>
              </div>
              <div className="flex flex-wrap justify-center gap-1.5 mb-3">
                {[45, 60, 75, 90].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`chip ${valor === m ? "!text-acento !border-acento/60" : ""}`}
                    onClick={() => setValor(m)}
                  >
                    {m} min
                  </button>
                ))}
              </div>
              {error && <div className="banner banner-peligro mb-3">{error}</div>}
              <div className="flex gap-2">
                <button type="button" className="ghost flex-1 !py-3" onClick={() => setAbierto(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="cta flex-1 !m-0"
                  onClick={guardar}
                  disabled={guardando || valor === minutos}
                >
                  {guardando ? "Guardando…" : `Guardar ${valor} min`}
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
