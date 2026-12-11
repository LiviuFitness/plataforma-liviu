"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dumbbell } from "lucide-react";

/**
 * Si dejas a medias una sesión presencial para mirar otra cosa del panel
 * (un mensaje, otra ficha…), arriba queda «Presencial de Iván en curso ·
 * Volver». Lo que llevas está en el autoguardado de la sesión (este
 * navegador), así que al volver sigue tal cual: series, cargas y reloj.
 */

type EnCurso = { ruta: string; cliente: string; dia: string; series: number };

const DOCE_HORAS = 12 * 3600 * 1000;

function buscar(): EnCurso[] {
  const out: EnCurso[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      const m = clave?.match(/^sesion-en-curso:([^:]+):(.+)$/);
      if (!m) continue;
      const g = JSON.parse(localStorage.getItem(clave!) ?? "null") as {
        fase?: string;
        nombreCliente?: string;
        nombreDia?: string;
        guardadoEn?: number;
        ejercicios?: { series?: { completada?: boolean }[] }[];
      } | null;
      if (!g?.nombreCliente || g.fase === "previo" || !g.guardadoEn || Date.now() - g.guardadoEn > DOCE_HORAS) continue;
      const series = (g.ejercicios ?? []).reduce((a, e) => a + (e.series ?? []).filter((s) => s.completada).length, 0);
      out.push({ ruta: `/clientes/${m[1]}/sesion/${m[2]}`, cliente: g.nombreCliente.split(" ")[0], dia: g.nombreDia ?? "", series });
    }
  } catch {
    /* sin almacenamiento: no hay nada que enseñar */
  }
  return out;
}

export default function PresencialEnCurso() {
  const ruta = usePathname();
  const [enCurso, setEnCurso] = useState<EnCurso[]>([]);

  /* Se mira al cambiar de pantalla: así aparece al salir de la sesión */
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador
    setEnCurso(buscar());
  }, [ruta]);

  const visibles = enCurso.filter((e) => !ruta.startsWith(e.ruta));
  if (visibles.length === 0) return null;
  return (
    <div className="sticky top-[86px] z-20 -mt-1 mb-3 flex flex-col gap-1.5">
      {visibles.map((e) => (
        <Link
          key={e.ruta}
          href={e.ruta}
          className="flex items-center gap-2.5 rounded-[12px] border border-verde/50 bg-panel px-3 py-2.5 anim-pulsable"
        >
          <span className="relative flex w-2.5 h-2.5 shrink-0">
            <span className="absolute inset-0 rounded-full bg-verde animate-ping opacity-60" />
            <span className="relative rounded-full w-2.5 h-2.5 bg-verde" />
          </span>
          <Dumbbell size={16} className="text-verde shrink-0" />
          <span className="flex-1 min-w-0 text-[13.5px] leading-tight">
            <b>Presencial de {e.cliente} en curso</b>
            <span className="block text-atenuado text-[12px] truncate">
              {e.dia}
              {e.series ? ` · ${e.series} ${e.series === 1 ? "serie hecha" : "series hechas"}` : ""}
            </span>
          </span>
          <span className="text-verde font-semibold text-[13px] shrink-0">Volver →</span>
        </Link>
      ))}
    </div>
  );
}
