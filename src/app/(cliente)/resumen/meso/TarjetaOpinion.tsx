"use client";

import { useEffect, useState } from "react";
import { Check, Star } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";

/**
 * Al final del informe de fin de meso, si fue bien: puntúa el meso,
 * cuenta qué tal y decide si su entrenador puede usar el texto. Con 3
 * estrellas o menos no se pide permiso: la opinión solo la ve él.
 */
export default function TarjetaOpinion({
  clienteId,
  rutinaId,
  nombre,
  semanas,
  resumen,
}: {
  clienteId: string;
  rutinaId: string;
  nombre: string;
  semanas: number;
  resumen: string;
}) {
  const claveOmitida = `opinion-omitida:${rutinaId}`;
  const [estrellas, setEstrellas] = useState(0);
  const [texto, setTexto] = useState("");
  const [permiso, setPermiso] = useState(true);
  const [estado, setEstado] = useState<"abierta" | "enviando" | "enviada" | "omitida">("abierta");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador
      if (localStorage.getItem(claveOmitida)) setEstado("omitida");
    } catch {
      /* sin almacenamiento: se enseña */
    }
  }, [claveOmitida]);

  if (estado === "omitida") return null;
  if (estado === "enviada") {
    return (
      <div className="tarjeta flex items-center gap-3 !mb-4">
        <Check size={20} className="text-verde shrink-0" />
        <div className="text-[14px]">¡Gracias! Tu opinión ya le ha llegado a tu entrenador.</div>
      </div>
    );
  }

  const baja = estrellas > 0 && estrellas <= 3;

  async function enviar() {
    if (estrellas === 0) {
      setError("Elige de 1 a 5 estrellas.");
      return;
    }
    setError("");
    setEstado("enviando");
    const { error: e } = await crearClienteNavegador()
      .from("testimonios")
      .insert({
        cliente_id: clienteId,
        rutina_id: rutinaId,
        estrellas,
        texto: texto.trim(),
        permiso_publicar: !baja && permiso,
        resumen,
      });
    if (e && !/duplicate|unique/i.test(e.message)) {
      setEstado("abierta");
      setError("No se ha podido enviar. Inténtalo de nuevo.");
      return;
    }
    setEstado("enviada");
  }

  function omitir() {
    try {
      localStorage.setItem(claveOmitida, "1");
    } catch {
      /* sin almacenamiento: solo se oculta ahora */
    }
    setEstado("omitida");
  }

  return (
    <div className="tarjeta !mb-4 !border-acento/40">
      <div className="font-bold text-[15.5px] leading-tight">
        ¿Qué tal estas {semanas} semanas, {nombre.split(" ")[0]}?
      </div>
      <div className="text-atenuado text-[13px] mt-0.5 mb-3">Tu opinión ayuda a tu entrenador a seguir mejorando.</div>

      <div className="flex gap-1.5 mb-3" role="radiogroup" aria-label="Puntuación">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={estrellas === n}
            aria-label={`${n} ${n === 1 ? "estrella" : "estrellas"}`}
            className="anim-pulsable"
            onClick={() => {
              setEstrellas(n);
              setError("");
            }}
          >
            <Star size={30} strokeWidth={1.75} className={n <= estrellas ? "text-dorado fill-current" : "text-atenuado"} />
          </button>
        ))}
      </div>

      <textarea
        className="input"
        rows={3}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder={baja ? "¿Qué mejorarías?" : "Cuéntalo con tus palabras: qué has conseguido, cómo te has sentido…"}
      />

      {!baja && (
        <label className="flex items-start gap-2.5 text-[13.5px] mb-3 cursor-pointer">
          <input type="checkbox" className="mt-[3px]" checked={permiso} onChange={(e) => setPermiso(e.target.checked)} />
          <span>Puede usar mi opinión en su web y redes</span>
        </label>
      )}
      {baja && <div className="text-atenuado text-[12.5px] mb-3">Esto solo lo verá tu entrenador.</div>}

      {error && <div className="text-peligro text-[13px] mb-2">{error}</div>}
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <button className="chip !flex items-center justify-center" onClick={omitir}>
          Ahora no
        </button>
        <button className="cta !mb-0" onClick={() => void enviar()} disabled={estado === "enviando"}>
          {estado === "enviando" ? "Enviando…" : "Enviar"}
        </button>
      </div>
    </div>
  );
}
