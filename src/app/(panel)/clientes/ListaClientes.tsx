"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound, Megaphone, MessageCircle, Search, UserPlus } from "lucide-react";
import { BarraMesociclo } from "@/componentes/HojaMesociclo";
import { estadoRevision } from "@/lib/revisionCliente";
import { estadoCliente } from "@/lib/estadoCliente";
import HojaMensajeVarios from "@/componentes/HojaMensajeVarios";
import HojaAnadirCliente from "./HojaAnadirCliente";
import type { Perfil } from "@/lib/tipos";
import { CLASE_ETIQUETA } from "./[id]/PausaEtiquetas";

type Filtro = "todos" | "atencion" | "revision" | "renuevan" | "sin-rutina" | "sin-dieta" | "inactivos" | `etq:${string}`;

/* Sin rojo: el rojo queda solo para «Te escribe». Ámbar = necesita algo,
 * gris = ojo, verde = al día. */
const ANILLO = { riesgo: "var(--color-aviso)", atencion: "var(--color-atenuado)", "al-dia": "var(--color-verde)" } as const;
const ORDEN_NIVEL = { riesgo: 0, atencion: 1, "al-dia": 2 } as const;
const COLUMNAS = "minmax(0,1fr) 38px 62px 62px";

/** Listado de clientes con buscador y filtros. Las invitaciones tienen
 * su propia pantalla, en la segunda fila de navegación. */
