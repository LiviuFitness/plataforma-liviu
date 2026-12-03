"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  Copy,
  CopyPlus,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { copiarRutina } from "@/lib/copiarPlan";
import { avisarCambio } from "@/lib/avisos";
import { candidatos } from "@/lib/alternativasMeso";
import { esRir } from "@/lib/rutinas";
import AvatarEjercicio from "@/componentes/AvatarEjercicio";
import type { PlantillaResumen } from "@/componentes/AsignarPlantilla";
import type { Ejercicio, EjercicioUI, RutinaUI } from "@/lib/tipos";

/** "Mesociclo 2" → "Mesociclo 3"; si no lleva número ("TORSO A - PIERNA A…"), "Mesociclo 2" */
function nombreSiguiente(nombre: string): string {
  const m = nombre.match(/^(.*?)(\d+)(\D*)$/);
  return m && /meso/i.test(nombre) ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : "Mesociclo 2";
}

/** "TORSO A" → "Torso A" (sus días vienen en mayúsculas del Excel) */
const bonito = (s: string) =>
  s === s.toUpperCase()
    ? s
        .split(" ")
        /* Las siglas y la letra del día se quedan: "MMA", "Torso A" */
        .map((w, i) => (w.length <= 3 ? w : i === 0 ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase()))
        .join(" ")
    : s;

/** "3×5-8 · RIR 1-2" */
function pauta(e: EjercicioUI): string {
  const s = e.series.filter((x) => x.tipo !== "calentamiento");
  if (s.length === 0) return "sin pautar";
  const p = s[0];
  return `${s.length}×${p.reps || "?"}${p.rir ? ` · ${esRir(p.rir) ? "RIR " : ""}${p.rir}` : ""}`;
}

/** "Press de banca inclinado 30º con mancuernas" → "press de banca inclinado 30º" */
const corto = (s: string) => {
  const t = s.split(/\s+(?:con|en|desde|sentad[oa]|tumbad[oa]|de pie)\s+/i)[0].trim();
  return t.charAt(0).toLowerCase() + t.slice(1);
};

/** La frase del objetivo según el del cliente (el de su ficha) */
function fraseObjetivo(obj: string | null | undefined): string {
  const t = (obj ?? "").toLowerCase();
  if (t.includes("grasa")) return "Pérdida de grasa: mantener fuerza y masa muscular";
  if (t.includes("recomp")) return "Recomposición: ganar fuerza mientras baja la grasa";
  if (t.includes("ganancia") || t.includes("masa") || t.includes("volumen")) return "Ganancia muscular: subir cargas y volumen";
  return obj?.trim() ? `${obj.trim()}: seguir progresando` : "Seguir progresando";
}

/**
 * Propuesta de objetivo para el siguiente mesociclo, con lo que ya hay en
 * la app: el objetivo del cliente, sus días y los ejercicios que no han
 * mejorado en sus últimas 3 sesiones (fuerza estimada, Epley) respecto a
 * su mejor marca anterior del mesociclo.
 */
export function proponerObjetivo(
  objCliente: string | null | undefined,
  diasOblig: number,
  sesiones: { fecha_inicio: string; series_realizadas: { ejercicio_id: string | null; kg: number | null; reps: number | null; completada: boolean; tipo: string }[] }[],
  nombres: Map<string, string>
): string {
  const porEj = new Map<string, number[]>();
  for (const s of [...sesiones].sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio))) {
    const mejor = new Map<string, number>();
    for (const x of s.series_realizadas ?? []) {
      if (!x.ejercicio_id || !x.completada || x.tipo === "calentamiento" || !x.kg || !x.reps) continue;
      const e1 = Number(x.kg) * (1 + Number(x.reps) / 30);
      mejor.set(x.ejercicio_id, Math.max(mejor.get(x.ejercicio_id) ?? 0, e1));
    }
    for (const [ej, v] of mejor) porEj.set(ej, [...(porEj.get(ej) ?? []), v]);
  }
  const estancados = [...porEj]
    .filter(([ej, v]) => nombres.has(ej) && v.length >= 4 && Math.max(...v.slice(-3)) <= Math.max(...v.slice(0, -3)))
    .map(([ej]) => corto(nombres.get(ej)!))
    .slice(0, 3);
  const base = `${fraseObjetivo(objCliente)} en ${diasOblig} ${diasOblig === 1 ? "día" : "días"}.`;
  return estancados.length
    ? `${base} Rotar lo que se estancó (${estancados.join(", ")}) y subir cargas en el resto.`
    : `${base} Subir cargas con la misma pauta.`;
}

