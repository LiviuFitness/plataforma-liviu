"use client";

import { useMemo, useRef, useState, type PointerEvent } from "react";
import {
  CAMPOS_PERIMETROS,
  CAMPOS_PLIEGUES,
  CAMPOS_TANITA,
  PERIMETROS_EXCEL,
  PLIEGUES_EXCEL,
  coma,
  numero,
  type RegistroSemanal,
  type RevisionPresencial,
} from "@/lib/historial";

/* ------------------------------------------------------------ Tipos */

export interface DietaLinea {
  creada_en: string;
  kcal_obj: number;
}
export interface PerimetrosApp {
  fecha: string;
  cuello: number | null;
  hombros: number | null;
  pecho: number | null;
  brazo: number | null;
  cintura: number | null;
  cadera: number | null;
  pierna: number | null;
  gemelo: number | null;
}
interface RutinaLinea {
  id: string;
  nombre: string | null;
  activa: boolean;
  creada_en: string;
}
interface SesionLinea {
  fecha_inicio: string;
  rutina_dias: { rutina_id: string } | null;
}
type Punto = { fecha: string; valor: number };
interface Medida {
  nombre: string;
  unidad: string;
  puntos: Punto[];
}
type Fase = "vol" | "def" | "ini";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const FASES: Record<Fase, { nombre: string; color: string }> = {
  vol: { nombre: "Volumen", color: "41,171,226" },
  def: { nombre: "Definición", color: "226,180,41" },
  ini: { nombre: "Inicio", color: "138,148,156" },
};

/* Nombres de cada medida según de dónde venga, para juntar en una sola
 * serie la misma medida apuntada en el Excel, en la presencial o en la app */
const DE_PRESENCIAL: Record<string, string> = {
  grasa_pct: "% grasa",
  musculo_pct: "% músculo",
  brazo_der: "Brazo der. flexionado",
  brazo_izq: "Brazo izq. flexionado",
};
const DE_APP: [keyof Omit<PerimetrosApp, "fecha">, string][] = [
  ["cuello", "Cuello"],
  ["hombros", "Hombros"],
  ["pecho", "Pecho"],
  ["brazo", "Brazo"],
  ["cintura", "Cintura"],
  ["cadera", "Cadera"],
  ["pierna", "Pierna"],
  ["gemelo", "Gemelo"],
];

