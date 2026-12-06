"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Ruler } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { IconoTarjeta } from "@/componentes/ui";
import {
  CAMPOS_PERIMETROS,
  CAMPOS_PLIEGUES,
  CAMPOS_TANITA,
  EQUIVALENTE_EXCEL,
  coma,
  fechaCorta,
  numero,
  type CampoPresencial,
  type RevisionPresencial as Revision,
} from "@/lib/historial";

const hoy = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

const TODOS = [...CAMPOS_TANITA, ...CAMPOS_PERIMETROS, ...CAMPOS_PLIEGUES];
const UNIDAD: Partial<Record<CampoPresencial, string>> = { grasa_pct: "%", musculo_pct: "%", pliegue_abdominal: "mm" };
/** Medidas en las que subir es lo bueno; cuádriceps y glúteo, según el
 * objetivo, así que sin color */
const SUBE_BIEN = new Set<CampoPresencial>(["musculo_pct", "brazo_der", "brazo_izq"]);
const SIN_COLOR = new Set<CampoPresencial>(["cuadriceps", "gluteo"]);
const CORTO: Partial<Record<CampoPresencial, string>> = {
  grasa_pct: "% grasa",
  musculo_pct: "% músculo",
  brazo_der: "Brazo der.",
  brazo_izq: "Brazo izq.",
  pliegue_abdominal: "Pliegue abd.",
};

/** Cuestionario rápido: se guarda en las notas de la revisión de ese día */
const PREGUNTAS: [string, string[]][] = [
  ["¿Cómo va con la dieta?", ["La cumple", "Casi siempre", "Le cuesta"]],
  ["¿Hambre?", ["Poca", "Normal", "Mucha"]],
  ["¿Cómo duerme?", ["Bien", "Regular", "Mal"]],
  ["¿Energía en los entrenos?", ["Alta", "Normal", "Baja"]],
  ["¿Molestias o lesiones?", ["Ninguna", "Alguna"]],
  ["¿Estrés esta temporada?", ["Bajo", "Medio", "Alto"]],
];
const ETIQUETA_NOTA: Record<string, string> = {
  "¿Cómo va con la dieta?": "Dieta",
  "¿Hambre?": "Hambre",
  "¿Cómo duerme?": "Sueño",
  "¿Energía en los entrenos?": "Energía en los entrenos",
  "¿Molestias o lesiones?": "Molestias o lesiones",
  "¿Estrés esta temporada?": "Estrés",
};

/**
 * Revisión presencial: lo que Liviu mide en persona (Tanita, perímetros y
 * pliegue) y un cuestionario rápido con notas, todo con la fecha de ese
 * día. Debajo, su historial como en el Excel: una columna por revisión,
 * de la más nueva a la más vieja.
 */
