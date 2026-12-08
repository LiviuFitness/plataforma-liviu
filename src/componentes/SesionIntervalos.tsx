"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Check, Pause, Play, SkipBack, SkipForward, Timer, X } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { encolar, subirSesion, type SesionParaSubir } from "@/lib/subirSesion";
import { minutosTotales, nombreIntervalos, textoSegundos, type Intervalos } from "@/lib/intervalos";

/**
 * Día por tiempo (tabata / intervalos / circuito): un temporizador a
 * pantalla completa que dice qué toca, suena y vibra al cambiar de fase
 * y cuenta las vueltas. Al terminar se guarda como una sesión normal
 * (cada ejercicio hecho, como serie completada) con las vueltas hechas,
 * el tiempo y la sensación, y a Liviu le llega el aviso.
 */

export interface EjercicioIntervalos {
  rutinaEjercicioId: string;
  ejercicioId: string;
  nombre: string;
  notas: string;
  /** Tipos de sus series pautadas (normalmente 1) */
  series: string[];
}

type TipoFase = "prep" | "trabajo" | "descanso" | "vuelta" | "libre";
interface Fase {
  tipo: TipoFase;
  /** Segundos; 0 en «libre» (circuito: a su ritmo) */
  dur: number;
  /** Ejercicio que toca (o que viene, en los descansos) */
  ej: number;
  /** Vuelta (0…), la que viene en el descanso entre vueltas */
  vuelta: number;
}

const PREPARACION = 10;

function construirFases(i: Intervalos, n: number): Fase[] {
  const fases: Fase[] = [{ tipo: "prep", dur: PREPARACION, ej: 0, vuelta: 0 }];
  for (let v = 0; v < i.vueltas; v++) {
    for (let e = 0; e < n; e++) {
      fases.push(i.modo === "circuito" ? { tipo: "libre", dur: 0, ej: e, vuelta: v } : { tipo: "trabajo", dur: i.trabajo, ej: e, vuelta: v });
      const ultimaDeVuelta = e === n - 1;
      if (!ultimaDeVuelta) {
        if (i.modo !== "circuito" && i.descanso > 0) fases.push({ tipo: "descanso", dur: i.descanso, ej: e + 1, vuelta: v });
      } else if (v < i.vueltas - 1) {
        if (i.descanso_vueltas > 0) fases.push({ tipo: "vuelta", dur: i.descanso_vueltas, ej: 0, vuelta: v + 1 });
        else if (i.modo !== "circuito" && i.descanso > 0) fases.push({ tipo: "descanso", dur: i.descanso, ej: 0, vuelta: v + 1 });
      }
    }
  }
  return fases;
}

const SENSACIONES = [
  { valor: 1, emoji: "😖", etiqueta: "Muy duro" },
  { valor: 2, emoji: "😕", etiqueta: "Duro" },
  { valor: 3, emoji: "😐", etiqueta: "Normal" },
  { valor: 4, emoji: "🙂", etiqueta: "Bien" },
  { valor: 5, emoji: "🔥", etiqueta: "¡Genial!" },
];

const COLOR: Record<TipoFase, { texto: string; arco: string; fondo: string; etiqueta: string }> = {
  prep: { texto: "#29abe2", arco: "#29abe2", fondo: "linear-gradient(180deg, rgba(41,171,226,.24), rgba(10,12,14,1) 75%)", etiqueta: "PREPÁRATE" },
  trabajo: { texto: "#ff8a65", arco: "#ff8a65", fondo: "linear-gradient(180deg, rgba(226,85,41,.32), rgba(10,12,14,1) 75%)", etiqueta: "TRABAJO" },
  libre: { texto: "#ff8a65", arco: "#ff8a65", fondo: "linear-gradient(180deg, rgba(226,85,41,.32), rgba(10,12,14,1) 75%)", etiqueta: "A TU RITMO" },
  descanso: { texto: "#4ecb8d", arco: "#4ecb8d", fondo: "linear-gradient(180deg, rgba(78,203,141,.26), rgba(10,12,14,1) 75%)", etiqueta: "DESCANSO" },
  vuelta: { texto: "#4ecb8d", arco: "#4ecb8d", fondo: "linear-gradient(180deg, rgba(78,203,141,.26), rgba(10,12,14,1) 75%)", etiqueta: "DESCANSO ENTRE VUELTAS" },
};

