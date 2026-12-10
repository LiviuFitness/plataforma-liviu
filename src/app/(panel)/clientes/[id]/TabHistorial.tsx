"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import {
  CAMPOS_PERIMETROS,
  CAMPOS_PLIEGUES,
  CAMPOS_TANITA,
  PERIMETROS_EXCEL,
  PLIEGUES_EXCEL,
  coma,
  dif,
  fechaCorta,
  fechaLarga,
  numero,
  type RegistroSemanal,
  type RevisionPresencial,
} from "@/lib/historial";
import { sumarDias } from "@/lib/revisionSemanal";
import LineaTiempo, { type DietaLinea, type PerimetrosApp } from "./LineaTiempo";

type Pestana = "tiempo" | "semanas" | "medidas" | "salud" | "mesociclos";

interface Peso {
  fecha: string;
  peso: number;
  hora: string | null;
}
interface Respuesta {
  semana: string;
  respuesta: string;
  preguntas_revision: { clave: string | null; titulo_corto: string | null; texto: string; tipo: string; rotativa: boolean } | null;
}
interface Rutina {
  id: string;
  nombre: string | null;
  activa: boolean;
  objetivo: string | null;
  notas: string | null;
  calentamiento: string | null;
  aclaraciones: string | null;
  creada_en: string;
  empieza_tras: string | null;
}
interface Sesion {
  id: string;
  fecha_inicio: string;
  fecha_aproximada: boolean | null;
  rutina_dias: { rutina_id: string; semana: number } | null;
}

const DIAS = ["L", "M", "X", "J", "V", "S", "D"];

