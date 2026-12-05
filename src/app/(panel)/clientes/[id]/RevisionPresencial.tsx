"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Ruler } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { IconoTarjeta } from "@/componentes/ui";
import {
  CAMPOS_PERIMETROS,
  CAMPOS_TANITA,
  EQUIVALENTE_EXCEL,
  coma,
  fechaCorta,
  numero,
  type CampoPresencial,
  type RevisionPresencial as Revision,
} from "@/lib/historial";

const hoy = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

/**
 * Revisión presencial: lo que Liviu mide en persona — la Tanita (% grasa
 * y % masa muscular) y 6 perímetros. Solo se rellena lo que se mida ese
 * día; la fecha sale sola (hoy) y se puede cambiar. Al lado de cada
 * medida, la anterior, para ver si cuadra.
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
  mock?: { ultima: Revision | null; anterior: Partial<Record<CampoPresencial, number>> };
}) {
  const [ultima, setUltima] = useState<Revision | null>(null);
  const [anterior, setAnterior] = useState<Partial<Record<CampoPresencial, number>>>({});
  const [cargado, setCargado] = useState(false);
  const [abierta, setAbierta] = useState(false);
  const [fecha, setFecha] = useState(hoy());
  const [valores, setValores] = useState<Partial<Record<CampoPresencial, string>>>({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [guardada, setGuardada] = useState(false);

  async function cargar() {
    if (mock) {
      setUltima(mock.ultima);
      setAnterior(mock.anterior);
      setCargado(true);
      return;
    }
    const supabase = crearClienteNavegador();
    const [{ data: revs }, { data: registros }] = await Promise.all([
      supabase.from("revisiones_presenciales").select("*").eq("cliente_id", clienteId).order("fecha", { ascending: false }).limit(20),
      supabase
        .from("registro_semanal")
        .select("semana, perimetros, grasa_pct")
        .eq("cliente_id", clienteId)
        .order("semana", { ascending: false })
        .limit(200),
    ]);
    const lista = (revs ?? []) as Revision[];
    setUltima(lista[0] ?? null);
    /* «Anterior» de cada medida: la última revisión que la tenga; si
     * nunca se ha medido aquí, la última del Excel que sea la misma */
    const ant: Partial<Record<CampoPresencial, number>> = {};
    for (const c of [...CAMPOS_TANITA, ...CAMPOS_PERIMETROS]) {
      const r = lista.find((x) => x[c.clave] !== null);
      if (r) ant[c.clave] = Number(r[c.clave]);
      else {
        const col = EQUIVALENTE_EXCEL[c.clave];
        for (const reg of registros ?? []) {
          const v = c.clave === "grasa_pct" ? numero(reg.grasa_pct) : col ? numero((reg.perimetros as Record<string, unknown>)?.[col]) : null;
          if (v !== null && v !== 0) {
            ant[c.clave] = v;
            break;
          }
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

  async function guardar() {
    setError("");
    const fila: Record<string, number | string | null> = { cliente_id: clienteId, fecha };
    let alguna = false;
    for (const c of [...CAMPOS_TANITA, ...CAMPOS_PERIMETROS]) {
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
    if (!alguna) {
      setError("Rellena al menos una medida.");
      return;
    }
    setGuardando(true);
    const { error: e } = await crearClienteNavegador().from("revisiones_presenciales").insert(fila);
    setGuardando(false);
    if (e) {
      setError("No se pudo guardar. Inténtalo de nuevo.");
      return;
    }
    setAbierta(false);
    setValores({});
    setGuardada(true);
    await cargar();
  }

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
            + Medir
          </button>
        )}
      </div>

      {abierta && (
        <div className="mt-4 pt-3 border-t border-borde">
          <div className="flex justify-between items-center mb-3">
            <div className="font-semibold text-[16px] min-w-0 break-words">Revisión de {pila}</div>
            <button className="ghost shrink-0" onClick={() => setAbierta(false)}>
              Cerrar
            </button>
          </div>
          <div className="flex items-center justify-between gap-3 mb-1">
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
          <div className="text-atenuado text-[12px] mb-3">Al lado de cada medida tienes la anterior, para ver si cuadra.</div>

          <Grupo titulo="TANITA" campos={CAMPOS_TANITA} anterior={anterior} valores={valores} onCambio={setValores} />
          <Grupo titulo="PERÍMETROS (CM)" campos={CAMPOS_PERIMETROS} anterior={anterior} valores={valores} onCambio={setValores} />

          {error && (
            <div className="text-peligro text-[13.5px] mb-2 flex items-start gap-1.5">
              <AlertCircle size={14} className="shrink-0 mt-[3px]" />
              <span className="min-w-0">{error}</span>
            </div>
          )}
          <button className="cta !mb-0" onClick={guardar} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar revisión"}
          </button>
        </div>
      )}
    </section>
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
  anterior: Partial<Record<CampoPresencial, number>>;
  valores: Partial<Record<CampoPresencial, string>>;
  onCambio: (v: Partial<Record<CampoPresencial, string>>) => void;
}) {
  return (
    <div className="mb-3">
      <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] text-atenuado mb-1">
        {titulo}
        <span className="flex-1 h-px bg-borde" />
      </div>
      {campos.map((c) => (
        <div key={c.clave} className="flex items-center gap-3 py-1.5 border-b border-borde last:border-0">
          <label className="flex-1 min-w-0" htmlFor={`pr-${c.clave}`}>
            <span className="block text-[14px] leading-tight break-words">{c.etiqueta}</span>
            <span className="block text-atenuado text-[12px]">
              Anterior: {anterior[c.clave] !== undefined ? coma(anterior[c.clave]!) : "—"}
            </span>
          </label>
          <input
            id={`pr-${c.clave}`}
            className="input !mb-0 !w-[92px] text-right tabular-nums shrink-0"
            inputMode="decimal"
            placeholder="–"
            value={valores[c.clave] ?? ""}
            onChange={(e) => onCambio({ ...valores, [c.clave]: e.target.value.replace(/[^\d.,]/g, "") })}
          />
        </div>
      ))}
    </div>
  );
}
