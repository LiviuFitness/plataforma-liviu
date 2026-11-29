/** Gimnasios del cliente: dónde entrena y los agujeros de cada banco. */
export interface Gimnasio {
  id: string;
  nombre: string;
  /** Grados → agujero del banco: {"30": 3, "45": 4} */
  agujeros: Record<string, number>;
}

/**
 * Grados del banco que pide el ejercicio, sacados de su nombre
 * ("Press de banca inclinado 30º con mancuernas" → 30). La prensa y la
 * hack también llevan grados en el nombre, pero son de la máquina: ahí
 * no hay banco que ajustar.
 */
export function gradosBanco(nombre: string): number | null {
  const t = nombre.toLowerCase();
  if (t.includes("prensa") || t.includes("hack")) return null;
  const m = t.match(/(\d{1,2})\s*[º°]/);
  if (!m) return null;
  const g = Number(m[1]);
  return g > 0 && g < 90 ? g : null;
}

export function agujeroDe(gimnasio: Gimnasio | null | undefined, grados: number): number | null {
  const n = gimnasio?.agujeros?.[String(grados)];
  return typeof n === "number" ? n : null;
}

/** Normaliza lo que viene de la base (agujeros puede llegar como null) */
export function aGimnasio(fila: { id: string; nombre: string; agujeros: unknown }): Gimnasio {
  const a = (fila.agujeros && typeof fila.agujeros === "object" ? fila.agujeros : {}) as Record<string, unknown>;
  const agujeros: Record<string, number> = {};
  for (const [k, v] of Object.entries(a)) if (typeof v === "number") agujeros[k] = v;
  return { id: fila.id, nombre: fila.nombre, agujeros };
}
