"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { copiarDieta } from "@/lib/copiarPlan";
import type { Dieta } from "@/lib/tipos";

/** Las dos dietas (entreno/descanso) de un turno. Sin número: en el
 * editor se corrigen en el sitio, no crean Dieta N+1. */
export function dietaDeTurno(dietas: Dieta[], turno: string) {
  const de = (tipo: "entreno" | "descanso") => {
    const d = dietas.find((x) => x.variante === turno && x.tipo === tipo);
    return d ? { ...d, numero: null } : null;
  };
  return { entreno: de("entreno"), descanso: de("descanso") };
}

/** Fila «Dieta 1 · Mañanas · Noches» en la ficha (como la ve el
 * cliente en Mi dieta), con añadir y quitar dietas por turno. */
export default function DietasTurnoFicha({
  clienteId,
  dieta,
  dietaDescanso,
  dietasTurno,
  turno,
  alElegir,
}: {
  clienteId: string;
  dieta: Dieta | null;
  dietaDescanso: Dieta | null;
  dietasTurno: Dieta[];
  turno: string | null;
  alElegir: (t: string | null) => void;
}) {
  const router = useRouter();
  const nombres = [...new Set(dietasTurno.map((d) => d.variante ?? ""))].filter(Boolean);
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [quitando, setQuitando] = useState(false);

  async function crear() {
    const n = nombre.trim();
    if (!n || !dieta) return;
    if (nombres.some((x) => x.toLowerCase() === n.toLowerCase())) {
      setError("Ya hay una dieta con ese nombre.");
      return;
    }
    setOcupado(true);
    setError("");
    const supabase = crearClienteNavegador();
    const hechas: string[] = [];
    for (const origen of [dieta, dietaDescanso]) {
      if (!origen) continue;
      const id = await copiarDieta(supabase, origen.id, {
        nombre: origen.nombre ?? null,
        cliente_id: clienteId,
        es_plantilla: false,
        activa: false,
        numero: origen.numero ?? undefined,
        variante: n,
      });
      if (!id) {
        if (hechas.length) await supabase.from("dietas").delete().in("id", hechas);
        setOcupado(false);
        setError("No se pudo crear. Inténtalo de nuevo.");
        return;
      }
      hechas.push(id);
    }
    setOcupado(false);
    setCreando(false);
    setNombre("");
    alElegir(n);
    router.refresh();
  }

  async function quitar() {
    if (!turno) return;
    setOcupado(true);
    setError("");
    const supabase = crearClienteNavegador();
    const { error: e } = await supabase
      .from("dietas")
      .delete()
      .eq("cliente_id", clienteId)
      .eq("variante", turno);
    setOcupado(false);
    setQuitando(false);
    if (e) {
      setError("No se pudo quitar. Inténtalo de nuevo.");
      return;
    }
    alElegir(null);
    router.refresh();
  }

  return (
    <div className="mb-3">
      {nombres.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          <button className={turno === null ? "chip chip-activo" : "chip"} onClick={() => alElegir(null)}>
            {dieta?.numero ? `Dieta ${dieta.numero}` : "Su dieta"}
          </button>
          {nombres.map((n) => (
            <button key={n} className={turno === n ? "chip chip-activo" : "chip"} onClick={() => alElegir(n)}>
              {n}
            </button>
          ))}
        </div>
      )}

      {creando ? (
        <div className="tarjeta !py-3">
          <div className="text-[13.5px] mb-2">
            Dieta por turno: copia la Dieta {dieta?.numero ?? ""} (entreno y descanso) y luego la cambias. El cliente la elige arriba en Mi dieta.
          </div>
          <input
            className="input !mb-2"
            placeholder="Nombre: p. ej. Mañanas"
            value={nombre}
            maxLength={20}
            onChange={(e) => setNombre(e.target.value)}
          />
          <div className="flex gap-2">
            <button className="ghost flex-1" onClick={() => setCreando(false)} disabled={ocupado}>
              Cancelar
            </button>
            <button className="cta flex-1 !mb-0" onClick={() => void crear()} disabled={ocupado || !nombre.trim()}>
              {ocupado ? "Creando…" : "Crear"}
            </button>
          </div>
        </div>
      ) : quitando && turno ? (
        <div className="tarjeta !py-3">
          <div className="text-[13.5px] mb-2">
            ¿Quitar la dieta «{turno}» (entreno y descanso)? El cliente dejará de verla. No se puede deshacer.
          </div>
          <div className="flex gap-2">
            <button className="ghost flex-1" onClick={() => setQuitando(false)} disabled={ocupado}>
              Cancelar
            </button>
            <button className="cta flex-1 !mb-0 !bg-peligro" onClick={() => void quitar()} disabled={ocupado}>
              {ocupado ? "Quitando…" : "Quitar"}
            </button>
          </div>
        </div>
      ) : (
        dieta && (
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <button className="text-acento text-[13px] flex items-center gap-1" onClick={() => setCreando(true)}>
              <Plus size={14} /> Dieta por turno
            </button>
            {turno && (
              <button className="text-atenuado text-[13px] flex items-center gap-1" onClick={() => setQuitando(true)}>
                <Trash2 size={13} /> Quitar «{turno}»
              </button>
            )}
          </div>
        )
      )}
      {error && <div className="text-peligro text-[13px] mt-1.5">{error}</div>}
    </div>
  );
}
