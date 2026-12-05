"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  Dumbbell,
  MessageCircle,
  Minus,
  Plus,
  Sparkles,
  TrendingDown,
  UserRound,
  UtensilsCrossed,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { Avatar } from "@/componentes/ui";
import GrupoPanel from "@/componentes/GrupoPanel";
import Switch from "@/componentes/Switch";
import { avisarCambio, avisarMensaje } from "@/lib/avisos";
import { aplicarAjuste, proponerAjuste, type RepartoAjuste } from "@/lib/ajusteDieta";
import { subirCarga } from "@/lib/listosSubir";
import { diasHasta, sumarSemanas } from "@/lib/revisionCliente";
import { INFO_MACRO } from "@/lib/tipos";
import { Pildora, type EstadoIA, type FichaRonda } from "./RondaRevision";
import { ResumenSuSemana } from "./InformeSemanal";

const CARAS = ["", "😖", "😕", "😐", "🙂", "🔥"];
const PASO_KCAL = 25;
const TOPE_KCAL = 400;
const coma = (n: number, d = 1) => n.toFixed(d).replace(".", ",");
const signo = (n: number) => (n > 0 ? "+" : "−");
const kg = (n: number) => String(n).replace(".", ",");
const miles = (n: number) => Math.round(n).toLocaleString("es-ES");
const VERDE = "var(--color-verde)";

function Paso({
  id,
  n,
  titulo,
  Icono,
  color,
  nota,
  children,
}: {
  id: string;
  n: number;
  titulo: string;
  Icono: LucideIcon;
  color: string;
  /** Una línea bajo el título: por qué se propone lo que se propone */
  nota?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div id={id} className="scroll-mt-24">
      <GrupoPanel titulo={`${n} · ${titulo}`} Icono={Icono} color={color}>
        {nota && <div className="text-[12.5px] text-texto-2 -mt-1 mb-3 leading-snug break-words">{nota}</div>}
        {children}
      </GrupoPanel>
    </div>
  );
}

/**
 * La revisión de un cliente, entera en una pantalla: cómo ha ido su
 * semana, el ajuste de dieta (kcal de 25 en 25 y gramos a mano), las
 * subidas de carga que se ha ganado y el mensaje. Abajo, siempre a la
 * vista, lo que se va a aplicar y un solo botón.
 */
