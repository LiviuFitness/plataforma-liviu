"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, Copy, Check, MessageCircle } from "lucide-react";
import { Avatar } from "@/componentes/ui";

export interface Testimonio {
  id: string;
  clienteId: string;
  nombre: string;
  foto: string | null;
  estrellas: number;
  texto: string;
  permiso: boolean;
  resumen: string;
  nuevo: boolean;
  fecha: string;
}

const estrellasTexto = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

export default function ListaTestimonios({ testimonios }: { testimonios: Testimonio[] }) {
  const [filtro, setFiltro] = useState<"todos" | "publicar" | "mejorar">("todos");
  const [copiado, setCopiado] = useState<string | null>(null);

  if (testimonios.length === 0) {
    return (
      <div className="superficie px-4 py-4 text-[13.5px] text-texto-2 leading-relaxed">
        Aún no hay ninguno. A tus clientes se les pide su opinión al final del informe de fin de meso, solo si el
        meso les ha ido bien.
      </div>
    );
  }

  const media = testimonios.reduce((a, t) => a + t.estrellas, 0) / testimonios.length;
  const visibles = testimonios.filter((t) =>
    filtro === "publicar" ? t.permiso && t.estrellas >= 4 : filtro === "mejorar" ? t.estrellas <= 3 : true
  );

  async function copiar(t: Testimonio) {
    const texto = `«${t.texto}»\n— ${t.nombre.split(" ")[0]}${t.resumen ? ` (${t.resumen})` : ""}`;
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(t.id);
      setTimeout(() => setCopiado(null), 1800);
    } catch {
      /* sin portapapeles */
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <div className="flex gap-1.5 flex-wrap">
          {(
            [
              ["todos", "Todos"],
              ["publicar", "Para publicar"],
              ["mejorar", "A mejorar"],
            ] as const
          ).map(([v, e]) => (
            <button key={v} className={`chip ${filtro === v ? "chip-activo" : ""}`} onClick={() => setFiltro(v)}>
              {e}
            </button>
          ))}
        </div>
        <span className="text-atenuado text-[12.5px] tabular-nums">
          {testimonios.length} · media {media.toLocaleString("es-ES", { maximumFractionDigits: 1 })} ★
        </span>
      </div>

      {visibles.map((t) => (
        <div key={t.id} className="tarjeta !mb-2.5">
          <div className="flex items-center gap-3">
            <Avatar nombre={t.nombre} tamano={38} foto={t.foto} />
            <div className="flex-1 min-w-0">
              <div className="font-bold text-[14.5px] leading-tight break-words">
                {t.nombre} <span className="text-dorado text-[12.5px] tracking-wide">{estrellasTexto(t.estrellas)}</span>
                {t.nuevo && <span className="ml-1.5 text-acento text-[11px] font-bold uppercase">nuevo</span>}
              </div>
              <div className="text-atenuado text-[12.5px] break-words">{t.resumen || t.fecha}</div>
            </div>
          </div>
          {t.texto && <p className="text-[14px] mt-2.5 mb-0 leading-relaxed">«{t.texto}»</p>}
          <div className="flex gap-1.5 flex-wrap items-center mt-2.5">
            {t.estrellas <= 3 ? (
              <>
                <span className="text-aviso text-[12.5px] flex items-center gap-1">
                  <AlertCircle size={13} /> Solo lo ves tú
                </span>
                <Link href={`/clientes/${t.clienteId}?vista=chat`} className="chip !text-[12.5px] !flex items-center gap-1.5">
                  <MessageCircle size={13} /> Escribirle
                </Link>
              </>
            ) : t.permiso ? (
              <>
                <span className="text-verde text-[12.5px]">Puedes publicarlo</span>
                {t.texto && (
                  <button className="chip !text-[12.5px] !flex items-center gap-1.5" onClick={() => void copiar(t)}>
                    {copiado === t.id ? <Check size={13} /> : <Copy size={13} />} {copiado === t.id ? "Copiado" : "Copiar texto"}
                  </button>
                )}
              </>
            ) : (
              <span className="text-atenuado text-[12.5px]">Sin permiso para publicar</span>
            )}
          </div>
        </div>
      ))}
      {visibles.length === 0 && <div className="text-atenuado text-[13.5px]">Ninguno con este filtro.</div>}
    </>
  );
}
