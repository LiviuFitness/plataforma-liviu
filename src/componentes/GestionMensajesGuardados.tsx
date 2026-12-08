"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Trash2 } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { CUANDO_SALE, HUECOS, type MensajeGuardado } from "@/lib/mensajesGuardados";

/** Pinta los {huecos} en azul dentro del texto de muestra. */
function ConHuecos({ texto }: { texto: string }) {
  const partes = texto.split(/(\{[^{}]+\})/g);
  return (
    <>
      {partes.map((p, i) =>
        /^\{[^{}]+\}$/.test(p) ? (
          <span key={i} className="bg-acento/15 text-acento rounded-[5px] px-1 font-semibold text-[12.5px]">
            {p.slice(1, -1)}
          </span>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

/**
 * Mensajes guardados (WhatsApp), en Ajustes: los cuatro que la app
 * elige sola (bienvenida, renovación, no apunta, fin de meso) y los que
 * añadas tú. Los huecos entre llaves se rellenan con lo de cada cliente.
 * Cada texto se guarda al salir del campo.
 */
export default function GestionMensajesGuardados({
  mensajes: iniciales,
  disponible,
}: {
  mensajes: MensajeGuardado[];
  /** false si la tabla aún no existe: falta pegar el SQL */
  disponible: boolean;
}) {
  const router = useRouter();
  const [mensajes, setMensajes] = useState(iniciales);
  const [editando, setEditando] = useState<string | null>(null);
  const [borrador, setBorrador] = useState({ titulo: "", texto: "" });
  const [guardado, setGuardado] = useState<string | null>(null);
  const [error, setError] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);

  function empezar(m: MensajeGuardado | null) {
    setError("");
    setGuardado(null);
    setEditando(m ? m.id : "nuevo");
    setBorrador(m ? { titulo: m.titulo, texto: m.texto } : { titulo: "", texto: "Hola {nombre}, " });
  }

  function meterHueco(h: string) {
    const el = area.current;
    const trozo = `{${h}}`;
    if (!el) return setBorrador((b) => ({ ...b, texto: b.texto + trozo }));
    const ini = el.selectionStart ?? borrador.texto.length;
    const fin = el.selectionEnd ?? ini;
    const texto = borrador.texto.slice(0, ini) + trozo + borrador.texto.slice(fin);
    setBorrador((b) => ({ ...b, texto }));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(ini + trozo.length, ini + trozo.length);
    });
  }

  async function guardar() {
    const titulo = borrador.titulo.trim();
    const texto = borrador.texto.trim();
    if (!titulo || !texto) {
      setError("Ponle nombre y texto.");
      return;
    }
    setError("");
    const db = crearClienteNavegador();
    const actual = mensajes.find((m) => m.id === editando);
    /* Los de partida que aún no están en la tabla se crean al guardarlos */
    const nuevo = !actual || actual.id.startsWith("base-");
    const orden = actual?.orden ?? (mensajes.length ? Math.max(...mensajes.map((m) => m.orden)) + 1 : 0);
    const { data, error: e } = nuevo
      ? await db
          .from("mensajes_guardados")
          .insert({ clave: actual?.clave ?? null, titulo, texto, orden })
          .select("id, clave, titulo, texto, orden")
          .single()
      : await db
          .from("mensajes_guardados")
          .update({ titulo, texto })
          .eq("id", actual.id)
          .select("id, clave, titulo, texto, orden")
          .single();
    if (e || !data) {
      setError("No se ha podido guardar. Revisa la conexión y vuelve a probar.");
      return;
    }
    const fila = data as MensajeGuardado;
    setMensajes((l) => (actual ? l.map((m) => (m.id === actual.id ? fila : m)) : [...l, fila]));
    setEditando(null);
    setGuardado(fila.id);
    router.refresh();
  }

  async function borrar(m: MensajeGuardado) {
    setError("");
    const { error: e } = await crearClienteNavegador().from("mensajes_guardados").delete().eq("id", m.id);
    if (e) {
      setError("No se ha podido borrar.");
      return;
    }
    setMensajes((l) => l.filter((x) => x.id !== m.id));
    setEditando(null);
    router.refresh();
  }

  const editor = (m: MensajeGuardado | null) => (
    <div>
      {!m?.clave && (
        <input
          className="input !mb-2"
          placeholder="Nombre (p. ej. «Récord»)"
          value={borrador.titulo}
          onChange={(e) => setBorrador((b) => ({ ...b, titulo: e.target.value }))}
          aria-label="Nombre del mensaje"
        />
      )}
      <textarea
        ref={area}
        className="w-full bg-campo border border-borde-2 rounded-[12px] text-white p-3 text-[15px] leading-snug resize-none font-cuerpo focus:outline-none focus:border-acento"
        rows={6}
        value={borrador.texto}
        onChange={(e) => setBorrador((b) => ({ ...b, texto: e.target.value }))}
        aria-label="Texto del mensaje"
      />
      <div className="text-atenuado text-[12px] mt-1.5 mb-1">Toca un hueco para ponerlo donde estás escribiendo:</div>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {HUECOS.map((h) => (
          <button key={h.hueco} className="chip !text-[12px] !py-1 !text-acento" onClick={() => meterHueco(h.hueco)}>
            {h.hueco}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button className="cta cta-mini !mb-0 flex-1" onClick={() => void guardar()}>
          Guardar
        </button>
        <button className="ghost flex-1 rounded-[12px] border border-borde-2" onClick={() => setEditando(null)}>
          Cancelar
        </button>
        {m && !m.clave && (
          <button className="mini mini-peligro shrink-0 !h-[44px] !w-[44px]" onClick={() => void borrar(m)} aria-label="Borrar mensaje">
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </div>
  );

  if (!disponible) {
    return (
      <div className="superficie px-4 py-3.5 text-[13px] text-texto-2 leading-relaxed">
        Falta un paso para poder cambiarlos: pegar en Supabase el SQL <b>20261208140000_mensajes_guardados.sql</b>.
        Mientras tanto, el botón «Mensaje» de Hoy y de la ficha ya funciona con estos cuatro:
        {mensajes.map((m) => (
          <div key={m.id} className="mt-2.5">
            <b className="text-texto">{m.titulo}</b>
            <div className="text-atenuado text-[12.5px] mt-0.5 break-words">
              <ConHuecos texto={m.texto} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      {mensajes.map((m) => (
        <div key={m.id} className="superficie px-4 py-3.5 mb-2">
          <div className="flex items-start gap-2 mb-1.5">
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-[15px] leading-tight break-words flex items-center gap-1.5">
                {m.titulo}
                {guardado === m.id && <Check size={15} className="text-verde shrink-0" aria-label="Guardado" />}
              </div>
              <div className="text-atenuado text-[12.5px] leading-snug break-words">
                {m.clave ? `Te sale: ${CUANDO_SALE[m.clave].toLowerCase()}` : "Lo eliges tú"}
              </div>
            </div>
            {editando !== m.id && (
              <button className="mini !w-auto px-3 !h-[34px] text-[12.5px] text-acento shrink-0" onClick={() => empezar(m)}>
                Editar
              </button>
            )}
          </div>
          {editando === m.id ? (
            editor(m)
          ) : (
            <div className="bg-campo border border-borde-2 rounded-[12px] p-2.5 text-[13.5px] text-texto-2 leading-snug whitespace-pre-wrap break-words">
              <ConHuecos texto={m.texto} />
            </div>
          )}
        </div>
      ))}

      {editando === "nuevo" ? (
        <div className="superficie px-4 py-3.5 mb-2">
          <div className="font-semibold text-[15px] mb-2">Nuevo mensaje</div>
          {editor(null)}
        </div>
      ) : (
        <button
          className="w-full rounded-[12px] border border-dashed border-borde-2 text-atenuado text-[13.5px] min-h-[46px]"
          onClick={() => empezar(null)}
        >
          + Nuevo mensaje
        </button>
      )}
      {error && (
        <div className="text-peligro text-[13px] mt-2 flex items-start gap-1.5">
          <AlertCircle size={14} className="shrink-0 mt-[3px]" />
          <span className="min-w-0">{error}</span>
        </div>
      )}
    </div>
  );
}
