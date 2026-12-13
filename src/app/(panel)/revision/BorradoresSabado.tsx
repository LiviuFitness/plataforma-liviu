"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Pencil, RefreshCw, Send, Sparkles, X } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { Avatar } from "@/componentes/ui";
import { avisarCambio, avisarMensaje } from "@/lib/avisos";
import { aplicarAjuste, proponerAjuste } from "@/lib/ajusteDieta";
import { subirCarga } from "@/lib/listosSubir";
import { diasHasta, sumarSemanas } from "@/lib/revisionCliente";
import { Pildora, type EstadoIA, type FichaRonda } from "./RondaRevision";

const PASO_KCAL = 25;
const TOPE_KCAL = 400;
/* Borradores que se piden a la vez: más rápido sin saturar la IA */
const A_LA_VEZ = 3;

const coma = (n: number, d = 1) => n.toFixed(d).replace(".", ",");
const signo = (n: number) => (n > 0 ? "+" : "−");

/** El ajuste de kcal que se aplicaría al aprobar (0 = dieta igual) */
export function deltaPropuesto(f: FichaRonda, ia: EstadoIA | undefined): number {
  if (!f.dieta || f.ajustadoEstaSemana !== null) return 0;
  const bruto = ia?.datos?.delta_kcal ?? f.sugerencia?.deltaKcal ?? 0;
  const redondo = Math.round(bruto / PASO_KCAL) * PASO_KCAL;
  return Math.max(-TOPE_KCAL, Math.min(TOPE_KCAL, redondo));
}

/**
 * La revisión del sábado en borradores: para cada cliente pendiente se
 * prepara a la vez el mensaje (IA) y el cambio (kcal de la dieta y las
 * cargas que ya se ha ganado). Tú lees, y apruebas uno detrás de otro;
 * «Editar» abre su revisión completa, como siempre.
 */
