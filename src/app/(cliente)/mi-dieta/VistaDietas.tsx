"use client";

import { useState } from "react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { Dumbbell, Footprints, UtensilsCrossed } from "lucide-react";
import {
  itemsDeOpcion,
  macrosDe,
  r,
  r1,
  sumar,
  type Alternativa,
  type ComidaEstructurada,
} from "@/lib/dietas";
import { INFO_MACRO, type Dieta } from "@/lib/tipos";
import MiDietaComida from "./MiDietaComida";
import EstadoVacio from "@/componentes/EstadoVacio";
import { useCountUp } from "@/lib/useCountUp";

export interface PlanDieta {
  dieta: Dieta;
  comidas: ComidaEstructurada[];
}

/** Vista de la dieta del cliente con selector entre día de entreno y
 * día de descanso (si el entrenador ha creado la segunda). */
export default function VistaDietas({
  entreno,
  descanso,
  equivalencias,
  registro,
}: {
  entreno: PlanDieta | null;
  descanso: PlanDieta | null;
  equivalencias: Map<string, Alternativa[]>;
  /** Para marcar comidas hechas (solo en la app del cliente, no en la
   * vista previa del entrenador). */
  registro?: { clienteId: string; fecha: string; hechas: string[] };
}) {
  const [tipo, setTipo] = useState<"entreno" | "descanso">(
    entreno ? "entreno" : "descanso"
  );
  const [hechas, setHechas] = useState<Set<string>>(() => new Set(registro?.hechas ?? []));

  /** Se guarda al momento; si falla, vuelve a como estaba */
  async function alternarHecha(nombre: string) {
    if (!registro) return;
    const estaba = hechas.has(nombre);
    const nuevo = new Set(hechas);
    if (estaba) nuevo.delete(nombre);
    else nuevo.add(nombre);
    setHechas(nuevo);
    if (!estaba && "vibrate" in navigator) navigator.vibrate(10);
    const supabase = crearClienteNavegador();
    const { error } = estaba
      ? await supabase
          .from("comidas_hechas")
          .delete()
          .eq("cliente_id", registro.clienteId)
          .eq("fecha", registro.fecha)
          .eq("comida", nombre)
      : await supabase
          .from("comidas_hechas")
          .upsert({ cliente_id: registro.clienteId, fecha: registro.fecha, comida: nombre });
    if (error) setHechas(hechas);
  }
  const plan = tipo === "entreno" ? entreno : descanso;
  const hayAmbas = !!entreno && !!descanso;
  const kcalAnimado = useCountUp(plan?.dieta.kcal_obj ?? 0);

  if (!plan) return null;

  const { dieta, comidas } = plan;
  const totalesPlan = sumar(
    /* Solo la opción A: la B es su alternativa, no se suma */
    comidas.flatMap((c) =>
      itemsDeOpcion(c, 0)
        .filter((i) => i.alimentos)
        .map((i) => macrosDe(i.alimentos!, Number(i.gramos)))
    )
  );
  const hayAlimentos = comidas.some(
    (c) => (c.dieta_comida_alimentos ?? []).length > 0
  );
  /* En la app del cliente, arriba cuenta lo que lleva hoy: la suma de
   * las comidas que ha marcado con ✓, contra el total de su plan (lo
   * pidieron los clientes: «si marco el desayuno, que ponga 57/1812»).
   * La vista previa del entrenador sigue enseñando plan contra objetivo. */
  const llevando = !!registro && hayAlimentos;
  const comidasHechas = comidas.filter((c) => hechas.has(c.nombre));
  const totalesHoy = sumar(
    comidasHechas.flatMap((c) =>
      itemsDeOpcion(c, 0)
        .filter((i) => i.alimentos)
        .map((i) => macrosDe(i.alimentos!, Number(i.gramos)))
    )
  );
  const quedanComidas = comidas.length - comidasHechas.length;
  /* Lo que se pinta: [valor, referencia] para kcal y cada macro */
  const kcalArriba = llevando ? totalesHoy.kcal : totalesPlan.kcal;
  const kcalRef = llevando ? totalesPlan.kcal : dieta.kcal_obj;

  return (
    <>
      {hayAmbas && (
        <div className="flex gap-1.5 mb-3.5">
          <button
            className={`${tipo === "entreno" ? "chip chip-activo" : "chip"} flex items-center gap-1.5`}
            onClick={() => setTipo("entreno")}
          >
            <Dumbbell size={13} /> Día de entreno
          </button>
          <button
            className={`${tipo === "descanso" ? "chip chip-activo" : "chip"} flex items-center gap-1.5`}
            onClick={() => setTipo("descanso")}
          >
            <Footprints size={13} /> Día de descanso
          </button>
        </div>
      )}

      <section className="tarjeta tarjeta-verde">
        <div className="titulo-tarjeta">
          {llevando ? "LLEVAS HOY" : "OBJETIVO DIARIO"}
          {hayAmbas ? ` · ${tipo === "entreno" ? "ENTRENO" : "DESCANSO"}` : ""}
        </div>
        {/* El número grande es lo que suma el plan, no el objetivo: lo que
         * el cliente quiere saber es cuánto va a comer hoy, y el objetivo
         * es la referencia contra la que se lee. Antes estaba al revés —
         * 34 px para el objetivo y letra pequeña para el plan. */}
        <div className="flex items-baseline gap-1.5 mb-2">
          <span className="num-grande !text-[32px]" style={{ color: "var(--color-verde)" }}>
            {hayAlimentos ? r(kcalArriba) : kcalAnimado}
          </span>
          <span className="text-atenuado text-[14px]">
            {hayAlimentos ? `/ ${r(kcalRef)} kcal` : "kcal"}
          </span>
        </div>
        {llevando && (
          <div className="text-atenuado text-[12.5px] -mt-1 mb-2.5">
            {quedanComidas === 0
              ? "¡Día completo! 💪"
              : `Te quedan ${r(Math.max(0, totalesPlan.kcal - totalesHoy.kcal))} kcal en ${quedanComidas} ${
                  quedanComidas === 1 ? "comida" : "comidas"
                }`}
          </div>
        )}
        {hayAlimentos && (
          <div className="barra-capsula mb-4">
            <div
              className="barra-capsula-relleno"
              style={{
                width: `${Math.min(100, (kcalArriba / (kcalRef || 1)) * 100)}%`,
                "--tc": !llevando && kcalArriba > kcalRef * 1.05 ? "#E2B429" : "var(--color-verde)",
              } as React.CSSProperties}
            />
          </div>
        )}

        {/* Los tres macros en fila. Apilados con su barra cada uno se
         * comían media pantalla antes de llegar a las comidas, que es a
         * lo que se entra en realidad. El punto de color de cada etiqueta
         * sobraba: la barra de debajo ya lleva ese mismo color. */}
        <div className="grid grid-cols-3 gap-2.5">
          {(
            [
              ["Proteína", llevando ? r1(totalesPlan.prot) : dieta.prot_obj, llevando ? totalesHoy.prot : totalesPlan.prot, INFO_MACRO.proteina.color],
              ["Carbos", llevando ? r1(totalesPlan.carb) : dieta.carb_obj, llevando ? totalesHoy.carb : totalesPlan.carb, INFO_MACRO.carbohidratos.color],
              ["Grasas", llevando ? r1(totalesPlan.gras) : dieta.gras_obj, llevando ? totalesHoy.gras : totalesPlan.gras, INFO_MACRO.grasas.color],
            ] as const
          ).map(([etiqueta, objetivo, plan2, color]) => (
            <div key={etiqueta}>
              <div className="text-atenuado text-[11.5px] mb-0.5">{etiqueta}</div>
              <div className="text-[13.5px] mb-1.5 tabular-nums leading-none">
                {hayAlimentos && (
                  <>
                    <b style={{ color }}>{r1(plan2)}</b>
                    <span className="text-atenuado">/</span>
                  </>
                )}
                <span className={hayAlimentos ? "text-atenuado" : "font-bold"}>
                  {objetivo}
                  <span className="text-[11px]"> g</span>
                </span>
              </div>
              {hayAlimentos && (
                <div className="barra-capsula !h-1">
                  <div
                    className="barra-capsula-relleno"
                    style={{
                      width: `${Math.min(100, (plan2 / (objetivo || 1)) * 100)}%`,
                      "--tc": !llevando && plan2 > objetivo * 1.05 ? "#E2B429" : color,
                    } as React.CSSProperties}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {comidas.length === 0 && (
        <section className="tarjeta">
          <EstadoVacio
            Icono={UtensilsCrossed}
            color="var(--color-verde)"
            imagen="/vacios/dieta.webp"
            titulo="Sin comidas definidas todavía"
            descripcion="En cuanto tu entrenador añada las comidas de este plan, aparecerán aquí con sus cantidades exactas."
          />
        </section>
      )}

      {registro && comidas.length > 0 && (
        <div className="flex items-center justify-between gap-2 mb-2.5 px-0.5">
          <span className="text-[13px] text-texto-2">
            <b className="text-verde">{comidas.filter((c) => hechas.has(c.nombre)).length}</b> de {comidas.length}{" "}
            comidas hechas hoy
          </span>
          <span className="text-atenuado text-[12px]">Toca ✓ al terminar cada una</span>
        </div>
      )}

      {comidas.map((c) => (
        <MiDietaComida
          key={c.id}
          comida={c}
          equivalencias={equivalencias}
          hecha={hechas.has(c.nombre)}
          onAlternarHecha={registro ? () => alternarHecha(c.nombre) : undefined}
        />
      ))}

      <p className="text-atenuado text-[12.5px]">
        Los alimentos con <span className="text-texto-2">›</span> tienen
        sustitutos con los mismos macros. ¿Dudas? Escríbeselo a tu entrenador.
      </p>
    </>
  );
}
