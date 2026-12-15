"use client";

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import {
  agruparPorSuperserie,
  embedYoutube,
  esGif,
  parsearCarga,
  parsearReps,
  parsearRepsRealizadas,
  parsearRir,
  esRir,
} from "@/lib/rutinas";
import { desbloquear, pitarDescansoTerminado, pitarRecord } from "@/lib/sonido";
import { INFO_TIPO_SERIE, type TipoSerie } from "@/lib/tipos";
import { evaluarSerieSesion, type UltimaSerieItem } from "@/lib/evaluacionSerie";
import { IconoTarjeta } from "@/componentes/ui";
import { useCountUp } from "@/lib/useCountUp";
import CalculadoraDiscos from "@/componentes/CalculadoraDiscos";
import AvatarEjercicio from "@/componentes/AvatarEjercicio";
import BarraDescanso from "@/componentes/BarraDescanso";
import HojaCoachEntreno from "@/componentes/HojaCoachEntreno";
import HojaTecnicaVideo from "@/componentes/HojaTecnicaVideo";
import CompartirComunidad, { leerOpcionesCompartir, type OpcionesCompartir } from "@/componentes/CompartirComunidad";
import HojaTarjetaEntreno from "@/componentes/HojaTarjetaEntreno";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  Check,
  ChevronRight,
  CloudOff,
  ChevronUp,
  FileText,
  History,
  Link2,
  Plus,
  MoreHorizontal,
  Pencil,
  Repeat,
  Scale,
  Sun,
  Share2,
  Sparkles,
  Timer,
  Trophy,
  Video,
  X,
  Zap, AlertCircle, Flame,
  Watch,
  TrendingUp,
  Pause,
  Play,
  Clock,
  Minus,
} from "lucide-react";
import type { AlternativaSesion } from "@/lib/alternativasSesion";

/** 82.5 → "82,5" · 80 → "80" */
const fmtKg = (kg: number) => kg.toLocaleString("es-ES", { maximumFractionDigits: 2 });
import type { VezEjercicio } from "@/lib/historialEjercicio";
import { admiteExpres, duracionEstimada, versionExpres } from "@/lib/expres";
import { encolar, subirSesion, type SesionParaSubir } from "@/lib/subirSesion";
import { completarSesion } from "@/lib/completarSesion";
import Switch from "@/componentes/Switch";
import { agujeroDe, gradosBanco, type Gimnasio } from "@/lib/gimnasios";
import { HojaAgujero, PastillaBanco, SelectorGimnasio } from "@/componentes/GimnasioSesion";

export interface SerieSesion {
  tipo: TipoSerie;
  // Lo prescrito por el entrenador se muestra en gris como referencia;
  // los campos empiezan vacíos para no confundir al cliente.
  kgPrescrito: string;
  repsPrescrito: string;
  rirPrescrito: string;
  kg: string;
  reps: string;
  rir: string;
  completada: boolean;
  /** La añadió el cliente con «+» (no la pautó el entrenador): se puede
   * quitar mientras esté vacía y sin marcar */
  extra?: boolean;
}

export interface EjercicioSesion {
  rutinaEjercicioId: string;
  nombre: string;
  grupo: string;
  descansoSeg: number;
  notas: string;
  tecnica: string | null; // criterios de técnica del entrenador
  videoUrl: string | null;
  anterior: UltimaSerieItem[] | null; // lo realizado la última vez, serie a serie
  mejorKgAnterior: number | null; // mejor marca histórica, para detectar récords
  grupoSuperserie: string | null;
  series: SerieSesion[];
  /** Ejercicio de la biblioteca, para ofrecer alternativas. */
  ejercicioId?: string;
  /** Las últimas veces que lo hizo (la primera es "anterior"). */
  historial?: VezEjercicio[];
  /** Su nota propia de este ejercicio ("3ª serie no hacer"). */
  notaPropia?: string | null;
  /** Fija = sale siempre ("respaldo en el 4"); si no, se borra al
   * guardar la siguiente sesión con este ejercicio. */
  notaFija?: boolean;
  /** "¿Máquina ocupada?": por cuáles se puede cambiar hoy. */
  alternativas?: AlternativaSesion[];
  /** Cambiado hoy por otro: se guarda en sus series y no cuenta como
   * marca del ejercicio pautado. */
  sustituto?: { id: string; nombreOriginal: string } | null;
  /** «Hoy toca subir»: llegó al tope del rango con el peso pautado en
   * sus dos últimas veces (doble progresión). */
  subirHoy?: { kgActual: number; kgNuevo: number; detalle: string } | null;
  /** Aproximación sugerida hasta el peso de la primera serie efectiva
   * (solo si el entrenador no ha pautado series de calentamiento). */
  rampa?: { kg: number; reps: number }[] | null;
}

interface EjercicioConIndice extends EjercicioSesion {
  indiceGlobal: number;
}

/** Agregado de la última vez que el cliente hizo este MISMO día de
 * rutina (correlacionado por nombre + rutina, no por dia_id exacto —
 * ver comentario en las páginas que renderizan este componente), para
 * la comparación del resumen final. */
export interface SesionAnterior {
  volumen: number;
  series: number;
  reps: number;
  duracionSeg: number | null;
}

/* --- Autoguardado local: si el cliente cierra la app sin querer a
   mitad de entreno, al volver a abrir esta misma sesión se recupera
   todo lo marcado (no se pierde por un cierre accidental). Se borra
   solo cuando la sesión se guarda de verdad o el cliente confirma
   que quiere salir sin guardar. --- */
interface AutosaveSesion {
  fase: "previo" | "entrenando" | "final";
  inicio: number | null;
  prsPre: number | null;
  sensacion: number | null;
  nota: string;
  ejercicios: EjercicioSesion[];
  descansoAcumuladoSeg?: number;
  expres?: boolean;
  gimnasioId?: string | null;
  /** Para la tarjeta «Entreno a medias» de Inicio */
  nombreDia?: string;
  /** Solo en presenciales: el aviso «Presencial en curso» del panel */
  nombreCliente?: string;
  guardadoEn?: number;
  /** Cronómetro en pausa desde esta hora (ms) y pausas ya cerradas */
  pausaDesde?: number | null;
  pausaAcumMs?: number;
  /** Última serie marcada: hora real y segundos de entreno en ese momento */
  ultimaSerie?: { en: number; seg: number } | null;
  /** Duración corregida a mano en la pantalla final */
  duracionFinalSeg?: number | null;
}

/** Segundos de entreno que cuentan: desde el inicio, sin las pausas */
function segundosActivos(inicio: number | null, pausaAcumMs: number, pausaDesde: number | null, ahora: number) {
  if (inicio === null) return 0;
  const pausado = pausaAcumMs + (pausaDesde !== null ? ahora - pausaDesde : 0);
  return Math.max(0, Math.floor((ahora - inicio - pausado) / 1000));
}

/** Hora real y segundos de entreno de este momento */
function marcaAhora(inicio: number | null, pausaAcumMs: number, pausaDesde: number | null) {
  const ahora = Date.now();
  return { en: ahora, seg: segundosActivos(inicio, pausaAcumMs, pausaDesde, ahora) };
}

/** Si la última serie fue hace más de esto, al terminar se pregunta si
 * se le olvidó darle a «Terminar» */
const OLVIDO_TERMINAR_SEG = 20 * 60;

