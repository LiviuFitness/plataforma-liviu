import Link from "next/link";
import { ChevronRight, Folder, FolderOpen, MessageCircle, Users } from "lucide-react";
import { Avatar } from "@/componentes/ui";
import GrupoPanel from "@/componentes/GrupoPanel";
import RenuevanSemana, { type FilaRenovacion } from "./RenuevanSemana";
import Recordatorios, { type Recordatorio } from "./Recordatorios";

export interface CarpetaHoy {
  clave: "mesos" | "revision" | "cobros" | "entrenos";
  titulo: string;
  color: string;
  sub: string;
}
export interface MesoPorPreparar {
  clienteId: string;
  rutinaId: string;
  nombre: string;
  estado: string;
  /** Ya tiene el meso nuevo empezado (borrador guardado en la cuenta) */
  borrador?: boolean;
}

const euros = (n: number) => `${n.toLocaleString("es-ES", { maximumFractionDigits: 0 })} €`;

/* Fila de una lista dentro de una carpeta de Hoy */
function FilaCarpeta({
  id,
  nombre,
  texto,
  foto,
  accion,
}: {
  id: string;
  nombre: string;
  texto: string;
  foto: string | null;
  accion?: { texto: string; href: string };
}) {
  return (
    <div className="fila">
      <Link href={`/clientes/${id}`} className="shrink-0">
        <Avatar nombre={nombre} tamano={32} foto={foto} />
      </Link>
      <Link href={`/clientes/${id}`} className="flex-1 min-w-0">
        <div className="font-bold text-[14px] leading-tight break-words">{nombre}</div>
        <div className="text-texto-2 text-[12.5px] leading-snug break-words">{texto}</div>
      </Link>
      {accion ? (
        <Link href={accion.href} className="shrink-0 text-[12.5px] font-semibold rounded-[10px] px-3 py-2 bg-campo border border-borde-2">
          {accion.texto}
        </Link>
      ) : (
        <ChevronRight size={16} className="text-atenuado shrink-0" />
      )}
    </div>
  );
}

function Lista({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <div className="titulo-seccion">{titulo}</div>
        {nota && <span className="text-atenuado text-[12px] shrink-0">{nota}</span>}
      </div>
      <div className="superficie px-4 mb-5">{children}</div>
    </>
  );
}

/**
 * «Hoy › Pendiente»: arriba quien te ha escrito (lo único en rojo) y
 * debajo cuatro carpetas que se abren aquí mismo con ?carpeta=…
 * Recibe todo ya calculado para poder probarla con datos de ejemplo.
 */
