import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, Dumbbell, Flame, Scale, Trophy } from "lucide-react";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import { asignarMicrociclos } from "@/lib/microciclos";
import { BarraMesociclo } from "@/componentes/HojaMesociclo";

export const dynamic = "force-dynamic";

type FilaSesion = {
  id: string;
  fecha_inicio: string;
  dia_id: string;
  series_realizadas: {
    kg: number | null;
    reps: number | null;
    completada: boolean;
    tipo: string;
    ejercicio_sustituto_id: string | null;
    ejercicio: { nombre: string } | null;
  }[];
};

const num = (n: number, dec = 1) => n.toLocaleString("es-ES", { maximumFractionDigits: dec });

/**
 * Resumen de un microciclo (semana del mesociclo) que el cliente ya ha
 * cerrado: sesiones, series, volumen frente al anterior, récords y peso
 * medio de esos días. Sale solo al guardar la sesión que lo completa
 * (?nuevo=1) y desde la tarjeta del inicio.
 */
export default async function PaginaMicrociclo({ searchParams }: { searchParams: Promise<{ n?: string; nuevo?: string }> }) {
  const supabase = await crearClienteServidor();
  const user = await obtenerUsuario();
  if (!user) redirect("/login");
  const { n: pedido, nuevo } = await searchParams;

  const { data: rutina } = await supabase
    .from("rutinas")
    .select("id, semana_actual, rutina_dias ( id, semana, opcional )")
    .eq("cliente_id", user.id)
    .eq("activa", true)
    .order("creada_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!rutina) redirect("/inicio");

  const dias = (rutina.rutina_dias ?? []) as { id: string; semana: number; opcional: boolean | null }[];
  const total = Math.max(1, ...dias.map((d) => d.semana));
  const n = Math.min(Math.max(1, Number(pedido) || (rutina.semana_actual as number) - 1), total);
  const obligatorios = dias.filter((d) => d.semana === rutina.semana_actual && !d.opcional).length;
  const infoDia = new Map(dias.map((d) => [d.id, d]));

  const { data } = await supabase
    .from("sesiones")
    .select(
      `id, fecha_inicio, dia_id,
       series_realizadas ( kg, reps, completada, tipo, ejercicio_sustituto_id,
         ejercicio:ejercicios!series_realizadas_ejercicio_fk ( nombre ) )`
    )
    .in("dia_id", dias.map((d) => d.id))
    .order("fecha_inicio");
  const sesiones = (data ?? []) as unknown as FilaSesion[];
  const micro = asignarMicrociclos(
    sesiones.map((s) => ({
      id: s.id,
      fecha: s.fecha_inicio,
      semana: infoDia.get(s.dia_id)?.semana ?? 1,
      opcional: !!infoDia.get(s.dia_id)?.opcional,
    })),
    obligatorios
  );

  const deEsta = sesiones.filter((s) => micro.get(s.id) === n);
  const deAnterior = sesiones.filter((s) => micro.get(s.id) === n - 1);
  const antes = sesiones.filter((s) => (micro.get(s.id) ?? 0) < n);
  const efectivas = (ss: FilaSesion[]) =>
    ss.flatMap((s) => s.series_realizadas ?? []).filter((x) => x.completada && x.tipo !== "calentamiento");
  const volumen = (ss: FilaSesion[]) => efectivas(ss).reduce((a, x) => a + Number(x.kg ?? 0) * (x.reps ?? 0), 0);
  const sesionesHechas = deEsta.filter((s) => !infoDia.get(s.dia_id)?.opcional).length;
  const seriesHechas = efectivas(deEsta).length;
  const vAhora = volumen(deEsta);
  const vAntes = volumen(deAnterior);
  const cambioVol = vAntes > 0 ? Math.round(((vAhora - vAntes) / vAntes) * 100) : null;

  /* Récords: mejor kg de la semana por encima de todo lo anterior */
  const mejorAntes = new Map<string, number>();
  for (const x of efectivas(antes)) {
    if (!x.ejercicio || x.kg === null || x.ejercicio_sustituto_id) continue;
    mejorAntes.set(x.ejercicio.nombre, Math.max(mejorAntes.get(x.ejercicio.nombre) ?? 0, Number(x.kg)));
  }
  const records = new Map<string, { kg: number; reps: number | null }>();
  for (const x of efectivas(deEsta)) {
    if (!x.ejercicio || x.kg === null || x.ejercicio_sustituto_id) continue;
    const nombre = x.ejercicio.nombre;
    const kg = Number(x.kg);
    if (mejorAntes.has(nombre) && kg > mejorAntes.get(nombre)! && kg > (records.get(nombre)?.kg ?? 0)) {
      records.set(nombre, { kg, reps: x.reps });
    }
  }

  /* Peso medio de los días de ese microciclo */
  let pesoMedio: number | null = null;
  if (deEsta.length > 0) {
    const desde = deEsta[0].fecha_inicio.slice(0, 10);
    const hasta = deEsta[deEsta.length - 1].fecha_inicio.slice(0, 10);
    const { data: pesos } = await supabase
      .from("medidas")
      .select("peso")
      .eq("cliente_id", user.id)
      .not("peso", "is", null)
      .gte("fecha", desde)
      .lte("fecha", hasta);
    if (pesos && pesos.length) pesoMedio = pesos.reduce((a, p) => a + Number(p.peso), 0) / pesos.length;
  }

  const siguiente = n < total ? n + 1 : null;
  const tarjetas: [typeof Dumbbell, string, string, string][] = [
    [Dumbbell, "Sesiones", `${sesionesHechas} / ${obligatorios}`, "var(--color-acento)"],
    [Flame, "Volumen", cambioVol === null ? `${num(vAhora / 1000)} t` : `${cambioVol > 0 ? "+" : ""}${cambioVol} %`, cambioVol !== null && cambioVol < 0 ? "var(--color-aviso)" : "var(--color-verde)"],
    [Trophy, "Récords", String(records.size), "var(--color-dorado)"],
    [Scale, "Peso medio", pesoMedio === null ? "–" : `${num(pesoMedio)} kg`, "var(--color-texto-2)"],
  ];

  return (
    <div className="text-center">
      <div className="leading-none mt-2 mb-2 text-[52px]">{nuevo ? "🔥" : "📊"}</div>
      <div className="titulo-tarjeta !mb-1">
        MICROCICLO {n} DE {total}
      </div>
      <h1 className="h1 !mt-0 mb-1">{nuevo ? "¡Semana completada!" : `Tu microciclo ${n}`}</h1>
      <p className="text-texto-2 text-[14px] mb-4">
        {sesionesHechas} {sesionesHechas === 1 ? "sesión" : "sesiones"} · {seriesHechas} series.{" "}
        {siguiente ? `Empiezas el microciclo ${siguiente}.` : "Has terminado el mesociclo."}
      </p>
      <div className="mb-4 px-2">
        <BarraMesociclo semana={siguiente ?? total + 1} total={total} />
      </div>

      <div className="grid grid-cols-2 gap-2 text-left mb-3">
        {tarjetas.map(([Icono, t, v, c]) => (
          <div key={t} className="tarjeta !mb-0 !p-3 min-w-0">
            <div className="flex items-center gap-1.5 text-atenuado text-[11px] font-semibold uppercase tracking-wide">
              <Icono size={13} /> {t}
            </div>
            <div className="text-[22px] font-bold tabular-nums" style={{ color: c }}>
              {v}
            </div>
          </div>
        ))}
      </div>
      {cambioVol !== null && (
        <div className="text-atenuado text-[11.5px] -mt-1 mb-3 text-left">Volumen: kilos × repeticiones, frente al microciclo {n - 1}.</div>
      )}

      {records.size > 0 && (
        <section className="tarjeta text-left">
          <div className="titulo-tarjeta">TUS RÉCORDS</div>
          {[...records.entries()].map(([nombre, r]) => (
            <div key={nombre} className="flex justify-between items-start py-1.5 text-[14px] gap-3">
              <span className="min-w-0 break-words">🏆 {nombre}</span>
              <b className="tabular-nums shrink-0">
                {num(r.kg)} kg{r.reps ? ` × ${r.reps}` : ""}
              </b>
            </div>
          ))}
        </section>
      )}

      <section className="tarjeta text-left">
        <div className="titulo-tarjeta">LO QUE TOCA AHORA</div>
        <p className="text-texto-2 text-[13.5px] leading-relaxed">
          {siguiente
            ? "Mismo plan, una semana más fuerte: intenta sumar una repetición o subir la carga donde llegaste arriba del rango."
            : "Has completado todas las semanas. Tu entrenador te preparará el siguiente mesociclo."}
        </p>
      </section>

      <Link href={siguiente ? "/mi-rutina" : "/inicio"} className="cta flex items-center justify-center gap-1.5">
        <CalendarDays size={16} /> {siguiente ? `Ver mi microciclo ${siguiente}` : "Volver al inicio"}
      </Link>
    </div>
  );
}
