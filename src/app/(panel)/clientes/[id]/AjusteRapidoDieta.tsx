"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Pill } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { aplicarAjuste, proponerAjusteHC } from "@/lib/ajusteDieta";
import { avisarCambio } from "@/lib/avisos";
import type { ComidaEstructurada } from "@/lib/dietas";
import type { Dieta, Medida } from "@/lib/tipos";

type Modo = 50 | 25 | "mano";
const dos = (n: number) => String(n).padStart(2, "0");
const miles = (n: number) => Math.round(n).toLocaleString("es-ES");
const coma = (n: number) => n.toFixed(1).replace(".", ",");

/** Media de peso de las últimas 3 semanas (de la más antigua a la última) */
function mediasSemanales(medidas: Medida[], ahora: number): number[] {
  const DIA = 86400000;
  const res: number[] = [];
  for (let s = 2; s >= 0; s--) {
    const hasta = ahora - s * 7 * DIA;
    const v = medidas
      .filter((m) => m.peso !== null)
      .filter((m) => {
        const t = new Date(m.fecha + "T12:00:00").getTime();
        return t > hasta - 7 * DIA && t <= hasta;
      })
      .map((m) => Number(m.peso));
    if (v.length) res.push(v.reduce((a, b) => a + b, 0) / v.length);
  }
  return res;
}

/**
 * Ajuste rápido de la dieta, como lo hace Liviu: −50 g de hidratos (su
 * ajuste habitual), −25 g o a mano. Se reparte entre las fuentes de
 * hidratos en saltos de 5 g, en los dos días (entreno y descanso), y al
 * aplicarlo se crea la Dieta N+1: la que tiene queda en el historial.
 */
