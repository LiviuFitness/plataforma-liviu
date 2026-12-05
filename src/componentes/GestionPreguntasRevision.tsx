"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ChevronRight, X } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import Switch from "@/componentes/Switch";
import { BLOQUES, diaCorto, type PreguntaSemanal, type TipoPregunta } from "@/lib/revisionSemanal";

const NOMBRE_TIPO: Record<TipoPregunta, string> = {
  escala: "1 a 10",
  opciones: "Opciones",
  numero: "Número",
  texto: "Texto",
};

/**
 * Biblioteca › Preguntas › Semanal: las fijas salen cada semana; de las
 * «de la semana» salen 2 cada sábado, por turnos, sin repetir ninguna
 * hasta que hayan salido todas (como el script de Google Forms).
 */
export default function GestionPreguntasRevision({
  preguntas: iniciales,
  estaSemana,
  calendario,
}: {
  preguntas: PreguntaSemanal[];
  /** Ids de las 2 rotativas de esta semana */
  estaSemana: string[];
  /** id → sábado (ISO) en que sale */
  calendario: Record<string, string>;
}) {
  const router = useRouter();
  const [preguntas, setPreguntas] = useState(iniciales);
  const [editando, setEditando] = useState<PreguntaSemanal | "nueva" | null>(null);
  const [error, setError] = useState("");

  const fijas = preguntas.filter((p) => !p.rotativa && p.clave !== null).sort((a, b) => a.orden - b.orden);
  /* Las 4 genéricas de antes (sin clave) solo se ven si alguien las reactiva */
  const antiguas = preguntas.filter((p) => !p.rotativa && p.clave === null);
  const rotativas = preguntas
    .filter((p) => p.rotativa)
    .sort((a, b) => {
      const ea = estaSemana.includes(a.id) ? 0 : 1;
      const eb = estaSemana.includes(b.id) ? 0 : 1;
      if (ea !== eb) return ea - eb;
      if (a.activa !== b.activa) return a.activa ? -1 : 1;
      const ca = calendario[a.id] ?? "9999";
      const cb = calendario[b.id] ?? "9999";
      return ca === cb ? a.orden - b.orden : ca < cb ? -1 : 1;
    });

  async function guardar(p: Partial<PreguntaSemanal> & { id?: string }) {
    setError("");
    const supabase = crearClienteNavegador();
    const datos = {
      texto: p.texto,
      titulo_corto: p.titulo_corto ?? null,
      ayuda: p.ayuda ?? null,
      tipo: p.tipo,
      bloque: p.bloque,
      bajo: p.bajo ?? null,
      alto: p.alto ?? null,
      opciones: p.tipo === "opciones" ? p.opciones ?? [] : null,
      rotativa: p.rotativa,
      activa: p.activa,
    };
    if (p.id) {
      const { error: e } = await supabase.from("preguntas_revision").update(datos).eq("id", p.id);
      if (e) return setError("No se pudo guardar. Inténtalo de nuevo.");
      setPreguntas((xs) => xs.map((x) => (x.id === p.id ? ({ ...x, ...datos } as PreguntaSemanal) : x)));
    } else {
      const orden = Math.max(0, ...preguntas.filter((x) => x.rotativa === p.rotativa).map((x) => x.orden)) + 1;
      const clave = `propia_${Date.now()}`;
      const { data, error: e } = await supabase
        .from("preguntas_revision")
        .insert({ ...datos, orden, clave })
        .select("*")
        .single();
      if (e || !data) return setError("No se pudo añadir. Inténtalo de nuevo.");
      setPreguntas((xs) => [...xs, data as PreguntaSemanal]);
    }
    setEditando(null);
    router.refresh();
  }

  async function alternar(p: PreguntaSemanal, activa: boolean) {
    setPreguntas((xs) => xs.map((x) => (x.id === p.id ? { ...x, activa } : x)));
    await crearClienteNavegador().from("preguntas_revision").update({ activa }).eq("id", p.id);
    router.refresh();
  }

  return (
    <>
      <div className="flex gap-2 mb-3">
        <Link href="/cuestionario" className="chip chip-activo">
          Semanal
        </Link>
        <Link href="/cuestionario-alta" className="chip">
          De alta
        </Link>
      </div>
      <h1 className="h1 !mb-0">Revisión semanal</h1>
      <div className="sub mb-4">
        La responden el sábado o el domingo desde Mi progreso. El sábado a las 8 les llega un aviso.
      </div>

      {error && (
        <div className="text-peligro text-[13.5px] mb-3 flex items-start gap-1.5">
          <AlertCircle size={14} className="shrink-0 mt-[3px]" />
          <span className="min-w-0">{error}</span>
        </div>
      )}

      <section className="tarjeta">
        <div className="titulo-tarjeta">FIJAS · SALEN CADA SEMANA</div>
        {fijas.map((p) => (
          <Fila key={p.id} p={p} etiqueta={NOMBRE_TIPO[p.tipo]} onAbrir={() => setEditando(p)} />
        ))}
      </section>

      <section className="tarjeta">
        <div className="titulo-tarjeta">PREGUNTAS DE LA SEMANA · 2 CADA SÁBADO</div>
        <div className="text-atenuado text-[12.5px] -mt-1 mb-1.5">
          Van por turnos: no se repite ninguna hasta que hayan salido todas.
        </div>
        {rotativas.map((p) => {
          const esta = estaSemana.includes(p.id);
          const etiqueta = !p.activa ? "Apagada" : esta ? "Esta semana" : calendario[p.id] ? `Sale el ${diaCorto(calendario[p.id])}` : "—";
          return <Fila key={p.id} p={p} etiqueta={etiqueta} destacada={esta} onAbrir={() => setEditando(p)} />;
        })}
        <button className="ghost w-full mt-3" onClick={() => setEditando("nueva")}>
          + Añadir pregunta
        </button>
      </section>

      {antiguas.length > 0 && (
        <section className="tarjeta">
          <div className="titulo-tarjeta">LAS DE ANTES · APAGADAS</div>
          {antiguas.map((p) => (
            <div key={p.id} className="flex items-center gap-3 py-2.5 border-b border-borde last:border-0">
              <div className="flex-1 min-w-0 text-[13.5px] break-words">{p.texto}</div>
              <Switch checked={p.activa} onChange={(v) => alternar(p, v)} label={p.activa ? "Activa" : "Apagada"} />
            </div>
          ))}
        </section>
      )}

      {editando && (
        <HojaPregunta
          inicial={editando === "nueva" ? null : editando}
          onCerrar={() => setEditando(null)}
          onGuardar={guardar}
        />
      )}
    </>
  );
}

