"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Camera, Check, ClipboardList, Scale, Sparkles } from "lucide-react";
import { Avatar } from "@/componentes/ui";
import type { Sugerencia } from "@/lib/revision";
import type { RevisionIA } from "@/lib/iaTipos";
import type { ComidaEstructurada } from "@/lib/dietas";
import type { Dieta } from "@/lib/tipos";
import type { ListoParaSubir } from "@/lib/listosSubir";
import { diasHasta, fechaRevision } from "@/lib/revisionCliente";
import RevisionCliente from "./RevisionCliente";
import InformeSemanal from "./InformeSemanal";
import BorradoresSabado from "./BorradoresSabado";
import type { Informe, SuSemana } from "@/lib/informeSemanal";

export interface FichaRonda {
  id: string;
  nombre: string;
  avatar: string | null;
  objetivo: string | null;
  /** Media de la última semana cerrada y su variación. */
  pesoMedio: number | null;
  variacionPct: number | null;
  /** Las últimas semanas cerradas con peso, de la más antigua a la última */
  semanas: { inicio: string; media: number; variacionPct: number | null }[];
  ritmo: number;
  entrenos: number;
  objetivoEntrenos: number;
  sensacion: number | null;
  cuestionario: { pregunta: string; respuesta: string }[];
  foto: { url: string; fecha: string } | null;
  /** Lo que ya ha mandado de la semana que se revisa */
  tienePeso: boolean;
  tieneFoto: boolean;
  dieta: { id: string; kcal: number } | null;
  /** % de comidas marcadas en 7 días (null: no usa el check) */
  dietaPct: number | null;
  sugerencia: Sugerencia | null;
  /** Ajuste ya hecho esta semana (kcal), si lo hay. */
  ajustadoEstaSemana: number | null;
  /** Sus dietas completas, para proponer los gramos del ajuste */
  planes: {
    entreno: { dieta: Dieta; comidas: ComidaEstructurada[] } | null;
    descanso: { dieta: Dieta; comidas: ComidaEstructurada[] } | null;
  };
  /** Su día de revisión y cada cuánto toca */
  proximaRevision: string | null;
  cadaSemanas: number;
  /** Ejercicios en los que ya domina el rango */
  listos: ListoParaSubir[];
  /** Por dónde va de su mesociclo */
  semanaRutina: number | null;
  totalSemanas: number;
  /** Revisión ya cerrada esta semana */
  hecha: { delta: number; subidas: number; nota: string | null } | null;
  /** Su semana en el informe (paso 1) */
  suSemana?: SuSemana | null;
}

export interface EstadoIA {
  cargando: boolean;
  datos?: RevisionIA;
  error?: string;
}

type Filtro = "pendientes" | "hechas" | "todas";

const coma = (n: number, d = 1) => n.toFixed(d).replace(".", ",");
const signo = (n: number) => (n > 0 ? "+" : "−");
const OTRA_SEMANA = 99;

/** Pastilla de color: el ajuste sugerido, de un vistazo */
export function Pildora({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <span
      className="text-[11.5px] font-bold rounded-full px-2 py-0.5 shrink-0 tabular-nums"
      style={{ color, background: `color-mix(in srgb, ${color} 15%, transparent)` }}
    >
      {children}
    </span>
  );
}

/** Qué propone la cuenta para este cliente, en dos palabras */
function ajusteDe(f: FichaRonda): { texto: string; color: string } {
  if (!f.dieta) return { texto: "Sin dieta", color: "var(--color-atenuado)" };
  if (f.sugerencia) {
    return {
      texto: `${signo(f.sugerencia.deltaKcal)}${Math.abs(f.sugerencia.deltaKcal)} kcal`,
      color: f.sugerencia.deltaKcal < 0 ? "var(--color-aviso)" : "var(--color-acento)",
    };
  }
  if (f.variacionPct === null) return { texto: "Faltan datos", color: "var(--color-atenuado)" };
  return { texto: "Al ritmo", color: "var(--color-verde)" };
}

