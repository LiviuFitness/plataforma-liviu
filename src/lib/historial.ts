/**
 * Historial del cliente (ficha › Historial): lo que venía del Excel y
 * no tenía sitio en la app — el REGISTRO SEMANAL entero, las revisiones
 * presenciales y los mesociclos anteriores.
 */

export interface RegistroSemanal {
  id: string;
  semana: string;
  numero: number | null;
  dieta: string | null;
  kcal: number | null;
  prot: number | null;
  carb: number | null;
  gras: number | null;
  fibra: number | null;
  objetivo_pct: number | null;
  perimetros: Record<string, number | string>;
  pliegues: Record<string, number | string>;
  grasa_pct: number | null;
  imc: number | null;
  cardio: Record<string, number | string>;
  rpe: (number | null)[];
  prs: (number | null)[];
  ejercicio: Record<string, number | string>;
  alimentacion: Record<string, number | string>;
  psicologia: Record<string, number | string>;
  menstruacion: Record<string, number | string>;
  extra: Record<string, number | string>;
}

export interface RevisionPresencial {
  id: string;
  fecha: string;
  grasa_pct: number | null;
  musculo_pct: number | null;
  ombligo: number | null;
  cintura: number | null;
  brazo_der: number | null;
  brazo_izq: number | null;
  cuadriceps: number | null;
  gluteo: number | null;
  /** Solo en las tomas traídas de sus hojas antiguas de medidas (el formulario no lo pide). */
  pliegue_abdominal: number | null;
  notas: string | null;
}

export type CampoPresencial = Exclude<keyof RevisionPresencial, "id" | "fecha" | "notas">;

export const CAMPOS_TANITA: { clave: CampoPresencial; etiqueta: string }[] = [
  { clave: "grasa_pct", etiqueta: "% grasa corporal" },
  { clave: "musculo_pct", etiqueta: "% masa muscular" },
];
export const CAMPOS_PERIMETROS: { clave: CampoPresencial; etiqueta: string }[] = [
  { clave: "ombligo", etiqueta: "Ombligo" },
  { clave: "cintura", etiqueta: "Cintura" },
  { clave: "brazo_der", etiqueta: "Brazo der. contraído" },
  { clave: "brazo_izq", etiqueta: "Brazo izq. contraído" },
  { clave: "cuadriceps", etiqueta: "Cuádriceps" },
  { clave: "gluteo", etiqueta: "Glúteo" },
];
/** Medidas antiguas que el formulario no pide pero que se ven en el historial. */
export const CAMPOS_SOLO_HISTORIAL: { clave: CampoPresencial; etiqueta: string }[] = [
  { clave: "pliegue_abdominal", etiqueta: "Pliegue abdominal (mm)" },
];

/** Columnas del Excel (REGISTRO SEMANAL) que son la misma medida que la
 * revisión presencial: sirven de «Anterior» la primera vez. */
export const EQUIVALENTE_EXCEL: Partial<Record<CampoPresencial, string>> = {
  ombligo: "OMBLIGO",
  cintura: "CINTURA",
  brazo_der: "BRAZO DER FLEXIONADO",
  brazo_izq: "BRAZO IZQ FLEXIONADO",
  gluteo: "GLÚTEO",
};

/** Orden y nombre bonito de las medidas del Excel */
export const PERIMETROS_EXCEL: [string, string][] = [
  ["CUELLO", "Cuello"],
  ["CINTURA ESCAPULAR", "Cintura escapular"],
  ["PECHO", "Pecho"],
  ["BRAZO DER RELAJADO", "Brazo der. relajado"],
  ["BRAZO IZQ RELAJADO", "Brazo izq. relajado"],
  ["BRAZO DER FLEXIONADO", "Brazo der. flexionado"],
  ["BRAZO IZQ FLEXIONADO", "Brazo izq. flexionado"],
  ["CINTURA", "Cintura"],
  ["OMBLIGO", "Ombligo"],
  ["CADERA", "Cadera"],
  ["GLÚTEO", "Glúteo"],
  ["MUSLO DER", "Muslo der."],
  ["MUSLO IZQ", "Muslo izq."],
  ["PIERNA DER", "Pierna der."],
  ["PIERNA IZQ", "Pierna izq."],
];
export const PLIEGUES_EXCEL: [string, string][] = [
  ["TRICIPITAL", "Tricipital"],
  ["SUBESCAPULAR", "Subescapular"],
  ["SUPRAILIACO", "Suprailiaco"],
  ["ABDOMINAL", "Abdominal"],
  ["MUSLO", "Muslo"],
  ["PIERNA", "Pierna"],
];

export const numero = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/** Número a la española con punto de miles también en 4 cifras (3.096) */
export const coma = (n: number, d = 1) => {
  const [ent, dec] = Math.abs(n).toFixed(d).split(".");
  const conPuntos = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const decimales = (dec ?? "").replace(/0+$/, "");
  return `${n < 0 && (Number(ent) > 0 || decimales) ? "−" : ""}${conPuntos}${decimales ? "," + decimales : ""}`;
};

/** "+0,5" / "−2" / "0" */
export const dif = (n: number, d = 1) => {
  const r = Math.round(n * 10 ** d) / 10 ** d;
  if (r === 0) return "0";
  return `${r > 0 ? "+" : "−"}${coma(Math.abs(r), d)}`;
};

const aUTC = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(a, m - 1, d);
};
/** "2 nov" */
export const fechaCorta = (iso: string) =>
  new Date(aUTC(iso)).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
/** "Lunes 30 de noviembre" */
export const fechaLarga = (iso: string) => {
  const t = new Date(aUTC(iso)).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return t.charAt(0).toUpperCase() + t.slice(1).replace(",", "");
};
