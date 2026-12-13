"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, ChevronDown, MessageCircle } from "lucide-react";

export interface ProximoMesoVista {
  nombre: string;
  objetivo: string;
  semanas: number;
  dias: { nombre: string; extra: boolean; ejercicios: { nombre: string; pauta: string }[] }[];
}

/**
 * «Tu próximo meso»: el borrador que el entrenador está preparando,
 * solo para mirar (lo enseña él desde el creador). Si algo no le
 * encaja («no tengo esa máquina»), se lo dice por el chat.
 */
export default function ProximoMeso({ meso }: { meso: ProximoMesoVista }) {
  const [abierto, setAbierto] = useState(false);
  const obligatorios = meso.dias.filter((d) => !d.extra).length;
  return (
    <section className="tarjeta anim-entrada-1">
      <button className="w-full flex items-center gap-3 text-left cursor-pointer" onClick={() => setAbierto((a) => !a)} aria-expanded={abierto}>
        <CalendarClock size={22} className="text-acento shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-bold text-[15px] leading-tight break-words">Tu próximo meso · {meso.nombre}</div>
          <div className="text-atenuado text-[12.5px] leading-snug">
            En preparación · {obligatorios} {obligatorios === 1 ? "día" : "días"} a la semana · {meso.semanas} semanas
          </div>
        </div>
        <ChevronDown size={18} className={`text-atenuado shrink-0 transition-transform ${abierto ? "rotate-180" : ""}`} />
      </button>

      {abierto && (
        <div className="mt-3">
          {meso.objetivo && <p className="text-texto-2 text-[13px] leading-snug mb-3 break-words">{meso.objetivo}</p>}
          {meso.dias.map((d, i) => (
            <div key={i} className="mb-3">
              <div className="text-[12px] font-bold tracking-[0.08em] uppercase text-atenuado mb-1">
                {d.nombre}
                {d.extra ? " · extra" : ""}
              </div>
              {d.ejercicios.map((e, j) => (
                <div key={j} className="flex items-baseline justify-between gap-3 py-1 border-t border-borde first-of-type:border-0 text-[13.5px]">
                  <span className="min-w-0 break-words">{e.nombre}</span>
                  <span className="text-atenuado text-[12.5px] shrink-0 tabular-nums">{e.pauta}</span>
                </div>
              ))}
            </div>
          ))}
          <p className="text-atenuado text-[12px] leading-snug mb-2">
            Aún puede cambiar. Lo podrás entrenar cuando empiece.
          </p>
          <Link href="/chat" className="chip !inline-flex items-center gap-1.5">
            <MessageCircle size={14} /> ¿Algo no te encaja? Díselo
          </Link>
        </div>
      )}
    </section>
  );
}
