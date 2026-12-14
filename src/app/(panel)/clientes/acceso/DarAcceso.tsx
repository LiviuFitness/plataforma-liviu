"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Check, Copy, Mail, MessageCircle, Send } from "lucide-react";
import { emailValido, esSinAcceso } from "@/lib/accesoClientes";

export type FilaAcceso = {
  id: string;
  nombre: string;
  activo: boolean;
  /** Tiene los avisos activados en algún móvil */
  avisos: boolean;
  estado: "sin" | "pendiente" | "ok";
  email: string | null;
  enviado: string | null;
  entro: string | null;
};

type Resultado = { tipo: "ok" | "error" | "limite"; texto: string };

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const cuando = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });

const pila = (n: string) => n.split(" ")[0];

/** Busca a qué cliente se refiere cada línea pegada («Nombre correo», «Nombre - correo»…). */
function leerPegado(texto: string, filas: FilaAcceso[]) {
  const asignados: Record<string, string> = {};
  const sinCasar: string[] = [];
  for (const linea of texto.split("\n")) {
    const m = linea.match(/[^\s<>(),;:]+@[^\s<>(),;:]+\.[^\s<>(),;:]{2,}/);
    if (!m) {
      if (linea.trim()) sinCasar.push(linea.trim());
      continue;
    }
    const nombre = norm(linea.replace(m[0], " ").replace(/[-–:;,<>()|]/g, " "));
    if (!nombre) { sinCasar.push(linea.trim()); continue; }
    const exacto = filas.filter((f) => norm(f.nombre) === nombre);
    const parecido = filas.filter((f) => { const n = norm(f.nombre); return n.startsWith(nombre + " ") || nombre.startsWith(n + " "); });
    const porPila = filas.filter((f) => pila(norm(f.nombre)) === pila(nombre));
    const c = exacto.length === 1 ? exacto : parecido.length === 1 ? parecido : porPila.length === 1 ? porPila : [];
    if (c.length === 1) asignados[c[0].id] = m[0].toLowerCase();
    else sinCasar.push(linea.trim());
  }
  return { asignados, sinCasar };
}

