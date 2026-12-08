"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, ListChecks, MessageCircle } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import HojaMensaje from "@/componentes/HojaMensaje";
import type { DatosMensaje, MensajeGuardado } from "@/lib/mensajesGuardados";

export type GrupoTarea = "urgente" | "semana" | "seguimiento";

export interface TareaHoy {
  /** Única por cada vez que pasa: «meso:<id>:<semana>». Marcada una vez,
   * no vuelve a salir hasta que cambie (otro meso, otro entreno…). */
  clave: string;
  grupo: GrupoTarea;
  clienteId: string | null;
  nombre: string;
  texto: string;
  pill?: { tono: "rojo" | "ambar"; texto: string };
  accion: { texto: string; href: string; tono: "azul" | "verde" };
  /** Enlace a la ficha para pausarlo (solo en «no apunta») */
  pausar?: string;
  /** Mensaje guardado: «Mensaje» abre la hoja con el que le toca ya
   * rellenado (en las de meso, botón «Mensaje» aparte) */
  mensaje?: { datos: DatosMensaje; sugerido: string | null };
}

const GRUPOS: Record<GrupoTarea, { titulo: string; color: string }> = {
  urgente: { titulo: "URGENTE", color: "var(--color-peligro)" },
  semana: { titulo: "ESTA SEMANA", color: "var(--color-aviso)" },
  seguimiento: { titulo: "SEGUIMIENTO", color: "var(--color-acento)" },
};

type Filtro = "todo" | "meso" | "apunta" | "otro";
const tipoDe = (clave: string): Filtro =>
  clave.startsWith("meso:") ? "meso" : clave.startsWith("apunta:") ? "apunta" : "otro";

/**
 * «Hoy» como bandeja: todo lo que pide hacer algo, de lo más urgente a lo
 * que menos, con su botón para hacerlo ya, su ✓ y «Mañana» para
 * apartarlo hasta mañana. Lo marcado se guarda en tareas_hoy.
 */