export default function ListaClientes({
  clientes,
  adherencias,
  alertas,
  diasSinEntrenar,
  diasDesdeAlta,
  chatSinLeer,
  conRutina,
  conDieta,
  sinEntrenarSemana,
  hoy,
  mesociclo,
  mesos,
  pesoSemana,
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
    { clave: "inactivos", etiqueta: "Inactivos", n: filas.filter((f) => !f.activo).length },
  ];

  const nInactivos = filas.filter((f) => !f.activo).length;
  const cuentaEtq = new Map<string, number>();
  for (const f of filas) for (const e of etiquetas[f.c.id] ?? []) cuentaEtq.set(e.texto, (cuentaEtq.get(e.texto) ?? 0) + 1);
  const etiquetasUsadas = [...cuentaEtq.entries()].sort((a, b) => b[1] - a[1]);
  const texto = busqueda.trim().toLowerCase();
  const filtrados = filas.filter((f) => {
    /* Buscando por nombre se busca en todos: si escribes "Dani" es que
     * quieres a Daniela, esté pausada o no. */
    if (texto) return f.c.nombre.toLowerCase().includes(texto);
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
      case "inactivos":
        return !f.activo;
      default:
        if (filtro.startsWith("etq:")) return (etiquetas[f.c.id] ?? []).some((e) => e.texto === filtro.slice(4));
        return f.activo;
    }
  });


  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="h1">Clientes</h1>
          <div className="sub !mb-0">
            {FILTROS[0].n} {FILTROS[0].n === 1 ? "activo" : "activos"}
            {nInactivos > 0 ? ` · ${nInactivos} ${nInactivos === 1 ? "pausado o de baja" : "pausados o de baja"}` : ""}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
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

      {sinAcceso > 0 && (
        <section className="tarjeta tarjeta-acento !p-3.5 mt-3 !mb-0">
          <div className="flex items-start gap-2 mb-2.5">
            <KeyRound size={16} className="text-acento shrink-0 mt-[2px]" />
            <div className="min-w-0">
              <div className="font-bold text-[14.5px] leading-snug">
                {sinAcceso === 1 ? "1 cliente sin acceso a la app" : `${sinAcceso} clientes sin acceso a la app`}
              </div>
              <div className="text-atenuado text-[12.5px] leading-snug">Tienen todo cargado, pero aún no han entrado</div>
            </div>
          </div>
          <Link href="/clientes/acceso" className="cta !mb-0 flex items-center justify-center">
            Darles acceso
          </Link>
        </section>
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


      <div className="relative mt-3.5 mb-2.5">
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

      {/* Los filtros solo cuentan cuando no se está buscando */}
      {!texto && clientes.length > 0 && (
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
          Sin clientes todavía. Invita al primero con «+ Invitar».
        </div>
      )}

      {clientes.length > 0 && filtrados.length === 0 && (
        <div className="tarjeta text-atenuado text-[13.5px] text-center">
          {texto ? `Nadie se llama «${busqueda.trim()}».` : "Nadie en este filtro. Bien."}
        </div>
      )}

      {filtrados.length > 0 && (
        <>
          {/* En tabla, como el Excel: de un vistazo, en qué semana va cada
            * uno, cómo cumple y hacia dónde va su peso */}
          <section className="tarjeta !p-0 overflow-hidden !mb-2">
            <div
              className="grid gap-2 px-3 py-2 bg-campo border-b border-borde text-atenuado text-[10.5px] font-semibold uppercase tracking-wide"
              style={{ gridTemplateColumns: COLUMNAS }}
            >
              <span>Cliente</span>
              <span className="text-center">Mesos</span>
              <span>Micro</span>
              <span className="text-right">Peso</span>
            </div>
            {filtrados
              .slice()
              .sort((a, b) =>
                filtro === "renuevan" && !texto
                  ? (renovacion[a.c.id]?.enDias ?? 99) - (renovacion[b.c.id]?.enDias ?? 99)
                  : Number(b.activo) - Number(a.activo) || ORDEN_NIVEL[a.estado.nivel] - ORDEN_NIVEL[b.estado.nivel]
              )
              .map(({ c, dias, estado, activo, sinRutina, sinDieta, revision }) => {
                const actividad =
                  dias === undefined ? "Sin sesiones" : dias === 0 ? "Entrenó hoy" : dias === 1 ? "Entrenó ayer" : `Hace ${dias} días`;
                const aviso = !activo
                  ? c.estado === "baja"
                    ? "De baja"
                    : "Pausado"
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
                const peso = pesoSemana[c.id];
                return (
                  <Link
                    key={c.id}
                    href={`/clientes/${c.id}`}
                    className={`grid gap-2 items-center px-3 py-2.5 border-b border-borde last:border-0 anim-pulsable ${activo ? "" : "opacity-60"}`}
                    style={{ gridTemplateColumns: COLUMNAS }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: activo ? ANILLO[estado.nivel] : "var(--color-borde-2)" }}
                        title={estado.motivo ?? "Al día"}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-[14px] leading-tight break-words">
                          {c.nombre}
                          {/* El único rojo de la lista: te ha escrito y espera respuesta */}
                          {chatSinLeer[c.id] && (
                            <span className="inline-flex items-center gap-1 align-middle ml-1.5 rounded-full bg-peligro text-white text-[10.5px] font-bold px-1.5 py-px">
                              <MessageCircle size={11} fill="currentColor" aria-hidden />
                              Te escribe
                            </span>
                          )}
                          {(alertas[c.id] ?? 0) > 0 && (
                            <span
                              className="inline-flex align-middle ml-1.5 rounded-full bg-campo border border-borde-2 text-atenuado text-[10.5px] font-bold px-1.5 py-px tabular-nums"
                              title={`${alertas[c.id]} ${alertas[c.id] === 1 ? "aviso" : "avisos"}`}
                            >
                              {alertas[c.id]}
                            </span>
                          )}
                        </div>
                        <div
                          className={`text-[11.5px] leading-snug break-words ${
                            aviso && activo ? "text-texto-2" : "text-atenuado"
                          }`}
                        >
                          {aviso ?? actividad}
                          {activo && revision && revision.dias <= 3 && (
                            <span className={`ml-1 font-semibold ${revision.tono === "atrasada" ? "text-aviso" : "text-texto-2"}`}>
                              · rev. {revision.corto}
                            </span>
                          )}
                          {activo && renovacion[c.id] && (
                            <span
                              className={
                                renovacion[c.id].tono === "peligro"
                                  ? "text-aviso font-semibold"
                                  : "text-atenuado"
                              }
                            >
                              {" · "}
                              {renovacion[c.id].texto}
                            </span>
                          )}
                        </div>
                        {(c.estado === "pausado" || (etiquetas[c.id] ?? []).length > 0) && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {c.estado === "pausado" && (c.pausa_motivo || c.pausa_hasta) && (
                              <span className="rounded-full px-1.5 py-px text-[10.5px] font-semibold bg-[#a98be8]/15 text-[#a98be8] break-words">
                                ⏸ {[c.pausa_motivo, c.pausa_hasta ? `hasta ${new Date(`${c.pausa_hasta}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "")}` : null].filter(Boolean).join(" · ")}
                              </span>
                            )}
                            {(etiquetas[c.id] ?? []).map((e) => (
                              <span key={e.texto} className={`rounded-full px-1.5 py-px text-[10.5px] font-semibold break-words ${CLASE_ETIQUETA[e.color] ?? CLASE_ETIQUETA.azul}`}>
                                {e.texto}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-center text-[17px] font-bold tabular-nums">{mesos[c.id] ?? <span className="text-atenuado text-[11.5px]">–</span>}</div>
                    <div className="min-w-0">
                      {meso ? (
                        <>
                          <div className="text-[11.5px] tabular-nums mb-1">
                            <b>S{meso.semana}</b>
                            <span className="text-atenuado">/{meso.total}</span>
                          </div>
                          <BarraMesociclo semana={meso.semana} total={meso.total} alto={5} />
                        </>
                      ) : (
                        <span className="text-atenuado text-[11.5px]">–</span>
                      )}
                    </div>
                    <div className="text-right tabular-nums">
                      {!peso ? (
                        <span className="text-atenuado text-[13px] font-bold">–</span>
                      ) : (
                        <>
                          <div className={`text-[13.5px] leading-tight ${peso.pasada ? "text-atenuado font-semibold" : "font-bold"}`}>
                            {String(peso.media.toFixed(1)).replace(".", ",")}
                          </div>
                          <div
                            className="text-[10.5px] font-semibold leading-tight"
                            style={{
                              color: peso.pasada || peso.bien === null ? "var(--color-atenuado)" : peso.bien ? "var(--color-verde)" : "var(--color-aviso)",
                            }}
                          >
                            {peso.pasada
                              ? "sem. pasada"
                              : peso.cambioPct === null
                                ? ""
                                : `${peso.cambioPct > 0 ? "+" : peso.cambioPct < 0 ? "−" : ""}${Math.abs(peso.cambioPct).toFixed(2).replace(".", ",")} %`}
                          </div>
                        </>
                      )}
                    </div>
                  </Link>
                );
              })}
          </section>
          <div className="text-atenuado text-[11.5px] mb-6">Punto: verde al día · gris ojo · ámbar necesita algo · rojo solo si te ha escrito</div>
        </>
      )}
    </>
  );
}
