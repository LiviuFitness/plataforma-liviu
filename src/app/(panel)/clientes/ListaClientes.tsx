"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight, Folder, FolderKey, FolderX, Megaphone, MessageCircle, Search, Table2, UserPlus } from "lucide-react";
import { estadoRevision } from "@/lib/revisionCliente";
import { estadoCliente } from "@/lib/estadoCliente";
import HojaMensajeVarios from "@/componentes/HojaMensajeVarios";
import HojaAnadirCliente from "./HojaAnadirCliente";
import type { Perfil } from "@/lib/tipos";
import { CLASE_ETIQUETA } from "./[id]/PausaEtiquetas";

type Filtro = "todos" | "atencion" | "revision" | "renuevan" | "sin-rutina" | "sin-dieta" | `etq:${string}`;


/** Clientes en carpetas, como tenías el Drive: una por cliente (A–Z, con
 * MESO_07 · S10/12 · Dieta_16) y dos especiales arriba, «Pausados y
 * bajas» (no avisan y se guarda todo) y «Sin acceso a la app». Sin
 * rojo salvo «Te escribe». */
export default function ListaClientes({
  clientes,
  adherencias,
  alertas,
  diasSinEntrenar,
  diasDesdeAlta,
  chatSinLeer,
  conRutina,
  conDieta,
  dietaNum = {},
  sinEntrenarSemana,
  hoy,
  mesociclo,
  mesos,
  renovacion,
  sinAcceso = 0,
  etiquetas = {},
}: {
  clientes: Perfil[];
  adherencias: Record<string, number>;
  alertas: Record<string, number>;
  /** Días desde la última sesión; sin entrada = nunca ha entrenado */
  diasSinEntrenar: Record<string, number>;
  diasDesdeAlta: Record<string, number>;
  /** true si el último mensaje del hilo lo mandó el cliente (pendiente de responder) */
  chatSinLeer: Record<string, boolean>;
  /** Clientes con rutina activa / con dieta de entreno activa. */
  conRutina: string[];
  conDieta: string[];
  /** Número de su dieta activa (Dieta_16) */
  dietaNum?: Record<string, number>;
  /** No han entrenado desde el lunes (para el mensaje a varios) */
  sinEntrenarSemana: string[];
  /** "AAAA-MM-DD" de hoy en Madrid, calculado en el servidor */
  hoy: string;
  /** Semana en curso y semanas de su rutina activa */
  mesociclo: Record<string, { semana: number; total: number }>;
  /** Cuántos mesociclos lleva contigo */
  mesos: Record<string, number>;
  /** Media de peso de esta semana (o de la pasada, si aún no se ha pesado)
   * y su cambio en % frente a la anterior; bien = va hacia su objetivo */
  pesoSemana: Record<string, { media: number; cambioPct: number | null; pasada: boolean; bien: boolean | null }>;
  /** Próxima renovación sin cobrar; en rojo si ya pasó */
  renovacion: Record<string, { texto: string; tono: "normal" | "aviso" | "peligro"; enDias: number }>;
  /** Clientes activos que aún no han entrado nunca en la app */
  sinAcceso?: number;
  /** Etiquetas de cada cliente (solo las ves tú) */
  etiquetas?: Record<string, { texto: string; color: string }[]>;
}) {
  const [busqueda, setBusqueda] = useState("");

  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [mensajeVarios, setMensajeVarios] = useState(false);
  const [anadiendo, setAnadiendo] = useState(false);
  const [carpeta, setCarpeta] = useState<"pausados" | null>(null);

  /* Todo lo que pinta cada fila se calcula una vez, y los filtros
   * cuentan con lo mismo que se ve: si el chip dice "Sin dieta 3", al
   * pulsarlo salen esos tres. */
  const setRutina = new Set(conRutina);
  const setDieta = new Set(conDieta);
  const filas = clientes.map((c) => {
    const dias = diasSinEntrenar[c.id];
    const adh = adherencias[c.id];
    const estado = estadoCliente({
      diasSinEntrenar: dias,
      diasDesdeAlta: diasDesdeAlta[c.id] ?? 0,
      adherencia: adh ?? 0,
    });
    const activo = c.estado === "activo";
    const revision = c.proxima_revision ? estadoRevision(c.proxima_revision, hoy) : null;
    return {
      revision,
      c,
      dias,
      adh,
      estado,
      activo,
      sinRutina: activo && !setRutina.has(c.id),
      sinDieta: activo && !setDieta.has(c.id),
      atencion:
        activo && (estado.nivel !== "al-dia" || !!chatSinLeer[c.id] || (alertas[c.id] ?? 0) > 0),
    };
  });

  /* Renuevan en el próximo mes o ya pasó sin cobrar */
  const esRenuevan = (f: (typeof filas)[number]) => f.activo && (renovacion[f.c.id]?.enDias ?? 99) <= 30;

  const FILTROS: { clave: Filtro; etiqueta: string; n: number }[] = [
    { clave: "todos", etiqueta: "Todos", n: filas.filter((f) => f.activo).length },
    { clave: "atencion", etiqueta: "Necesitan algo", n: filas.filter((f) => f.atencion).length },
    { clave: "revision", etiqueta: "Revisión pronto", n: filas.filter((f) => f.activo && f.revision && f.revision.dias <= 3).length },
    { clave: "renuevan", etiqueta: "Renuevan pronto", n: filas.filter((f) => esRenuevan(f)).length },
    { clave: "sin-rutina", etiqueta: "Sin rutina", n: filas.filter((f) => f.sinRutina).length },
    { clave: "sin-dieta", etiqueta: "Sin dieta", n: filas.filter((f) => f.sinDieta).length },
  ];

  const nInactivos = filas.filter((f) => !f.activo).length;
  const cuentaEtq = new Map<string, number>();
  for (const f of filas) for (const e of etiquetas[f.c.id] ?? []) cuentaEtq.set(e.texto, (cuentaEtq.get(e.texto) ?? 0) + 1);
  const etiquetasUsadas = [...cuentaEtq.entries()].sort((a, b) => b[1] - a[1]);
  const texto = busqueda.trim().toLowerCase();
  const enPausados = carpeta === "pausados" && !texto;
  const filtrados = filas.filter((f) => {
    /* Buscando por nombre se busca en todos: si escribes "Dani" es que
     * quieres a Daniela, esté pausada o no. */
    if (texto) return f.c.nombre.toLowerCase().includes(texto);
    if (enPausados) return !f.activo;
    switch (filtro) {
      case "atencion":
        return f.atencion;
      case "revision":
        return f.activo && !!f.revision && f.revision.dias <= 3;
      case "renuevan":
        return esRenuevan(f);
      case "sin-rutina":
        return f.sinRutina;
      case "sin-dieta":
        return f.sinDieta;
      default:
        if (filtro.startsWith("etq:")) return (etiquetas[f.c.id] ?? []).some((e) => e.texto === filtro.slice(4));
        return f.activo;
    }
  });
  /* A–Z, como tus carpetas de Drive; con «Renuevan pronto», por fecha */
  const ordenados = filtrados
    .slice()
    .sort((a, b) =>
      filtro === "renuevan" && !texto && !enPausados
        ? (renovacion[a.c.id]?.enDias ?? 99) - (renovacion[b.c.id]?.enDias ?? 99)
        : Number(b.activo) - Number(a.activo) || a.c.nombre.localeCompare(b.c.nombre, "es")
    );

  function abrirCarpeta(c: "pausados" | null) {
    setCarpeta(c);
    setBusqueda("");
    window.scrollTo(0, 0);
  }

  return (
    <>
      {enPausados ? (
        <>
          <button className="text-atenuado text-[13.5px] inline-flex items-center gap-1 mb-2" onClick={() => abrirCarpeta(null)}>
            <ArrowLeft size={14} /> Clientes
          </button>
          <h1 className="h1">Pausados y bajas</h1>
          <div className="sub">No te avisan de nada y se guarda todo lo pautado: rutinas, dietas, pesos y pagos.</div>
        </>
      ) : (
        <div className="flex items-center justify-between">
          <div>
            <h1 className="h1">Clientes</h1>
            <div className="sub !mb-0">
              {FILTROS[0].n} {FILTROS[0].n === 1 ? "activo" : "activos"} · una carpeta por cliente
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {/* En el ordenador: todos en una tabla, como la hoja INGRESOS */}
            <Link
              href="/clientes/tabla"
              className="ghost !py-2 !px-3 hidden md:flex items-center gap-1.5 text-[13px] shrink-0"
            >
              <Table2 size={15} /> Tabla
            </Link>
            {FILTROS[0].n > 0 && (
              <button
                className="mini !w-[38px] !h-[38px]"
                onClick={() => setMensajeVarios(true)}
                aria-label="Mensaje a varios clientes"
                title="Mensaje a varios"
              >
                <Megaphone size={17} />
              </button>
            )}
            <button
              className="ghost !py-2 !px-3 flex items-center gap-1.5 text-[13px] shrink-0"
              onClick={() => setAnadiendo(true)}
            >
              <UserPlus size={15} /> Añadir
            </button>
          </div>
        </div>
      )}

      {anadiendo && <HojaAnadirCliente onCerrar={() => setAnadiendo(false)} />}

      {mensajeVarios && (
        <HojaMensajeVarios
          clientes={filas
            .filter((f) => f.activo)
            .map((f) => ({
              id: f.c.id,
              nombre: f.c.nombre,
              foto: f.c.avatar_url,
              plan: f.c.plan,
              diasSinEntrenar: f.dias,
              sinEntrenarSemana: sinEntrenarSemana.includes(f.c.id),
            }))}
          /* Viene marcado lo que estabas viendo: con el filtro "Sin dieta"
           * puesto, el mensaje es para esos. Sin filtro, para todos. */
          preseleccion={filtrados.filter((f) => f.activo).map((f) => f.c.id)}
          onCerrar={() => setMensajeVarios(false)}
        />
      )}

      {!enPausados && (
        <div className="relative mt-3.5 mb-3">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-atenuado pointer-events-none"
          />
          <input
            className="input !pl-10 !mb-0"
            placeholder="Buscar cliente…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>
      )}

      {/* Carpetas especiales: como tu carpeta ❌ de Drive */}
      {!texto && !enPausados && (nInactivos > 0 || sinAcceso > 0) && (
        <section className="tarjeta !p-0 overflow-hidden !mb-3.5">
          {nInactivos > 0 && (
            <button
              className="w-full flex items-center gap-3 px-3.5 py-3 text-left border-b border-borde last:border-0 anim-pulsable"
              onClick={() => abrirCarpeta("pausados")}
            >
              <FolderX size={22} className="text-atenuado shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-[14.5px]">Pausados y bajas</span>
                <span className="block text-atenuado text-[12.5px] leading-snug">No avisan · se guarda todo lo pautado</span>
              </span>
              <span className="text-atenuado text-[13px] tabular-nums">{nInactivos}</span>
              <ChevronRight size={16} className="text-atenuado shrink-0" />
            </button>
          )}
          {sinAcceso > 0 && (
            <Link
              href="/clientes/acceso"
              className="w-full flex items-center gap-3 px-3.5 py-3 border-b border-borde last:border-0 anim-pulsable"
            >
              <FolderKey size={22} className="text-atenuado shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-[14.5px]">Sin acceso a la app</span>
                <span className="block text-atenuado text-[12.5px] leading-snug">Todo cargado, falta darles acceso</span>
              </span>
              <span className="text-atenuado text-[13px] tabular-nums">{sinAcceso}</span>
              <ChevronRight size={16} className="text-atenuado shrink-0" />
            </Link>
          )}
        </section>
      )}

      {/* Los filtros solo cuentan cuando no se está buscando */}
      {!texto && !enPausados && clientes.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-3.5">
          {FILTROS.filter((f) => f.clave === "todos" || f.n > 0).map((f) => (
            <button
              key={f.clave}
              className={`chip ${filtro === f.clave ? "chip-activo" : ""}`}
              onClick={() => setFiltro(f.clave)}
            >
              {f.etiqueta} <span className="opacity-70 tabular-nums">{f.n}</span>
            </button>
          ))}
          {etiquetasUsadas.map(([t, n]) => (
            <button key={t} className={`chip ${filtro === `etq:${t}` ? "chip-activo" : ""}`} onClick={() => setFiltro(`etq:${t}`)}>
              {t} <span className="opacity-70 tabular-nums">{n}</span>
            </button>
          ))}
        </div>
      )}

      {clientes.length === 0 && (
        <div className="tarjeta text-atenuado text-[13.5px]">
          Sin clientes todavía. Añade el primero con «Añadir».
        </div>
      )}

      {clientes.length > 0 && filtrados.length === 0 && (
        <div className="tarjeta text-atenuado text-[13.5px] text-center">
          {texto ? `Nadie se llama «${busqueda.trim()}».` : enPausados ? "No hay nadie en pausa ni de baja." : "Nadie en este filtro. Bien."}
        </div>
      )}

      {ordenados.length > 0 && (
        <>
          {!texto && (
            <div className="flex justify-between items-center mb-2 px-0.5">
              <span className="titulo-seccion !mb-0 !mt-1">{enPausados ? "En pausa o de baja · A–Z" : "Activos · A–Z"}</span>
              {!enPausados && <span className="text-atenuado text-[12px]">Meso · semana · dieta</span>}
            </div>
          )}
          <section className="tarjeta !p-0 overflow-hidden !mb-6">
            {ordenados.map(({ c, dias, estado, activo, sinRutina, sinDieta, revision }) => {
              const aviso = !activo
                ? c.estado === "baja"
                  ? "De baja"
                  : ["Pausado", c.pausa_motivo, c.pausa_hasta ? `hasta ${fechaDia(c.pausa_hasta)}` : null].filter(Boolean).join(" · ")
                : sinRutina && sinDieta
                  ? "Sin rutina ni dieta"
                  : sinRutina
                    ? "Sin rutina"
                    : sinDieta
                      ? "Sin dieta"
                      : estado.nivel !== "al-dia" && estado.motivo && dias !== undefined && dias >= 3
                        ? `${dias} días sin entrenar`
                        : estado.nivel !== "al-dia"
                          ? estado.motivo
                          : null;
              const meso = mesociclo[c.id];
              /* MESO_07 · S10/12 · Dieta_16, como en tus carpetas */
              const ruta = [
                mesos[c.id] ? `MESO_${dos(mesos[c.id])}` : null,
                meso ? `S${meso.semana}/${meso.total}` : null,
                dietaNum[c.id] ? `Dieta_${dos(dietaNum[c.id])}` : null,
              ].filter(Boolean).join(" · ");
              /* Ámbar solo lo que ya va tarde (revisión atrasada, cobro vencido) */
              const extra = (
                activo
                  ? [
                      revision && revision.dias <= 3 ? { t: `rev. ${revision.corto}`, tarde: revision.tono === "atrasada" } : null,
                      renovacion[c.id] && (renovacion[c.id].tono !== "normal" || filtro === "renuevan")
                        ? { t: renovacion[c.id].texto, tarde: renovacion[c.id].tono === "peligro" }
                        : null,
                    ]
                  : []
              ).filter((x): x is { t: string; tarde: boolean } => !!x);
              return (
                <Link
                  key={c.id}
                  href={`/clientes/${c.id}`}
                  className={`flex items-center gap-3 px-3.5 py-3 border-b border-borde last:border-0 anim-pulsable ${activo ? "" : "opacity-70"}`}
                >
                  <Folder size={22} className={`shrink-0 ${activo ? "text-acento" : "text-atenuado"}`} />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-[15px] leading-tight break-words">{c.nombre}</div>
                    <div className="text-atenuado text-[12.5px] leading-snug break-words tabular-nums">
                      {ruta || (activo ? "Sin meso ni dieta" : "")}
                      {aviso && (
                        <span className={activo ? "text-texto-2" : ""}>
                          {ruta || activo ? " · " : ""}
                          {aviso}
                        </span>
                      )}
                      {extra.map((x) => (
                        <span key={x.t} className={x.tarde ? "text-aviso" : "text-texto-2"}>{` · ${x.t}`}</span>
                      ))}
                    </div>
                    {(etiquetas[c.id] ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {(etiquetas[c.id] ?? []).map((e) => (
                          <span key={e.texto} className={`rounded-full px-1.5 py-px text-[10.5px] font-semibold break-words ${CLASE_ETIQUETA[e.color] ?? CLASE_ETIQUETA.azul}`}>
                            {e.texto}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  {/* El único rojo de la lista: te ha escrito y espera respuesta */}
                  {chatSinLeer[c.id] && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-peligro text-white text-[10.5px] font-bold px-1.5 py-0.5 shrink-0">
                      <MessageCircle size={11} fill="currentColor" aria-hidden />
                      Te escribe
                    </span>
                  )}
                  <ChevronRight size={16} className="text-atenuado shrink-0" />
                </Link>
              );
            })}
          </section>
        </>
      )}
    </>
  );
}

/** 7 → «07», como MESOCICLO_07 */
function dos(n: number) {
  return String(n).padStart(2, "0");
}

function fechaDia(iso: string) {
  return new Date(`${iso}T12:00:00Z`)
    .toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" })
    .replace(".", "");
}
