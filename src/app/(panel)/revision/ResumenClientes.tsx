"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Camera, ChevronDown, ClipboardCheck, ClipboardX, MessageCircle } from "lucide-react";
import type { DatosResumen, FilaResumen } from "@/lib/resumenClientes";
import type { EstadoRitmo } from "@/lib/informeSemanal";
import PestanasRevision from "./PestanasRevision";

const coma = (n: number, d = 1) => n.toFixed(d).replace(".", ",");
const pct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${coma(Math.abs(n), 2)} %`;
const diaMes = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
const EMOJI: Record<number, string> = { 1: "😖", 2: "😕", 3: "😐", 4: "🙂", 5: "🔥" };

const RITMO: Record<EstadoRitmo, { texto: string; color: string }> = {
  "en-ritmo": { texto: "En ritmo", color: "var(--color-verde)" },
  rapido: { texto: "Va rápido", color: "var(--color-aviso)" },
  lento: { texto: "Va lento", color: "var(--color-aviso)" },
  estancado: { texto: "Estancado", color: "var(--color-aviso)" },
  "al-reves": { texto: "Al revés", color: "var(--color-peligro)" },
};

type Filtro = "todos" | "formulario" | "ritmo" | "entrenos";

const fueraDeRitmo = (f: FilaResumen) => !!f.semana.estadoRitmo && f.semana.estadoRitmo !== "en-ritmo";
const pocosEntrenos = (f: FilaResumen) => f.semana.objetivoEntrenos > 0 && f.semana.entrenos < f.semana.objetivoEntrenos;
/* Los que más piden que los mires, arriba */
const atencion = (f: FilaResumen) =>
  (f.semana.contesto ? 0 : 2) +
  (f.semana.estadoRitmo === "al-reves" ? 3 : fueraDeRitmo(f) ? 2 : 0) +
  (f.semana.objetivoEntrenos > 0 && f.semana.entrenos <= f.semana.objetivoEntrenos / 2 ? 2 : pocosEntrenos(f) ? 1 : 0) +
  (f.semana.diasConPeso === 0 ? 1 : 0);

function Dato({ titulo, children, sub, color }: { titulo: string; children: React.ReactNode; sub?: React.ReactNode; color?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-atenuado text-[10.5px] font-bold tracking-[0.08em] uppercase">{titulo}</div>
      <div className="font-bold text-[15px] leading-tight tabular-nums truncate" style={{ color }}>
        {children}
      </div>
      {sub && <div className="text-atenuado text-[11.5px] leading-tight truncate">{sub}</div>}
    </div>
  );
}

function Tarjeta({ f, abierta, onAlternar }: { f: FilaResumen; abierta: boolean; onAlternar: () => void }) {
  const s = f.semana;
  const r = s.estadoRitmo ? RITMO[s.estadoRitmo] : null;
  const colorEntrenos =
    s.objetivoEntrenos === 0
      ? undefined
      : s.entrenos >= s.objetivoEntrenos
        ? "var(--color-verde)"
        : s.entrenos > s.objetivoEntrenos / 2
          ? "var(--color-aviso)"
          : "var(--color-peligro)";
  return (
    <section className="tarjeta !p-0 !mb-2.5 overflow-hidden">
      <button type="button" onClick={onAlternar} aria-expanded={abierta} className="w-full text-left px-4 pt-3.5 pb-3 cursor-pointer">
        <div className="flex items-center gap-2 mb-3">
          <span className="font-bold text-[15.5px] truncate">{f.nombre}</span>
          {f.semanaMeso !== null && (
            <span className="text-atenuado text-[12px] shrink-0">
              S{f.semanaMeso}/{f.totalMeso}
            </span>
          )}
          <span className="flex-1" />
          {f.chatSinLeer && <MessageCircle size={15} className="text-acento shrink-0" aria-label="Chat sin leer" />}
          {f.fotoSemana && <Camera size={15} className="text-turquesa shrink-0" aria-label="Foto de esta semana" />}
          <ChevronDown size={16} className={`text-atenuado shrink-0 icono-rotable ${abierta ? "icono-rotable-abierto" : ""}`} />
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
          <Dato
            titulo="Entrenos"
            color={colorEntrenos}
            sub={f.sensacion !== null ? `${EMOJI[Math.round(f.sensacion)] ?? ""} sensación` : s.objetivoEntrenos ? "esta semana" : "sin rutina"}
          >
            {s.objetivoEntrenos ? `${s.entrenos}/${s.objetivoEntrenos}` : s.entrenos}
          </Dato>
          <Dato titulo="Peso medio" sub={s.variacionPct !== null ? pct(s.variacionPct) : `${s.diasConPeso} de 7 días`}>
            {s.media !== null ? `${coma(s.media)} kg` : "—"}
          </Dato>
          <Dato titulo="Ritmo" color={r?.color} sub={`obj. ${pct(s.ritmo)}`}>
            {r ? r.texto : "—"}
          </Dato>
          <Dato
            titulo="Revisión"
            color={s.contesto ? "var(--color-verde)" : "var(--color-peligro)"}
            sub={s.contesto ? "contestada" : "sin contestar"}
          >
            {s.contesto ? <ClipboardCheck size={18} /> : <ClipboardX size={18} />}
          </Dato>
        </div>
      </button>
      {abierta && (
        <div className="px-4 pb-4 border-t border-borde pt-3 flex flex-col gap-2.5 text-[13.5px] leading-snug">
          <p className="text-texto-2">{s.frase}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-atenuado">
            <span>
              Peso: <b className="text-texto-2">{s.diasConPeso} de 7 días</b>
              {f.mediaAnterior !== null && s.media !== null && (
                <>
                  {" "}
                  · {coma(f.mediaAnterior)} → {coma(s.media)} kg
                </>
              )}
            </span>
            {f.dietaPct !== null && (
              <span>
                Dieta marcada: <b className="text-texto-2">{f.dietaPct} %</b>
              </span>
            )}
            {s.sinAvanzar >= 2 && <span className="text-aviso">{s.sinAvanzar} semanas sin avanzar</span>}
          </div>
          {s.conto.length > 0 && (
            <div>
              <div className="text-atenuado text-[10.5px] font-bold tracking-[0.08em] uppercase mb-1">Lo que contó</div>
              <ul className="flex flex-col gap-1">
                {s.conto.map((t, i) => (
                  <li key={i} className="text-texto-2">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(s.sube.length > 0 || s.estanca.length > 0) && (
            <div>
              <div className="text-atenuado text-[10.5px] font-bold tracking-[0.08em] uppercase mb-1">Entreno</div>
              <ul className="flex flex-col gap-1">
                {s.sube.map((t, i) => (
                  <li key={`s${i}`} className="text-verde">
                    ↑ {t}
                  </li>
                ))}
                {s.estanca.map((t, i) => (
                  <li key={`e${i}`} className="text-aviso">
                    = {t}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex gap-2 mt-1">
            <Link href={`/clientes/${f.id}`} className="flex-1 min-h-[42px] rounded-[10px] text-[13px] font-bold border bg-campo border-borde-2 grid place-items-center">
              Abrir ficha
            </Link>
            <Link
              href={`/clientes/${f.id}?vista=chat`}
              className="flex-1 min-h-[42px] rounded-[10px] text-[13px] font-bold border bg-campo border-borde-2 inline-flex items-center justify-center gap-1.5"
            >
              <MessageCircle size={15} /> Escribirle
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Revisiones › Por cliente: una tarjeta por cliente con cómo ha ido su
 * semana (entrenos, media de peso, ritmo y si ha contestado la revisión).
 * Tocándola se abre el detalle: lo que contó, lo que sube y lo estancado.
 */
export default function ResumenClientes({ datos }: { datos: DatosResumen }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [abierta, setAbierta] = useState<string | null>(null);

  const ordenadas = useMemo(
    () => [...datos.filas].sort((a, b) => atencion(b) - atencion(a) || a.nombre.localeCompare(b.nombre, "es")),
    [datos.filas]
  );
  const cuenta = {
    formulario: datos.filas.filter((f) => !f.semana.contesto).length,
    ritmo: datos.filas.filter(fueraDeRitmo).length,
    entrenos: datos.filas.filter(pocosEntrenos).length,
  };
  const visibles = ordenadas.filter((f) =>
    filtro === "formulario" ? !f.semana.contesto : filtro === "ritmo" ? fueraDeRitmo(f) : filtro === "entrenos" ? pocosEntrenos(f) : true
  );
  const total = datos.filas.length;
  const enRitmo = datos.filas.filter((f) => f.semana.estadoRitmo === "en-ritmo").length;
  const conRitmo = datos.filas.filter((f) => f.semana.estadoRitmo).length;

  const chips: [Filtro, string][] = [
    ["todos", `Todos · ${total}`],
    ["formulario", `Sin revisión · ${cuenta.formulario}`],
    ["ritmo", `Fuera de ritmo · ${cuenta.ritmo}`],
    ["entrenos", `Les faltan entrenos · ${cuenta.entrenos}`],
  ];

  return (
    <>
      <div className="text-atenuado text-[13px]">
        Semana del {Number(datos.lunes.slice(8, 10))} al {diaMes(datos.domingo)}
      </div>
      <h1 className="h1 !mt-1">Revisión semanal</h1>
      <PestanasRevision activa="clientes" />

      <div className="grid grid-cols-3 gap-2 mb-3">
        <div className="tarjeta !mb-0 !p-3">
          <div className="text-atenuado text-[11.5px]">Revisiones</div>
          <div className="num-grande !text-[21px]">
            {total - cuenta.formulario}
            <span className="text-atenuado text-[14px]">/{total}</span>
          </div>
        </div>
        <div className="tarjeta !mb-0 !p-3">
          <div className="text-atenuado text-[11.5px]">En ritmo</div>
          <div className="num-grande !text-[21px]">
            {enRitmo}
            <span className="text-atenuado text-[14px]">/{conRitmo}</span>
          </div>
        </div>
        <div className="tarjeta !mb-0 !p-3">
          <div className="text-atenuado text-[11.5px]">Entrenos al día</div>
          <div className="num-grande !text-[21px]">
            {datos.filas.filter((f) => f.semana.objetivoEntrenos > 0 && !pocosEntrenos(f)).length}
            <span className="text-atenuado text-[14px]">/{datos.filas.filter((f) => f.semana.objetivoEntrenos > 0).length}</span>
          </div>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1 mb-3 -mx-1 px-1">
        {chips.map(([k, t]) => (
          <button key={k} type="button" onClick={() => setFiltro(k)} className={`chip ${filtro === k ? "chip-activo" : ""}`}>
            {t}
          </button>
        ))}
      </div>

      {visibles.length === 0 ? (
        <div className="text-atenuado text-[13.5px] py-6 text-center">Nadie en este grupo esta semana.</div>
      ) : (
        <div className="md:grid md:grid-cols-2 md:gap-x-2.5">
          {visibles.map((f) => (
            <Tarjeta key={f.id} f={f} abierta={abierta === f.id} onAlternar={() => setAbierta(abierta === f.id ? null : f.id)} />
          ))}
        </div>
      )}
    </>
  );
}
