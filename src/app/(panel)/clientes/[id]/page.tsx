import { notFound } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import { aRutinaUI, SELECT_RUTINA_COMPLETA, type FilaRutina } from "@/lib/rutinas";
import { SELECT_DIETA_COMPLETA, type Alimento, type Alternativa } from "@/lib/dietas";
import { resolverFotosProgreso } from "@/lib/fotosProgreso";
import { resolverProgresoEntreno } from "@/lib/progresoEntreno";
import type { NotaCliente } from "@/componentes/NotasCliente";
import { adherenciaDieta } from "@/lib/adherenciaDieta";
import FichaCliente from "./FichaCliente";
import { estadoRenovacion, fechaCorta } from "@/lib/renovaciones";
import CarpetasCliente from "./CarpetasCliente";
import { armarCarpetas } from "@/lib/carpetasCliente";
import { fechaLarga, mensajeQueToca, type DatosMensaje } from "@/lib/mensajesGuardados";
import { cargarMensajesGuardados } from "@/lib/mensajesGuardadosServidor";
import type {
  Alerta,
  Dieta,
  DietaHistorial,
  Ejercicio,
  Habito,
  HabitoRegistro,
  Medida,
  Mensaje,
  Perfil,
  Plan,
  RespuestaAltaConPregunta,
  RespuestaRevisionConPregunta,
  RevisionKcal,
  Suplemento,
} from "@/lib/tipos";
import type { PlantillaResumen } from "@/componentes/AsignarPlantilla";

import { clienteServicio } from "@/lib/push";
import { esSinAcceso } from "@/lib/accesoClientes";
import { semanasDelMeso } from "@/lib/semanasMeso";
export const dynamic = "force-dynamic";

