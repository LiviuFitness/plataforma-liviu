import type { Ejercicio } from "@/lib/tipos";

/**
 * Liviu no repite ejercicios de un mesociclo a otro: para cada ejercicio
 * del mesociclo que termina se propone otro del mismo grupo muscular de
 * la biblioteca. Se prefiere, por este orden:
 *  · la misma raíz de movimiento ("Press de banca…", "Flexiones de
 *    rodillas…"), y si no, al menos la misma primera palabra;
 *  · que tenga vídeo o gif;
 *  · el mismo material que el de antes (si está apuntado), para que
 *    encaje con su gimnasio;
 *  · el que más se parezca en el nombre.
 * Nunca uno que ya esté en la rutina, que ya se haya propuesto para otro
 * ejercicio o que el cliente tenga excluido.
 */

const VACIAS = new Set(["de", "del", "con", "en", "desde", "el", "la", "los", "las", "a", "al", "y", "o", "un", "una"]);

export function palabras(nombre: string): string[] {
  return nombre
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9º\- ]/g, " ")
    .split(/\s+/)
    .filter((p) => p && !VACIAS.has(p))
    /* "tumbada" y "tumbado" son el mismo ejercicio */
    .map((p) => p.replace(/ada$/, "ado").replace(/adas$/, "ados"));
}

/** El mismo ejercicio escrito de otra forma (en femenino, con otro orden…) */
const firma = (nombre: string) => palabras(nombre).slice().sort().join(" ");

/** "Press de banca inclinado 30º…" → "press banca" */
export function raiz(nombre: string): string {
  return palabras(nombre).slice(0, 2).join(" ");
}

const mismoGrupo = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function puntuar(original: Ejercicio, c: Ejercicio): number {
  const po = palabras(original.nombre);
  const pc = palabras(c.nombre);
  let p = 0;
  if (raiz(c.nombre) === raiz(original.nombre)) p += 6;
  else if (pc[0] && pc[0] === po[0]) p += 3;
  if (c.video_url) p += 2;
  if (original.material && c.material && original.material.toLowerCase() === c.material.toLowerCase()) p += 1;
  const comunes = pc.filter((x) => po.includes(x)).length;
  p += Math.min(comunes, 5) * 0.3;
  /* "Lo mismo + un añadido" ("…con banda de resistencia") no es otro
   * ejercicio: va detrás de cualquier variante de verdad */
  if (po.every((x) => pc.includes(x))) p -= 5;
  return p;
}

/** ¿Se parece lo bastante para proponerlo solo? (misma raíz o al menos el
 * mismo movimiento): "Saltos al cajón" no se cambia por una prensa. */
function parecido(original: Ejercicio, c: Ejercicio): boolean {
  const po = palabras(original.nombre);
  const pc = palabras(c.nombre);
  return !!pc[0] && pc[0] === po[0];
}

/** Candidatos para cambiar `original`, del mejor al peor */
export function candidatos(
  original: Ejercicio,
  biblioteca: Ejercicio[],
  prohibidos: Set<string>
): Ejercicio[] {
  /* Tampoco valen las variantes escritas de otra forma de lo prohibido */
  const firmas = new Set([original, ...biblioteca.filter((e) => prohibidos.has(e.id))].map((e) => firma(e.nombre)));
  return biblioteca
    .filter(
      (c) =>
        c.id !== original.id &&
        !prohibidos.has(c.id) &&
        !firmas.has(firma(c.nombre)) &&
        mismoGrupo(c.grupo_muscular, original.grupo_muscular)
    )
    .map((c) => ({ c, p: puntuar(original, c) }))
    .sort((a, b) => b.p - a.p || a.c.nombre.localeCompare(b.c.nombre, "es"))
    .map((x) => x.c);
}

/**
 * Una alternativa para cada ejercicio (clave → ejercicio de origen), sin
 * repetir ninguna. Devuelve clave → id de la alternativa (o null si en
 * la biblioteca no hay ninguna parecida del mismo grupo).
 */
export function proponerAlternativas(
  ejercicios: { clave: string; ejercicio: Ejercicio }[],
  biblioteca: Ejercicio[],
  excluidos: Iterable<string>
): Map<string, string | null> {
  const prohibidos = new Set<string>([...excluidos, ...ejercicios.map((e) => e.ejercicio.id)]);
  const res = new Map<string, string | null>();
  for (const { clave, ejercicio } of ejercicios) {
    const primero = candidatos(ejercicio, biblioteca, prohibidos)[0] ?? null;
    const mejor = primero && parecido(ejercicio, primero) ? primero : null;
    res.set(clave, mejor?.id ?? null);
    if (mejor) prohibidos.add(mejor.id);
  }
  return res;
}
