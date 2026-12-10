"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Dumbbell } from "lucide-react";

interface AMedias {
  diaId: string;
  nombreDia: string;
  hechos: number;
  total: number;
  series: number;
  seriesTotal: number;
  guardadoEn: number | null;
}

/** "hoy a las 19:42", "ayer a las 19:42", "el martes a las 19:42" */
function cuando(ms: number): string {
  const f = new Date(ms);
  const hora = f.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  const hoy = new Date();
  const dias = Math.round(
    (new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime() -
      new Date(f.getFullYear(), f.getMonth(), f.getDate()).getTime()) /
      86400000
  );
  if (dias <= 0) return `hoy a las ${hora}`;
  if (dias === 1) return `ayer a las ${hora}`;
  if (dias < 7) return `el ${f.toLocaleDateString("es-ES", { weekday: "long" })} a las ${hora}`;
  return `hace ${dias} días`;
}

/**
 * Entreno que el cliente dejó a medias en este móvil (lo autoguarda la
 * pantalla del entreno). Sale arriba en Inicio para seguirlo donde lo
 * dejó o darlo por terminado con lo que hizo.
 */
export default function EntrenoAMedias({ clienteId }: { clienteId: string }) {
  const [entreno, setEntreno] = useState<AMedias | null>(null);

  useEffect(() => {
    let mejor: AMedias | null = null;
    try {
      const prefijo = `sesion-en-curso:${clienteId}:`;
      for (let i = 0; i < localStorage.length; i++) {
        const clave = localStorage.key(i);
        if (!clave?.startsWith(prefijo)) continue;
        const g = JSON.parse(localStorage.getItem(clave) ?? "null") as {
          fase?: string;
          nombreDia?: string;
          guardadoEn?: number;
          ejercicios?: { series: { completada: boolean }[] }[];
        } | null;
        const ejercicios = g?.ejercicios ?? [];
        const series = ejercicios.flatMap((e) => e.series);
        if (g?.fase !== "entrenando" || !series.some((s) => s.completada)) continue;
        const candidato: AMedias = {
          diaId: clave.slice(prefijo.length),
          nombreDia: g.nombreDia ?? "Tu entreno",
          hechos: ejercicios.filter((e) => e.series.length > 0 && e.series.every((s) => s.completada)).length,
          total: ejercicios.length,
          series: series.filter((s) => s.completada).length,
          seriesTotal: series.length,
          guardadoEn: g.guardadoEn ?? null,
        };
        if (!mejor || (candidato.guardadoEn ?? 0) > (mejor.guardadoEn ?? 0)) mejor = candidato;
      }
    } catch {
      /* sin almacenamiento: no hay nada a medias que enseñar */
    }
    // localStorage solo existe en el navegador: se lee tras montar
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEntreno(mejor);
  }, [clienteId]);

  if (!entreno) return null;
  const pct = entreno.seriesTotal ? Math.round((entreno.series / entreno.seriesTotal) * 100) : 0;

  return (
    <section className="tarjeta !border-acento/45 !bg-acento/[0.07] mb-4">
      <div className="flex items-center gap-1.5 text-acento text-[11.5px] font-bold tracking-[0.1em] mb-1">
        <Dumbbell size={13} className="shrink-0" /> ENTRENO A MEDIAS
      </div>
      <div className="font-bold text-[18px] leading-tight break-words">{entreno.nombreDia}</div>
      <div className="text-texto-2 text-[13px] leading-snug mt-0.5">
        {entreno.hechos} de {entreno.total} ejercicios · {entreno.series}{" "}
        {entreno.series === 1 ? "serie hecha" : "series hechas"}
        {entreno.guardadoEn ? ` · lo dejaste ${cuando(entreno.guardadoEn)}` : ""}
      </div>
      <div className="h-1.5 rounded-full bg-borde-2 overflow-hidden my-3">
        <div className="h-full bg-acento" style={{ width: `${pct}%` }} />
      </div>
      <Link href={`/sesion/${entreno.diaId}`} className="cta !mb-1 flex items-center justify-center">
        Seguir donde lo dejé
      </Link>
      <Link
        href={`/sesion/${entreno.diaId}?terminar=1`}
        className="block text-center text-atenuado text-[13px] py-2.5"
      >
        Darlo por terminado con lo hecho
      </Link>
    </section>
  );
}
