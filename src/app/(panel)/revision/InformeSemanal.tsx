"use client";

import { AlertTriangle, Dumbbell, MessageSquare, UtensilsCrossed } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Avatar } from "@/componentes/ui";
import type { AvisoInforme, Informe, SuSemana, TemaAviso } from "@/lib/informeSemanal";

const TEMAS: { tema: TemaAviso; titulo: string; Icono: LucideIcon; color: string }[] = [
  { tema: "dieta", titulo: "DIETA", Icono: UtensilsCrossed, color: "var(--color-verde)" },
  { tema: "contactar", titulo: "CONTACTAR", Icono: MessageSquare, color: "var(--color-acento)" },
  { tema: "datos", titulo: "CORREGIR DATOS", Icono: AlertTriangle, color: "var(--color-aviso)" },
  { tema: "entreno", titulo: "ENTRENO", Icono: Dumbbell, color: "var(--color-morado)" },
];

import { coma } from "@/lib/historial";
const dia = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "long", timeZone: "UTC" });

function Cifra({ valor, texto }: { valor: string; texto: string }) {
  return (
    <div className="rounded-xl border border-borde bg-campo text-center py-3 px-1 min-w-0">
      <div className="text-[22px] font-bold tabular-nums leading-none">{valor}</div>
      <div className="text-atenuado text-[12px] mt-1.5 break-words">{texto}</div>
    </div>
  );
}

/** Arriba de Revisiones: el informe que antes llegaba por correo. */
export default function InformeSemanal({ informe, onAbrir }: { informe: Informe; onAbrir: (clienteId: string) => void }) {
  const mismoMes = informe.lunes.slice(5, 7) === informe.domingo.slice(5, 7);
  const rango = mismoMes ? `${Number(informe.lunes.slice(8))} al ${dia(informe.domingo)}` : `${dia(informe.lunes)} al ${dia(informe.domingo)}`;

  return (
    <>
      <section className="tarjeta">
        <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-1">
          INFORME DE LA SEMANA
          <span className="flex-1 h-px bg-borde" />
        </div>
        <div className="text-atenuado text-[12.5px] mb-2.5">Del {rango}</div>
        <div className="grid grid-cols-3 gap-2 mb-3">
          <Cifra valor={String(informe.conPesos)} texto="con pesos" />
          <Cifra valor={informe.pctEntrenos !== null ? `${informe.pctEntrenos} %` : "—"} texto="entrenos hechos" />
          <Cifra valor={String(informe.avisos.length)} texto="avisos" />
        </div>
        <p className="text-[13.5px] leading-snug text-texto-2 break-words">{informe.frase}</p>
      </section>

      {TEMAS.map(({ tema, titulo, Icono, color }) => {
        const suyos = informe.avisos.filter((a) => a.tema === tema);
        if (suyos.length === 0) return null;
        return (
          <div key={tema} className="mb-4">
            <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-2">
              <Icono size={13} style={{ color }} />
              {titulo} · {suyos.length}
              <span className="flex-1 h-px bg-borde" />
            </div>
            <div className="superficie px-3">
              {suyos.map((a, i) => (
                <FilaAviso key={`${a.clienteId}-${i}`} a={a} onAbrir={() => onAbrir(a.clienteId)} />
              ))}
            </div>
          </div>
        );
      })}
      <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-2 mt-2">
        LA RONDA
        <span className="flex-1 h-px bg-borde" />
      </div>
    </>
  );
}

function FilaAviso({ a, onAbrir }: { a: AvisoInforme; onAbrir: () => void }) {
  return (
    <button className="w-full flex items-center gap-3 py-3 border-b border-borde last:border-0 text-left anim-pulsable" onClick={onAbrir}>
      <Avatar nombre={a.nombre} tamano={36} foto={a.avatar} />
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-[14px] leading-tight break-words">{a.nombre}</span>
        <span className="block text-texto-2 text-[12.5px] leading-snug break-words">{a.texto}</span>
      </span>
      <span className="shrink-0 text-right max-w-[30%]">
        <span className="block font-bold text-[14.5px] tabular-nums break-words">{a.dato}</span>
        {a.sub && <span className="block text-atenuado text-[11.5px] break-words">{a.sub}</span>}
      </span>
    </button>
  );
}

/** Paso 1 de cada cliente: su semana, escrita solo con sus datos. */
export function ResumenSuSemana({ s }: { s: SuSemana }) {
  const v = s.variacionPct;
  return (
    <div className="mb-3">
      <div className="grid grid-cols-3 gap-2 mb-3">
        <Cifra valor={s.media !== null ? coma(s.media) : "—"} texto="media kg" />
        <Cifra valor={v !== null ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${coma(Math.abs(v), 2)} %` : "—"} texto="vs anterior" />
        <Cifra valor={s.objetivoEntrenos ? `${s.entrenos}/${s.objetivoEntrenos}` : String(s.entrenos)} texto="entrenos" />
      </div>
      <p className="text-[13.5px] leading-snug text-texto-2 mb-2 break-words">{s.frase}</p>
      <Lista titulo="SUBE" items={s.sube} />
      <Lista titulo="SE ESTANCA" items={s.estanca} />
      <Lista titulo="LO QUE TE CONTÓ" items={s.conto} />
      <div className="text-atenuado text-[11.5px] mt-1">Resumen hecho por la app solo con sus datos. Tú decides los cambios.</div>
    </div>
  );
}

function Lista({ titulo, items }: { titulo: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mb-2">
      <div className="text-[11px] font-bold tracking-[0.08em] text-atenuado mb-0.5">{titulo}</div>
      <ul className="list-disc pl-5 text-[13.5px] leading-snug">
        {items.map((t, i) => (
          <li key={i} className="break-words">
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}
