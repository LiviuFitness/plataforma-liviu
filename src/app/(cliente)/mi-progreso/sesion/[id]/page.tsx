import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ListPlus, Trophy } from "lucide-react";
import { aTiempoDeCompletar, cuandoFueCorto, ejerciciosQueFaltan } from "@/lib/completarSesion";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import DuracionSesion from "./DuracionSesion";

/** Días durante los que se puede corregir la duración de una sesión */
const DIAS_CORREGIR_DURACION = 3;
function aTiempoDeCorregir(limite: number, ahora = Date.now()) {
  return ahora < limite;
}

export const dynamic = "force-dynamic";

const EMOJIS: Record<number, string> = { 1: "😖", 2: "😕", 3: "😐", 4: "🙂", 5: "🔥" };
const num = (n: number, dec = 1) => n.toLocaleString("es-ES", { maximumFractionDigits: dec });
const e1rm = (kg: number, reps: number) => kg * (1 + reps / 30);

type Serie = {
  orden: number | null;
  kg: number | null;
  reps: number | null;
  rir: number | null;
  completada: boolean;
  tipo: string;
  notas: string | null;
  ejercicio_sustituto_id: string | null;
  rutina_ejercicios: { orden: number | null } | null;
  ejercicio: { id: string; nombre: string } | null;
};

/**
 * Resumen de una sesión ya hecha, desde el historial de Mi progreso:
 * números de la sesión, cada ejercicio con sus series y cómo quedó frente
 * a la vez anterior que hizo ese mismo día de rutina, y los récords.
 */