export default function AjusteRapidoDieta({
  clienteId,
  nombreCliente,
  dieta,
  dietaDescanso,
  numeroActual,
  medidas,
  ahora,
}: {
  clienteId: string;
  nombreCliente: string;
  dieta: Dieta | null;
  dietaDescanso: Dieta | null;
  numeroActual: number;
  medidas: Medida[];
  ahora: number;
}) {
  const router = useRouter();
  const [modo, setModo] = useState<Modo | null>(null);
  /** Gramos de hidratos a mano (negativo = quitar) */
  const [gMano, setGMano] = useState(-50);
  const [manual, setManual] = useState<Record<string, number>>({});
  const [tipo, setTipo] = useState<"entreno" | "descanso">("entreno");
  const [motivo, setMotivo] = useState("");
  const [aplicando, setAplicando] = useState(false);
  const [error, setError] = useState("");
  const [hecho, setHecho] = useState<number | null>(null);

  if (!dieta) return null;
  const pila = nombreCliente.split(" ")[0];
  const planes = [dieta, dietaDescanso]
    .filter((d): d is Dieta => !!d)
    .map((d) => ({
      dieta: d,
      comidas: ((d.dieta_comidas ?? []) as unknown as ComidaEstructurada[]).slice().sort((a, b) => a.orden - b.orden),
    }));
  const gramosHC = modo === null ? 0 : modo === "mano" ? gMano : -modo;
  const base = gramosHC ? planes.map((p) => proponerAjusteHC(p, gramosHC)) : [];
  const propuestas = gramosHC ? planes.map((p) => proponerAjusteHC(p, gramosHC, modo === "mano" ? manual : {})) : [];
  const vista = propuestas.find((p) => p.tipo === tipo) ?? propuestas[0];
  const baseVista = base.find((p) => p.tipo === vista?.tipo);
  const hayCambios = propuestas.some((p) => p.cambios.length > 0);
  const siguiente = dos(numeroActual + 1);
  const medias = mediasSemanales(medidas, ahora);
  const etiqueta = `${gramosHC > 0 ? "+" : "−"}${Math.abs(gramosHC)} g HC`;

  function elegir(m: Modo) {
    setModo(modo === m ? null : m);
    setManual({});
    setHecho(null);
    setError("");
  }

  async function aplicar() {
    if (!vista || !hayCambios) return;
    setAplicando(true);
    setError("");
    const entreno = propuestas.find((p) => p.tipo === "entreno") ?? propuestas[0];
    const r = await aplicarAjuste(crearClienteNavegador(), {
      clienteId,
      dietaEntreno: { id: dieta!.id, kcal: Number(dieta!.kcal_obj) },
      propuestas,
      delta: Math.round(entreno.despues.kcal - entreno.antes.kcal),
      motivo: motivo.trim() ? `${etiqueta} · ${motivo.trim()}` : etiqueta,
    });
    setAplicando(false);
    if (!r) {
      setError("No se ha podido crear la dieta nueva. No ha cambiado nada: inténtalo de nuevo.");
      return;
    }
    avisarCambio(clienteId, "dieta");
    setHecho(r.numero);
    setModo(null);
    setMotivo("");
    router.refresh();
  }

  return (
    <>
      <div className="titulo-seccion">Ajuste rápido</div>
      <section className="tarjeta">
        {medias.length >= 2 && (
          <div className="text-atenuado text-[12.5px] mb-2.5 leading-snug">
            Media semanal: <span className="tabular-nums text-texto-2">{medias.map((m) => coma(m)).join(" → ")} kg</span>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2 mb-2">
          {(
            [
              [50, "−50 g HC"],
              [25, "−25 g HC"],
              ["mano", "A mano"],
            ] as [Modo, string][]
          ).map(([m, t]) => (
            <button key={t} className={`chip justify-center !px-1 ${modo === m ? "chip-activo" : ""}`} onClick={() => elegir(m)}>
              {t}
            </button>
          ))}
        </div>
        {modo === null && (
          <div className="text-atenuado text-[12px] leading-snug">
            {hecho !== null
              ? `Hecho: Dieta ${dos(hecho)} creada y aviso enviado a ${pila}. La anterior queda en el historial.`
              : "−50 g de hidratos es tu ajuste habitual. Se reparte entre sus fuentes de hidratos, en saltos de 5 g, en los dos días."}
          </div>
        )}

        {modo === "mano" && (
          <div className="flex items-center justify-between gap-3 mt-1 mb-1">
            <span className="text-[13px] text-texto-2">Hidratos al día</span>
            <span className="stepper !gap-1.5 shrink-0">
              <button onClick={() => { setGMano(Math.max(-150, gMano - 5)); setManual({}); }} aria-label="Quitar 5 g de hidratos">−</button>
              <span className="!min-w-[64px] tabular-nums">{gMano > 0 ? "+" : gMano < 0 ? "−" : ""}{Math.abs(gMano)} g</span>
              <button onClick={() => { setGMano(Math.min(150, gMano + 5)); setManual({}); }} aria-label="Añadir 5 g de hidratos">+</button>
            </span>
          </div>
        )}
      </section>

      {modo !== null && vista && (
        <>
          {propuestas.length > 1 && (
            <div className="flex gap-2 mb-2">
              {propuestas.map((p) => (
                <button key={p.tipo} className={`tab !text-[13px] ${p.tipo === vista.tipo ? "tab-activa" : ""}`} onClick={() => setTipo(p.tipo)}>
                  Día de {p.tipo}
                </button>
              ))}
            </div>
          )}
          <section className="tarjeta !p-0 overflow-hidden">
            <div className="flex justify-between gap-2 px-3.5 py-2.5 bg-campo border-b border-borde text-[11px] font-semibold uppercase tracking-wide text-atenuado">
              <span>Día de {vista.tipo}</span>
              <span className="shrink-0">antes → después</span>
            </div>
            {(baseVista?.cambios ?? []).length === 0 ? (
              <div className="text-atenuado text-[13px] px-3.5 py-3">En esta dieta no hay hidratos que ajustar: hazlo a mano en el editor.</div>
            ) : (
              (baseVista?.cambios ?? []).map((c) => {
                const g = vista.cambios.find((x) => x.itemId === c.itemId)?.despues ?? c.antes;
                const poner = (n: number) => setManual({ ...manual, [c.itemId]: Math.max(5, n) });
                return (
                  <div key={c.itemId} className="flex justify-between items-center gap-3 px-3.5 py-2.5 border-b border-borde">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold break-words leading-snug">{c.alimento}</div>
                      <div className="text-atenuado text-[11.5px] break-words">
                        {c.comida}
                        {c.opcion === 1 ? " (B)" : ""}
                      </div>
                    </div>
                    {modo === "mano" ? (
                      <span className="stepper !gap-1.5 shrink-0">
                        <button onClick={() => poner(g - 5)} aria-label={`Menos ${c.alimento}`}>−</button>
                        <span className={`!min-w-[48px] tabular-nums ${g === c.antes ? "text-atenuado" : ""}`}>{g} g</span>
                        <button onClick={() => poner(g + 5)} aria-label={`Más ${c.alimento}`}>+</button>
                      </span>
                    ) : (
                      <span className="tabular-nums text-[14px] shrink-0">
                        <span className="text-atenuado">{c.antes} g</span>
                        <ArrowRight size={12} className="inline mx-1 text-atenuado" />
                        <b className="text-aviso">{g} g</b>
                      </span>
                    )}
                  </div>
                );
              })
            )}
            <div className="flex justify-between gap-3 px-3.5 py-2.5 bg-campo text-[13px] tabular-nums">
              <span className="text-atenuado shrink-0">Total</span>
              <span className="text-right">
                <span className="text-atenuado">{miles(vista.antes.kcal)}</span> → <b>{miles(vista.despues.kcal)} kcal</b>
                <span className="text-atenuado">
                  {" "}· HC {vista.despues.carb - vista.antes.carb > 0 ? "+" : "−"}
                  {Math.abs(Math.round(vista.despues.carb - vista.antes.carb))} g
                </span>
              </span>
            </div>
          </section>

          <label className="block text-atenuado text-[12px] font-semibold mb-1">Motivo (sale en el historial)</label>
          <input
            className="input !mb-3"
            value={motivo}
            maxLength={100}
            placeholder="Ej.: peso estancado 3 semanas"
            onChange={(e) => setMotivo(e.target.value)}
          />
          <section className="tarjeta !p-3 flex items-center gap-3">
            <Pill size={17} className="text-acento shrink-0" />
            <div className="flex-1 min-w-0 text-[13px] leading-snug">
              Se crea la <b>Dieta {siguiente}</b> (entreno{dietaDescanso ? " y descanso" : ""}) con sus suplementos. La {dos(numeroActual)} queda en el
              historial.
            </div>
          </section>
          {error && (
            <div className="text-peligro text-[13px] mb-2 flex items-start gap-1.5">
              <AlertCircle size={14} className="shrink-0 mt-[3px]" />
              <span className="min-w-0">{error}</span>
            </div>
          )}
          <button className="cta" onClick={() => void aplicar()} disabled={aplicando || !hayCambios}>
            {aplicando ? "Creando…" : `Crear Dieta ${siguiente} y avisar a ${pila}`}
          </button>
        </>
      )}
    </>
  );
}
