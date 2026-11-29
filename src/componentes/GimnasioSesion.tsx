"use client";

/* Gimnasios en la sesión: dónde entrena hoy (sus kilos de referencia
 * salen de ese gimnasio) y el agujero del banco de cada ejercicio con
 * grados. El cliente lo apunta una vez por gimnasio y se le recuerda. */
import { useState } from "react";
import { MapPin, Plus, X } from "lucide-react";
import type { Gimnasio } from "@/lib/gimnasios";

/** Icono de banco inclinado (lucide no trae uno) */
export function IconoBanco({ tamano = 12 }: { tamano?: number }) {
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
      <path d="M4 18 L20 8" />
      <path d="M4 18 H20" />
    </svg>
  );
}

/** "¿Dónde entrenas hoy?": solo sale si tiene al menos un gimnasio */
export function SelectorGimnasio({
  gimnasios,
  elegido,
  onElegir,
  onCrear,
}: {
  gimnasios: Gimnasio[];
  elegido: string | null;
  onElegir: (id: string) => void;
  /** Crea uno nuevo; devuelve false si no se pudo */
  onCrear: (nombre: string) => Promise<boolean>;
}) {
  const [nuevo, setNuevo] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const actual = gimnasios.find((g) => g.id === elegido);

  async function crear() {
    const nombre = (nuevo ?? "").trim();
    if (!nombre || creando) return;
    setCreando(true);
    const ok = await onCrear(nombre);
    setCreando(false);
    if (ok) setNuevo(null);
  }

  return (
    <section className="tarjeta">
      <div className="titulo-tarjeta">¿DÓNDE ENTRENAS HOY?</div>
      <div className="flex flex-wrap gap-2">
        {gimnasios.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => onElegir(g.id)}
            className={`flex items-center gap-1.5 h-11 px-4 rounded-[12px] border text-[14px] font-semibold cursor-pointer anim-pulsable max-w-full ${
              elegido === g.id ? "border-acento bg-acento/10 text-white" : "border-borde-2 bg-campo text-texto-2"
            }`}
          >
            <MapPin size={15} className={`shrink-0 ${elegido === g.id ? "text-acento" : "text-atenuado"}`} />
            <span className="truncate">{g.nombre}</span>
          </button>
        ))}
        {nuevo === null && (
          <button
            type="button"
            onClick={() => setNuevo("")}
            className="flex items-center gap-1 h-11 px-3 rounded-[12px] border border-dashed border-borde-2 text-atenuado text-[13px] cursor-pointer"
          >
            <Plus size={14} /> Otro
          </button>
        )}
      </div>
      {nuevo !== null && (
        <div className="flex gap-2 mt-2.5">
          <input
            autoFocus
            className="input flex-1 min-w-0 !mb-0 !text-[16px]"
            placeholder="Nombre del gimnasio"
            maxLength={40}
            value={nuevo}
            onChange={(e) => setNuevo(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void crear()}
          />
          <button type="button" className="ghost h-11 px-4 shrink-0" disabled={!nuevo.trim() || creando} onClick={() => void crear()}>
            {creando ? "…" : "Añadir"}
          </button>
          <button type="button" className="text-atenuado px-1 cursor-pointer" aria-label="Cancelar" onClick={() => setNuevo(null)}>
            <X size={16} />
          </button>
        </div>
      )}
      {actual && (
        <div className="text-atenuado text-[12.5px] mt-2.5 leading-snug">
          Tus kilos de referencia y los agujeros del banco serán los de <b className="text-texto-2">{actual.nombre}</b>.
        </div>
      )}
    </section>
  );
}

/** Pastilla bajo el nombre del ejercicio: azul si ya se sabe el agujero */
export function PastillaBanco({ grados, agujero, onTocar }: { grados: number; agujero: number | null; onTocar: () => void }) {
  return (
    <button
      type="button"
      onClick={onTocar}
      className={`mt-1 inline-flex items-center gap-1.5 text-[12.5px] font-semibold rounded-[8px] px-2 py-0.5 border cursor-pointer max-w-full ${
        agujero !== null ? "text-acento bg-acento/10 border-acento/30" : "text-dorado bg-dorado/10 border-dorado/30"
      }`}
      aria-label={agujero !== null ? `Banco a ${grados} grados: agujero ${agujero}. Cambiar` : `Apuntar el agujero del banco a ${grados} grados`}
    >
      <IconoBanco />
      <span className="min-w-0">
        Banco {grados}º · {agujero !== null ? `agujero ${agujero}` : "¿en qué agujero?"}
      </span>
    </button>
  );
}

/** Hoja para apuntar (o cambiar) el agujero del banco */
export function HojaAgujero({
  grados,
  nombreGimnasio,
  actual,
  onCerrar,
  onGuardar,
}: {
  grados: number;
  nombreGimnasio: string | null;
  actual: number | null;
  onCerrar: () => void;
  onGuardar: (agujero: number) => void;
}) {
  const [elegido, setElegido] = useState<number | null>(actual);
  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-50 flex items-end justify-center anim-fondo-aparece"
      onClick={onCerrar}
    >
      <div
        className="w-full max-w-[480px] bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] pb-7 anim-hoja-sube"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-start gap-3 mb-1">
          <div className="font-bold text-[17px] leading-snug">¿En qué agujero pones el banco a {grados}º?</div>
          <button type="button" className="text-atenuado shrink-0 mt-1 cursor-pointer" aria-label="Cerrar" onClick={onCerrar}>
            <X size={18} />
          </button>
        </div>
        <div className="text-atenuado text-[13px] mb-4 leading-snug">
          {nombreGimnasio ? `En ${nombreGimnasio}. ` : ""}Lo apuntas una vez y te lo recuerdo siempre
          {nombreGimnasio ? " en este gimnasio" : ""}.
        </div>
        <div className="grid grid-cols-5 gap-2 mb-4">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setElegido(n)}
              className={`h-14 rounded-[12px] border flex items-center justify-center text-[20px] font-bold tabular-nums cursor-pointer anim-pulsable ${
                elegido === n ? "border-acento bg-acento/10 text-white" : "border-borde-2 bg-campo text-texto-2"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="text-atenuado text-[12px] mb-3 leading-snug">
          Cuenta los agujeros desde abajo, con el respaldo plano como el 1.
        </div>
        <button type="button" className="cta" disabled={elegido === null} onClick={() => elegido !== null && onGuardar(elegido)}>
          {elegido !== null ? `Guardar · agujero ${elegido}` : "Elige un agujero"}
        </button>
      </div>
    </div>
  );
}
