"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pause, Plus, X } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";

export interface Etiqueta {
  texto: string;
  color: string;
}

/** Color por lo que dice: lesiones en rojo, ausencias en ámbar… */
export function colorEtiqueta(texto: string): string {
  const t = texto.toLowerCase();
  if (/lesi|dolor|operad|rotura|hernia/.test(t)) return "rojo";
  if (/viaje|vacacion|examen|fuera|trabajo/.test(t)) return "ambar";
  if (/compet|boda|evento|objetivo/.test(t)) return "morado";
  return "azul";
}

export const CLASE_ETIQUETA: Record<string, string> = {
  rojo: "bg-peligro/15 text-peligro",
  ambar: "bg-aviso/15 text-aviso",
  morado: "bg-[#a98be8]/15 text-[#a98be8]",
  azul: "bg-acento/15 text-acento",
};

const SUGERIDAS = ["Lesión hombro", "Lesión rodilla", "Lesión lumbar", "De viaje", "Exámenes", "Competición", "Presencial", "Solo dieta"];
const MOTIVOS = ["Lesión", "Vacaciones", "Viaje", "Enfermedad", "Otro"];

const iso = (d: Date) => d.toLocaleDateString("sv-SE");
const sumar = (dias: number) => iso(new Date(Date.now() + dias * 86400000));
export const fechaLarga = (f: string) =>
  new Date(`${f}T12:00:00Z`).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/**
 * Arriba de la ficha: sus etiquetas (lo que tienes que recordar al verle,
 * solo las ves tú) y la pausa con motivo y fecha de vuelta. En pausa no
 * le llegan avisos, no sale en «Hoy» ni en riesgo, y el aviso diario se
 * la quita sola el día que pusiste.
 */