/** Etiquetas cortas para las cabeceras largas del Excel */
const CORTAS: Record<string, string> = {
  ADHERENCIA: "Adherencia",
  "MEDIA DE PASOS SEMANAL": "Pasos/día",
  "FUERZA Y/O RENDIMIENTO": "Fuerza",
  "FATIGA Y/O CANSANCIO": "Fatiga",
  AGUJETAS: "Agujetas",
  HAMBRE: "Hambre",
  SACIEDAD: "Saciedad",
  DEPOSICIONES: "Deposiciones",
  MOTIVACIÓN: "Motivación",
  "ESTRÉS Y/O ANSIEDAD": "Estrés",
  DEPRESIÓN: "Ánimo bajo",
  "MEDIA DE HORAS DE SUEÑO": "Sueño (h)",
  "CALIDAD DEL DESCANSO NOCTURNO": "Calidad sueño",
};
const etiqueta = (k: string) => {
  if (CORTAS[k]) return CORTAS[k];
  const corta = Object.keys(CORTAS).find((c) => k.startsWith(c));
  if (corta) return CORTAS[corta];
  const t = k.split("\n")[0].trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const valorBonito = (v: number | string) => (typeof v === "number" ? coma(v, 2) : String(v));
const esCorto = (v: number | string) => typeof v === "number" || String(v).length <= 14;

export interface DatosHistorial {
  registros: RegistroSemanal[];
  pesos: Peso[];
  respuestas: Respuesta[];
  presenciales: RevisionPresencial[];
  rutinas: Rutina[];
  sesiones: Sesion[];
  /** Para la línea de tiempo */
  dietas?: DietaLinea[];
  perimetrosApp?: PerimetrosApp[];
  /** Solo la maqueta: series ya cargadas */
  seriesMock?: SerieHecha[];
}

export default function TabHistorial({
  clienteId,
  nombre,
  desde,
  mock,
}: {
  clienteId: string;
  nombre: string;
  desde: string;
  /** Solo para la maqueta (dev-mock) */
  mock?: DatosHistorial;
}) {
  const [pestana, setPestana] = useState<Pestana>("tiempo");
  const [datos, setDatos] = useState<DatosHistorial | null>(mock ?? null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (mock) return;
    (async () => {
      const db = crearClienteNavegador();
      const [r1, r2, r3, r4, r5, r6, r7, r8] = await Promise.all([
        db.from("registro_semanal").select("*").eq("cliente_id", clienteId).order("semana", { ascending: false }),
        db.from("medidas").select("fecha, peso, hora").eq("cliente_id", clienteId).not("peso", "is", null).order("fecha"),
        db
          .from("respuestas_revision")
          .select("semana, respuesta, preguntas_revision ( clave, titulo_corto, texto, tipo, rotativa )")
          .eq("cliente_id", clienteId),
        db.from("revisiones_presenciales").select("*").eq("cliente_id", clienteId).order("fecha", { ascending: false }),
        db
          .from("rutinas")
          .select("id, nombre, activa, objetivo, notas, calentamiento, aclaraciones, creada_en, empieza_tras")
          .eq("cliente_id", clienteId)
          .eq("es_plantilla", false)
          .order("creada_en", { ascending: false }),
        db
          .from("sesiones")
          .select("id, fecha_inicio, fecha_aproximada, rutina_dias ( rutina_id, semana )")
          .eq("cliente_id", clienteId)
          .order("fecha_inicio"),
        db.from("dietas").select("creada_en, kcal_obj").eq("cliente_id", clienteId).eq("tipo", "entreno").order("creada_en"),
        db
          .from("medidas")
          .select("fecha, cuello, hombros, pecho, brazo, cintura, cadera, pierna, gemelo")
          .eq("cliente_id", clienteId)
          .or("cuello.not.is.null,hombros.not.is.null,pecho.not.is.null,brazo.not.is.null,cintura.not.is.null,cadera.not.is.null,pierna.not.is.null,gemelo.not.is.null")
          .order("fecha"),
      ]);
      const fallo = [r1, r2, r3, r4, r5, r6].find((r) => r.error);
      if (fallo) setError("No se pudo cargar el historial.");
      setDatos({
        registros: (r1.data ?? []) as RegistroSemanal[],
        pesos: ((r2.data ?? []) as { fecha: string; peso: number; hora: string | null }[]).map((p) => ({ ...p, peso: Number(p.peso) })),
        respuestas: (r3.data ?? []) as unknown as Respuesta[],
        presenciales: (r4.data ?? []) as RevisionPresencial[],
        rutinas: (r5.data ?? []) as Rutina[],
        sesiones: (r6.data ?? []) as unknown as Sesion[],
        dietas: ((r7.data ?? []) as DietaLinea[]).map((d) => ({ ...d, kcal_obj: Number(d.kcal_obj) })),
        perimetrosApp: (r8.data ?? []) as PerimetrosApp[],
      });
    })();
  }, [clienteId, mock]);

  return (
    <>
      <div className="text-atenuado text-[13px] -mt-2 mb-3">Historial · desde {desde}</div>
      <div className="flex flex-wrap gap-1.5 mb-4">
        {(
          [
            ["tiempo", "Línea de tiempo"],
            ["semanas", "Semanas"],
            ["medidas", "Medidas"],
            ["salud", "Salud"],
            ["mesociclos", "Mesociclos"],
          ] as [Pestana, string][]
        ).map(([k, t]) => (
          <button key={k} className={`chip !px-3 ${pestana === k ? "chip-activo" : ""}`} onClick={() => setPestana(k)}>
            {t}
          </button>
        ))}
      </div>
      {error && <div className="text-peligro text-[13.5px] mb-3">{error}</div>}
      {!datos ? (
        <div className="text-atenuado text-[13.5px]">Cargando…</div>
      ) : pestana === "tiempo" ? (
        <LineaTiempo
          pesos={datos.pesos}
          registros={datos.registros}
          presenciales={datos.presenciales}
          perimetrosApp={datos.perimetrosApp ?? []}
          dietas={datos.dietas ?? []}
          rutinas={datos.rutinas}
          sesiones={datos.sesiones}
        />
      ) : pestana === "semanas" ? (
        <Semanas {...datos} />
      ) : pestana === "medidas" ? (
        <Medidas registros={datos.registros} presenciales={datos.presenciales} />
      ) : pestana === "salud" ? (
        <Salud registros={datos.registros} />
      ) : (
        <Mesociclos rutinas={datos.rutinas} sesiones={datos.sesiones} nombre={nombre} seriesMock={datos.seriesMock} />
      )}
    </>
  );
}

/* ------------------------------------------------------------ Semanas */

interface Semana {
  lunes: string;
  numero: number | null;
  registro: RegistroSemanal | null;
  pesos: (Peso | null)[];
  media: number | null;
  respuestas: Respuesta[];
  entrenos: number;
}

