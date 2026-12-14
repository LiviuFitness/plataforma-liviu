"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Check, MessageSquareText, AlertCircle } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { IconoTarjeta } from "@/componentes/ui";
import type { RespuestaRevision } from "@/lib/tipos";
import { BLOQUES, diaCorto, type PreguntaSemanal } from "@/lib/revisionSemanal";

/** La revisión semanal: su Google Forms dentro de la app. 14 preguntas
 * fijas (escala 1-10, opciones, número o texto) y 2 «de la semana» que
 * van por turnos.
 *
 * Solo se puede responder SÁBADO o DOMINGO, o el LUNES con retraso (cuenta
 * como la semana anterior): la revisión mira la semana entera. La comprobación es con la hora del propio móvil: el servidor
 * va en UTC y un sábado a las 00:30 en España allí todavía es viernes. */
export default function CuestionarioSemanal({
  clienteId,
  preguntas,
  rotativasIds,
  respuestasSemana,
  semanaActualISO,
  siempreAbierta = false,
}: {
  clienteId: string;
  /** Las de esta semana, ya en el orden del formulario */
  preguntas: PreguntaSemanal[];
  rotativasIds: string[];
  respuestasSemana: RespuestaRevision[];
  semanaActualISO: string;
  /** Solo la maqueta: abierta aunque no sea fin de semana */
  siempreAbierta?: boolean;
}) {
  const router = useRouter();
  const diaSemana = new Date().getDay();
  const esFinDeSemana = siempreAbierta || diaSemana === 6 || diaSemana === 0 || diaSemana === 1;
  const respuestasPorPregunta = new Map(respuestasSemana.map((r) => [r.pregunta_id, r.respuesta]));
  const enviada = preguntas.length > 0 && respuestasSemana.length > 0;
  const rotativas = new Set(rotativasIds);

  const [abierto, setAbierto] = useState(false);
  const [editando, setEditando] = useState(!enviada && esFinDeSemana);
  const [valores, setValores] = useState<Record<string, string>>(() => {
    const inicial: Record<string, string> = {};
    for (const p of preguntas) inicial[p.id] = respuestasPorPregunta.get(p.id) ?? "";
    return inicial;
  });
  const [faltan, setFaltan] = useState<Set<string>>(new Set());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const raiz = useRef<HTMLElement>(null);

  /* El aviso del sábado abre /mi-progreso?revision=1: se abre sola */
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("revision") === "1" && esFinDeSemana) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAbierto(true);
      setTimeout(() => raiz.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    }
  }, [esFinDeSemana]);

  if (preguntas.length === 0) return null;

  const obligatoria = (p: PreguntaSemanal) => p.tipo !== "texto";
  const poner = (id: string, v: string) => {
    setValores((x) => ({ ...x, [id]: v }));
    if (faltan.has(id)) setFaltan((f) => new Set([...f].filter((k) => k !== id)));
  };

  async function enviar() {
    setError("");
    const sinResponder = preguntas.filter((p) => obligatoria(p) && !(valores[p.id] ?? "").trim());
    if (sinResponder.length > 0) {
      setFaltan(new Set(sinResponder.map((p) => p.id)));
      setError(
        sinResponder.length === 1
          ? "Te falta 1 pregunta por responder."
          : `Te faltan ${sinResponder.length} preguntas por responder.`
      );
      document.getElementById(`pregunta-${sinResponder[0].id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const respuestas = preguntas
      .map((p) => ({ pregunta_id: p.id, respuesta: (valores[p.id] ?? "").trim() }))
      .filter((r) => r.respuesta !== "");
    setGuardando(true);
    const supabase = crearClienteNavegador();
    const { error: e } = await supabase.from("respuestas_revision").upsert(
      respuestas.map((r) => ({
        cliente_id: clienteId,
        pregunta_id: r.pregunta_id,
        semana: semanaActualISO,
        respuesta: r.respuesta,
        actualizado_en: new Date().toISOString(),
      })),
      { onConflict: "cliente_id,pregunta_id,semana" }
    );
    setGuardando(false);
    if (e) {
      setError("No se pudo enviar. Inténtalo de nuevo.");
      return;
    }
    setEditando(false);
    setAbierto(false);
    router.refresh();
  }

  if (!esFinDeSemana && !enviada) {
    return (
      <div className="fila !cursor-default opacity-70">
        <CalendarClock size={17} className="text-atenuado shrink-0" />
        <div className="flex-1 min-w-0 text-[13.5px] text-atenuado">
          Tu revisión de la semana se abre el sábado
        </div>
      </div>
    );
  }

  if (!abierto) {
    return (
      <section className={`tarjeta flex items-center gap-3 ${enviada ? "" : "tarjeta-acento"}`}>
        <IconoTarjeta
          Icono={enviada ? Check : MessageSquareText}
          color={enviada ? "var(--color-verde)" : "var(--color-acento)"}
        />
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-[14.5px] leading-tight">
            {enviada ? "Revisión enviada" : "Tu revisión de la semana"}
          </span>
          <span className="block text-atenuado text-[12.5px] leading-snug">
            {enviada
              ? "Toca para ver tus respuestas"
              : diaSemana === 1
                ? "Último día: hasta hoy a las 23:59"
                : "Abierta hasta el lunes a las 23:59"}
          </span>
        </span>
        <button
          className={enviada ? "ghost shrink-0" : "cta !w-auto !mb-0 !px-4 !py-2 shrink-0"}
          onClick={() => setAbierto(true)}
        >
          {enviada ? "Ver" : "Empezar"}
        </button>
      </section>
    );
  }

  const bloques = BLOQUES.map((b) => ({ bloque: b, preguntas: preguntas.filter((p) => (p.bloque ?? "Tu espacio") === b) })).filter(
    (b) => b.preguntas.length > 0
  );
  const respondida = (p: PreguntaSemanal) => !!(valores[p.id] ?? "").trim();
  const bloqueHecho = (ps: PreguntaSemanal[]) =>
    ps.some(obligatoria) ? ps.filter(obligatoria).every(respondida) : ps.some(respondida);

  return (
    <section className="tarjeta scroll-mt-20" ref={raiz}>
      <div className="flex justify-between items-center gap-2 mb-2">
        <div className="titulo-tarjeta !mb-0 min-w-0">REVISIÓN · SEMANA DEL {diaCorto(semanaActualISO).toUpperCase()}</div>
        <button className="ghost shrink-0" onClick={() => setAbierto(false)}>
          Cerrar
        </button>
      </div>

      {!editando ? (
        <>
          <div className="text-verde text-[13.5px] mb-2">Enviada ✓</div>
          {preguntas.map((p) => (
            <div key={p.id} className="border-b border-borde last:border-0 py-2">
              <div className="text-atenuado text-[12.5px] break-words">{p.titulo_corto ?? p.texto}</div>
              <div className="text-[13.5px] mt-0.5 break-words whitespace-pre-line">
                {respuestasPorPregunta.get(p.id) || "Sin responder"}
              </div>
            </div>
          ))}
          {esFinDeSemana ? (
            <button className="ghost w-full mt-2" onClick={() => setEditando(true)}>
              Cambiar respuestas
            </button>
          ) : (
            <p className="text-atenuado text-[12.5px] mt-2">La próxima se abre el sábado.</p>
          )}
        </>
      ) : (
        <>
          <div className="flex gap-1.5 mb-4" aria-hidden>
            {bloques.map((b) => (
              <span
                key={b.bloque}
                className={`h-1 flex-1 rounded-full ${bloqueHecho(b.preguntas) ? "bg-acento" : "bg-campo"}`}
              />
            ))}
          </div>

          {bloques.map((b, i) => (
            <div key={b.bloque} className="mb-2">
              <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado uppercase mb-2.5">
                {i + 1} · {b.bloque}
                <span className="flex-1 h-px bg-borde" />
              </div>
              {b.preguntas.map((p) => (
                <Pregunta
                  key={p.id}
                  p={p}
                  deLaSemana={rotativas.has(p.id)}
                  valor={valores[p.id] ?? ""}
                  falta={faltan.has(p.id)}
                  onCambio={(v) => poner(p.id, v)}
                />
              ))}
            </div>
          ))}

          {error && (
            <div className="text-peligro text-[13.5px] mb-2 flex items-start gap-1.5">
              <AlertCircle size={14} className="shrink-0 mt-[3px]" />
              <span className="min-w-0">{error}</span>
            </div>
          )}
          <button className="cta !mb-0" onClick={enviar} disabled={guardando}>
            {guardando ? "Enviando…" : "Enviar revisión"}
          </button>
        </>
      )}
    </section>
  );
}

function Pregunta({
  p,
  deLaSemana,
  valor,
  falta,
  onCambio,
}: {
  p: PreguntaSemanal;
  deLaSemana: boolean;
  valor: string;
  falta: boolean;
  onCambio: (v: string) => void;
}) {
  return (
    <div id={`pregunta-${p.id}`} className="mb-5 scroll-mt-24">
      {deLaSemana && (
        <span className="inline-block text-[10.5px] font-bold uppercase tracking-[0.04em] rounded px-1.5 py-0.5 mb-1.5 bg-acento text-fondo">
          Pregunta de la semana
        </span>
      )}
      <div className={`font-semibold text-[14.5px] leading-snug break-words ${falta ? "text-peligro" : ""}`}>{p.texto}</div>
      {p.ayuda && <div className="text-atenuado text-[12.5px] leading-snug mt-0.5 break-words">{p.ayuda}</div>}
      <div className="mt-2">
        {p.tipo === "escala" && (
          <>
            <div className="grid grid-cols-10 gap-1">
              {Array.from({ length: 10 }, (_, k) => String(k + 1)).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onCambio(n)}
                  aria-pressed={valor === n}
                  className={`h-10 rounded-lg border text-[14px] font-semibold tabular-nums ${
                    valor === n ? "bg-acento text-fondo border-acento" : "bg-campo border-borde"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
            {(p.bajo || p.alto) && (
              <div className="flex justify-between gap-3 text-atenuado text-[11.5px] mt-1 leading-snug">
                <span className="min-w-0 break-words">1 · {p.bajo}</span>
                <span className="min-w-0 break-words text-right">10 · {p.alto}</span>
              </div>
            )}
          </>
        )}
        {p.tipo === "opciones" && (
          <div className="flex flex-col gap-2">
            {(p.opciones ?? []).map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => onCambio(o)}
                aria-pressed={valor === o}
                className={`text-left rounded-xl border px-3.5 py-3 text-[14px] leading-snug break-words ${
                  valor === o ? "border-acento bg-acento/10" : "border-borde bg-campo"
                }`}
              >
                {o}
              </button>
            ))}
          </div>
        )}
        {p.tipo === "numero" && (
          <input
            className="input !mb-0"
            inputMode="numeric"
            placeholder="Ejemplo: 8500"
            value={valor}
            onChange={(e) => onCambio(e.target.value.replace(/[^\d]/g, ""))}
          />
        )}
        {p.tipo === "texto" && (
          <textarea
            className="input !mb-0"
            rows={3}
            placeholder="Escribe aquí…"
            value={valor}
            onChange={(e) => onCambio(e.target.value)}
          />
        )}
      </div>
    </div>
  );
}