export default function BandejaHoy({
  tareas,
  hechasAntes,
  hechasHoy,
  apartadas,
  hoy,
  pausados,
  mensajesGuardados,
}: {
  tareas: TareaHoy[];
  /** Marcadas otro día: no salen */
  hechasAntes: string[];
  /** Marcadas hoy: bajan a «Hechas hoy» */
  hechasHoy: string[];
  /** Apartadas a mañana hoy */
  apartadas: string[];
  hoy: string;
  pausados: { id: string; nombre: string; detalle: string }[];
  mensajesGuardados: MensajeGuardado[];
}) {
  const [hechas, setHechas] = useState(() => new Set(hechasHoy));
  const [luego, setLuego] = useState(() => new Set(apartadas));
  const [filtro, setFiltro] = useState<Filtro>("todo");
  const [verTodas, setVerTodas] = useState(false);
  const [error, setError] = useState("");
  const [hojaDe, setHojaDe] = useState<TareaHoy | null>(null);

  const antes = new Set(hechasAntes);
  const vivas = tareas.filter((t) => !antes.has(t.clave) && !luego.has(t.clave));
  const pendientes = vivas.filter((t) => !hechas.has(t.clave));
  const hechasLista = vivas.filter((t) => hechas.has(t.clave));
  const total = vivas.length;

  async function guardar(clave: string, estado: "hecha" | "manana" | null) {
    setError("");
    const db = crearClienteNavegador();
    const { error: e } =
      estado === null
        ? await db.from("tareas_hoy").delete().eq("clave", clave).eq("fecha", hoy)
        : await db.from("tareas_hoy").upsert({ clave, fecha: hoy, estado });
    if (e) setError("No se ha podido guardar. Revisa la conexión y vuelve a probar.");
    return !e;
  }

  function marcar(clave: string) {
    const ya = hechas.has(clave);
    setHechas((s) => {
      const n = new Set(s);
      if (ya) n.delete(clave);
      else n.add(clave);
      return n;
    });
    void guardar(clave, ya ? null : "hecha").then((ok) => {
      if (ok) return;
      setHechas((s) => {
        const n = new Set(s);
        if (ya) n.add(clave);
        else n.delete(clave);
        return n;
      });
    });
  }

  function apartar(clave: string) {
    setLuego((s) => new Set(s).add(clave));
    void guardar(clave, "manana").then((ok) => {
      if (!ok)
        setLuego((s) => {
          const n = new Set(s);
          n.delete(clave);
          return n;
        });
    });
  }

  const cuenta = (f: Filtro) => pendientes.filter((t) => f === "todo" || tipoDe(t.clave) === f).length;
  const FILTROS: [Filtro, string][] = [
    ["todo", "Todo"],
    ["meso", "Mesos"],
    ["apunta", "No apuntan"],
    ["otro", "Otros"],
  ];

  const tarjeta = (t: TareaHoy) => {
    const hecha = hechas.has(t.clave);
    return (
      <div
        key={t.clave}
        className={`grid items-center gap-2.5 rounded-[14px] border border-borde bg-panel px-3 py-2.5 mb-2 transition-opacity ${hecha ? "opacity-50" : ""}`}
        style={{ gridTemplateColumns: "32px minmax(0,1fr) auto" }}
      >
        <button
          onClick={() => marcar(t.clave)}
          className={`w-[30px] h-[30px] rounded-full border-2 grid place-items-center ${hecha ? "bg-verde border-verde" : "border-borde-2"}`}
          aria-label={hecha ? `Desmarcar ${t.nombre}` : `Marcar hecha: ${t.nombre}`}
        >
          {hecha && <Check size={16} strokeWidth={3.5} className="text-fondo" />}
        </button>
        <div className="min-w-0">
          <div className={`font-bold text-[14.5px] leading-tight break-words ${hecha ? "line-through" : ""}`}>
            {t.nombre}
            {t.pill && (
              <span
                className={`ml-1.5 inline-block align-[1px] text-[11px] font-semibold rounded-[6px] px-1.5 ${
                  t.pill.tono === "rojo" ? "bg-peligro/15 text-peligro" : "bg-aviso/15 text-aviso"
                }`}
              >
                {t.pill.texto}
              </span>
            )}
          </div>
          <div className="text-texto-2 text-[12.5px] leading-snug break-words mt-0.5">{t.texto}</div>
        </div>
        <div className="flex flex-col items-end gap-1">
          {t.mensaje && t.accion.texto === "Mensaje" ? null : (
            <Link
              href={t.accion.href}
              className={`mini !w-auto !h-[34px] px-2.5 flex items-center text-[12.5px] whitespace-nowrap ${
                t.accion.tono === "verde" ? "text-verde" : "text-acento"
              }`}
            >
              {t.accion.texto}
            </Link>
          )}
          {t.mensaje && (
            <button
              onClick={() => setHojaDe(t)}
              className="mini !w-auto !h-[34px] px-2.5 flex items-center gap-1 text-[12.5px] whitespace-nowrap text-verde"
            >
              <MessageCircle size={13} className="shrink-0" /> Mensaje
            </button>
          )}
          {!hecha && (
            <div className="flex gap-2.5 text-[11.5px] text-atenuado">
              {t.pausar && (
                <Link href={t.pausar} className="py-0.5">
                  Pausar
                </Link>
              )}
              <button onClick={() => apartar(t.clave)} className="py-0.5">
                Mañana
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="mb-5">
      {hojaDe?.mensaje && hojaDe.clienteId && (
        <HojaMensaje
          clienteId={hojaDe.clienteId}
          datos={hojaDe.mensaje.datos}
          mensajes={mensajesGuardados}
          sugerido={hojaDe.mensaje.sugerido}
          motivo={hojaDe.texto}
          onCerrar={() => setHojaDe(null)}
          onEnviado={() => {
            /* Mandado el mensaje, la tarea queda hecha (se puede desmarcar) */
            if (!hechas.has(hojaDe.clave)) marcar(hojaDe.clave);
          }}
        />
      )}
      <div className="flex items-center gap-2.5 mb-3 text-[13px] text-atenuado">
        <ListChecks size={16} className="shrink-0 text-acento" />
        <div className="flex-1 h-1.5 rounded-full bg-borde-2 overflow-hidden">
          <div className="h-full bg-verde transition-all" style={{ width: `${total ? (hechasLista.length / total) * 100 : 0}%` }} />
        </div>
        <span className="tabular-nums whitespace-nowrap">
          {hechasLista.length} de {total} hechas
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-1">
        {FILTROS.map(([f, t]) => (
          <button key={f} onClick={() => setFiltro(f)} className={`chip ${filtro === f ? "chip-activo" : ""}`}>
            {t} <span className="opacity-70 tabular-nums">{cuenta(f)}</span>
          </button>
        ))}
      </div>

      {error && <div className="text-peligro text-[13px] my-2">{error}</div>}

      {pendientes.length === 0 && (
        <div className="tarjeta !mb-2 mt-3 text-center text-texto-2 text-[14px]">
          {total === 0 ? "Nada pendiente hoy." : "¡Todo hecho por hoy!"}
        </div>
      )}

      {(Object.keys(GRUPOS) as GrupoTarea[]).map((g) => {
        const lista = pendientes.filter((t) => t.grupo === g && (filtro === "todo" || tipoDe(t.clave) === filtro));
        if (lista.length === 0) return null;
        const corte = verTodas || g === "urgente" ? lista.length : 5;
        return (
          <div key={g}>
            <div className="flex items-center gap-2 mt-4 mb-2 text-[11.5px] font-bold tracking-[1.2px]" style={{ color: GRUPOS[g].color }}>
              {GRUPOS[g].titulo}
              <span className="font-medium tracking-normal text-atenuado text-[12px]">{lista.length}</span>
              <span className="flex-1 h-px bg-borde" />
            </div>
            {lista.slice(0, corte).map(tarjeta)}
            {lista.length > corte && (
              <button onClick={() => setVerTodas(true)} className="w-full rounded-[12px] border border-dashed border-borde-2 text-atenuado text-[13px] py-2.5 mb-2">
                Ver {lista.length - corte} más
              </button>
            )}
          </div>
        );
      })}

      {hechasLista.length > 0 && (
        <>
          <div className="flex items-center gap-2 mt-4 mb-2 text-[11.5px] font-bold tracking-[1.2px] text-atenuado">
            HECHAS HOY <span className="font-medium tracking-normal text-[12px]">{hechasLista.length}</span>
            <span className="flex-1 h-px bg-borde" />
          </div>
          {hechasLista.map(tarjeta)}
        </>
      )}

      {pausados.length > 0 && (
        <div className="rounded-[14px] border border-borde bg-panel px-3 py-2.5 mt-2 text-[12.5px] text-texto-2 leading-snug">
          <b className="text-texto">
            {pausados.length} en pausa
          </b>{" "}
          no {pausados.length === 1 ? "sale" : "salen"} aquí:{" "}
          {pausados.map((p, i) => (
            <span key={p.id}>
              {i > 0 && ", "}
              <Link href={`/clientes/${p.id}`} className="underline decoration-borde-2">
                {p.nombre}
              </Link>
              {p.detalle && ` (${p.detalle})`}
            </span>
          ))}
          .
        </div>
      )}
    </section>
  );
}