const mesDe = (iso: string) => iso.slice(0, 7);
const textoMes = (k: string, largo = false) => {
  const [a, m] = k.split("-").map(Number);
  return largo ? `${MESES_L[m - 1]} ${a}` : `${MESES[m - 1]} ${String(a).slice(2)}`;
};
const conSigno = (n: number, dec = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${coma(Math.abs(n), dec)}`;
const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** Último valor hasta ese mes (incluido) */
function hastaMes(puntos: Punto[], mes: string): Punto | null {
  let r: Punto | null = null;
  for (const p of puntos) if (mesDe(p.fecha) <= mes) r = p;
  return r;
}
function porMes(puntos: Punto[]): Map<string, number> {
  const g = new Map<string, number[]>();
  for (const p of puntos) {
    const k = mesDe(p.fecha);
    if (!g.has(k)) g.set(k, []);
    g.get(k)!.push(p.valor);
  }
  return new Map([...g].map(([k, v]) => [k, media(v)]));
}

/* ------------------------------------------------------------ Componente */

export default function LineaTiempo({
  pesos,
  registros,
  presenciales,
  perimetrosApp,
  dietas,
  rutinas,
  sesiones,
}: {
  pesos: { fecha: string; peso: number }[];
  registros: RegistroSemanal[];
  presenciales: RevisionPresencial[];
  perimetrosApp: PerimetrosApp[];
  dietas: DietaLinea[];
  rutinas: RutinaLinea[];
  sesiones: SesionLinea[];
}) {
  const [hoyMes] = useState(() => new Date().toLocaleDateString("sv-SE").slice(0, 7));

  /* Todas las medidas, juntadas por nombre */
  const medidas = useMemo(() => {
    const m = new Map<string, Medida>();
    const poner = (nombre: string, unidad: string, fecha: string, v: unknown) => {
      const valor = numero(v);
      if (valor === null || valor <= 0) return;
      if (!m.has(nombre)) m.set(nombre, { nombre, unidad, puntos: [] });
      const serie = m.get(nombre)!;
      const ya = serie.puntos.findIndex((p) => p.fecha === fecha);
      if (ya >= 0) serie.puntos[ya] = { fecha, valor };
      else serie.puntos.push({ fecha, valor });
    };
    for (const p of pesos) poner("Peso", "kg", p.fecha, p.peso);
    for (const r of registros) {
      for (const [k, et] of PERIMETROS_EXCEL) poner(et, "cm", r.semana, r.perimetros?.[k]);
      for (const [k, et] of PLIEGUES_EXCEL) poner(`Pliegue ${et.toLowerCase()}`, "mm", r.semana, r.pliegues?.[k]);
    }
    for (const r of presenciales) {
      for (const c of CAMPOS_TANITA) poner(DE_PRESENCIAL[c.clave] ?? c.etiqueta, "%", r.fecha, r[c.clave]);
      for (const c of CAMPOS_PERIMETROS) poner(DE_PRESENCIAL[c.clave] ?? c.etiqueta, "cm", r.fecha, r[c.clave]);
      for (const c of CAMPOS_PLIEGUES) poner(c.etiqueta, "mm", r.fecha, r[c.clave]);
    }
    for (const r of perimetrosApp) for (const [k, et] of DE_APP) poner(et, "cm", r.fecha, r[k]);
    for (const s of m.values()) s.puntos.sort((a, b) => a.fecha.localeCompare(b.fecha));
    return [...m.values()]
      .filter((s) => s.puntos.length > 0)
      .sort((a, b) => (a.nombre === "Peso" ? -1 : b.nombre === "Peso" ? 1 : b.puntos.length - a.puntos.length));
  }, [pesos, registros, presenciales, perimetrosApp]);

  const dietasOrd = useMemo(() => {
    const vistas = new Set<string>();
    return [...dietas]
      .sort((a, b) => a.creada_en.localeCompare(b.creada_en))
      .filter((d) => {
        const k = `${d.creada_en.slice(0, 10)}-${d.kcal_obj}`;
        if (vistas.has(k)) return false;
        vistas.add(k);
        return Number(d.kcal_obj) > 0;
      });
  }, [dietas]);

  /* Meses desde el primer dato hasta hoy */
  const meses = useMemo(() => {
    const inicios = [
      ...medidas.map((s) => s.puntos[0]?.fecha),
      sesiones[0]?.fecha_inicio,
      dietasOrd[0]?.creada_en,
      ...rutinas.map((r) => r.creada_en),
    ].filter(Boolean) as string[];
    if (inicios.length === 0) return [hoyMes];
    let k = inicios.map(mesDe).sort()[0];
    const lista: string[] = [];
    while (k <= hoyMes && lista.length < 240) {
      lista.push(k);
      const [a, m] = k.split("-").map(Number);
      k = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
    }
    return lista;
  }, [medidas, sesiones, dietasOrd, rutinas, hoyMes]);

  const entrenosMes = useMemo(() => {
    const c = new Map<string, number>();
    for (const s of sesiones) c.set(mesDe(s.fecha_inicio), (c.get(mesDe(s.fecha_inicio)) ?? 0) + 1);
    return c;
  }, [sesiones]);

  /* Fases según suba o baje la dieta respecto a la anterior */
  const fases = useMemo(() => {
    const tramos: { desde: string; hasta: string; fase: Fase }[] = [];
    dietasOrd.forEach((d, i) => {
      const prev = dietasOrd[i - 1];
      let fase: Fase = "ini";
      if (prev) {
        const cambio = (d.kcal_obj - prev.kcal_obj) / prev.kcal_obj;
        /* Más de un 5 %: cambio de etapa; menos es un retoque dentro de la misma */
        fase = cambio > 0.05 ? "vol" : cambio < -0.05 ? "def" : tramos[tramos.length - 1]?.fase ?? "ini";
      }
      const desde = mesDe(d.creada_en);
      const ult = tramos[tramos.length - 1];
      if (ult && ult.fase === fase) return;
      if (ult) ult.hasta = desde;
      tramos.push({ desde, hasta: hoyMes, fase });
    });
    /* La primera dieta toma la fase de la siguiente si la hay */
    if (tramos.length > 1 && tramos[0].fase === "ini") {
      tramos[1].desde = tramos[0].desde;
      tramos.shift();
    }
    return tramos;
  }, [dietasOrd, hoyMes]);

  const [metrica, setMetrica] = useState("Peso");
  const serie = medidas.find((s) => s.nombre === metrica) ?? medidas[0] ?? null;
  const [sel, setSel] = useState<number | null>(null);
  const idx = sel ?? meses.length - 1;
  const mesSel = meses[idx];

  /* ---------------- Gráfica ---------------- */
  const W = 340,
    PX = 6,
    ARR = 12,
    ALTO = 92,
    BASE = 158;
  const x = (i: number) => PX + (meses.length > 1 ? (i * (W - 2 * PX)) / (meses.length - 1) : (W - 2 * PX) / 2);
  const mensual = useMemo(() => (serie ? porMes(serie.puntos) : new Map<string, number>()), [serie]);
  const valores = [...mensual.values()];
  const vMin = valores.length ? Math.min(...valores) : 0;
  const vMax = valores.length ? Math.max(...valores) : 1;
  const margen = Math.max((vMax - vMin) * 0.12, 0.5);
  const y = (v: number) => ARR + ((vMax + margen - v) / (vMax - vMin + 2 * margen)) * ALTO;
  const maxEntrenos = Math.max(1, ...entrenosMes.values());

  const svgRef = useRef<SVGSVGElement>(null);
  const arrastrando = useRef(false);
  function mover(e: PointerEvent<SVGSVGElement>) {
    const r = svgRef.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const paso = meses.length > 1 ? (W - 2 * PX) / (meses.length - 1) : 1;
    const i = Math.max(0, Math.min(meses.length - 1, Math.round((px - PX) / paso)));
    if (i !== idx && "vibrate" in navigator) navigator.vibrate(3);
    setSel(i);
  }

  let camino = "";
  meses.forEach((k, i) => {
    const v = mensual.get(k);
    if (v === undefined) return;
    camino += `${camino ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
  });
  const puntoSel = serie ? hastaMes(serie.puntos, mesSel) : null;
  const valorSel = mensual.get(mesSel) ?? puntoSel?.valor ?? null;

  /* ---------------- Estado del mes elegido ---------------- */
  const pesoSerie = useMemo(() => medidas.find((s) => s.nombre === "Peso"), [medidas]);
  const pesoMes = pesoSerie ? porMes(pesoSerie.puntos).get(mesSel) ?? hastaMes(pesoSerie.puntos, mesSel)?.valor ?? null : null;
  const pesoInicio = pesoSerie ? porMes(pesoSerie.puntos).values().next().value ?? null : null;
  const dietaMes = (() => {
    let r: DietaLinea | null = null;
    for (const d of dietasOrd) if (mesDe(d.creada_en) <= mesSel) r = d;
    return r;
  })();
  const faseMes = [...fases].reverse().find((f) => f.desde <= mesSel);
  const rutinasOrd = useMemo(() => [...rutinas].sort((a, b) => a.creada_en.localeCompare(b.creada_en)), [rutinas]);
  const rutinaMes = (() => {
    let r: RutinaLinea | null = null;
    for (const x of rutinasOrd) if (mesDe(x.creada_en) <= mesSel) r = x;
    return r;
  })();
  const entrenosSel = entrenosMes.get(mesSel) ?? 0;
  const otrasMedidas = useMemo(() => medidas.filter((s) => s.nombre !== "Peso"), [medidas]);
  const [verTodas, setVerTodas] = useState(false);

  /* ---------------- Capítulos (uno por meso) ---------------- */
  const [filtro, setFiltro] = useState<"todo" | "dieta" | "medidas">("todo");
  const capitulos = useMemo(() => {
    return rutinasOrd
      .map((r, i) => {
        const desde = r.creada_en.slice(0, 10);
        const hasta = rutinasOrd[i + 1]?.creada_en.slice(0, 10) ?? "9999";
        const dentro = (f: string) => f >= desde && f < hasta;
        const entrenos = sesiones.filter((s) => s.rutina_dias?.rutina_id === r.id).length;
        const pesosDentro = pesoSerie?.puntos.filter((p) => dentro(p.fecha)) ?? [];
        const hitos: { fecha: string; texto: string; tipo: "dieta" | "medidas" }[] = [];
        dietasOrd.forEach((d, j) => {
          if (!dentro(d.creada_en.slice(0, 10))) return;
          const prev = dietasOrd[j - 1];
          hitos.push({
            fecha: d.creada_en.slice(0, 10),
            tipo: "dieta",
            texto: prev
              ? `Dieta ${prev.kcal_obj < d.kcal_obj ? "sube" : prev.kcal_obj > d.kcal_obj ? "baja" : "cambia"} a ${d.kcal_obj} kcal (${conSigno(d.kcal_obj - prev.kcal_obj, 0)})`
              : `Primera dieta: ${d.kcal_obj} kcal`,
          });
        });
        /* Tomas de medidas: las que más cambian respecto a la anterior */
        const fechasToma = [...new Set(otrasMedidas.flatMap((s) => s.puntos.map((p) => p.fecha)).filter(dentro))].sort();
        for (const f of fechasToma) {
          const cambios = otrasMedidas
            .map((s) => {
              const j = s.puntos.findIndex((p) => p.fecha === f);
              if (j < 0) return null;
              const p = s.puntos[j];
              const ant = s.puntos[j - 1];
              return { s, p, d: ant ? p.valor - ant.valor : null };
            })
            .filter((c): c is { s: Medida; p: Punto; d: number | null } => !!c)
            .sort((a, b) => Math.abs(b.d ?? 0) - Math.abs(a.d ?? 0))
            .slice(0, 3);
          if (!cambios.length) continue;
          hitos.push({
            fecha: f,
            tipo: "medidas",
            texto: cambios
              .map((c) => `${c.s.nombre} ${coma(c.p.valor, 1)}${c.d !== null && Math.abs(c.d) >= 0.05 ? ` (${conSigno(c.d)})` : ""}`)
              .join(" · "),
          });
        }
        hitos.sort((a, b) => a.fecha.localeCompare(b.fecha));
        return {
          r,
          desde,
          hasta: rutinasOrd[i + 1]?.creada_en.slice(0, 10) ?? null,
          entrenos,
          pesoIni: pesosDentro[0]?.valor ?? null,
          pesoFin: pesosDentro[pesosDentro.length - 1]?.valor ?? null,
          hitos,
        };
      })
      .reverse();
  }, [rutinasOrd, sesiones, pesoSerie, dietasOrd, otrasMedidas]);

  const totalEntrenos = sesiones.length;
  const tomas = new Set(otrasMedidas.flatMap((s) => s.puntos.map((p) => p.fecha))).size;
  const pesoHoy = pesoSerie?.puntos[pesoSerie.puntos.length - 1]?.valor ?? null;
  const pesoPrimero = pesoSerie?.puntos[0]?.valor ?? null;

  if (meses.length < 2 && medidas.length === 0 && sesiones.length === 0) {
    return <div className="text-atenuado text-[13.5px]">Aún no hay historia que enseñar: aparecerá en cuanto apunte pesos, medidas o entrenos.</div>;
  }

  const anios = meses.map((k, i) => [k, i] as const).filter(([k, i]) => k.endsWith("-01") && i > 0);

  return (
    <>
      {/* ---------- Rebobinar ---------- */}
      <section className="tarjeta !p-3.5">
        <div className="titulo-tarjeta !mb-0.5">REBOBINAR</div>
        <div className="text-[20px] font-extrabold tracking-tight first-letter:uppercase">
          {textoMes(mesSel, true)}{" "}
          <span className="text-atenuado text-[13px] font-medium tracking-normal">
            · {idx === meses.length - 1 ? "ahora" : `hace ${meses.length - 1 - idx} ${meses.length - 1 - idx === 1 ? "mes" : "meses"}`}
          </span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap text-[13px] text-texto-2 mb-2 mt-0.5">
          {faseMes && (
            <span
              className="text-[11.5px] font-bold rounded-full px-2 py-0.5"
              style={{ background: `rgba(${FASES[faseMes.fase].color},.15)`, color: `rgb(${FASES[faseMes.fase].color})` }}
            >
              {FASES[faseMes.fase].nombre}
            </span>
          )}
          {rutinaMes?.nombre ?? ""}
        </div>
        <div className="grid grid-cols-3 gap-2 mb-2.5">
          <Casilla
            titulo="Peso"
            valor={pesoMes !== null ? coma(pesoMes, 1) : "—"}
            pie={
              pesoMes !== null && pesoInicio !== null && idx > 0 ? (
                <>
                  <span className={pesoMes - pesoInicio >= 0 ? "text-acento" : "text-aviso"}>{conSigno(pesoMes - pesoInicio)} kg</span> total
                </>
              ) : (
                "kg"
              )
            }
          />
          <Casilla titulo="Dieta" valor={dietaMes ? String(dietaMes.kcal_obj) : "—"} pie="kcal" />
          <Casilla
            titulo="Entrenos/mes"
            valor={String(entrenosSel)}
            pie={entrenosSel >= 16 ? "🔥 constante" : entrenosSel >= 9 ? "normal" : entrenosSel ? "flojo" : "ninguno"}
          />
        </div>

        {/* Qué se dibuja: peso o cualquier medida con más de un dato */}
        {medidas.filter((s) => s.puntos.length > 1).length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto pb-1 mb-1.5 -mx-0.5 px-0.5">
            {medidas
              .filter((s) => s.puntos.length > 1)
              .map((s) => (
                <button
                  key={s.nombre}
                  className={`chip !px-2.5 !py-1 !text-[12px] shrink-0 ${serie?.nombre === s.nombre ? "chip-activo" : ""}`}
                  onClick={() => setMetrica(s.nombre)}
                >
                  {s.nombre}
                </button>
              ))}
          </div>
        )}

        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} 170`}
          className="block w-full select-none"
          style={{ touchAction: "none" }}
          onPointerDown={(e) => {
            arrastrando.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            mover(e);
          }}
          onPointerMove={(e) => arrastrando.current && mover(e)}
          onPointerUp={() => (arrastrando.current = false)}
          aria-label={`Evolución de ${serie?.nombre ?? "peso"}, fases y entrenos por mes`}
        >
          {fases.map((f) => {
            const i = Math.max(0, meses.indexOf(f.desde));
            const j = f.hasta === hoyMes || meses.indexOf(f.hasta) < 0 ? meses.length - 1 : meses.indexOf(f.hasta);
            const c = FASES[f.fase].color;
            return (
              <g key={f.desde}>
                <rect x={x(i)} y={ARR - 4} width={Math.max(0, x(j) - x(i))} height={ALTO + 8} fill={`rgba(${c},.09)`} />
                <rect x={x(i)} y={BASE + 4} width={Math.max(0, x(j) - x(i) - 1.5)} height={4} rx={2} fill={`rgba(${c},.8)`} />
              </g>
            );
          })}
          {meses.map((k, i) => {
            const v = entrenosMes.get(k) ?? 0;
            const h = (v / maxEntrenos) * 34;
            const ancho = Math.max(1.5, Math.min(6, ((W - 2 * PX) / meses.length) * 0.6));
            return <rect key={k} x={x(i) - ancho / 2} y={BASE - h} width={ancho} height={h} rx={1.5} fill={i === idx ? "#8a949c" : "#2c353d"} />;
          })}
          {anios.map(([k, i]) => (
            <text key={k} x={x(i) + 3} y={ARR + ALTO + 1} fill="#5c666e" fontSize="9.5" fontWeight="600">
              {k.slice(0, 4)}
            </text>
          ))}
          {camino && <path d={camino} fill="none" stroke="#e8ecef" strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />}
          {/* Las tomas sueltas (medidas de pocas fechas) se ven como puntos */}
          {serie &&
            mensual.size <= 24 &&
            meses.map((k, i) =>
              mensual.has(k) ? <circle key={k} cx={x(i)} cy={y(mensual.get(k)!)} r={2.2} fill="#e8ecef" /> : null
            )}
          <line x1={x(idx)} x2={x(idx)} y1={ARR - 4} y2={BASE + 8} stroke="#29abe2" strokeWidth={1.5} />
          {valorSel !== null && <circle cx={x(idx)} cy={y(valorSel)} r={5.5} fill="#29abe2" stroke="#0a0c0e" strokeWidth={2.5} />}
          {valorSel !== null && serie && (
            <text
              x={Math.min(W - 4, Math.max(4, x(idx)))}
              y={Math.max(9, y(valorSel) - 10)}
              fill="#29abe2"
              fontSize="10"
              fontWeight="700"
              textAnchor={idx > meses.length / 2 ? "end" : "start"}
            >
              {coma(valorSel, 1)} {serie.unidad}
            </text>
          )}
        </svg>
        <div className="flex gap-3 justify-center flex-wrap text-[11.5px] text-atenuado mt-1.5">
          <span>
            <i className="inline-block w-2.5 h-2.5 rounded-[3px] align-[-1px] mr-1" style={{ background: "rgb(41,171,226)" }} />
            Volumen
          </span>
          <span>
            <i className="inline-block w-2.5 h-2.5 rounded-[3px] align-[-1px] mr-1" style={{ background: "rgb(226,180,41)" }} />
            Definición
          </span>
          <span>
            <i className="inline-block w-2.5 h-2.5 rounded-[3px] align-[-1px] mr-1 bg-[#3a4650]" />
            Entrenos al mes
          </span>
        </div>
        <div className="text-atenuado text-[12px] text-center mt-1">← arrastra para viajar en el tiempo →</div>

        {/* Todas sus medidas tal como estaban ese mes */}
        {otrasMedidas.length > 0 && (
          <div className="border-t border-borde mt-3 pt-2.5">
            <div className="titulo-tarjeta !mb-1.5">MEDIDAS EN {textoMes(mesSel).toUpperCase()}</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(verTodas ? otrasMedidas : otrasMedidas.slice(0, 6)).map((s) => {
                const p = hastaMes(s.puntos, mesSel);
                const d = p ? p.valor - s.puntos[0].valor : null;
                return (
                  <button
                    key={s.nombre}
                    className="text-left rounded-[10px] bg-campo border border-borde-2 px-2.5 py-1.5 min-w-0"
                    onClick={() => setMetrica(s.nombre)}
                  >
                    <span className="block text-[11.5px] text-atenuado truncate">{s.nombre}</span>
                    <span className="block text-[14.5px] font-bold tabular-nums">
                      {p ? `${coma(p.valor, 1)} ${s.unidad}` : "—"}
                      {d !== null && Math.abs(d) >= 0.05 && p!.fecha !== s.puntos[0].fecha && (
                        <span className="text-[11.5px] font-semibold text-atenuado"> {conSigno(d)}</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            {otrasMedidas.length > 6 && (
              <button className="ghost w-full !mt-1" onClick={() => setVerTodas((v) => !v)}>
                {verTodas ? "Ver menos" : `Ver las ${otrasMedidas.length} medidas`}
              </button>
            )}
            <div className="text-atenuado text-[11.5px] mt-1">El número pequeño es lo que ha cambiado desde la primera toma.</div>
          </div>
        )}
      </section>

      {/* ---------- Resumen ---------- */}
      <div className="grid grid-cols-2 gap-2 mb-3.5">
        <Resumen
          valor={pesoHoy !== null && pesoPrimero !== null ? `${conSigno(pesoHoy - pesoPrimero)} kg` : "—"}
          texto={pesoHoy !== null && pesoPrimero !== null ? `desde que empezó (${coma(pesoPrimero, 1)} → ${coma(pesoHoy, 1)})` : "sin pesos"}
        />
        <Resumen valor={String(totalEntrenos)} texto={`entrenos en ${meses.length} ${meses.length === 1 ? "mes" : "meses"}`} />
        <Resumen valor={String(rutinas.length)} texto={rutinas.length === 1 ? "mesociclo" : "mesociclos"} />
        <Resumen valor={String(tomas)} texto={`${tomas === 1 ? "toma" : "tomas"} de medidas`} />
      </div>

      {/* ---------- Evolución de cada medida ---------- */}
      {otrasMedidas.length > 0 && (
        <section className="tarjeta !p-3.5">
          <div className="titulo-tarjeta">EVOLUCIÓN DE SUS MEDIDAS</div>
          {otrasMedidas.map((s) => {
            const a = s.puntos[0];
            const b = s.puntos[s.puntos.length - 1];
            const d = b.valor - a.valor;
            return (
              <button
                key={s.nombre}
                className="w-full grid grid-cols-[minmax(0,1fr)_64px_auto] gap-2 items-center py-2 border-t border-borde first:border-t-0 text-left"
                onClick={() => {
                  setMetrica(s.nombre);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold truncate">{s.nombre}</span>
                  <span className="block text-[11.5px] text-atenuado">
                    {s.puntos.length} {s.puntos.length === 1 ? "toma" : "tomas"} · {textoMes(mesDe(a.fecha))}
                    {s.puntos.length > 1 ? ` → ${textoMes(mesDe(b.fecha))}` : ""}
                  </span>
                </span>
                <MiniLinea puntos={s.puntos} />
                <span className="text-right tabular-nums">
                  <span className="block text-[14px] font-bold whitespace-nowrap">
                    {coma(b.valor, 1)} {s.unidad}
                  </span>
                  {s.puntos.length > 1 && (
                    <span className="block text-[11.5px] text-atenuado whitespace-nowrap">
                      {coma(a.valor, 1)} → <b className="text-texto-2">{conSigno(d)}</b>
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </section>
      )}

      {/* ---------- Capítulos ---------- */}
      {capitulos.length > 0 && (
        <>
          <div className="flex gap-1.5 mb-2.5 flex-wrap">
            {(
              [
                ["todo", "Todo"],
                ["dieta", "Dieta"],
                ["medidas", "Medidas"],
              ] as const
            ).map(([k, t]) => (
              <button key={k} className={`chip !px-3 ${filtro === k ? "chip-activo" : ""}`} onClick={() => setFiltro(k)}>
                {t}
              </button>
            ))}
          </div>
          {capitulos.map((c, i) => {
            const marcado = rutinaMes?.id === c.r.id;
            const hitos = c.hitos.filter((h) => filtro === "todo" || h.tipo === filtro);
            const dp = c.pesoIni !== null && c.pesoFin !== null ? c.pesoFin - c.pesoIni : null;
            return (
              <div key={c.r.id} className="relative pl-[22px] mb-2.5">
                {i < capitulos.length - 1 && <span className="absolute left-[6px] top-2 -bottom-3 w-0.5 bg-borde-2" />}
                <span
                  className={`absolute left-0 top-1.5 w-3.5 h-3.5 rounded-full border-[3px] border-fondo ${c.r.activa ? "bg-verde" : "bg-acento"}`}
                />
                <button
                  className={`tarjeta !mb-0 w-full text-left !p-3 transition-colors ${marcado ? "!border-acento" : ""}`}
                  onClick={() => {
                    const k = meses.indexOf(mesDe(c.desde));
                    if (k >= 0) setSel(k);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <span className="block font-bold text-[16px] leading-tight break-words">
                    {c.r.nombre ?? "Mesociclo"}
                    {c.r.activa && (
                      <span className="ml-1.5 align-[2px] text-[10.5px] font-extrabold text-fondo bg-verde rounded-full px-1.5 py-px">AHORA</span>
                    )}
                  </span>
                  <span className="block text-atenuado text-[12px] mt-0.5">
                    {textoMes(mesDe(c.desde))}
                    {c.hasta ? ` → ${textoMes(mesDe(c.hasta))}` : " → hoy"}
                  </span>
                  <span className="flex gap-3 flex-wrap text-[12.5px] text-texto-2 mt-1.5">
                    {c.pesoIni !== null && c.pesoFin !== null && (
                      <span>
                        <b className="text-texto">
                          {coma(c.pesoIni, 1)} → {coma(c.pesoFin, 1)}
                        </b>{" "}
                        kg {dp !== null && Math.abs(dp) >= 0.05 && <>({conSigno(dp)})</>}
                      </span>
                    )}
                    <span>
                      <b className="text-texto">{c.entrenos}</b> entrenos
                    </span>
                  </span>
                  {hitos.length > 0 && (
                    <span className="block mt-2 pt-1.5 border-t border-borde">
                      {hitos.map((h, j) => (
                        <span key={j} className="grid grid-cols-[46px_minmax(0,1fr)] gap-2 text-[13px] py-1 text-texto-2">
                          <span className="text-atenuado text-[12px] tabular-nums">
                            {Number(h.fecha.slice(8, 10))} {MESES[Number(h.fecha.slice(5, 7)) - 1]}
                          </span>
                          <span className="min-w-0 break-words">{h.texto}</span>
                        </span>
                      ))}
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}

function Casilla({ titulo, valor, pie }: { titulo: string; valor: string; pie: React.ReactNode }) {
  return (
    <div className="rounded-[12px] bg-campo border border-borde-2 px-2.5 py-2 min-w-0">
      <span className="block text-[11px] text-atenuado truncate">{titulo}</span>
      <b className="block text-[17px] tabular-nums leading-tight">{valor}</b>
      <span className="block text-[11.5px] text-atenuado leading-snug">{pie}</span>
    </div>
  );
}

function Resumen({ valor, texto }: { valor: string; texto: string }) {
  return (
    <div className="rounded-[14px] bg-panel border border-borde px-3 py-2.5 min-w-0">
      <b className="block text-[19px] tabular-nums leading-tight">{valor}</b>
      <span className="block text-[12px] text-atenuado leading-snug">{texto}</span>
    </div>
  );
}

function MiniLinea({ puntos }: { puntos: Punto[] }) {
  if (puntos.length < 2) return <span />;
  const v = puntos.map((p) => p.valor);
  const min = Math.min(...v),
    max = Math.max(...v);
  const t0 = new Date(puntos[0].fecha).getTime(),
    t1 = new Date(puntos[puntos.length - 1].fecha).getTime();
  const d = puntos
    .map((p, i) => {
      const xx = t1 > t0 ? ((new Date(p.fecha).getTime() - t0) / (t1 - t0)) * 60 + 2 : 2 + (i * 60) / (puntos.length - 1);
      const yy = max > min ? 20 - ((p.valor - min) / (max - min)) * 16 : 12;
      return `${i ? "L" : "M"}${xx.toFixed(1)} ${yy.toFixed(1)}`;
    })
    .join("");
  return (
    <svg viewBox="0 0 64 24" className="w-16 h-6" aria-hidden>
      <path d={d} fill="none" stroke="#29abe2" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
