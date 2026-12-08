/**
 * Días funcionales por tiempo: tabata / intervalos y circuito por
 * vueltas. El entrenador lo elige al montar el día (rutina_dias.intervalos)
 * y el cliente lo hace con un temporizador a pantalla completa. Al
 * terminar se guarda como una sesión normal, con lo hecho en
 * sesiones.intervalos.
 */

export type ModoIntervalos = "tabata" | "circuito";
export type Protocolo = "tabata" | "40-20" | "30-30" | "emom" | "medida";

export interface Intervalos {
  modo: ModoIntervalos;
  protocolo: Protocolo;
  /** Segundos de trabajo por ejercicio (en circuito, sin tiempo: 0) */
  trabajo: number;
  /** Segundos de descanso entre ejercicios */
  descanso: number;
  /** Vueltas al circuito */
  vueltas: number;
  /** Segundos de descanso entre vueltas */
  descanso_vueltas: number;
}

/** Un día de rutina que puede ir por tiempo. */
export interface ConIntervalos {
  intervalos?: Intervalos | null;
}

/** Lo que se guarda en la sesión al terminar. */
export interface IntervalosHechos extends Intervalos {
  vueltas_hechas: number;
}

export const PROTOCOLOS: { id: Protocolo; etiqueta: string; base: Omit<Intervalos, "modo" | "protocolo"> }[] = [
  { id: "tabata", etiqueta: "Tabata 20/10 × 8", base: { trabajo: 20, descanso: 10, vueltas: 8, descanso_vueltas: 60 } },
  { id: "40-20", etiqueta: "40/20 × 3 vueltas", base: { trabajo: 40, descanso: 20, vueltas: 3, descanso_vueltas: 60 } },
  { id: "30-30", etiqueta: "30/30 × 4", base: { trabajo: 30, descanso: 30, vueltas: 4, descanso_vueltas: 60 } },
  { id: "emom", etiqueta: "EMOM", base: { trabajo: 60, descanso: 0, vueltas: 3, descanso_vueltas: 0 } },
  { id: "medida", etiqueta: "A medida", base: { trabajo: 45, descanso: 15, vueltas: 3, descanso_vueltas: 60 } },
];

export const INTERVALOS_POR_DEFECTO: Intervalos = { modo: "tabata", protocolo: "40-20", ...PROTOCOLOS[1].base };
export const CIRCUITO_POR_DEFECTO: Intervalos = {
  modo: "circuito",
  protocolo: "medida",
  trabajo: 0,
  descanso: 0,
  vueltas: 3,
  descanso_vueltas: 90,
};

const num = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

/** Lee lo guardado en la base (o null si el día es de series normales). */
export function leerIntervalos(v: unknown): Intervalos | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const modo: ModoIntervalos | null = o.modo === "tabata" || o.modo === "circuito" ? o.modo : null;
  if (!modo) return null;
  const protocolo = PROTOCOLOS.some((p) => p.id === o.protocolo) ? (o.protocolo as Protocolo) : "medida";
  return {
    modo,
    protocolo,
    trabajo: modo === "circuito" ? 0 : num(o.trabajo, 5, 600, 40),
    descanso: modo === "circuito" ? 0 : num(o.descanso, 0, 600, 20),
    vueltas: num(o.vueltas, 1, 30, 3),
    descanso_vueltas: num(o.descanso_vueltas, 0, 900, 60),
  };
}

/** «1:30», «40 s», «2 min». */
export function textoSegundos(seg: number): string {
  if (seg < 60) return `${seg} s`;
  if (seg % 60 === 0) return `${seg / 60} min`;
  return `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")} min`;
}

/** Minutos aproximados del día con n ejercicios (sin calentamiento). */
export function minutosTotales(i: Intervalos, ejercicios: number): number | null {
  if (i.modo === "circuito" || ejercicios === 0) return null;
  const porVuelta = ejercicios * (i.trabajo + i.descanso) - i.descanso;
  const seg = i.vueltas * porVuelta + (i.vueltas - 1) * Math.max(i.descanso_vueltas, i.descanso);
  return Math.max(1, Math.round(seg / 60));
}

/** «Tabata 20/10», «Intervalos 40/20», «EMOM», «Circuito». */
export function nombreIntervalos(i: Intervalos): string {
  if (i.modo === "circuito") return "Circuito";
  if (i.protocolo === "emom") return "EMOM";
  if (i.protocolo === "tabata") return `Tabata ${i.trabajo}/${i.descanso}`;
  return `Intervalos ${i.trabajo}/${i.descanso}`;
}

/** «Tabata 20/10 · 8 vueltas completas» o «… · 2 de 3 vueltas». */
export function textoIntervalosHechos(i: IntervalosHechos): string {
  const v =
    i.vueltas_hechas >= i.vueltas
      ? `${i.vueltas} ${i.vueltas === 1 ? "vuelta completa" : "vueltas completas"}`
      : `${i.vueltas_hechas} de ${i.vueltas} vueltas`;
  return `${nombreIntervalos(i)} · ${v}`;
}