function Semanas({
  registros,
  pesos,
  respuestas,
  sesiones,
}: {
  registros: RegistroSemanal[];
  pesos: Peso[];
  respuestas: Respuesta[];
  sesiones: Sesion[];
}) {
  const [cuantas, setCuantas] = useState(2);

  const semanas = useMemo(() => {
    const lunesDe = (iso: string) => {
      const [a, m, d] = iso.split("-").map(Number);
      const dow = (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7;
      return sumarDias(iso, -dow);
    };
    const claves = new Set<string>();
    registros.forEach((r) => claves.add(r.semana));
    pesos.forEach((p) => claves.add(lunesDe(p.fecha)));
    respuestas.forEach((r) => claves.add(r.semana));
    const porNumero = new Map(registros.map((r) => [r.semana, r]));
    const lista: Semana[] = [...claves]
      .sort()
      .map((lunes) => {
        const reg = porNumero.get(lunes) ?? null;
        const dias = DIAS.map((_, i) => pesos.find((p) => p.fecha === sumarDias(lunes, i)) ?? null);
        const conPeso = dias.filter((p): p is Peso => !!p);
        return {
          lunes,
          numero: reg?.numero ?? null,
          registro: reg,
          pesos: dias,
          media: conPeso.length ? conPeso.reduce((a, p) => a + p.peso, 0) / conPeso.length : null,
          respuestas: respuestas.filter((r) => r.semana === lunes),
          entrenos: sesiones.filter((s) => lunesDe(s.fecha_inicio.slice(0, 10)) === lunes).length,
        };
      })
      /* Las semanas del Excel sin ningún dato (las futuras, ya numeradas) no se enseñan */
      .filter((s) => s.media !== null || s.respuestas.length > 0 || tieneDatos(s.registro));
    /* Semanas sin número (las de la app): siguen la numeración del Excel */
    let ultimo: number | null = null;
    for (const s of lista) {
      if (s.numero !== null) ultimo = s.numero;
      else if (ultimo !== null) s.numero = ++ultimo;
    }
    return lista.reverse();
  }, [registros, pesos, respuestas, sesiones]);

  if (semanas.length === 0) return <div className="text-atenuado text-[13.5px]">Sin semanas registradas todavía.</div>;

  return (
    <>
      {semanas.slice(0, cuantas).map((s, i) => (
        <TarjetaSemana key={s.lunes} s={s} anterior={semanas[i + 1] ?? null} />
      ))}
      {semanas.length > cuantas && (
        <button className="ghost w-full" onClick={() => setCuantas((c) => c + 8)}>
          Ver {semanas.length - cuantas === 1 ? "la semana anterior" : `las ${semanas.length - cuantas} semanas anteriores`}
        </button>
      )}
    </>
  );
}

function tieneDatos(r: RegistroSemanal | null) {
  if (!r) return false;
  const bloques = [r.perimetros, r.pliegues, r.cardio, r.ejercicio, r.alimentacion, r.psicologia, r.menstruacion, r.extra];
  return (
    bloques.some((b) => b && Object.keys(b).length > 0) ||
    (r.rpe ?? []).some((v) => v !== null) ||
    (r.prs ?? []).some((v) => v !== null) ||
    r.grasa_pct !== null
  );
}

const media = (xs: (number | null)[] | null | undefined) => {
  const v = (xs ?? []).filter((x): x is number => x !== null && Number.isFinite(Number(x))).map(Number);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

function TarjetaSemana({ s, anterior }: { s: Semana; anterior: Semana | null }) {
  const r = s.registro;
  const cortos: [string, string][] = [];
  const largos: [string, string][] = [];
  const rpe = media(r?.rpe);
  const prs = media(r?.prs);
  if (rpe !== null) cortos.push(["RPE medio", coma(rpe)]);
  if (prs !== null) cortos.push(["Recuperación", coma(prs)]);
  if (s.entrenos > 0) cortos.push(["Entrenos", String(s.entrenos)]);
  const meter = (titulo: string, bloque: Record<string, number | string> | undefined) => {
    for (const [k, v] of Object.entries(bloque ?? {})) {
      if (v === null || v === "") continue;
      if (esCorto(v)) cortos.push([`${etiqueta(k)}${titulo === "ejercicio" && k === "ADHERENCIA" ? " entreno" : titulo === "alimentacion" && k === "ADHERENCIA" ? " dieta" : ""}`, valorBonito(v)]);
      else largos.push([etiqueta(k), String(v)]);
    }
  };
  meter("ejercicio", r?.ejercicio);
  meter("alimentacion", r?.alimentacion);
  meter("psicologia", r?.psicologia);
  meter("extra", r?.extra);
  for (const x of s.respuestas.slice().sort((a, b) => Number(!!a.preguntas_revision?.rotativa) - Number(!!b.preguntas_revision?.rotativa))) {
    const p = x.preguntas_revision;
    const titulo = p?.titulo_corto ?? p?.texto ?? "Pregunta";
    if (p?.tipo === "escala" || p?.tipo === "numero" || esCorto(x.respuesta)) cortos.push([titulo, x.respuesta]);
    else largos.push([titulo, x.respuesta]);
  }
  const difPeso = s.media !== null && anterior?.media != null ? s.media - anterior.media : null;

  return (
    <section className="tarjeta">
      <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-2">
        SEMANA {s.numero ?? ""}
        <span className="flex-1 h-px bg-borde" />
      </div>
      <div className="flex justify-between items-baseline gap-2">
        <div className="font-semibold text-[15px] min-w-0 break-words">{fechaLarga(s.lunes)}</div>
        {r?.dieta && <div className="text-atenuado text-[13px] shrink-0">{r.dieta.replace("_", " ").replace(/ 0(\d)$/, " $1")}</div>}
      </div>
      {s.media !== null && (
        <div className="flex items-baseline gap-2 mt-1">
          <span className="text-[24px] font-bold tabular-nums">{coma(s.media, 2)} kg</span>
          {difPeso !== null && (
            <span className={`text-[13.5px] font-semibold ${difPeso <= 0 ? "text-verde" : "text-aviso"}`}>{dif(difPeso, 2)}</span>
          )}
        </div>
      )}
      {r && r.kcal !== null && (
        <div className="text-atenuado text-[13px] mt-0.5 break-words">
          Comió de media {coma(Math.round(Number(r.kcal)), 0)} kcal · P {Math.round(Number(r.prot ?? 0))} · C{" "}
          {Math.round(Number(r.carb ?? 0))} · G {Math.round(Number(r.gras ?? 0))}
          {r.fibra !== null ? ` · fibra ${Math.round(Number(r.fibra))}` : ""}
        </div>
      )}
      <div className="grid grid-cols-7 gap-1 mt-2.5">
        {s.pesos.map((p, i) => (
          <div key={i} className="rounded-lg border border-borde bg-campo text-center py-1.5 min-w-0">
            <div className="text-atenuado text-[10.5px]">{DIAS[i]}</div>
            <div className="text-[12.5px] font-semibold tabular-nums leading-tight">{p ? coma(p.peso) : "–"}</div>
            {p?.hora && <div className="text-atenuado text-[9.5px] tabular-nums">{p.hora.slice(0, 5)}</div>}
          </div>
        ))}
      </div>
      {cortos.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5 mt-2.5">
          {cortos.map(([k, v], i) => (
            <div key={i} className="rounded-lg border border-borde px-2.5 py-2 flex justify-between items-center gap-2 min-w-0">
              <span className="text-texto-2 text-[12.5px] min-w-0 break-words leading-tight">{k}</span>
              <b className="text-[13px] shrink-0 tabular-nums max-w-[50%] text-right break-words">{v}</b>
            </div>
          ))}
        </div>
      )}
      {largos.map(([k, v], i) => (
        <div key={i} className="border-l-2 border-borde pl-3 mt-2.5">
          <div className="text-atenuado text-[12px] break-words">{k}</div>
          <div className="text-[13.5px] break-words whitespace-pre-line">{v}</div>
        </div>
      ))}
    </section>
  );
}

/* ------------------------------------------------------------ Medidas */

function TablaFechas({
  titulo,
  filas,
  pie,
}: {
  titulo: string;
  /** [etiqueta, valores por fecha (más reciente primero)] */
  filas: { etiqueta: string; valores: { fecha: string; v: number | null }[]; negrita?: boolean; decimales?: number }[];
  pie?: string;
}) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const fechas = [...new Set(filas.flatMap((f) => f.valores.filter((x) => x.v !== null).map((x) => x.fecha)))].sort().reverse();
  if (fechas.length === 0) return null;
  const [f1, f2] = fechas;
  const de = (f: (typeof filas)[number], fecha: string | undefined) => (fecha ? f.valores.find((x) => x.fecha === fecha)?.v ?? null : null);

  return (
    <section className="tarjeta">
      <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-2">
        {titulo}
        <span className="flex-1 h-px bg-borde" />
      </div>
      <div className="grid grid-cols-[1fr_52px_52px_44px] gap-x-1.5 text-[11px] font-semibold text-atenuado uppercase pb-1.5 border-b border-borde">
        <span />
        <span className="text-right">{fechaCorta(f1)}</span>
        <span className="text-right">{f2 ? fechaCorta(f2) : ""}</span>
        <span className="text-right">{f2 ? "Dif." : ""}</span>
      </div>
      {filas
        .filter((f) => f.valores.some((x) => x.v !== null))
        .map((f) => {
          const a = de(f, f1);
          const b = de(f, f2);
          const d = a !== null && b !== null ? a - b : null;
          const todas = f.valores.filter((x) => x.v !== null).sort((x, y) => (x.fecha < y.fecha ? 1 : -1));
          return (
            <div key={f.etiqueta} className="border-b border-borde last:border-0">
              <button
                className="w-full grid grid-cols-[1fr_52px_52px_44px] gap-x-1.5 py-2 text-[13.5px] items-center text-left"
                onClick={() => setAbierta(abierta === f.etiqueta ? null : f.etiqueta)}
                aria-expanded={abierta === f.etiqueta}
              >
                <span className={`min-w-0 break-words leading-tight ${f.negrita ? "font-semibold" : ""}`}>{f.etiqueta}</span>
                <span className={`text-right tabular-nums ${f.negrita ? "font-semibold" : ""}`}>{a !== null ? coma(a, f.decimales ?? 1) : "–"}</span>
                <span className="text-right tabular-nums">{b !== null ? coma(b, f.decimales ?? 1) : f2 ? "–" : ""}</span>
                <span className={`text-right tabular-nums ${d === null || Math.abs(d) < 0.05 ? "" : d < 0 ? "text-verde" : "text-aviso"}`}>
                  {d !== null ? dif(d, f.decimales ?? 1) : ""}
                </span>
              </button>
              {abierta === f.etiqueta && (
                <div className="pb-2 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[12.5px]">
                  {todas.map((x) => (
                    <div key={x.fecha} className="flex justify-between gap-2">
                      <span className="text-atenuado">{fechaCorta(x.fecha)} {x.fecha.slice(2, 4)}</span>
                      <span className="tabular-nums">{coma(x.v!, f.decimales ?? 1)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      {pie && <div className="text-atenuado text-[12px] mt-2">{pie}</div>}
    </section>
  );
}

function Medidas({ registros, presenciales }: { registros: RegistroSemanal[]; presenciales: RevisionPresencial[] }) {
  const porSemana = (fn: (r: RegistroSemanal) => number | null) =>
    registros.map((r) => ({ fecha: r.semana, v: (() => { const n = fn(r); return n === 0 ? null : n; })() }));
  const suma = (r: RegistroSemanal, cols: [string, string][], bloque: "perimetros" | "pliegues") => {
    const vs = cols.map(([k]) => numero(r[bloque]?.[k])).filter((v): v is number => v !== null && v !== 0);
    return vs.length ? vs.reduce((a, b) => a + b, 0) : null;
  };
  const pie = "Toca una medida para ver todas sus fechas.";
  const nada = presenciales.length === 0 && !registros.some((r) => Object.keys(r.perimetros ?? {}).length || Object.keys(r.pliegues ?? {}).length || r.grasa_pct);

  return (
    <>
      {nada && <div className="text-atenuado text-[13.5px]">Sin medidas todavía. Las de la revisión presencial (+ Medir en su Resumen) salen aquí.</div>}
      <TablaFechas
        titulo="REVISIÓN PRESENCIAL"
        pie={pie}
        filas={[...CAMPOS_TANITA, ...CAMPOS_PERIMETROS, ...CAMPOS_PLIEGUES].map((c) => (c.clave === "pliegue_abdominal" ? { ...c, etiqueta: "Pliegue abdominal (mm)" } : c)).map((c) => ({
          etiqueta: c.etiqueta,
          valores: presenciales.map((p) => ({ fecha: p.fecha, v: p[c.clave] === null ? null : Number(p[c.clave]) })),
        }))}
      />
      {presenciales.some((p) => p.notas) && (
        <section className="tarjeta">
          <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-2">
            NOTAS DE LAS REVISIONES
            <span className="flex-1 h-px bg-borde" />
          </div>
          {presenciales
            .filter((p) => p.notas)
            .map((p) => (
              <div key={p.id} className="py-2 border-b border-borde last:border-0 text-[13px]">
                <div className="font-semibold">
                  {fechaCorta(p.fecha)} {p.fecha.slice(0, 4)}
                </div>
                <div className="whitespace-pre-line break-words">{p.notas}</div>
              </div>
            ))}
        </section>
      )}
      <TablaFechas
        titulo="PERÍMETROS (CM)"
        pie={pie}
        filas={[
          ...PERIMETROS_EXCEL.map(([k, t]) => ({ etiqueta: t, valores: porSemana((r) => numero(r.perimetros?.[k])) })),
          { etiqueta: "Suma", negrita: true, valores: porSemana((r) => suma(r, PERIMETROS_EXCEL, "perimetros")) },
        ]}
      />
      <TablaFechas
        titulo="PLIEGUES (MM)"
        pie={pie}
        filas={[
          ...PLIEGUES_EXCEL.map(([k, t]) => ({ etiqueta: t, valores: porSemana((r) => numero(r.pliegues?.[k])), decimales: 1 })),
          { etiqueta: "Suma", negrita: true, valores: porSemana((r) => suma(r, PLIEGUES_EXCEL, "pliegues")) },
          { etiqueta: "% grasa", valores: porSemana((r) => numero(r.grasa_pct)) },
        ]}
      />
    </>
  );
}

/* ------------------------------------------------------------ Salud */

function Salud({ registros }: { registros: RegistroSemanal[] }) {
  const conCardio = registros.filter((r) => Object.values(r.cardio ?? {}).some((v) => v !== null && v !== "" && v !== 0)).slice(0, 3);
  const conRegla = registros.filter((r) => Object.values(r.menstruacion ?? {}).some((v) => v !== null && v !== ""));
  const val = (r: RegistroSemanal, k: string) => {
    const v = r.cardio?.[k];
    return v === undefined || v === null || v === "" ? "–" : valorBonito(v);
  };
  const filas: [string, (r: RegistroSemanal) => string][] = [
    ["Tensión (mmHg)", (r) => (r.cardio?.["Presión sistólica"] || r.cardio?.["Presión diastólica"] ? `${val(r, "Presión sistólica")}/${val(r, "Presión diastólica")}` : "–")],
    ["Pulso en reposo", (r) => val(r, "Frecuencia cardiaca")],
    ["Oxígeno en sangre", (r) => val(r, "Oxígeno en sangre")],
    ["Glucosa (mg/dl)", (r) => val(r, "GLUCOSA")],
    ["ECG", (r) => val(r, "ECG")],
  ];
  return (
    <>
      {conCardio.length === 0 && conRegla.length === 0 && (
        <div className="text-atenuado text-[13.5px]">Sin datos de salud apuntados.</div>
      )}
      {conCardio.length > 0 && (
        <section className="tarjeta">
          <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-2">
            PARÁMETROS CARDIOVASCULARES
            <span className="flex-1 h-px bg-borde" />
          </div>
          <div className="grid gap-x-2 text-[11px] font-semibold text-atenuado uppercase pb-1.5 border-b border-borde" style={{ gridTemplateColumns: `1fr repeat(${conCardio.length}, 64px)` }}>
            <span />
            {conCardio.map((r) => (
              <span key={r.semana} className="text-right">{fechaCorta(r.semana)}</span>
            ))}
          </div>
          {filas.map(([t, fn]) => (
            <div key={t} className="grid gap-x-2 py-2 text-[13.5px] border-b border-borde last:border-0" style={{ gridTemplateColumns: `1fr repeat(${conCardio.length}, 64px)` }}>
              <span className="min-w-0 break-words">{t}</span>
              {conCardio.map((r) => (
                <span key={r.semana} className="text-right tabular-nums break-words">{fn(r)}</span>
              ))}
            </div>
          ))}
        </section>
      )}
      {conRegla.length > 0 && (
        <section className="tarjeta">
          <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-2">
            MENSTRUACIÓN
            <span className="flex-1 h-px bg-borde" />
          </div>
          {conRegla.map((r) => (
            <div key={r.semana} className="py-2 border-b border-borde last:border-0">
              <div className="font-semibold text-[13.5px]">Semana del {fechaCorta(r.semana)}</div>
              {Object.entries(r.menstruacion).map(([k, v]) => (
                <div key={k} className="text-[13px] break-words">
                  <span className="text-atenuado">{etiqueta(k)}: </span>
                  {valorBonito(v)}
                </div>
              ))}
            </div>
          ))}
        </section>
      )}
    </>
  );
}

/* ------------------------------------------------------------ Mesociclos */

function Mesociclos({
  rutinas,
  sesiones,
  seriesMock,
}: {
  rutinas: Rutina[];
  sesiones: Sesion[];
  nombre: string;
  seriesMock?: SerieHecha[];
}) {
  const actual = rutinas.find((r) => r.activa) ?? null;
  const anteriores = rutinas
    .filter((r) => !r.activa && !r.empieza_tras)
    .map((r) => {
      const suyas = sesiones.filter((s) => s.rutina_dias?.rutina_id === r.id);
      const semanas = new Set(suyas.map((s) => s.rutina_dias?.semana)).size;
      return {
        r,
        suyas,
        semanas,
        inicio: suyas[0]?.fecha_inicio.slice(0, 10) ?? null,
        fin: suyas[suyas.length - 1]?.fecha_inicio.slice(0, 10) ?? null,
        aprox: suyas.some((s) => s.fecha_aproximada),
      };
    })
    .filter((m) => m.suyas.length > 0 || m.r.objetivo)
    .sort((a, b) => ((a.inicio ?? a.r.creada_en) < (b.inicio ?? b.r.creada_en) ? 1 : -1));
  const [abierto, setAbierto] = useState<string | null>(null);

  return (
    <>
      <section className="tarjeta">
        <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-1">
          MESOCICLOS ANTERIORES
          <span className="flex-1 h-px bg-borde" />
        </div>
        {anteriores.length === 0 && <div className="text-atenuado text-[13.5px] py-2">Ninguno todavía.</div>}
        {anteriores.map((m) => (
          <div key={m.r.id} className="border-b border-borde last:border-0">
            <button
              className="w-full flex items-center gap-3 py-3 text-left"
              onClick={() => setAbierto(abierto === m.r.id ? null : m.r.id)}
              aria-expanded={abierto === m.r.id}
            >
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-[15px] break-words">{m.r.nombre ?? "Mesociclo"}</span>
                <span className="block text-atenuado text-[12.5px] break-words">
                  {m.inicio ? `${fechaCorta(m.inicio)} – ${fechaCorta(m.fin!)}${m.aprox ? " (aprox.)" : ""} · ` : ""}
                  {m.semanas} {m.semanas === 1 ? "semana" : "semanas"} · {m.suyas.length} entrenos
                </span>
              </span>
              <ChevronDown size={16} className={`text-atenuado shrink-0 icono-rotable ${abierto === m.r.id ? "icono-rotable-abierto" : ""}`} />
            </button>
            {abierto === m.r.id && <DetalleMeso r={m.r} sesionIds={m.suyas.map((s) => s.id)} seriesMock={seriesMock} />}
          </div>
        ))}
      </section>

      {actual?.calentamiento && (
        <section className="tarjeta">
          <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-2">
            CALENTAMIENTO (MESO ACTUAL)
            <span className="flex-1 h-px bg-borde" />
          </div>
          <div className="text-[13.5px] whitespace-pre-line break-words">{actual.calentamiento}</div>
        </section>
      )}
      {actual?.aclaraciones && (
        <section className="tarjeta">
          <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-2">
            ACLARACIONES (MESO ACTUAL)
            <span className="flex-1 h-px bg-borde" />
          </div>
          <div className="text-[13.5px] whitespace-pre-line break-words">{actual.aclaraciones}</div>
        </section>
      )}
    </>
  );
}

export interface SerieHecha {
  sesion_id: string;
  kg: number | null;
  reps: number | null;
  ejercicio_id: string | null;
  ejercicios: { nombre: string } | null;
}

function DetalleMeso({ r, sesionIds, seriesMock }: { r: Rutina; sesionIds: string[]; seriesMock?: SerieHecha[] }) {
  const [series, setSeries] = useState<SerieHecha[] | null>(seriesMock ?? null);
  const [todos, setTodos] = useState(false);

  useEffect(() => {
    if (seriesMock) return;
    (async () => {
      const db = crearClienteNavegador();
      const res: SerieHecha[] = [];
      for (let i = 0; i < sesionIds.length; i += 100) {
        const { data } = await db
          .from("series_realizadas")
          .select("sesion_id, kg, reps, ejercicio_id, ejercicios:ejercicio_id ( nombre )")
          .in("sesion_id", sesionIds.slice(i, i + 100));
        res.push(...((data ?? []) as unknown as SerieHecha[]));
      }
      setSeries(res);
    })();
  }, [sesionIds, seriesMock]);

  const orden = new Map(sesionIds.map((id, i) => [id, i]));
  const porEjercicio = new Map<string, { nombre: string; sesiones: Map<number, SerieHecha[]> }>();
  for (const s of series ?? []) {
    const k = orden.get(s.sesion_id);
    if (k === undefined || !s.ejercicio_id || s.kg === null || s.reps === null) continue;
    const e = porEjercicio.get(s.ejercicio_id) ?? { nombre: s.ejercicios?.nombre ?? "Ejercicio", sesiones: new Map() };
    e.sesiones.set(k, [...(e.sesiones.get(k) ?? []), s]);
    porEjercicio.set(s.ejercicio_id, e);
  }
  const mejor = (xs: SerieHecha[]) => xs.slice().sort((a, b) => Number(b.kg) - Number(a.kg) || Number(b.reps) - Number(a.reps))[0];
  const filas = [...porEjercicio.values()]
    .filter((e) => e.sesiones.size >= 2)
    .sort((a, b) => b.sesiones.size - a.sesiones.size)
    .map((e) => {
      const ks = [...e.sesiones.keys()].sort((a, b) => a - b);
      return { nombre: e.nombre, primera: mejor(e.sesiones.get(ks[0])!), ultima: mejor(e.sesiones.get(ks[ks.length - 1])!) };
    });

  return (
    <div className="pb-3">
      {r.objetivo && (
        <div className="border-l-2 border-borde pl-3 mb-2">
          <div className="text-atenuado text-[12px]">Objetivo del meso</div>
          <div className="text-[13.5px] whitespace-pre-line break-words">{r.objetivo}</div>
        </div>
      )}
      {r.notas && (
        <div className="border-l-2 border-borde pl-3 mb-2">
          <div className="text-atenuado text-[12px]">Comentarios</div>
          <div className="text-[13.5px] whitespace-pre-line break-words">{r.notas}</div>
        </div>
      )}
      {series === null ? (
        <div className="text-atenuado text-[13px]">Cargando…</div>
      ) : (
        <>
          {(todos ? filas : filas.slice(0, 6)).map((f) => (
            <div key={f.nombre} className="flex justify-between items-start gap-3 py-2 border-b border-borde last:border-0 text-[13.5px]">
              <span className="min-w-0 break-words">{f.nombre}</span>
              <b className="shrink-0 tabular-nums text-right">
                {coma(Number(f.primera.kg), 2)} kg × {f.primera.reps} → {coma(Number(f.ultima.kg), 2)} kg × {f.ultima.reps}
              </b>
            </div>
          ))}
          {filas.length > 6 && (
            <button className="ghost w-full mt-1" onClick={() => setTodos((t) => !t)}>
              {todos ? "Ver menos" : `Ver los ${filas.length} ejercicios`}
            </button>
          )}
          <div className="text-atenuado text-[12px] mt-2">
            Mejor serie de la primera vez → la última. Cada entreno queda guardado con sus series y suma al progreso de cada ejercicio.
          </div>
        </>
      )}
    </div>
  );
}