export default async function PaginaSesionHecha({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await crearClienteServidor();
  const user = await obtenerUsuario();
  if (!user) redirect("/login");
  const { id } = await params;

  const SELECT_SERIES = `orden, kg, reps, rir, completada, tipo, notas, ejercicio_sustituto_id,
    rutina_ejercicios ( orden ), ejercicio:ejercicios!series_realizadas_ejercicio_fk ( id, nombre )`;

  const { data: sesion } = await supabase
    .from("sesiones")
    .select(`id, dia_id, fecha_inicio, fecha_fin, notas_cliente, sensacion, prs_pre, expres,
      rutina_dias ( nombre ), series_realizadas ( ${SELECT_SERIES} )`)
    .eq("id", id)
    .eq("cliente_id", user.id)
    .maybeSingle();
  if (!sesion) notFound();

  const series = ((sesion.series_realizadas ?? []) as unknown as Serie[]).filter((s) => s.completada);
  const efectivas = series.filter((s) => s.tipo !== "calentamiento");

  /* Las sesiones de antes: la anterior de este mismo día (para comparar)
   * y todas las previas (para saber qué es récord) */
  const { data: previas } = await supabase
    .from("sesiones")
    .select(`id, dia_id, fecha_inicio, series_realizadas ( ${SELECT_SERIES} )`)
    .eq("cliente_id", user.id)
    .lt("fecha_inicio", sesion.fecha_inicio)
    .order("fecha_inicio", { ascending: false })
    .limit(200);
  const anteriorMismoDia = (previas ?? []).find((p) => sesion.dia_id && p.dia_id === sesion.dia_id) ?? null;

  /* Nombres de los ejercicios hechos con sustituto («máquina ocupada») */
  const idsSust = [...new Set(series.map((s) => s.ejercicio_sustituto_id).filter((x): x is string => !!x))];
  const nombreSust = new Map<string, string>();
  if (idsSust.length) {
    const { data } = await supabase.from("ejercicios").select("id, nombre").in("id", idsSust);
    for (const e of data ?? []) nombreSust.set(e.id as string, e.nombre as string);
  }
  const claveEj = (s: Serie) => s.ejercicio_sustituto_id ?? s.ejercicio?.id ?? "";
  const nombreEj = (s: Serie) =>
    (s.ejercicio_sustituto_id ? nombreSust.get(s.ejercicio_sustituto_id) : null) ?? s.ejercicio?.nombre ?? "Ejercicio";

  /* Ejercicios en el orden de la rutina, con sus series */
  const grupos = new Map<string, { nombre: string; orden: number; series: Serie[]; sustituto: boolean }>();
  for (const s of series) {
    const k = claveEj(s);
    if (!k) continue;
    const g = grupos.get(k) ?? { nombre: nombreEj(s), orden: s.rutina_ejercicios?.orden ?? 999, series: [], sustituto: !!s.ejercicio_sustituto_id };
    g.series.push(s);
    grupos.set(k, g);
  }
  for (const g of grupos.values()) g.series.sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  const ejercicios = [...grupos.entries()].sort((a, b) => a[1].orden - b[1].orden);

  const mejor = (lista: Serie[]) =>
    lista
      .filter((s) => s.tipo !== "calentamiento" && s.kg !== null && s.reps !== null && s.completada)
      .reduce<Serie | null>((m, s) => (!m || e1rm(Number(s.kg), Number(s.reps)) > e1rm(Number(m.kg), Number(m.reps)) ? s : m), null);

  const seriesAnterior = ((anteriorMismoDia?.series_realizadas ?? []) as unknown as Serie[]).filter((s) => s.completada);
  const maxPrevio = new Map<string, number>();
  for (const p of previas ?? [])
    for (const s of (p.series_realizadas ?? []) as unknown as Serie[]) {
      if (!s.completada || s.tipo === "calentamiento" || s.kg === null) continue;
      const k = claveEj(s);
      maxPrevio.set(k, Math.max(maxPrevio.get(k) ?? 0, Number(s.kg)));
    }

  const tonelaje = efectivas.reduce((t, s) => t + Number(s.kg ?? 0) * Number(s.reps ?? 0), 0);
  const reps = efectivas.reduce((t, s) => t + Number(s.reps ?? 0), 0);
  const minutos =
    sesion.fecha_fin && sesion.fecha_inicio
      ? Math.round((new Date(sesion.fecha_fin).getTime() - new Date(sesion.fecha_inicio).getTime()) / 60000)
      : null;
  const fecha = new Date(sesion.fecha_inicio).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Madrid",
  });
  const nombreDia = (sesion.rutina_dias as unknown as { nombre: string } | null)?.nombre ?? "Entreno";

  /* ¿Le faltaron ejercicios y aún está a tiempo de completarlos? Y si
   * ya la completó otro día, cuándo (sin la columna aún: no se enseña) */
  const [{ data: diaFila }, { data: hechas }, { data: marca }, { data: filaKcal }] = await Promise.all([
    supabase.from("rutina_dias").select("rutina_ejercicios ( id, orden, ejercicios ( nombre ) )").eq("id", sesion.dia_id).maybeSingle(),
    supabase.from("series_realizadas").select("rutina_ejercicio_id, completada").eq("sesion_id", sesion.id),
    supabase.from("sesiones").select("completada_en").eq("id", sesion.id).maybeSingle(),
    /* Aparte: si faltara la columna, el resto de la página sigue igual */
    supabase.from("sesiones").select("kcal, kcal_reloj").eq("id", sesion.id).maybeSingle(),
  ]);
  const kcalFila = filaKcal as { kcal?: number | null; kcal_reloj?: boolean } | null;
  const kcalEstimada = kcalFila?.kcal != null && !kcalFila.kcal_reloj ? kcalFila.kcal : null;
  /* Corregir la duración (si se quedó el reloj corriendo): unos días */
  const limiteCorregir = new Date(sesion.fecha_inicio).getTime() + DIAS_CORREGIR_DURACION * 86400000;
  const duracionEditable = minutos !== null && aTiempoDeCorregir(limiteCorregir);
  const hastaCorregir = new Date(limiteCorregir).toLocaleDateString("es-ES", { weekday: "long", timeZone: "Europe/Madrid" });
  const ejDia = ((diaFila?.rutina_ejercicios ?? []) as unknown as { id: string; orden: number; ejercicios: { nombre: string } | null }[])
    .slice()
    .sort((a, b) => a.orden - b.orden);
  const faltanIds = aTiempoDeCompletar(sesion.fecha_inicio)
    ? ejerciciosQueFaltan(
        ejDia.map((e) => e.id),
        (hechas ?? []) as { rutina_ejercicio_id: string | null; completada: boolean }[]
      )
    : [];
  const faltanNombres = ejDia.filter((e) => faltanIds.includes(e.id)).map((e) => e.ejercicios?.nombre ?? "Ejercicio");
  const completadaEn = (marca as { completada_en?: string | null } | null)?.completada_en ?? null;

  const records = ejercicios
    .map(([k, g]) => {
      const m = mejor(g.series);
      const antes = maxPrevio.get(k);
      return m && antes !== undefined && Number(m.kg) > antes ? { nombre: g.nombre, antes, kg: Number(m.kg) } : null;
    })
    .filter((r): r is { nombre: string; antes: number; kg: number } => !!r);

  return (
    <div className="anim-aparecer">
      <Link href="/mi-progreso" className="mini mb-4" aria-label="Volver a Mi progreso">
        <ArrowLeft size={16} />
      </Link>
      <div className="text-atenuado text-[13px] first-letter:uppercase">{fecha}</div>
      <h1 className="h1 !mt-0.5 !mb-1">{nombreDia}</h1>
      {completadaEn && (
        <div className="text-atenuado text-[12.5px] mb-2">Completada después, {cuandoFueCorto(completadaEn)}</div>
      )}
      {faltanNombres.length > 0 && (
        <Link
          href={`/sesion/${sesion.dia_id}?completar=${sesion.id}`}
          className="tarjeta tarjeta-acento !mb-4 flex items-center gap-3 anim-pulsable"
        >
          <ListPlus size={20} className="text-acento shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-bold text-[14.5px] leading-tight">Completar lo que faltó</div>
            <div className="text-atenuado text-[12.5px] leading-snug break-words">{faltanNombres.join(", ")}</div>
          </div>
        </Link>
      )}
      {(sesion.prs_pre != null || sesion.sensacion != null || sesion.expres) && (
        <div className="sub mb-4 flex items-center gap-2">
          {sesion.prs_pre != null && <span>Llegaste {EMOJIS[sesion.prs_pre]}</span>}
          {sesion.prs_pre != null && sesion.sensacion != null && <span>→</span>}
          {sesion.sensacion != null && <span>acabaste {EMOJIS[sesion.sensacion]}</span>}
          {sesion.expres && <span className="text-acento font-semibold">· ⚡ exprés</span>}
        </div>
      )}

      <div className={`grid grid-flow-row-dense ${minutos !== null ? "grid-cols-3" : "grid-cols-2"} gap-2.5 mb-4`}>
        <div className="tarjeta !mb-0 !p-3 text-center">
          <div className="num-grande !text-[24px] tabular-nums">
            {tonelaje >= 1000 ? `${num(tonelaje / 1000)} t` : `${num(tonelaje, 0)}`}
          </div>
          <div className="texto-secundario">{tonelaje >= 1000 ? "levantadas" : "kg movidos"}</div>
        </div>
        {minutos !== null && (
          <DuracionSesion
            sesionId={sesion.id}
            fechaInicio={sesion.fecha_inicio}
            minutos={minutos}
            editable={duracionEditable}
            hasta={`el ${hastaCorregir}`}
            kcal={kcalEstimada}
          />
        )}
        <div className="tarjeta !mb-0 !p-3 text-center">
          <div className="num-grande !text-[24px] tabular-nums">{efectivas.length}</div>
          <div className="texto-secundario">series · {reps} reps</div>
        </div>
      </div>

      {records.length > 0 && (
        <section className="tarjeta tarjeta-dorado">
          <div className="titulo-tarjeta !text-dorado flex items-center gap-1.5">
            <Trophy size={13} /> Récords de este día
          </div>
          {records.map((r) => (
            <div key={r.nombre} className="flex justify-between items-center gap-2 py-1.5 border-b border-borde last:border-0 text-[13.5px]">
              <span className="min-w-0 leading-tight break-words">{r.nombre}</span>
              <span className="shrink-0">
                <span className="text-atenuado">{num(r.antes, 2)} kg → </span>
                <b className="text-dorado cifra-record text-[17px]">{num(r.kg, 2)} kg</b>
              </span>
            </div>
          ))}
        </section>
      )}

      {sesion.notas_cliente?.trim() && (
        <section className="tarjeta">
          <div className="titulo-tarjeta">Tu nota</div>
          <p className="text-texto-2 text-[14px] leading-relaxed whitespace-pre-line">{sesion.notas_cliente}</p>
        </section>
      )}

      <section className="tarjeta">
        <div className="titulo-tarjeta">Ejercicios</div>
        {ejercicios.length === 0 && <div className="text-atenuado text-[13.5px]">No hay series apuntadas en esta sesión.</div>}
        {ejercicios.map(([k, g], i) => {
          const m = mejor(g.series);
          const antes = mejor(seriesAnterior.filter((s) => claveEj(s) === k));
          let cambio: { texto: string; bueno: boolean } | null = null;
          if (m && antes) {
            const dKg = Number(m.kg) - Number(antes.kg);
            const dReps = Number(m.reps) - Number(antes.reps);
            if (dKg !== 0) cambio = { texto: `${dKg > 0 ? "+" : "−"}${num(Math.abs(dKg), 2)} kg`, bueno: dKg > 0 };
            else if (dReps !== 0) cambio = { texto: `${dReps > 0 ? "+" : "−"}${Math.abs(dReps)} rep`, bueno: dReps > 0 };
            else cambio = { texto: "igual", bueno: false };
          }
          return (
            <div key={k} className={`py-3 ${i ? "border-t border-borde" : ""}`}>
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <span className="font-semibold text-[14.5px] leading-tight min-w-0 break-words">
                  {g.nombre}
                  {g.sustituto && <span className="text-atenuado font-normal text-[12px]"> · sustituto</span>}
                </span>
                {cambio && (
                  <span className={`text-[12.5px] font-bold shrink-0 ${cambio.bueno ? "text-verde" : "text-atenuado"}`}>
                    {cambio.texto}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {g.series.map((s, j) => (
                  <span
                    key={j}
                    className={`text-[13px] tabular-nums rounded-lg px-2 py-1 border ${
                      s.tipo === "calentamiento" ? "border-borde text-atenuado" : "border-borde-2 bg-campo"
                    }`}
                  >
                    {s.kg !== null ? `${num(Number(s.kg), 2)}×` : ""}
                    {s.reps ?? "—"}
                    {s.rir !== null && s.tipo !== "calentamiento" && <span className="text-atenuado text-[11px]"> @{s.rir}</span>}
                    {s.tipo === "calentamiento" && <span className="text-[11px]"> cal.</span>}
                    {(s.tipo === "dropset" || s.tipo === "fallo") && <span className="text-acento text-[11px]"> {s.tipo}</span>}
                  </span>
                ))}
              </div>
              {antes && (
                <div className="text-atenuado text-[12px] mt-1.5">
                  La vez anterior: {num(Number(antes.kg), 2)}×{antes.reps}
                </div>
              )}
              {g.series.some((s) => s.notas?.trim()) && (
                <div className="text-atenuado text-[12.5px] mt-1 italic">
                  {g.series.map((s) => s.notas?.trim()).filter(Boolean).join(" · ")}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
