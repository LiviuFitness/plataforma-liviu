"use client";

import { Timer } from "lucide-react";
import {
  CIRCUITO_POR_DEFECTO,
  INTERVALOS_POR_DEFECTO,
  PROTOCOLOS,
  minutosTotales,
  textoSegundos,
  type Intervalos,
} from "@/lib/intervalos";

/**
 * Al montar el día: series normales, tabata / intervalos o circuito por
 * vueltas. Con tabata, el protocolo (o a medida). El cliente lo hace con
 * un temporizador a pantalla completa.
 */
export default function ModoDia({
  valor,
  ejercicios,
  onChange,
}: {
  valor: Intervalos | null;
  /** Ejercicios del día, para calcular el total */
  ejercicios: number;
  onChange: (v: Intervalos | null) => void;
}) {
  const modo = valor?.modo ?? "series";
  const total = valor ? minutosTotales(valor, ejercicios) : null;

  const campo = (clave: keyof Intervalos, etiqueta: string, sufijo: string, min: number, max: number) => (
    <label className="block min-w-0">
      <span className="block text-atenuado text-[12px] mb-1">{etiqueta}</span>
      <span className="flex items-center gap-1.5">
        <input
          className="input !mb-0 !py-2 text-center min-w-0"
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={String(valor?.[clave] ?? "")}
          onChange={(e) => {
            if (!valor) return;
            /* Mientras escribe no se fuerza el mínimo (de «4» a «45»): al salir sí */
            const n = Math.max(0, Math.min(max, Math.round(Number(e.target.value) || 0)));
            onChange({ ...valor, protocolo: valor.modo === "tabata" ? "medida" : valor.protocolo, [clave]: n });
          }}
          onBlur={() => {
            if (valor && Number(valor[clave]) < min) onChange({ ...valor, [clave]: min });
          }}
        />
        <span className="text-atenuado text-[12.5px] shrink-0">{sufijo}</span>
      </span>
    </label>
  );

  return (
    <div
      className={`rounded-[14px] border p-3.5 mb-3 ${valor ? "border-peligro/50 bg-peligro/[0.06]" : "border-borde-2"}`}
    >
      <div className="flex items-start gap-3 mb-2.5">
        <span className="icono-tarjeta w-9 h-9 shrink-0 text-peligro bg-peligro/15">
          <Timer size={17} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="font-bold text-[14.5px]">Modo del día</div>
          <div className="text-atenuado text-[12.5px] leading-snug mt-0.5">
            Con tabata o circuito, el cliente pulsa Empezar y el reloj le dice qué toca, suena al cambiar y apunta las
            vueltas. Vale para todas las semanas.
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-1">
        {(
          [
            ["series", "Series normales"],
            ["tabata", "Tabata / intervalos"],
            ["circuito", "Circuito por vueltas"],
          ] as const
        ).map(([m, texto]) => (
          <button
            key={m}
            type="button"
            className={`chip ${modo === m ? "chip-activo" : ""}`}
            onClick={() =>
              onChange(m === "series" ? null : m === "tabata" ? { ...INTERVALOS_POR_DEFECTO } : { ...CIRCUITO_POR_DEFECTO })
            }
          >
            {texto}
          </button>
        ))}
      </div>

      {valor?.modo === "tabata" && (
        <>
          <div className="text-[13px] font-semibold mt-3 mb-1.5">Protocolo</div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {PROTOCOLOS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`chip ${valor.protocolo === p.id ? "chip-activo" : ""}`}
                onClick={() =>
                  onChange(p.id === "medida" ? { ...valor, protocolo: "medida" } : { ...valor, protocolo: p.id, ...p.base })
                }
              >
                {p.etiqueta}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {campo("trabajo", valor.protocolo === "emom" ? "Cada" : "Trabajo", "s", 5, 600)}
            {valor.protocolo !== "emom" && campo("descanso", "Descanso", "s", 0, 600)}
            {campo("vueltas", "Vueltas", "", 1, 30)}
            {campo("descanso_vueltas", "Descanso entre vueltas", "s", 0, 900)}
          </div>
        </>
      )}

      {valor?.modo === "circuito" && (
        <div className="grid grid-cols-2 gap-2 mt-3">
          {campo("vueltas", "Vueltas", "", 1, 30)}
          {campo("descanso_vueltas", "Descanso entre vueltas", "s", 0, 900)}
        </div>
      )}

      {valor && (
        <ul className="mt-3 text-[13px]">
          {valor.modo === "tabata" && (
            <li className="flex justify-between gap-3 py-1.5 border-b border-borde">
              {valor.protocolo === "emom" ? "Cada minuto" : "Trabajo / descanso"}
              <span className="text-atenuado whitespace-nowrap">
                {valor.protocolo === "emom"
                  ? `${textoSegundos(valor.trabajo)} por ejercicio`
                  : `${textoSegundos(valor.trabajo)} / ${textoSegundos(valor.descanso)}`}
              </span>
            </li>
          )}
          <li className="flex justify-between gap-3 py-1.5 border-b border-borde">
            Vueltas al circuito <span className="text-atenuado whitespace-nowrap">{valor.vueltas} × {ejercicios} ejercicios</span>
          </li>
          <li className="flex justify-between gap-3 py-1.5 border-b border-borde">
            Descanso entre vueltas
            <span className="text-atenuado whitespace-nowrap">
              {valor.descanso_vueltas ? textoSegundos(valor.descanso_vueltas) : "sin descanso"}
            </span>
          </li>
          <li className="flex justify-between gap-3 py-1.5">
            Total
            <span className="text-atenuado whitespace-nowrap">
              {total ? `≈ ${total} min` : "a su ritmo"}
            </span>
          </li>
        </ul>
      )}
    </div>
  );
}
