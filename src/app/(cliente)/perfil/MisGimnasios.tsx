"use client";

/* Perfil › Mis gimnasios: dónde entrena y los agujeros de cada banco.
 * Los agujeros se apuntan sobre todo durante el entreno (al tocar la
 * pastilla del banco); aquí se ven, se corrigen y se borran. */
import { useState } from "react";
import { MapPin, Pencil, Plus, Trash2, X } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import type { Gimnasio } from "@/lib/gimnasios";

export default function MisGimnasios({
  clienteId,
  iniciales,
  habitual,
}: {
  clienteId: string;
  iniciales: Gimnasio[];
  /** El de su último entreno */
  habitual: string | null;
}) {
  const [lista, setLista] = useState(iniciales);
  const [editando, setEditando] = useState<Gimnasio | null>(null);
  const [nuevo, setNuevo] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function anadir() {
    const nombre = (nuevo ?? "").trim();
    if (!nombre) return;
    const { data, error: e } = await crearClienteNavegador()
      .from("gimnasios")
      .insert({ cliente_id: clienteId, nombre, orden: lista.length })
      .select("id, nombre")
      .single();
    if (e || !data) return setError("No se pudo añadir. Inténtalo de nuevo.");
    setLista((l) => [...l, { id: data.id as string, nombre: data.nombre as string, agujeros: {} }]);
    setNuevo(null);
    setError("");
  }

  async function guardar(g: Gimnasio) {
    const nombre = g.nombre.trim();
    if (!nombre) return;
    const { error: e } = await crearClienteNavegador()
      .from("gimnasios")
      .update({ nombre, agujeros: g.agujeros })
      .eq("id", g.id);
    if (e) return setError("No se pudo guardar. Inténtalo de nuevo.");
    setLista((l) => l.map((x) => (x.id === g.id ? { ...g, nombre } : x)));
    setEditando(null);
    setError("");
  }

  async function borrar(g: Gimnasio) {
    if (!confirm(`¿Borrar ${g.nombre}? Tus entrenos de allí se quedan, solo dejan de decir dónde fueron.`)) return;
    const { error: e } = await crearClienteNavegador().from("gimnasios").delete().eq("id", g.id);
    if (e) return setError("No se pudo borrar. Inténtalo de nuevo.");
    setLista((l) => l.filter((x) => x.id !== g.id));
    setEditando(null);
  }

  const ordenados = (a: Record<string, number>) => Object.entries(a).sort((x, y) => Number(x[0]) - Number(y[0]));

  return (
    <section className="tarjeta">
      <div className="titulo-tarjeta">MIS GIMNASIOS</div>
      {lista.length === 0 && (
        <div className="text-atenuado text-[13px] leading-snug mb-3">
          Si entrenas en más de un gimnasio, añádelos: tus kilos de referencia y los agujeros del banco serán los de cada uno.
        </div>
      )}
      <div className="flex flex-col gap-2.5">
        {lista.map((g) => (
          <div key={g.id} className="rounded-[12px] border border-borde-2 bg-campo p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-[15px] min-w-0">
                <MapPin size={15} className="text-acento shrink-0" />
                <span className="truncate">{g.nombre}</span>
                {g.id === habitual && lista.length > 1 && (
                  <span className="text-[11px] font-semibold text-acento bg-acento/10 rounded-full px-2 py-0.5 shrink-0">Habitual</span>
                )}
              </div>
              <button type="button" className="text-atenuado p-1 cursor-pointer shrink-0" aria-label={`Editar ${g.nombre}`} onClick={() => setEditando({ ...g, agujeros: { ...g.agujeros } })}>
                <Pencil size={14} />
              </button>
            </div>
            {Object.keys(g.agujeros).length > 0 ? (
              <>
                <div className="text-atenuado text-[11.5px] font-semibold tracking-wide mt-2 mb-1.5">AGUJEROS DEL BANCO</div>
                <div className="flex flex-wrap gap-1.5">
                  {ordenados(g.agujeros).map(([gr, n]) => (
                    <span key={gr} className="text-[13px] tabular-nums rounded-[8px] border border-borde px-2 py-1">
                      <span className="text-atenuado">{gr}º</span> <b>→ {n}</b>
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-atenuado text-[12px] mt-1.5">Los agujeros del banco se apuntan durante el entreno.</div>
            )}
          </div>
        ))}

        {nuevo === null ? (
          <button
            type="button"
            className="flex items-center justify-center gap-1.5 h-11 rounded-[12px] border border-dashed border-borde-2 text-atenuado text-[13.5px] cursor-pointer"
            onClick={() => setNuevo("")}
          >
            <Plus size={15} /> Añadir gimnasio
          </button>
        ) : (
          <div className="flex gap-2">
            <input
              autoFocus
              className="input flex-1 min-w-0 !mb-0 !text-[16px]"
              placeholder="Nombre del gimnasio"
              maxLength={40}
              value={nuevo}
              onChange={(e) => setNuevo(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void anadir()}
            />
            <button type="button" className="ghost h-11 px-4 shrink-0" disabled={!nuevo.trim()} onClick={() => void anadir()}>
              Añadir
            </button>
            <button type="button" className="text-atenuado px-1 cursor-pointer" aria-label="Cancelar" onClick={() => setNuevo(null)}>
              <X size={16} />
            </button>
          </div>
        )}
        {error && <div className="text-peligro text-[13px]">{error}</div>}
      </div>

      {editando && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-50 flex items-end justify-center anim-fondo-aparece" onClick={() => setEditando(null)}>
          <div className="w-full max-w-[480px] bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] pb-7 anim-hoja-sube" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-3">
              <div className="font-bold text-[17px]">Editar gimnasio</div>
              <button type="button" className="text-atenuado cursor-pointer" aria-label="Cerrar" onClick={() => setEditando(null)}>
                <X size={18} />
              </button>
            </div>
            <input
              className="input mb-4 !text-[16px]"
              maxLength={40}
              value={editando.nombre}
              onChange={(e) => setEditando({ ...editando, nombre: e.target.value })}
            />
            {Object.keys(editando.agujeros).length > 0 && (
              <>
                <div className="text-atenuado text-[11.5px] font-semibold tracking-wide mb-2">AGUJEROS DEL BANCO</div>
                <div className="flex flex-col gap-2 mb-4">
                  {ordenados(editando.agujeros).map(([gr, n]) => (
                    <div key={gr} className="flex items-center gap-3">
                      <span className="w-12 text-texto-2 tabular-nums font-semibold">{gr}º</span>
                      <div className="flex items-center gap-2 flex-1">
                        <button type="button" className="ghost w-10 h-10 !p-0" aria-label="Un agujero menos" disabled={n <= 1}
                          onClick={() => setEditando({ ...editando, agujeros: { ...editando.agujeros, [gr]: n - 1 } })}>−</button>
                        <span className="w-8 text-center text-[18px] font-bold tabular-nums">{n}</span>
                        <button type="button" className="ghost w-10 h-10 !p-0" aria-label="Un agujero más" disabled={n >= 15}
                          onClick={() => setEditando({ ...editando, agujeros: { ...editando.agujeros, [gr]: n + 1 } })}>+</button>
                      </div>
                      <button type="button" className="text-atenuado p-1 cursor-pointer" aria-label={`Quitar ${gr} grados`}
                        onClick={() => {
                          const a = { ...editando.agujeros };
                          delete a[gr];
                          setEditando({ ...editando, agujeros: a });
                        }}>
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
            <button type="button" className="cta mb-2" disabled={!editando.nombre.trim()} onClick={() => void guardar(editando)}>
              Guardar
            </button>
            <button type="button" className="w-full flex items-center justify-center gap-1.5 text-peligro text-[13.5px] py-2 cursor-pointer" onClick={() => void borrar(editando)}>
              <Trash2 size={14} /> Borrar gimnasio
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
