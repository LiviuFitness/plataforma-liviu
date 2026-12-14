import { notFound, redirect } from "next/navigation";
import { aGimnasio } from "@/lib/gimnasios";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import { componerCarga, componerReps, componerRir, textoRepsRealizadas } from "@/lib/rutinas";
import SesionEnCurso, {
  type EjercicioSesion,
  type SesionAnterior,
} from "@/componentes/SesionEnCurso";
import { evaluarSerie, type UltimaSerieItem } from "@/lib/evaluacionSerie";
import { cargarAlternativas } from "@/lib/alternativasSesion";
import { cuandoFue, fechaCortaSesion, type VezEjercicio } from "@/lib/historialEjercicio";
import type { TipoSerie } from "@/lib/tipos";
import { leerIntervalos } from "@/lib/intervalos";
import SesionIntervalos from "@/componentes/SesionIntervalos";
import { reglaSubir } from "@/lib/listosSubir";
import { rampaAproximacion } from "@/lib/rampa";
import { aTiempoDeCompletar, delCuando, ejerciciosQueFaltan } from "@/lib/completarSesion";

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

/** Sesión de entrenamiento: carga el día prescrito y lo realizado la última vez. */
export default async function PaginaSesion({
  params,
  searchParams,
}: {
  params: Promise<{ diaId: string }>;
  searchParams: Promise<{ completar?: string }>;
}) {
  const { diaId } = await params;
  const { completar: completarId } = await searchParams;
  const supabase = await crearClienteServidor();
  const user = await obtenerUsuario();
  if (!user) redirect("/login");

  // RLS garantiza que el cliente solo puede leer días de SU rutina
  const [{ data: dia }, { data: previas }, { data: perfilComunidad }, { data: ultimoPeso }] = await Promise.all([
    supabase
      .from("rutina_dias")
      .select(
        `id, nombre, rutina_id, semana,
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
      .eq("cliente_id", user.id)
      .order("fecha_inicio", { ascending: false })
      /* Un meso entero hacia atrás (12 semanas × 4-5 días): así, al
       * empezar un meso nuevo, cada ejercicio trae su referencia del
       * anterior aunque haga semanas que no se hace. */
      .limit(60),
    supabase.from("profiles").select("visible_en_comunidad").eq("id", user.id).maybeSingle(),
    /* Su último peso: para estimar las kcal del entreno */
    supabase
      .from("medidas")
      .select("peso")
      .eq("cliente_id", user.id)
      .not("peso", "is", null)
      .order("fecha", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (!dia) notFound();

  /* Día por tiempo (tabata, circuito): su temporizador en vez de las series.
   * Aparte y sin romper nada si la columna aún no existe. */
  const { data: modo } = await supabase.from("rutina_dias").select("intervalos").eq("id", diaId).maybeSingle();
  const intervalos = leerIntervalos((modo as { intervalos?: unknown } | null)?.intervalos);
  if (intervalos) {
    return (
      <SesionIntervalos
        clienteId={user.id}
        diaId={dia.id}
        nombreDia={dia.nombre}
        intervalos={intervalos}
        ejercicios={((dia.rutina_ejercicios ?? []) as unknown as FilaEjercicio[])
          .slice()
          .sort((a, b) => a.orden - b.orden)
          .map((e) => ({
            rutinaEjercicioId: e.id,
            ejercicioId: e.ejercicio_id,
            nombre: e.ejercicios?.nombre ?? "Ejercicio",
            notas: e.notas ?? "",
            series: (e.series_prescritas ?? []).slice().sort((a, b) => a.orden - b.orden).map((x) => x.tipo),
          }))}
      />
    );
  }

  // "Última vez" por ejercicio (estilo Hevy): la sesión más reciente
  // en la que el cliente hizo ese ejercicio, serie a serie — con su
  // propia evaluación (prescrito vs. realizado de AQUELLA sesión, no de
  // la rutina actual, por si el entrenador la cambió desde entonces).
  // También la mejor marca histórica en kg, para detectar récords.
  const anterior = new Map<string, UltimaSerieItem[]>();
  /* Las últimas 5 veces de cada ejercicio, para su historial en la sesión */
  const historial = new Map<string, VezEjercicio[]>();
  const mejorHistorico = new Map<string, number>();
  /* Sus dos últimas veces con cada ejercicio, en crudo, para la regla
   * de «Hoy toca subir» */
  const ultimasCrudas = new Map<string, { kg: number | null; reps: number | null; rir: number | null }[][]>();
  const ahora = new Date();
  for (const sesion of (previas ?? []) as unknown as FilaSesionPrevia[]) {
    const porEjercicio = new Map<string, FilaSerieRealizada[]>();
    for (const s of sesion.series_realizadas ?? []) {
      const id = s.ejercicio_id ?? s.rutina_ejercicios?.ejercicio_id;
      if (!id || !s.completada || s.tipo === "calentamiento") continue;
      // Hecha con otro ejercicio ("máquina ocupada"): no cuenta para este
      if (s.ejercicio_sustituto_id) continue;
      if (s.kg !== null && Number(s.kg) > (mejorHistorico.get(id) ?? 0)) {
        mejorHistorico.set(id, Number(s.kg));
      }
      const lista = porEjercicio.get(id) ?? [];
      lista.push(s);
      porEjercicio.set(id, lista);
    }
    for (const [id, series] of porEjercicio) {
      const crudas = ultimasCrudas.get(id) ?? [];
      if (crudas.length < 2) {
        crudas.push(series.map((x) => ({ kg: x.kg === null ? null : Number(x.kg), reps: x.reps, rir: x.rir })));
        ultimasCrudas.set(id, crudas);
      }
      if ((historial.get(id)?.length ?? 0) >= 10) continue;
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
      if (!anterior.has(id)) anterior.set(id, items);
      const kgs = series.map((s) => s.kg).filter((k): k is number => k !== null).map(Number);
      historial.set(id, [
        ...(historial.get(id) ?? []),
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
    .eq("cliente_id", user.id)
    .in("ejercicio_id", filasDia.map((e) => e.ejercicio_id));
  const notaDe = new Map(
    (notasEj ?? []).map((n) => [n.ejercicio_id as string, { texto: n.texto as string, fija: n.fija === true }])
  );

  const alternativas = await cargarAlternativas(
    supabase,
    filasDia.map((e) => ({ ejercicioId: e.ejercicio_id, grupo: e.ejercicios?.grupo_muscular ?? "" })),
    user.id
  );

  /* «Hoy toca subir» y la aproximación, ejercicio a ejercicio */
  const extras = new Map(
    filasDia.map((e) => {
      const pautadas = (e.series_prescritas ?? []).filter((s) => s.tipo !== "calentamiento");
      const regla = reglaSubir(pautadas, ultimasCrudas.get(e.ejercicio_id) ?? []);
      const subirHoy = regla
        ? {
            kgActual: regla.kgActual,
            kgNuevo: regla.kgNuevo,
            detalle: `${regla.tope} reps${regla.rirObjetivo !== null ? ` a RIR ${regla.rirObjetivo}` : ""} las 2 últimas veces`,
          }
        : null;
      /* Si el entrenador ya pautó calentamiento, manda lo suyo */
      const conCalentamiento = (e.series_prescritas ?? []).some((s) => s.tipo === "calentamiento");
      const primera = pautadas.slice().sort((a, b) => a.orden - b.orden)[0];
      const ultimaVez = ultimasCrudas.get(e.ejercicio_id)?.[0]?.find((x) => x.kg !== null)?.kg ?? null;
      const objetivo = subirHoy?.kgNuevo ?? (primera?.kg != null ? Number(primera.kg) : ultimaVez);
      const rampa = conCalentamiento ? [] : rampaAproximacion(objetivo);
      return [e.id, { subirHoy, rampa }] as const;
    })
  );

  /* «Completar lo que faltó» de una sesión ya guardada (últimos 3 días):
   * solo los ejercicios sin ninguna serie hecha */
  let completar: { sesionId: string; cuando: string; faltan: Set<string> } | null = null;
  if (completarId) {
    const { data: guardada } = await supabase
      .from("sesiones")
      .select("id, fecha_inicio, dia_id, series_realizadas ( rutina_ejercicio_id, completada )")
      .eq("id", completarId)
      .eq("cliente_id", user.id)
      .maybeSingle();
    const faltan =
      guardada && guardada.dia_id === diaId && aTiempoDeCompletar(guardada.fecha_inicio as string)
        ? ejerciciosQueFaltan(
            filasDia.map((e) => e.id),
            (guardada.series_realizadas ?? []) as { rutina_ejercicio_id: string | null; completada: boolean }[]
          )
        : [];
    if (faltan.length === 0) redirect(guardada ? `/mi-progreso/sesion/${guardada.id}` : "/inicio");
    completar = { sesionId: guardada!.id as string, cuando: delCuando(guardada!.fecha_inicio as string), faltan: new Set(faltan) };
  }

  const ejercicios: EjercicioSesion[] = filasDia.filter((e) => !completar || completar.faltan.has(e.id)).map((e) => ({
      subirHoy: extras.get(e.id)?.subirHoy ?? null,
      rampa: extras.get(e.id)?.rampa ?? null,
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

  /* Sus gimnasios y el de su último entreno, que sale marcado al empezar */
  const { data: filasGym } = await supabase
    .from("gimnasios")
    .select("id, nombre, agujeros")
    .eq("cliente_id", user.id)
    .order("orden")
    .order("creado_en");
  const gimnasios = (filasGym ?? []).map(aGimnasio);
  const ultimoGym = ((previas ?? []) as unknown as FilaSesionPrevia[]).find((s) => s.gimnasio_id)?.gimnasio_id ?? null;

  if (completar) {
    return (
      <SesionEnCurso
        gimnasios={gimnasios}
        gimnasioInicial={gimnasios.some((g) => g.id === ultimoGym) ? ultimoGym : (gimnasios[0]?.id ?? null)}
        avisoDescanso
        conIA={!!process.env.ANTHROPIC_API_KEY}
        pesoKg={ultimoPeso?.peso ? Number(ultimoPeso.peso) : null}
        clienteId={user.id}
        diaId={dia.id}
        nombreDia={`Completar ${dia.nombre} ${completar.cuando}`}
        ejerciciosIniciales={ejercicios}
        completar={{ sesionId: completar.sesionId }}
      />
    );
  }

  return (
    <SesionEnCurso
      gimnasios={gimnasios}
      gimnasioInicial={gimnasios.some((g) => g.id === ultimoGym) ? ultimoGym : (gimnasios[0]?.id ?? null)}
      avisoDescanso
      microciclo={{ rutinaId: dia.rutina_id as string, semana: (dia.semana as number) ?? 1 }}
      conIA={!!process.env.ANTHROPIC_API_KEY}
      visibleComunidad={perfilComunidad?.visible_en_comunidad === true}
      pesoKg={ultimoPeso?.peso ? Number(ultimoPeso.peso) : null}
      clienteId={user.id}
      diaId={dia.id}
      nombreDia={dia.nombre}
      ejerciciosIniciales={ejercicios}
      sesionAnterior={sesionAnterior}
    />
  );
}
