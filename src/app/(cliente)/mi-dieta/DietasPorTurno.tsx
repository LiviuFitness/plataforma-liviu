"use client";

import { useEffect, useState } from "react";
import type { Alternativa } from "@/lib/dietas";
import VistaDietas, { type PlanDieta } from "./VistaDietas";

export interface DietaTurno {
  nombre: string;
  entreno: PlanDieta | null;
  descanso: PlanDieta | null;
}

const CLAVE = "livfit-dieta-turno";

/** Si el cliente tiene dietas por turno (Óscar: Dieta 1 · Mañanas ·
 * Noches), una fila de chips arriba para elegir cuál ve; debajo, la
 * vista de siempre con entreno/descanso. Recuerda la última elegida.
 * Sin dietas de turno se ve exactamente como antes. */
export default function DietasPorTurno({
  principal,
  variantes,
  equivalencias,
  registro,
}: {
  principal: DietaTurno;
  variantes: DietaTurno[];
  equivalencias: Map<string, Alternativa[]>;
  registro?: { clienteId: string; fecha: string; hechas: string[] };
}) {
  const todas = [principal, ...variantes];
  const [elegida, setElegida] = useState(0);

  useEffect(() => {
    const guardada = localStorage.getItem(CLAVE);
    const i = todas.findIndex((d) => d.nombre === guardada);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- leer localStorage solo puede ir tras montar
    if (i > 0) setElegida(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function elegir(i: number) {
    setElegida(i);
    localStorage.setItem(CLAVE, todas[i].nombre);
  }

  const d = todas[elegida] ?? principal;
  return (
    <>
      {variantes.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2.5">
          {todas.map((t, i) => (
            <button
              key={t.nombre}
              className={i === elegida ? "chip chip-activo" : "chip"}
              onClick={() => elegir(i)}
            >
              {t.nombre}
            </button>
          ))}
        </div>
      )}
      {/* Sin key: así no se pierden las comidas que ya marcó hoy */}
      <VistaDietas
        entreno={d.entreno}
        descanso={d.descanso}
        equivalencias={equivalencias}
        registro={registro}
      />
    </>
  );
}
