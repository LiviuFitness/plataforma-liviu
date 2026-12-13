"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Dumbbell } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { cambiarSoloEntreno } from "@/lib/soloEntreno";

/**
 * «Solo entrenamiento», en la pestaña Dieta de la ficha: el cliente no
 * contrató nutrición y no ve nada de dieta en su app (ni la pestaña, ni
 * el tour). Lo que tenga cargado se queda guardado, por si vuelve.
 */
export default function SoloEntreno({ clienteId, inicial }: { clienteId: string; inicial: boolean }) {
  const router = useRouter();
  const [activo, setActivo] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");

  async function cambiar() {
    const nuevo = !activo;
    setGuardando(true);
    setAviso("");
    const r = await cambiarSoloEntreno(crearClienteNavegador(), clienteId, nuevo);
    setGuardando(false);
    if (r === "ok") {
      setActivo(nuevo);
      router.refresh();
    } else {
      setAviso(
        r === "sin-columna"
          ? "Falta aplicar en Supabase la migración 20261213120000_solo_entreno.sql."
          : "No se ha podido guardar. Inténtalo de nuevo."
      );
    }
  }

  return (
    <div className="superficie px-4 py-3 mb-4">
      <label className="flex items-center gap-3 cursor-pointer">
        <Dumbbell size={18} className="text-acento shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-[14px]">Solo entrenamiento</span>
          <span className="block text-atenuado text-[12.5px] leading-snug">
            {activo ? "No ve nada de dieta en su app." : "Actívalo si no lleva nutrición: dejará de ver la dieta."}
          </span>
        </span>
        <input type="checkbox" checked={activo} disabled={guardando} onChange={() => void cambiar()} className="shrink-0" />
      </label>
      {aviso && <div className="text-peligro text-[12.5px] mt-2">{aviso}</div>}
    </div>
  );
}
