"use client";

import { useEffect, useState } from "react";
import { Phone } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { normalizarTelefono, verTelefono } from "@/lib/telefono";

/**
 * Su móvil, en la ficha: con él «Mensaje» abre su chat de WhatsApp
 * directamente. Se lee aparte para que la ficha no dependa de esta
 * columna (si aún no existe, simplemente no sale).
 */
export default function TelefonoCliente({ clienteId, pila }: { clienteId: string; pila: string }) {
  const [tel, setTel] = useState<string | null | undefined>(undefined);
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    crearClienteNavegador()
      .from("profiles")
      .select("telefono")
      .eq("id", clienteId)
      .single()
      .then(({ data, error: e }) => setTel(e ? undefined : ((data as { telefono: string | null } | null)?.telefono ?? null)));
  }, [clienteId]);

  if (tel === undefined) return null;

  async function guardar() {
    const limpio = texto.trim() ? normalizarTelefono(texto) : null;
    if (texto.trim() && !limpio) {
      setError("No parece un móvil válido. Pon sus 9 cifras (o con +prefijo si es de fuera).");
      return;
    }
    setGuardando(true);
    const { error: e } = await crearClienteNavegador().from("profiles").update({ telefono: limpio }).eq("id", clienteId);
    setGuardando(false);
    if (e) {
      setError("No se pudo guardar. Inténtalo de nuevo.");
      return;
    }
    setTel(limpio);
    setEditando(false);
    setError("");
  }

  if (editando)
    return (
      <div className="tarjeta !p-3 !mb-3">
        <label className="text-atenuado text-[12.5px]" htmlFor="tel-cliente">
          Móvil de {pila} (para WhatsApp)
        </label>
        <div className="flex gap-2 mt-1.5">
          <input
            id="tel-cliente"
            className="input flex-1 min-w-0 !text-[16px] tabular-nums"
            inputMode="tel"
            autoComplete="off"
            placeholder="612 345 678"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void guardar()}
            autoFocus
          />
          <button className="cta !w-auto !px-4 !min-h-[44px]" disabled={guardando} onClick={() => void guardar()}>
            {guardando ? "…" : "Guardar"}
          </button>
        </div>
        {error && <div className="text-peligro text-[13px] mt-1.5">{error}</div>}
        <button className="ghost !mt-1 !px-0" onClick={() => { setEditando(false); setError(""); }}>
          Cancelar
        </button>
      </div>
    );

  return (
    <div
      className={`flex items-center gap-2.5 rounded-[14px] border px-3 py-2 mb-3 ${
        tel ? "border-borde bg-panel" : "border-dashed border-borde-2"
      }`}
    >
      <span className="w-8 h-8 rounded-[10px] bg-[#25d366]/[0.12] text-[#25d366] flex items-center justify-center shrink-0">
        <Phone size={15} />
      </span>
      <span className="flex-1 min-w-0 text-[13.5px] leading-snug">
        {tel ? (
          <>
            <span className="block text-atenuado text-[11.5px]">Móvil</span>
            <b className="tabular-nums">{verTelefono(tel)}</b>
          </>
        ) : (
          <span className="text-texto-2">Ponle el móvil y «Mensaje» abrirá su WhatsApp</span>
        )}
      </span>
      <button
        className="text-acento text-[13.5px] min-h-[40px] px-1 shrink-0"
        onClick={() => {
          setTexto(tel ? verTelefono(tel).replace("+34 ", "") : "");
          setEditando(true);
        }}
      >
        {tel ? "Cambiar" : "Añadir"}
      </button>
    </div>
  );
}