/** Ficha de cliente: carga todos los datos y los pasa al componente de pestañas. */
export default async function PaginaFichaCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await crearClienteServidor();

  const inicioSemana = new Date();
  // Semana de lunes a domingo
  const diaSemana = (inicioSemana.getDay() + 6) % 7;
  inicioSemana.setDate(inicioSemana.getDate() - diaSemana);
  inicioSemana.setHours(0, 0, 0, 0);

  /* Una sola lectura del reloj, que baja a la ficha: así "hace 3 días"
   * dice lo mismo al pintarse aquí que al hidratarse en el navegador. */
  const ahora = new Date().getTime();

  const hace28dias = new Date();
  hace28dias.setDate(hace28dias.getDate() - 28);

  const [
    { data: perfil },
    { data: medidas },
    { data: alertas },
    { data: adherencia },
    { data: sesionesSemana },
    { data: rutina },
    { data: dieta },
    { data: dietaDescanso },
    { data: biblioteca },
    { data: alimentos },
    { data: exclusiones },
    { data: exclusionesEjercicio },
    { data: habitos },
    { data: registrosHabitos },
    { data: mensajes },
    { data: revisiones },
    { data: respuestasCuestionario },
    { data: respuestasAlta },
    { data: plantillasRutinaBruto },
    { data: plantillasDietaBruto },
    { data: ultimaConDia },
    { data: alternativas },
    { data: respuestasRapidas },
    { data: notas },
    { data: guias },
    { data: comidasHechas },
    { data: mesoPreparado },
    { data: historialDietas },
    { data: suplementos },
    { data: todasEtiquetas },
    { data: dietasTurno },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("medidas")
      .select("*")
      .eq("cliente_id", id)
      .order("fecha", { ascending: true }),
    supabase.from("v_alertas").select("*").eq("cliente_id", id),
    supabase
      .from("v_adherencia")
      .select("adherencia")
      .eq("cliente_id", id)
      .maybeSingle(),
    supabase
      .from("sesiones")
      .select("fecha_inicio, dia_id")
      .eq("cliente_id", id)
      .gte("fecha_inicio", inicioSemana.toISOString()),
    supabase
      .from("rutinas")
      .select(SELECT_RUTINA_COMPLETA)
      .eq("cliente_id", id)
      .eq("activa", true)
      .order("creada_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("dietas")
      .select(SELECT_DIETA_COMPLETA)
      .eq("cliente_id", id)
      .eq("activa", true)
      .eq("tipo", "entreno")
      .order("creada_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("dietas")
      .select(SELECT_DIETA_COMPLETA)
      .eq("cliente_id", id)
      .eq("activa", true)
      .eq("tipo", "descanso")
      .order("creada_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("ejercicios").select("*").order("nombre"),
    supabase
      .from("alimentos")
      .select("id, nombre, kcal_100, prot_100, carb_100, gras_100, fibra_100, categoria")
      .order("nombre"),
    supabase.from("alimentos_excluidos").select("alimento_id").eq("cliente_id", id),
    supabase.from("ejercicios_excluidos").select("ejercicio_id").eq("cliente_id", id),
    supabase.from("habitos").select("*").eq("cliente_id", id).order("orden"),
    supabase
      .from("habitos_registros")
      .select("*")
      .eq("cliente_id", id)
      .gte("fecha", hace28dias.toLocaleDateString("sv-SE")),
    supabase
      .from("mensajes")
      .select("*")
      .eq("cliente_id", id)
      .order("creado_en", { ascending: true }),
    supabase
      .from("revisiones_kcal")
      .select("*")
      .eq("cliente_id", id)
      .order("creado_en", { ascending: false }),
    supabase
      .from("respuestas_revision")
      .select("id, semana, respuesta, creado_en, preguntas_revision ( texto )")
      .eq("cliente_id", id)
      .order("semana", { ascending: false }),
    supabase
      .from("respuestas_alta")
      .select("id, respuesta, creado_en, preguntas_alta ( texto )")
      .eq("cliente_id", id)
      .order("creado_en"),
    /* Plantillas: para poder aplicarlas desde aquí el día que entra un
     * cliente nuevo, sin el rodeo por la pantalla «Plantillas». */
    supabase
      .from("rutinas")
      .select("id, nombre, rutina_dias ( id )")
      .eq("es_plantilla", true)
      .order("creada_en", { ascending: false }),
    supabase
      .from("dietas")
      .select("id, nombre, kcal_obj, prot_obj, carb_obj, gras_obj")
      .eq("es_plantilla", true)
      .eq("tipo", "entreno")
      .order("creada_en", { ascending: false }),
    /* "Ver como el cliente": el día que le toca sale del último que
     * entrenó, y las equivalencias son las mismas que ve en Mi dieta. */
    supabase
      .from("sesiones")
      .select("dia_id")
      .eq("cliente_id", id)
      .not("dia_id", "is", null)
      .order("fecha_inicio", { ascending: false })
      .limit(20),
    supabase.from("alimento_alternativas").select("alimento_id, nombre, gramos, orden").order("orden"),
    /* Si la tabla aún no existe (migración sin aplicar) esto devuelve
     * error y data null: el chat sale sin respuestas rápidas, sin más. */
    supabase.from("respuestas_rapidas").select("texto").order("orden"),
    supabase
      .from("notas_cliente")
      .select("id, texto, recordar_en, hecha, creada_en")
      .eq("cliente_id", id)
      .order("creada_en", { ascending: false })
      .limit(50),
    supabase.from("guias").select("id, titulo").order("orden").order("creada_en"),
    supabase
      .from("comidas_hechas")
      .select("fecha")
      .eq("cliente_id", id)
      .gte("fecha", new Date(new Date().setDate(new Date().getDate() - 14)).toLocaleDateString("sv-SE")),
    /* Mesociclo preparado que empieza al terminar el actual */
    supabase
      .from("rutinas")
      .select("id, nombre")
      .eq("cliente_id", id)
      .eq("activa", false)
      .not("empieza_tras", "is", null)
      .order("creada_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
    /* Dieta 01, 02, 03… (como sus pestañas del Excel) */
    supabase
      .from("dietas")
      .select("id, numero, tipo, kcal_obj, prot_obj, carb_obj, gras_obj, activa, creada_en, motivo")
      .eq("cliente_id", id)
      .eq("es_plantilla", false)
      .is("variante", null)
      .order("creada_en", { ascending: false }),
    supabase.from("suplementos").select("id, cliente_id, nombre, pauta, orden").eq("cliente_id", id).order("orden").order("creado_en"),
    supabase.from("cliente_etiquetas").select("cliente_id, texto, color").order("creado_en"),
    /* Dietas por turno (Mañanas, Noches…) */
    supabase
      .from("dietas")
      .select(SELECT_DIETA_COMPLETA)
      .eq("cliente_id", id)
      .not("variante", "is", null)
      .order("creada_en"),
  ]);

  if (!perfil) notFound();

  const plantillasRutina: PlantillaResumen[] = (plantillasRutinaBruto ?? []).map((p) => {
    const n = (p.rutina_dias ?? []).length;
    return { id: p.id, nombre: p.nombre ?? "Plantilla de entreno", detalle: `${n} ${n === 1 ? "día" : "días"}` };
  });
  const plantillasDieta: PlantillaResumen[] = (plantillasDietaBruto ?? []).map((p) => ({
    id: p.id,
    nombre: p.nombre ?? "Plantilla de dieta",
    detalle: `${p.kcal_obj} kcal · P${p.prot_obj} / C${p.carb_obj} / G${p.gras_obj}`,
  }));

  // Días de la semana (L-D) con sesión registrada
  const diasEntrenados = [false, false, false, false, false, false, false];
  for (const s of sesionesSemana ?? []) {
    const d = (new Date(s.fecha_inicio).getDay() + 6) % 7;
    diasEntrenados[d] = true;
  }

  const [entradasFotos, progresoEntreno] = await Promise.all([
    resolverFotosProgreso(supabase, (medidas ?? []) as Medida[]),
    resolverProgresoEntreno(supabase, id),
  ]);

  /* Mensaje guardado: lo que se sabe de él para rellenar la plantilla */
  const [mensajesGuardados, { data: ultimaSesion }, { data: pagosCliente }, { data: rutinasCliente }, { data: borradorMeso }] = await Promise.all([
    cargarMensajesGuardados(supabase),
    supabase
      .from("sesiones")
      .select("fecha_inicio")
      .eq("cliente_id", id)
      .order("fecha_inicio", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("pagos").select("fecha, importe").eq("cliente_id", id),
    /* Todos sus mesociclos, para la carpeta Entreno */
    supabase
      .from("rutinas")
      .select("id, nombre, activa, semana_actual, creada_en, empieza_tras, rutina_dias ( semana )")
      .eq("cliente_id", id)
      .eq("es_plantilla", false),
    /* Meso nuevo empezado (si aún no existe la tabla, sale vacío) */
    supabase.from("borradores_meso").select("datos, actualizado_en").eq("cliente_id", id).maybeSingle(),
  ]);
  const semanasRutina = rutina
    ? aRutinaUI(rutina as unknown as FilaRutina).dias.map((d) => d.semana)
    : [];
  const renovacion = estadoRenovacion(
    { fecha_alta: perfil.fecha_alta, plan: (perfil.plan as Plan | null) ?? null, renovacion_base: perfil.renovacion_base ?? null },
    (pagosCliente ?? []).map((p) => p.fecha as string),
    new Date()
  );
  const datosMensaje: DatosMensaje = {
    nombre: perfil.nombre as string,
    diasSinApuntar: ultimaSesion
      ? Math.floor((ahora - new Date(ultimaSesion.fecha_inicio as string).getTime()) / 86400000)
      : null,
    diasDeAlta: perfil.fecha_alta ? Math.floor((ahora - new Date(perfil.fecha_alta).getTime()) / 86400000) : 0,
    meso: rutina ? ((rutina as { nombre?: string | null }).nombre ?? null) : null,
    semana: rutina ? Number((rutina as { semana_actual?: number }).semana_actual ?? 1) : null,
    total: semanasRutina.length ? semanasDelMeso(semanasRutina) : null,
    plan: (perfil.plan as string | null) ?? null,
    fechaRenovacion: renovacion ? fechaLarga(renovacion.pendiente.fecha) : null,
    renuevaEn: renovacion ? renovacion.pendiente.enDias : null,
  };
  const claveQueToca = mensajeQueToca(datosMensaje);

  /* La carpeta del cliente, como en Drive: Entreno, Dietas, Peso y
   * revisiones, Pagos */
  const datosBorrador = borradorMeso?.datos as { cab?: { nombre?: string } } | undefined;
  const carpetas = armarCarpetas({
    borrador: borradorMeso
      ? { nombre: datosBorrador?.cab?.nombre?.trim() || "Mesociclo nuevo", guardado: borradorMeso.actualizado_en as string }
      : null,
    rutinas: (rutinasCliente ?? []).map((r) => ({
      id: r.id as string,
      nombre: (r.nombre as string | null) ?? null,
      activa: !!r.activa,
      semana_actual: (r.semana_actual as number | null) ?? null,
      creada_en: r.creada_en as string,
      empieza_tras: (r.empieza_tras as string | null) ?? null,
      semanas: semanasDelMeso(((r.rutina_dias ?? []) as { semana: number }[]).map((x) => x.semana)),
    })),
    dietas: (historialDietas ?? []) as DietaHistorial[],
    pesos: ((medidas ?? []) as Medida[])
      .filter((m) => m.peso !== null)
      .map((m) => ({ fecha: m.fecha as string, peso: Number(m.peso) })),
    fotos: entradasFotos.map((e) => e.fecha),
    revisionesKcal: (revisiones ?? []).length,
    cuestionarios: new Set((respuestasCuestionario ?? []).map((r) => r.semana as string)).size,
    pagos: (pagosCliente ?? []).map((p) => ({ fecha: p.fecha as string, importe: (p.importe as number | null) ?? null })),
    plan: (perfil.plan as string | null) ?? null,
    renovacion: renovacion
      ? renovacion.vencida
        ? `sin cobrar desde el ${fechaCorta(renovacion.pendiente)}`
        : `renueva ${fechaCorta(renovacion.pendiente)}`
      : null,
    hoyISO: new Date(ahora).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }),
  });
  const mensajeSugerido = claveQueToca ? (mensajesGuardados.find((m) => m.clave === claveQueToca)?.id ?? null) : null;

  /* Acceso a la app: los que diste de alta tú pueden no tener aún su
   * correo, o tenerlo y no haber entrado nunca */
  let acceso: "ok" | "sin" | "pendiente" = "ok";
  {
    const { data: cuenta } = await clienteServicio().auth.admin.getUserById(id);
    const correo = cuenta.user ? (cuenta.user.email ?? null) : (perfil.email as string | null);
    if (esSinAcceso(correo)) acceso = "sin";
    else if (cuenta.user && !cuenta.user.last_sign_in_at) acceso = "pendiente";
  }

  return (
    <FichaCliente
      carpetas={<CarpetasCliente carpetas={carpetas} />}
      acceso={acceso}
      mensajeGuardado={{ datos: datosMensaje, mensajes: mensajesGuardados, sugerido: mensajeSugerido }}
      perfil={perfil as Perfil}
      medidas={(medidas ?? []) as Medida[]}
      alertas={(alertas ?? []) as Alerta[]}
      adherencia={adherencia?.adherencia ?? 0}
      diasEntrenados={diasEntrenados}
      rutina={rutina ? aRutinaUI(rutina as unknown as FilaRutina) : null}
      plantillasRutina={plantillasRutina}
      plantillasDieta={plantillasDieta}
      dieta={(dieta as Dieta | null) ?? null}
      dietaDescanso={(dietaDescanso as Dieta | null) ?? null}
      dietasTurno={(dietasTurno ?? []) as Dieta[]}
      biblioteca={(biblioteca ?? []) as Ejercicio[]}
      alimentos={(alimentos ?? []) as Alimento[]}
      excluidos={(exclusiones ?? []).map((e) => e.alimento_id)}
      ejerciciosExcluidos={(exclusionesEjercicio ?? []).map((e) => e.ejercicio_id)}
      entradasFotos={entradasFotos}
      progresoEntreno={progresoEntreno}
      habitos={(habitos ?? []) as Habito[]}
      registrosHabitos={(registrosHabitos ?? []) as HabitoRegistro[]}
      mensajes={(mensajes ?? []) as Mensaje[]}
      revisiones={(revisiones ?? []) as RevisionKcal[]}
      respuestasCuestionario={
        (respuestasCuestionario ?? []) as unknown as RespuestaRevisionConPregunta[]
      }
      respuestasAlta={(respuestasAlta ?? []) as unknown as RespuestaAltaConPregunta[]}
      ahora={ahora}
      diasHechosSemana={(sesionesSemana ?? [])
        .map((s) => s.dia_id as string | null)
        .filter((d): d is string => !!d)}
      ultimosDiaIds={(ultimaConDia ?? []).map((s) => s.dia_id as string)}
      alternativas={(alternativas ?? []) as Alternativa[]}
      respuestasRapidas={(respuestasRapidas ?? []).map((r) => r.texto as string)}
      notas={(notas ?? []) as NotaCliente[]}
      etiquetas={(todasEtiquetas ?? []).filter((e) => e.cliente_id === id).map((e) => ({ texto: e.texto as string, color: e.color as string }))}
      etiquetasUsadas={[...new Set((todasEtiquetas ?? []).map((e) => e.texto as string))]}
      guias={(guias ?? []) as { id: string; titulo: string }[]}
      mesoPreparado={(mesoPreparado as { id: string; nombre: string } | null) ?? null}
      historialDietas={(historialDietas ?? []) as DietaHistorial[]}
      suplementos={(suplementos ?? []) as Suplemento[]}
      adherenciaDieta={adherenciaDieta(
        (comidasHechas ?? []) as { fecha: string }[],
        ((dieta?.dieta_comidas ?? []) as unknown[]).length,
        new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" })
      )}
    />
  );
}
