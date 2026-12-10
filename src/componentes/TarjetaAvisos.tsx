"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AlertCircle, Check, X } from "lucide-react";
import { activarAvisos, appInstalada, esAndroid, esIOS, estadoAvisos, type EstadoAvisos } from "@/lib/avisosNavegador";

/**
 * «🔔 Activa tus avisos» en el Inicio del cliente, hasta que tenga los
 * avisos activados en algún móvil. Con los pasos de su sistema: en
 * iPhone solo funcionan con la app en la pantalla de inicio, así que
 * desde Safari se explica cómo añadirla en vez de pedir un permiso que
 * no llegaría.
 */

type Plataforma = "ios-safari" | "ios-app" | "android" | "otro";

const PASOS: Record<Plataforma, string[][]> = {
  "ios-safari": [
    ["Pulsa ", "Compartir", " ⬆️ abajo en Safari"],
    ["", "Añadir a pantalla de inicio", ""],
    ["Ábrela desde el icono y pulsa ", "Activar", ""],
  ],
  "ios-app": [
    ["", "App en tu pantalla de inicio", " ✓"],
    ["Pulsa ", "Activar avisos", " aquí abajo"],
    ["Toca ", "Permitir", ""],
  ],
  android: [
    ["Pulsa ", "Activar avisos", " aquí abajo"],
    ["Toca ", "Permitir", " cuando te lo pida"],
    ["", "¡Listo!", " Te llegan como un WhatsApp"],
  ],
  otro: [
    ["Pulsa ", "Activar avisos", ""],
    ["Toca ", "Permitir", ""],
    ["", "¡Listo!", ""],
  ],
};

function leerPlataforma(): Plataforma {
  return esIOS() ? (appInstalada() ? "ios-app" : "ios-safari") : esAndroid() ? "android" : "otro";
}
const nada = () => () => {};

export default function TarjetaAvisos({ usuarioId, entrenador = false }: { usuarioId: string; entrenador?: boolean }) {
  const plataforma = useSyncExternalStore(nada, leerPlataforma, () => null);
  const [estado, setEstado] = useState<EstadoAvisos>("cargando");
  const [paso, setPaso] = useState(0);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState("");
  const [viendo, setViendo] = useState(false);

  useEffect(() => {
    estadoAvisos().then(setEstado, () => setEstado("no-soportado"));
  }, []);

  /* Los pasos se van encendiendo uno tras otro, como en un vídeo */
  useEffect(() => {
    const t = setInterval(() => setPaso((p) => (p + 1) % 3), 1600);
    return () => clearInterval(t);
  }, []);

  if (!plataforma || estado === "cargando" || estado === "activo" || estado === "no-soportado") return null;

  const iphoneSafari = plataforma === "ios-safari";
  const video = `/instalar/${plataforma === "android" ? "android" : "iphone"}`;

  async function activar() {
    if (iphoneSafari) {
      setViendo(true);
      return;
    }
    setTrabajando(true);
    setError("");
    try {
      const nuevo = await activarAvisos(usuarioId);
      setEstado(nuevo);
      if (nuevo === "apagado") setError("Hace falta que pulses «Permitir». Vuelve a intentarlo.");
    } catch {
      setError("No se pudieron activar. Inténtalo de nuevo.");
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <>
      <section className="tarjeta tarjeta-acento anim-entrada-1 !mb-3" style={{ background: "linear-gradient(135deg, rgba(41,171,226,.16), rgba(41,171,226,.04))" }}>
        <div className="font-bold text-[17px] leading-tight">🔔 Activa tus avisos</div>
        <div className="text-texto-2 text-[13.5px] leading-snug mt-1 mb-3">
          {entrenador
            ? "Así te llega cuándo un cliente acaba el meso, quién renueva hoy, los mensajes y los entrenos terminados. Hazlo en tu móvil: son 20 segundos."
            : "Así te llegan los mensajes de Liviu, los recordatorios de entrenar y cuando revise tu entreno. Son 20 segundos."}
        </div>

        {estado === "bloqueado" ? (
          <div className="text-[13.5px] text-texto-2 leading-snug">
            Los tienes bloqueados para LivFit. Actívalos en los <b>Ajustes</b> del móvil › <b>Notificaciones</b> ›{" "}
            <b>LivFit</b> y vuelve aquí.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-1.5 mb-3">
              {PASOS[plataforma].map(([antes, fuerte, despues], k) => (
                <div
                  key={k}
                  className={`rounded-xl border px-1.5 py-2 text-center text-[11.5px] leading-[1.3] text-texto-2 transition-colors ${
                    k === paso ? "border-acento bg-acento/[0.12]" : "border-borde-2 bg-black/20"
                  }`}
                >
                  <div className="w-[22px] h-[22px] rounded-full bg-acento text-fondo font-extrabold text-[12px] flex items-center justify-center mx-auto mb-1.5">
                    {k + 1}
                  </div>
                  {antes}
                  <b className="text-texto">{fuerte}</b>
                  {despues}
                </div>
              ))}
            </div>
            <button className="cta !mb-0" onClick={activar} disabled={trabajando}>
              {trabajando ? "Activando…" : iphoneSafari ? "Ver cómo activarlos" : "Activar avisos"}
            </button>
            {error && (
              <div className="text-peligro text-[13px] mt-2 flex items-start gap-1.5">
                <AlertCircle size={14} className="shrink-0 mt-[3px]" />
                <span className="min-w-0">{error}</span>
              </div>
            )}
            <div className="text-atenuado text-[12px] text-center mt-2 leading-snug">
              {iphoneSafari ? "En iPhone solo funcionan con la app en la pantalla de inicio. " : ""}
              <button type="button" className="underline underline-offset-2 cursor-pointer" onClick={() => setViendo(true)}>
                Ver el vídeo de los pasos
              </button>
            </div>
          </>
        )}
      </section>

      {viendo && (
        <div
          className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center p-4 anim-fondo-aparece"
          style={{ paddingTop: "calc(env(safe-area-inset-top) + 16px)", paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
        >
          <button
            type="button"
            className="absolute right-4 mini"
            style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
            onClick={() => setViendo(false)}
            aria-label="Cerrar el vídeo"
          >
            <X size={18} />
          </button>
          <video
            src={`${video}.mp4`}
            poster={`${video}.jpg`}
            autoPlay
            muted
            loop
            playsInline
            controls
            className="max-h-[calc(100dvh-190px)] max-w-full rounded-[14px]"
          />
          <div className="text-texto-2 text-[13px] text-center mt-3 max-w-[340px] leading-snug">
            {plataforma === "android"
              ? "Cuando la tengas, ábrela desde el icono y pulsa «Activar avisos»."
              : "Después ábrela desde el icono nuevo: allí te saldrá esta tarjeta con el botón «Activar avisos»."}
          </div>
          <button type="button" className="cta !mb-0 !mt-3 !w-auto px-6 flex items-center gap-1.5" onClick={() => setViendo(false)}>
            <Check size={16} /> Entendido
          </button>
        </div>
      )}
    </>
  );
}