/** «1 h 04» / «48 min» */
function fmtDuracion(seg: number) {
  const min = Math.round(seg / 60);
  const h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, "0")}` : `${min} min`;
}

/** «19:42» en hora de aquí */
function fmtHora(ms: number) {
  return new Date(ms).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
}

/** Con gimnasio elegido, la referencia ("Hace 4 días", kg en gris) sale
 * de las veces que hizo el ejercicio en ESE gimnasio: las máquinas de
 * otro no se parecen. Si allí aún no lo ha hecho, se queda la general. */
function referenciasDelGimnasio(ejs: EjercicioSesion[], gimnasioId: string | null): EjercicioSesion[] {
  return ejs.map((e) => {
    const todas = e.historial ?? [];
    const delGym = gimnasioId ? todas.filter((v) => v.gimnasioId === gimnasioId) : [];
    if (delGym.length === 0) return { ...e, historial: todas.slice(0, 5) };
    return { ...e, historial: delGym.slice(0, 5), anterior: delGym[0].items };
  });
}

function claveAutosave(clienteId: string, diaId: string) {
  return `sesion-en-curso:${clienteId}:${diaId}`;
}

function leerAutosave(clienteId: string, diaId: string): AutosaveSesion | null {
  try {
    const bruto = localStorage.getItem(claveAutosave(clienteId, diaId));
    return bruto ? (JSON.parse(bruto) as AutosaveSesion) : null;
  } catch {
    return null;
  }
}

function borrarAutosave(clienteId: string, diaId: string) {
  try {
    localStorage.removeItem(claveAutosave(clienteId, diaId));
  } catch {
    /* almacenamiento no disponible: no hay nada que limpiar */
  }
}

const SENSACIONES = [
  { valor: 1, emoji: "😖", etiqueta: "Muy duro" },
  { valor: 2, emoji: "😕", etiqueta: "Duro" },
  { valor: 3, emoji: "😐", etiqueta: "Normal" },
  { valor: 4, emoji: "🙂", etiqueta: "Bien" },
  { valor: 5, emoji: "🔥", etiqueta: "¡Genial!" },
];

const ESTADO_PREVIO = [
  { valor: 1, emoji: "😖", etiqueta: "Agotado" },
  { valor: 2, emoji: "😕", etiqueta: "Cansado" },
  { valor: 3, emoji: "😐", etiqueta: "Normal" },
  { valor: 4, emoji: "🙂", etiqueta: "Con ganas" },
  { valor: 5, emoji: "🔥", etiqueta: "A tope" },
];

/**
 * Una serie, siempre en una sola línea de una rejilla: mismo alto, mismas
 * columnas, en todas las filas por igual (nada de un modo "compacto" y
 * otro "con controles" — eso fue justo lo que sobrecargaba la fila la
 * vez anterior). Peso, repeticiones y RIR se escriben ahí mismo, sin
 * abrir nada. La serie activa solo se distingue por un fondo apenas más
 * claro — sin bordes ni elementos de más.
 */
function FilaSerie({
  serie,
  activa,
  kgSugerido,
  onEnfocar,
  onCompletar,
  onCambiarKg,
  onCambiarReps,
  onCambiarRir,
  onQuitar,
}: {
  serie: SerieSesion;
  activa: boolean;
  /** Lo que hizo la última vez en esta serie: sale en gris en la casilla */
  kgSugerido: string;
  onEnfocar: () => void;
  onCompletar: () => void;
  onCambiarKg: (v: string) => void;
  onCambiarReps: (v: string) => void;
  onCambiarRir: (v: string) => void;
  /** Solo en las añadidas por el cliente */
  onQuitar?: () => void;
}) {
  const info = INFO_TIPO_SERIE[serie.tipo];
  /* Añadida sin querer: mientras siga vacía y sin marcar, en lugar del ✓
   * sale una × para quitarla. Las pautadas por el entrenador, nunca. */
  const quitable =
    !!onQuitar && !!serie.extra && !serie.completada && !serie.kg.trim() && !serie.reps.trim() && !serie.rir.trim();
  const referenciaRir = (serie.rir || serie.rirPrescrito).trim();
  const hayRir = referenciaRir !== "";
  const esTecnica = hayRir && !esRir(referenciaRir);
  const evaluacion = evaluarSerieSesion(serie);
  // "Efectiva" es la inmensa mayoría de las series — su barra de color
  // se atenúa mucho para no competir con nada; calentamiento/dropset/
  // fallo son la excepción y sí necesitan destacar.
  const colorBarra = serie.tipo === "efectiva" ? `${info.color}30` : info.color;

  const refReps = useRef<HTMLInputElement>(null);
  const refRir = useRef<HTMLInputElement>(null);
  const [enReps, setEnReps] = useState(false);

  /* Al tocar una casilla ya escrita, se selecciona: se corrige escribiendo
   * encima. En el iPhone hay que esperar a que acabe de enfocarse. */
  function alEnfocar(e: FocusEvent<HTMLInputElement>) {
    const campo = e.currentTarget;
    onEnfocar();
    setTimeout(() => campo.select(), 0);
  }

  /** Intro avanza: kg → reps → RIR → serie hecha */
  function alPulsarTecla(e: KeyboardEvent<HTMLInputElement>, siguiente: "reps" | "rir" | "hecha") {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (siguiente === "reps") refReps.current?.focus();
    else if (siguiente === "rir") refRir.current?.focus();
    else {
      e.currentTarget.blur();
      if (!serie.completada) onCompletar();
    }
  }

  /** Los corchetes están escondidos en el teclado del iPhone: este botón
   * los pone y deja el cursor dentro. */
  function ponerParciales() {
    const texto = `${serie.reps.trim()} []`;
    onCambiarReps(texto);
    setTimeout(() => {
      refReps.current?.focus();
      refReps.current?.setSelectionRange(texto.length - 1, texto.length - 1);
    }, 0);
  }
  const verParciales = enReps && /^\d/.test(serie.reps.trim()) && !serie.reps.includes("[");

  /* Fuera del rango pautado: en cuanto se apuntan las reps (sin esperar
   * al ✓), la casilla se pinta y debajo se dice por qué. Ámbar si se
   * queda corto; azul si se pasa (toca subir el peso). */
  const rango = parsearReps(serie.repsPrescrito);
  const hechas = parsearRepsRealizadas(serie.reps);
  let fuera: { tipo: "bajo" | "alto"; total: number; texto: string } | null = null;
  if (serie.tipo !== "calentamiento" && serie.reps.trim() !== "" && rango.reps !== null && hechas.reps !== null) {
    const max = rango.reps_max ?? rango.reps;
    const total = hechas.reps + (hechas.reps_extra ?? 0);
    const textoRango = max !== rango.reps ? `${rango.reps}-${max}` : `${rango.reps}`;
    if (total < rango.reps) fuera = { tipo: "bajo", total, texto: textoRango };
    else if (total > max) fuera = { tipo: "alto", total, texto: textoRango };
  }
  const colorFuera = fuera ? (fuera.tipo === "bajo" ? "var(--color-aviso)" : "var(--color-acento)") : null;
  const estiloReps = colorFuera
    ? { borderColor: colorFuera, background: `color-mix(in srgb, ${colorFuera} 14%, var(--color-campo))` }
    : undefined;

  /* Las tres casillas (kg, reps, RIR) son la misma caja: mismo alto que
   * el check, mismo fondo y borde, y una etiqueta mínima encima del
   * valor. Antes, según el dato, el peso salía como texto suelto, las
   * reps en una caja y el RIR en una cápsula diminuta: tres formas para
   * tres cosas que se leen igual. */
  const caja =
    "relative h-10 w-full min-w-0 rounded-[10px] border border-borde-2 bg-campo flex flex-col items-center justify-center focus-within:outline focus-within:outline-2 focus-within:outline-acento focus-within:outline-offset-1";
  const etiqueta =
    "text-[8.5px] font-bold uppercase tracking-[0.08em] text-atenuado leading-none";
  /* Campo de texto dentro de la caja: transparente, la caja pone el
   * aspecto. El padding de arriba deja sitio a la etiqueta. A 16 px: con
   * menos, el iPhone amplía la pantalla al tocar la casilla. */
  const campo =
    "absolute inset-0 w-full h-full bg-transparent border-0 outline-none text-center pt-3 text-[16px] font-bold tabular-nums text-white placeholder:text-atenuado/45 placeholder:font-semibold placeholder:text-[13px]";

  return (
    <div
      className={`fila-serie grid grid-cols-[1fr_1fr_1fr_40px] items-center gap-1.5 rounded-[10px] py-2 pl-2.5 pr-2 border-l-[3px] ${
        activa ? "bg-acento/[0.06]" : ""
      }`}
      style={{ borderLeftColor: colorBarra }}
    >
      {/* Peso */}
      <label className={caja}>
        <span className={`${etiqueta} absolute top-[7px]`}>kg</span>
        <input
          className={campo}
          placeholder={serie.kgPrescrito || kgSugerido}
          inputMode="decimal"
          enterKeyHint="next"
          value={serie.kg}
          onChange={(e) => onCambiarKg(e.target.value)}
          onFocus={alEnfocar}
          onKeyDown={(e) => alPulsarTecla(e, "reps")}
          aria-label="Carga"
        />
      </label>

      {/* Repeticiones. La flechita de evaluación (serie ya hecha:
       * prescrito vs. realizado) va en la esquina de esta caja: azul si
       * se superó el objetivo, ámbar si se quedó corto, nada si salió
       * tal cual. */}
      <div className="relative min-w-0">
        <label className={caja} style={estiloReps}>
          <span className={`${etiqueta} absolute top-[7px]`} style={colorFuera ? { color: colorFuera } : undefined}>reps</span>
          <input
            ref={refReps}
            className={campo}
            placeholder={serie.repsPrescrito}
            enterKeyHint="next"
            value={serie.reps}
            onChange={(e) => onCambiarReps(e.target.value)}
            onFocus={(e) => {
              setEnReps(true);
              alEnfocar(e);
            }}
            onBlur={() => setEnReps(false)}
            onKeyDown={(e) => alPulsarTecla(e, "rir")}
            aria-label="Repeticiones (admite 8+3 y parciales 8 [3])"
          />
        </label>
        {!fuera && evaluacion === "superado" && (
          <ArrowUp
            size={11}
            strokeWidth={3}
            role="img"
            aria-label="Has superado el objetivo de esta serie"
            className="text-acento absolute top-1 right-1 pointer-events-none"
          />
        )}
        {!fuera && evaluacion === "no_alcanzado" && (
          <ArrowDown
            size={11}
            strokeWidth={3}
            role="img"
            aria-label="Por debajo del objetivo de esta serie"
            className="text-aviso absolute top-1 right-1 pointer-events-none"
          />
        )}
      </div>

      {/* RIR (o la técnica: "P", "Myo"…). Siempre hay caja, aunque la
       * serie no lleve nada pautado: si no, esa fila quedaba descuadrada
       * respecto a las de arriba. */}
      <label className={caja}>
        <span className={`${etiqueta} absolute top-[7px]`}>{esTecnica ? "técnica" : "rir"}</span>
        <input
          ref={refRir}
          className={campo}
          placeholder={serie.rirPrescrito}
          inputMode={esTecnica ? undefined : "numeric"}
          enterKeyHint="done"
          value={serie.rir}
          onChange={(e) => onCambiarRir(e.target.value)}
          onFocus={alEnfocar}
          onKeyDown={(e) => alPulsarTecla(e, "hecha")}
          aria-label={esTecnica ? "Técnica" : "RIR"}
        />
      </label>

      {quitable ? (
        <button
          type="button"
          onClick={onQuitar}
          aria-label="Quitar esta serie añadida"
          className="w-10 h-10 shrink-0 rounded-[11px] cursor-pointer border border-peligro/45 bg-peligro/10 text-peligro flex items-center justify-center anim-pulsable"
        >
          <X size={17} strokeWidth={3} />
        </button>
      ) : (
      <button
        type="button"
        onClick={onCompletar}
        aria-label={serie.completada ? "Desmarcar serie" : "Serie hecha"}
        className={`w-10 h-10 shrink-0 rounded-[11px] cursor-pointer border flex items-center justify-center transition-colors anim-pulsable ${
          serie.completada
            ? "bg-acento text-fondo border-acento anim-pop"
            : "bg-campo text-acento border-acento/40"
        }`}
      >
        <Check size={17} strokeWidth={3} />
      </button>
      )}

      {verParciales && (
        <button
          type="button"
          className="col-span-4 justify-self-center text-[12.5px] font-semibold text-acento bg-acento/10 border border-acento/30 rounded-full px-3 py-1 cursor-pointer"
          /* Sin esto, el toque le quita el foco a la casilla y el botón se va */
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={ponerParciales}
        >
          [ ] Añadir parciales
        </button>
      )}

      {fuera && (
        <div
          className="col-span-4 flex items-center gap-1.5 text-[12.5px] font-semibold pl-0.5 leading-snug"
          style={{ color: colorFuera! }}
        >
          {fuera.tipo === "bajo" ? (
            <ArrowDown size={13} strokeWidth={3} className="shrink-0" />
          ) : (
            <ArrowUp size={13} strokeWidth={3} className="shrink-0" />
          )}
          <span className="min-w-0">
            {fuera.total} reps: {fuera.tipo === "bajo" ? "por debajo" : "por encima"} del rango ({fuera.texto})
            {fuera.tipo === "alto" ? " · sube el peso la próxima" : ""}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Sesión en curso (concepto clave: prescrito vs. realizado).
 * Las series vienen precargadas con lo prescrito: solo hay que
 * confirmar con ✓ o ajustar kg/reps con los steppers (sin teclado en el
 * caso normal). Al completar una serie arranca el temporizador de
 * descanso del ejercicio.
 *
 * Se usa tanto para que el cliente registre su propio entreno como
 * para que el entrenador registre uno presencial en el momento
 * (mismo componente, cambia clienteId/volverA/nombreCliente).
 */
export default function SesionEnCurso({
  clienteId,
  diaId,
  nombreDia,
  ejerciciosIniciales,
  volverA = "/inicio",
  nombreCliente,
  sesionAnterior = null,
  analisisHref = "/mi-progreso",
  avisarSiDuplicada = false,
  conIA = false,
  visibleComunidad,
  pesoKg = null,
  gimnasios = [],
  gimnasioInicial = null,
  avisoDescanso = false,
  microciclo,
  completar,
}: {
  clienteId: string;
  diaId: string;
  nombreDia: string;
  ejerciciosIniciales: EjercicioSesion[];
  /** A dónde volver al salir/guardar. Por defecto el inicio del cliente;
   * el entrenador registrando una sesión presencial vuelve a la ficha. */
  volverA?: string;
  /** Si se pasa, se muestra "Sesión de <nombre>" (uso del entrenador). */
  nombreCliente?: string;
  /** Agregado de la última vez que se hizo este día de rutina, para la
   * comparación del resumen final. null si es la primera vez. */
  sesionAnterior?: SesionAnterior | null;
  /** A dónde lleva "Ver análisis completo" — Mi Progreso del cliente por
   * defecto; el entrenador en modo presencial lo lleva a la ficha. */
  analisisHref?: string;
  /** Presencial: comprueba antes de guardar si el cliente ya ha
   * registrado este mismo día por su cuenta, y avisa. Sin esto se
   * guardarían dos sesiones del mismo entreno (el índice único no las
   * pilla: la hora de inicio es distinta), y eso infla su adherencia y
   * duplica el volumen y los récords. */
  avisarSiDuplicada?: boolean;
  /** "Pregúntame" (IA) en cada ejercicio: solo el cliente, si la IA está activa */
  conIA?: boolean;
  /** Si es visible en la comunidad (solo el cliente: sin esto no se ofrece compartir) */
  visibleComunidad?: boolean;
  /** Último peso del cliente, para estimar las kcal del entreno */
  pesoKg?: number | null;
  /** Sus gimnasios (kilos de referencia y agujeros del banco por gimnasio) */
  gimnasios?: Gimnasio[];
  /** El de su último entreno: sale marcado */
  gimnasioInicial?: string | null;
  /** Avisar del fin del descanso si bloquea el móvil (solo el cliente) */
  avisoDescanso?: boolean;
  /** Rutina y semana de este día: si al guardar la rutina ha pasado a la
   * semana siguiente, se enseña el resumen del microciclo completado */
  microciclo?: { rutinaId: string; semana: number };
  /** Completar una sesión ya guardada: solo trae los ejercicios que
   * faltaron y, al terminar, se suman a ESA sesión (no se crea otra) */
  completar?: { sesionId: string };
}) {
  const router = useRouter();
  const [ejercicios, setEjercicios] = useState(ejerciciosIniciales);
  const [inicio, setInicio] = useState<number | null>(null);
  const [transcurrido, setTranscurrido] = useState(0);
  /* Pausa del cronómetro: mientras está en pausa el tiempo no cuenta */
  const [pausaDesde, setPausaDesde] = useState<number | null>(null);
  const [pausaAcumMs, setPausaAcumMs] = useState(0);
  /* Para preguntar «¿Terminaste a las 19:42?» si se le olvidó terminar */
  const [ultimaSerie, setUltimaSerie] = useState<{ en: number; seg: number } | null>(null);
  /* Duración corregida a mano (manda sobre el reloj) */
  const [duracionFinalSeg, setDuracionFinalSeg] = useState<number | null>(null);
  const [preguntarFin, setPreguntarFin] = useState(false);
  const [editandoDuracion, setEditandoDuracion] = useState(false);
  const [yaPreguntadoFin, setYaPreguntadoFin] = useState(false);
  /** La duración que se guarda */
  const duracionSeg = duracionFinalSeg ?? transcurrido;
  const [descanso, setDescanso] = useState<{ total: number; fin: number } | null>(null);
  const [restante, setRestante] = useState(0);
  const [descansoAcumuladoSeg, setDescansoAcumuladoSeg] = useState(0);
  const [fase, setFase] = useState<"previo" | "entrenando" | "final">("previo");
  const [prsPre, setPrsPre] = useState<number | null>(null);
  const [sensacion, setSensacion] = useState<number | null>(null);
  const [nota, setNota] = useState("");
  const [accionGuardando, setAccionGuardando] = useState<"inicio" | "analisis" | null>(null);
  const [error, setError] = useState("");
  const [calculadoraPara, setCalculadoraPara] = useState<number | null>(null);
  const [videoAbierto, setVideoAbierto] = useState<number | null>(null);
  const [tecnicaAbierta, setTecnicaAbierta] = useState<Record<string, boolean>>({});
  const [expandidoManual, setExpandidoManual] = useState<Record<string, boolean>>({});
  const [activaManual, setActivaManual] = useState<Record<string, number>>({});
  const [hojaSalir, setHojaSalir] = useState(false);
  const [prToast, setPrToast] = useState<{ nombre: string; kg: number } | null>(null);
  const [tarjetaAbierta, setTarjetaAbierta] = useState(false);
  /* Entreno exprés: se elige antes de empezar */
  const [expres, setExpres] = useState(false);
  const [cambioPara, setCambioPara] = useState<number | null>(null);
  /* Guardada en el móvil por falta de cobertura */
  const [sinRed, setSinRed] = useState(false);
  const [historialPara, setHistorialPara] = useState<number | null>(null);
  const [notaPara, setNotaPara] = useState<number | null>(null);
  const [masPara, setMasPara] = useState<{ ei: number; conTecnica: boolean } | null>(null);
  const [coachPara, setCoachPara] = useState<number | null>(null);
  /* Vídeo de técnica para el entrenador (solo el cliente) */
  const [videoTecnicaPara, setVideoTecnicaPara] = useState<number | null>(null);
  /* Compartir en la comunidad al guardar (lo último elegido en este móvil) */
  const [visible, setVisible] = useState(!!visibleComunidad);
  const [compartir, setCompartir] = useState<OpcionesCompartir>(() =>
    typeof window === "undefined" ? { activo: true, kilos: false, mensaje: "" } : leerOpcionesCompartir()
  );
  const fechaGuardada = useRef<string | null>(null);
  /* Kcal del reloj (Apple Watch…), si las apunta: mandan sobre la estimación */
  const [kcalReloj, setKcalReloj] = useState("");
  /* Notas propias editadas en esta sesión (ejercicioId → texto) */
  const [notasEditadas, setNotasEditadas] = useState<Record<string, { texto: string; fija: boolean } | null>>({});
  /* Gimnasio de hoy y los suyos (se pueden añadir y apuntar agujeros aquí) */
  const [listaGym, setListaGym] = useState<Gimnasio[]>(gimnasios);
  const [gimnasioId, setGimnasioId] = useState<string | null>(gimnasioInicial);
  const [bancoPara, setBancoPara] = useState<number | null>(null);
  const gymActual = listaGym.find((g) => g.id === gimnasioId) ?? null;

  /* Pantalla fija (Wake Lock): opcional, apagada por defecto. Cada uno
   * decide: hay quien entrena con el móvil bloqueado y quien lo quiere
   * siempre a la vista (p. ej. el entrenador en una presencial). Se
   * recuerda en el móvil y solo actúa mientras se entrena. */
  const [pantallaFija, setPantallaFija] = useState(false);
  const [admitePantallaFija, setAdmitePantallaFija] = useState(false);
  const [avisoPantalla, setAvisoPantalla] = useState("");
  useEffect(() => {
    // Solo se sabe en el navegador (no en el servidor)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAdmitePantallaFija("wakeLock" in navigator);
    try {
      if (localStorage.getItem("pantalla-fija") === "1") setPantallaFija(true);
    } catch {
      /* sin almacenamiento: apagada */
    }
  }, []);
  useEffect(() => {
    if (!pantallaFija || fase !== "entrenando" || !("wakeLock" in navigator)) return;
    let bloqueo: WakeLockSentinel | null = null;
    let vivo = true;
    const pedir = async () => {
      try {
        bloqueo = await navigator.wakeLock.request("screen");
      } catch {
        /* batería baja o sin permiso: la pantalla se comporta como siempre */
      }
    };
    /* Al volver a la app el sistema lo ha soltado: se pide otra vez */
    const alVolver = () => {
      if (vivo && document.visibilityState === "visible") void pedir();
    };
    void pedir();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", alVolver);
      void bloqueo?.release().catch(() => {});
    };
  }, [pantallaFija, fase]);

  function alternarPantallaFija() {
    const nuevo = !pantallaFija;
    setPantallaFija(nuevo);
    try {
      localStorage.setItem("pantalla-fija", nuevo ? "1" : "0");
    } catch {
      /* sin almacenamiento: vale para esta sesión */
    }
    setAvisoPantalla(nuevo ? "Pantalla fija: no se apagará mientras entrenas" : "Pantalla normal: se apagará como siempre");
    setTimeout(() => setAvisoPantalla(""), 2600);
  }
  const avisado = useRef(false);
  const hidratado = useRef(false);
  /* Guarda contra el doble guardado: los dos botones del resumen final
   * vuelven a estar pulsables en cuanto termina el insert, pero la
   * navegación de Next tarda un segundo más — una segunda pulsación ahí
   * insertaba OTRA sesión entera con las mismas series (así se colaron 9
   * sesiones duplicadas en el histórico). El ref no depende del render. */
  const guardado = useRef<Promise<boolean> | null>(null);
  const gruposRefs = useRef<Record<number, HTMLElement | null>>({});

  function empezarEntreno() {
    const base = expres ? versionExpres(ejerciciosIniciales).ejercicios : ejerciciosIniciales;
    setEjercicios(referenciasDelGimnasio(base, gimnasioId));
    setInicio(Date.now());
    setFase("entrenando");
  }

  /** Cambia un ejercicio por otro solo para hoy. Las series se quedan
   * (mismas reps y RIR), pero sin el peso pautado: el de una prensa no
   * sirve para una sentadilla búlgara. Elegir el original lo deshace. */
  function cambiarEjercicio(ei: number, alt: AlternativaSesion | "original") {
    const original = ejerciciosIniciales.find(
      (x) => x.rutinaEjercicioId === ejercicios[ei].rutinaEjercicioId
    );
    setEjercicios((prev) =>
      prev.map((e, i) => {
        if (i !== ei) return e;
        if (alt === "original") {
          if (!original) return e;
          return {
            ...e,
            nombre: original.nombre,
            grupo: original.grupo,
            videoUrl: original.videoUrl,
            tecnica: original.tecnica,
            anterior: original.anterior,
            mejorKgAnterior: original.mejorKgAnterior,
            sustituto: null,
            series: e.series.map((s, si) => ({
              ...s,
              kgPrescrito: original.series[si]?.kgPrescrito ?? s.kgPrescrito,
            })),
          };
        }
        return {
          ...e,
          nombre: alt.nombre,
          grupo: alt.grupo,
          videoUrl: alt.videoUrl,
          tecnica: alt.tecnica,
          anterior: null,
          mejorKgAnterior: null,
          sustituto: { id: alt.id, nombreOriginal: e.sustituto?.nombreOriginal ?? e.nombre },
          series: e.series.map((s) => (s.completada ? s : { ...s, kgPrescrito: "", kg: "" })),
        };
      })
    );
    setVideoAbierto(null);
    setCambioPara(null);
  }

  /* Al abrir esta sesión, recupera del navegador un entreno que se
   * hubiera quedado a mitad (mismo número de ejercicios: si la rutina
   * cambió mientras tanto, se descarta el autoguardado y se empieza
   * de cero para no mezclar series de un día distinto). */
  useEffect(() => {
    /* Completando una sesión guardada: no se mezcla con el autoguardado
     * del entreno normal de este día */
    if (completar) return;
    const guardado = leerAutosave(clienteId, diaId);
    /* Vale si todos sus ejercicios siguen en el día; y, salvo en exprés
     * (que lleva menos a propósito), si están todos. */
    const idsDia = new Set(ejerciciosIniciales.map((e) => e.rutinaEjercicioId));
    if (
      guardado &&
      guardado.ejercicios.every((e) => idsDia.has(e.rutinaEjercicioId)) &&
      (guardado.expres || guardado.ejercicios.length === ejerciciosIniciales.length)
    ) {
      // El servidor no puede leer localStorage: esta hidratación solo
      // puede pasar aquí, tras el primer render en el navegador.
      /* eslint-disable react-hooks/set-state-in-effect */
      setEjercicios(guardado.ejercicios);
      setFase(guardado.fase);
      setInicio(guardado.inicio);
      setPrsPre(guardado.prsPre);
      setSensacion(guardado.sensacion);
      setNota(guardado.nota);
      setDescansoAcumuladoSeg(guardado.descansoAcumuladoSeg ?? 0);
      setExpres(!!guardado.expres);
      if (guardado.gimnasioId !== undefined) setGimnasioId(guardado.gimnasioId);
      setPausaDesde(guardado.pausaDesde ?? null);
      setPausaAcumMs(guardado.pausaAcumMs ?? 0);
      setUltimaSerie(guardado.ultimaSerie ?? null);
      setDuracionFinalSeg(guardado.duracionFinalSeg ?? null);
      /* «Darlo por terminado con lo hecho» desde Inicio: directo al final */
      if (guardado.fase === "entrenando" && new URLSearchParams(window.location.search).get("terminar") === "1") {
        const seg = segundosActivos(guardado.inicio, guardado.pausaAcumMs ?? 0, guardado.pausaDesde ?? null, Date.now());
        if (
          guardado.duracionFinalSeg == null &&
          guardado.ultimaSerie &&
          seg - guardado.ultimaSerie.seg > OLVIDO_TERMINAR_SEG
        )
          setPreguntarFin(true);
        setFase("final");
      }
      /* eslint-enable react-hooks/set-state-in-effect */
    }
    hidratado.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Autoguardado continuo: cualquier cambio (serie marcada, kg/reps
   * editados, sensación…) se persiste al momento. Así, si la app se
   * cierra sin querer a mitad de entreno, nada se pierde. */
  useEffect(() => {
    if (!hidratado.current || fase === "previo" || completar) return;
    localStorage.setItem(
      claveAutosave(clienteId, diaId),
      JSON.stringify({
        fase,
        inicio,
        prsPre,
        sensacion,
        nota,
        ejercicios,
        descansoAcumuladoSeg,
        expres,
        gimnasioId,
        nombreDia,
        nombreCliente: nombreCliente || undefined,
        guardadoEn: Date.now(),
        pausaDesde,
        pausaAcumMs,
        ultimaSerie,
        duracionFinalSeg,
      } satisfies AutosaveSesion)
    );
  }, [clienteId, diaId, fase, inicio, prsPre, sensacion, nota, ejercicios, descansoAcumuladoSeg, expres, gimnasioId, nombreDia, nombreCliente, completar, pausaDesde, pausaAcumMs, ultimaSerie, duracionFinalSeg]);

  /* Reloj: tiempo de sesión y cuenta atrás del descanso */
  useEffect(() => {
    if (inicio === null) return;
    /* Al pausar o seguir, el reloj se pone al día sin esperar al tic */
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTranscurrido(segundosActivos(inicio, pausaAcumMs, pausaDesde, Date.now()));
    const intervalo = setInterval(() => {
      setTranscurrido(segundosActivos(inicio, pausaAcumMs, pausaDesde, Date.now()));
      setDescanso((d) => {
        if (!d) return d;
        const quedan = Math.max(0, Math.ceil((d.fin - Date.now()) / 1000));
        setRestante(quedan);
        if (quedan === 0) {
          if (!avisado.current) {
            if ("vibrate" in navigator) navigator.vibrate([200, 100, 200]);
            pitarDescansoTerminado();
            setDescansoAcumuladoSeg((prev) => prev + d.total);
          }
          avisado.current = true;
          return null; // descanso terminado
        }
        return d;
      });
    }, 250);
    return () => clearInterval(intervalo);
  }, [inicio, pausaAcumMs, pausaDesde]);

  /** Pausa o sigue el cronómetro de la sesión */
  function alternarPausa() {
    const ahora = Date.now();
    if (pausaDesde !== null) {
      setPausaAcumMs((p) => p + (ahora - pausaDesde));
      setPausaDesde(null);
    } else {
      setPausaDesde(ahora);
    }
  }

  /** Terminar: si la última serie fue hace mucho, antes de nada se
   * pregunta si se le olvidó darle a terminar (y se guarda hasta ahí) */
  function irAlFinal() {
    const { seg } = marcaAhora(inicio, pausaAcumMs, pausaDesde);
    if (
      !completar &&
      !yaPreguntadoFin &&
      duracionFinalSeg === null &&
      ultimaSerie &&
      seg - ultimaSerie.seg > OLVIDO_TERMINAR_SEG
    )
      setPreguntarFin(true);
    setFase("final");
  }

  /* El aviso de récord se retira solo tras unos segundos. */
  useEffect(() => {
    if (!prToast) return;
    const t = setTimeout(() => setPrToast(null), 2600);
    return () => clearTimeout(t);
  }, [prToast]);

  const fmt = (seg: number) =>
    `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")}`;

  const parchearSerie = (
    ei: number,
    si: number,
    parche: Partial<SerieSesion>
  ) =>
    setEjercicios((prev) =>
      prev.map((e, i) =>
        i === ei
          ? {
              ...e,
              series: e.series.map((s, j) =>
                j === si ? { ...s, ...parche } : s
              ),
            }
          : e
      )
    );

  function agregarSerie(ei: number) {
    setEjercicios((prev) =>
      prev.map((e, i) => {
        if (i !== ei) return e;
        const ultima = e.series[e.series.length - 1];
        const nueva: SerieSesion = ultima
          ? { ...ultima, kg: "", reps: "", rir: "", completada: false, extra: true }
          : {
              extra: true,
              tipo: "efectiva",
              kgPrescrito: "",
              repsPrescrito: "",
              rirPrescrito: "",
              kg: "",
              reps: "",
              rir: "",
              completada: false,
            };
        return { ...e, series: [...e.series, nueva] };
      })
    );
  }

  /** Quita una serie que añadió el cliente (nunca una pautada) */
  function quitarSerie(ei: number, si: number) {
    setEjercicios((prev) =>
      prev.map((e, i) =>
        i !== ei || !e.series[si]?.extra ? e : { ...e, series: e.series.filter((_, j) => j !== si) }
      )
    );
    const id = ejercicios[ei]?.rutinaEjercicioId;
    if (id)
      setActivaManual((prev) => {
        const resto = { ...prev };
        delete resto[id];
        return resto;
      });
  }

  /** La fila "activa" (fondo resaltado) es la primera serie pendiente,
   * salvo que el cliente haya tocado otra a propósito para corregirla. */
  function indiceActivo(ex: EjercicioSesion): number | null {
    const manual = activaManual[ex.rutinaEjercicioId];
    if (manual !== undefined && manual < ex.series.length) return manual;
    const primeraIncompleta = ex.series.findIndex((s) => !s.completada);
    return primeraIncompleta === -1 ? null : primeraIncompleta;
  }

  function ajustarDescanso(deltaSeg: number) {
    setDescanso((d) => {
      if (!d) return d;
      const nuevoFin = Math.max(Date.now() + 1000, d.fin + deltaSeg * 1000);
      const segRestantes = Math.ceil((nuevoFin - Date.now()) / 1000);
      return { total: Math.max(d.total, segRestantes), fin: nuevoFin };
    });
  }

  /** Saltar cuenta como descanso "hecho" hasta ese punto (no el tiempo
   * completo prescrito) — para el total acumulado del resumen final. */
  function saltarDescanso() {
    if (descanso) {
      setDescansoAcumuladoSeg((prev) => prev + Math.max(0, descanso.total - restante));
    }
    setDescanso(null);
  }

  /** Los kg de esta serie la última vez: la 1ª efectiva con la 1ª de
   * entonces, y así. Si hoy hay más series que aquel día, la última. */
  function kgSugeridoDe(ex: EjercicioSesion, si: number): string {
    if (ex.sustituto || ex.series[si]?.tipo === "calentamiento" || !ex.anterior?.length) return "";
    const puesto = ex.series.slice(0, si).filter((s) => s.tipo !== "calentamiento").length;
    return ex.anterior[Math.min(puesto, ex.anterior.length - 1)]?.carga ?? "";
  }

  /** Al acabar un ejercicio (o superserie), baja al siguiente pendiente */
  function bajarAlSiguiente(ei: number, si: number) {
    const tras = ejercicios.map((e, i) =>
      i !== ei ? e : { ...e, series: e.series.map((s, j) => (j === si ? { ...s, completada: true } : s)) }
    );
    const grupos = agruparPorSuperserie(tras.map((e, i) => ({ ...e, indiceGlobal: i }))) as EjercicioConIndice[][];
    const hecho = (g: EjercicioConIndice[]) => g.every((e) => e.series.every((s) => s.completada));
    const actual = grupos.findIndex((g) => g.some((e) => e.indiceGlobal === ei));
    if (actual === -1 || !hecho(grupos[actual])) return;
    const siguiente = grupos.findIndex((g, gi) => gi > actual && !hecho(g));
    if (siguiente === -1) return;
    /* Tras plegarse el ejercicio, o caería en mal sitio */
    setTimeout(() => gruposRefs.current[siguiente]?.scrollIntoView({ behavior: "smooth", block: "start" }), 350);
  }

  function alternarCompletada(ei: number, si: number) {
    desbloquear(); // gesto real del usuario: aprovecha para desbloquear el audio en iOS
    const serie = ejercicios[ei].series[si];
    const ahoraCompletada = !serie.completada;
    // Al marcar ✓ con campos vacíos, se rellenan con lo prescrito
    // (si las reps son un rango "6-10", se usa el mínimo)
    const relleno: Partial<SerieSesion> = { completada: ahoraCompletada };
    if (ahoraCompletada) {
      if (serie.kg.trim() === "") relleno.kg = serie.kgPrescrito || kgSugeridoDe(ejercicios[ei], si);
      if (serie.rir.trim() === "") relleno.rir = serie.rirPrescrito;
      if (serie.reps.trim() === "") {
        const rango = serie.repsPrescrito.match(/^(\d+)\s*-\s*\d+$/);
        relleno.reps = rango ? rango[1] : serie.repsPrescrito;
      }
    }
    parchearSerie(ei, si, relleno);

    if (ahoraCompletada) {
      setUltimaSerie(marcaAhora(inicio, pausaAcumMs, pausaDesde));
      if ("vibrate" in navigator) navigator.vibrate(12);
      bajarAlSiguiente(ei, si);
      const ejercicio = ejercicios[ei];
      if (ejercicio.mejorKgAnterior !== null && serie.tipo !== "calentamiento") {
        const kgFinal = parsearCarga(relleno.kg ?? serie.kg).kg;
        if (kgFinal !== null && kgFinal > ejercicio.mejorKgAnterior) {
          setPrToast({ nombre: ejercicio.nombre, kg: kgFinal });
          pitarRecord();
        }
      }
      // Al completarla, si era la serie promocionada a mano, se limpia
      // la promoción — el foco vuelve a caer solo en la siguiente
      // pendiente (o en ninguna, si ya no queda ninguna).
      setActivaManual((prev) => {
        const exId = ejercicio.rutinaEjercicioId;
        if (prev[exId] !== si) return prev;
        const copia = { ...prev };
        delete copia[exId];
        return copia;
      });
    }

    if (ahoraCompletada && esUltimoDeSuperserie(ei)) {
      // Arranca el descanso automáticamente, pero solo tras el último
      // ejercicio de la superserie (o si el ejercicio va solo)
      const seg = ejercicios[ei].descansoSeg;
      avisado.current = false;
      setDescanso({ total: seg, fin: Date.now() + seg * 1000 });
      setRestante(seg);
    }
  }

  /** true si `ei` es el último ejercicio de su superserie (o va solo). */
  function esUltimoDeSuperserie(ei: number) {
    const actual = ejercicios[ei];
    if (!actual.grupoSuperserie) return true;
    const siguiente = ejercicios[ei + 1];
    return !siguiente || siguiente.grupoSuperserie !== actual.grupoSuperserie;
  }

  /* --- Gimnasios: crear uno y apuntar el agujero del banco --- */
  async function crearGimnasio(nombre: string): Promise<boolean> {
    const { data, error: e } = await crearClienteNavegador()
      .from("gimnasios")
      .insert({ cliente_id: clienteId, nombre, orden: listaGym.length })
      .select("id, nombre")
      .single();
    if (e || !data) return false;
    setListaGym((l) => [...l, { id: data.id as string, nombre: data.nombre as string, agujeros: {} }]);
    setGimnasioId(data.id as string);
    return true;
  }

  async function guardarAgujero(grados: number, agujero: number) {
    setBancoPara(null);
    const supabase = crearClienteNavegador();
    if (gymActual) {
      const agujeros = { ...gymActual.agujeros, [String(grados)]: agujero };
      const antes = listaGym;
      setListaGym((l) => l.map((g) => (g.id === gymActual.id ? { ...g, agujeros } : g)));
      const { error: e } = await supabase.from("gimnasios").update({ agujeros }).eq("id", gymActual.id);
      if (e) setListaGym(antes);
      return;
    }
    /* Aún sin gimnasio: se crea uno con este primer agujero */
    const { data } = await supabase
      .from("gimnasios")
      .insert({ cliente_id: clienteId, nombre: "Mi gimnasio", agujeros: { [String(grados)]: agujero } })
      .select("id, nombre, agujeros")
      .single();
    if (data) {
      setListaGym((l) => [...l, { id: data.id as string, nombre: data.nombre as string, agujeros: { [String(grados)]: agujero } }]);
      setGimnasioId(data.id as string);
    }
  }

  /* --- Aviso de fin de descanso con el móvil bloqueado ---
   * Con la app abierta ya pita y vibra. Si se bloquea el móvil a mitad
   * del descanso, se le pide al servidor que avise al terminar (y 30 s
   * antes); si vuelve a la app antes, se cancela. Así no llega nunca un
   * aviso con la app delante. */
  const descansoProgramado = useRef(false);
  function textoSiguienteSerie(): { cuerpo: string; corto: string } {
    for (const e of ejercicios) {
      const si = e.series.findIndex((x) => !x.completada);
      if (si === -1) continue;
      const serie = e.series[si];
      const kg = serie.kgPrescrito || kgSugeridoDe(e, si);
      const reps = serie.repsPrescrito;
      const g = gradosBanco(e.nombre);
      const agujero = g !== null ? agujeroDe(gymActual, g) : null;
      const carga = kg && reps ? `: ${kg} kg × ${reps}` : reps ? `: ${reps} reps` : "";
      return {
        cuerpo: `A por la serie ${si + 1} de ${e.nombre}${carga}${agujero !== null ? ` · Banco agujero ${agujero}` : ""} 💪`,
        corto: `la serie ${si + 1} de ${e.nombre}`,
      };
    }
    return { cuerpo: "Era la última serie: vuelve para terminar el entreno 🔥", corto: "terminar el entreno" };
  }
  useEffect(() => {
    if (!avisoDescanso || !descanso) return;
    descansoProgramado.current = false;
    const siguiente = textoSiguienteSerie();
    const llamar = (cuerpo: Record<string, unknown>) => {
      void fetch("/api/avisos/descanso", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cuerpo),
        keepalive: true,
      }).catch(() => {});
    };
    const alCambiar = () => {
      if (document.visibilityState === "hidden") {
        const seg = Math.round((descanso.fin - Date.now()) / 1000);
        if (seg >= 8) {
          descansoProgramado.current = true;
          llamar({ segundos: seg, cuerpo: siguiente.cuerpo, proxima: siguiente.corto, url: `/sesion/${diaId}` });
        }
      } else if (descansoProgramado.current) {
        descansoProgramado.current = false;
        llamar({ cancelar: true });
      }
    };
    document.addEventListener("visibilitychange", alCambiar);
    return () => {
      document.removeEventListener("visibilitychange", alCambiar);
      /* Saltado o cambiado con la app delante: el aviso ya no vale */
      if (descansoProgramado.current && document.visibilityState === "visible") {
        descansoProgramado.current = false;
        llamar({ cancelar: true });
      }
    };
    // Solo al empezar o cambiar un descanso: el texto se fija en ese momento
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [descanso, avisoDescanso]);

  const totalSeries = ejercicios.reduce((a, e) => a + e.series.length, 0);
  const completadas = ejercicios.reduce(
    (a, e) => a + e.series.filter((s) => s.completada).length,
    0
  );
  const todoCompleto = totalSeries > 0 && completadas === totalSeries;

  /* Resumen final: tonelaje total y récords batidos en esta sesión */
  const tonelaje = ejercicios.reduce(
    (total, e) =>
      total +
      e.series.reduce((a, s) => {
        if (!s.completada) return a;
        const kg = parsearCarga(s.kg).kg;
        const rr = parsearRepsRealizadas(s.reps);
        const reps = (rr.reps ?? 0) + (rr.reps_extra ?? 0);
        return kg !== null ? a + kg * reps : a;
      }, 0),
    0
  );
  const records = ejercicios.flatMap((e) => {
    if (e.mejorKgAnterior === null) return [];
    const maxAhora = Math.max(
      0,
      ...e.series
        .filter((s) => s.completada && s.tipo !== "calentamiento")
        .map((s) => parsearCarga(s.kg).kg ?? 0)
    );
    return maxAhora > e.mejorKgAnterior
      ? [{ nombre: e.nombre, kg: maxAhora, antes: e.mejorKgAnterior }]
      : [];
  });
  const repsTotales = ejercicios.reduce(
    (total, e) =>
      total +
      e.series.reduce((a, s) => {
        if (!s.completada) return a;
        const rr = parsearRepsRealizadas(s.reps);
        return a + (rr.reps ?? 0) + (rr.reps_extra ?? 0);
      }, 0),
    0
  );
  // Se llaman siempre (no solo en fase "final"): las reglas de hooks no
  // permiten hooks dentro de un `if` — el coste de tenerlos activos en
  // las otras fases es nulo, solo se muestran en el resumen.
  const tonelajeAnimado = useCountUp(Math.round(tonelaje));
  const repsAnimadas = useCountUp(repsTotales);

  /* Comparación con la última vez que se hizo este día de rutina — solo
   * las diferencias que realmente dicen algo (nunca "+0%" ni "+0 reps"). */
  interface Delta {
    texto: string;
    tono: "positivo" | "neutro";
  }
  const deltas: Delta[] = [];
  if (sesionAnterior) {
    if (sesionAnterior.volumen > 0) {
      const pct = Math.round(((tonelaje - sesionAnterior.volumen) / sesionAnterior.volumen) * 100);
      if (Math.abs(pct) >= 2) {
        deltas.push({
          texto: `${pct > 0 ? "+" : ""}${pct}% volumen`,
          tono: pct > 0 ? "positivo" : "neutro",
        });
      }
    }
    const deltaSeries = completadas - sesionAnterior.series;
    if (deltaSeries !== 0) {
      deltas.push({
        texto: `${deltaSeries > 0 ? "+" : ""}${deltaSeries} serie${Math.abs(deltaSeries) === 1 ? "" : "s"}`,
        tono: deltaSeries > 0 ? "positivo" : "neutro",
      });
    }
    const deltaReps = repsTotales - sesionAnterior.reps;
    if (deltaReps !== 0) {
      deltas.push({
        texto: `${deltaReps > 0 ? "+" : ""}${deltaReps} rep${Math.abs(deltaReps) === 1 ? "" : "s"}`,
        tono: deltaReps > 0 ? "positivo" : "neutro",
      });
    }
    if (sesionAnterior.duracionSeg !== null) {
      const deltaMin = Math.round((duracionSeg - sesionAnterior.duracionSeg) / 60);
      if (deltaMin !== 0) {
        deltas.push({
          texto: `${deltaMin > 0 ? "+" : ""}${deltaMin} min`,
          tono: "neutro",
        });
      }
    }
  }

  /* Un único insight, basado en datos reales — nunca un genérico "buen
   * trabajo". Si hay récords, ya son el propio insight (no se repite). */
  let insight: string | null = null;
  if (records.length === 0) {
    if (sesionAnterior && sesionAnterior.volumen > 0) {
      const pct = Math.round(((tonelaje - sesionAnterior.volumen) / sesionAnterior.volumen) * 100);
      if (Math.abs(pct) >= 5) {
        insight = `Has movido un ${Math.abs(pct)}% ${pct > 0 ? "más" : "menos"} de volumen que tu entreno anterior de este día.`;
      }
    }
    if (!insight && todoCompleto && totalSeries > 0) {
      insight = "Has completado todas las series de hoy.";
    }
    if (!insight && !sesionAnterior) {
      insight = "Primera vez que registras este entreno. La próxima vez podrás comparar tu progreso.";
    }
  }

  /** Una sola vez por sesión: si ya se está guardando (o se guardó bien),
   * se reutiliza la misma promesa en vez de insertar otra fila. Solo un
   * fallo la suelta, para que se pueda reintentar. */
  /* Pesas, contando descansos: unas 4,5 MET (Compendium of Physical
   * Activities). Es orientativo: el reloj, si lo hay, manda. */
  const kcalEstimadas =
    pesoKg && duracionSeg > 60 ? Math.round((4.5 * pesoKg * duracionSeg) / 3600) : null;

  /** Kcal que se guardan: las del reloj si las ha apuntado; si no, la
   * estimación (null si no hay peso con el que estimar). */
  function kcalSesion(): { kcal: number; kcal_reloj: boolean } | null {
    const reloj = Math.round(Number(kcalReloj.replace(",", ".")));
    if (kcalReloj.trim() && reloj > 0 && reloj < 5000) return { kcal: reloj, kcal_reloj: true };
    if (kcalEstimadas !== null) return { kcal: kcalEstimadas, kcal_reloj: false };
    return null;
  }

  async function guardarSesion(): Promise<boolean> {
    guardado.current ??= insertarSesion().then((ok) => {
      if (!ok) guardado.current = null;
      return ok;
    });
    return guardado.current;
  }

  /** Las notas no fijas de los ejercicios que ha hecho hoy ya se usaron:
   * se borran. Las escritas durante esta misma sesión se quedan para la
   * siguiente. Si falla no pasa nada: se borrarán la próxima vez. */
  function borrarNotasUsadas(supabase: ReturnType<typeof crearClienteNavegador>, fechaInicio: string) {
    const hechos = ejercicios
      .filter((e) => e.ejercicioId && !e.sustituto && e.series.some((s) => s.completada))
      .map((e) => e.ejercicioId!);
    if (hechos.length === 0) return;
    void supabase
      .from("notas_ejercicio")
      .delete()
      .eq("cliente_id", clienteId)
      .eq("fija", false)
      .in("ejercicio_id", hechos)
      .lt("actualizada_en", fechaInicio);
  }

  async function insertarSesion(): Promise<boolean> {
    setError("");
    const supabase = crearClienteNavegador();

    if (completar) {
      const haySust = ejercicios.some((e) => e.sustituto);
      const series = ejercicios.flatMap((e) =>
        e.series.map((s, j) => {
          const carga = parsearCarga(s.kg);
          const reps = parsearRepsRealizadas(s.reps);
          const rir = parsearRir(s.rir);
          return {
            rutina_ejercicio_id: e.rutinaEjercicioId,
            ...(e.ejercicioId ? { ejercicio_id: e.ejercicioId } : {}),
            orden: j,
            tipo: s.tipo,
            kg: carga.kg,
            carga_texto: carga.carga_texto,
            reps: reps.reps,
            reps_extra: reps.reps_extra,
            ...(reps.reps_parciales !== null ? { reps_parciales: reps.reps_parciales } : {}),
            rir: rir.rir,
            tecnica: rir.tecnica,
            completada: s.completada,
            ...(haySust ? { ejercicio_sustituto_id: e.sustituto?.id ?? null } : {}),
          };
        })
      );
      const r = await completarSesion(supabase, completar.sesionId, series, nota);
      if (r === "sin-red") {
        setError("Ahora mismo no hay conexión. No cierres esta pantalla y vuelve a pulsar cuando tengas red.");
        return false;
      }
      if (r === "error") {
        setError("No se pudo guardar. Inténtalo de nuevo.");
        return false;
      }
      return true;
    }

    /* Se pregunta AQUÍ y no al abrir la pantalla a propósito: el caso
     * que de verdad pasa es que el cliente lo apunte en su móvil
     * mientras tú lo apuntas en el tuyo, y eso ocurre después de
     * abrirla. */
    if (avisarSiDuplicada) {
      const desde = new Date();
      desde.setHours(0, 0, 0, 0);
      const { data: yaHay } = await supabase
        .from("sesiones")
        .select("fecha_inicio")
        .eq("cliente_id", clienteId)
        .eq("dia_id", diaId)
        .gte("fecha_inicio", desde.toISOString())
        .limit(1);
      if (yaHay && yaHay.length > 0) {
        const hora = new Date(yaHay[0].fecha_inicio).toLocaleTimeString("es-ES", {
          hour: "2-digit",
          minute: "2-digit",
        });
        const seguir = confirm(
          `Este entreno ya está registrado hoy a las ${hora}: probablemente lo ha apuntado el cliente desde su móvil.\n\n` +
            "Si guardas, quedarán dos sesiones del mismo entreno y le contarán doble el volumen y la adherencia.\n\n" +
            "¿Guardar de todas formas?"
        );
        if (!seguir) {
          setError(
            "No se ha guardado. El entreno ya estaba registrado; puedes salir sin guardar."
          );
          return false;
        }
      }
    }

    const fechaInicio = (inicio !== null ? new Date(inicio) : new Date()).toISOString();
    fechaGuardada.current = fechaInicio;
    const haySustitutos = ejercicios.some((e) => e.sustituto);
    const paquete: SesionParaSubir = {
      id: `${clienteId}:${fechaInicio}`,
      nombreDia,
      sesion: {
        cliente_id: clienteId,
        dia_id: diaId,
        fecha_inicio: fechaInicio,
        /* Inicio + lo entrenado: sin pausas y con la duración corregida
         * (todas las pantallas calculan los minutos con fecha_fin) */
        fecha_fin: new Date(Date.parse(fechaInicio) + duracionSeg * 1000).toISOString(),
        prs_pre: prsPre,
        sensacion,
        notas_cliente: nota.trim() || null,
        ...(kcalSesion() ?? {}),
        /* Solo si lo es: así una sesión normal se guarda igual que antes */
        ...(expres ? { expres: true } : {}),
        ...(gimnasioId ? { gimnasio_id: gimnasioId } : {}),
      },
      series: ejercicios.flatMap((e) =>
        e.series.map((s, j) => {
          const carga = parsearCarga(s.kg);
          const reps = parsearRepsRealizadas(s.reps);
          const rir = parsearRir(s.rir);
          return {
            rutina_ejercicio_id: e.rutinaEjercicioId,
            /* El ejercicio va en la propia serie: si luego se edita la
             * rutina, el historial no pierde de qué ejercicio era */
            ...(e.ejercicioId ? { ejercicio_id: e.ejercicioId } : {}),
            orden: j,
            tipo: s.tipo,
            kg: carga.kg,
            carga_texto: carga.carga_texto,
            reps: reps.reps,
            reps_extra: reps.reps_extra,
            /* Solo si las hay: así se guarda igual si falta la columna */
            ...(reps.reps_parciales !== null ? { reps_parciales: reps.reps_parciales } : {}),
            rir: rir.rir,
            tecnica: rir.tecnica,
            completada: s.completada,
            ...(haySustitutos ? { ejercicio_sustituto_id: e.sustituto?.id ?? null } : {}),
          };
        })
      ),
    };

    const resultado = await subirSesion(supabase, paquete);
    if (resultado === "sin-red") {
      /* Sin cobertura: el entreno se queda en el móvil y se sube solo
       * al volver la conexión. Nada se pierde. */
      encolar(paquete);
      borrarAutosave(clienteId, diaId);
      setSinRed(true);
      return false;
    }
    if (resultado === "error") {
      setError("No se pudo guardar la sesión. Inténtalo de nuevo.");
      return false;
    }
    borrarAutosave(clienteId, diaId);
    borrarNotasUsadas(supabase, fechaInicio);
    return true;
  }

  /** Los dos únicos botones del resumen final guardan y navegan a la
   * vez — no hay un "Guardar" aparte. Cada uno recuerda cuál de los dos
   * se pulsó para mostrar "Guardando…" solo en ese botón. */
  async function guardarYNavegar(destino: string, accion: "inicio" | "analisis") {
    setAccionGuardando(accion);
    const ok = await guardarSesion();
    if (!ok) {
      setAccionGuardando(null);
      return;
    }
    await publicarEnComunidad();
    /* Si esta sesión ha cerrado el microciclo (el avance lo hace la base al
     * guardarla), en vez de volver al inicio se celebra la semana */
    if (accion === "inicio" && microciclo && !nombreCliente) {
      const { data } = await crearClienteNavegador()
        .from("rutinas")
        .select("semana_actual")
        .eq("id", microciclo.rutinaId)
        .maybeSingle();
      if (data && (data.semana_actual as number) > microciclo.semana) {
        destino = `/resumen/microciclo?n=${microciclo.semana}&nuevo=1`;
      }
    }
    /* No se limpia el estado a propósito: los botones siguen bloqueados
     * mientras Next prepara la pantalla de destino. */
    router.push(destino);
    router.refresh();
  }

  /** Publica el entreno ya guardado. Si falla, no pasa nada: el entreno
   * está guardado igual. */
  async function publicarEnComunidad() {
    if (visibleComunidad === undefined || nombreCliente || !visible || !compartir.activo || completadas === 0) return;
    if (!fechaGuardada.current) return;
    await crearClienteNavegador()
      .rpc("compartir_entreno", {
        p_fecha_inicio: fechaGuardada.current,
        p_nombre_dia: nombreDia,
        p_duracion_seg: duracionSeg,
        p_series: completadas,
        p_tonelaje_kg: compartir.kilos ? Math.round(tonelaje) : null,
        p_records: records.map((r) => ({ nombre: r.nombre, kg: compartir.kilos ? r.kg : null })),
        p_mensaje: compartir.mensaje.trim() || null,
      })
      .then(
        () => {},
        () => {}
      );
  }

  /** Salir a medias: si ya hay series hechas, se pregunta qué hacer
   * (seguir luego, guardar lo hecho o descartarlo) */
  function salir() {
    if (completadas > 0) {
      setHojaSalir(true);
      return;
    }
    borrarAutosave(clienteId, diaId);
    router.push(volverA);
  }

  /* --------- Pantalla previa: PRS (cómo llegas hoy) --------- */
  if (fase === "previo") {
    return (
      <>
        <button
          className="ghost mb-3 flex items-center gap-1"
          onClick={() => router.push(volverA)}
        >
          <X size={14} /> Salir
        </button>
        {nombreCliente && (
          <div className="text-atenuado text-[12.5px] mb-1">
            Sesión presencial de <b className="text-texto-2">{nombreCliente}</b>
          </div>
        )}
        <h1 className="h1 mb-1">{nombreDia}</h1>
        <div className="text-atenuado text-[14px] mb-5">
          {ejercicios.length} ejercicios ·{" "}
          {ejercicios.reduce(
            (a, e) => a + e.series.filter((s) => s.tipo !== "calentamiento").length,
            0
          )}{" "}
          series efectivas
        </div>

        {listaGym.length > 0 && (
          <SelectorGimnasio gimnasios={listaGym} elegido={gimnasioId} onElegir={setGimnasioId} onCrear={crearGimnasio} />
        )}

        <section className="tarjeta">
          <div className="titulo-tarjeta">¿CÓMO LLEGAS HOY?</div>
          <div className="flex justify-between gap-1.5 mb-1">
            {ESTADO_PREVIO.map((s) => (
              <button
                key={s.valor}
                onClick={() => setPrsPre(s.valor)}
                className={`flex-1 flex flex-col items-center gap-1 py-3 rounded-[12px] border cursor-pointer anim-pulsable ${
                  prsPre === s.valor
                    ? "border-acento bg-acento/10"
                    : "border-borde-2 bg-campo"
                }`}
              >
                <span className="text-[22px]">{s.emoji}</span>
                <span className="text-[10.5px] text-atenuado">{s.etiqueta}</span>
              </button>
            ))}
          </div>
        </section>

        {ejerciciosIniciales.some((e) => e.subirHoy) && (
          <section className="tarjeta" style={{ borderColor: "color-mix(in srgb, var(--color-verde) 40%, transparent)" }}>
            <div className="titulo-tarjeta flex items-center gap-1.5" style={{ color: "var(--color-verde)" }}>
              <TrendingUp size={14} /> HOY TOCA SUBIR
            </div>
            <p className="text-texto-2 text-[13px] leading-snug mb-2">
              Las dos últimas veces llegaste al tope de repeticiones. Hoy prueba con un poco más:
            </p>
            {ejerciciosIniciales
              .filter((e) => e.subirHoy)
              .map((e) => (
                <div key={e.rutinaEjercicioId} className="flex items-baseline justify-between gap-3 py-1.5 border-t border-borde first-of-type:border-0">
                  <span className="text-[14px] font-semibold min-w-0 break-words">{e.nombre}</span>
                  <span className="text-[14px] font-bold tabular-nums shrink-0" style={{ color: "var(--color-verde)" }}>
                    {fmtKg(e.subirHoy!.kgActual)} → {fmtKg(e.subirHoy!.kgNuevo)} kg
                  </span>
                </div>
              ))}
          </section>
        )}

        {admiteExpres(ejerciciosIniciales) && (
          <SelectorExpres
            ejercicios={ejerciciosIniciales}
            expres={expres}
            onCambiar={setExpres}
          />
        )}

        <button
          className="cta anim-pulsable flex items-center justify-center gap-2"
          onClick={empezarEntreno}
        >
          {expres ? (
            <>
              <Zap size={16} /> Empezar exprés
            </>
          ) : (
            "Empezar sesión"
          )}
        </button>
      </>
    );
  }

  /* --------- Sin cobertura al guardar --------- */
  if (sinRed) {
    return (
      <div className="anim-aparecer flex flex-col items-center text-center pt-8">
        <IconoTarjeta Icono={CloudOff} color="var(--color-aviso)" tamano={52} />
        <h1 className="h1 mt-3 mb-1">Entreno guardado en tu móvil</h1>
        <p className="text-texto-2 text-[14px] leading-relaxed px-2 mb-6">
          Ahora mismo no hay conexión. No pasa nada: se subirá solo en cuanto vuelvas a tener
          internet. No hace falta que hagas nada.
        </p>
        <button className="cta w-full" onClick={() => router.push(volverA)}>
          Entendido
        </button>
      </div>
    );
  }

  /* --------- Pantalla final: resumen, sensación y nota --------- */
  if (fase === "final") {
    return (
      <>
        {preguntarFin && ultimaSerie && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-40 flex items-end justify-center anim-fondo-aparece">
            <div
              className="w-full max-w-[480px] bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] anim-hoja-sube"
              style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 18px)" }}
              role="dialog"
              aria-label="¿Terminaste antes?"
            >
              <div className="flex items-center gap-2 mb-1">
                <Clock size={18} className="text-aviso shrink-0" />
                <div className="font-bold text-[17px]">¿Terminaste a las {fmtHora(ultimaSerie.en)}?</div>
              </div>
              <div className="text-atenuado text-[13.5px] leading-snug mb-4">
                {nombreCliente ? "Su" : "Tu"} última serie fue a las {fmtHora(ultimaSerie.en)} y el reloj ha
                seguido corriendo. Si se olvidó darle a terminar, se guarda solo lo entrenado.
              </div>
              <div className="grid grid-cols-2 gap-2.5 mb-4 text-center">
                <div className="rounded-[12px] border border-acento bg-acento/10 py-2.5">
                  <div className="num-grande !text-[24px] text-acento">{fmtDuracion(ultimaSerie.seg)}</div>
                  <div className="text-[11.5px] text-atenuado">hasta la última serie</div>
                </div>
                <div className="rounded-[12px] border border-borde-2 bg-campo py-2.5">
                  <div className="num-grande !text-[24px] text-atenuado line-through decoration-1">
                    {fmtDuracion(transcurrido)}
                  </div>
                  <div className="text-[11.5px] text-atenuado">con el reloj corriendo</div>
                </div>
              </div>
              <button
                className="cta w-full mb-2"
                onClick={() => {
                  setYaPreguntadoFin(true);
                  setDuracionFinalSeg(Math.max(60, ultimaSerie.seg));
                  setPreguntarFin(false);
                }}
              >
                Sí, guardar {fmtDuracion(ultimaSerie.seg)}
              </button>
              <button
                className="ghost w-full !py-3 !text-[14px]"
                onClick={() => {
                  setYaPreguntadoFin(true);
                  setPreguntarFin(false);
                }}
              >
                No, el tiempo real ({fmtDuracion(transcurrido)})
              </button>
            </div>
          </div>
        )}
        {/* Fuera de anim-aparecer: su transform descolocaría la hoja fija */}
        <div className="anim-aparecer">
        <button
          className="mini mb-4"
          onClick={() => setFase("entrenando")}
          aria-label="Volver a la sesión para corregir algo"
        >
          <ArrowLeft size={16} />
        </button>

        {/* Cabecera: un logro, no un simple aviso de "completado" */}
        <div className="flex flex-col items-center text-center mb-6">
          <IconoTarjeta Icono={Check} color="var(--color-acento)" tamano={52} />
          <h1 className="h1 mt-3 mb-1">¡Entreno completado!</h1>
          <div className="sub">{nombreDia}</div>
        </div>

        {/* Hero: los números que más dicen de un vistazo (y las kcal si
          * hay con qué calcularlas, o si las ha apuntado del reloj) */}
        <div className={`grid ${kcalSesion() ? "grid-cols-3" : "grid-cols-2"} gap-3 mb-2 text-center`}>
          <div>
            <div className="num-grande !text-[32px] tabular-nums">
              {tonelaje >= 1000 ? `${(tonelaje / 1000).toFixed(1).replace(".", ",")} t` : tonelajeAnimado}
            </div>
            <div className="texto-secundario mt-1">
              {tonelaje >= 1000 ? "levantadas" : "kg movidos"}
            </div>
          </div>
          <div>
            <div className="num-grande !text-[32px] tabular-nums">{fmtDuracion(duracionSeg)}</div>
            <div className="texto-secundario mt-1">duración</div>
          </div>
          {kcalSesion() && (
            <div>
              <div className="num-grande !text-[32px] tabular-nums text-naranja">
                {kcalSesion()!.kcal_reloj ? "" : "≈ "}
                {kcalSesion()!.kcal}
              </div>
              <div className="texto-secundario mt-1">kcal</div>
            </div>
          )}
        </div>

        {/* Corregir la duración: si se quedó el reloj corriendo */}
        {!completar && !editandoDuracion && (
          <div className="text-center mb-2">
            <button
              type="button"
              className="text-acento text-[12.5px] inline-flex items-center gap-1 cursor-pointer"
              onClick={() => {
                setDuracionFinalSeg(Math.max(60, Math.round(duracionSeg / 60) * 60));
                setEditandoDuracion(true);
              }}
            >
              <Pencil size={12} /> Corregir duración
            </button>
          </div>
        )}
        {!completar && editandoDuracion && (
          <EditorDuracion
            minutos={Math.round(duracionSeg / 60)}
            onMinutos={(m) => setDuracionFinalSeg(m * 60)}
            minutosUltimaSerie={ultimaSerie ? Math.max(1, Math.round(ultimaSerie.seg / 60)) : null}
            relojSeg={transcurrido}
            onReloj={() => setDuracionFinalSeg(null)}
          />
        )}

        {/* Secundarios: una línea fina, sin tarjetas de más */}
        <div className="text-center text-atenuado text-[13px] mb-5">
          {ejercicios.length} {ejercicios.length === 1 ? "ejercicio" : "ejercicios"} ·{" "}
          {completadas} {completadas === 1 ? "serie" : "series"} · {repsAnimadas}{" "}
          {repsAnimadas === 1 ? "repetición" : "repeticiones"}
          {descansoAcumuladoSeg > 0 && ` · ${fmt(descansoAcumuladoSeg)} de descanso`}
        </div>

        {/* Comparación con la última vez — solo lo que dice algo */}
        {deltas.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5 mb-5">
            {deltas.map((d) => (
              <span
                key={d.texto}
                className={`chip !cursor-default ${
                  d.tono === "positivo" ? "!text-acento !border-acento/40" : ""
                }`}
              >
                {d.texto}
              </span>
            ))}
          </div>
        )}

        {/* Récords — el momento más especial, con su propio espacio */}
        {records.length > 0 && (
          <section className="tarjeta tarjeta-dorado anim-entrada-2">
            <div className="titulo-tarjeta !text-dorado flex items-center gap-1.5">
              <Trophy size={13} className="anim-pop" /> ¡RÉCORDS BATIDOS!
            </div>
            {records.map((r) => (
              <div
                key={r.nombre}
                className="flex justify-between items-center gap-2 py-1.5 border-b border-borde last:border-0 text-[13.5px]"
              >
                <span className="min-w-0 leading-tight break-words">{r.nombre}</span>
                <span className="shrink-0">
                  <span className="text-atenuado">{r.antes} kg → </span>
                  <b className="text-dorado cifra-record text-[18px]">{String(r.kg).replace(".", ",")} kg</b>
                </span>
              </div>
            ))}
          </section>
        )}

        {/* Insight único, basado en datos reales — nunca un "buen trabajo" genérico */}
        {insight && (
          <div className="flex items-start gap-2 text-texto-2 text-[13.5px] italic mb-5 px-1">
            <Sparkles size={15} className="text-acento shrink-0 mt-0.5" />
            <span>{insight}</span>
          </div>
        )}

        {!nombreCliente && visibleComunidad !== undefined && completadas > 0 && (
          <CompartirComunidad
            visible={visible}
            onVisible={() => setVisible(true)}
            opciones={compartir}
            onCambio={setCompartir}
          />
        )}

        {/* Solo el cliente: compartir su entreno en historias. En la
         * sesión presencial no pinta nada (el móvil es el del entrenador). */}
        {!nombreCliente && completadas > 0 && (
          <button
            className="w-full mb-5 flex items-center justify-center gap-2 py-3 rounded-[14px] border border-acento/40 bg-acento/10 text-acento font-semibold text-[14px] cursor-pointer anim-pulsable"
            onClick={() => setTarjetaAbierta(true)}
          >
            <Share2 size={16} /> Compartir en tu historia
          </button>
        )}
        {tarjetaAbierta && (
          <HojaTarjetaEntreno
            datos={{
              nombreDia,
              fecha: inicio !== null ? new Date(inicio) : new Date(),
              duracionSeg,
              tonelajeKg: tonelaje,
              series: completadas,
              repeticiones: repsTotales,
              records: records.map((r) => ({ nombre: r.nombre, kg: r.kg })),
            }}
            onCerrar={() => setTarjetaAbierta(false)}
          />
        )}

        {/* Calorías: estimación, o lo que marca el reloj si lo apunta (una
          * web no puede leer el Apple Watch ni la app Salud) */}
        <section className="tarjeta tarjeta-naranja !p-3.5">
          <div className="flex items-center gap-2 mb-1">
            <Flame size={15} className="text-naranja shrink-0" />
            <div className="font-bold text-[14px] flex-1">Calorías del entreno</div>
          </div>
          <div className="text-atenuado text-[12.5px] leading-snug mb-3">
            {kcalEstimadas !== null
              ? `Estimación con la duración y ${nombreCliente ? "su" : "tu"} peso (${String(pesoKg).replace(".", ",")} kg). Si ${nombreCliente ? "lleva" : "llevas"} reloj, apunta lo que marca y se guarda ese dato.`
              : `Si ${nombreCliente ? "lleva" : "llevas"} reloj (Apple Watch…), apunta las kcal que marca y quedan guardadas con el entreno.`}
          </div>
          <label className="flex items-center gap-2">
            <Watch size={17} className="text-texto-2 shrink-0" />
            <input
              className="flex-1 min-w-0 bg-campo border border-borde-2 rounded-[10px] text-white px-3 py-2.5 text-[16px] focus:outline-none focus:border-acento"
              inputMode="numeric"
              placeholder={`kcal ${nombreCliente ? "del" : "de tu"} reloj (opcional)`}
              value={kcalReloj}
              onChange={(e) => setKcalReloj(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
              aria-label="Kcal del reloj"
            />
          </label>
        </section>

        <section className="tarjeta">
          <div className="titulo-tarjeta">¿CÓMO HA IDO?</div>
          <div className="flex justify-between gap-1.5 mb-1">
            {SENSACIONES.map((s) => (
              <button
                key={s.valor}
                onClick={() => setSensacion(s.valor)}
                className={`flex-1 flex flex-col items-center gap-1 py-3 rounded-[12px] border cursor-pointer anim-pulsable ${
                  sensacion === s.valor
                    ? "border-acento bg-acento/10"
                    : "border-borde-2 bg-campo"
                }`}
              >
                <span className="text-[22px]">{s.emoji}</span>
                <span className="text-[10.5px] text-atenuado">{s.etiqueta}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="tarjeta">
          <div className="titulo-tarjeta">NOTA {nombreCliente ? "" : "PARA TU ENTRENADOR "}(OPCIONAL)</div>
          <textarea
            className="w-full bg-campo border border-borde-2 rounded-[10px] text-white p-2.5 px-3 text-[14px] resize-y font-cuerpo"
            rows={3}
            placeholder="Molestias, sensaciones, lo que quieras contarle…"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
        </section>

        {error && <div className="text-peligro text-[13.5px] mb-3 flex items-start gap-1.5"><AlertCircle size={14} className="shrink-0 mt-[3px]" /><span className="min-w-0">{error}</span></div>}

        {/* Únicas dos acciones — cada una guarda y navega a su destino,
         * no hay un "Guardar" aparte. */}
        <button
          className="cta anim-pulsable"
          onClick={() => guardarYNavegar(volverA, "inicio")}
          disabled={accionGuardando !== null}
        >
          {accionGuardando === "inicio" ? "Guardando…" : "Volver al inicio"}
        </button>
        <button
          className="ghost w-full"
          onClick={() => guardarYNavegar(analisisHref, "analisis")}
          disabled={accionGuardando !== null}
        >
          {accionGuardando === "analisis" ? "Guardando…" : "Ver análisis completo"}
        </button>
      </div>
      </>
    );
  }

  /** La nota propia vigente: la editada en esta sesión o la guardada */
  function notaDe(ex: EjercicioSesion): string | null {
    if (ex.ejercicioId && ex.ejercicioId in notasEditadas) return notasEditadas[ex.ejercicioId]?.texto ?? null;
    return ex.notaPropia ?? null;
  }

  function notaEsFija(ex: EjercicioSesion): boolean {
    if (ex.ejercicioId && ex.ejercicioId in notasEditadas) return notasEditadas[ex.ejercicioId]?.fija ?? false;
    return ex.notaFija ?? false;
  }

  /* --------- Pantalla de entreno --------- */
  const gruposCalculados = agruparPorSuperserie(
    ejercicios.map((ex, ei) => ({ ...ex, indiceGlobal: ei }))
  ) as EjercicioConIndice[][];
  const estadosGrupo = gruposCalculados.map((grupo) =>
    grupo.every((ex) => ex.series.length > 0 && ex.series.every((s) => s.completada))
  );
  const indiceGrupoActual = estadosGrupo.findIndex((completo) => !completo);

  return (
    <>
      {/* Cabecera en una sola fila: salir, qué se entrena y cómo va. El
       * nombre del día iba antes en un `h1` aparte, pero una vez estás
       * dentro ya sabes lo que haces — no necesita 28 px ni una línea
       * para él solo. */}
      <div className="flex items-center gap-2.5 mb-2">
        <button className="mini shrink-0" onClick={salir} aria-label="Salir del entreno">
          <X size={16} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="font-bold text-[17px] leading-tight break-words">{nombreDia}</div>
          {nombreCliente && (
            <div className="text-atenuado text-[12px] break-words">
              Sesión presencial de {nombreCliente}
            </div>
          )}
        </div>
        {admitePantallaFija && (
          <button
            className={`w-9 h-9 rounded-full grid place-items-center shrink-0 border transition-colors anim-pulsable ${
              pantallaFija ? "bg-acento/15 border-acento/50 text-acento" : "border-borde-2 text-atenuado"
            }`}
            onClick={alternarPantallaFija}
            aria-pressed={pantallaFija}
            aria-label={pantallaFija ? "Pantalla fija activada: tocar para desactivar" : "Mantener la pantalla encendida"}
            title="Pantalla fija"
          >
            <Sun size={16} />
          </button>
        )}
        <button
          type="button"
          className={`flex items-center gap-1 rounded-full border px-2 py-1 text-[13px] tabular-nums shrink-0 cursor-pointer anim-pulsable ${
            pausaDesde !== null ? "border-aviso/60 bg-aviso/10 text-aviso" : "border-borde-2 text-atenuado"
          }`}
          onClick={alternarPausa}
          aria-pressed={pausaDesde !== null}
          aria-label={pausaDesde !== null ? "Cronómetro en pausa: tocar para seguir" : "Pausar el cronómetro"}
        >
          {pausaDesde !== null ? <Play size={12} /> : <Pause size={12} />} {fmt(transcurrido)}
        </button>
        <span
          className={`text-[13px] tabular-nums shrink-0 ${todoCompleto ? "text-acento font-semibold" : "text-atenuado"}`}
        >
          {completadas}/{totalSeries}
        </span>
      </div>
      {pausaDesde !== null && (
        <div className="banner banner-aviso !items-center mb-2 anim-aparecer" role="status">
          <Pause size={15} className="shrink-0" />
          <span className="flex-1">
            Cronómetro en pausa desde las <b>{fmtHora(pausaDesde)}</b>
          </span>
          <button className="cta cta-mini !py-1.5" onClick={alternarPausa}>
            Seguir
          </button>
        </div>
      )}
      {avisoPantalla && (
        <div className="text-acento text-[12.5px] mb-2 anim-aparecer">{avisoPantalla}</div>
      )}
      <div className="barra-capsula !h-1 mb-3.5">
        <div
          className="barra-capsula-relleno"
          style={
            {
              "--tc": "var(--color-acento)",
              width: `${totalSeries ? (completadas / totalSeries) * 100 : 0}%`,
            } as React.CSSProperties
          }
        />
      </div>

      {gruposCalculados.length > 1 && (
        <div className="flex gap-2 overflow-x-auto scroll-sin-barra pb-1 mb-3.5">
          {gruposCalculados.map((grupo, gi) => {
            const completo = estadosGrupo[gi];
            const actual = gi === indiceGrupoActual;
            return (
              <button
                key={gi}
                type="button"
                className={`pildora-indice anim-pulsable ${
                  completo ? "pildora-indice-hecha" : actual ? "pildora-indice-actual" : ""
                }`}
                onClick={() =>
                  gruposRefs.current[gi]?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
                aria-label={`Ir a ${grupo.map((e) => e.nombre).join(" + ")}`}
              >
                {completo ? <Check size={14} strokeWidth={3} /> : gi + 1}
              </button>
            );
          })}
        </div>
      )}

      {ejercicios.length === 0 && (
        <div className="tarjeta text-atenuado text-[14px]">
          Este día no tiene ejercicios todavía. Avisa a tu entrenador.
        </div>
      )}

      {gruposCalculados.map((grupo, gi) => {
        const esSuperserie = grupo.length > 1;
        const grupoCompleto = estadosGrupo[gi];
        return (
          <section
            key={gi}
            ref={(el) => {
              gruposRefs.current[gi] = el;
            }}
            className={`tarjeta ${
              esSuperserie
                ? "!p-0 overflow-hidden !border-acento/50 !border-l-[3px]"
                : grupoCompleto
                  ? "!border-acento/40"
                  : ""
            }`}
          >
            {esSuperserie && (
              <div className="px-4 pt-3 pb-1 text-acento text-[12.5px] font-bold uppercase tracking-wide flex items-center gap-1.5">
                <Link2 size={13} /> Superserie · sin descanso entre ejercicios
              </div>
            )}
            {grupo.map((ex, posicion) => {
              const ei = ex.indiceGlobal;
              const esUltimoDelGrupo = posicion === grupo.length - 1;
              const hechas = ex.series.filter((s) => s.completada).length;
              const exCompleta = ex.series.length > 0 && hechas === ex.series.length;
              const expandida = expandidoManual[ex.rutinaEjercicioId] ?? !exCompleta;
              // Una nota corta ("con goma azul") se queda en línea; las notas
              // largas (técnica importada del Excel) se pliegan en el
              // desplegable para no llenar la pantalla de texto.
              const notas = ex.notas.trim() === "-" ? "" : ex.notas.trim();
              const notaInline = notas.length > 0 && notas.length <= 60 ? notas : "";
              const notasPlegadas =
                notas.length > 60 && notas !== (ex.tecnica ?? "").trim() ? notas : "";

              const contenedorClases = esSuperserie
                ? `px-4 pb-3 ${posicion > 0 ? "pt-3 border-t border-acento/20" : "pt-1"}`
                : "";

              /* Ejercicio ya completado y sin reabrir manualmente: fila
               * resumen compacta, fuera del camino del ejercicio activo. */
              if (!expandida) {
                return (
                  <button
                    key={ex.rutinaEjercicioId}
                    type="button"
                    className={`w-full flex items-center gap-2.5 py-2.5 text-left anim-pulsable anim-aparecer opacity-[0.82] ${contenedorClases}`}
                    onClick={() =>
                      setExpandidoManual((prev) => ({
                        ...prev,
                        [ex.rutinaEjercicioId]: true,
                      }))
                    }
                  >
                    <span className="w-7 h-7 rounded-full bg-acento/15 border border-acento/40 flex items-center justify-center shrink-0">
                      <Check size={14} strokeWidth={3} className="text-acento" />
                    </span>
                    <span className="flex-1 min-w-0 text-[14px] font-semibold text-texto-2 leading-tight break-words">
                      {ex.nombre}
                    </span>
                    <span className="texto-secundario shrink-0">
                      {hechas}/{ex.series.length}
                    </span>
                  </button>
                );
              }

              return (
                <div
                  key={ex.rutinaEjercicioId}
                  className={`transition-opacity duration-300 ${exCompleta ? "opacity-[0.85]" : ""} ${contenedorClases}`}
                >
                  <div className="flex justify-between items-start mb-0.5 gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AvatarEjercicio videoUrl={ex.videoUrl} tamano={36} />
                      <div className="min-w-0">
                        <div className="font-bold text-[16px] leading-tight break-words">{ex.nombre}</div>
                        {ex.sustituto && (
                          <div className="text-aviso text-[12px] font-semibold leading-tight mt-0.5 break-words">
                            Hoy en lugar de {ex.sustituto.nombreOriginal}
                          </div>
                        )}
                        {!ex.sustituto && notaDe(ex) && (
                          <button
                            type="button"
                            className="mt-1 inline-flex items-start gap-1.5 text-left text-[12.5px] text-dorado bg-dorado/10 border border-dorado/30 rounded-[8px] px-2 py-0.5 cursor-pointer max-w-full"
                            onClick={() => setNotaPara(ei)}
                            aria-label="Editar tu nota de este ejercicio"
                          >
                            <Pencil size={11} className="shrink-0 mt-[3px]" />
                            <span className="min-w-0 break-words">{notaDe(ex)}</span>
                          </button>
                        )}
                        {(() => {
                          const grados = gradosBanco(ex.nombre);
                          if (grados === null) return null;
                          return (
                            <div>
                              <PastillaBanco grados={grados} agujero={agujeroDe(gymActual, grados)} onTocar={() => setBancoPara(grados)} />
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 pt-1">
                      {exCompleta && (
                        <button
                          className="text-atenuado cursor-pointer hover:text-acento transition-colors anim-pulsable"
                          onClick={() =>
                            setExpandidoManual((prev) => ({
                              ...prev,
                              [ex.rutinaEjercicioId]: false,
                            }))
                          }
                          title="Colapsar"
                          aria-label="Colapsar ejercicio"
                        >
                          <ChevronUp size={16} />
                        </button>
                      )}
                      <span className="text-atenuado text-[12.5px] tabular-nums font-semibold">
                        {hechas}/{ex.series.length}
                      </span>
                    </div>
                  </div>

                  {/* La última vez, en su propia línea y pulsable: abre las
                    * últimas 5 veces con la gráfica de su marca */}
                  {!ex.sustituto && ex.historial && ex.historial.length > 0 && (
                    <button
                      type="button"
                      className="w-full flex items-center gap-2 text-[12.5px] text-atenuado bg-campo/60 border border-borde rounded-[10px] px-2.5 py-2 my-1.5 text-left cursor-pointer anim-pulsable"
                      onClick={() => setHistorialPara(ei)}
                      aria-label={`Ver tu historial de ${ex.nombre}`}
                    >
                      <History size={14} className="text-acento shrink-0" />
                      <span className="flex-1 min-w-0 inline-flex flex-wrap items-center gap-x-1">
                        <span className="text-texto-2 first-letter:uppercase">
                          {ex.historial[0].cuando}
                          {ex.historial[0].gimnasio ? ` en ${ex.historial[0].gimnasio}` : ""}:
                        </span>
                        {ex.historial[0].items.map((it, i) => (
                          <span key={i} className="inline-flex items-center gap-0.5 font-bold tabular-nums text-white">
                            {it.texto}
                            {it.estado === "superado" && (
                              <ArrowUp size={10} strokeWidth={3} aria-hidden="true" className="text-acento" />
                            )}
                            {it.estado === "no_alcanzado" && (
                              <ArrowDown size={10} strokeWidth={3} aria-hidden="true" className="text-aviso" />
                            )}
                            {i < ex.historial![0].items.length - 1 && (
                              <span className="text-atenuado font-normal">·</span>
                            )}
                          </span>
                        ))}
                      </span>
                      <ChevronRight size={14} className="shrink-0" />
                    </button>
                  )}

                  {!ex.sustituto && ex.subirHoy && (
                    <div
                      className="flex items-center gap-2 text-[12.5px] rounded-[10px] px-2.5 py-1.5 my-1.5"
                      style={{
                        color: "var(--color-verde)",
                        background: "color-mix(in srgb, var(--color-verde) 10%, transparent)",
                        border: "1px solid color-mix(in srgb, var(--color-verde) 35%, transparent)",
                      }}
                    >
                      <TrendingUp size={14} className="shrink-0" />
                      <span className="min-w-0 break-words">
                        Hoy toca subir: prueba <b className="tabular-nums">{fmtKg(ex.subirHoy.kgNuevo)} kg</b>{" "}
                        <span className="opacity-80">({ex.subirHoy.detalle})</span>
                      </span>
                    </div>
                  )}

                  {!ex.sustituto && ex.rampa && ex.rampa.length > 0 && hechas === 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap text-[12px] text-atenuado my-1.5">
                      <span>Aproximación:</span>
                      {ex.rampa.map((r, i) => (
                        <span key={i} className="px-2 py-0.5 rounded-[8px] bg-campo border border-borde tabular-nums text-texto-2 font-semibold">
                          {fmtKg(r.kg)} × {r.reps}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Todo lo secundario en UNA fila: antes eran cuatro
                   * líneas apiladas (descanso, «última vez», técnica y
                   * vídeo) con el mismo peso visual, y había que pasar por
                   * encima de todas ellas para llegar a lo único que se
                   * toca de verdad, que son las series. Las herramientas
                   * pasan a ser iconos sin texto, alineados a la derecha. */}
                  <div className="flex items-center gap-x-2 gap-y-1 flex-wrap mb-2 text-[12.5px] text-atenuado">
                    {esSuperserie && !esUltimoDelGrupo ? (
                      <span className="text-acento/80">↓ sigue sin descanso</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 tabular-nums shrink-0">
                        <Timer size={12} /> {fmt(ex.descansoSeg)}
                      </span>
                    )}

                    {notaInline && (
                      <>
                        <span className="text-borde-2">|</span>
                        <span className="min-w-0 break-words">{notaInline}</span>
                      </>
                    )}

                    <div className="flex items-center gap-3 ml-auto shrink-0">
                      {!ex.sustituto && !notaDe(ex) && ex.ejercicioId && (
                        <button
                          type="button"
                          className="hover:text-dorado transition-colors anim-pulsable"
                          onClick={() => setNotaPara(ei)}
                          title="Tu nota"
                          aria-label="Añadir una nota tuya a este ejercicio"
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {((ex.alternativas?.length ?? 0) > 0 || ex.sustituto) && (
                        <button
                          type="button"
                          className="hover:text-acento transition-colors anim-pulsable"
                          onClick={() => setCambioPara(ei)}
                          title="Cambiar ejercicio"
                          aria-label="Máquina ocupada: cambiar por otro ejercicio"
                        >
                          <Repeat size={15} />
                        </button>
                      )}
                      {ex.videoUrl && (
                        <button
                          type="button"
                          className="hover:text-acento transition-colors anim-pulsable"
                          onClick={() => setVideoAbierto(videoAbierto === ei ? null : ei)}
                          title={esGif(ex.videoUrl) ? "Ver gif" : "Ver vídeo"}
                          aria-label={
                            esGif(ex.videoUrl)
                              ? "Ver el gif del ejercicio"
                              : "Ver el vídeo del ejercicio"
                          }
                        >
                          <Video size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="hover:text-acento transition-colors anim-pulsable"
                        onClick={() => setMasPara({ ei, conTecnica: !!(ex.tecnica || notasPlegadas) })}
                        title="Más"
                        aria-label="Más opciones de este ejercicio"
                      >
                        <MoreHorizontal size={17} />
                      </button>
                    </div>
                  </div>

                  {(ex.tecnica || notasPlegadas) && tecnicaAbierta[ex.rutinaEjercicioId] && (
                    <div className="text-[12.5px] text-texto-2 whitespace-pre-line bg-campo border border-borde-2 rounded-[10px] p-2.5 mb-1.5 anim-aparecer">
                      {notasPlegadas && <p className="mb-1.5 last:mb-0">{notasPlegadas}</p>}
                      {ex.tecnica && <p className="last:mb-0">{ex.tecnica}</p>}
                    </div>
                  )}

                  {ex.videoUrl && videoAbierto === ei && (
                    <div className="mb-1.5">
                      {esGif(ex.videoUrl) ? (
                        <div className="relative rounded-[10px] overflow-hidden aspect-video border border-borde-2 anim-aparecer bg-campo">
                          <Image
                            src={ex.videoUrl}
                            alt={`Gif: ${ex.nombre}`}
                            fill
                            unoptimized
                            className="object-contain"
                          />
                        </div>
                      ) : embedYoutube(ex.videoUrl) ? (
                        <div className="rounded-[10px] overflow-hidden aspect-video border border-borde-2 anim-aparecer">
                          <iframe
                            src={`${embedYoutube(ex.videoUrl)}?rel=0`}
                            className="w-full h-full"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            title={`Vídeo: ${ex.nombre}`}
                          />
                        </div>
                      ) : (
                        <a
                          href={ex.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-acento text-[13px] underline underline-offset-2"
                        >
                          <Video size={14} /> Abrir vídeo del ejercicio
                        </a>
                      )}
                    </div>
                  )}

                  {/* Solo la serie activa (la próxima pendiente, o la que se
                   * haya tocado a mano) lleva controles completos; el resto
                   * son una línea compacta de solo lectura — la rejilla
                   * entera se lee de un vistazo sin mover apenas los ojos. */}
                  <div className="flex flex-col gap-1">
                    {ex.series.map((s, si) => (
                      <FilaSerie
                        key={si}
                        serie={s}
                        activa={indiceActivo(ex) === si}
                        kgSugerido={kgSugeridoDe(ex, si)}
                        onEnfocar={() => setActivaManual((prev) => ({ ...prev, [ex.rutinaEjercicioId]: si }))}
                        onCompletar={() => alternarCompletada(ei, si)}
                        onCambiarKg={(v) => parchearSerie(ei, si, { kg: v })}
                        onCambiarReps={(v) => parchearSerie(ei, si, { reps: v })}
                        onCambiarRir={(v) => parchearSerie(ei, si, { rir: v })}
                        onQuitar={() => quitarSerie(ei, si)}
                      />
                    ))}
                  </div>
                  {/* Fila "+" — discretísima, extensión natural de la lista de
                   * series en vez de un botón de texto que reclama espacio
                   * propio. Al tocarla, la nueva serie ya sale editable
                   * (se convierte en la fila activa automáticamente). */}
                  <button
                    type="button"
                    className="w-full flex items-center justify-center py-1.5 mt-0.5 text-atenuado/70 hover:text-acento hover:bg-campo/60 rounded-[8px] transition-colors anim-pulsable"
                    onClick={() => agregarSerie(ei)}
                    aria-label="Añadir serie"
                  >
                    <Plus size={14} strokeWidth={2.5} />
                  </button>
                </div>
              );
            })}
          </section>
        );
      })}

      {bancoPara !== null && (
        <HojaAgujero
          grados={bancoPara}
          nombreGimnasio={gymActual?.nombre ?? null}
          actual={agujeroDe(gymActual, bancoPara)}
          onCerrar={() => setBancoPara(null)}
          onGuardar={(n) => void guardarAgujero(bancoPara, n)}
        />
      )}

      {historialPara !== null && ejercicios[historialPara] && (
        <HojaHistorialEjercicio
          ejercicio={ejercicios[historialPara]}
          onCerrar={() => setHistorialPara(null)}
        />
      )}

      {videoTecnicaPara !== null && ejercicios[videoTecnicaPara] && (
        <HojaTecnicaVideo
          clienteId={clienteId}
          ejercicio={ejercicios[videoTecnicaPara]}
          onCerrar={() => setVideoTecnicaPara(null)}
        />
      )}

      {coachPara !== null && ejercicios[coachPara] && (
        <HojaCoachEntreno
          ejercicio={ejercicios[coachPara]}
          onCambiar={(alt) => {
            cambiarEjercicio(coachPara, alt);
            setCoachPara(null);
          }}
          onCerrar={() => setCoachPara(null)}
        />
      )}

      {masPara !== null && ejercicios[masPara.ei] && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-50 flex items-end justify-center anim-fondo-aparece"
          onClick={() => setMasPara(null)}
        >
          <div
            className="w-full max-w-[480px] bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] pb-7 anim-hoja-sube"
            role="dialog"
            aria-modal="true"
            aria-label={`Más opciones de ${ejercicios[masPara.ei].nombre}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center gap-3 mb-2">
              <div className="titulo-seccion !mb-0 break-words min-w-0">{ejercicios[masPara.ei].nombre}</div>
              <button className="ghost shrink-0" onClick={() => setMasPara(null)}>
                Cerrar
              </button>
            </div>
            {(
              [
                !nombreCliente && {
                  Icono: Camera,
                  texto: "Mándame tu técnica",
                  color: "text-acento",
                  accion: () => setVideoTecnicaPara(masPara.ei),
                },
                conIA && !nombreCliente && {
                  Icono: Sparkles,
                  texto: "Pregúntame",
                  color: "text-morado",
                  accion: () => setCoachPara(masPara.ei),
                },
                masPara.conTecnica && {
                  Icono: FileText,
                  texto: "Ver la técnica",
                  color: "text-texto-2",
                  accion: () =>
                    setTecnicaAbierta((prev) => ({ ...prev, [ejercicios[masPara.ei].rutinaEjercicioId]: true })),
                },
                {
                  Icono: Scale,
                  texto: "Calculadora de discos",
                  color: "text-texto-2",
                  accion: () => setCalculadoraPara(masPara.ei),
                },
              ].filter(Boolean) as { Icono: typeof Scale; texto: string; color: string; accion: () => void }[]
            ).map(({ Icono, texto, color, accion }) => (
              <button
                key={texto}
                type="button"
                className="w-full flex items-center gap-3 py-3 border-t border-borde first:border-t-0 text-left text-[14.5px] font-semibold cursor-pointer"
                onClick={() => {
                  setMasPara(null);
                  accion();
                }}
              >
                <Icono size={18} className={`${color} shrink-0`} />
                {texto}
              </button>
            ))}
          </div>
        </div>
      )}

      {notaPara !== null && ejercicios[notaPara]?.ejercicioId && (
        <HojaNotaEjercicio
          clienteId={clienteId}
          ejercicio={ejercicios[notaPara]}
          nota={notaDe(ejercicios[notaPara]) ?? ""}
          fija={notaEsFija(ejercicios[notaPara])}
          onGuardada={(nota) => {
            setNotasEditadas((prev) => ({ ...prev, [ejercicios[notaPara].ejercicioId!]: nota }));
            setNotaPara(null);
          }}
          onCerrar={() => setNotaPara(null)}
        />
      )}

      {cambioPara !== null && ejercicios[cambioPara] && (
        <HojaCambiarEjercicio
          ejercicio={ejercicios[cambioPara]}
          nombreOriginal={ejercicios[cambioPara].sustituto?.nombreOriginal ?? null}
          onElegir={(alt) => cambiarEjercicio(cambioPara, alt)}
          onCerrar={() => setCambioPara(null)}
        />
      )}

      {calculadoraPara !== null && (
        <CalculadoraDiscos
          pesoInicial={
            ejercicios[calculadoraPara].series.find((s) => s.kg.trim() !== "")
              ?.kg ??
            ejercicios[calculadoraPara].series.find(
              (s) => s.kgPrescrito.trim() !== ""
            )?.kgPrescrito ??
            ""
          }
          onCerrar={() => setCalculadoraPara(null)}
        />
      )}

      {ejercicios.length > 0 &&
        (todoCompleto ? (
          <button className="cta anim-pop anim-pulsable" onClick={irAlFinal}>
            Terminar sesión ✓
          </button>
        ) : (
          <button className="ghost w-full" onClick={irAlFinal}>
            Terminar antes de tiempo
          </button>
        ))}

      {hojaSalir && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-40 flex items-end justify-center anim-fondo-aparece"
          onClick={() => setHojaSalir(false)}
        >
          <div
            className="w-full max-w-[480px] bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] anim-hoja-sube"
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 18px)" }}
            role="dialog"
            aria-label="Salir del entreno"
          >
            <div className="font-bold text-[17px] mb-0.5">¿Qué hacemos con este entreno?</div>
            <div className="text-atenuado text-[13px] mb-3">
              Llevas {ejercicios.filter((e) => e.series.length > 0 && e.series.every((x) => x.completada)).length} de{" "}
              {ejercicios.length} ejercicios ({completadas} {completadas === 1 ? "serie" : "series"}).
            </div>
            {(
              [
                {
                  titulo: "Seguir luego",
                  texto: nombreCliente
                    ? "Se queda guardado tal cual: vas a donde necesites del panel y vuelves con el aviso «Presencial en curso» de arriba."
                    : "Se queda guardado tal cual y lo retomas desde Inicio cuando quieras.",
                  clase: "border-acento bg-acento/10 text-acento",
                  accion: () => router.push(volverA),
                },
                {
                  titulo: "Terminar y guardar lo hecho",
                  texto: `Cuenta como entreno con las ${completadas} ${completadas === 1 ? "serie" : "series"} que has hecho.`,
                  clase: "border-borde-2 bg-campo",
                  accion: () => {
                    setHojaSalir(false);
                    irAlFinal();
                  },
                },
                {
                  titulo: "Salir sin guardar",
                  texto: "Se borra lo de hoy.",
                  clase: "border-borde-2 bg-campo text-peligro",
                  accion: () => {
                    borrarAutosave(clienteId, diaId);
                    router.push(volverA);
                  },
                },
              ] as const
            ).map((o) => (
              <button
                key={o.titulo}
                type="button"
                onClick={o.accion}
                className={`w-full text-left rounded-[14px] border px-3.5 py-2.5 mb-2 min-h-[56px] anim-pulsable ${o.clase}`}
              >
                <span className="block font-bold text-[15px]">{o.titulo}</span>
                <span className="block text-atenuado text-[12.5px] leading-snug mt-0.5">{o.texto}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Aviso de récord — se retira solo */}
      {prToast && (
        <div
          className="fixed left-1/2 -translate-x-1/2 top-[76px] md:top-4 z-40 anim-caer px-3"
          style={{ width: "100%", maxWidth: 480 }}
        >
          <div className="tarjeta tarjeta-dorado anim-destello !mb-0 !py-2.5 flex items-center gap-2.5">
            <Trophy size={18} className="text-dorado shrink-0" />
            <div className="flex-1 min-w-0 text-[13px]">
              <b>¡Nuevo récord!</b> {prToast.nombre} ·{" "}
              <span className="cifra-record text-dorado text-[16px]">{String(prToast.kg).replace(".", ",")} kg</span>
            </div>
          </div>
        </div>
      )}

      {/* Temporizador de descanso — barra fija sobre la navegación */}
      {descanso && (
        <BarraDescanso
          restante={restante}
          total={descanso.total}
          onAjustar={ajustarDescanso}
          onSaltar={saltarDescanso}
        />
      )}
    </>
  );
}

/** Antes de empezar: el día completo o su versión exprés, con lo que
 * se queda y lo que sale para que no haya sorpresas. */
/** Corregir la duración en la pantalla final: −/+ de 5 en 5 y botones
 * rápidos. Las kcal estimadas se recalculan solas con la duración. */
function EditorDuracion({
  minutos,
  onMinutos,
  minutosUltimaSerie,
  relojSeg,
  onReloj,
}: {
  minutos: number;
  onMinutos: (m: number) => void;
  minutosUltimaSerie: number | null;
  relojSeg: number;
  onReloj: () => void;
}) {
  const relojMin = Math.round(relojSeg / 60);
  return (
    <section className="tarjeta !p-3.5 mt-3 anim-aparecer">
      <div className="flex items-center gap-2 mb-1">
        <Pencil size={14} className="text-acento shrink-0" />
        <div className="font-bold text-[14px] flex-1">Corregir duración</div>
      </div>
      <div className="text-atenuado text-[12.5px] mb-3">
        ¿Se quedó el reloj corriendo? Ajusta lo entrenado de verdad.
      </div>
      <div className="flex items-center justify-center gap-4 mb-3">
        <button
          type="button"
          className="mini !w-11 !h-11"
          onClick={() => onMinutos(Math.max(1, minutos - 5))}
          aria-label="5 minutos menos"
        >
          <Minus size={18} />
        </button>
        <div className="text-center min-w-[110px]">
          <div className="num-grande !text-[30px] tabular-nums">{minutos}</div>
          <div className="texto-secundario">minutos</div>
        </div>
        <button
          type="button"
          className="mini !w-11 !h-11"
          onClick={() => onMinutos(Math.min(300, minutos + 5))}
          aria-label="5 minutos más"
        >
          <Plus size={18} />
        </button>
      </div>
      <div className="flex flex-wrap justify-center gap-1.5 mb-2">
        {[45, 60, 75, 90].map((m) => (
          <button
            key={m}
            type="button"
            className={`chip ${minutos === m ? "!text-acento !border-acento/60" : ""}`}
            onClick={() => onMinutos(m)}
          >
            {m} min
          </button>
        ))}
        {minutosUltimaSerie !== null && minutosUltimaSerie < relojMin && (
          <button
            type="button"
            className={`chip ${minutos === minutosUltimaSerie ? "!text-acento !border-acento/60" : ""}`}
            onClick={() => onMinutos(minutosUltimaSerie)}
          >
            Hasta la última serie ({minutosUltimaSerie})
          </button>
        )}
      </div>
      {relojMin !== minutos && (
        <div className="text-center">
          <button type="button" className="text-atenuado text-[11.5px] underline underline-offset-2 cursor-pointer" onClick={onReloj}>
            El reloj marca {fmtDuracion(relojSeg)}: usar ese
          </button>
        </div>
      )}
    </section>
  );
}

function SelectorExpres({
  ejercicios,
  expres,
  onCambiar,
}: {
  ejercicios: EjercicioSesion[];
  expres: boolean;
  onCambiar: (v: boolean) => void;
}) {
  const { cambios } = versionExpres(ejercicios);
  const totalCompleto = cambios.reduce((a, c) => a + c.antes, 0);
  const totalExpres = cambios.reduce((a, c) => a + c.despues, 0);
  const opcion = (activa: boolean) =>
    `rounded-[12px] border px-3 py-2.5 text-left cursor-pointer anim-pulsable ${
      activa ? "border-acento bg-acento/10" : "border-borde-2 bg-campo"
    }`;
  return (
    <section className="tarjeta">
      <div className="titulo-tarjeta">¿CUÁNTO TIEMPO TIENES?</div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={opcion(!expres)} onClick={() => onCambiar(false)}>
          <div className="font-bold text-[14px]">Completo</div>
          <div className="text-atenuado text-[12px]">{duracionEstimada(totalCompleto)}</div>
        </button>
        <button type="button" className={opcion(expres)} onClick={() => onCambiar(true)}>
          <div className={`font-bold text-[14px] flex items-center gap-1.5 ${expres ? "text-acento" : ""}`}>
            <Zap size={14} /> Exprés
          </div>
          <div className="text-atenuado text-[12px]">{duracionEstimada(totalExpres)}</div>
        </button>
      </div>
      {expres && (
        <div className="mt-3 anim-aparecer">
          {cambios.map((c, i) => (
            <div
              key={i}
              className={`flex items-center gap-2.5 py-2 border-b border-borde last:border-0 ${
                c.fuera ? "opacity-45" : ""
              }`}
            >
              {c.fuera ? (
                <span className="w-[15px] shrink-0 text-atenuado text-center">–</span>
              ) : (
                <Check size={15} className="text-acento shrink-0" strokeWidth={3} />
              )}
              <span className={`flex-1 min-w-0 text-[14px] break-words ${c.fuera ? "line-through" : ""}`}>
                {c.nombre}
              </span>
              <span className="text-atenuado text-[12.5px] shrink-0">
                {c.fuera
                  ? "fuera hoy"
                  : c.despues < c.antes
                    ? `${c.despues} de ${c.antes} series`
                    : `${c.despues} ${c.despues === 1 ? "serie" : "series"}`}
              </span>
            </div>
          ))}
          <div className="text-atenuado text-[12px] mt-2.5 leading-snug">
            Se quedan los primeros ejercicios, los calentamientos solo en el primero y una serie
            menos en los accesorios. Tu entrenador verá que lo hiciste en exprés.
          </div>
        </div>
      )}
    </section>
  );
}

/** "¿Máquina ocupada?": cambiar el ejercicio por otro solo por hoy. */
function HojaCambiarEjercicio({
  ejercicio,
  nombreOriginal,
  onElegir,
  onCerrar,
}: {
  ejercicio: EjercicioSesion;
  nombreOriginal: string | null;
  onElegir: (alt: AlternativaSesion | "original") => void;
  onCerrar: () => void;
}) {
  const lista = (ejercicio.alternativas ?? []).filter((a) => a.id !== ejercicio.sustituto?.id);
  const aprobadas = lista.filter((a) => a.aprobada);
  const otras = lista.filter((a) => !a.aprobada);
  const fila = (a: AlternativaSesion) => (
    <button
      key={a.id}
      type="button"
      className="w-full flex items-center gap-3 py-2.5 border-b border-borde last:border-0 text-left cursor-pointer anim-pulsable"
      onClick={() => onElegir(a)}
    >
      <AvatarEjercicio videoUrl={a.videoUrl} tamano={36} />
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-[14px] leading-tight break-words">{a.nombre}</div>
        <div className="text-atenuado text-[12px]">
          {a.material ? `${a.material} · ` : ""}mismas series y reps
        </div>
      </div>
      <ChevronRight size={16} className="text-atenuado shrink-0" />
    </button>
  );
  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-50 flex items-end justify-center anim-fondo-aparece"
      onClick={onCerrar}
    >
      <div
        className="w-full max-w-[480px] max-h-[86vh] bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] overflow-y-auto anim-hoja-sube"
        role="dialog"
        aria-modal="true"
        aria-label="Cambiar ejercicio"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-1">
          <div className="titulo-seccion !mb-0">¿Máquina ocupada?</div>
          <button className="ghost shrink-0" onClick={onCerrar}>
            Cerrar
          </button>
        </div>
        <div className="text-atenuado text-[12.5px] mb-3">
          Cambia <b className="text-texto-2">{ejercicio.nombre}</b> por otro del mismo músculo, solo
          por hoy. Tu rutina no cambia.
        </div>
        {nombreOriginal && (
          <button
            type="button"
            className="ghost w-full mb-3 flex items-center justify-center gap-2"
            onClick={() => onElegir("original")}
          >
            <Repeat size={14} /> Volver a {nombreOriginal}
          </button>
        )}
        {aprobadas.length > 0 && (
          <>
            <div className="titulo-tarjeta">LAS QUE HA ELEGIDO TU ENTRENADOR</div>
            <div className="superficie px-3 mb-3">{aprobadas.map(fila)}</div>
          </>
        )}
        {otras.length > 0 && (
          <>
            <div className="titulo-tarjeta">OTRAS DE {ejercicio.grupo.toUpperCase()}</div>
            <div className="superficie px-3">{otras.map(fila)}</div>
          </>
        )}
        {lista.length === 0 && (
          <div className="text-atenuado text-[13px] text-center py-4">
            No hay otros ejercicios de este músculo en la biblioteca.
          </div>
        )}
      </div>
    </div>
  );
}

/** Las últimas veces de un ejercicio: su mejor marca, cómo ha ido
 * subiendo y cada sesión serie a serie. */
function HojaHistorialEjercicio({
  ejercicio,
  onCerrar,
}: {
  ejercicio: EjercicioSesion;
  onCerrar: () => void;
}) {
  const veces = ejercicio.historial ?? [];
  const cronologico = veces.slice().reverse();
  const marcas = cronologico.map((v) => v.mejorKg).filter((k): k is number => k !== null);
  const mejor = marcas.length ? Math.max(...marcas) : null;
  const subida = marcas.length >= 2 ? marcas[marcas.length - 1] - marcas[0] : 0;
  const kg = (n: number) => String(n).replace(".", ",");

  /* Gráfica mínima: un punto por sesión con peso */
  const W = 300;
  const H = 70;
  const min = marcas.length ? Math.min(...marcas) : 0;
  const max = marcas.length ? Math.max(...marcas) : 1;
  const puntos = marcas.map((m, i) => [
    marcas.length === 1 ? W / 2 : 10 + (i * (W - 20)) / (marcas.length - 1),
    max === min ? H / 2 : H - 8 - ((m - min) / (max - min)) * (H - 16),
  ]);

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-50 flex items-end justify-center anim-fondo-aparece"
      onClick={onCerrar}
    >
      <div
        className="w-full max-w-[480px] max-h-[86vh] bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] pb-7 overflow-y-auto anim-hoja-sube"
        role="dialog"
        aria-modal="true"
        aria-label={`Historial de ${ejercicio.nombre}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center gap-3 mb-1">
          <div className="titulo-seccion !mb-0 break-words min-w-0">{ejercicio.nombre}</div>
          <button className="ghost shrink-0" onClick={onCerrar}>
            Cerrar
          </button>
        </div>
        {mejor !== null && (
          <div className="flex items-baseline gap-2 flex-wrap mb-2">
            <span className="num-grande !text-[30px] text-acento">{kg(mejor)} kg</span>
            <span className="text-atenuado text-[13px]">
              tu mejor marca en estas sesiones
              {subida > 0 ? ` · +${kg(subida)} kg` : ""}
            </span>
          </div>
        )}
        {puntos.length >= 2 && (
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full mb-3" aria-hidden="true">
            <polyline
              fill="none"
              stroke="var(--color-acento)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              points={puntos.map(([x, y]) => `${x},${y}`).join(" ")}
            />
            {puntos.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r="3.5" fill="var(--color-acento)" />
            ))}
          </svg>
        )}
        {veces.map((v, i) => (
          <div key={i} className="flex items-start gap-3 py-2.5 border-b border-borde last:border-0">
            <span className="text-atenuado text-[12.5px] w-[82px] shrink-0 leading-tight pt-0.5">
              <span className="block first-letter:uppercase">{v.fecha}</span>
              <span className="text-[11px]">{v.cuando}</span>
            </span>
            <span className="flex-1 min-w-0 text-[13px] text-texto-2 tabular-nums leading-snug break-words">
              {v.items.map((it) => it.texto).join(" · ")}
            </span>
            {v.mejorKg !== null && <span className="num-grande !text-[16px] shrink-0">{kg(v.mejorKg)}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Nota propia del cliente para un ejercicio: se guarda para siempre y
 * sale cada vez que lo haga. Vacía = se borra. */
function HojaNotaEjercicio({
  clienteId,
  ejercicio,
  nota,
  fija: fijaInicial,
  onGuardada,
  onCerrar,
}: {
  clienteId: string;
  ejercicio: EjercicioSesion;
  nota: string;
  fija: boolean;
  onGuardada: (nota: { texto: string; fija: boolean } | null) => void;
  onCerrar: () => void;
}) {
  const [texto, setTexto] = useState(nota);
  const [fija, setFija] = useState(fijaInicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function guardar() {
    const limpio = texto.trim().slice(0, 200);
    setGuardando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const fila = {
      cliente_id: clienteId,
      ejercicio_id: ejercicio.ejercicioId!,
      texto: limpio,
      actualizada_en: new Date().toISOString(),
    };
    let { error } = limpio
      ? await supabase.from("notas_ejercicio").upsert({ ...fila, fija })
      : await supabase
          .from("notas_ejercicio")
          .delete()
          .eq("cliente_id", clienteId)
          .eq("ejercicio_id", ejercicio.ejercicioId!);
    /* Sin la columna "fija" (SQL aún sin pegar): se guarda como antes */
    if (error && limpio && (error.code === "PGRST204" || error.code === "42703")) {
      ({ error } = await supabase.from("notas_ejercicio").upsert(fila));
    }
    setGuardando(false);
    if (error) {
      setError("No se pudo guardar. Inténtalo de nuevo.");
      return;
    }
    onGuardada(limpio ? { texto: limpio, fija } : null);
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-50 flex items-end justify-center anim-fondo-aparece"
      onClick={onCerrar}
    >
      <div
        className="w-full max-w-[480px] bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] pb-7 anim-hoja-sube"
        role="dialog"
        aria-modal="true"
        aria-label={`Tu nota de ${ejercicio.nombre}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center gap-3 mb-1">
          <div className="titulo-seccion !mb-0 break-words min-w-0">Tu nota</div>
          <button className="ghost shrink-0" onClick={onCerrar}>
            Cerrar
          </button>
        </div>
        <div className="text-atenuado text-[12.5px] mb-3 break-words">
          {fija
            ? `Te saldrá cada vez que hagas ${ejercicio.nombre}.`
            : `Te saldrá la próxima vez que hagas ${ejercicio.nombre} y luego se borra sola.`}
        </div>
        <textarea
          className="w-full bg-campo border border-borde-2 focus:border-dorado outline-none rounded-[10px] text-white p-2.5 px-3 text-[14px] resize-none font-cuerpo mb-3"
          rows={3}
          maxLength={200}
          placeholder="Respaldo en el 4 · agarre neutro · la de la izquierda va más dura…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          autoFocus
        />
        <div className="flex items-center justify-between gap-3 mb-3">
          <span className="text-[13.5px] min-w-0">Que se quede siempre</span>
          <Switch checked={fija} onChange={setFija} label="Que la nota se quede siempre" />
        </div>
        {error && <div className="text-peligro text-[13px] mb-2">{error}</div>}
        <button className="cta !mb-0" onClick={guardar} disabled={guardando}>
          {guardando ? "Guardando…" : texto.trim() ? "Guardar nota" : nota ? "Borrar nota" : "Guardar nota"}
        </button>
      </div>
    </div>
  );
}
