"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Video } from "lucide-react";
import { Avatar } from "@/componentes/ui";
import { crearClienteNavegador } from "@/lib/supabase/cliente";

export interface VideoTecnica {
  id: string;
  clienteId: string;
  nombre: string;
  /** "Press banca · Serie 2 · 80 kg × 8" */
  titulo: string;
  nota: string;
  hora: string;
}

/**
 * Vídeos de técnica que los clientes graban desde la serie y aún no has
 * corregido. Salen solos de la lista cuando le contestas en el chat; si
 * lo corriges por otro lado, «Ya está».
 */
export default function TecnicaPorRevisar({
  videos,
  fotos,
  hoy,
}: {
  videos: VideoTecnica[];
  fotos: Record<string, string | null>;
  hoy: string;
}) {
  const router = useRouter();
  const [quitados, setQuitados] = useState<Set<string>>(new Set());
  const visibles = videos.filter((v) => !quitados.has(v.id));
  if (visibles.length === 0) return null;

  async function hecho(id: string) {
    setQuitados((s) => new Set(s).add(id));
    await crearClienteNavegador().from("tareas_hoy").upsert({ clave: `tecnica:${id}`, fecha: hoy, estado: "hecha" });
    router.refresh();
  }

  return (
    <section className="superficie px-4 py-3 mb-5">
      <div className="flex items-center justify-between mb-1">
        <div className="text-[12px] font-bold tracking-[0.1em] uppercase text-acento flex items-center gap-1.5">
          <Video size={14} /> Técnica por revisar
        </div>
        <span className="text-atenuado text-[12px] tabular-nums">{visibles.length}</span>
      </div>
      {visibles.map((v) => (
        <div key={v.id} className="flex items-center gap-3 py-2.5 border-t border-borde first-of-type:border-0">
          <Avatar nombre={v.nombre} tamano={36} foto={fotos[v.clienteId]} />
          <Link href={`/clientes/${v.clienteId}?vista=chat`} className="flex-1 min-w-0">
            <div className="font-bold text-[14.5px] leading-tight break-words">{v.nombre}</div>
            <div className="text-texto-2 text-[12.5px] leading-snug break-words">
              {v.titulo}
              <span className="text-atenuado"> · {v.hora}</span>
            </div>
            {v.nota && <div className="text-atenuado text-[12px] leading-snug truncate">«{v.nota}»</div>}
          </Link>
          <Link href={`/clientes/${v.clienteId}?vista=chat`} className="shrink-0 rounded-[10px] px-3 py-2 bg-acento text-fondo font-bold text-[12.5px]">
            Corregir
          </Link>
          <button className="mini !px-2 shrink-0" onClick={() => void hecho(v.id)} aria-label="Ya está revisado" title="Ya está">
            <Check size={14} />
          </button>
        </div>
      ))}
    </section>
  );
}
