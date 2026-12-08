/**
 * Mensajes guardados (WhatsApp): plantillas con huecos que se rellenan
 * con lo de cada cliente. Las cuatro con `clave` las elige la app sola
 * según cómo va el cliente; el entrenador puede añadir más sin clave.
 */

export type ClaveMensaje = "bienvenida" | "renovacion" | "no_apunta" | "fin_meso";

export interface MensajeGuardado {
  id: string;
  clave: ClaveMensaje | null;
  titulo: string;
  texto: string;
  orden: number;
}

/** Cuándo te sale cada una (para la hoja y para Ajustes). */
export const CUANDO_SALE: Record<ClaveMensaje, string> = {
  bienvenida: "Sus primeros 14 días",
  renovacion: "7 días antes de renovar",
  no_apunta: "5 días o más sin apuntar",
  fin_meso: "Última semana del meso",
};

/** Las de partida: se usan mientras la tabla no exista o esté vacía. */
export const MENSAJES_BASE: MensajeGuardado[] = [
  {
    id: "base-bienvenida",
    clave: "bienvenida",
    titulo: "Bienvenida",
    texto:
      "¡Hola {nombre}, ya estás dentro de LIVIU! 🙌 Ya tienes en la app tu rutina y tu dieta: échale un ojo y apunta tu primer entreno. Cualquier duda, me escribes 💪",
    orden: 0,
  },
  {
    id: "base-renovacion",
    clave: "renovacion",
    titulo: "Renovación",
    texto:
      "Hola {nombre}, te recuerdo que el {fecha de renovación} renuevas tu plan {plan} 📅. Si seguimos igual, no tienes que hacer nada; si quieres cambiar algo, dímelo antes 🙌",
    orden: 1,
  },
  {
    id: "base-no_apunta",
    clave: "no_apunta",
    titulo: "No apunta",
    texto:
      "Hola {nombre}, ¿todo bien? Llevas {días sin apuntar} días sin apuntar entreno en la app. Si te cuesta encajarlo o hay que ajustar algo, dímelo y lo cambiamos 💪",
    orden: 2,
  },
  {
    id: "base-fin_meso",
    clave: "fin_meso",
    titulo: "Fin de meso",
    texto:
      "{nombre}, estás en la semana {semana} de {total} del {meso}: ¡ya casi lo tienes! 🔥 Te voy preparando el siguiente. ¿Cómo te has notado? ¿Algún ejercicio que quieras cambiar?",
    orden: 3,
  },
];

/** Lo que se sabe del cliente para rellenar los huecos. */
export interface DatosMensaje {
  nombre: string;
  /** Días desde su último entreno; null = nunca ha apuntado */
  diasSinApuntar: number | null;
  /** Días desde que se le dio de alta */
  diasDeAlta: number;
  meso: string | null;
  semana: number | null;
  total: number | null;
  plan: string | null;
  /** "martes 5 de enero" */
  fechaRenovacion: string | null;
  /** Días que faltan para renovar */
  renuevaEn: number | null;
}

/** Huecos que se pueden escribir en un mensaje, y de dónde sale cada uno. */
export const HUECOS: { hueco: string; valor: (d: DatosMensaje) => string | number | null }[] = [
  { hueco: "nombre", valor: (d) => d.nombre.split(" ")[0] },
  { hueco: "días sin apuntar", valor: (d) => d.diasSinApuntar },
  { hueco: "meso", valor: (d) => d.meso },
  { hueco: "semana", valor: (d) => d.semana },
  { hueco: "total", valor: (d) => d.total },
  { hueco: "fecha de renovación", valor: (d) => d.fechaRenovacion },
  { hueco: "plan", valor: (d) => d.plan },
];

const normal = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
const PORHUECO = new Map(HUECOS.map((h) => [normal(h.hueco), h]));

/** Trozos del mensaje ya rellenado: texto normal, hueco rellenado o hueco que falta. */
export type Trozo = { tipo: "texto" | "dato" | "falta"; texto: string };

export function rellenar(plantilla: string, d: DatosMensaje): { trozos: Trozo[]; texto: string; faltan: string[] } {
  const trozos: Trozo[] = [];
  const faltan: string[] = [];
  let ultimo = 0;
  for (const m of plantilla.matchAll(/\{([^{}]+)\}/g)) {
    const h = PORHUECO.get(normal(m[1]));
    if (!h) continue; // llaves que no son huecos: se dejan tal cual
    if (m.index! > ultimo) trozos.push({ tipo: "texto", texto: plantilla.slice(ultimo, m.index) });
    const v = h.valor(d);
    if (v === null || v === "") {
      faltan.push(h.hueco);
      trozos.push({ tipo: "falta", texto: `{${h.hueco}}` });
    } else trozos.push({ tipo: "dato", texto: String(v) });
    ultimo = m.index! + m[0].length;
  }
  if (ultimo < plantilla.length) trozos.push({ tipo: "texto", texto: plantilla.slice(ultimo) });
  return { trozos, texto: trozos.map((t) => t.texto).join(""), faltan };
}

/** El que le toca, por este orden: fin de meso, renovación, no apunta, bienvenida. */
export function mensajeQueToca(d: DatosMensaje): ClaveMensaje | null {
  if (d.semana !== null && d.total !== null && d.total >= 4 && d.semana >= d.total - 1) return "fin_meso";
  if (d.renuevaEn !== null && d.renuevaEn >= 0 && d.renuevaEn <= 7) return "renovacion";
  if (d.diasSinApuntar === null ? d.diasDeAlta >= 7 : d.diasSinApuntar >= 5) return "no_apunta";
  if (d.diasDeAlta <= 14) return "bienvenida";
  return null;
}

/** Junta lo guardado con las de partida: si falta alguna de las cuatro, va la de partida. */
export function unirConBase(filas: MensajeGuardado[] | null): MensajeGuardado[] {
  const lista = filas ?? [];
  const faltan = MENSAJES_BASE.filter((b) => !lista.some((f) => f.clave === b.clave));
  return [...lista, ...faltan].sort((a, b) => a.orden - b.orden);
}

/** "martes 5 de enero" */
export function fechaLarga(f: Date): string {
  return f.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
}