function Fila({
  p,
  etiqueta,
  destacada,
  onAbrir,
}: {
  p: PreguntaSemanal;
  etiqueta: string;
  destacada?: boolean;
  onAbrir: () => void;
}) {
  return (
    <button
      className={`w-full text-left flex items-center gap-3 py-2.5 border-b border-borde last:border-0 anim-pulsable ${
        p.activa ? "" : "opacity-50"
      }`}
      onClick={onAbrir}
    >
      <span className="flex-1 min-w-0">
        <span className="block text-[14px] leading-snug break-words">{p.rotativa ? p.texto : p.titulo_corto ?? p.texto}</span>
        {!p.rotativa && <span className="block text-atenuado text-[12px]">{p.bloque}</span>}
      </span>
      <span
        className={`shrink-0 text-[11.5px] rounded-full px-2 py-0.5 border whitespace-nowrap ${
          destacada ? "bg-acento text-fondo border-acento font-bold" : "border-borde text-atenuado"
        }`}
      >
        {etiqueta}
      </span>
      <ChevronRight size={15} className="text-atenuado shrink-0" />
    </button>
  );
}

function HojaPregunta({
  inicial,
  onCerrar,
  onGuardar,
}: {
  inicial: PreguntaSemanal | null;
  onCerrar: () => void;
  onGuardar: (p: Partial<PreguntaSemanal> & { id?: string }) => Promise<void>;
}) {
  const [p, setP] = useState<Partial<PreguntaSemanal>>(
    inicial ?? { texto: "", tipo: "texto", bloque: "Tu espacio", rotativa: true, activa: true, opciones: [] }
  );
  const [guardando, setGuardando] = useState(false);
  const poner = (c: Partial<PreguntaSemanal>) => setP((x) => ({ ...x, ...c }));

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center" onClick={onCerrar}>
      <div
        className="bg-panel border border-borde rounded-t-2xl sm:rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-3">
          <div className="font-semibold text-[16px]">{inicial ? "Editar pregunta" : "Nueva pregunta"}</div>
          <button className="mini" onClick={onCerrar} aria-label="Cerrar">
            <X size={14} />
          </button>
        </div>

        {!inicial && (
          <div className="flex gap-2 mb-3">
            <button className={`chip ${p.rotativa ? "chip-activo" : ""}`} onClick={() => poner({ rotativa: true, bloque: "Tu espacio" })}>
              De la semana
            </button>
            <button className={`chip ${!p.rotativa ? "chip-activo" : ""}`} onClick={() => poner({ rotativa: false })}>
              Fija
            </button>
          </div>
        )}

        <label className="text-[13px] text-texto-2 block mb-1">Pregunta</label>
        <textarea className="input" rows={3} value={p.texto ?? ""} onChange={(e) => poner({ texto: e.target.value })} />
        <label className="text-[13px] text-texto-2 block mb-1">Ayuda debajo (opcional)</label>
        <textarea className="input" rows={2} value={p.ayuda ?? ""} onChange={(e) => poner({ ayuda: e.target.value || null })} />

        {!p.rotativa && (
          <>
            <label className="text-[13px] text-texto-2 block mb-1">Nombre corto (para tu resumen)</label>
            <input className="input" value={p.titulo_corto ?? ""} onChange={(e) => poner({ titulo_corto: e.target.value || null })} />
            <label className="text-[13px] text-texto-2 block mb-1">Bloque</label>
            <div className="flex flex-wrap gap-2 mb-3">
              {BLOQUES.map((b) => (
                <button key={b} className={`chip ${p.bloque === b ? "chip-activo" : ""}`} onClick={() => poner({ bloque: b })}>
                  {b}
                </button>
              ))}
            </div>
            <label className="text-[13px] text-texto-2 block mb-1">Tipo de respuesta</label>
            <div className="flex flex-wrap gap-2 mb-3">
              {(Object.keys(NOMBRE_TIPO) as TipoPregunta[]).map((t) => (
                <button key={t} className={`chip ${p.tipo === t ? "chip-activo" : ""}`} onClick={() => poner({ tipo: t })}>
                  {NOMBRE_TIPO[t]}
                </button>
              ))}
            </div>
            {p.tipo === "escala" && (
              <div className="grid grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label className="text-[13px] text-texto-2 block mb-1">El 1 es…</label>
                  <input className="input" value={p.bajo ?? ""} onChange={(e) => poner({ bajo: e.target.value || null })} />
                </div>
                <div className="min-w-0">
                  <label className="text-[13px] text-texto-2 block mb-1">El 10 es…</label>
                  <input className="input" value={p.alto ?? ""} onChange={(e) => poner({ alto: e.target.value || null })} />
                </div>
              </div>
            )}
            {p.tipo === "opciones" && (
              <>
                <label className="text-[13px] text-texto-2 block mb-1">Opciones (una por línea)</label>
                <textarea
                  className="input"
                  rows={4}
                  value={(p.opciones ?? []).join("\n")}
                  onChange={(e) => poner({ opciones: e.target.value.split("\n") })}
                />
              </>
            )}
          </>
        )}

        <div className="flex items-center justify-between py-2 mb-2">
          <span className="text-[14px]">{p.activa ? "Activa" : "Apagada (no sale)"}</span>
          <Switch checked={!!p.activa} onChange={(v) => poner({ activa: v })} label={p.activa ? "Activa" : "Apagada"} />
        </div>

        <button
          className="cta !mb-0"
          disabled={guardando || !(p.texto ?? "").trim()}
          onClick={async () => {
            setGuardando(true);
            await onGuardar({
              ...p,
              texto: (p.texto ?? "").trim(),
              opciones: (p.opciones ?? []).map((o) => o.trim()).filter(Boolean),
              id: inicial?.id,
            });
            setGuardando(false);
          }}
        >
          {guardando ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </div>
  );
}