export default function RevisionCliente({
  f,
  hoy,
  lunes,
  hastaDomingo,
  posicion,
  total,
  yaHecha,
  ia,
  mensaje,
  onMensaje,
  pedirIA,
  onVolver,
  onCerrada,
  onLuego,
}: {
  f: FichaRonda;
  hoy: string;
  lunes: string;
  hastaDomingo: number;
  posicion: number;
  total: number;
  yaHecha: boolean;
  ia: EstadoIA | undefined;
  mensaje: string;
  onMensaje: (t: string) => void;
  pedirIA: (rehacer?: boolean) => Promise<number | null>;
  onVolver: () => void;
  onCerrada: () => void;
  onLuego: () => void;
}) {
  const [elegido, setElegido] = useState<number | null>(null);
  const [reparto, setReparto] = useState<RepartoAjuste>("repartido");
  const [manual, setManual] = useState<Record<string, number>>({});
  const [tipo, setTipo] = useState<"entreno" | "descanso">("entreno");
  const [sinSubir, setSinSubir] = useState<Set<string>>(new Set());
  const [nota, setNota] = useState("");
  const [enviar, setEnviar] = useState(true);
  const [aplicando, setAplicando] = useState(false);
  const [error, setError] = useState("");
  /* Lo que ya se aplicó en un intento que se quedó a medias: al
   * reintentar no se repite */
  const [dietaAplicada, setDietaAplicada] = useState(false);
  const [subidasHechas, setSubidasHechas] = useState<Set<string>>(new Set());
  const [mensajeEnviado, setMensajeEnviado] = useState(false);

  useEffect(() => {
    if (!ia && !yaHecha) void pedirIA();
    // Solo al abrir a este cliente (el componente lleva su id como key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const yaAjustado = f.ajustadoEstaSemana !== null || dietaAplicada;
  const redondear = (n: number) => Math.round(n / PASO_KCAL) * PASO_KCAL;
  const delta = elegido ?? redondear(ia?.datos?.delta_kcal ?? f.sugerencia?.deltaKcal ?? 0);
  const planes = [f.planes.entreno, f.planes.descanso].filter((x) => x !== null);
  const hayAjuste = !!f.dieta && !yaAjustado && delta !== 0;
  /* La propuesta de la cuenta (para saber qué filas enseñar) y la final,
   * con lo que se haya tocado a mano */
  const base = hayAjuste ? planes.map((p) => proponerAjuste(p, delta, reparto)) : [];
  const propuestas = hayAjuste ? planes.map((p) => proponerAjuste(p, delta, reparto, manual)) : [];
  const vista = propuestas.find((p) => p.tipo === tipo) ?? propuestas[0];
  const baseVista = base.find((p) => p.tipo === vista?.tipo);
  const real = vista ? Math.round(vista.despues.kcal - vista.antes.kcal) : 0;
  const tocadoAMano = Object.keys(manual).length > 0;
  const principal = propuestas.find((p) => p.tipo === "entreno") ?? propuestas[0];
  const deltaFinal = tocadoAMano && principal ? Math.round(principal.despues.kcal - principal.antes.kcal) : delta;

  const subidas = f.listos.filter((it) => !sinSubir.has(it.clave) && !subidasHechas.has(it.clave));
  const conMensaje = mensaje.trim() !== "" && enviar && !mensajeEnviado;
  const algoQueAplicar = hayAjuste || subidas.length > 0;

  const variacion =
    f.variacionPct === null ? null : `${signo(f.variacionPct)}${coma(Math.abs(f.variacionPct))} %`;
  const ritmo = `${f.ritmo > 0 ? "+" : f.ritmo < 0 ? "−" : ""}${coma(Math.abs(f.ritmo), 2).replace(/0$/, "")}`;
  const faltanEntrenos = f.objetivoEntrenos > 0 ? f.objetivoEntrenos - f.entrenos : 0;
  const pesos = f.semanas.map((s) => s.media);
  const minimo = Math.min(...pesos);
  const maximo = Math.max(...pesos);

  function cambiarDelta(n: number) {
    setElegido(Math.max(-TOPE_KCAL, Math.min(TOPE_KCAL, n)));
    setManual({});
  }

  async function reescribir() {
    const d = await pedirIA(true);
    if (d !== null && !yaAjustado) cambiarDelta(redondear(d));
  }

  /** Cierra la revisión. `sinCambios`: no toca dieta ni rutina. */
  async function cerrar(sinCambios: boolean) {
    setAplicando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const fallo = (texto: string) => {
      setAplicando(false);
      setError(texto);
    };

    let deltaAplicado = dietaAplicada ? deltaFinal : 0;
    if (!sinCambios && hayAjuste && f.dieta) {
      const ok = await aplicarAjuste(supabase, {
        clienteId: f.id,
        dietaEntreno: f.dieta,
        propuestas,
        delta: deltaFinal,
        motivo: f.sugerencia?.texto ?? "Revisión semanal",
      });
      if (!ok) return fallo("No se pudo aplicar la dieta del todo. Revisa su dieta y vuelve a intentarlo.");
      setDietaAplicada(true);
      avisarCambio(f.id, "dieta");
      deltaAplicado = deltaFinal;
    }

    let nSubidas = subidasHechas.size;
    if (!sinCambios) {
      const hechas = new Set(subidasHechas);
      for (const it of subidas) {
        const r = await subirCarga(supabase, it);
        if (r !== "ok") {
          setSubidasHechas(hechas);
          return fallo(`No se pudo subir ${it.ejercicio}${r === "parcial" ? " del todo: revisa su rutina" : ". Inténtalo de nuevo"}.`);
        }
        hechas.add(it.clave);
      }
      setSubidasHechas(hechas);
      if (hechas.size > nSubidas) avisarCambio(f.id, "rutina");
      nSubidas = hechas.size;
    }

    if (conMensaje) {
      const { error: e } = await supabase
        .from("mensajes")
        .insert({ cliente_id: f.id, remitente: "entrenador", texto: mensaje.trim() });
      if (e) return fallo("Lo demás está aplicado, pero el mensaje no se pudo enviar. Inténtalo otra vez.");
      setMensajeEnviado(true);
      avisarMensaje([f.id]);
    }

    /* Constancia de la revisión. Si la tabla aún no existe en Supabase
     * no pasa nada: queda apuntada en este móvil. */
    await supabase.from("revisiones_hechas").upsert(
      {
        cliente_id: f.id,
        semana: lunes,
        delta_kcal: deltaAplicado,
        subidas: nSubidas,
        mensaje: conMensaje || mensajeEnviado,
        nota: nota.trim() || null,
      },
      { onConflict: "cliente_id,semana" }
    );
    /* Si le tocaba esta semana (o iba atrasada), su siguiente fecha */
    if (f.proximaRevision && diasHasta(f.proximaRevision, hoy) <= hastaDomingo) {
      await supabase
        .from("profiles")
        .update({ proxima_revision: sumarSemanas(hoy, f.cadaSemanas) })
        .eq("id", f.id);
    }
    setAplicando(false);
    onCerrada();
  }

  const irA = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <>
      <div className="flex items-center justify-between mb-1.5">
        <button className="text-atenuado text-[13.5px] inline-flex items-center gap-1 cursor-pointer" onClick={onVolver}>
          <ArrowLeft size={14} /> Revisiones
        </button>
        <span className="text-atenuado text-[13px] tabular-nums">
          {posicion} de {total}
        </span>
      </div>
      <div className="barra-capsula !h-1 mb-4">
        <div className="barra-capsula-relleno" style={{ width: `${(posicion / total) * 100}%`, background: VERDE }} />
      </div>

      <div className="flex items-center gap-3 mb-3">
        <Avatar nombre={f.nombre} tamano={44} foto={f.avatar} />
        <div className="min-w-0 flex-1">
          <div className="font-bold text-[20px] leading-tight break-words">{f.nombre}</div>
          <div className="text-atenuado text-[12.5px] break-words">
            {f.objetivo ?? "Sin objetivo"}
            {f.dieta ? ` · ${f.dieta.kcal.toLocaleString("es-ES")} kcal` : " · sin dieta"}
          </div>
        </div>
        <Link href={`/clientes/${f.id}?vista=chat`} className="mini !w-9 !h-9 shrink-0 grid place-items-center" aria-label="Su chat">
          <MessageCircle size={16} />
        </Link>
        <Link href={`/clientes/${f.id}`} className="mini !w-9 !h-9 shrink-0 grid place-items-center" aria-label="Su ficha">
          <UserRound size={16} />
        </Link>
      </div>

      {yaHecha && (
        <div className="text-verde text-[13px] font-semibold flex items-center gap-1.5 mb-3">
          <Check size={14} strokeWidth={3} /> Ya revisado esta semana
        </div>
      )}

      {/* Índice: toca y baja a ese paso */}
      <div className="flex gap-1.5 mb-4">
        {(
          [
            ["paso-semana", "Semana"],
            ["paso-dieta", "Dieta"],
            ["paso-entreno", "Entreno"],
            ["paso-mensaje", "Mensaje"],
          ] as const
        ).map(([id, t]) => (
          <button key={id} className="chip !px-1.5 flex-1 text-center" onClick={() => irA(id)}>
            {t}
          </button>
        ))}
      </div>

      <Paso
        id="paso-semana"
        n={1}
        titulo="CÓMO HA IDO LA SEMANA"
        Icono={TrendingDown}
        color="var(--color-turquesa)"
        nota={f.suSemana ? undefined : ia?.datos?.resumen}
      >
        {f.suSemana && <ResumenSuSemana s={f.suSemana} />}
        <div className="grid grid-cols-2 gap-2 mb-3">
          <Cifra
            titulo="Media de peso"
            valor={f.pesoMedio !== null ? `${coma(f.pesoMedio)} kg` : "Sin peso"}
            detalle={
              f.pesoMedio === null
                ? "no se ha pesado"
                : variacion === null
                  ? "sin semana anterior"
                  : `${variacion} · objetivo ${ritmo} %`
            }
            color={f.pesoMedio === null || variacion === null ? "text-atenuado" : f.sugerencia ? "text-aviso" : "text-verde"}
          />
          <Cifra
            titulo="Entrenos"
            valor={f.objetivoEntrenos > 0 ? `${f.entrenos} de ${f.objetivoEntrenos}` : String(f.entrenos)}
            detalle={f.objetivoEntrenos === 0 ? "sin rutina" : faltanEntrenos > 0 ? `${faltanEntrenos} menos de lo previsto` : "semana cumplida"}
            color={f.objetivoEntrenos === 0 ? "text-atenuado" : faltanEntrenos > 0 ? "text-aviso" : "text-verde"}
          />
          <Cifra
            titulo="Dieta cumplida"
            valor={f.dietaPct !== null ? `${f.dietaPct} %` : "Sin datos"}
            detalle={f.dietaPct === null ? "no marca las comidas" : "comidas marcadas en 7 días"}
            color={f.dietaPct === null ? "text-atenuado" : f.dietaPct >= 80 ? "text-verde" : f.dietaPct >= 50 ? "text-aviso" : "text-peligro"}
          />
          <Cifra
            titulo="Sensación"
            valor={f.sensacion !== null ? `${CARAS[Math.round(f.sensacion)]} ${coma(f.sensacion)}` : "Sin datos"}
            detalle={f.sensacion !== null ? "media de sus entrenos" : "no la ha apuntado"}
            color="text-atenuado"
          />
        </div>

        {f.semanas.length > 0 && (
          <div className="superficie px-4 pt-3 pb-2 mb-3">
            <div className="titulo-tarjeta !mb-1">Media de peso semanal</div>
            {f.semanas.map((s) => (
              <div key={s.inicio} className="flex items-center gap-2 py-1.5 text-[13px]">
                <span className="text-atenuado w-[50px] shrink-0">
                  {new Date(`${s.inicio}T12:00:00Z`)
                    .toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" })
                    .replace(".", "")}
                </span>
                <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: "var(--color-borde-2)" }}>
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${maximo === minimo ? 70 : 35 + ((s.media - minimo) / (maximo - minimo)) * 65}%`,
                      background: "var(--color-turquesa)",
                    }}
                  />
                </div>
                <b className="w-[42px] text-right shrink-0 tabular-nums">{coma(s.media)}</b>
                <span className="w-[54px] text-right shrink-0 text-[12px] font-semibold tabular-nums text-texto-2">
                  {s.variacionPct === null ? "" : `${signo(s.variacionPct)}${coma(Math.abs(s.variacionPct))} %`}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="superficie px-4 py-3">
          <div className="titulo-tarjeta !mb-1.5">Su cuestionario</div>
          <div className="flex gap-3">
            <div className="flex-1 min-w-0">
              {f.cuestionario.length === 0 ? (
                <div className="text-atenuado text-[13px]">No lo ha contestado.</div>
              ) : (
                f.cuestionario.map((q) => (
                  <div key={q.pregunta} className="mb-2 last:mb-0">
                    <div className="text-[12px] text-atenuado break-words">{q.pregunta}</div>
                    <div className="text-[13.5px] break-words">{q.respuesta}</div>
                  </div>
                ))
              )}
            </div>
            {f.foto && (
              // eslint-disable-next-line @next/next/no-img-element -- URL firmada que caduca
              <img
                src={f.foto.url}
                alt={`Última foto de ${f.nombre}`}
                className="w-[76px] h-[100px] object-cover rounded-[10px] border border-borde shrink-0"
              />
            )}
          </div>
        </div>
      </Paso>

      <Paso
        id="paso-dieta"
        n={2}
        titulo="AJUSTE DE DIETA"
        Icono={UtensilsCrossed}
        color={VERDE}
        nota={
          !f.dieta
            ? undefined
            : ia?.datos?.propuesta
              ? ia.datos.propuesta
              : f.sugerencia
                ? `Sugerido ${signo(f.sugerencia.deltaKcal)}${Math.abs(f.sugerencia.deltaKcal)} kcal: va a ${variacion} por semana y el objetivo es ${ritmo} %.`
                : f.variacionPct === null
                  ? "Sin dos semanas de peso no hay con qué comparar."
                  : "Va al ritmo previsto: nada que cambiar."
        }
      >
        {!f.dieta ? (
          <div className="text-atenuado text-[13.5px]">No tiene dieta activa.</div>
        ) : yaAjustado ? (
          <div className="text-[13.5px] text-texto-2 flex items-center gap-1.5">
            <Check size={14} strokeWidth={3} className="text-verde shrink-0" />
            <span>
              Ya ajustada esta semana
              {f.ajustadoEstaSemana !== null && ` (${signo(f.ajustadoEstaSemana)}${Math.abs(f.ajustadoEstaSemana)} kcal)`}.
            </span>
          </div>
        ) : (
          <>
            <div className="tarjeta !p-4 !mb-3">
              <div className="flex items-center gap-3">
                <button
                  className="w-11 h-11 rounded-[12px] border border-borde-2 bg-campo grid place-items-center text-white shrink-0 cursor-pointer disabled:opacity-40"
                  onClick={() => cambiarDelta(delta - PASO_KCAL)}
                  disabled={delta <= -TOPE_KCAL}
                  aria-label={`Quitar ${PASO_KCAL} kcal`}
                >
                  <Minus size={18} />
                </button>
                <div className="flex-1 text-center min-w-0">
                  <div
                    className={`font-bold text-[26px] leading-none tabular-nums ${delta === 0 ? "text-atenuado" : delta < 0 ? "text-aviso" : "text-acento"}`}
                  >
                    {delta === 0 ? "Sin cambio" : `${signo(delta)}${Math.abs(delta)} kcal`}
                  </div>
                  <div className="text-texto-2 text-[12.5px] mt-1.5 tabular-nums">
                    {delta === 0 ? (
                      `Se queda en ${miles(f.dieta.kcal)} kcal`
                    ) : (
                      <>
                        {miles(f.dieta.kcal)} → <b className="text-white">{miles(f.dieta.kcal + (principal ? Math.round(principal.despues.kcal - principal.antes.kcal) : delta))} kcal</b>
                      </>
                    )}
                  </div>
                </div>
                <button
                  className="w-11 h-11 rounded-[12px] border border-borde-2 bg-campo grid place-items-center text-white shrink-0 cursor-pointer disabled:opacity-40"
                  onClick={() => cambiarDelta(delta + PASO_KCAL)}
                  disabled={delta >= TOPE_KCAL}
                  aria-label={`Añadir ${PASO_KCAL} kcal`}
                >
                  <Plus size={18} />
                </button>
              </div>
            </div>

            {delta !== 0 && vista && (
              <>
                <div className="text-[12.5px] text-texto-2 font-semibold mb-1.5">
                  {delta < 0 ? "¿De dónde lo quito?" : "¿Dónde lo añado?"}
                </div>
                <div className="flex gap-1.5 mb-3">
                  {(
                    [
                      ["repartido", "Repartido"],
                      ["hidratos", "Hidratos"],
                      ["grasas", "Grasas"],
                    ] as [RepartoAjuste, string][]
                  ).map(([v, t]) => (
                    <button
                      key={v}
                      className={`chip !px-1.5 flex-1 text-center ${reparto === v ? "chip-activo" : ""}`}
                      onClick={() => {
                        setReparto(v);
                        setManual({});
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {propuestas.length > 1 && (
                  <div className="flex gap-1.5 mb-3">
                    {propuestas.map((p) => (
                      <button
                        key={p.tipo}
                        className={`tab !text-[13px] ${p.tipo === vista.tipo ? "tab-activa" : ""}`}
                        onClick={() => setTipo(p.tipo)}
                      >
                        Día de {p.tipo}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex gap-2 mb-3">
                  <Macro titulo="PROTEÍNA" antes={vista.antes.prot} despues={vista.despues.prot} color={INFO_MACRO.proteina.color} />
                  <Macro titulo="HIDRATOS" antes={vista.antes.carb} despues={vista.despues.carb} color={INFO_MACRO.carbohidratos.color} />
                  <Macro titulo="GRASAS" antes={vista.antes.gras} despues={vista.despues.gras} color={INFO_MACRO.grasas.color} />
                </div>

                <div className="superficie px-4 pt-3 mb-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="titulo-tarjeta !mb-0">Qué cambia en su plato</div>
                    <span className="text-[12px] text-atenuado tabular-nums shrink-0">
                      {signo(real)}
                      {Math.abs(real)} kcal
                    </span>
                  </div>
                  {(baseVista?.cambios ?? []).length === 0 ? (
                    <div className="text-atenuado text-[13px] py-3">
                      En esta dieta no hay {reparto === "grasas" ? "grasas" : reparto === "hidratos" ? "hidratos" : "hidratos ni grasas"} que ajustar.
                    </div>
                  ) : (
                    (baseVista?.cambios ?? []).map((c) => {
                      const gramos = manual[c.itemId] ?? c.despues;
                      const poner = (g: number) => setManual({ ...manual, [c.itemId]: Math.max(5, g) });
                      return (
                        <div key={c.itemId} className="fila !gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-[13.5px] leading-tight break-words">{c.alimento}</div>
                            <div className="text-atenuado text-[11.5px] break-words">
                              {c.comida}
                              {c.opcion === 1 ? " (B)" : ""} · antes {c.antes} g
                            </div>
                          </div>
                          <span className="stepper !gap-1.5 shrink-0">
                            <button onClick={() => poner(gramos - 5)} aria-label={`Menos ${c.alimento}`}>
                              −
                            </button>
                            <span className={`!min-w-[48px] tabular-nums ${gramos === c.antes ? "text-atenuado" : ""}`}>{gramos} g</span>
                            <button onClick={() => poner(gramos + 5)} aria-label={`Más ${c.alimento}`}>
                              +
                            </button>
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
            <Link
              href={`/clientes/${f.id}?vista=dieta`}
              className="text-acento text-[12.5px] font-semibold inline-flex items-center gap-1 mt-1"
            >
              Abrir su dieta entera <ArrowRight size={13} />
            </Link>
          </>
        )}
      </Paso>

      <Paso
        id="paso-entreno"
        n={3}
        titulo="AJUSTE DE ENTRENO"
        Icono={Dumbbell}
        color="var(--color-acento)"
        nota={
          f.semanaRutina === null
            ? undefined
            : `Semana ${f.semanaRutina} de ${f.totalSemanas} de su rutina.${f.listos.length > 0 ? ` Ha llegado al tope del rango en ${f.listos.length} ${f.listos.length === 1 ? "ejercicio" : "ejercicios"}.` : ""}`
        }
      >
        {f.semanaRutina === null ? (
          <div className="text-atenuado text-[13.5px] mb-3">No tiene rutina activa.</div>
        ) : f.listos.length === 0 ? (
          <div className="text-atenuado text-[13.5px] mb-3">Ninguna subida de carga pendiente.</div>
        ) : (
          <div className="superficie px-4 mb-3">
            {f.listos.map((it) => {
              const hecha = subidasHechas.has(it.clave);
              const marcada = hecha || !sinSubir.has(it.clave);
              return (
                <button
                  key={it.clave}
                  className="fila w-full text-left cursor-pointer"
                  disabled={hecha}
                  aria-pressed={marcada}
                  onClick={() => {
                    const nuevo = new Set(sinSubir);
                    if (nuevo.has(it.clave)) nuevo.delete(it.clave);
                    else nuevo.add(it.clave);
                    setSinSubir(nuevo);
                  }}
                >
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-[13.5px] leading-tight break-words">{it.ejercicio}</span>
                    <span className={`block text-[12.5px] font-semibold tabular-nums ${marcada ? "text-acento" : "text-atenuado"}`}>
                      {marcada ? `${kg(it.kgActual)} → ${kg(it.kgNuevo)} kg` : `Se queda en ${kg(it.kgActual)} kg`}
                      {hecha ? " · subido" : ""}
                    </span>
                  </span>
                  <span
                    className={`w-7 h-7 rounded-full grid place-items-center shrink-0 ${marcada ? "bg-acento text-fondo" : "border border-borde-2 text-transparent"}`}
                  >
                    <Check size={15} strokeWidth={3} />
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <textarea
          className="input !mb-2 !text-[13.5px] resize-none"
          rows={2}
          placeholder="Nota de la revisión, solo para ti (opcional)"
          value={nota}
          onChange={(e) => setNota(e.target.value)}
        />
        <Link href={`/clientes/${f.id}?vista=entreno`} className="text-acento text-[12.5px] font-semibold inline-flex items-center gap-1">
          Abrir su rutina <ArrowRight size={13} />
        </Link>
      </Paso>

      <Paso id="paso-mensaje" n={4} titulo={`MENSAJE PARA ${f.nombre.split(" ")[0].toUpperCase()}`} Icono={MessageCircle} color="var(--color-morado)">
        {ia?.cargando && !ia.datos ? (
          <div className="flex flex-col gap-2 py-1 mb-2.5" aria-label="Preparando el mensaje">
            {[92, 100, 76].map((w) => (
              <div key={w} className="h-3 rounded bg-borde/70 animate-pulse" style={{ width: `${w}%` }} />
            ))}
            <div className="text-atenuado text-[12px] mt-1">Mirando su semana…</div>
          </div>
        ) : (
          <textarea
            className="input !mb-2.5 !text-[13.5px] leading-relaxed resize-none"
            rows={5}
            placeholder="Escríbele cómo ha ido la semana y qué cambia"
            value={mensaje}
            onChange={(e) => onMensaje(e.target.value)}
            disabled={mensajeEnviado}
          />
        )}
        {ia?.error && (
          <div className="text-[12.5px] text-peligro flex items-start gap-1.5 mb-2.5">
            <AlertCircle size={14} className="shrink-0 mt-[2px]" />
            <span className="min-w-0 break-words">{ia.error}</span>
          </div>
        )}
        {mensajeEnviado ? (
          <div className="text-verde text-[13px] font-semibold flex items-center gap-1.5">
            <Check size={14} strokeWidth={3} /> Enviado
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <button className="chip inline-flex items-center gap-1.5" onClick={() => void reescribir()} disabled={ia?.cargando}>
              <Sparkles size={13} /> {ia?.cargando ? "Escribiendo…" : ia?.datos ? "Reescribir con IA" : "Escribir con IA"}
            </button>
            <label className="text-[12.5px] text-texto-2 inline-flex items-center gap-2">
              Enviar al chat
              <Switch checked={enviar} onChange={setEnviar} label="Enviar el mensaje al chat" />
            </label>
          </div>
        )}
      </Paso>

      {/* Lo que se va a aplicar, siempre a la vista */}
      <div
        className="sticky z-[5] -mx-[18px] px-[18px] pt-3 pb-3 border-t border-borde"
        style={{ bottom: "calc(var(--alto-barra-inferior) + env(safe-area-inset-bottom))", background: "var(--color-fondo)" }}
      >
        <div className="flex gap-1.5 flex-wrap mb-2.5">
          {hayAjuste && (
            <Pildora color={deltaFinal < 0 ? "var(--color-aviso)" : "var(--color-acento)"}>
              {signo(deltaFinal)}
              {Math.abs(deltaFinal)} kcal
            </Pildora>
          )}
          {subidas.length > 0 && (
            <Pildora color="var(--color-acento)">
              {subidas.length} {subidas.length === 1 ? "subida de carga" : "subidas de carga"}
            </Pildora>
          )}
          {conMensaje && <Pildora color="var(--color-morado)">Mensaje</Pildora>}
          {!algoQueAplicar && !conMensaje && <Pildora color="var(--color-atenuado)">Sin cambios</Pildora>}
        </div>
        {error && (
          <div className="text-peligro text-[13px] mb-2 flex items-start gap-1.5">
            <AlertCircle size={14} className="shrink-0 mt-[3px]" />
            <span className="min-w-0 break-words">{error}</span>
          </div>
        )}
        <button className="cta !mb-2 flex items-center justify-center gap-2" onClick={() => void cerrar(false)} disabled={aplicando}>
          {aplicando ? (
            "Aplicando…"
          ) : (
            <>
              {algoQueAplicar ? "Aplicar todo y siguiente" : conMensaje ? "Enviar mensaje y siguiente" : "Hecha · siguiente"}
              <ArrowRight size={16} />
            </>
          )}
        </button>
        <div className="flex gap-2">
          {algoQueAplicar && (
            <button className="tab !text-[13px]" onClick={() => void cerrar(true)} disabled={aplicando}>
              Sin cambios
            </button>
          )}
          <button className="tab !text-[13px] inline-flex items-center justify-center gap-1" onClick={onLuego} disabled={aplicando}>
            <CalendarClock size={13} /> Dejar para luego
          </button>
        </div>
      </div>
    </>
  );
}

function Cifra({ titulo, valor, detalle, color }: { titulo: string; valor: string; detalle: string; color: string }) {
  return (
    <div className="tarjeta !mb-0 !p-3 min-w-0">
      <div className="text-atenuado text-[11px]">{titulo}</div>
      <div className="font-bold text-[18px] leading-tight break-words tabular-nums">{valor}</div>
      <div className={`text-[11.5px] font-semibold leading-snug break-words ${color}`}>{detalle}</div>
    </div>
  );
}

function Macro({ titulo, antes, despues, color }: { titulo: string; antes: number; despues: number; color: string }) {
  const a = Math.round(antes);
  const d = Math.round(despues);
  return (
    <div className="flex-1 min-w-0 rounded-[10px] bg-campo border border-borde-2 px-1 py-2 text-center">
      <div className="text-[10px] font-bold tracking-wide" style={{ color }}>
        {titulo}
      </div>
      <div className="font-bold text-[15px] leading-tight tabular-nums">{d} g</div>
      <div className={`text-[11px] tabular-nums ${a !== d ? "text-aviso font-semibold" : "text-atenuado"}`}>
        {a !== d ? `antes ${a}` : "igual"}
      </div>
    </div>
  );
}
