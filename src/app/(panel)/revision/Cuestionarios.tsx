"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, BellOff, Check, ChevronDown, MessageCircle } from "lucide-react";
import { Avatar } from "@/componentes/ui";
import PestanasRevision from "./PestanasRevision";
import type { DatosCuestionarios, FilaCuestionario } from "@/lib/cuestionariosPanel";

const diaCorto = (iso: string) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });
const ahoraMs = () => Date.now();
const hora = (t: number) => new Date(t).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

/**
 * Revisiones › Cuestionarios: quién ha enviado la revisión de la semana
 * (con sus respuestas) y quién no, con recordatorio en un toque.
 */
export default function Cuestionarios({ datos }: { datos: DatosCuestionarios }) {
  const { semana, semanas, abierta, ultimoDia, filas } = datos;
  const clave = `recordados-revision:${semana}`;
  const [recordados, setRecordados] = useState<Record<string, number>>({});
  const [sinAvisosApi, setSinAvisosApi] = useState<Set<string>>(new Set());
  const [enviando, setEnviando] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador
      setRecordados(JSON.parse(localStorage.getItem(clave) ?? "{}") as Record<string, number>);
    } catch {
      /* sin almacenamiento */
    }
  }, [clave]);

  const enviados = filas.filter((f) => f.enviado);
  const pendientes = filas.filter((f) => !f.enviado);
  const sinAvisos = (f: FilaCuestionario) => f.sinAvisos || sinAvisosApi.has(f.id);
  const porRecordar = pendientes.filter((f) => !sinAvisos(f) && !recordados[f.id]);

  async function recordar(ids: string[], quien: string) {
    if (ids.length === 0) return;
    setEnviando(quien);
    setAviso("");
    try {
      const r = await fetch("/api/avisos/revision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clienteIds: ids, ultimoDia }),
      });
      const j = (await r.json()) as { ok: boolean; enviados?: number; sinAvisos?: string[] };
      if (!j.ok) throw new Error();
      const sin = new Set(j.sinAvisos ?? []);
      const ahora = ahoraMs();
      const nuevos = { ...recordados };
      for (const id of ids) if (!sin.has(id)) nuevos[id] = ahora;
      setRecordados(nuevos);
      setSinAvisosApi((prev) => new Set([...prev, ...sin]));
      try {
        localStorage.setItem(clave, JSON.stringify(nuevos));
      } catch {
        /* nada */
      }
      const llegaron = ids.length - sin.size;
      setAviso(
        sin.size > 0
          ? `Recordatorio enviado a ${llegaron}. ${sin.size === 1 ? "1 no tiene" : `${sin.size} no tienen`} avisos activados: escríbeles por el chat.`
          : `Recordatorio enviado a ${llegaron === 1 ? "1 cliente" : `${llegaron} clientes`}.`
      );
    } catch {
      setAviso("No se ha podido enviar. Inténtalo de nuevo.");
    }
    setEnviando(null);
  }

  const pct = filas.length ? Math.round((enviados.length / filas.length) * 100) : 0;

  return (
    <>
      <h1 className="h1 !mt-1">Revisión semanal</h1>
      <PestanasRevision activa="cuestionarios" />

      <div className="flex gap-1.5 flex-wrap mb-3">
        {semanas.map((s, i) => (
          <Link
            key={s}
            href={`/revision?vista=cuestionarios&semana=${s}`}
            className={`chip !text-[12.5px] ${s === semana ? "chip-activo" : ""}`}
          >
            {i === 0 ? `Semana del ${diaCorto(s)}` : diaCorto(s)}
          </Link>
        ))}
      </div>

      <div className="superficie px-4 py-3.5 mb-4">
        <div className="flex items-baseline justify-between gap-2">
          <div className="font-bold text-[17px] tabular-nums">
            {enviados.length} de {filas.length} enviados
          </div>
          <div className={`text-[12.5px] ${ultimoDia ? "text-aviso font-semibold" : "text-atenuado"}`}>
            {abierta ? (ultimoDia ? "Último día · hoy 23:59" : "Abierto hasta el lunes 23:59") : "Cerrado"}
          </div>
        </div>
        <div className="h-2 rounded-full bg-campo mt-2 overflow-hidden">
          <div className="h-full bg-verde rounded-full" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {aviso && <div className="banner banner-aviso !mb-3 text-[13px]">{aviso}</div>}

      {/* ---------- Sin enviar ---------- */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="titulo-tarjeta !mb-0">SIN ENVIAR · {pendientes.length}</div>
        {abierta && porRecordar.length > 0 && (
          <button
            className="cta !mb-0 !py-2 !px-3.5 !text-[13px] !w-auto flex items-center gap-1.5"
            disabled={enviando !== null}
            onClick={() => void recordar(porRecordar.map((f) => f.id), "todos")}
          >
            <Bell size={14} /> {enviando === "todos" ? "Enviando…" : `Recordar a todos (${porRecordar.length})`}
          </button>
        )}
      </div>
      {pendientes.length === 0 && (
        <div className="superficie px-4 py-3 mb-5 text-[13.5px] text-verde">¡Todos lo han enviado! 🎉</div>
      )}
      <div className="mb-5">
        {pendientes.map((f) => (
          <div key={f.id} className="fila !cursor-default !py-2.5">
            <Avatar nombre={f.nombre} tamano={34} foto={f.foto} />
            <div className="flex-1 min-w-0">
              <Link href={`/clientes/${f.id}`} className="font-semibold text-[14.5px] leading-tight break-words">
                {f.nombre}
              </Link>
              {sinAvisos(f) && (
                <div className="text-atenuado text-[12px] flex items-center gap-1">
                  <BellOff size={11} /> Sin avisos en su móvil
                </div>
              )}
            </div>
            {!abierta ? (
              <span className="text-atenuado text-[12.5px] shrink-0">No enviado</span>
            ) : sinAvisos(f) ? (
              <Link href={`/clientes/${f.id}?vista=chat`} className="chip !text-[12.5px] !flex items-center gap-1.5 shrink-0">
                <MessageCircle size={13} /> Escribirle
              </Link>
            ) : recordados[f.id] ? (
              <button
                className="chip !text-[12.5px] !flex items-center gap-1.5 shrink-0 text-verde"
                title="Volver a recordar"
                disabled={enviando !== null}
                onClick={() => void recordar([f.id], f.id)}
              >
                <Check size={13} /> Recordado {hora(recordados[f.id])}
              </button>
            ) : (
              <button
                className="chip !text-[12.5px] !flex items-center gap-1.5 shrink-0"
                disabled={enviando !== null}
                onClick={() => void recordar([f.id], f.id)}
              >
                <Bell size={13} /> {enviando === f.id ? "Enviando…" : "Recordar"}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* ---------- Enviados ---------- */}
      <div className="titulo-tarjeta !mb-2">ENVIADOS · {enviados.length}</div>
      {enviados.map((f) => {
        const abiertoEste = abierto === f.id;
        return (
          <div key={f.id} className="tarjeta !mb-2 !p-0 overflow-hidden">
            <button
              className="w-full flex items-center gap-3 px-4 py-3 text-left"
              onClick={() => setAbierto(abiertoEste ? null : f.id)}
              aria-expanded={abiertoEste}
            >
              <Avatar nombre={f.nombre} tamano={34} foto={f.foto} />
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-[14.5px] leading-tight break-words">{f.nombre}</div>
                <div className="text-atenuado text-[12px] first-letter:uppercase">{f.enviadoEn}</div>
                {f.escalas.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {f.escalas.map((e) => (
                      <span key={e.titulo} className="text-[11.5px] rounded-md px-1.5 py-0.5 bg-campo border border-borde tabular-nums">
                        {e.titulo} <b>{e.valor}</b>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <ChevronDown size={16} className={`text-atenuado shrink-0 transition-transform ${abiertoEste ? "rotate-180" : ""}`} />
            </button>
            {abiertoEste && (
              <div className="px-4 pb-3.5 border-t border-borde">
                {f.respuestas.map((r, i) => (
                  <div key={i} className="pt-2.5">
                    <div className="text-atenuado text-[12px] leading-snug">{r.pregunta}</div>
                    <div className="text-[14px] leading-snug whitespace-pre-wrap break-words">{r.respuesta}</div>
                  </div>
                ))}
                <div className="flex gap-2 mt-3">
                  <Link href={`/clientes/${f.id}`} className="chip !text-[12.5px]">
                    Ver ficha
                  </Link>
                  <Link href={`/clientes/${f.id}?vista=chat`} className="chip !text-[12.5px] !flex items-center gap-1.5">
                    <MessageCircle size={13} /> Escribirle
                  </Link>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