/* --- Sonido y vibración (el audio se desbloquea al pulsar Empezar) --- */
let audio: AudioContext | null = null;
function desbloquearAudio() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!audio && Ctx) audio = new Ctx();
    void audio?.resume();
  } catch {
    audio = null;
  }
}
function pitido(frecuencia: number, duracion = 0.15, retraso = 0) {
  if (!audio) return;
  try {
    const o = audio.createOscillator();
    const g = audio.createGain();
    const t = audio.currentTime + retraso;
    o.frequency.value = frecuencia;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duracion);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + duracion + 0.02);
  } catch {
    /* sin sonido: da igual */
  }
}
function vibrar(patron: number | number[]) {
  try {
    navigator.vibrate?.(patron);
  } catch {
    /* iPhone no vibra desde la web */
  }
}

const ahoraMs = () => Date.now();
const mmss = (seg: number) => `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")}`;

export default function SesionIntervalos({
  clienteId,
  diaId,
  nombreDia,
  intervalos,
  ejercicios,
}: {
  clienteId: string;
  diaId: string;
  nombreDia: string;
  intervalos: Intervalos;
  ejercicios: EjercicioIntervalos[];
}) {
  const router = useRouter();
  const n = ejercicios.length;
  const fases = useMemo(() => construirFases(intervalos, n), [intervalos, n]);
  const totalMin = minutosTotales(intervalos, n);

  const [pantalla, setPantalla] = useState<"previa" | "marcha" | "fin">("previa");
  const [idx, setIdx] = useState(0);
  /* Cuándo acaba la fase (ms) mientras corre; lo que queda, en pausa */
  const [fin, setFin] = useState(0);
  const [restante, setRestante] = useState(0);
  const [corriendo, setCorriendo] = useState(false);
  /* Inicio de la fase «libre» del circuito */
  const [inicioFase, setInicioFase] = useState(0);
  const [ahora, setAhora] = useState(0);
  const [inicio, setInicio] = useState<number | null>(null);
  const [terminadoEn, setTerminadoEn] = useState<number | null>(null);
  const [hechos, setHechos] = useState<Set<number>>(() => new Set());
  const [vueltasHechas, setVueltasHechas] = useState(0);
  const [sensacion, setSensacion] = useState<number | null>(null);
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [sinRed, setSinRed] = useState(false);
  const bloqueo = useRef<{ release: () => Promise<void> } | null>(null);
  const ultimoPitido = useRef(-1);

  const fase = fases[Math.min(idx, fases.length - 1)];

  /** Entrar en la fase k a la hora t. */
  function irA(k: number, t: number) {
    if (k >= fases.length) {
      terminar(t, intervalos.vueltas);
      return;
    }
    const f = fases[k];
    setIdx(k);
    setInicioFase(t);
    setFin(t + f.dur * 1000);
    setRestante(f.dur * 1000);
    ultimoPitido.current = -1;
    if (f.tipo === "trabajo" || f.tipo === "libre") {
      setHechos((h) => (h.has(f.ej) ? h : new Set(h).add(f.ej)));
      pitido(880, 0.12);
      pitido(880, 0.25, 0.16);
      vibrar([150, 80, 150]);
    } else if (f.tipo !== "prep") {
      pitido(520, 0.3);
      vibrar(250);
    }
    /* Vueltas completas: al pasar a otra vuelta */
    const anterior = fases[k - 1];
    if (anterior && f.vuelta > anterior.vuelta) setVueltasHechas(f.vuelta);
    else if (f.tipo === "vuelta") setVueltasHechas(f.vuelta);
  }

  function terminar(t: number, vueltas: number) {
    setCorriendo(false);
    setTerminadoEn(t);
    setVueltasHechas(vueltas);
    setPantalla("fin");
    pitido(660, 0.15);
    pitido(880, 0.15, 0.18);
    pitido(1100, 0.4, 0.36);
    vibrar([200, 100, 200, 100, 400]);
    void bloqueo.current?.release().catch(() => {});
    bloqueo.current = null;
  }

  async function empezar() {
    desbloquearAudio();
    const t = ahoraMs();
    setInicio(t);
    setAhora(t);
    setPantalla("marcha");
    setCorriendo(true);
    irA(0, t);
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      bloqueo.current = (await wl?.request("screen")) ?? null;
    } catch {
      /* la pantalla puede apagarse: el reloj sigue igual al volver */
    }
  }

  /** Cada tick: cambia de fase al acabar el tiempo y pita en los 3 últimos segundos. */
  function paso(t: number) {
    if (fase.dur === 0) return;
    const quedan = Math.ceil((fin - t) / 1000);
    if (t >= fin) {
      /* Se salta lo que haya pasado con la pantalla apagada */
      let k = idx + 1;
      let finK = fin;
      while (k < fases.length && fases[k].dur > 0 && finK + fases[k].dur * 1000 <= t) {
        finK += fases[k].dur * 1000;
        k++;
      }
      irA(k, finK);
    } else if (quedan <= 3 && quedan >= 1 && ultimoPitido.current !== quedan) {
      ultimoPitido.current = quedan;
      pitido(fase.tipo === "trabajo" ? 660 : 440, 0.08);
    }
  }
  const pasoRef = useRef(paso);
  useEffect(() => {
    pasoRef.current = paso;
  });

  /* El reloj: por horas, no restando segundos, para que vaya bien aunque
   * el móvil se bloquee o la app quede en segundo plano un rato */
  useEffect(() => {
    if (pantalla !== "marcha" || !corriendo) return;
    const tick = setInterval(() => {
      const t = ahoraMs();
      setAhora(t);
      pasoRef.current(t);
    }, 200);
    return () => clearInterval(tick);
  }, [pantalla, corriendo]);

  /* Al volver a la app, la pantalla se reactiva */
  useEffect(() => {
    if (pantalla !== "marcha") return;
    const volver = () => {
      if (document.visibilityState === "visible") desbloquearAudio();
    };
    document.addEventListener("visibilitychange", volver);
    return () => document.removeEventListener("visibilitychange", volver);
  }, [pantalla]);

  function pausar() {
    const t = ahoraMs();
    if (corriendo) {
      setRestante(Math.max(0, fin - t));
      setCorriendo(false);
    } else {
      desbloquearAudio();
      setFin(t + restante);
      setAhora(t);
      setCorriendo(true);
    }
  }

  function saltar() {
    const t = ahoraMs();
    irA(idx + 1, t);
    if (!corriendo) setCorriendo(true);
    setAhora(t);
  }

  function atras() {
    const t = ahoraMs();
    /* Si lleva poco en este ejercicio, al anterior; si no, repite este */
    const esEjercicio = fase.tipo === "trabajo" || fase.tipo === "libre";
    const lleva = corriendo ? t - inicioFase : fase.dur * 1000 - restante;
    let k = esEjercicio && lleva > 3000 ? idx : idx - 1;
    while (k > 0 && fases[k].tipo !== "trabajo" && fases[k].tipo !== "libre") k--;
    irA(Math.max(0, k), t);
    if (!corriendo) setCorriendo(true);
    setAhora(t);
  }

  function terminarYa() {
    if (!confirm("¿Terminar ya? Se guarda lo que llevas hecho.")) return;
    terminar(ahoraMs(), vueltasHechas);
  }

  async function guardar() {
    if (!inicio) return;
    setGuardando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const fechaInicio = new Date(inicio).toISOString();
    const paquete: SesionParaSubir = {
      id: `${clienteId}:${fechaInicio}`,
      nombreDia,
      sesion: {
        cliente_id: clienteId,
        dia_id: diaId,
        fecha_inicio: fechaInicio,
        fecha_fin: new Date(terminadoEn ?? ahoraMs()).toISOString(),
        prs_pre: null,
        sensacion,
        notas_cliente: nota.trim() || null,
        intervalos: { ...intervalos, vueltas_hechas: vueltasHechas },
      },
      /* Cada ejercicio hecho cuenta como sus series completadas (sin kg ni reps) */
      series: ejercicios.flatMap((e, i) =>
        (e.series.length ? e.series : ["efectiva"]).map((tipo, j) => ({
          rutina_ejercicio_id: e.rutinaEjercicioId,
          ejercicio_id: e.ejercicioId,
          orden: j,
          tipo,
          kg: null,
          carga_texto: null,
          reps: null,
          reps_extra: null,
          rir: null,
          tecnica: null,
          completada: hechos.has(i),
        }))
      ),
    };
    const r = await subirSesion(supabase, paquete);
    if (r === "sin-red") {
      encolar(paquete);
      setSinRed(true);
      setGuardando(false);
      return;
    }
    if (r === "error") {
      setError("No se pudo guardar el entreno. Inténtalo de nuevo.");
      setGuardando(false);
      return;
    }
    router.push("/inicio");
    router.refresh();
  }

  /* ---------- Antes de empezar ---------- */
  if (pantalla === "previa") {
    return (
      <div className="pb-10">
        <Link href="/inicio" className="ghost !px-0 !py-1 inline-flex items-center gap-1.5 text-[13px]">
          <ArrowLeft size={14} /> Inicio
        </Link>
        <h1 className="h1 !mt-1 break-words">{nombreDia}</h1>
        <div className="sub">
          {nombreIntervalos(intervalos)} · {intervalos.vueltas} {intervalos.vueltas === 1 ? "vuelta" : "vueltas"} · {n}{" "}
          {n === 1 ? "ejercicio" : "ejercicios"}
          {totalMin ? ` · ≈ ${totalMin} min` : ""}
        </div>

        <section className="tarjeta tarjeta-naranja">
          <div className="titulo-tarjeta flex items-center gap-1.5">
            <Timer size={13} /> CÓMO VA
          </div>
          <ul className="text-[13.5px]">
            {intervalos.modo === "circuito" ? (
              <li className="py-1.5 border-b border-borde">
                Haz cada ejercicio a tu ritmo y pulsa <b>Hecho</b> para pasar al siguiente.
              </li>
            ) : intervalos.protocolo === "emom" ? (
              <li className="py-1.5 border-b border-borde">
                Cada {textoSegundos(intervalos.trabajo)} empieza un ejercicio: hazlo y descansa lo que sobre.
              </li>
            ) : (
              <li className="flex justify-between gap-3 py-1.5 border-b border-borde">
                Trabajo / descanso
                <span className="text-atenuado whitespace-nowrap">
                  {textoSegundos(intervalos.trabajo)} / {textoSegundos(intervalos.descanso)}
                </span>
              </li>
            )}
            <li className="flex justify-between gap-3 py-1.5 border-b border-borde">
              Vueltas al circuito <span className="text-atenuado whitespace-nowrap">{intervalos.vueltas}</span>
            </li>
            <li className="flex justify-between gap-3 py-1.5">
              Descanso entre vueltas
              <span className="text-atenuado whitespace-nowrap">
                {intervalos.descanso_vueltas ? textoSegundos(intervalos.descanso_vueltas) : "sin descanso"}
              </span>
            </li>
          </ul>
        </section>

        <section className="tarjeta">
          <div className="titulo-tarjeta">EL CIRCUITO</div>
          <ol>
            {ejercicios.map((e, i) => (
              <li key={e.rutinaEjercicioId} className="flex gap-3 py-2 border-b border-borde last:border-0">
                <span className="w-6 h-6 rounded-full bg-campo border border-borde-2 text-[12px] font-bold flex items-center justify-center shrink-0">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <div className="text-[14.5px] font-semibold leading-tight break-words">{e.nombre}</div>
                  {e.notas && <div className="text-atenuado text-[12.5px] leading-snug mt-0.5 break-words">{e.notas}</div>}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="text-atenuado text-[12.5px] text-center mb-2">Sube el volumen: suena al cambiar de fase.</div>
        <button className="cta !mb-0 flex items-center justify-center gap-2" onClick={empezar} disabled={n === 0}>
          <Play size={16} fill="currentColor" /> Empezar
        </button>
      </div>
    );
  }

  /* ---------- Al terminar ---------- */
  if (pantalla === "fin") {
    const minutos = inicio && terminadoEn ? Math.max(1, Math.round((terminadoEn - inicio) / 60000)) : 0;
    const completo = vueltasHechas >= intervalos.vueltas;
    return (
      <div className="pb-10">
        <div className="text-center pt-4 pb-2">
          <div className="text-[44px] leading-none">{completo ? "🔥" : "💪"}</div>
          <h1 className="h1 !mt-2">{completo ? "¡Circuito completo!" : "Entreno hecho"}</h1>
          <div className="sub !mb-3">{nombreDia}</div>
        </div>
        <div className="grid grid-cols-3 gap-2 mb-3">
          {[
            [`${vueltasHechas}/${intervalos.vueltas}`, "vueltas"],
            [`${minutos}`, "minutos"],
            [`${hechos.size}/${n}`, "ejercicios"],
          ].map(([valor, etiqueta]) => (
            <div key={etiqueta} className="tarjeta !mb-0 !p-3 text-center">
              <div className="text-[22px] font-extrabold tabular-nums">{valor}</div>
              <div className="text-atenuado text-[12px]">{etiqueta}</div>
            </div>
          ))}
        </div>

        <section className="tarjeta">
          <div className="titulo-tarjeta">¿QUÉ TAL HA IDO?</div>
          <div className="flex gap-1.5">
            {SENSACIONES.map((s) => (
              <button
                key={s.valor}
                onClick={() => setSensacion(s.valor)}
                className={`flex-1 min-w-0 flex flex-col items-center gap-1 py-3 rounded-[12px] border cursor-pointer anim-pulsable ${
                  sensacion === s.valor ? "border-acento bg-acento/10" : "border-borde-2 bg-campo"
                }`}
              >
                <span className="text-[22px]">{s.emoji}</span>
                <span className="text-[10.5px] text-atenuado text-center leading-tight">{s.etiqueta}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="tarjeta">
          <div className="titulo-tarjeta">NOTA PARA TU ENTRENADOR (OPCIONAL)</div>
          <textarea
            className="w-full bg-campo border border-borde-2 rounded-[10px] text-white p-2.5 px-3 text-[14px] resize-y font-cuerpo"
            rows={3}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Molestias, sensaciones, lo que quieras contarle…"
          />
        </section>

        {sinRed ? (
          <div className="tarjeta tarjeta-verde text-[13.5px] text-texto-2">
            Sin conexión ahora mismo: tu entreno se ha quedado guardado en el móvil y se subirá solo cuando vuelva la red.
            <Link href="/inicio" className="cta !mb-0 !mt-3 block text-center">
              Volver al inicio
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div className="text-peligro text-[13px] mb-2 flex items-start gap-1.5">
                <AlertCircle size={14} className="shrink-0 mt-[3px]" />
                <span className="min-w-0">{error}</span>
              </div>
            )}
            <button className="cta !mb-0 flex items-center justify-center gap-2" onClick={guardar} disabled={guardando}>
              <Check size={16} /> {guardando ? "Guardando…" : "Guardar entreno"}
            </button>
          </>
        )}
      </div>
    );
  }

  /* ---------- El reloj ---------- */
  const color = COLOR[fase.tipo];
  const libre = fase.tipo === "libre";
  const msQuedan = corriendo ? Math.max(0, fin - ahora) : restante;
  const segundos = libre ? Math.floor(Math.max(0, ahora - inicioFase) / 1000) : Math.ceil(msQuedan / 1000);
  const progreso = libre || fase.dur === 0 ? 0 : 1 - msQuedan / (fase.dur * 1000);
  const R = 104;
  const L = 2 * Math.PI * R;
  const actual = ejercicios[fase.ej];
  const esEjercicio = fase.tipo === "trabajo" || libre;
  const siguienteEj = (() => {
    for (let k = idx + 1; k < fases.length; k++) if (fases[k].tipo === "trabajo" || fases[k].tipo === "libre") return ejercicios[fases[k].ej];
    return null;
  })();
  const totalSeg = inicio ? Math.floor(Math.max(0, ahora - inicio) / 1000) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto"
      style={{
        /* Opaco: la pantalla de debajo no se transparenta */
        background: `${color.fondo}, #0a0c0e`,
        paddingTop: "calc(env(safe-area-inset-top) + 10px)",
        paddingBottom: "calc(env(safe-area-inset-bottom) + 14px)",
      }}
    >
      <div className="max-w-[480px] w-full mx-auto px-4 flex flex-col flex-1 min-h-0">
        <div className="flex items-center justify-between gap-2">
          <button className="mini !w-[40px] !h-[40px] flex items-center justify-center" onClick={terminarYa} aria-label="Terminar el entreno">
            <X size={18} />
          </button>
          <div className="text-texto-2 text-[13px] tabular-nums text-right min-w-0">
            {nombreIntervalos(intervalos)} · {mmss(totalSeg)}
          </div>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center text-center py-2">
          <div className="text-[13px] font-extrabold tracking-[2px]" style={{ color: color.texto }}>
            {!corriendo ? "EN PAUSA" : color.etiqueta}
          </div>
          <div className="relative my-3" style={{ width: "min(64vw, 250px)", height: "min(64vw, 250px)" }}>
            <svg viewBox="0 0 230 230" className="absolute inset-0 w-full h-full -rotate-90">
              <circle cx="115" cy="115" r={R} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="12" />
              {!libre && (
                <circle
                  cx="115"
                  cy="115"
                  r={R}
                  fill="none"
                  stroke={color.arco}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={L}
                  strokeDashoffset={L * progreso}
                />
              )}
            </svg>
            <div
              className="absolute inset-0 flex items-center justify-center font-extrabold tabular-nums tracking-[-2px]"
              style={{ fontSize: libre ? "min(17vw, 64px)" : "min(22vw, 84px)" }}
            >
              {libre ? mmss(segundos) : segundos}
            </div>
          </div>
          <div className="text-[21px] font-bold leading-tight break-words max-w-full">
            {esEjercicio ? actual?.nombre : fase.tipo === "prep" ? `Primero: ${actual?.nombre ?? ""}` : `Prepárate: ${actual?.nombre ?? ""}`}
          </div>
          {esEjercicio && actual?.notas && (
            <div className="text-texto-2 text-[13px] leading-snug mt-1 break-words max-w-full">{actual.notas}</div>
          )}
          <div className="text-atenuado text-[13px] mt-1 break-words max-w-full">
            {esEjercicio
              ? siguienteEj
                ? `Después: ${siguienteEj.nombre}`
                : "¡Último ejercicio!"
              : fase.tipo === "vuelta"
                ? `Vuelta ${fase.vuelta + 1} de ${intervalos.vueltas} a continuación`
                : "Respira, suelta el material"}
          </div>

          <div className="flex justify-center flex-wrap gap-[5px] mt-4 mb-1 max-w-full">
            {ejercicios.map((e, k) => {
              const hecho = k < fase.ej;
              const activo = k === fase.ej && esEjercicio;
              return (
                <i
                  key={e.rutinaEjercicioId}
                  className="block h-[6px] rounded-[3px]"
                  style={{
                    width: n > 12 ? 14 : 22,
                    background: activo ? "#e8ecef" : hecho ? "#4ecb8d" : "#262e36",
                  }}
                />
              );
            })}
          </div>
          <div className="text-atenuado text-[13px]">
            Vuelta {Math.min(fase.vuelta + 1, intervalos.vueltas)} de {intervalos.vueltas} · ejercicio {fase.ej + 1} de {n}
          </div>
        </div>

        {libre ? (
          <div className="grid gap-2" style={{ gridTemplateColumns: "56px minmax(0,1fr) 56px" }}>
            <button className="mini !w-full !h-[52px] flex items-center justify-center" onClick={atras} aria-label="Ejercicio anterior">
              <SkipBack size={18} />
            </button>
            <button className="cta !mb-0 !min-h-[52px] flex items-center justify-center gap-2" onClick={saltar}>
              <Check size={18} /> Hecho
            </button>
            <button className="mini !w-full !h-[52px] flex items-center justify-center" onClick={pausar} aria-label={corriendo ? "Pausa" : "Seguir"}>
              {corriendo ? <Pause size={18} /> : <Play size={18} />}
            </button>
          </div>
        ) : (
          <div className="grid gap-2" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr) minmax(0,1fr)" }}>
            <button className="mini !w-full !h-[52px] flex items-center justify-center" onClick={atras} aria-label="Ejercicio anterior">
              <SkipBack size={18} />
            </button>
            <button className="cta !mb-0 !min-h-[52px] flex items-center justify-center gap-2" onClick={pausar}>
              {corriendo ? (
                <>
                  <Pause size={17} /> Pausa
                </>
              ) : (
                <>
                  <Play size={17} fill="currentColor" /> Seguir
                </>
              )}
            </button>
            <button className="mini !w-full !h-[52px] flex items-center justify-center" onClick={saltar} aria-label="Saltar">
              <SkipForward size={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