export default function VistaPendiente({
  teEsperan,
  tecnica,
  carpetas,
  abierta: claveAbierta,
  mesosYa,
  mesosLuego,
  faltanCargar = [],
  revisionesSemana,
  noApuntan,
  tocaRevisar,
  vuelvenPausa,
  nombreMes,
  cobradoMes,
  pendienteImporte,
  nSinCobrar,
  filasRenovacion,
  nPorVer,
  recordatorios,
  leadsNuevos,
  fotos,
  entrenosPorVer,
}: {
  teEsperan: { id: string; nombre: string; texto: string; hora: string }[];
  /** Vídeos de técnica por corregir (va justo debajo de «Te esperan») */
  tecnica?: React.ReactNode;
  carpetas: CarpetaHoy[];
  abierta: string | null;
  mesosYa: MesoPorPreparar[];
  mesosLuego: MesoPorPreparar[];
  /** Van por su última semana cargada (o por una sin cargar): faltan semanas hasta la 12 */
  faltanCargar?: MesoPorPreparar[];
  revisionesSemana: { id: string; nombre: string; dias: number; corto: string }[];
  noApuntan: { id: string; nombre: string; dias: number | null }[];
  tocaRevisar: { clienteId: string; nombre: string; dias: number; nuncaAjustada: boolean; estancadoSemanas: number }[];
  vuelvenPausa: { id: string; nombre: string; pausa_motivo: string | null }[];
  nombreMes: string;
  cobradoMes: number;
  pendienteImporte: number;
  nSinCobrar: number;
  filasRenovacion: FilaRenovacion[];
  nPorVer: number;
  recordatorios: Recordatorio[];
  leadsNuevos: number;
  fotos: Record<string, string | null>;
  /** Los entrenos por ver (componente de servidor), solo con su carpeta abierta */
  entrenosPorVer: React.ReactNode;
}) {
  const abierta = carpetas.find((c) => c.clave === claveAbierta) ?? null;
  const nRevisionesYa = revisionesSemana.filter((r) => r.dias <= 0).length;
  const pesoEstancado = tocaRevisar.filter((r) => r.estancadoSemanas > 0);
  return (
    <>
      <p className="text-atenuado text-[13px] leading-snug -mt-1 mb-4">
        Solo lo que no puede esperar. Lo demás va a la revisión del sábado.
      </p>

      {/* Te esperan: lo único en rojo del panel */}
      {teEsperan.length > 0 ? (
        <section
          className="rounded-[16px] p-3.5 mb-5"
          style={{
            background: "color-mix(in srgb, var(--color-peligro) 6%, var(--color-panel))",
            border: "1px solid color-mix(in srgb, var(--color-peligro) 35%, transparent)",
          }}
        >
          <div className="flex items-center justify-between mb-1">
            <div className="text-[12px] font-bold tracking-[0.1em] uppercase" style={{ color: "color-mix(in srgb, var(--color-peligro) 70%, white)" }}>
              Te esperan
            </div>
            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-peligro text-white text-[12px] font-bold grid place-items-center tabular-nums">
              {teEsperan.length}
            </span>
          </div>
          {teEsperan.map((c) => (
            <div key={c.id} className="flex items-center gap-3 py-2.5 border-t border-borde first-of-type:border-0">
              <Link href={`/clientes/${c.id}`} className="shrink-0">
                <Avatar nombre={c.nombre} tamano={40} foto={fotos[c.id]} />
              </Link>
              <Link href={`/clientes/${c.id}?vista=chat`} className="flex-1 min-w-0">
                <div className="font-bold text-[15px] leading-tight break-words">{c.nombre}</div>
                <div className="text-texto-2 text-[13px] leading-snug truncate">
                  {c.texto ? `«${c.texto}»` : "Te ha escrito"}
                  {c.hora && <span className="text-atenuado"> · {c.hora}</span>}
                </div>
              </Link>
              <Link
                href={`/clientes/${c.id}?vista=chat`}
                className="shrink-0 rounded-[10px] px-3 py-2.5 bg-acento text-fondo font-bold text-[13px]"
              >
                Responder
              </Link>
            </div>
          ))}
        </section>
      ) : (
        <div className="superficie px-4 py-3.5 mb-5 flex items-center gap-3">
          <MessageCircle size={18} className="text-verde shrink-0" />
          <div className="text-[13.5px] text-texto-2">Nadie te espera: todos los chats contestados.</div>
        </div>
      )}

      {tecnica}

      <div className="text-[12px] font-bold tracking-[0.1em] uppercase text-atenuado mb-2.5">Tus carpetas</div>
      <div className="grid grid-cols-2 gap-2.5 mb-4">
        {carpetas.map((c) => {
          const activa = abierta?.clave === c.clave;
          return (
            <Link
              key={c.clave}
              href={activa ? "/hoy" : `/hoy?carpeta=${c.clave}`}
              scroll={false}
              aria-expanded={activa}
              className="rounded-[16px] p-3.5 flex flex-col gap-2.5 min-w-0 anim-pulsable"
              style={{
                background: activa ? `color-mix(in srgb, ${c.color} 10%, var(--color-panel))` : "var(--color-panel)",
                border: `1px solid ${activa ? `color-mix(in srgb, ${c.color} 45%, transparent)` : "var(--color-borde)"}`,
              }}
            >
              {activa ? <FolderOpen size={22} style={{ color: c.color }} /> : <Folder size={22} style={{ color: c.color }} />}
              <div className="font-bold text-[14.5px] leading-tight break-words">{c.titulo}</div>
              <div className="text-atenuado text-[12.5px] leading-snug break-words">{c.sub}</div>
            </Link>
          );
        })}
      </div>

      {abierta?.clave === "mesos" && (
        <GrupoPanel titulo="MESOS POR PREPARAR" Icono={FolderOpen} color={abierta.color}>
          {faltanCargar.length > 0 && (
            <Lista titulo="Faltan semanas por cargar">
              {faltanCargar.map((m) => (
                <FilaCarpeta key={m.rutinaId} id={m.clienteId} foto={fotos[m.clienteId] ?? null} nombre={m.nombre} texto={m.estado} accion={{ texto: "Cargar", href: `/clientes/${m.clienteId}?vista=entreno` }} />
              ))}
            </Lista>
          )}
          {(mesosYa.length + mesosLuego.length) === 0 && <div className="text-atenuado text-[13.5px] py-2 mb-2">Ningún mesociclo acaba esta semana ni la que viene.</div>}
          {mesosYa.length > 0 && (
            <Lista titulo="Acaban esta semana">
              {mesosYa.map((m) => (
                <FilaCarpeta key={m.rutinaId} id={m.clienteId} foto={fotos[m.clienteId] ?? null} nombre={m.nombre} texto={m.estado} accion={{ texto: m.borrador ? "Seguir meso" : "Crear meso", href: `/clientes/${m.clienteId}?vista=entreno` }} />
              ))}
            </Lista>
          )}
          {mesosLuego.length > 0 && (
            <Lista titulo="La semana que viene">
              {mesosLuego.map((m) => (
                <FilaCarpeta key={m.rutinaId} id={m.clienteId} foto={fotos[m.clienteId] ?? null} nombre={m.nombre} texto={m.estado} accion={{ texto: m.borrador ? "Seguir meso" : "Crear meso", href: `/clientes/${m.clienteId}?vista=entreno` }} />
              ))}
            </Lista>
          )}
        </GrupoPanel>
      )}

      {abierta?.clave === "revision" && (
        <GrupoPanel titulo="REVISIÓN SEMANAL" Icono={FolderOpen} color={abierta.color}>
          <p className="text-texto-2 text-[13px] leading-snug mb-3">
            Todo lo que antes salía suelto en Hoy, junto para el sábado. Ábrelo cuando te pongas con la revisión.
          </p>
          <Link href="/revision" className="cta !mb-4 block text-center">
            Abrir revisiones
          </Link>
          {revisionesSemana.length > 0 && (
            <Lista titulo="Revisiones con fecha" nota={nRevisionesYa > 0 ? `${nRevisionesYa} ya` : "esta semana"}>
              {revisionesSemana.map((r) => (
                <FilaCarpeta key={r.id} id={r.id} foto={fotos[r.id] ?? null} nombre={r.nombre} texto={r.dias < 0 ? `Atrasada (${r.corto})` : r.dias === 0 ? "Le toca hoy" : `Le toca ${r.corto}`} />
              ))}
            </Lista>
          )}
          {noApuntan.length > 0 && (
            <Lista titulo="No apuntan" nota="5 días o más">
              {noApuntan.map((c) => (
                <FilaCarpeta key={c.id} id={c.id} foto={fotos[c.id] ?? null} nombre={c.nombre} texto={c.dias === null ? "Aún no ha apuntado ningún entreno" : `${c.dias} días sin apuntar entreno`} accion={{ texto: "Mensaje", href: `/clientes/${c.id}?vista=chat` }} />
              ))}
            </Lista>
          )}
          {tocaRevisar.length > 0 && (
            <Lista titulo="Dieta sin tocar" nota="4 semanas o más">
              {tocaRevisar.map((r) => (
                <FilaCarpeta
                  key={r.clienteId}
                  id={r.clienteId}
                  foto={fotos[r.clienteId] ?? null}
                  nombre={r.nombre}
                  texto={`${r.nuncaAjustada ? `Sin ajustes en ${r.dias} días` : `Último ajuste hace ${r.dias} días`}${r.estancadoSemanas > 0 ? ` · peso estancado ${r.estancadoSemanas} semanas` : ""}`}
                />
              ))}
            </Lista>
          )}
          {pesoEstancado.length > 0 && (
            <div className="text-atenuado text-[12px] -mt-3 mb-4 px-1">
              Peso estancado: {pesoEstancado.map((r) => r.nombre.split(" ")[0]).join(", ")}
            </div>
          )}
          {vuelvenPausa.length > 0 && (
            <Lista titulo="Vuelven de su pausa">
              {vuelvenPausa.map((c) => (
                <FilaCarpeta key={c.id} id={c.id} foto={fotos[c.id] ?? null} nombre={c.nombre} texto={`Escríbele para arrancar${c.pausa_motivo ? ` (${String(c.pausa_motivo).toLowerCase()})` : ""}.`} accion={{ texto: "Mensaje", href: `/clientes/${c.id}?vista=chat` }} />
              ))}
            </Lista>
          )}
        </GrupoPanel>
      )}

      {abierta?.clave === "cobros" && (
        <GrupoPanel titulo={`COBROS DE ${nombreMes.toUpperCase()}`} Icono={FolderOpen} color={abierta.color}>
          <div className="flex justify-between gap-3 flex-wrap text-[13px] mb-3 px-1">
            <span>
              <b>{euros(cobradoMes)}</b> <span className="text-atenuado">cobrados</span>
            </span>
            {nSinCobrar > 0 && (
              <span className="text-atenuado">
                Pendiente {pendienteImporte > 0 && <b className="text-texto-2">{euros(pendienteImporte)}</b>} · {nSinCobrar}{" "}
                {nSinCobrar === 1 ? "cliente" : "clientes"}
              </span>
            )}
          </div>
          {filasRenovacion.length > 0 ? (
            <RenuevanSemana filas={filasRenovacion} />
          ) : (
            <div className="text-atenuado text-[13.5px] py-2">Nadie renueva lo que queda de mes.</div>
          )}
        </GrupoPanel>
      )}

      {abierta?.clave === "entrenos" && (
        <GrupoPanel titulo="ENTRENOS DE HOY" Icono={FolderOpen} color={abierta.color}>
          {nPorVer === 0 && <div className="text-atenuado text-[13.5px] py-2 mb-2">Ningún entreno por ver de los últimos 3 días.</div>}
          {entrenosPorVer}
        </GrupoPanel>
      )}

      <Recordatorios items={recordatorios} />

      {(leadsNuevos ?? 0) > 0 && (
        <Link href="/leads" className="superficie px-4 py-3 mb-5 flex items-center gap-3 anim-pulsable">
          <Users size={17} className="text-atenuado shrink-0" />
          <div className="flex-1 min-w-0 text-[13.5px] text-texto-2">
            {leadsNuevos} {leadsNuevos === 1 ? "lead nuevo" : "leads nuevos"} del QR de planes
          </div>
          <ChevronRight size={16} className="text-atenuado shrink-0" />
        </Link>
      )}
    </>
  );
}