export default function PausaEtiquetas({
  clienteId,
  pila,
  estado,
  pausaMotivo,
  pausaHasta,
  etiquetas: iniciales,
  usadas,
  abrirAlEntrar,
}: {
  clienteId: string;
  pila: string;
  estado: string;
  pausaMotivo: string | null;
  pausaHasta: string | null;
  etiquetas: Etiqueta[];
  usadas: string[];
  abrirAlEntrar: boolean;
}) {
  const router = useRouter();
  const [etiquetas, setEtiquetas] = useState(iniciales);
  const [anadiendo, setAnadiendo] = useState(false);
  const [nueva, setNueva] = useState("");
  const [hoja, setHoja] = useState(abrirAlEntrar && estado === "activo");
  const [motivo, setMotivo] = useState("Lesión");
  const [plazo, setPlazo] = useState<string>("14");
  const [fecha, setFecha] = useState(() => sumar(14));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const pausado = estado === "pausado";
  const propuestas = [...new Set([...usadas, ...SUGERIDAS])].filter((t) => !etiquetas.some((e) => e.texto === t));

  async function anadir(texto: string) {
    const t = texto.trim();
    if (!t || etiquetas.some((e) => e.texto.toLowerCase() === t.toLowerCase())) return;
    const e = { texto: t, color: colorEtiqueta(t) };
    setEtiquetas((x) => [...x, e]);
    setNueva("");
    const { error: fallo } = await crearClienteNavegador().from("cliente_etiquetas").insert({ cliente_id: clienteId, ...e });
    if (fallo) {
      setEtiquetas((x) => x.filter((y) => y.texto !== t));
      setError("No se ha podido guardar la etiqueta.");
    }
  }

  async function quitar(texto: string) {
    setEtiquetas((x) => x.filter((y) => y.texto !== texto));
    await crearClienteNavegador().from("cliente_etiquetas").delete().eq("cliente_id", clienteId).eq("texto", texto);
  }

  const hasta = plazo === "sin" ? null : plazo === "fecha" ? fecha : sumar(Number(plazo));

  async function pausar() {
    setGuardando(true);
    setError("");
    const { error: fallo } = await crearClienteNavegador()
      .from("profiles")
      .update({ estado: "pausado", pausa_motivo: motivo, pausa_hasta: hasta })
      .eq("id", clienteId);
    setGuardando(false);
    if (fallo) return setError("No se ha podido pausar. Vuelve a probar.");
    setHoja(false);
    router.replace(`/clientes/${clienteId}`);
    router.refresh();
  }

  async function reanudar() {
    setGuardando(true);
    const { error: fallo } = await crearClienteNavegador()
      .from("profiles")
      .update({ estado: "activo", pausa_motivo: null, pausa_hasta: null })
      .eq("id", clienteId);
    setGuardando(false);
    if (fallo) return setError("No se ha podido quitar la pausa.");
    router.refresh();
  }

  return (
    <>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {etiquetas.map((e) => (
          <span key={e.texto} className={`inline-flex items-center gap-1 rounded-full pl-2.5 pr-1 py-1 text-[12.5px] font-semibold ${CLASE_ETIQUETA[e.color] ?? CLASE_ETIQUETA.azul}`}>
            <span className="break-words min-w-0">{e.texto}</span>
            <button onClick={() => quitar(e.texto)} className="w-6 h-6 grid place-items-center opacity-70" aria-label={`Quitar ${e.texto}`}>
              <X size={13} />
            </button>
          </span>
        ))}
        <button
          onClick={() => setAnadiendo((v) => !v)}
          className="inline-flex items-center gap-1 rounded-full border border-dashed border-borde-2 px-2.5 py-1 text-[12.5px] text-atenuado min-h-[32px]"
        >
          <Plus size={13} /> Etiqueta
        </button>
      </div>

      {anadiendo && (
        <div className="tarjeta !p-3">
          <form
            className="flex gap-1.5 mb-2"
            onSubmit={(e) => {
              e.preventDefault();
              void anadir(nueva);
            }}
          >
            <input className="input !mb-0 flex-1" placeholder="Escribe una etiqueta…" value={nueva} onChange={(e) => setNueva(e.target.value)} maxLength={40} />
            <button className="mini !w-auto px-3 !h-auto" type="submit" disabled={!nueva.trim()}>
              Añadir
            </button>
          </form>
          <div className="flex flex-wrap gap-1.5">
            {propuestas.slice(0, 10).map((t) => (
              <button key={t} onClick={() => anadir(t)} className={`rounded-full px-2.5 py-1 text-[12.5px] font-semibold min-h-[32px] ${CLASE_ETIQUETA[colorEtiqueta(t)]}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
      )}

      <section className="tarjeta !p-3.5" style={{ borderColor: "color-mix(in srgb, #a98be8 40%, transparent)" }}>
        <div className="titulo-tarjeta !mb-2 !text-[#a98be8]">PAUSA</div>
        {pausado ? (
          <>
            <div className="text-[14px] leading-snug mb-1">
              <b>En pausa</b>
              {pausaMotivo ? ` · ${pausaMotivo}` : ""}
            </div>
            <div className="text-texto-2 text-[13px] leading-snug mb-3">
              {pausaHasta
                ? `Vuelve el ${fechaLarga(pausaHasta)}: ese día se le quita sola y te sale en «Hoy».`
                : "Sin fecha de vuelta: quítasela tú cuando vuelva."}
            </div>
            <button className="mini !w-full !h-[42px]" onClick={reanudar} disabled={guardando}>
              {guardando ? "Guardando…" : "Quitar la pausa ya"}
            </button>
          </>
        ) : (
          <>
            <div className="text-texto-2 text-[13px] leading-snug mb-3">
              Si no va a entrenar una temporada (lesión, viaje, vacaciones), páusalo y deja de salirte en «Hoy».
            </div>
            <button className="mini !w-full !h-[42px] flex items-center justify-center gap-1.5 !text-[#a98be8]" onClick={() => setHoja(true)}>
              <Pause size={15} /> Pausar a {pila}
            </button>
          </>
        )}
        {error && <div className="text-peligro text-[12.5px] mt-2">{error}</div>}
      </section>

      {hoja && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end justify-center" onClick={() => setHoja(false)}>
          <div
            className="w-full max-w-[480px] bg-panel border-t border-borde-2 rounded-t-[20px] px-[18px] pt-3 max-h-[90vh] overflow-y-auto"
            style={{ paddingBottom: "calc(20px + env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded bg-borde-2 mx-auto mb-3" />
            <h3 className="text-[18px] font-bold mb-1">Pausar a {pila}</h3>
            <div className="text-texto-2 text-[13px] mb-1">Mientras esté en pausa:</div>
            <ul className="text-[13.5px] text-texto-2 mb-3 space-y-1">
              {["No le llegan avisos de entrenar ni de la dieta", "No te sale en «Hoy» ni en riesgo", "Puede seguir entrando a la app y ver su rutina"].map((t) => (
                <li key={t} className="flex gap-2">
                  <span className="text-verde font-bold">✓</span>
                  <span className="min-w-0">{t}</span>
                </li>
              ))}
            </ul>
            <div className="text-atenuado text-[12px] font-semibold mb-1.5">MOTIVO</div>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {MOTIVOS.map((m) => (
                <button key={m} onClick={() => setMotivo(m)} className={`chip ${motivo === m ? "chip-activo" : ""}`}>
                  {m}
                </button>
              ))}
            </div>
            <div className="text-atenuado text-[12px] font-semibold mb-1.5">HASTA</div>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {(
                [
                  ["7", "1 semana"],
                  ["14", "2 semanas"],
                  ["30", "1 mes"],
                  ["fecha", "Elegir fecha"],
                  ["sin", "Sin fecha"],
                ] as const
              ).map(([v, t]) => (
                <button key={v} onClick={() => setPlazo(v)} className={`chip ${plazo === v ? "chip-activo" : ""}`}>
                  {t}
                </button>
              ))}
            </div>
            {plazo === "fecha" && (
              <input type="date" className="input" value={fecha} min={sumar(1)} onChange={(e) => setFecha(e.target.value)} />
            )}
            <div className="text-texto-2 text-[13px] mb-3 mt-1">
              {hasta ? `Vuelve el ${fechaLarga(hasta)}.` : "Sin fecha: se la quitas tú cuando vuelva."}
            </div>
            <button className="cta !bg-[#a98be8]" onClick={pausar} disabled={guardando || (plazo === "fecha" && !fecha)}>
              {guardando ? "Guardando…" : "Pausar"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
