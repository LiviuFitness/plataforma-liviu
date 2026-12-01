"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pill, Plus, X } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { avisarCambio } from "@/lib/avisos";
import type { Suplemento } from "@/lib/tipos";

/**
 * Suplementos pautados al cliente. Son suyos, no de una dieta: pasan
 * solos a cada dieta nueva. El cliente los ve en «Mi dieta».
 */
export default function SuplementosCliente({ clienteId, iniciales }: { clienteId: string; iniciales: Suplemento[] }) {
  const router = useRouter();
  const [lista, setLista] = useState(iniciales);
  /** id que se edita, "nuevo" para añadir, null cerrado */
  const [editando, setEditando] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [pauta, setPauta] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  function abrir(s: Suplemento | null) {
    setEditando(s ? s.id : "nuevo");
    setNombre(s?.nombre ?? "");
    setPauta(s?.pauta ?? "");
    setError("");
  }

  async function guardar() {
    if (!nombre.trim()) return;
    setGuardando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const datos = { nombre: nombre.trim(), pauta: pauta.trim() || null };
    const r =
      editando === "nuevo"
        ? await supabase
            .from("suplementos")
            .insert({ ...datos, cliente_id: clienteId, orden: lista.length })
            .select("id, cliente_id, nombre, pauta, orden")
            .single()
        : await supabase.from("suplementos").update(datos).eq("id", editando!).select("id, cliente_id, nombre, pauta, orden").single();
    setGuardando(false);
    if (r.error || !r.data) {
      setError("No se ha podido guardar. Inténtalo de nuevo.");
      return;
    }
    const s = r.data as Suplemento;
    setLista(editando === "nuevo" ? [...lista, s] : lista.map((x) => (x.id === s.id ? s : x)));
    setEditando(null);
    avisarCambio(clienteId, "dieta");
    router.refresh();
  }

  async function borrar(s: Suplemento) {
    if (!confirm(`¿Quitar ${s.nombre}?`)) return;
    const { error: e } = await crearClienteNavegador().from("suplementos").delete().eq("id", s.id);
    if (e) return;
    setLista(lista.filter((x) => x.id !== s.id));
    router.refresh();
  }

  const formulario = (
    <div className="py-2.5 border-b border-borde last:border-0">
      <input className="input !mb-2" placeholder="Suplemento (ej.: creatina monohidrato)" value={nombre} maxLength={80} autoFocus onChange={(e) => setNombre(e.target.value)} />
      <input className="input !mb-2" placeholder="Pauta (ej.: 5 g · todos los días)" value={pauta} maxLength={120} onChange={(e) => setPauta(e.target.value)} />
      {error && <div className="text-peligro text-[12.5px] mb-2">{error}</div>}
      <div className="flex gap-2">
        <button className="chip flex-1 justify-center" onClick={() => setEditando(null)} disabled={guardando}>
          Cancelar
        </button>
        <button className="chip chip-activo flex-1 justify-center" onClick={() => void guardar()} disabled={guardando || !nombre.trim()}>
          {guardando ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div className="titulo-seccion flex items-center gap-2 mt-6">
        <Pill size={16} className="text-acento" /> Suplementos
      </div>
      <section className="tarjeta !py-1">
        {lista.length === 0 && editando !== "nuevo" && (
          <div className="text-atenuado text-[13px] py-2.5">Sin suplementos pautados.</div>
        )}
        {lista.map((s) =>
          editando === s.id ? (
            <div key={s.id}>{formulario}</div>
          ) : (
            <div key={s.id} className="flex items-center gap-3 py-2.5 border-b border-borde last:border-0">
              <button className="flex-1 min-w-0 text-left cursor-pointer" onClick={() => abrir(s)}>
                <span className="block text-[13.5px] font-semibold break-words">{s.nombre}</span>
                {s.pauta && <span className="block text-atenuado text-[12px] break-words">{s.pauta}</span>}
              </button>
              <button className="ghost !px-2 shrink-0" onClick={() => void borrar(s)} aria-label={`Quitar ${s.nombre}`}>
                <X size={16} className="text-atenuado" />
              </button>
            </div>
          )
        )}
        {editando === "nuevo" ? (
          formulario
        ) : (
          <button className="w-full flex items-center gap-1.5 py-2.5 text-acento text-[13px] font-semibold cursor-pointer" onClick={() => abrir(null)}>
            <Plus size={15} /> Añadir suplemento
          </button>
        )}
      </section>
      <div className="text-atenuado text-[12px] -mt-1 mb-4 leading-snug">
        {"Los ve en «Mi dieta» y pasan solos a cada dieta nueva."}
      </div>
    </>
  );
}
