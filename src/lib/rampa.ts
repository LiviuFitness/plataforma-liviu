/**
 * Aproximación corta hasta el peso de la primera serie efectiva.
 *
 * La idea es llegar al peso de trabajo gastando lo mínimo: pocas series,
 * pocas repeticiones y cada vez más cerca. Con pesos ligeros no hace
 * falta nada; con pesos medios, dos saltos; con pesos altos, tres.
 * Se redondea a 2,5 kg (lo que se puede montar en casi cualquier barra
 * o polea) y no se repite un peso.
 */
export function rampaAproximacion(kgObjetivo: number | null): { kg: number; reps: number }[] {
  if (kgObjetivo === null || !Number.isFinite(kgObjetivo) || kgObjetivo < 30) return [];
  const pasos: [number, number][] =
    kgObjetivo < 60
      ? [
          [0.5, 8],
          [0.75, 3],
        ]
      : [
          [0.45, 8],
          [0.65, 4],
          [0.85, 1],
        ];
  const redondeo = (kg: number) => Math.max(2.5, Math.round(kg / 2.5) * 2.5);
  const salida: { kg: number; reps: number }[] = [];
  for (const [pct, reps] of pasos) {
    const kg = redondeo(kgObjetivo * pct);
    if (kg >= kgObjetivo) break;
    if (salida.some((s) => s.kg === kg)) continue;
    salida.push({ kg, reps });
  }
  return salida;
}
