import type { SupabaseClient } from "@supabase/supabase-js";
import { parsearCarga, parsearReps, parsearRir } from "@/lib/rutinas";
import type { DiaUI } from "@/lib/tipos";

/**
 * Guarda los ejercicios y series pautadas de un día de rutina.
 *
 * Los ejercicios que ya estaban se ACTUALIZAN, no se borran: las series
 * que el cliente apuntó cuelgan de esas filas, y antes se borraban y se
 * volvían a crear, así que sus kilos se quedaban sin ejercicio ("Hace 4
 * días", historial y récords vacíos tras quitar una serie o reordenar;
 * le pasó a Liviu el 23-nov-2026). Se empareja por ejercicio: el primer
 * press de banca de la lista nueva con el primero que había, etc. Solo
 * se borran los ejercicios que se han quitado del día.
 *
 * Las series PAUTADAS de cada ejercicio sí se reescriben enteras: no
 * cuelga nada de ellas.
 *
 * Devuelve true si todo se guardó.
 */
export async function guardarEjerciciosDia(
  supabase: SupabaseClient,
  dia: Pick<DiaUI, "id" | "ejercicios">
): Promise<boolean> {
  const { data: previas, error: e1 } = await supabase
    .from("rutina_ejercicios")
    .select("id, ejercicio_id, orden")
    .eq("dia_id", dia.id)
    .order("orden");
  if (e1) return false;

  const libres = new Map<string, string[]>();
  for (const p of previas ?? []) {
    const lista = libres.get(p.ejercicio_id as string) ?? [];
    lista.push(p.id as string);
    libres.set(p.ejercicio_id as string, lista);
  }
  const reutilizada = dia.ejercicios.map((ej) => libres.get(ej.ejercicio_id)?.shift() ?? null);
  const sobran = [...libres.values()].flat();

  if (sobran.length > 0) {
    const { error } = await supabase.from("rutina_ejercicios").delete().in("id", sobran);
    if (error) return false;
  }

  for (let i = 0; i < dia.ejercicios.length; i++) {
    const ej = dia.ejercicios[i];
    const campos = {
      orden: i,
      descanso_seg: ej.descanso_seg,
      notas: ej.notas || null,
      grupo_superserie: ej.grupoSuperserie,
    };
    let filaId = reutilizada[i];
    if (filaId) {
      const { error: e2 } = await supabase.from("rutina_ejercicios").update(campos).eq("id", filaId);
      if (e2) return false;
      const { error: e3 } = await supabase.from("series_prescritas").delete().eq("rutina_ejercicio_id", filaId);
      if (e3) return false;
    } else {
      const { data: nueva, error: e2 } = await supabase
        .from("rutina_ejercicios")
        .insert({ dia_id: dia.id, ejercicio_id: ej.ejercicio_id, ...campos })
        .select("id")
        .single();
      if (e2 || !nueva) return false;
      filaId = nueva.id as string;
    }

    if (ej.series.length > 0) {
      const { error: e4 } = await supabase.from("series_prescritas").insert(
        ej.series.map((s, j) => {
          const reps = parsearReps(s.reps);
          const carga = parsearCarga(s.kg);
          const rir = parsearRir(s.rir);
          return {
            rutina_ejercicio_id: filaId,
            orden: j,
            tipo: s.tipo,
            kg: carga.kg,
            carga_texto: carga.carga_texto,
            reps: reps.reps,
            reps_max: reps.reps_max,
            rir: rir.rir,
            tecnica: rir.tecnica,
          };
        })
      );
      if (e4) return false;
    }
  }
  return true;
}
