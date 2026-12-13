"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Dumbbell, Ruler, Scale, Share2, TrendingUp, Trophy } from "lucide-react";
import Confetti from "@/componentes/Confetti";
import { textoCompartirInforme, type InformeMeso } from "@/lib/informeMeso";

const num = (n: number, d = 1) => n.toLocaleString("es-ES", { maximumFractionDigits: d, minimumFractionDigits: 0 });
const signo = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${num(Math.abs(n), d)}`;

function Cifra({ Icono, titulo, valor, pie }: { Icono: typeof Scale; titulo: string; valor: string; pie?: string }) {
  return (
    <div className="rounded-[14px] bg-campo border border-borde px-3 py-3 min-w-0">
      <div className="flex items-center gap-1.5 text-atenuado text-[12px] mb-1">
        <Icono size={13} /> {titulo}
      </div>
      <div className="text-[22px] font-bold tabular-nums leading-tight">{valor}</div>
      {pie && <div className="text-atenuado text-[11.5px] leading-snug mt-0.5 break-words">{pie}</div>}
    </div>
  );
}

/** El meso en una pantalla: lo que ha conseguido en estas semanas. */
export default function InformeMesoVista({
  informe: i,
  siguiente,
  opinion = null,
}: {
  informe: InformeMeso;
  siguiente: string | null;
  /** Tarjeta para opinar del meso (solo si fue bien y no ha opinado) */
  opinion?: React.ReactNode;
}) {
  const [copiado, setCopiado] = useState(false);
  const adherencia = i.entrenosPautados > 0 ? Math.round((i.entrenos / i.entrenosPautados) * 100) : null;

  async function compartir() {
    const texto = textoCompartirInforme(i);
    try {
      if (navigator.share) {
        await navigator.share({ text: texto });
        return;
      }
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* cancelado */
    }
  }

  return (
    <>
      {i.entrenos > 0 && <Confetti />}
      <Link href="/inicio" className="ghost mb-3 inline-flex items-center gap-1">
        <ArrowLeft size={14} /> Inicio
      </Link>
      <div className="text-atenuado text-[13px]">Fin de meso</div>
      <h1 className="h1 !mt-0.5 mb-1 break-words">{i.nombre}</h1>
      <p className="text-texto-2 text-[14px] mb-5">
        {i.ultimaSemana} {i.ultimaSemana === 1 ? "semana" : "semanas"} · {i.entrenos} {i.entrenos === 1 ? "entreno" : "entrenos"}
        {adherencia !== null ? ` de ${i.entrenosPautados} (${adherencia} %)` : ""}
      </p>

      <div className="grid grid-cols-2 gap-2 mb-5">
        <Cifra
          Icono={TrendingUp}
          titulo="Ejercicios que mejoraron"
          valor={i.medidos ? `${i.mejoraron} de ${i.medidos}` : "—"}
          pie="Fuerza estimada, de tu primera a tu última semana"
        />
        <Cifra Icono={Dumbbell} titulo="Entrenos" valor={String(i.entrenos)} pie={adherencia !== null ? `${adherencia} % de lo pautado` : undefined} />
        {i.peso && (
          <Cifra
            Icono={Scale}
            titulo="Peso medio"
            valor={`${signo(i.peso.fin - i.peso.inicio)} kg`}
            pie={`${num(i.peso.inicio)} → ${num(i.peso.fin)} kg`}
          />
        )}
        {i.cintura && (
          <Cifra
            Icono={Ruler}
            titulo="Cintura"
            valor={`${signo(i.cintura.fin - i.cintura.inicio)} cm`}
            pie={`${num(i.cintura.inicio)} → ${num(i.cintura.fin)} cm`}
          />
        )}
      </div>

      {i.fuerza.length > 0 && (
        <>
          <div className="titulo-seccion">Donde más has subido</div>
          <div className="superficie px-4 mb-5">
            {i.fuerza.map((f) => (
              <div key={f.nombre} className="fila">
                <Trophy size={17} className="text-dorado shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-[14.5px] leading-tight break-words">{f.nombre}</div>
                  {f.mejor && (
                    <div className="text-atenuado text-[12.5px]">
                      Tu mejor serie: {num(f.mejor.kg)} kg × {f.mejor.reps}
                    </div>
                  )}
                </div>
                <span className="font-bold tabular-nums text-verde shrink-0">+{f.pct} %</span>
              </div>
            ))}
          </div>
        </>
      )}

      {opinion}

      <Link href="/mi-progreso" className="chip w-full !flex items-center justify-center mb-2">
        Ver tus fotos y tu gráfica de peso
      </Link>
      <div className="grid grid-cols-2 gap-2">
        <button className="chip !flex items-center justify-center gap-1.5" onClick={() => void compartir()}>
          <Share2 size={15} /> {copiado ? "Copiado" : "Compartir"}
        </button>
        <Link href="/mi-rutina" className="cta !mb-0 !flex items-center justify-center">
          {siguiente ? `Ver ${siguiente}` : "Ver mi rutina"}
        </Link>
      </div>
    </>
  );
}