type Origen = "anterior" | "plantilla";
type Cuando = "al_terminar" | "ya";

interface Fila {
  clave: string;
  ejercicio: EjercicioUI;
}

/**
 * Nuevo mesociclo en 3 pasos, como lo hace Liviu en su Excel:
 *  1. Base: cabecera (nombre, objetivo —con una propuesta de la app que él
 *     edita—, comentarios) y cómo empieza: como el anterior, desde una
 *     plantilla o con IA.
 *  2. Ejercicios: todo se mantiene; él cambia lo que quiera («Cambiar…»
 *     busca en la biblioteca) y puede renombrar cada día. La pauta
 *     (series, reps, RIR) se conserva. Sin propuestas automáticas: Liviu
 *     las quitó el 3-dic-2026.
 *  3. Crear: resumen y cuándo empieza (al terminar su semana 12 o ya).
 * El mesociclo anterior queda guardado en su historial.
 */
export default function SiguienteMesociclo({
  rutina,
  clienteId,
  biblioteca,
  excluidos,
  plantillas,
  preparado,
  onConIA,
  objetivoCliente,
}: {
  rutina: RutinaUI;
  clienteId: string;
  /** El objetivo de su ficha ("Pérdida de grasa"…), para la propuesta */
  objetivoCliente?: string | null;
  biblioteca: Ejercicio[];
  excluidos: string[];
  plantillas: PlantillaResumen[];
  /** Mesociclo ya preparado que espera a que termine este */
  preparado: { id: string; nombre: string } | null;
  onConIA: () => void;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [paso, setPaso] = useState(0);
  const [nombre, setNombre] = useState(() => nombreSiguiente(rutina.nombre));
  const [objetivo, setObjetivo] = useState("");
  /** La propuesta de la app para el objetivo ("" mientras se calcula) */
  const [propuestaObj, setPropuestaObj] = useState("");
  /** orden del día → nombre nuevo */
  const [nombresDias, setNombresDias] = useState<Map<number, string>>(new Map());
  const [renombrando, setRenombrando] = useState<string | null>(null);
  const [comentarios, setComentarios] = useState(rutina.notas ?? "");
  const [origen, setOrigen] = useState<Origen>("anterior");
  const [plantillaId, setPlantillaId] = useState<string | null>(null);
  const [diaVisto, setDiaVisto] = useState(0);
  /** clave → id elegido (alternativa propuesta u otro); ausente = se mantiene */
  const [elegidos, setElegidos] = useState<Map<string, string> | null>(null);
  const [buscando, setBuscando] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [cuando, setCuando] = useState<Cuando>("al_terminar");
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState("");

  const total = Math.max(1, ...rutina.dias.map((d) => d.semana));
  const primera = Math.min(...rutina.dias.map((d) => d.semana));
  const alFinal = rutina.semana_actual >= total - 1;
  const porId = useMemo(() => new Map(biblioteca.map((e) => [e.id, e])), [biblioteca]);

  /* Los días de la primera semana: la plantilla de todas las demás */
  const dias = useMemo(() => rutina.dias.filter((d) => d.semana === primera), [rutina.dias, primera]);
  const filasPorDia = useMemo(
    () =>
      dias.map((d) => {
        const vistos = new Set<string>();
        return d.ejercicios
          .filter((e) => (vistos.has(e.ejercicio_id) ? false : (vistos.add(e.ejercicio_id), true)))
          .map((e): Fila => ({ clave: `${d.orden}:${e.ejercicio_id}`, ejercicio: e }));
      }),
    [dias]
  );
  const filas = filasPorDia.flat();
  const enRutina = useMemo(() => new Set(rutina.dias.flatMap((d) => d.ejercicios.map((e) => e.ejercicio_id))), [rutina.dias]);

  function empezar() {
    setAbierto(true);
    setPaso(0);
    setError("");
    setBuscando(null);
    setRenombrando(null);
    /* Todo se mantiene: cambia él lo que quiera */
    setElegidos(new Map());
    setNombresDias(new Map());
    /* La propuesta de objetivo: con sus sesiones de este mesociclo */
    const nombres = new Map(rutina.dias.flatMap((d) => d.ejercicios.map((e) => [e.ejercicio_id, e.nombre] as const)));
    const oblig = dias.filter((x) => !x.opcional).length;
    void crearClienteNavegador()
      .from("sesiones")
      .select("fecha_inicio, series_realizadas ( ejercicio_id, kg, reps, completada, tipo )")
      .in("dia_id", rutina.dias.map((x) => x.id))
      .then(({ data }) => {
        const p = proponerObjetivo(objetivoCliente, oblig, (data ?? []) as unknown as Parameters<typeof proponerObjetivo>[2], nombres);
        setPropuestaObj(p);
        /* Solo si no ha escrito nada aún */
        setObjetivo((o) => (o.trim() ? o : p));
      });
  }

  const nombreDia = (x: { orden: number; nombre: string }) => nombresDias.get(x.orden) ?? x.nombre;

  const cambiados = elegidos ? filas.filter((f) => elegidos.has(f.clave)).length : 0;
  const usados = new Set([...(elegidos?.values() ?? [])]);

  function elegir(clave: string, id: string | null) {
    setElegidos((m) => {
      const n = new Map(m ?? []);
      if (id) n.set(clave, id);
      else n.delete(clave);
      return n;
    });
  }

  function opcionesOtro(f: Fila): Ejercicio[] {
    const original = porId.get(f.ejercicio.ejercicio_id);
    const q = texto.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    const prohibidos = new Set([...enRutina, ...excluidos, ...[...usados].filter((id) => id !== elegidos?.get(f.clave))]);
    if (!q && original) return candidatos(original, biblioteca, prohibidos).slice(0, 8);
    return biblioteca
      .filter((e) => !prohibidos.has(e.id))
      .filter((e) =>
        `${e.nombre} ${e.grupo_muscular}`.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").includes(q)
      )
      .slice(0, 12);
  }

  async function crear() {
    if (!nombre.trim()) return;
    setCreando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const esperar = cuando === "al_terminar";
    const destino = {
      nombre: nombre.trim(),
      cliente_id: clienteId,
      es_plantilla: false,
      activa: false,
      notas: comentarios.trim() || null,
      objetivo: objetivo.trim() || null,
      ...(esperar ? { empieza_tras: rutina.id } : {}),
    };
    const nuevaId =
      origen === "plantilla" && plantillaId
        ? await copiarRutina(supabase, plantillaId, destino, { semanaInicial: 1 })
        : await copiarRutina(supabase, rutina.id, destino, {
            semanaInicial: primera,
            cambiarEjercicio: new Map(elegidos ?? []),
            renombrarDia: nombresDias,
          });
    if (!nuevaId) {
      setCreando(false);
      setError("No se ha podido crear. Inténtalo de nuevo.");
      return;
    }
    if (!esperar) {
      /* La nueva pasa a ser la activa; la anterior queda guardada */
      const { error: e1 } = await supabase.from("rutinas").update({ activa: false }).eq("id", rutina.id);
      const { error: e2 } = e1 ? { error: e1 } : await supabase.from("rutinas").update({ activa: true }).eq("id", nuevaId);
      if (e2) {
        await supabase.from("rutinas").update({ activa: true }).eq("id", rutina.id);
        await supabase.from("rutinas").delete().eq("id", nuevaId);
        setCreando(false);
        setError("No se ha podido activar. Inténtalo de nuevo.");
        return;
      }
      avisarCambio(clienteId, "rutina");
    }
    /* Si ya había uno esperando, lo sustituye */
    if (esperar && preparado) await supabase.from("rutinas").delete().eq("id", preparado.id);
    setCreando(false);
    setAbierto(false);
    router.refresh();
  }

  async function empezarYa() {
    if (!preparado) return;
    setCreando(true);
    const supabase = crearClienteNavegador();
    const { error: e1 } = await supabase.from("rutinas").update({ activa: false }).eq("id", rutina.id);
    const { error: e2 } = e1
      ? { error: e1 }
      : await supabase.from("rutinas").update({ activa: true, empieza_tras: null }).eq("id", preparado.id);
    if (e2) await supabase.from("rutinas").update({ activa: true }).eq("id", rutina.id);
    else avisarCambio(clienteId, "rutina");
    setCreando(false);
    router.refresh();
  }

  async function descartar() {
    if (!preparado || !confirm(`¿Borrar «${preparado.nombre}»? Todavía no ha empezado.`)) return;
    setCreando(true);
    await crearClienteNavegador().from("rutinas").delete().eq("id", preparado.id);
    setCreando(false);
    router.refresh();
  }

  const diasOblig = dias.filter((d) => !d.opcional);
  const diasOpc = dias.filter((d) => d.opcional);
  const plantilla = plantillas.find((p) => p.id === plantillaId);
  const pasos = origen === "plantilla" ? ["Base", "Crear"] : ["Base", "Ejercicios", "Crear"];
  const pasoVisible = origen === "plantilla" && paso === 2 ? 1 : paso;
  const d = filasPorDia[Math.min(diaVisto, filasPorDia.length - 1)] ?? [];

  return (
    <>
      {preparado ? (
        <div className="w-full rounded-[12px] px-3.5 py-3 mb-3 border bg-verde/10 border-verde/40">
          <div className="flex items-center gap-3">
            <CalendarClock size={18} className="text-verde shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block text-[14px] font-semibold break-words">{preparado.nombre} preparado</span>
              <span className="block text-atenuado text-[12px]">
                Empieza solo al terminar su semana {total} · va por la {rutina.semana_actual}
              </span>
            </span>
          </div>
          <div className="flex gap-2 mt-2.5">
            <button className="chip flex-1 justify-center" onClick={() => void empezarYa()} disabled={creando}>
              Empezar ya
            </button>
            <button className="chip flex-1 justify-center" onClick={empezar} disabled={creando}>
              Rehacer
            </button>
            <button className="chip justify-center !text-peligro" onClick={() => void descartar()} disabled={creando}>
              Borrar
            </button>
          </div>
        </div>
      ) : (
        <button
          className={`w-full flex items-center gap-3 rounded-[12px] px-3.5 py-3 mb-3 text-left cursor-pointer anim-pulsable border ${
            alFinal ? "bg-morado/10 border-morado/50" : "bg-panel border-borde"
          }`}
          onClick={empezar}
        >
          <CalendarClock size={18} className={alFinal ? "text-morado shrink-0" : "text-atenuado shrink-0"} />
          <span className="flex-1 min-w-0">
            <span className="block text-[14px] font-semibold">Nuevo mesociclo</span>
            <span className="block text-atenuado text-[12px]">
              Va por la semana {rutina.semana_actual} de {total}
              {alFinal ? " · toca preparar el siguiente" : ""}
            </span>
          </span>
          <CopyPlus size={16} className="text-acento shrink-0" />
        </button>
      )}

      {abierto && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-50 flex items-end justify-center anim-fondo-aparece"
          onClick={() => !creando && setAbierto(false)}
        >
          <div
            className="w-full max-w-[560px] max-h-[92dvh] overflow-y-auto overflow-x-hidden bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] anim-hoja-sube"
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 18px)" }}
          >
            <div className="flex items-start gap-3 mb-3">
              <div className="flex-1 min-w-0">
                <div className="font-bold text-[16px]">Nuevo mesociclo</div>
                <div className="text-atenuado text-[12.5px] leading-snug">
                  {paso === 1
                    ? "Todo se mantiene: cambia tú los ejercicios que quieras y renombra los días."
                    : `Va por la semana ${rutina.semana_actual} de ${total} de «${rutina.nombre}».`}
                </div>
              </div>
              <button className="ghost shrink-0 !px-2" onClick={() => setAbierto(false)} disabled={creando} aria-label="Cerrar">
                <X size={20} />
              </button>
            </div>

            {/* Pasos */}
            <div className="flex gap-1.5 mb-4">
              {pasos.map((t, i) => (
                <div key={t} className="flex-1 min-w-0">
                  <div className={`h-1 rounded-full mb-1 ${i <= pasoVisible ? "bg-acento" : "bg-borde-2"}`} />
                  <div className={`text-[11px] font-semibold ${i === pasoVisible ? "text-white" : "text-atenuado"}`}>
                    {i + 1}. {t}
                  </div>
                </div>
              ))}
            </div>

            {/* ---------- 1 · BASE ---------- */}
            {paso === 0 && (
              <>
                <div className="titulo-tarjeta !mb-1.5">CABECERA (COMO EN TU EXCEL)</div>
                <label className="block text-atenuado text-[12px] font-semibold mb-1">Nombre</label>
                <input className="input !mb-2.5" value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} />
                <label className="block text-atenuado text-[12px] font-semibold mb-1">Objetivo del mesociclo</label>
                <textarea
                  className="input !mb-1"
                  rows={3}
                  value={objetivo}
                  maxLength={300}
                  placeholder={propuestaObj ? "" : "Preparando una propuesta…"}
                  onChange={(e) => setObjetivo(e.target.value)}
                />
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-2.5 text-[12px] text-atenuado">
                  {propuestaObj && objetivo === propuestaObj ? (
                    <>
                      <span className="inline-flex items-center gap-1 text-acento font-semibold">
                        <Sparkles size={12} /> Propuesta de la app
                      </span>
                      <span>· cámbiala como quieras</span>
                      <button className="text-acento font-semibold py-1 cursor-pointer" onClick={() => setObjetivo("")}>
                        Borrar
                      </button>
                    </>
                  ) : (
                    propuestaObj && (
                      <button className="inline-flex items-center gap-1 text-acento font-semibold py-1 cursor-pointer" onClick={() => setObjetivo(propuestaObj)}>
                        <Sparkles size={12} /> Usar la propuesta de la app
                      </button>
                    )
                  )}
                </div>
                <label className="block text-atenuado text-[12px] font-semibold mb-1">Comentarios para el cliente</label>
                <textarea
                  className="input !mb-4"
                  rows={3}
                  value={comentarios}
                  placeholder="Ej.: sesiones en secuencia. RIR 1-2 la primera serie, RIR 1 el resto."
                  onChange={(e) => setComentarios(e.target.value)}
                />

                <div className="titulo-tarjeta !mb-1.5">¿CÓMO LO EMPIEZAS?</div>
                {(
                  [
                    ["anterior", RefreshCw, "Como el anterior", "Mismos días, ejercicios y pauta. En el paso 2 cambias tú lo que quieras."],
                    ["plantilla", Copy, "Desde una plantilla", plantillas.length ? "Tus plantillas de la Biblioteca." : "Aún no tienes plantillas de entreno."],
                    ["ia", Sparkles, "Crear rutina con IA", "Te hace un borrador que revisas tú."],
                  ] as const
                ).map(([v, Icono, t, s]) => {
                  const activo = origen === v;
                  return (
                    <button
                      key={v}
                      className={`w-full text-left rounded-[12px] border p-3 mb-2 flex gap-3 items-start cursor-pointer ${
                        activo ? "border-acento bg-acento/10" : "border-borde bg-panel"
                      }`}
                      disabled={v === "plantilla" && plantillas.length === 0}
                      onClick={() => {
                        if (v === "ia") {
                          setAbierto(false);
                          onConIA();
                          return;
                        }
                        setOrigen(v);
                      }}
                    >
                      <span className="w-9 h-9 rounded-full grid place-items-center shrink-0 bg-acento/15">
                        <Icono size={17} className="text-acento" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold text-[14px] leading-snug">
                          {t}
                          {v === "anterior" && <span className="ml-1.5 text-[11px] font-bold text-acento">· tu manera</span>}
                        </span>
                        <span className="block text-atenuado text-[12.5px] leading-snug mt-0.5">{s}</span>
                      </span>
                    </button>
                  );
                })}
                {origen === "plantilla" && (
                  <div className="superficie px-3 mb-2">
                    {plantillas.map((p) => (
                      <button
                        key={p.id}
                        className="w-full flex items-center gap-2.5 py-2.5 border-b border-borde last:border-0 text-left cursor-pointer"
                        onClick={() => setPlantillaId(p.id)}
                      >
                        <span
                          className={`w-5 h-5 rounded-full border-2 grid place-items-center shrink-0 ${plantillaId === p.id ? "border-acento" : "border-borde-2"}`}
                        >
                          {plantillaId === p.id && <span className="w-2.5 h-2.5 rounded-full bg-acento" />}
                        </span>
                        <span className="flex-1 min-w-0 text-[13.5px] break-words">{p.nombre}</span>
                        <span className="text-atenuado text-[12px] shrink-0">{p.detalle}</span>
                      </button>
                    ))}
                  </div>
                )}
                <button
                  className="cta !mb-0 mt-2 flex items-center justify-center gap-1.5"
                  disabled={!nombre.trim() || (origen === "plantilla" && !plantillaId)}
                  onClick={() => setPaso(origen === "plantilla" ? 2 : 1)}
                >
                  {origen === "plantilla" ? "Siguiente: revisar y crear" : "Siguiente: ejercicios"} <ArrowRight size={16} />
                </button>
              </>
            )}

            {/* ---------- 2 · EJERCICIOS ---------- */}
            {paso === 1 && elegidos && (
              <>
                <div className="flex items-baseline justify-between gap-2 mb-2">
                  <div className="titulo-tarjeta !mb-0">EJERCICIOS</div>
                  <div className="text-[12.5px] tabular-nums shrink-0">
                    <b className="text-verde">{cambiados}</b>
                    <span className="text-atenuado"> de {filas.length} cambiados</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {dias.map((x, i) => (
                    <button
                      key={x.id}
                      onClick={() => {
                        setDiaVisto(i);
                        setBuscando(null);
                        setRenombrando(null);
                      }}
                      className={`chip shrink-0 ${i === diaVisto ? "chip-activo" : ""}`}
                    >
                      {bonito(nombreDia(x))}
                    </button>
                  ))}
                </div>

                {/* El nombre del día, que se puede cambiar */}
                {(() => {
                  const x = dias[Math.min(diaVisto, dias.length - 1)];
                  if (!x) return null;
                  const guardar = () => {
                    const t = (renombrando ?? "").trim();
                    setNombresDias((m) => {
                      const n = new Map(m);
                      if (t && t !== bonito(x.nombre)) n.set(x.orden, t);
                      else n.delete(x.orden);
                      return n;
                    });
                    setRenombrando(null);
                  };
                  return renombrando !== null ? (
                    <div className="flex gap-2 mb-3">
                      <input
                        className="input !mb-0 flex-1 min-w-0 font-semibold"
                        value={renombrando}
                        maxLength={40}
                        autoFocus
                        aria-label="Nombre del día"
                        onChange={(e) => setRenombrando(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && guardar()}
                      />
                      <button className="chip justify-center shrink-0 !text-acento" onClick={guardar}>
                        Guardar
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 mb-3">
                      <div className="flex-1 min-w-0 font-bold text-[16px] leading-snug break-words">{bonito(nombreDia(x))}</div>
                      <button className="chip !inline-flex items-center justify-center shrink-0 gap-1.5 whitespace-nowrap" onClick={() => setRenombrando(bonito(nombreDia(x)))}>
                        <Pencil size={14} /> Renombrar
                      </button>
                    </div>
                  );
                })()}

                {d.map((f) => {
                  const nuevoId = elegidos.get(f.clave) ?? null;
                  const alt = porId.get(nuevoId ?? "") ?? null;
                  const cambia = !!nuevoId;
                  const abiertoOtro = buscando === f.clave;
                  return (
                    <section key={f.clave} className="tarjeta !p-3 !mb-2.5">
                      <div className={`flex gap-2.5 items-start ${cambia ? "opacity-50" : ""}`}>
                        <AvatarEjercicio videoUrl={f.ejercicio.video_url ?? null} tamano={34} />
                        <div className="flex-1 min-w-0">
                          <div className={`text-[13.5px] font-semibold leading-snug break-words ${cambia ? "line-through" : ""}`}>
                            {f.ejercicio.nombre}
                          </div>
                          <div className="text-atenuado text-[11.5px] tabular-nums break-words">
                            {pauta(f.ejercicio)} · {f.ejercicio.grupo_muscular}
                          </div>
                        </div>
                      </div>
                      {alt && (
                        <div className="flex gap-2.5 items-start mt-2.5 pt-2.5 border-t border-borde">
                          <AvatarEjercicio videoUrl={alt.video_url} tamano={34} />
                          <div className="flex-1 min-w-0">
                            <div className={`text-[13.5px] font-semibold leading-snug break-words ${cambia ? "text-verde" : ""}`}>
                              {alt.nombre}
                            </div>
                            <div className="text-atenuado text-[11.5px] break-words">
                              Misma pauta · {alt.grupo_muscular}
                              {alt.material ? ` · ${alt.material}` : ""}
                            </div>
                          </div>
                        </div>
                      )}
                      <div className="flex gap-2 mt-2.5">
                        <button
                          className={`chip flex-1 justify-center ${!cambia && !abiertoOtro ? "chip-activo" : ""}`}
                          onClick={() => {
                            elegir(f.clave, null);
                            setBuscando(null);
                          }}
                        >
                          Mantener
                        </button>
                        <button
                          className={`chip flex-1 justify-center ${cambia || abiertoOtro ? "chip-activo" : ""}`}
                          onClick={() => {
                            setBuscando(abiertoOtro ? null : f.clave);
                            setTexto("");
                          }}
                        >
                          Cambiar…
                        </button>
                      </div>
                      {abiertoOtro && (
                        <div className="mt-2.5">
                          <label className="flex items-center gap-2 input !mb-1.5 !py-2">
                            <Search size={15} className="text-atenuado shrink-0" />
                            <input
                              className="flex-1 min-w-0 bg-transparent outline-none text-[14px]"
                              placeholder="Buscar en la biblioteca"
                              value={texto}
                              autoFocus
                              onChange={(e) => setTexto(e.target.value)}
                            />
                          </label>
                          {!texto.trim() && <div className="text-atenuado text-[11.5px] mb-1">Del mismo músculo, los que mejor encajan:</div>}
                          {opcionesOtro(f).map((e) => (
                            <button
                              key={e.id}
                              className="w-full flex items-center gap-2.5 py-2 border-b border-borde last:border-0 text-left cursor-pointer"
                              onClick={() => {
                                elegir(f.clave, e.id);
                                setBuscando(null);
                              }}
                            >
                              <AvatarEjercicio videoUrl={e.video_url} tamano={30} />
                              <span className="flex-1 min-w-0">
                                <span className="block text-[13px] font-semibold leading-snug break-words">{e.nombre}</span>
                                <span className="block text-atenuado text-[11px] break-words">
                                  {e.grupo_muscular}
                                  {e.material ? ` · ${e.material}` : ""}
                                </span>
                              </span>
                            </button>
                          ))}
                          {opcionesOtro(f).length === 0 && <div className="text-atenuado text-[12.5px] py-2">Nada con ese nombre.</div>}
                        </div>
                      )}
                    </section>
                  );
                })}
                <div className="flex gap-2 mt-1">
                  <button className="chip !px-3 justify-center" onClick={() => setPaso(0)} aria-label="Volver">
                    <ArrowLeft size={16} />
                  </button>
                  <button className="cta !mb-0 flex-1 flex items-center justify-center gap-1.5" onClick={() => setPaso(2)}>
                    Siguiente: revisar y crear <ArrowRight size={16} />
                  </button>
                </div>
              </>
            )}

            {/* ---------- 3 · CREAR ---------- */}
            {paso === 2 && (
              <>
                <section className="tarjeta">
                  <div className="titulo-tarjeta break-words">{nombre.trim().toUpperCase()}</div>
                  {objetivo.trim() && <div className="text-[14px] font-semibold mb-2 break-words">{objetivo.trim()}</div>}
                  {(origen === "plantilla"
                    ? [
                        ["Plantilla", plantilla?.nombre ?? ""],
                        ["Días", plantilla?.detalle ?? ""],
                      ]
                    : [
                        ["Semanas", String(total - primera + 1)],
                        [
                          "Días",
                          `${diasOblig.length}${diasOpc.length ? ` + ${diasOpc.map((x) => bonito(nombreDia(x))).join(", ")} opcional` : ""}`,
                        ],
                        ["Ejercicios", `${filas.length} · ${cambiados} ${cambiados === 1 ? "nuevo" : "nuevos"}`],
                        ["Pauta", "La misma (series, reps y RIR)"],
                      ]
                  ).map(([t, v]) => (
                    <div key={t} className="flex justify-between gap-3 py-2 border-b border-borde last:border-0 text-[13.5px]">
                      <span className="text-atenuado shrink-0">{t}</span>
                      <b className="text-right min-w-0 break-words">{v}</b>
                    </div>
                  ))}
                </section>

                <section className="tarjeta">
                  <div className="titulo-tarjeta">CUÁNDO EMPIEZA</div>
                  {(
                    [
                      ["al_terminar", `Al terminar su semana ${total}`, `Va por la ${rutina.semana_actual}: empieza solo al completar la última.`],
                      ["ya", "Ya, desde hoy", "Sustituye ahora al actual."],
                    ] as const
                  ).map(([v, t, s]) => (
                    <button key={v} className="w-full flex items-start gap-2.5 py-1.5 text-left cursor-pointer" onClick={() => setCuando(v)}>
                      <span
                        className={`w-5 h-5 mt-0.5 rounded-full border-2 grid place-items-center shrink-0 ${cuando === v ? "border-acento" : "border-borde-2"}`}
                      >
                        {cuando === v && <span className="w-2.5 h-2.5 rounded-full bg-acento" />}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[14px]">{t}</span>
                        <span className="block text-atenuado text-[12px] leading-snug">{s}</span>
                      </span>
                    </button>
                  ))}
                  <div className="text-atenuado text-[12px] leading-snug mt-1.5">
                    «{rutina.nombre}» se guarda en su historial con todos sus registros.
                    {preparado && cuando === "al_terminar" ? ` Sustituye a «${preparado.nombre}», que estaba preparado.` : ""}
                  </div>
                </section>

                {error && (
                  <div className="text-peligro text-[13px] mb-2 flex items-start gap-1.5">
                    <AlertCircle size={14} className="shrink-0 mt-[3px]" />
                    <span className="min-w-0">{error}</span>
                  </div>
                )}
                <div className="flex gap-2">
                  <button className="chip !px-3 justify-center" onClick={() => setPaso(origen === "plantilla" ? 0 : 1)} disabled={creando} aria-label="Volver">
                    <ArrowLeft size={16} />
                  </button>
                  <button className="cta !mb-0 flex-1 flex items-center justify-center gap-1.5" onClick={() => void crear()} disabled={creando || !nombre.trim()}>
                    {creando ? (
                      "Creando…"
                    ) : (
                      <>
                        <Check size={16} /> Crear mesociclo
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
