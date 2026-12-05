/**
 * Revisión semanal del cliente: las 14 preguntas fijas de su Google
 * Forms (escala 1-10, opciones, número o texto) y 2 «preguntas de la
 * semana» que van por turnos, como hacía el script de Forms.
 */

export type TipoPregunta = "escala" | "opciones" | "numero" | "texto";

export interface PreguntaSemanal {
  id: string;
  clave: string | null;
  texto: string;
  orden: number;
  activa: boolean;
  tipo: TipoPregunta;
  titulo_corto: string | null;
  bloque: string | null;
  ayuda: string | null;
  bajo: string | null;
  alto: string | null;
  opciones: string[] | null;
  rotativa: boolean;
  usada_en: string | null;
}

export const SELECT_PREGUNTA =
  "id, clave, texto, orden, activa, tipo, titulo_corto, bloque, ayuda, bajo, alto, opciones, rotativa, usada_en";

/** Bloques en el orden del formulario. Las rotativas van dentro de
 * «Tu espacio», entre «obstáculos» y «qué necesitas de mí». */
export const BLOQUES = ["Dieta", "Entreno", "Descanso", "Tu espacio"] as const;

/** Las preguntas tal cual las ve el cliente esta semana, en orden. */
export function preguntasDeLaSemana(todas: PreguntaSemanal[], rotativasIds: string[]): PreguntaSemanal[] {
  const fijas = todas.filter((p) => p.activa && !p.rotativa).sort((a, b) => a.orden - b.orden);
  const rot = rotativasIds
    .map((id) => todas.find((p) => p.id === id))
    .filter((p): p is PreguntaSemanal => !!p);
  const necesitas = fijas.find((p) => p.clave === "necesitas");
  const resto = fijas.filter((p) => p !== necesitas);
  return [...resto, ...rot.map((p) => ({ ...p, bloque: "Tu espacio" })), ...(necesitas ? [necesitas] : [])];
}

const DIA = 86_400_000;
const aUTC = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(a, m - 1, d);
};
export const sumarDias = (iso: string, dias: number) => new Date(aUTC(iso) + dias * DIA).toISOString().slice(0, 10);

/**
 * Qué rotativas salen las próximas semanas, simulando la misma regla
 * que la base de datos (las nunca usadas primero, luego las usadas hace
 * más tiempo; en empate, por orden). Devuelve id → sábado en que sale.
 */
export function calendarioRotativas(
  todas: PreguntaSemanal[],
  lunesActual: string,
  estaSemana: string[],
  semanas = 26
): Map<string, string> {
  const sale = new Map<string, string>();
  const usada = new Map(todas.filter((p) => p.rotativa).map((p) => [p.id, p.usada_en]));
  const sabado = sumarDias(lunesActual, 5);
  for (const id of estaSemana) {
    sale.set(id, sabado);
    usada.set(id, sabado);
  }
  const activas = todas.filter((p) => p.rotativa && p.activa);
  for (let k = 1; k <= semanas && activas.length > 0; k++) {
    const sab = sumarDias(sabado, 7 * k);
    const elegidas = activas
      .slice()
      .sort((a, b) => {
        const ua = usada.get(a.id) ?? "";
        const ub = usada.get(b.id) ?? "";
        return ua === ub ? a.orden - b.orden : ua < ub ? -1 : 1;
      })
      .slice(0, 2);
    for (const p of elegidas) {
      if (!sale.has(p.id)) sale.set(p.id, sab);
      usada.set(p.id, sab);
    }
    if (activas.every((p) => sale.has(p.id))) break;
  }
  return sale;
}

/** "12 dic" */
export const diaCorto = (iso: string) =>
  new Date(aUTC(iso)).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
