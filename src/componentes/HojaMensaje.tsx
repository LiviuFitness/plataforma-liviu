"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, MessageCircle, X } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { avisarMensaje } from "@/lib/avisos";
import { enlaceWhatsApp, verTelefono } from "@/lib/telefono";
import {
  CUANDO_SALE,
  rellenar,
  type DatosMensaje,
  type MensajeGuardado,
} from "@/lib/mensajesGuardados";

export type ComoEnviado = "whatsapp" | "chat";

/** Logo de WhatsApp (lucide no lo trae) */
function LogoWhatsApp({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3Z" />
    </svg>
  );
}

/**
 * Mensaje guardado a un cliente: eliges la plantilla (sale marcada la que
 * le toca), sale ya con su nombre y sus datos, lo retocas si quieres y lo
 * mandas por WhatsApp (se abre con el texto puesto y eliges el contacto),
 * por el chat de la app o lo copias.
 */
export default function HojaMensaje({
  clienteId,
  datos,
  mensajes,
  sugerido,
  motivo,
  onCerrar,
  onEnviado,
}: {
  clienteId: string;
  datos: DatosMensaje;
  mensajes: MensajeGuardado[];
  /** id del mensaje que le toca (sale marcado); null = ninguno */
  sugerido: string | null;
  /** Por qué se propone ese (lo que dice la tarea de Hoy) */
  motivo?: string;
  onCerrar: () => void;
  onEnviado?: (como: ComoEnviado) => void;
}) {
  const pila = datos.nombre.split(" ")[0];
  const [elegido, setElegido] = useState<string | null>(sugerido);
  const inicial = (id: string | null) => {
    const m = mensajes.find((x) => x.id === id);
    return m ? rellenar(m.texto, datos) : { texto: "", faltan: [] as string[] };
  };
  const [texto, setTexto] = useState(() => inicial(sugerido).texto);
  const [faltan, setFaltan] = useState(() => inicial(sugerido).faltan);
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState<"chat" | "copiado" | null>(null);
  const [error, setError] = useState("");
  /* Su móvil, si lo tiene guardado: WhatsApp abre su chat directamente */
  const [telefono, setTelefono] = useState<string | null>(null);
  useEffect(() => {
    crearClienteNavegador()
      .from("profiles")
      .select("telefono")
      .eq("id", clienteId)
      .single()
      .then(({ data, error: e }) => {
        if (!e) setTelefono((data as { telefono: string | null } | null)?.telefono ?? null);
      });
  }, [clienteId]);

  function elegir(id: string) {
    const r = inicial(id);
    setElegido(id);
    setTexto(r.texto);
    setFaltan(r.faltan);
    setError("");
  }

  /* Lo que falta y sigue sin escribirse a mano */
  const pendientes = faltan.filter((h) => texto.includes(`{${h}}`));
  const vacio = !texto.trim();

  async function porChat() {
    if (vacio) return;
    setEnviando(true);
    setError("");
    const { error: e } = await crearClienteNavegador()
      .from("mensajes")
      .insert({ cliente_id: clienteId, remitente: "entrenador", texto: texto.trim() });
    setEnviando(false);
    if (e) {
      setError("No se ha podido enviar. Revisa la conexión y vuelve a probar.");
      return;
    }
    avisarMensaje([clienteId]);
    setHecho("chat");
    onEnviado?.("chat");
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto.trim());
      setHecho("copiado");
    } catch {
      setError("No se ha podido copiar. Mantén pulsado el texto y cópialo a mano.");
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-40 flex items-end justify-center anim-fondo-aparece"
      onClick={enviando ? undefined : onCerrar}
    >
      <div
        className="w-full max-w-[480px] max-h-[92dvh] overflow-y-auto bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] anim-hoja-sube"
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 18px)" }}
        role="dialog"
        aria-label={`Mensaje a ${datos.nombre}`}
      >
        <div className="flex items-start gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <div className="font-bold text-[17px] leading-tight break-words">Mensaje a {datos.nombre}</div>
            <div className="text-atenuado text-[12.5px] leading-snug mt-0.5 break-words">
              {motivo ?? (sugerido ? "Elegido según cómo va: puedes cambiarlo." : "Elige qué le mandas.")}
            </div>
          </div>
          <button className="ghost shrink-0 !px-2" onClick={onCerrar} disabled={enviando} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        {hecho === "chat" ? (
          <div className="text-center py-6">
            <div className="w-12 h-12 rounded-full bg-verde/15 text-verde grid place-items-center mx-auto mb-3">
              <Check size={24} strokeWidth={3} />
            </div>
            <div className="font-bold text-[16px] mb-1">Enviado a {pila}</div>
            <div className="text-atenuado text-[13px] mb-5">Le llega a su chat de la app, con aviso en el móvil.</div>
            <button className="cta !mb-0" onClick={onCerrar}>
              Hecho
            </button>
          </div>
        ) : (
          <>
            <div className="text-[11.5px] font-semibold tracking-[0.06em] text-atenuado mb-1.5">QUÉ LE MANDAS</div>
            <div className="grid grid-cols-2 gap-1.5 mb-3">
              {mensajes.map((m) => {
                const on = m.id === elegido;
                return (
                  <button
                    key={m.id}
                    onClick={() => elegir(m.id)}
                    className={`text-left rounded-[12px] border px-2.5 py-2 min-h-[48px] ${
                      on ? "border-verde bg-verde/10" : "border-borde-2 bg-campo"
                    }`}
                    aria-pressed={on}
                  >
                    <span className="block font-semibold text-[13.5px] leading-tight break-words">{m.titulo}</span>
                    <span className={`block text-[11.5px] leading-tight mt-0.5 break-words ${on ? "text-verde" : "text-atenuado"}`}>
                      {m.id === sugerido ? "✓ le toca" : m.clave ? CUANDO_SALE[m.clave] : "Tuyo"}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="text-[11.5px] font-semibold tracking-[0.06em] text-atenuado mb-1.5">
              MENSAJE <span className="font-normal tracking-normal">· puedes cambiar lo que quieras</span>
            </div>
            <textarea
              className="w-full bg-[#0f2a1f] border border-[#1d4433] rounded-[14px] rounded-br-[4px] text-white p-3 text-[15px] leading-snug resize-none font-cuerpo focus:outline-none focus:border-verde"
              rows={6}
              placeholder={`Escribe aquí el mensaje para ${pila}…`}
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                setHecho(null);
              }}
              disabled={enviando}
            />
            {pendientes.length > 0 && (
              <div className="text-aviso text-[12.5px] leading-snug mt-1.5 flex items-start gap-1.5">
                <AlertCircle size={14} className="shrink-0 mt-[2px]" />
                <span className="min-w-0">
                  {pendientes.includes("fecha de renovación") || pendientes.includes("plan")
                    ? `${pila} no tiene plan puesto en su ficha, así que no sé cuándo renueva. Cambia lo que va entre llaves antes de enviarlo.`
                    : `Falta: ${pendientes.join(", ")}. Cambia lo que va entre llaves antes de enviarlo.`}
                </span>
              </div>
            )}
            {error && (
              <div className="text-peligro text-[13px] mt-2 flex items-start gap-1.5">
                <AlertCircle size={14} className="shrink-0 mt-[3px]" />
                <span className="min-w-0">{error}</span>
              </div>
            )}

            <a
              href={vacio ? undefined : enlaceWhatsApp(texto.trim(), telefono)}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => {
                if (vacio || enviando) {
                  e.preventDefault();
                  return;
                }
                onEnviado?.("whatsapp");
                onCerrar();
              }}
              aria-disabled={vacio}
              className={`mt-3.5 w-full rounded-[12px] min-h-[50px] flex items-center justify-center gap-2 font-bold text-[15.5px] bg-[#25d366] text-[#05210f] ${
                vacio ? "opacity-40 pointer-events-none" : ""
              }`}
            >
              <LogoWhatsApp /> Enviar por WhatsApp
            </a>
            <div className="text-atenuado text-[12px] leading-snug mt-1.5">
              {telefono
                ? `Se abre el chat de ${pila} (${verTelefono(telefono)}) con el texto puesto; solo das a enviar.`
                : `Se abre WhatsApp con el texto puesto; solo eliges a ${pila} y das a enviar.`}
            </div>
            <div className="grid grid-cols-2 gap-2 mt-2.5">
              <button
                className="rounded-[12px] border border-borde-2 bg-campo min-h-[46px] px-2 text-[13.5px] leading-tight flex items-center justify-center gap-1.5"
                onClick={() => void porChat()}
                disabled={enviando || vacio}
              >
                <MessageCircle size={15} className="shrink-0 text-acento" />
                {enviando ? "Enviando…" : "Por el chat de la app"}
              </button>
              <button
                className="rounded-[12px] border border-borde-2 bg-campo min-h-[46px] px-2 text-[13.5px] leading-tight flex items-center justify-center gap-1.5"
                onClick={() => void copiar()}
                disabled={vacio}
              >
                {hecho === "copiado" ? (
                  <>
                    <Check size={15} className="shrink-0 text-verde" /> Copiado
                  </>
                ) : (
                  <>
                    <Copy size={15} className="shrink-0 text-atenuado" /> Copiar texto
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