export default function BorradoresSabado({
  fichas,
  hoy,
  lunes,
  hastaDomingo,
  ia,
  mensajes,
  onMensaje,
  pedirIA,
  onEditar,
  aprobadas,
  onAprobada,
  onSalir,
}: {
  /** Los pendientes de esta semana, en orden */
  fichas: FichaRonda[];
  hoy: string;
  lunes: string;
  hastaDomingo: number;
  ia: Record<string, EstadoIA>;
  mensajes: Record<string, string>;
  onMensaje: (id: string, t: string) => void;
  pedirIA: (f: FichaRonda, rehacer?: boolean) => Promise<number | null>;
  onEditar: (id: string) => void;
  /* Los ya aprobados (o cerrados con «Editar»): se quedan en la lista,
   * en verde, con lo que se hizo. Viven en la ronda para no perderse al
   * ir y volver de «Editar». */
  aprobadas: Record<string, string>;
  onAprobada: (id: string, resumen: string) => void;
  onSalir: () => void;
}) {
  const [aprobando, setAprobando] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [editando, setEditando] = useState<string | null>(null);
  const lista = fichas;
  const arrancado = useRef(false);

  /* Se piden todos los borradores al entrar, de A_LA_VEZ en A_LA_VEZ.
   * Los que ya están (o se están pidiendo) no se repiten: la ronda los
   * guarda al ir y volver de «Editar». */
  useEffect(() => {
    if (arrancado.current) return;
    arrancado.current = true;
    const cola = lista.filter((f) => !ia[f.id] && !aprobadas[f.id]);
    async function trabajador() {
      while (cola.length > 0) {
        const f = cola.shift()!;
        await pedirIA(f);
      }
    }
    void Promise.all(Array.from({ length: Math.min(A_LA_VEZ, cola.length) }, trabajador));
    // Solo al entrar: los que fallen se piden con «Reintentar»
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const total = lista.length;
  const nAprobadas = Object.keys(aprobadas).length;
  const listos = lista.filter((f) => ia[f.id]?.datos).length;

  async function aprobar(f: FichaRonda) {
    setAprobando(f.id);
    setErrores((e) => ({ ...e, [f.id]: "" }));
    const supabase = crearClienteNavegador();
    const mensaje = (mensajes[f.id] ?? "").trim();
    const delta = deltaPropuesto(f, ia[f.id]);
    const fallo = (t: string) => {
      setErrores((e) => ({ ...e, [f.id]: t }));
      setAprobando(null);
    };

    /* 1. Dieta: el mismo reparto que propone la revisión completa */
    if (delta !== 0 && f.dieta) {
      const planes = [f.planes.entreno, f.planes.descanso].filter((x) => x !== null);
      const propuestas = planes.map((p) => proponerAjuste(p, delta, "repartido"));
      const ok = await aplicarAjuste(supabase, {
        clienteId: f.id,
        dietaEntreno: f.dieta,
        propuestas,
        delta,
        motivo: f.sugerencia?.texto ?? "Revisión semanal",
      });
      if (!ok) return fallo("No se pudo aplicar la dieta. Ábrela con «Editar» y revísala.");
      avisarCambio(f.id, "dieta");
    }

    /* 2. Las cargas que se ha ganado */
    let subidas = 0;
    for (const it of f.listos) {
      const r = await subirCarga(supabase, it);
      if (r !== "ok") return fallo(`No se pudo subir ${it.ejercicio}. Ábrelo con «Editar».`);
      subidas++;
    }
    if (subidas > 0) avisarCambio(f.id, "rutina");

    /* 3. El mensaje */
    if (mensaje) {
      const { error } = await supabase.from("mensajes").insert({ cliente_id: f.id, remitente: "entrenador", texto: mensaje });
      if (error) return fallo("Lo demás está aplicado, pero el mensaje no salió. Ábrelo con «Editar» y envíalo.");
      avisarMensaje([f.id]);
    }

    /* 4. Constancia y su próxima fecha, como al cerrar una revisión */
    await supabase.from("revisiones_hechas").upsert(
      { cliente_id: f.id, semana: lunes, delta_kcal: delta, subidas, mensaje: !!mensaje, nota: null },
      { onConflict: "cliente_id,semana" }
    );
    if (f.proximaRevision && diasHasta(f.proximaRevision, hoy) <= hastaDomingo) {
      await supabase.from("profiles").update({ proxima_revision: sumarSemanas(hoy, f.cadaSemanas) }).eq("id", f.id);
    }

    const partes = [
      delta !== 0 ? `${signo(delta)}${Math.abs(delta)} kcal` : "dieta igual",
      subidas > 0 ? `${subidas} ${subidas === 1 ? "subida" : "subidas"}` : null,
      mensaje ? "mensaje enviado" : null,
    ].filter(Boolean);
    setAprobando(null);
    onAprobada(f.id, partes.join(" · "));
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 mb-1">
        <h1 className="h1 !mb-0">Borradores del sábado</h1>
        <button className="ghost !px-2 flex items-center gap-1" onClick={onSalir}>
          <X size={15} /> Salir
        </button>
      </div>
      <div className="text-atenuado text-[13px] mb-3 leading-snug">
        Cada cliente con su mensaje y su cambio ya preparados. Léelo y aprueba; si algo no te convence, «Editar» abre su revisión completa.
      </div>

      <div className="tarjeta tarjeta-verde !p-4">
        <div className="flex items-baseline gap-2 mb-2 flex-wrap">
          <span className="num-grande !text-[30px]">{nAprobadas}</span>
          <span className="text-texto-2 text-[13.5px]">
            de {total} aprobadas{listos < total ? ` · preparando ${total - listos}…` : ""}
          </span>
        </div>
        <div className="barra-capsula !h-1.5">
          <div className="barra-capsula-relleno" style={{ width: `${total ? (nAprobadas / total) * 100 : 0}%`, background: "var(--color-verde)" }} />
        </div>
      </div>

      {lista.map((f) => {
        const estado = ia[f.id];
        const hecha = aprobadas[f.id];
        const delta = deltaPropuesto(f, estado);
        const texto = mensajes[f.id] ?? "";
        const sinDatos = !f.tienePeso && f.cuestionario.length === 0;

        if (hecha) {
          return (
            <div key={f.id} className="superficie px-4 py-3 mb-2 flex items-center gap-3">
              <Avatar nombre={f.nombre} tamano={34} foto={f.avatar} />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-[14.5px] leading-tight break-words">{f.nombre}</div>
                <div className="text-texto-2 text-[12.5px] break-words">{hecha}</div>
              </div>
              <Check size={18} strokeWidth={3} className="text-verde shrink-0" />
            </div>
          );
        }

        return (
          <section key={f.id} className="tarjeta !p-4">
            <div className="flex items-center gap-3 mb-2.5">
              <Avatar nombre={f.nombre} tamano={38} foto={f.avatar} />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-[15px] leading-tight break-words">{f.nombre}</div>
                <div className="text-atenuado text-[12.5px] leading-snug">
                  {f.objetivoEntrenos > 0 ? `${f.entrenos}/${f.objetivoEntrenos} entrenos` : `${f.entrenos} entrenos`}
                  {f.pesoMedio !== null ? ` · ${coma(f.pesoMedio)} kg` : ""}
                  {f.variacionPct !== null ? ` (${signo(f.variacionPct)}${coma(Math.abs(f.variacionPct))} %)` : ""}
                </div>
              </div>
            </div>

            {sinDatos && (
              <div className="text-aviso text-[12.5px] mb-2 flex items-center gap-1.5">
                <AlertCircle size={13} /> Sin peso ni cuestionario esta semana
              </div>
            )}

            {estado?.cargando && !estado.datos ? (
              <div className="text-atenuado text-[13px] flex items-center gap-1.5 py-3">
                <Sparkles size={14} className="text-acento animate-pulse" /> Preparando su mensaje…
              </div>
            ) : editando === f.id ? (
              <textarea
                className="input w-full !text-[13.5px] leading-snug mb-2"
                rows={5}
                value={texto}
                autoFocus
                onChange={(e) => onMensaje(f.id, e.target.value)}
                onBlur={() => setEditando(null)}
              />
            ) : texto ? (
              <button
                className="w-full text-left text-[13.5px] leading-snug bg-campo border border-borde rounded-[12px] px-3 py-2.5 mb-2 whitespace-pre-wrap break-words cursor-text"
                onClick={() => setEditando(f.id)}
                title="Tocar para cambiar el texto"
              >
                {texto}
              </button>
            ) : (
              <div className="text-atenuado text-[13px] py-2 flex items-center gap-2">
                {estado?.error ? `No se pudo preparar: ${estado.error}` : "Sin mensaje"}
                <button className="mini !flex items-center gap-1" onClick={() => void pedirIA(f, true)}>
                  <RefreshCw size={12} /> Reintentar
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 flex-wrap mb-3">
              {!f.dieta ? (
                <Pildora color="var(--color-atenuado)">Sin dieta</Pildora>
              ) : f.ajustadoEstaSemana !== null ? (
                <Pildora color="var(--color-atenuado)">Dieta ya ajustada esta semana</Pildora>
              ) : delta === 0 ? (
                <Pildora color="var(--color-verde)">Dieta igual</Pildora>
              ) : (
                <Pildora color={delta < 0 ? "var(--color-aviso)" : "var(--color-acento)"}>
                  Dieta {signo(delta)}
                  {Math.abs(delta)} kcal
                </Pildora>
              )}
              {f.listos.map((it) => (
                <Pildora key={it.clave} color="var(--color-acento)">
                  {it.ejercicio} {coma(it.kgActual, 1).replace(",0", "")} → {coma(it.kgNuevo, 1).replace(",0", "")} kg
                </Pildora>
              ))}
            </div>

            {errores[f.id] && (
              <div className="text-peligro text-[12.5px] mb-2 flex items-start gap-1.5">
                <AlertCircle size={13} className="shrink-0 mt-[2px]" />
                <span>{errores[f.id]}</span>
              </div>
            )}

            <div className="flex items-center gap-2 justify-end flex-wrap">
              {texto && (
                <button className="chip !flex items-center gap-1.5 whitespace-nowrap" onClick={() => void pedirIA(f, true)} disabled={!!estado?.cargando}>
                  <RefreshCw size={14} /> Otro texto
                </button>
              )}
              <button className="chip !flex items-center gap-1.5 whitespace-nowrap" onClick={() => onEditar(f.id)}>
                <Pencil size={13} /> Editar
              </button>
              <button
                className="chip chip-activo !flex items-center gap-1.5 whitespace-nowrap"
                disabled={aprobando !== null || (!!estado?.cargando && !estado.datos)}
                onClick={() => void aprobar(f)}
              >
                <Send size={13} /> {aprobando === f.id ? "Aprobando…" : texto ? "Aprobar y enviar" : "Aprobar"}
              </button>
            </div>
          </section>
        );
      })}

      {total > 0 && nAprobadas === total && (
        <div className="tarjeta text-verde text-[14px] font-semibold flex items-center gap-2">
          <Check size={16} strokeWidth={3} /> Sábado cerrado: todas aprobadas
        </div>
      )}
    </>
  );
}
