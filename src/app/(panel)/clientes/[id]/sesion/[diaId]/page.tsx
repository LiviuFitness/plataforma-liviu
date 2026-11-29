import { notFound } from "next/navigation";
import { aGimnasio } from "@/lib/gimnasios";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import { componerCarga, componerReps, componerRir, textoRepsRealizadas } from "@/lib/rutinas";
import SesionEnCurso, {
  type EjercicioSesion,
  type SesionAnterior,
} from "@/componentes/SesionEnCurso";
import { evaluarSerie, type UltimaSerieItem } from "@/lib/evaluacionSerie";
import { cargarAlternativas } from "@/lib/alternativasSesion";
import { cuandoFue, fechaCortaSesion, type VezEjercicio } from "@/lib/historialEjercicio";
import type { TipoSerie } from "@/lib/tipos";

export const dynamic = "force-dynamic";

interface FilaSerie {
  orden: number;
  tipo: TipoSerie;
  kg: number | null;
  reps: number | null;
  rir: number | null;
  reps_max: number | null;
  tecnica: string | null;
  carga_texto: string | null;
}

interface FilaEjercicio {
  id: string;
  orden: number;
  descanso_seg: number;
  notas: string | null;
  ejercicio_id: string;
  grupo_superserie: string | null;
  ejercicios: {
    nombre: string;
    grupo_muscular: string;
    instrucciones: string | null;
    video_url: string | null;
  } | null;
  series_prescritas: FilaSerie[];
}

interface FilaSerieRealizada {
  orden: number;
  kg: number | null;
  carga_texto: string | null;
  reps: number | null;
  reps_extra: number | null;
  /** Puede no venir si el SQL de parciales aún no está pegado */
  reps_parciales?: number | null;
  rir: number | null;
  completada: boolean;
  tipo: string;
  ejercicio_sustituto_id: string | null;
  /** El ejercicio de la propia serie: sobrevive a editar la rutina.
   * Puede no venir si el SQL del 23-nov aún no está pegado. */
  ejercicio_id?: string | null;
  rutina_ejercicios: {
    ejercicio_id: string;
    series_prescritas: FilaSerie[];
  } | null;
}

interface FilaSesionPrevia {
  fecha_inicio: string;
  fecha_fin: string | null;
  gimnasio_id?: string | null;
  gimnasios?: { nombre: string } | null;
  rutina_dias: { nombre: string; rutina_id: string } | null;
  series_realizadas: FilaSerieRealizada[];
}

/** Sesión presencial: el entrenador registra en el momento las cargas y
 * repeticiones de un cliente que está entrenando delante de él. Mismo
 * componente que usa el cliente para su propio entreno. */