function resumenHecha(f: FichaRonda): string {
  const delta = f.hecha?.delta ?? f.ajustadoEstaSemana ?? 0;
  const subidas = f.hecha?.subidas ?? 0;
  const partes = [
    delta !== 0 ? `${signo(delta)}${Math.abs(delta)} kcal` : null,
    subidas > 0 ? `${subidas} ${subidas === 1 ? "subida" : "subidas"}` : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Sin cambios";
}

/**
 * Revisiones: el tablero de la semana (quién toca, con qué datos y qué
 * ajuste sale) y, al abrir a alguien, su revisión completa. Al cerrarla
 * pasa sola al siguiente pendiente.
 */
export default function RondaRevision({
  fichas,
  hoy,
  lunes,
  informe,
}: {
  fichas: FichaRonda[];
  /** Hoy en Madrid y el lunes de esta semana (AAAA-MM-DD) */
  hoy: string;
  lunes: string;
  informe?: Informe;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("pendientes");
  const [revisados, setRevisados] = useState<Set<string>>(new Set());
  /* Lo que prepara la IA, por cliente: se guarda aquí para no pedirlo
   * dos veces al ir y volver */
  const [ia, setIa] = useState<Record<string, EstadoIA>>({});
  const [mensajes, setMensajes] = useState<Record<string, string>>({});
  /* Modo borradores: la lista fija con la que se entró y lo aprobado */
  const [borradores, setBorradores] = useState<string[] | null>(null);
  const [aprobadas, setAprobadas] = useState<Record<string, string>>({});

  const clave = `ronda-revisados:${lunes}`;
  /* Respaldo en este móvil, por si la tabla de revisiones hechas aún no
   * está creada en Supabase */
  useEffect(() => {
    try {
      setRevisados(new Set(JSON.parse(localStorage.getItem(clave) ?? "[]") as string[]));
    } catch {
      /* sin almacenamiento */
    }
  }, [clave]);

  const hastaDomingo = 6 - diasHasta(hoy, lunes);
  const esHecha = (f: FichaRonda) => f.hecha !== null || f.ajustadoEstaSemana !== null || revisados.has(f.id);

  /** En qué grupo del tablero va: atrasadas, hoy, su día, sin día u otra semana */
  function grupoDe(f: FichaRonda): { orden: number; titulo: string } {
    if (!f.proximaRevision) return { orden: 50, titulo: "Sin día fijado" };
    const dias = diasHasta(f.proximaRevision, hoy);
    if (dias > hastaDomingo) return { orden: OTRA_SEMANA, titulo: "Otra semana" };
    if (dias < 0) return { orden: -1, titulo: "Atrasadas" };
    const dia = fechaRevision(f.proximaRevision).split(" ")[0].replace(",", "");
    const titulo = dia[0].toUpperCase() + dia.slice(1);
    return { orden: dias, titulo: dias === 0 ? `Hoy · ${dia}` : titulo };
  }

  const ordenadas = fichas
    .map((f) => ({ f, g: grupoDe(f) }))
    .sort((a, b) => a.g.orden - b.g.orden || a.f.nombre.localeCompare(b.f.nombre));
  const pendientes = ordenadas.filter((x) => !esHecha(x.f) && x.g.orden < OTRA_SEMANA);
  const hechas = ordenadas.filter((x) => esHecha(x.f));
  const otras = ordenadas.filter((x) => !esHecha(x.f) && x.g.orden === OTRA_SEMANA);
  const total = pendientes.length + hechas.length;

  async function pedirIA(f: FichaRonda, rehacer = false): Promise<number | null> {
    setIa((prev) => ({ ...prev, [f.id]: { cargando: true, datos: prev[f.id]?.datos } }));
    try {
      const r = await fetch("/api/ia/revision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clienteId: f.id,
          rehacer,
          datos: {
            pesoMedio: f.pesoMedio,
            variacionPct: f.variacionPct,
            ritmo: f.ritmo,
            entrenos: f.entrenos,
            objetivoEntrenos: f.objetivoEntrenos,
            sensacion: f.sensacion,
            cuestionario: f.cuestionario,
            kcal: f.dieta?.kcal ?? null,
            dietaPct: f.dietaPct,
            sugerencia: f.sugerencia,
          },
        }),
      });
      const d = (await r.json()) as RevisionIA & { error?: string };
      if (!r.ok) throw new Error(d.error);
      setIa((prev) => ({ ...prev, [f.id]: { cargando: false, datos: d } }));
      setMensajes((prev) => ({ ...prev, [f.id]: d.mensaje }));
      return d.delta_kcal;
    } catch (e) {
      setIa((prev) => ({
        ...prev,
        [f.id]: { cargando: false, error: e instanceof Error && e.message ? e.message : "No se ha podido preparar." },
      }));
      return null;
    }
  }

  /** El siguiente pendiente después de este (dando la vuelta si hace falta) */
  function siguienteDe(id: string, cerrada: boolean): string | null {
    const lista = ordenadas.filter((x) => x.g.orden < OTRA_SEMANA).map((x) => x.f);
    const i = lista.findIndex((x) => x.id === id);
    const resto = [...lista.slice(i + 1), ...lista.slice(0, Math.max(i, 0))];
    return resto.find((x) => !esHecha(x) && !(cerrada && x.id === id))?.id ?? null;
  }

  function apuntarRevisado(id: string) {
    const nuevo = new Set(revisados).add(id);
    setRevisados(nuevo);
    try {
      localStorage.setItem(clave, JSON.stringify([...nuevo]));
    } catch {
      /* sin almacenamiento */
    }
  }

  function cerrar(id: string) {
    apuntarRevisado(id);
    /* Desde los borradores, «Editar» vuelve a ellos al cerrar */
    if (borradores) {
      setAprobadas((a) => ({ ...a, [id]: "revisada a mano" }));
      setAbierto(null);
    } else setAbierto(siguienteDe(id, true));
    window.scrollTo({ top: 0 });
    router.refresh();
  }

  const actual = abierto ? fichas.find((f) => f.id === abierto) : null;
  if (actual) {
    const lista = ordenadas.filter((x) => x.g.orden < OTRA_SEMANA || x.f.id === actual.id).map((x) => x.f);
    return (
      <RevisionCliente
        key={actual.id}
        f={actual}
        hoy={hoy}
        lunes={lunes}
        hastaDomingo={hastaDomingo}
        posicion={lista.findIndex((x) => x.id === actual.id) + 1}
        total={lista.length}
        yaHecha={esHecha(actual)}
        ia={ia[actual.id]}
        mensaje={mensajes[actual.id] ?? ""}
        onMensaje={(t) => setMensajes((prev) => ({ ...prev, [actual.id]: t }))}
        pedirIA={(rehacer) => pedirIA(actual, rehacer)}
        onVolver={() => {
          setAbierto(null);
          window.scrollTo({ top: 0 });
        }}
        onCerrada={() => cerrar(actual.id)}
        onLuego={() => {
          setAbierto(siguienteDe(actual.id, false));
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  if (borradores) {
    const porId = new Map(fichas.map((f) => [f.id, f]));
    return (
      <BorradoresSabado
        fichas={borradores.map((id) => porId.get(id)).filter((f): f is FichaRonda => !!f)}
        hoy={hoy}
        lunes={lunes}
        hastaDomingo={hastaDomingo}
        ia={ia}
        mensajes={mensajes}
        onMensaje={(id, t) => setMensajes((prev) => ({ ...prev, [id]: t }))}
        pedirIA={pedirIA}
        onEditar={(id) => {
          setAbierto(id);
          window.scrollTo({ top: 0 });
        }}
        aprobadas={aprobadas}
        onAprobada={(id, resumen) => {
          apuntarRevisado(id);
          setAprobadas((a) => ({ ...a, [id]: resumen }));
        }}
        onSalir={() => {
          setBorradores(null);
          window.scrollTo({ top: 0 });
          router.refresh();
        }}
      />
    );
  }

  const visibles =
    filtro === "pendientes" ? pendientes : filtro === "hechas" ? [] : [...pendientes, ...otras];
  const titulos = [...new Set(visibles.map((x) => x.g.titulo))];
  const finSemana = new Date(`${lunes}T12:00:00Z`);
  finSemana.setUTCDate(finSemana.getUTCDate() + 6);
  const dia = (d: Date) => d.toLocaleDateString("es-ES", { day: "numeric", month: "long", timeZone: "UTC" });
  const inicio = new Date(`${lunes}T12:00:00Z`);
  const rango =
    inicio.getUTCMonth() === finSemana.getUTCMonth()
      ? `${inicio.getUTCDate()} al ${dia(finSemana)}`
      : `${dia(inicio)} al ${dia(finSemana)}`;

  return (
    <>
      <h1 className="h1 !mb-0.5">Revisiones</h1>
      <div className="text-atenuado text-[13.5px] mb-4">Semana del {rango}</div>

      {informe && fichas.length > 0 && (
        <InformeSemanal
          informe={informe}
          onAbrir={(id) => {
            setAbierto(id);
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      {fichas.length === 0 ? (
        <div className="tarjeta text-atenuado text-[13.5px]">No hay clientes activos que revisar.</div>
      ) : (
        <>
          <div className="tarjeta tarjeta-verde !p-4">
            <div className="flex items-baseline gap-2 mb-2 flex-wrap">
              <span className="num-grande !text-[30px]">{hechas.length}</span>
              <span className="text-texto-2 text-[13.5px]">
                de {total} hechas{pendientes.length > 0 ? ` · quedan ${pendientes.length}` : ""}
              </span>
            </div>
            <div className="barra-capsula !h-1.5 mb-3.5">
              <div
                className="barra-capsula-relleno"
                style={{ width: `${total ? (hechas.length / total) * 100 : 0}%`, background: "var(--color-verde)" }}
              />
            </div>
            {pendientes.length > 0 ? (
              <>
                <button
                  className="cta !mb-2 flex items-center justify-center gap-2"
                  style={{ background: "var(--color-verde)" }}
                  onClick={() => {
                    setBorradores(pendientes.map((x) => x.f.id));
                    window.scrollTo({ top: 0 });
                  }}
                >
                  <Sparkles size={16} /> Preparar borradores · {pendientes.length}{" "}
                  {pendientes.length === 1 ? "pendiente" : "pendientes"}
                </button>
                <button
                  className="ghost w-full !flex items-center justify-center gap-1.5 text-[13px]"
                  onClick={() => setAbierto(pendientes[0].f.id)}
                >
                  O uno a uno, como siempre <ArrowRight size={14} />
                </button>
              </>
            ) : (
              <div className="text-verde text-[13.5px] font-semibold flex items-center gap-1.5">
                <Check size={15} strokeWidth={3} /> Todo revisado esta semana
              </div>
            )}
          </div>

          <div className="flex gap-1.5 mb-3 flex-wrap">
            {(
              [
                ["pendientes", `Pendientes · ${pendientes.length}`],
                ["hechas", `Hechas · ${hechas.length}`],
                ["todas", "Todas"],
              ] as [Filtro, string][]
            ).map(([v, t]) => (
              <button key={v} className={`chip ${filtro === v ? "chip-activo" : ""}`} onClick={() => setFiltro(v)}>
                {t}
              </button>
            ))}
          </div>

          {filtro !== "hechas" && visibles.length > 0 && (
            <div className="flex items-center justify-between gap-2 text-[11.5px] text-atenuado mb-4 px-1 flex-wrap">
              <span className="inline-flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <Scale size={13} /> Peso
                </span>
                <span className="inline-flex items-center gap-1">
                  <ClipboardList size={13} /> Test
                </span>
                <span className="inline-flex items-center gap-1">
                  <Camera size={13} /> Foto
                </span>
              </span>
              <span>Media semanal</span>
            </div>
          )}

          {titulos.map((t) => (
            <div key={t}>
              <div className="titulo-seccion">{t}</div>
              <div className="superficie px-4 mb-5">
                {visibles
                  .filter((x) => x.g.titulo === t)
                  .map(({ f, g }) => (
                    <FilaRevision key={f.id} f={f} otraSemana={g.orden === OTRA_SEMANA} onAbrir={() => setAbierto(f.id)} />
                  ))}
              </div>
            </div>
          ))}

          {filtro === "pendientes" && pendientes.length === 0 && (
            <div className="tarjeta text-atenuado text-[13.5px]">Nada pendiente esta semana.</div>
          )}

          {filtro !== "pendientes" && hechas.length > 0 && (
            <>
              <div className="titulo-seccion">Hechas</div>
              <div className="superficie px-4 mb-5">
                {hechas.map(({ f }) => (
                  <button key={f.id} className="fila w-full text-left cursor-pointer" onClick={() => setAbierto(f.id)}>
                    <Avatar nombre={f.nombre} tamano={34} foto={f.avatar} />
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-[14.5px] leading-tight break-words">{f.nombre}</span>
                      <span className="block text-texto-2 text-[12.5px] leading-snug break-words">{resumenHecha(f)}</span>
                    </span>
                    <Check size={17} strokeWidth={3} className="text-verde shrink-0" />
                  </button>
                ))}
              </div>
            </>
          )}
          {filtro === "hechas" && hechas.length === 0 && (
            <div className="tarjeta text-atenuado text-[13.5px]">Aún no has cerrado ninguna esta semana.</div>
          )}
        </>
      )}
    </>
  );
}

/** Un cliente en el tablero: qué ajuste sale, qué ha mandado y su media de peso */
function FilaRevision({ f, otraSemana, onAbrir }: { f: FichaRonda; otraSemana: boolean; onAbrir: () => void }) {
  const ajuste = ajusteDe(f);
  const datos: [typeof Scale, boolean, string][] = [
    [Scale, f.tienePeso, "peso"],
    [ClipboardList, f.cuestionario.length > 0, "cuestionario"],
    [Camera, f.tieneFoto, "foto"],
  ];
  return (
    <button className="fila w-full text-left cursor-pointer" onClick={onAbrir}>
      <Avatar nombre={f.nombre} tamano={38} foto={f.avatar} />
      <span className="flex-1 min-w-0">
        <span className="block font-bold text-[14.5px] leading-tight break-words mb-1.5">{f.nombre}</span>
        <span className="flex items-center gap-2 flex-wrap">
          <Pildora color={ajuste.color}>{ajuste.texto}</Pildora>
          <span className="inline-flex items-center gap-1.5">
            {datos.map(([Icono, ok, nombre]) => (
              <Icono
                key={nombre}
                size={14}
                strokeWidth={2.2}
                aria-label={`${ok ? "Con" : "Sin"} ${nombre}`}
                style={{ color: ok ? "var(--color-verde)" : "var(--color-borde-2)" }}
              />
            ))}
          </span>
          {otraSemana && f.proximaRevision && (
            <span className="text-atenuado text-[11.5px] first-letter:uppercase">{fechaRevision(f.proximaRevision)}</span>
          )}
        </span>
      </span>
      <span className="text-right shrink-0">
        {f.pesoMedio !== null ? (
          <>
            <span className="block font-bold text-[16px] leading-tight tabular-nums">
              {coma(f.pesoMedio)} <span className="text-[11.5px] text-atenuado font-semibold">kg</span>
            </span>
            {f.variacionPct !== null && (
              <span
                className="block text-[12px] font-semibold tabular-nums"
                style={{ color: f.sugerencia ? "var(--color-aviso)" : "var(--color-verde)" }}
              >
                {signo(f.variacionPct)}
                {coma(Math.abs(f.variacionPct))} %
              </span>
            )}
          </>
        ) : (
          <span className="block text-atenuado text-[16px] font-bold">—</span>
        )}
      </span>
    </button>
  );
}