export default function DarAcceso({ filas, correoActivo = false }: { filas: FilaAcceso[]; correoActivo?: boolean }) {
  const router = useRouter();
  const porDar = useMemo(() => filas.filter((f) => f.estado !== "ok"), [filas]);
  /* Por enviar: aún no les ha llegado nada (con o sin correo puesto) ·
   * Esperando: ya se les mandó el email o el enlace y no han entrado */
  const porEnviar = porDar.filter((f) => !f.enviado);
  const esperando = porDar.filter((f) => f.enviado);
  const sinCorreo = porEnviar.filter((f) => f.estado === "sin");
  const dentro = filas
    .filter((f) => f.estado === "ok" && f.enviado && f.entro)
    .sort((a, b) => b.entro!.localeCompare(a.entro!));

  /* Sin avisos: primero los que ya han entrado (a esos se les puede
   * recordar), luego los que aún no */
  const sinAvisos = filas
    .filter((f) => f.activo && !f.avisos)
    .sort((a, b) => Number(b.estado === "ok") - Number(a.estado === "ok") || (b.entro ?? "").localeCompare(a.entro ?? ""));

  const [correos, setCorreos] = useState<Record<string, string>>(() =>
    Object.fromEntries([...porDar, ...dentro].map((f) => [f.id, f.email ?? ""]))
  );
  const [pegado, setPegado] = useState("");
  const [noCasadas, setNoCasadas] = useState<string[] | null>(null);
  const [resultado, setResultado] = useState<Record<string, Resultado>>({});
  const [enviando, setEnviando] = useState<string | null>(null);
  const [enlaces, setEnlaces] = useState<Record<string, string>>({});
  const [copiado, setCopiado] = useState<string | null>(null);
  /* Correo «Activa tus avisos» a todos los que ya han entrado y no los tienen */
  const [avisoCorreo, setAvisoCorreo] = useState<"inicial" | "confirmar" | "enviando" | "hecho" | "error">("inicial");
  const [conCorreoAvisos, setConCorreoAvisos] = useState<Set<string>>(new Set());

  async function correoActivarATodos(ids: string[]) {
    setAvisoCorreo("enviando");
    try {
      const r = await fetch("/api/avisos/activar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clienteIds: ids }),
      });
      const j = (await r.json()) as { ok: boolean; enviados?: string[] };
      if (!j.ok) throw new Error();
      setConCorreoAvisos(new Set(j.enviados ?? []));
      setAvisoCorreo("hecho");
    } catch {
      setAvisoCorreo("error");
    }
  }

  const correoDe = (id: string) => (correos[id] ?? "").trim().toLowerCase();
  const valido = (id: string) => emailValido(correoDe(id)) && !esSinAcceso(correoDe(id));
  const listos = porEnviar.filter((f) => valido(f.id) && resultado[f.id]?.tipo !== "ok");

  function rellenar() {
    const { asignados, sinCasar } = leerPegado(pegado, porDar);
    setCorreos((c) => ({ ...c, ...asignados }));
    setNoCasadas(sinCasar);
  }

  async function enviarA(f: FilaAcceso): Promise<Resultado> {
    try {
      const r = await fetch("/api/clientes/acceso", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clienteId: f.id, email: correoDe(f.id) }),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string; limite?: boolean };
      if (r.ok) return { tipo: "ok", texto: "Enviado ahora" };
      return { tipo: d.limite ? "limite" : "error", texto: d.error ?? "No se ha podido enviar." };
    } catch {
      return { tipo: "error", texto: "Sin conexión. Inténtalo de nuevo." };
    }
  }

  async function enviarTodos() {
    for (const f of listos) {
      setEnviando(f.id);
      const r = await enviarA(f);
      setResultado((x) => ({ ...x, [f.id]: r }));
      if (r.tipo === "limite") {
        // Si salta el límite, los siguientes también fallarían: se quedan para luego
        const resto = listos.slice(listos.indexOf(f) + 1);
        setResultado((x) => ({
          ...x,
          ...Object.fromEntries(resto.map((g) => [g.id, { tipo: "limite" as const, texto: "No enviado: límite de emails por hora. Reintenta en un rato o mándale el enlace por WhatsApp." }])),
        }));
        break;
      }
    }
    setEnviando(null);
    router.refresh();
  }

  async function enviarUno(f: FilaAcceso) {
    setEnviando(f.id);
    const r = await enviarA(f);
    setResultado((x) => ({ ...x, [f.id]: r }));
    setEnviando(null);
    router.refresh();
  }

  async function pedirEnlace(f: FilaAcceso) {
    if (!valido(f.id)) {
      setResultado((x) => ({ ...x, [f.id]: { tipo: "error", texto: "Pon antes su correo: es con el que entrará a la app." } }));
      return;
    }
    setEnviando(f.id);
    try {
      const r = await fetch("/api/clientes/enlace-acceso", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clienteId: f.id, email: correoDe(f.id) }),
      });
      const d = (await r.json().catch(() => ({}))) as { enlace?: string; error?: string };
      if (!r.ok || !d.enlace) throw new Error(d.error);
      setEnlaces((x) => ({ ...x, [f.id]: d.enlace! }));
      setResultado((x) => { const y = { ...x }; delete y[f.id]; return y; });
    } catch (e) {
      setResultado((x) => ({ ...x, [f.id]: { tipo: "error", texto: e instanceof Error && e.message ? e.message : "No se ha podido crear el enlace." } }));
    } finally {
      setEnviando(null);
      router.refresh();
    }
  }

  const mensajeWa = (f: FilaAcceso) =>
    `¡Hola ${pila(f.nombre)}! Ya tienes acceso a la app de LivFit, con tu rutina, tu dieta y todo tu historial. Entra aquí para crear tu contraseña (tu usuario es ${correoDe(f.id)}): ${enlaces[f.id]}`;

  const mensajeAvisos = (f: FilaAcceso) =>
    `¡Hola ${pila(f.nombre)}! Activa los avisos de la app de LivFit para que te lleguen mis mensajes, los recordatorios de entrenar y cuando revise tu entreno. En el Inicio de la app tienes la tarjeta «Activa tus avisos» con los pasos: son 20 segundos. En iPhone, primero añádela a la pantalla de inicio (Compartir › Añadir a pantalla de inicio) y ábrela desde el icono.`;

  async function copiar(f: FilaAcceso) {
    try {
      await navigator.clipboard.writeText(mensajeWa(f));
      setCopiado(f.id);
    } catch {
      setCopiado(null);
    }
  }

  function estadoDe(f: FilaAcceso) {
    const r = resultado[f.id];
    if (enviando === f.id) return <span className="badge text-acento">Enviando…</span>;
    if (r?.tipo === "ok") return <span className="badge text-acento">Enviado</span>;
    if (r) return <span className="badge text-peligro">No enviado</span>;
    if (f.enviado) return <span className="badge text-acento">Enviado {cuando(f.enviado)}</span>;
    const v = correoDe(f.id);
    if (!v) return <span className="badge text-aviso">Falta correo</span>;
    return valido(f.id) ? <span className="badge text-verde">Listo</span> : <span className="badge text-peligro">Correo mal escrito</span>;
  }

  function panelEnlace(f: FilaAcceso) {
    if (!enlaces[f.id]) return null;
    return (
          <div className="mt-2 rounded-xl border border-borde-2 p-2.5 text-[12.5px]">
            <div className="text-texto-2 mb-2">
              Enlace listo para {pila(f.nombre)}. Si lo abre tarde y ha caducado, pide otro. Pedir otro (o reenviar el email) anula este.
            </div>
            <div className="flex gap-1.5">
              <a
                className="mini !w-auto flex-1 !h-[38px] flex items-center justify-center gap-1.5 text-verde"
                href={`https://wa.me/?text=${encodeURIComponent(mensajeWa(f))}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle size={14} /> Abrir WhatsApp
              </a>
              <button className="mini !w-auto flex-1 !h-[38px] flex items-center justify-center gap-1.5" onClick={() => copiar(f)}>
                {copiado === f.id ? <Check size={14} /> : <Copy size={14} />} {copiado === f.id ? "Copiado" : "Copiar mensaje"}
              </button>
            </div>
          </div>
    );
  }

  function fila(f: FilaAcceso) {
    const r = resultado[f.id];
    const ocupado = enviando !== null;
    return (
      <div key={f.id} className="py-2.5 border-b border-borde last:border-0">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <b className="text-[14.5px] min-w-0 break-words">{f.nombre}</b>
          {estadoDe(f)}
        </div>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: "minmax(0,1fr) 44px" }}>
          <input
            className="input !mb-0"
            type="email"
            inputMode="email"
            autoComplete="off"
            placeholder={`Correo de ${pila(f.nombre)}`}
            value={correos[f.id] ?? ""}
            onChange={(e) => setCorreos((c) => ({ ...c, [f.id]: e.target.value }))}
            disabled={ocupado}
          />
          <button
            className="mini !w-[44px] !h-auto text-verde"
            onClick={() => pedirEnlace(f)}
            disabled={ocupado}
            aria-label={`Enlace de acceso de ${pila(f.nombre)} para WhatsApp`}
            title="Enlace para WhatsApp"
          >
            <MessageCircle size={18} />
          </button>
        </div>
        {r && r.tipo !== "ok" && (
          <div className="text-peligro text-[12.5px] mt-1.5 flex items-start gap-1.5">
            <AlertCircle size={13} className="shrink-0 mt-[3px]" />
            <span className="min-w-0">{r.texto}</span>
          </div>
        )}
        {f.enviado && (
          <button className="ghost !py-1.5 !px-0 mt-1 text-[13px] flex items-center gap-1.5" onClick={() => enviarUno(f)} disabled={ocupado || !valido(f.id)}>
            <Send size={13} /> {r?.tipo === "ok" ? "Reenviar otra vez" : "Reenviar email"}
          </button>
        )}
        {panelEnlace(f)}
      </div>
    );
  }

  return (
    <div className="pb-28">
      <Link href="/clientes" className="ghost !px-0 !py-1 inline-flex items-center gap-1.5 text-[13px]">
        <ArrowLeft size={14} /> Clientes
      </Link>
      <h1 className="h1">Dar acceso</h1>
      <div className="sub">
        {porDar.length === 0
          ? "Todos tus clientes tienen ya acceso a la app."
          : `${porDar.length} sin entrar todavía · ${porEnviar.length} por enviar · ${esperando.length} esperando`}
      </div>

      {porDar.length > 0 && (
        <div className="text-atenuado text-[12.5px] leading-snug mb-3">
          A cada uno le llega un email para crear su contraseña. Al entrar ve su rutina, su dieta, sus entrenos y sus pesos.
        </div>
      )}

      {sinCorreo.length > 0 && (
        <section className="tarjeta">
          <div className="titulo-seccion">PEGAR LISTA (OPCIONAL)</div>
          <textarea
            className="input !mb-0 min-h-[96px]"
            placeholder={"Pega nombre y correo, uno por línea:\nPablo Ortega pablo@gmail.com"}
            value={pegado}
            onChange={(e) => setPegado(e.target.value)}
          />
          <div className="text-atenuado text-[12px] my-2">
            De una hoja, de tus notas o de WhatsApp: vale «Nombre correo», «Nombre - correo»… Lo que no reconozca te lo digo.
          </div>
          <button className="mini !w-full !h-[42px]" onClick={rellenar} disabled={!pegado.trim()}>
            Rellenar correos
          </button>
          {noCasadas && (
            <div className={`text-[12.5px] mt-2 ${noCasadas.length ? "text-aviso" : "text-verde"}`}>
              {noCasadas.length
                ? `No he sabido de quién son estas líneas (ponlos a mano): ${noCasadas.join(" · ")}`
                : "Todas las líneas colocadas. Revisa los correos abajo."}
            </div>
          )}
        </section>
      )}

      {porEnviar.length > 0 && (
        <section className="tarjeta">
          <div className="titulo-seccion">POR ENVIAR</div>
          {porEnviar.map((f) => fila(f))}
          <div className="text-atenuado text-[12px] mt-2 flex items-start gap-1.5">
            <MessageCircle size={13} className="text-verde shrink-0 mt-[2px]" />
            <span>El botón verde crea su enlace de acceso para mandárselo tú por WhatsApp, por si el email le llega a spam.</span>
          </div>
        </section>
      )}

      {esperando.length > 0 && (
        <section className="tarjeta">
          <div className="titulo-seccion">ESPERANDO A QUE ENTREN</div>
          {esperando.map((f) => fila(f))}
        </section>
      )}

      {dentro.length > 0 && (
        <section className="tarjeta">
          <div className="titulo-seccion">YA HAN ENTRADO</div>
          <div className="text-atenuado text-[12.5px] leading-snug mb-1">
            Si alguno no consigue entrar (no llegó a crear su contraseña), pulsa el botón verde y mándale un enlace nuevo.
          </div>
          {dentro.map((f) => {
            const r = resultado[f.id];
            return (
              <div key={f.id} className="py-2 border-b border-borde last:border-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <b className="text-[14px] break-words">{f.nombre}</b>
                    <div className="text-verde text-[12.5px]">Entró {cuando(f.entro!)}</div>
                  </div>
                  <button
                    className="mini !w-[44px] !h-[40px] shrink-0 text-verde flex items-center justify-center"
                    onClick={() => pedirEnlace(f)}
                    disabled={enviando !== null}
                    aria-label={`Enlace nuevo de acceso de ${pila(f.nombre)} para WhatsApp`}
                    title="Enlace nuevo para WhatsApp"
                  >
                    <MessageCircle size={18} />
                  </button>
                </div>
                {r && r.tipo !== "ok" && (
                  <div className="text-peligro text-[12.5px] mt-1.5 flex items-start gap-1.5">
                    <AlertCircle size={13} className="shrink-0 mt-[3px]" />
                    <span className="min-w-0">{r.texto}</span>
                  </div>
                )}
                {panelEnlace(f)}
              </div>
            );
          })}
        </section>
      )}

      {sinAvisos.length > 0 && (
        <section className="tarjeta">
          <div className="titulo-seccion">SIN AVISOS ACTIVADOS · {sinAvisos.length}</div>
          <div className="text-atenuado text-[12.5px] leading-snug mb-1">
            No les llegan tus mensajes ni los recordatorios. En su Inicio les sale cómo activarlos; si tardan, recuérdaselo.
          </div>
          {correoActivo && sinAvisos.some((f) => f.estado === "ok") && (
            <div className="my-2.5">
              {avisoCorreo === "inicial" && (
                <button className="chip !flex items-center gap-1.5" onClick={() => setAvisoCorreo("confirmar")}>
                  <Mail size={14} /> Enviar correo a todos ({sinAvisos.filter((f) => f.estado === "ok").length})
                </button>
              )}
              {avisoCorreo === "confirmar" && (
                <div className="superficie px-3.5 py-3 text-[13px] leading-snug">
                  <div className="mb-2">
                    Les llegará un correo con los pasos para activar los avisos (iPhone y Android) y un botón para abrir la app.
                  </div>
                  <div className="flex gap-2">
                    <button className="chip" onClick={() => setAvisoCorreo("inicial")}>
                      Cancelar
                    </button>
                    <button
                      className="cta !mb-0 !py-2 !px-3.5 !w-auto !text-[13px]"
                      onClick={() => void correoActivarATodos(sinAvisos.filter((f) => f.estado === "ok").map((f) => f.id))}
                    >
                      Enviar a {sinAvisos.filter((f) => f.estado === "ok").length}
                    </button>
                  </div>
                </div>
              )}
              {avisoCorreo === "enviando" && <div className="text-atenuado text-[13px]">Enviando…</div>}
              {avisoCorreo === "hecho" && (
                <div className="text-verde text-[13px] flex items-center gap-1.5">
                  <Check size={14} /> Correo enviado a {conCorreoAvisos.size}.
                </div>
              )}
              {avisoCorreo === "error" && <div className="text-peligro text-[13px]">No se ha podido enviar. Inténtalo de nuevo.</div>}
            </div>
          )}
          {sinAvisos.map((f) => (
            <div key={f.id} className="py-2 border-b border-borde last:border-0 flex items-center gap-2.5">
              <span className={`w-[9px] h-[9px] rounded-full shrink-0 ${f.estado === "ok" ? "bg-aviso" : "bg-borde-2"}`} />
              <div className="flex-1 min-w-0">
                <b className="text-[14px] break-words">{f.nombre}</b>
                <div className="text-atenuado text-[12.5px]">
                  {f.estado === "ok" && f.entro ? `Entró ${cuando(f.entro)}` : "Aún no ha entrado"}
                  {conCorreoAvisos.has(f.id) && <span className="text-verde"> · correo enviado</span>}
                </div>
              </div>
              {f.estado === "ok" && (
                <a
                  className="mini !w-auto !h-[38px] px-3 shrink-0 flex items-center gap-1.5 text-verde text-[13px]"
                  href={`https://wa.me/?text=${encodeURIComponent(mensajeAvisos(f))}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Recordar a ${pila(f.nombre)} que active los avisos, por WhatsApp`}
                >
                  <MessageCircle size={14} /> Recordar
                </a>
              )}
            </div>
          ))}
        </section>
      )}

      {porEnviar.length > 0 && (
        <div className="fixed left-1/2 -translate-x-1/2 w-full max-w-[480px] md:max-w-[760px] px-[18px] pt-4 pb-2 bg-gradient-to-t from-fondo from-60% to-transparent z-20" style={{ bottom: "calc(var(--alto-barra-inferior) + env(safe-area-inset-bottom))" }}>
          <div>
            <button className="cta !mb-0 flex items-center justify-center gap-2" onClick={enviarTodos} disabled={enviando !== null || listos.length === 0}>
              <Send size={15} />
              {enviando ? "Enviando…" : listos.length ? `Enviar a ${listos.length === 1 ? "1 cliente" : `los ${listos.length}`} con correo` : "Pon algún correo para enviar"}
            </button>
            <div className="text-center text-atenuado text-[11.5px] mt-1">Los que no tengan correo se quedan para luego</div>
          </div>
        </div>
      )}
    </div>
  );
}
