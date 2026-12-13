"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, MessageCircle } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import HojaMensaje from "@/componentes/HojaMensaje";
import type { BloqueSabado, DatosSabado } from "@/lib/revisionSabado";
import PestanasRevision from "./PestanasRevision";

const ETIQUETA: Record<BloqueSabado, { texto: string; color: string }> = {
  dieta: { texto: "DIETA", color: "var(--color-dorado)" },
  contactar: { texto: "CONTACTAR", color: "var(--color-acento)" },
  entreno: { texto: "ENTRENO", color: "var(--color-naranja)" },
  cobros: { texto: "COBROS", color: "var(--color-turquesa)" },
  bajas: { texto: "BAJAS", color: "var(--color-atenuado)" },
};

const pila = (nombre: string) => nombre.split(" ")[0];
const diaMes = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const euros = (n: number) => `${n.toLocaleString("es-ES", { maximumFractionDigits: 2 })} €`;
const dias = (d: number | null) => (d === null ? "nunca" : `${d} d`);

function Chip({ children, apagado = false }: { children: React.ReactNode; apagado?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[13px] rounded-full px-2.5 py-1.5 border ${
        apagado ? "bg-transparent border-borde text-atenuado line-through" : "bg-campo border-borde-2 text-texto-2"
      }`}
    >
      {children}
    </span>
  );
}

function Pie({ hecho, onAlternar, children }: { hecho: boolean; onAlternar: () => void; children?: React.ReactNode }) {
  return (
    <div className="flex gap-2 mt-1">
      {children}
      <button
        type="button"
        onClick={onAlternar}
        aria-pressed={hecho}
        className={`flex-1 min-h-[44px] rounded-[10px] text-[13px] font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
          hecho ? "bg-verde/15 border-verde/40 text-verde" : "bg-campo border-borde-2 text-white"
        }`}
      >
        {hecho ? (
          <>
            Hecho <Check size={15} strokeWidth={3} />
          </>
        ) : (
          "Marcar hecho"
        )}
      </button>
    </div>
  );
}

function Bloque({ b, hecho, titulo, children }: { b: BloqueSabado; hecho: boolean; titulo: string; children: React.ReactNode }) {
  return (
    <section
      className="superficie p-3.5 mb-3.5 flex flex-col gap-2.5 transition-opacity"
      style={{ opacity: hecho ? 0.55 : 1 }}
      aria-label={ETIQUETA[b].texto}
    >
      <div className="flex items-center gap-2 flex-wrap">
        <span
          className="text-[11px] font-extrabold tracking-[0.08em] rounded-[6px] px-2 py-1"
          style={{ color: ETIQUETA[b].color, background: `color-mix(in srgb, ${ETIQUETA[b].color} 16%, transparent)` }}
        >
          {ETIQUETA[b].texto}
        </span>
        <span className="font-semibold text-[14.5px]">{titulo}</span>
      </div>
      {children}
    </section>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <div className="text-atenuado text-[13px]">{texto}</div>;
}

/**
 * La revisión del sábado, por bloques, como el documento de REVISIONES
 * SEMANALES: DIETA, CONTACTAR, ENTRENO, COBROS y BAJAS. Cada bloque se
 * marca como hecho (se guarda por semana en `tareas_hoy`) y arriba va la
 * barra de cuántos llevas. Los mensajes de CONTACTAR se abren uno a uno
 * para revisarlos antes de enviarlos: nunca se mandan solos.
 */
export default function RevisionSabado({ datos }: { datos: DatosSabado }) {
  const [hechos, setHechos] = useState<Set<BloqueSabado>>(new Set(datos.hechos));
  const [error, setError] = useState("");
  const [dietaEntera, setDietaEntera] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [enviados, setEnviados] = useState<Set<string>>(new Set());
  /* «Revisar mensajes» los va abriendo uno tras otro; tocando un nombre, solo ese */
  const [enSerie, setEnSerie] = useState(false);
  const recienEnviado = useRef<string | null>(null);

  async function alternar(b: BloqueSabado) {
    const marcar = !hechos.has(b);
    const clave = `sabado:${b}:${datos.sabado}`;
    setError("");
    setHechos((prev) => {
      const s = new Set(prev);
      if (marcar) s.add(b);
      else s.delete(b);
      return s;
    });
    const db = crearClienteNavegador().from("tareas_hoy");
    const { error: e } = marcar
      ? await db.upsert({ clave, fecha: datos.sabado, estado: "hecha" })
      : await db.delete().eq("clave", clave);
    if (e) {
      setHechos((prev) => {
        const s = new Set(prev);
        if (marcar) s.delete(b);
        else s.add(b);
        return s;
      });
      setError("No se ha podido guardar. Vuelve a probar.");
    }
  }

  const n = hechos.size;
  const contacto = datos.contactar.find((c) => c.id === abierto) ?? null;
  /* «Revisar mensajes»: el primero que aún no has mandado */
  const siguiente = (despuesDe: string | null) => {
    const i = despuesDe ? datos.contactar.findIndex((c) => c.id === despuesDe) : -1;
    return datos.contactar.slice(i + 1).find((c) => !enviados.has(c.id)) ?? null;
  };

  const dietaVisible = dietaEntera ? datos.dieta : datos.dieta.slice(0, 4);

  return (
    <>
      <div className="text-atenuado text-[13px]">
        Sábado {diaMes(datos.sabado)} · semana del {Number(datos.lunes.slice(8, 10))} al {diaMes(datos.domingo)}
      </div>
      <h1 className="h1 !mt-1">Revisión semanal</h1>
      <PestanasRevision activa="bloques" />
      <p className="text-atenuado text-[13.5px] leading-snug mb-3">
        Como tu documento de REVISIONES SEMANALES: todo junto, por bloques. Lo cierras y hasta el sábado que viene.
      </p>
      <Link href="/revision?vista=ronda" className="text-acento text-[13px] font-semibold inline-flex items-center gap-1 mb-4">
        Ronda cliente a cliente e informe <ChevronRight size={14} />
      </Link>

      <div className="flex items-center gap-2.5 mb-4">
        <div className="flex-1 h-1.5 rounded-full bg-campo overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={5} aria-valuenow={n}>
          <div className="h-1.5 bg-verde transition-[width]" style={{ width: `${n * 20}%` }} />
        </div>
        <div className="text-atenuado text-[13px] shrink-0">
          {n} de 5 bloques
        </div>
      </div>
      {error && <div className="text-peligro text-[13px] mb-3">{error}</div>}

      <Bloque b="dieta" hecho={hechos.has("dieta")} titulo={`Valorar ajuste · ${datos.dieta.length}`}>
        {datos.dieta.length === 0 && <Vacio texto="Nadie se aleja de su ritmo ni lleva 4 semanas con la misma dieta." />}
        {dietaVisible.map((d) => (
          <Link key={d.id} href={`/clientes/${d.id}?vista=progreso`} className="flex justify-between gap-3 border-t border-borde pt-2.5">
            <div className="min-w-0">
              <div className="font-semibold text-[14px] break-words">{d.nombre}</div>
              <div className="text-atenuado text-[12.5px] break-words">{d.motivo}</div>
            </div>
            <div className="text-[13px] text-dorado text-right shrink-0">{d.accion}</div>
          </Link>
        ))}
        <Pie hecho={hechos.has("dieta")} onAlternar={() => void alternar("dieta")}>
          {datos.dieta.length > 4 && !dietaEntera ? (
            <button type="button" onClick={() => setDietaEntera(true)} className="flex-1 min-h-[44px] rounded-[10px] text-[13px] font-bold border bg-campo border-borde-2 cursor-pointer">
              Ver los {datos.dieta.length}
            </button>
          ) : (
            <Link href="/revision?vista=ronda" className="flex-1 min-h-[44px] rounded-[10px] text-[13px] font-bold border bg-campo border-borde-2 grid place-items-center">
              Ajustar en la ronda
            </Link>
          )}
        </Pie>
      </Bloque>

      <Bloque b="contactar" hecho={hechos.has("contactar")} titulo={`No apuntan · ${datos.contactar.length}`}>
        {datos.contactar.length === 0 ? (
          <Vacio texto="Todos han apuntado entreno en los últimos 5 días." />
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {datos.contactar.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setEnSerie(false);
                    setAbierto(c.id);
                  }}
                  className="cursor-pointer"
                >
                  <Chip apagado={enviados.has(c.id)}>
                    {enviados.has(c.id) && <Check size={12} strokeWidth={3} className="text-verde" />}
                    {pila(c.nombre)} · {dias(c.dias)}
                  </Chip>
                </button>
              ))}
            </div>
            <div className="text-atenuado text-[12.5px]">Mensaje preparado para cada uno. Lo revisas antes de enviar.</div>
          </>
        )}
        <Pie hecho={hechos.has("contactar")} onAlternar={() => void alternar("contactar")}>
          {datos.contactar.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setEnSerie(true);
                setAbierto(siguiente(null)?.id ?? datos.contactar[0].id);
              }}
              className="flex-1 min-h-[44px] rounded-[10px] text-[13px] font-bold bg-acento text-fondo inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageCircle size={15} /> Revisar mensajes
            </button>
          )}
        </Pie>
      </Bloque>

      <Bloque b="entreno" hecho={hechos.has("entreno")} titulo={`Mesos por preparar · ${datos.mesosYa.length + datos.mesosLuego.length}`}>
        {datos.mesosYa.length + datos.mesosLuego.length === 0 && <Vacio texto="Ningún mesociclo acaba esta semana ni la que viene." />}
        {/* Todos los mesos son de 12 semanas: quien va por su última semana
          * cargada se quedaría sin entreno nuevo */}
        {(datos.faltanCargar ?? []).length > 0 && (
          <>
            <div className="text-[12px] font-bold tracking-[0.08em] uppercase text-aviso">Faltan semanas por cargar</div>
            <div className="flex flex-wrap gap-1.5">
              {(datos.faltanCargar ?? []).map((m) => (
                <Link key={m.id} href={`/clientes/${m.id}?vista=entreno`}>
                  <Chip>
                    {pila(m.nombre)} · {m.texto}
                  </Chip>
                </Link>
              ))}
            </div>
          </>
        )}
        {datos.mesosYa.length > 0 && (
          <>
            <div className="text-[12px] font-bold tracking-[0.08em] uppercase text-atenuado">Acaban esta semana</div>
            <div className="flex flex-wrap gap-1.5">
              {datos.mesosYa.map((m) => (
                <Link key={m.id} href={`/clientes/${m.id}?vista=entreno`}>
                  <Chip>
                    {pila(m.nombre)} {m.semana}/{m.total}
                  </Chip>
                </Link>
              ))}
            </div>
          </>
        )}
        {datos.mesosLuego.length > 0 && (
          <>
            <div className="text-[12px] font-bold tracking-[0.08em] uppercase text-atenuado">La semana que viene</div>
            <div className="flex flex-wrap gap-1.5">
              {datos.mesosLuego.map((m) => (
                <Link key={m.id} href={`/clientes/${m.id}?vista=entreno`}>
                  <Chip>
                    {pila(m.nombre)} {m.semana}/{m.total}
                  </Chip>
                </Link>
              ))}
            </div>
          </>
        )}
        <Pie hecho={hechos.has("entreno")} onAlternar={() => void alternar("entreno")} />
      </Bloque>

      <Bloque b="cobros" hecho={hechos.has("cobros")}
        titulo={`${datos.nombreMes.charAt(0).toUpperCase()}${datos.nombreMes.slice(1)} · ${datos.cobros.filter((c) => !c.pagado).length} por cobrar`}
      >
        {datos.cobros.length === 0 && <Vacio texto="Nadie renueva este mes." />}
        {datos.cobros.map((p) => (
          <Link key={p.id} href={`/clientes/${p.id}`} className="flex items-center gap-2.5 border-t border-borde pt-2 text-[14px]">
            <span className="w-11 text-atenuado tabular-nums shrink-0">{ddmm(p.fecha)}</span>
            <span className="flex-1 min-w-0 font-semibold break-words">{p.nombre}</span>
            {p.pagado ? (
              <span className="text-verde text-[12.5px] font-semibold inline-flex items-center gap-1 shrink-0">
                <Check size={13} strokeWidth={3} /> Pagado
              </span>
            ) : p.vencida ? (
              <span className="text-aviso text-[12.5px] font-semibold shrink-0">Vencido</span>
            ) : null}
            <span className="text-texto-2 tabular-nums shrink-0">{p.importe !== null ? euros(p.importe) : "—"}</span>
          </Link>
        ))}
        <Pie hecho={hechos.has("cobros")} onAlternar={() => void alternar("cobros")}>
          {datos.cobros.some((c) => !c.pagado) && (
            <Link href="/hoy?carpeta=cobros" className="flex-1 min-h-[44px] rounded-[10px] text-[13px] font-bold border bg-campo border-borde-2 grid place-items-center">
              Apuntar cobros
            </Link>
          )}
        </Pie>
      </Bloque>

      <Bloque b="bajas" hecho={hechos.has("bajas")} titulo={datos.bajas.length ? "¿Los pasamos a pausa?" : "Pausa y vueltas"}>
        {datos.bajas.length === 0 && datos.vuelven.length === 0 && <Vacio texto="Nadie lleva 3 semanas sin entrenar." />}
        {datos.bajas.length > 0 && (
          <>
            <div className="text-texto-2 text-[13px] leading-snug">
              3 semanas o más sin entrenar. Al pausarlos se guarda todo lo pautado; solo dejan de avisar.
            </div>
            <div className="flex flex-wrap gap-1.5">
              {datos.bajas.map((c) => (
                <Link key={c.id} href={`/clientes/${c.id}?pausar=1`}>
                  <Chip>
                    {pila(c.nombre)} · {c.dias === null ? "sin entrenos" : `${c.dias} d`}
                  </Chip>
                </Link>
              ))}
            </div>
          </>
        )}
        {datos.vuelven.length > 0 && (
          <>
            <div className="text-[12px] font-bold tracking-[0.08em] uppercase text-atenuado">Vuelven de su pausa</div>
            <div className="flex flex-wrap gap-1.5">
              {datos.vuelven.map((c) => (
                <Link key={c.id} href={`/clientes/${c.id}?vista=chat`}>
                  <Chip>
                    {pila(c.nombre)}
                    {c.motivo ? ` · ${c.motivo.toLowerCase()}` : ""}
                  </Chip>
                </Link>
              ))}
            </div>
          </>
        )}
        <Pie hecho={hechos.has("bajas")} onAlternar={() => void alternar("bajas")} />
      </Bloque>

      {n === 5 && <div className="text-verde text-[14px] font-semibold text-center my-4">Revisión cerrada. Hasta el sábado que viene.</div>}

      {contacto && (
        <HojaMensaje
          key={contacto.id}
          clienteId={contacto.id}
          datos={contacto.datos}
          mensajes={datos.mensajes}
          sugerido={datos.sugeridoContactar}
          motivo={contacto.dias === null ? "Aún no ha apuntado ningún entreno" : `${contacto.dias} días sin apuntar entreno`}
          onCerrar={() => {
            /* En serie, al cerrar uno ya enviado se abre el siguiente, sin
             * mandarlo: ese también lo revisas tú */
            const pasar = enSerie && recienEnviado.current === contacto.id;
            recienEnviado.current = null;
            const otro = pasar ? siguiente(contacto.id) : null;
            setAbierto(otro?.id ?? null);
            if (!otro) setEnSerie(false);
          }}
          onEnviado={() => {
            recienEnviado.current = contacto.id;
            setEnviados((prev) => new Set(prev).add(contacto.id));
          }}
        />
      )}
    </>
  );
}

