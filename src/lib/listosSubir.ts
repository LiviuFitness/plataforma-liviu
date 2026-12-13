/**
 * "Listos para subir": ejercicios en los que un cliente ha llegado al
 * tope del rango de repeticiones, con el peso pautado y sin pasarse del
 * RIR, en sus dos últimas sesiones con ese ejercicio. Es la regla de la
 * doble progresión: cuando el rango se queda corto, toca subir peso.
 */

interface SeriePrescrita {
  tipo: string;
  kg: number | null;
  reps: number | null;
  reps_max: number | null;
  rir: number | null;
}

interface RutinaEjercicio {
  id: string;
  ejercicio_id: string;
  ejercicios: { nombre: string } | null;
  series_prescritas: SeriePrescrita[];
}

interface RutinaDia {
  semana: number;
  orden: number;
  rutina_ejercicios: RutinaEjercicio[];
}

export interface RutinaParaSubir {
  cliente_id: string;
  semana_actual: number;
  rutina_dias: RutinaDia[];
}

interface SerieRealizada {
  kg: number | null;
  reps: number | null;
  rir: number | null;
  completada: boolean;
  tipo: string;
  ejercicio_sustituto_id: string | null;
  ejercicio_id: string | null;
}

export interface SesionParaSubir {
  cliente_id: string;
  fecha_inicio: string;
  series_realizadas: SerieRealizada[];
}

export interface ListoParaSubir {
  clave: string;
  clienteId: string;
  nombre: string;
  ejercicio: string;
  kgActual: number;
  kgNuevo: number;
  detalle: string;
  /** Ese ejercicio en ese día, en la semana en curso y las siguientes:
   * a todos se les sube lo mismo. */
  rutinaEjercicioIds: string[];
}

const efectiva = (tipo: string) => tipo !== "calentamiento";

/** Lo que se sube: 2,5 kg (el disco más pequeño habitual a cada lado
 * de la barra o el salto de una polea); 1 kg en cargas muy ligeras. */
export function incremento(kg: number): number {
  return kg < 5 ? 1 : 2.5;
}

/**
 * La regla en sí, para un ejercicio: con su pauta (series efectivas) y
 * sus dos últimas veces (series efectivas hechas, de la más reciente a
 * la más antigua), ¿le toca subir? Devuelve el peso pautado y el nuevo,
 * o null. La usan el panel («Listos para subir») y la sesión del
 * cliente («Hoy toca subir»).
 */
export function reglaSubir(
  pautadas: { kg: number | null; reps: number | null; reps_max: number | null; rir: number | null }[],
  ultimas: { kg: number | null; reps: number | null; rir: number | null }[][]
): { kgActual: number; kgNuevo: number; tope: number; rirObjetivo: number | null } | null {
  const conPeso = pautadas.filter((s) => s.kg !== null && s.reps !== null);
  if (conPeso.length === 0 || ultimas.length < 2) return null;
  const tope = Math.max(...conPeso.map((s) => s.reps_max ?? s.reps!));
  const kgPautado = Math.max(...conPeso.map((s) => Number(s.kg)));
  const rires = conPeso.map((s) => s.rir).filter((r): r is number => r !== null);
  const rirObjetivo = rires.length ? Math.min(...rires) : null;
  const cumple = ultimas.slice(0, 2).every(
    (series) =>
      series.length >= conPeso.length &&
      series.every(
        (x) =>
          x.kg !== null &&
          Number(x.kg) >= kgPautado &&
          (x.reps ?? 0) >= tope &&
          (rirObjetivo === null || x.rir === null || x.rir >= rirObjetivo)
      )
  );
  if (!cumple) return null;
  return { kgActual: kgPautado, kgNuevo: kgPautado + incremento(kgPautado), tope, rirObjetivo };
}

export function listosParaSubir(
  rutinas: RutinaParaSubir[],
  sesiones: SesionParaSubir[],
  nombres: Map<string, string>
): ListoParaSubir[] {
  const porCliente = new Map<string, SesionParaSubir[]>();
  for (const s of sesiones) {
    const lista = porCliente.get(s.cliente_id) ?? [];
    lista.push(s);
    porCliente.set(s.cliente_id, lista);
  }
  const resultado: ListoParaSubir[] = [];

  for (const rutina of rutinas) {
    const nombre = nombres.get(rutina.cliente_id);
    if (!nombre) continue;
    const suyas = (porCliente.get(rutina.cliente_id) ?? [])
      .slice()
      .sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio));
    const vistos = new Set<string>();

    for (const dia of rutina.rutina_dias.filter((d) => d.semana === rutina.semana_actual)) {
      for (const re of dia.rutina_ejercicios ?? []) {
        if (vistos.has(re.ejercicio_id)) continue;
        const pautadas = (re.series_prescritas ?? []).filter(
          (s) => efectiva(s.tipo) && s.kg !== null && s.reps !== null
        );
        if (pautadas.length === 0) continue;

        /* Sus dos últimas sesiones con este ejercicio */
        const ultimas: SerieRealizada[][] = [];
        for (const s of suyas) {
          const series = (s.series_realizadas ?? []).filter(
            (x) =>
              x.ejercicio_id === re.ejercicio_id &&
              !x.ejercicio_sustituto_id &&
              x.completada &&
              efectiva(x.tipo)
          );
          if (series.length > 0) ultimas.push(series);
          if (ultimas.length === 2) break;
        }
        const regla = reglaSubir(pautadas, ultimas);
        if (!regla) continue;
        const { tope, kgActual: kgPautado, rirObjetivo } = regla;
        vistos.add(re.ejercicio_id);

        const ids = rutina.rutina_dias
          .filter((d) => d.orden === dia.orden && d.semana >= rutina.semana_actual)
          .flatMap((d) => d.rutina_ejercicios ?? [])
          .filter((x) => x.ejercicio_id === re.ejercicio_id)
          .map((x) => x.id);

        resultado.push({
          clave: `${rutina.cliente_id}:${re.id}`,
          clienteId: rutina.cliente_id,
          nombre,
          ejercicio: re.ejercicios?.nombre ?? "Ejercicio",
          kgActual: kgPautado,
          kgNuevo: kgPautado + incremento(kgPautado),
          detalle: `${tope} reps${rirObjetivo !== null ? ` a RIR ${rirObjetivo}` : ""} · 2 sesiones seguidas`,
          rutinaEjercicioIds: ids,
        });
      }
    }
  }
  return resultado;
}

/** Cliente de Supabase (el del navegador del entrenador) */
type Db = ReturnType<typeof import("@/lib/supabase/cliente").crearClienteNavegador>;

/**
 * Sube el salto a las series efectivas de ese ejercicio en su rutina
 * (esta semana y las siguientes, cada una sobre su propio peso).
 * "parcial": algunas series se subieron y otras no.
 */
export async function subirCarga(supabase: Db, it: ListoParaSubir): Promise<"ok" | "parcial" | "error"> {
  const delta = it.kgNuevo - it.kgActual;
  const { data: series, error } = await supabase
    .from("series_prescritas")
    .select("id, kg")
    .in("rutina_ejercicio_id", it.rutinaEjercicioIds)
    .neq("tipo", "calentamiento")
    .not("kg", "is", null);
  if (error || !series) return "error";
  const resultados = await Promise.all(
    series.map((s) =>
      supabase
        .from("series_prescritas")
        .update({ kg: Math.round((Number(s.kg) + delta) * 100) / 100 })
        .eq("id", s.id)
    )
  );
  return resultados.some((r) => r.error) ? "parcial" : "ok";
}
