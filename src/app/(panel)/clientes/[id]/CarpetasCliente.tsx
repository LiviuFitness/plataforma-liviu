"use client";

import { useState } from "react";
import { ChevronRight, Folder, FolderOpen } from "lucide-react";

/* La carpeta del cliente como la tenías en Drive: Entreno (MESOCICLO_01…,
 * el actual marcado), Dietas (Dieta_01…), Peso y revisiones, y Pagos.
 * Solo enseña: nada de aquí cambia lo pautado. Las filas «abribles»
 * llevan a su sección de la ficha (?vista=…). */

export type ItemCarpeta = {
  titulo: string;
  detalle?: string;
  /** ACTUAL, PREPARADO… */
  marca?: string;
  /** La sección de la ficha a la que lleva */
  vista?: "entreno" | "dieta" | "progreso";
  apagado?: boolean;
};

export type CarpetaCliente = {
  clave: "entreno" | "dietas" | "seguimiento" | "pagos";
  titulo: string;
  sub: string;
  color: string;
  items: ItemCarpeta[];
  /** «Ver los 6 anteriores»: cuántos quedan escondidos al final */
  ocultos?: ItemCarpeta[];
};

export default function CarpetasCliente({ carpetas }: { carpetas: CarpetaCliente[] }) {
  const [abiertas, setAbiertas] = useState<Record<string, boolean>>({ entreno: true, dietas: true });
  const [todos, setTodos] = useState<Record<string, boolean>>({});

  function ir(v: NonNullable<ItemCarpeta["vista"]>) {
    window.history.pushState(null, "", `?vista=${v}`);
    window.scrollTo(0, 0);
  }

  return (
    <div className="flex flex-col gap-2.5 mb-4">
      {carpetas.map((f) => {
        const abierta = !!abiertas[f.clave];
        const items = todos[f.clave] ? [...f.items, ...(f.ocultos ?? [])] : f.items;
        return (
          <section key={f.clave} className="tarjeta !p-0 !mb-0 overflow-hidden">
            <button
              className="w-full flex items-center gap-3 px-3.5 py-3.5 text-left anim-pulsable"
              aria-expanded={abierta}
              onClick={() => setAbiertas({ ...abiertas, [f.clave]: !abierta })}
            >
              {abierta ? (
                <FolderOpen size={22} className="shrink-0" style={{ color: f.color }} />
              ) : (
                <Folder size={22} className="shrink-0" style={{ color: f.color }} />
              )}
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-[15px]">{f.titulo}</span>
                <span className="block text-atenuado text-[12.5px] leading-snug">{f.sub}</span>
              </span>
              <ChevronRight
                size={16}
                className="text-atenuado shrink-0 transition-transform"
                style={{ transform: abierta ? "rotate(90deg)" : "none" }}
              />
            </button>
            {abierta && (
              <>
                {items.length === 0 && (
                  <div className="border-t border-borde pl-[48px] pr-3.5 py-2.5 text-atenuado text-[13px]">Vacía</div>
                )}
                {items.map((i, n) => {
                  const contenido = (
                    <>
                      <span className="flex-1 min-w-0">
                        <span className={`block font-semibold text-[14px] break-words ${i.apagado ? "text-texto-2" : ""}`}>
                          {i.titulo}
                        </span>
                        {i.detalle && <span className="block text-atenuado text-[12.5px] leading-snug break-words">{i.detalle}</span>}
                      </span>
                      {i.marca && (
                        <span className={`text-[11px] font-bold shrink-0 ${i.marca === "ACTUAL" ? "text-verde" : i.marca === "BORRADOR" ? "text-acento" : "text-atenuado"}`}>
                          {i.marca}
                        </span>
                      )}
                      {i.vista && <ChevronRight size={15} className="text-atenuado shrink-0" />}
                    </>
                  );
                  const clase = "w-full flex items-center gap-3 border-t border-borde pl-[48px] pr-3.5 py-2.5 text-left";
                  return i.vista ? (
                    <button key={n} className={`${clase} anim-pulsable`} onClick={() => ir(i.vista!)}>
                      {contenido}
                    </button>
                  ) : (
                    <div key={n} className={clase}>
                      {contenido}
                    </div>
                  );
                })}
                {(f.ocultos?.length ?? 0) > 0 && (
                  <button
                    className="w-full border-t border-borde pl-[48px] pr-3.5 py-2.5 text-left text-acento font-semibold text-[13.5px]"
                    onClick={() => setTodos({ ...todos, [f.clave]: !todos[f.clave] })}
                  >
                    {todos[f.clave] ? "Ver menos" : `Ver ${f.ocultos!.length} más antiguos`}
                  </button>
                )}
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
