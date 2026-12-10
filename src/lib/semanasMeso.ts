/* Todos los mesociclos duran 12 semanas, siempre. El total ya no sale de
 * la semana más alta cargada en rutina_dias: al importar el Excel no se
 * leían las hojas ocultas y había mesos con solo 8 semanas cargadas que
 * salían como «8 de 8». */

export const SEMANAS_MESO = 12;

/** Semanas del meso: 12 (o más, si alguno tuviera más cargadas). */
export function semanasDelMeso(semanasCargadas: number[]): number {
  return Math.max(SEMANAS_MESO, ...semanasCargadas);
}

export type FaltanSemanas = {
  /** Última semana cargada */
  ultima: number;
  /** Semanas del 1 al total que no tienen ningún día */
  faltan: number[];
  /** La semana en la que va no tiene días: no tiene qué entrenar */
  sinEntreno: boolean;
};

/**
 * Aviso de semanas sin cargar: salta cuando el cliente ya va por su
 * última semana cargada (o por una sin días) y al meso le faltan semanas
 * hasta la 12. Antes de llegar ahí no molesta.
 */
export function faltanSemanas(semanasCargadas: number[], semanaActual: number): FaltanSemanas | null {
  if (semanasCargadas.length === 0) return null;
  const cargadas = new Set(semanasCargadas);
  const total = semanasDelMeso(semanasCargadas);
  const faltan = Array.from({ length: total }, (_, i) => i + 1).filter((s) => !cargadas.has(s) && s >= semanaActual);
  if (faltan.length === 0) return null;
  const ultima = Math.max(...semanasCargadas);
  const sinEntreno = !cargadas.has(semanaActual);
  if (!sinEntreno && semanaActual < ultima && cargadas.has(semanaActual + 1)) return null;
  return { ultima, faltan, sinEntreno };
}

/** «9–12» · «9, 11 y 12» */
export function textoSemanas(s: number[]): string {
  if (s.length === 0) return "";
  const seguidas = s.every((x, i) => i === 0 || x === s[i - 1] + 1);
  if (seguidas && s.length > 2) return `${s[0]}–${s[s.length - 1]}`;
  return s.length === 1 ? String(s[0]) : `${s.slice(0, -1).join(", ")} y ${s[s.length - 1]}`;
}