export default async function PaginaSesionPresencial({
  params,
}: {
  params: Promise<{ id: string; diaId: string }>;
}) {
  const { id, diaId } = await params;
  const supabase = await crearClienteServidor();

  const [{ data: perfil }, { data: dia }, { data: previas }, { data: ultimoPeso }] = await Promise.all([
    supabase.from("profiles").select("nombre").eq("id", id).maybeSingle(),
    supabase
      .from("rutina_dias")
      .select(
        `id, nombre, rutina_id,
         rutina_ejercicios (
           id, orden, descanso_seg, notas, ejercicio_id, grupo_superserie,
           ejercicios ( nombre, grupo_muscular, instrucciones, video_url ),
           series_prescritas ( orden, tipo, kg, reps, rir, reps_max, tecnica, carga_texto )
         )`
      )
      .eq("id", diaId)
      .maybeSingle(),
    supabase
      .from("sesiones")
      .select(
        `fecha_inicio, fecha_fin, gimnasio_id, gimnasios ( nombre ), rutina_dias ( nombre, rutina_id ),
         series_realizadas ( *,
           rutina_ejercicios ( ejercicio_id,
             series_prescritas ( orden, tipo, kg, reps, rir, reps_max, tecnica, carga_texto ) ) )`
      )
      .eq("cliente_id", id)
      .order("fecha_inicio", { ascending: false })
      .limit(30),
    /* Su último peso: para estimar las kcal del entreno */
    supabase
      .from("medidas")
      .select("peso")
      .eq("cliente_id", id)
      .not("peso", "is", null)
      .order("fecha", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (!dia || !perfil) notFound();

  // "Última vez" por ejercicio (estilo Hevy): la sesión más reciente
  // en la que el cliente hizo ese ejercicio, serie a serie — con su
  // propia evaluación (prescrito vs. realizado de AQUELLA sesión, no de
  // la rutina actual, por si el entrenador la cambió desde entonces).
  // También la mejor marca histórica en kg, para detectar récords.
  const anterior = new Map<string, UltimaSerieItem[]>();
  /* Las últimas 5 veces de cada ejercicio, para su historial en la sesión */
  const historial = new Map<string, VezEjercicio[]>();
  const mejorHistorico = new Map<string, number>();
  const ahora = new Date();
  for (const sesion of (previas ?? []) as unknown as FilaSesionPrevia[]) {
    const porEjercicio = new Map<string, FilaSerieRealizada[]>();
    for (const s of sesion.series_realizadas ?? []) {
      const ejercicioId = s.ejercicio_id ?? s.rutina_ejercicios?.ejercicio_id;
      if (!ejercicioId || !s.completada || s.tipo === "calentamiento") continue;
      // Hecha con otro ejercicio ("máquina ocupada"): no cuenta para este
      if (s.ejercicio_sustituto_id) continue;
      if (s.kg !== null && Number(s.kg) > (mejorHistorico.get(ejercicioId) ?? 0)) {
        mejorHistorico.set(ejercicioId, Number(s.kg));
      }
      const lista = porEjercicio.get(ejercicioId) ?? [];
      lista.push(s);
      porEjercicio.set(ejercicioId, lista);
    }
    for (const [ejercicioId, series] of porEjercicio) {
      if ((historial.get(ejercicioId)?.length ?? 0) >= 10) continue;
      const items: UltimaSerieItem[] = series
        .sort((a, b) => a.orden - b.orden)
        .map((s) => {
          const carga = componerCarga(
            s.kg === null ? null : Number(s.kg),
            s.carga_texto
          );
          const reps = textoRepsRealizadas(s.reps, s.reps_extra, s.reps_parciales);
          const prescrita = s.rutina_ejercicios?.series_prescritas?.find(
            (p) => p.orden === s.orden && p.tipo === s.tipo
          );
          const estado = prescrita
            ? evaluarSerie({
                repsPrescrito: { reps: prescrita.reps, reps_max: prescrita.reps_max },
                repsRealizado: { reps: s.reps, reps_extra: s.reps_extra },
                rirPrescrito: prescrita.rir,
                rirRealizado: s.rir,
              })
            : null;
          return { texto: carga ? `${carga}×${reps}` : `${reps} reps`, estado, carga };
        });
      if (items.length === 0) continue;
      if (!anterior.has(ejercicioId)) anterior.set(ejercicioId, items);
      const kgs = series.map((s) => s.kg).filter((k): k is number => k !== null).map(Number);
      historial.set(ejercicioId, [
        ...(historial.get(ejercicioId) ?? []),
        {
          fecha: fechaCortaSesion(sesion.fecha_inicio),
          cuando: cuandoFue(sesion.fecha_inicio, ahora),
          gimnasioId: sesion.gimnasio_id ?? null,
          gimnasio: sesion.gimnasios?.nombre ?? null,
          items,
          mejorKg: kgs.length ? Math.max(...kgs) : null,
        },
      ]);
    }
  }

  // Sesión anterior de este MISMO día de rutina (para la comparación del
  // resumen final: volumen/series/reps/duración). No se puede filtrar
  // por dia_id directo: al duplicar una semana, el entrenador crea un
  // rutina_dias nuevo (id distinto) aunque sea "el mismo día" del
  // mesociclo — por eso se correlaciona por nombre + rutina, igual que
  // el resto de este archivo evita depender del id exacto del día.
  const filaAnterior = ((previas ?? []) as unknown as FilaSesionPrevia[]).find(
    (s) => s.rutina_dias?.nombre === dia.nombre && s.rutina_dias?.rutina_id === dia.rutina_id
  );
  let sesionAnterior: SesionAnterior | null = null;
  if (filaAnterior) {
    let volumen = 0;
    let series = 0;
    let reps = 0;
    for (const s of filaAnterior.series_realizadas ?? []) {
      if (!s.completada) continue;
      series++;
      const r = (s.reps ?? 0) + (s.reps_extra ?? 0);
      reps += r;
      if (s.kg !== null) volumen += Number(s.kg) * r;
    }
    sesionAnterior = {
      volumen,
      series,
      reps,
      duracionSeg: filaAnterior.fecha_fin
        ? Math.round(
            (new Date(filaAnterior.fecha_fin).getTime() -
              new Date(filaAnterior.fecha_inicio).getTime()) /
              1000
          )
        : null,
    };
  }

  const filasDia = ((dia.rutina_ejercicios ?? []) as unknown as FilaEjercicio[])
    .slice()
    .sort((a, b) => a.orden - b.orden);
  /* Sus notas propias de estos ejercicios ("respaldo en el 4") */
  const { data: notasEj } = await supabase
    .from("notas_ejercicio")
    .select("*")
    .eq("cliente_id", id)
    .in("ejercicio_id", filasDia.map((e) => e.ejercicio_id));
  const notaDe = new Map(
    (notasEj ?? []).map((n) => [n.ejercicio_id as string, { texto: n.texto as string, fija: n.fija === true }])
  );

  const alternativas = await cargarAlternativas(
    supabase,
    filasDia.map((e) => ({ ejercicioId: e.ejercicio_id, grupo: e.ejercicios?.grupo_muscular ?? "" })),
    id
  );

  const ejercicios: EjercicioSesion[] = filasDia.map((e) => ({
      rutinaEjercicioId: e.id,
      ejercicioId: e.ejercicio_id,
      alternativas: alternativas.get(e.ejercicio_id) ?? [],
      nombre: e.ejercicios?.nombre ?? "Ejercicio",
      grupo: e.ejercicios?.grupo_muscular ?? "",
      descansoSeg: e.descanso_seg,
      notas: e.notas ?? "",
      grupoSuperserie: e.grupo_superserie,
      tecnica: e.ejercicios?.instrucciones ?? null,
      videoUrl: e.ejercicios?.video_url ?? null,
      anterior: anterior.get(e.ejercicio_id) ?? null,
      historial: historial.get(e.ejercicio_id) ?? [],
      notaPropia: notaDe.get(e.ejercicio_id)?.texto ?? null,
      notaFija: notaDe.get(e.ejercicio_id)?.fija ?? false,
      mejorKgAnterior: mejorHistorico.get(e.ejercicio_id) ?? null,
      series: (e.series_prescritas ?? [])
        .slice()
        .sort((a, b) => a.orden - b.orden)
        .map((s) => ({
          tipo: s.tipo,
          kgPrescrito: componerCarga(s.kg === null ? null : Number(s.kg), s.carga_texto),
          repsPrescrito: componerReps(s.reps, s.reps_max),
          rirPrescrito: componerRir(s.rir, s.tecnica),
          kg: "",
          reps: "",
          rir: "",
          completada: false,
        })),
    }));

  /* Los gimnasios del cliente: en la presencial también se elige dónde */
  const { data: filasGym } = await supabase
    .from("gimnasios")
    .select("id, nombre, agujeros")
    .eq("cliente_id", id)
    .order("orden")
    .order("creado_en");
  const gimnasios = (filasGym ?? []).map(aGimnasio);
  const ultimoGym = ((previas ?? []) as unknown as FilaSesionPrevia[]).find((s) => s.gimnasio_id)?.gimnasio_id ?? null;

  return (
    <SesionEnCurso
      gimnasios={gimnasios}
      gimnasioInicial={gimnasios.some((g) => g.id === ultimoGym) ? ultimoGym : (gimnasios[0]?.id ?? null)}
      pesoKg={ultimoPeso?.peso ? Number(ultimoPeso.peso) : null}
      clienteId={id}
      diaId={dia.id}
      nombreDia={dia.nombre}
      ejerciciosIniciales={ejercicios}
      volverA={`/clientes/${id}?vista=entreno`}
      nombreCliente={perfil.nombre}
      sesionAnterior={sesionAnterior}
      analisisHref={`/clientes/${id}?vista=progreso`}
      avisarSiDuplicada
    />
  );
}
