/**
 * A qué microciclo (semana del mesociclo) pertenece cada sesión.
 *
 * Desde el 29-nov-2026 la rutina avanza sola de semana (trigger
 * `avanzar_microciclo`), y cada sesión cuelga de un día de SU semana:
 * ese número manda. Antes no avanzaba nadie y todas las sesiones se
 * guardaron en los días de la semana 1 (Daniela: 20 sesiones). Para
 * esas, se reparten en orden igual que hace ahora el avance: cada tantas
 * sesiones como días obligatorios, un microciclo más.
 */
export interface SesionParaMicro {
  id: string;
  fecha: string;
  /** Semana del día de la rutina en que se registró */
  semana: number;
  opcional: boolean;
}

export function asignarMicrociclos(sesiones: SesionParaMicro[], obligatorios: number): Map<string, number> {
  const res = new Map<string, number>();
  const porFecha = sesiones.slice().sort((a, b) => a.fecha.localeCompare(b.fecha));
  let enSemana1 = 0;
  let ultimo = 1;
  for (const s of porFecha) {
    let micro: number;
    if (s.semana > 1) micro = s.semana;
    else if (s.opcional) micro = ultimo;
    else {
      micro = obligatorios > 0 ? Math.floor(enSemana1 / obligatorios) + 1 : 1;
      enSemana1++;
    }
    res.set(s.id, micro);
    if (!s.opcional) ultimo = micro;
  }
  return res;
}

/** Fuerza estimada de una serie (Epley): para comparar 60×8 con 62,5×6 */
export function fuerzaEstimada(kg: number | null, reps: number | null): number | null {
  if (kg === null || !reps || reps < 1) return null;
  return kg * (1 + reps / 30);
}