export default function RevisionPresencial({
  clienteId,
  pila,
  ahora,
  mock,
}: {
  clienteId: string;
  pila: string;
  ahora: number;
  /** Solo para la maqueta (dev-mock) */
  mock?: { lista: Revision[] };
}) {
  const [lista, setLista] = useState<Revision[]>([]);
  const [anterior, setAnterior] = useState<Partial<Record<CampoPresencial, { v: number; fecha: string | null }>>>({});
  const [cargado, setCargado] = useState(false);
  const [abierta, setAbierta] = useState(false);
  const [fecha, setFecha] = useState(hoy());
  const [valores, setValores] = useState<Partial<Record<CampoPresencial, string>>>({});
  const [respuestas, setRespuestas] = useState<Record<string, string>>({});
  const [notas, setNotas] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [guardada, setGuardada] = useState(false);

  async function cargar() {
    let revs: Revision[];
    let registros: { semana: string; perimetros: unknown; pliegues: unknown; grasa_pct: unknown }[] = [];
    if (mock) revs = mock.lista;
    else {
      const supabase = crearClienteNavegador();
      const [r1, r2] = await Promise.all([
        supabase.from("revisiones_presenciales").select("*").eq("cliente_id", clienteId).order("fecha", { ascending: false }).limit(60),
        supabase
          .from("registro_semanal")
          .select("semana, perimetros, pliegues, grasa_pct")
          .eq("cliente_id", clienteId)
          .order("semana", { ascending: false })
          .limit(200),
      ]);
      revs = (r1.data ?? []) as Revision[];
      registros = r2.data ?? [];
    }
    setLista(revs);
    /* «Anterior» de cada medida: la última revisión que la tenga; si
     * nunca se ha medido aquí, la última del Excel que sea la misma */
    const ant: Partial<Record<CampoPresencial, { v: number; fecha: string | null }>> = {};
    for (const c of TODOS) {
      const r = revs.find((x) => x[c.clave] !== null);
      if (r) {
        ant[c.clave] = { v: Number(r[c.clave]), fecha: r.fecha };
        continue;
      }
      for (const reg of registros) {
        const v =
          c.clave === "grasa_pct"
            ? numero(reg.grasa_pct)
            : c.clave === "pliegue_abdominal"
              ? numero((reg.pliegues as Record<string, unknown>)?.ABDOMINAL)
              : EQUIVALENTE_EXCEL[c.clave]
                ? numero((reg.perimetros as Record<string, unknown>)?.[EQUIVALENTE_EXCEL[c.clave]!])
                : null;
        if (v !== null && v !== 0) {
          ant[c.clave] = { v, fecha: reg.semana };
          break;
        }
      }
    }
    setAnterior(ant);
    setCargado(true);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId]);

  function textoNotas() {
    const lineas = PREGUNTAS.filter(([q]) => respuestas[q]).map(([q]) => `${ETIQUETA_NOTA[q]}: ${respuestas[q]}`);
    const libre = notas.trim();
    return [...lineas, ...(libre ? [lineas.length ? `Notas: ${libre}` : libre] : [])].join("\n") || null;
  }

  async function guardar() {
    setError("");
    const fila: Record<string, number | string | null> = { cliente_id: clienteId, fecha };
    let alguna = false;
    for (const c of TODOS) {
      const t = (valores[c.clave] ?? "").trim();
      if (!t) {
        fila[c.clave] = null;
        continue;
      }
      const n = numero(t);
      if (n === null || n <= 0 || n > 300) {
        setError(`Revisa «${c.etiqueta}»: ${t} no es una medida válida.`);
        return;
      }
      fila[c.clave] = n;
      alguna = true;
    }
    fila.notas = textoNotas();
    if (!alguna && !fila.notas) {
      setError("Rellena al menos una medida, una pregunta o una nota.");
      return;
    }
    setGuardando(true);
    const { error: e } = mock ? { error: null } : await crearClienteNavegador().from("revisiones_presenciales").insert(fila);
    setGuardando(false);
    if (e) {
      setError("No se pudo guardar. Inténtalo de nuevo.");
      return;
    }
    setAbierta(false);
    setValores({});
    setRespuestas({});
    setNotas("");
    setGuardada(true);
    if (!mock) await cargar();
  }

  const ultima = lista[0] ?? null;
  const dias = ultima ? Math.round((ahora - new Date(ultima.fecha + "T12:00:00").getTime()) / 86_400_000) : null;

  return (
    <section className="tarjeta">
      <div className="flex items-center gap-3">
        <IconoTarjeta Icono={Ruler} color="var(--color-turquesa)" tamano={34} />
        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-semibold leading-tight">Revisión presencial</div>
          <div className="text-atenuado text-[12.5px] leading-snug">
            {!cargado
              ? "…"
              : ultima
                ? `Última: ${fechaCorta(ultima.fecha)} · ${dias === 0 ? "hoy" : `hace ${dias} ${dias === 1 ? "día" : "días"}`}`
                : "Aún no le has medido en persona"}
            {guardada && <span className="text-verde"> · guardada ✓</span>}
          </div>
        </div>
        {!abierta && (
          <button
            className="cta !w-auto !mb-0 !px-4 !py-2 shrink-0"
            onClick={() => {
              setFecha(hoy());
              setAbierta(true);
              setGuardada(false);
            }}
          >
            + Revisión
          </button>
        )}
      </div>

      {abierta && (
        <div className="mt-4 pt-3 border-t border-borde">
          <div className="flex justify-between items-center gap-3 mb-3">
            <div className="font-semibold text-[16px] min-w-0 break-words">Revisión de {pila}</div>
            <button className="ghost shrink-0" onClick={() => setAbierta(false)}>
              Cerrar
            </button>
          </div>
          <div className="flex items-center justify-between gap-3 mb-3">
            <label className="text-[14px]" htmlFor="fecha-presencial">
              Fecha
            </label>
            <input
              id="fecha-presencial"
              type="date"
              className="input !mb-0 !w-auto"
              value={fecha}
              max={hoy()}
              onChange={(e) => setFecha(e.target.value || hoy())}
            />
          </div>

          <Grupo titulo="BÁSCULA" campos={CAMPOS_TANITA} anterior={anterior} valores={valores} onCambio={setValores} />
          <Grupo titulo="PERÍMETROS" campos={CAMPOS_PERIMETROS} anterior={anterior} valores={valores} onCambio={setValores} />
          <Grupo titulo="PLIEGUES" campos={CAMPOS_PLIEGUES} anterior={anterior} valores={valores} onCambio={setValores} />

          <Titulo texto="CUESTIONARIO" />
          {PREGUNTAS.map(([q, ops]) => (
            <div key={q} className="mb-3">
              <div className="text-[13.5px] font-semibold mb-1.5">{q}</div>
              <div className="flex flex-wrap gap-1.5">
                {ops.map((o) => (
                  <button
                    key={o}
                    type="button"
                    className={`chip ${respuestas[q] === o ? "chip-activo" : ""}`}
                    onClick={() => setRespuestas((r) => ({ ...r, [q]: r[q] === o ? "" : o }))}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <label className="block text-[13.5px] font-semibold mb-1.5" htmlFor="notas-presencial">
            Notas de la revisión
          </label>
          <textarea
            id="notas-presencial"
            className="input min-h-[84px]"
            placeholder="Lo que te cuente, lo que veas, lo que acordéis…"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
          />

          {error && (
            <div className="text-peligro text-[13.5px] mb-2 flex items-start gap-1.5">
              <AlertCircle size={14} className="shrink-0 mt-[3px]" />
              <span className="min-w-0">{error}</span>
            </div>
          )}
          <button className="cta !mb-4" onClick={guardar} disabled={guardando}>
            {guardando ? "Guardando…" : `Guardar revisión del ${fechaCorta(fecha)}`}
          </button>

          <Historial lista={lista} valores={valores} />
        </div>
      )}
    </section>
  );
}

function Titulo({ texto }: { texto: string }) {
  return (
    <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-2">
      {texto}
      <span className="flex-1 h-px bg-borde" />
    </div>
  );
}

function Grupo({
  titulo,
  campos,
  anterior,
  valores,
  onCambio,
}: {
  titulo: string;
  campos: { clave: CampoPresencial; etiqueta: string }[];
  anterior: Partial<Record<CampoPresencial, { v: number; fecha: string | null }>>;
  valores: Partial<Record<CampoPresencial, string>>;
  onCambio: (v: Partial<Record<CampoPresencial, string>>) => void;
}) {
  return (
    <div className="mb-4">
      <Titulo texto={titulo} />
      <div className="grid grid-cols-2 gap-2">
        {campos.map((c) => {
          const a = anterior[c.clave];
          return (
            <label key={c.clave} htmlFor={`pr-${c.clave}`} className="block rounded-[12px] bg-campo border border-borde px-2.5 py-2 min-w-0">
              <span className="block text-atenuado text-[11.5px] leading-tight break-words">{c.etiqueta}</span>
              <span className="flex items-baseline gap-1.5 mt-0.5">
                <input
                  id={`pr-${c.clave}`}
                  className="flex-1 w-0 bg-transparent border-0 outline-none p-0 text-[19px] font-bold tabular-nums placeholder:text-borde-2"
                  inputMode="decimal"
                  placeholder="—"
                  value={valores[c.clave] ?? ""}
                  onChange={(e) => onCambio({ ...valores, [c.clave]: e.target.value.replace(/[^\d.,]/g, "") })}
                />
                <span className="text-atenuado text-[12px] shrink-0">{UNIDAD[c.clave] ?? "cm"}</span>
              </span>
              <span className="block text-atenuado text-[11px] mt-0.5 break-words">
                Anterior: {a ? `${coma(a.v)}${a.fecha ? ` el ${fechaCorta(a.fecha)}` : ""}` : "nunca medido"}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

/** Como la hoja de medidas del Excel: una fila por medida y una columna
 * por revisión (la de hoy, con lo que se va escribiendo, la primera). */
function Historial({ lista, valores }: { lista: Revision[]; valores: Partial<Record<CampoPresencial, string>> }) {
  const filas = TODOS.filter((c) => lista.some((r) => r[c.clave] !== null) || (valores[c.clave] ?? "").trim());
  const conNotas = lista.filter((r) => r.notas);
  if (!filas.length && !conNotas.length) return null;
  const color = (c: CampoPresencial, v: number, antes: number | undefined) => {
    if (antes === undefined || v === antes || SIN_COLOR.has(c)) return undefined;
    const mejora = SUBE_BIEN.has(c) ? v > antes : v < antes;
    return mejora ? "var(--color-verde)" : "var(--color-peligro)";
  };
  const celda = "px-2.5 py-1.5 border-b border-borde whitespace-nowrap";
  const num = `${celda} text-right`;
  return (
    <>
      {filas.length > 0 && (
        <div className="mb-4">
          <Titulo texto="HISTORIAL DE MEDIDAS" />
          <div className="w-0 min-w-full overflow-x-auto rounded-[12px] border border-borde">
            <table className="text-[12.5px] tabular-nums" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr className="bg-campo text-atenuado text-[11px]">
                  <th className={`${celda} sticky left-0 z-[1] bg-campo text-left font-semibold border-r`}>Medida</th>
                  <th className={`${num} text-acento font-semibold`}>Hoy</th>
                  {lista.map((r) => (
                    <th key={r.id} className={`${num} font-semibold`}>
                      {fechaCorta(r.fecha)} {r.fecha.slice(2, 4)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filas.map((c) => {
                  const hoyV = numero((valores[c.clave] ?? "").trim());
                  const primera = lista.find((r) => r[c.clave] !== null);
                  return (
                    <tr key={c.clave}>
                      <td className={`${celda} sticky left-0 z-[1] bg-panel text-left font-semibold text-texto-2 border-r`}>
                        {CORTO[c.clave] ?? c.etiqueta}
                      </td>
                      <td className={num} style={{ color: hoyV === null ? "var(--color-borde-2)" : color(c.clave, hoyV, primera ? Number(primera[c.clave]) : undefined) }}>
                        {hoyV === null ? "—" : coma(hoyV)}
                      </td>
                      {lista.map((r, i) => {
                        const v = r[c.clave];
                        const antes = lista.slice(i + 1).find((x) => x[c.clave] !== null)?.[c.clave];
                        return (
                          <td
                            key={r.id}
                            className={num}
                            style={{ color: v === null ? "var(--color-borde-2)" : color(c.clave, Number(v), antes == null ? undefined : Number(antes)) }}
                          >
                            {v === null ? "—" : coma(Number(v))}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="text-atenuado text-[11.5px] mt-1.5">
            En verde lo que mejora frente a la revisión anterior y en rojo lo que empeora. Desliza para ver las más antiguas.
          </div>
        </div>
      )}
      {conNotas.length > 0 && (
        <div>
          <Titulo texto="NOTAS DE REVISIONES ANTERIORES" />
          {conNotas.slice(0, 6).map((r) => (
            <div key={r.id} className="py-2 border-b border-borde last:border-0 text-[13px]">
              <div className="font-semibold text-[12px] text-texto-2">
                {fechaCorta(r.fecha)} {r.fecha.slice(0, 4)}
              </div>
              <div className="whitespace-pre-line break-words">{r.notas}</div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
