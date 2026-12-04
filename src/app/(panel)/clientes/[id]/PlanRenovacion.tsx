"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Wallet } from "lucide-react";
import GrupoPanel from "@/componentes/GrupoPanel";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { estadoRenovacion } from "@/lib/renovaciones";
import type { Perfil, Plan } from "@/lib/tipos";

/* Los precios de tus planes, para no teclear (los mismos que en Hoy) */
const IMPORTES = [39, 99, 100, 300];

const euros = (n: number) => `${n.toLocaleString("es-ES", { maximumFractionDigits: 2 })} €`;
const fechaLarga = (f: Date) =>
  f.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
const fechaCorta = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d).toLocaleDateString("es-ES", { day: "numeric", month: "short" }).replace(".", "");
};

/**
 * Plan y renovación del cliente: cuándo le toca pagar, lo último que
 * pagó y desde cuándo está. La fecha la pones tú (clientes traspasados o
 * si cambia el día de cobro) y desde ahí se repite cada 1 o 3 meses;
 * cada cobro apuntado pasa a la renovación siguiente.
 */
export default function PlanRenovacion({ perfil, ahora }: { perfil: Perfil; ahora: number }) {
  const router = useRouter();
  const [pagos, setPagos] = useState<{ id: string; importe: number; fecha: string }[] | null>(null);
  const [abierto, setAbierto] = useState<"fecha" | "cobro" | null>(null);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    const supabase = crearClienteNavegador();
    supabase
      .from("pagos")
      .select("id, importe, fecha")
      .eq("cliente_id", perfil.id)
      .order("fecha", { ascending: false })
      .order("creado_en", { ascending: false })
      .then(({ data }) =>
        setPagos((data ?? []).map((p) => ({ id: p.id, importe: Number(p.importe), fecha: p.fecha })))
      );
  }, [perfil.id, recarga]);

  const hoy = new Date(ahora);
  const estado = pagos
    ? estadoRenovacion(perfil, pagos.map((p) => p.fecha), hoy)
    : null;
  const ultimo = pagos?.[0] ?? null;
  const [aa, mm] = perfil.fecha_alta.slice(0, 10).split("-").map(Number);
  const mesesCon = Math.max(0, (hoy.getFullYear() - aa) * 12 + hoy.getMonth() - (mm - 1));
  const desde = new Date(aa, mm - 1, 1).toLocaleDateString("es-ES", { month: "short", year: "numeric" }).replace(".", "");

  function hecho() {
    setAbierto(null);
    setRecarga((n) => n + 1);
    router.refresh();
  }

  const r = estado?.pendiente ?? null;
  return (
    <GrupoPanel titulo="PLAN Y RENOVACIÓN" Icono={Wallet} color="var(--color-dorado)">
      <section className="tarjeta">
        <div className="font-bold text-[17px] leading-tight">
          {perfil.plan ? (perfil.plan === "mensual" ? "Mensual" : "Trimestral") : "Sin plan"}
          {ultimo ? ` · ${euros(ultimo.importe)}` : ""}
        </div>
        <div className="text-texto-2 text-[13px] mt-1 leading-snug break-words">
          {!perfil.plan ? (
            "Ponle la fecha de renovación y cada cuánto paga."
          ) : !r ? (
            "…"
          ) : estado!.vencida ? (
            <>
              <b className="text-peligro">Sin cobrar desde el {fechaLarga(r.fecha)}</b>
              {` · hace ${-r.enDias} ${r.enDias === -1 ? "día" : "días"}`}
            </>
          ) : (
            <>
              Renueva el{" "}
              <b className={r.enDias <= 7 ? "text-aviso" : "text-texto"}>{fechaLarga(r.fecha)}</b>
              {" · "}
              {r.enDias === 0 ? "hoy" : r.enDias === 1 ? "mañana" : `en ${r.enDias} días`}
            </>
          )}
        </div>

        <div className="mt-3 border-t border-borde">
          <div className="flex justify-between gap-3 py-2 border-b border-borde text-[13px]">
            <span className="text-atenuado">Último cobro</span>
            <b className="text-right">{ultimo ? `${euros(ultimo.importe)} · ${fechaCorta(ultimo.fecha)}` : pagos ? "Ninguno apuntado" : "…"}</b>
          </div>
          <div className="flex justify-between gap-3 py-2 text-[13px]">
            <span className="text-atenuado">Con LivFit desde</span>
            <b className="text-right">
              {desde}
              {mesesCon > 0 ? ` · ${mesesCon} ${mesesCon === 1 ? "mes" : "meses"}` : ""}
            </b>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 mt-2">
          <button
            className={`chip !justify-center ${abierto === "fecha" ? "chip-activo" : ""}`}
            onClick={() => setAbierto(abierto === "fecha" ? null : "fecha")}
          >
            Cambiar fecha
          </button>
          <button
            className={`chip !justify-center ${abierto === "cobro" ? "chip-activo" : "!text-verde !border-verde/40"}`}
            onClick={() => setAbierto(abierto === "cobro" ? null : "cobro")}
            disabled={!perfil.plan}
          >
            Apuntar cobro
          </button>
        </div>

        {abierto === "fecha" && (
          <EditorFecha perfil={perfil} proxima={r?.fecha ?? null} onHecho={hecho} />
        )}
        {abierto === "cobro" && (
          <EditorCobro clienteId={perfil.id} ultimoImporte={ultimo?.importe ?? null} hoy={hoy} onHecho={hecho} />
        )}
      </section>
    </GrupoPanel>
  );
}

function EditorFecha({
  perfil,
  proxima,
  onHecho,
}: {
  perfil: Perfil;
  proxima: Date | null;
  onHecho: () => void;
}) {
  const [fecha, setFecha] = useState(proxima ? proxima.toLocaleDateString("sv-SE") : "");
  const [plan, setPlan] = useState<Plan>(perfil.plan ?? "mensual");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function guardar() {
    if (!fecha) return;
    setGuardando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const { error } = await supabase
      .from("profiles")
      .update({ renovacion_base: fecha, plan })
      .eq("id", perfil.id);
    setGuardando(false);
    if (error) {
      setError("No se pudo guardar. Inténtalo de nuevo.");
      return;
    }
    onHecho();
  }

  return (
    <div className="mt-3 pt-3 border-t border-borde">
      <label className="text-[13px] text-texto-2 block mb-1" htmlFor="ren-fecha">
        Próxima renovación
      </label>
      <input id="ren-fecha" type="date" className="input" value={fecha} onChange={(e) => setFecha(e.target.value)} />
      <label className="text-[13px] text-texto-2 block mb-1" htmlFor="ren-plan">
        Se repite
      </label>
      <select id="ren-plan" className="input" value={plan} onChange={(e) => setPlan(e.target.value as Plan)}>
        <option value="mensual">Cada mes (mensual)</option>
        <option value="trimestral">Cada 3 meses (trimestral)</option>
      </select>
      {error && (
        <div className="text-peligro text-[13px] mb-2 flex items-start gap-1.5">
          <AlertCircle size={14} className="shrink-0 mt-[3px]" />
          <span className="min-w-0">{error}</span>
        </div>
      )}
      <button className="cta !mb-0" onClick={guardar} disabled={!fecha || guardando}>
        {guardando ? "Guardando…" : "Guardar"}
      </button>
    </div>
  );
}

function EditorCobro({
  clienteId,
  ultimoImporte,
  hoy,
  onHecho,
}: {
  clienteId: string;
  ultimoImporte: number | null;
  hoy: Date;
  onHecho: () => void;
}) {
  const opciones = [...new Set([...(ultimoImporte ? [ultimoImporte] : []), ...IMPORTES])];
  const [importe, setImporte] = useState<number | null>(ultimoImporte);
  const [otro, setOtro] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const valor = otro.trim() ? Number(otro.replace(",", ".")) : importe;
  const valido = valor !== null && Number.isFinite(valor) && valor > 0;

  async function guardar() {
    if (!valido) return;
    setGuardando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const { error } = await supabase
      .from("pagos")
      .insert({ cliente_id: clienteId, importe: valor, fecha: hoy.toLocaleDateString("sv-SE") });
    setGuardando(false);
    if (error) {
      setError("No se pudo guardar. Inténtalo de nuevo.");
      return;
    }
    onHecho();
  }

  return (
    <div className="mt-3 pt-3 border-t border-borde">
      <div className="text-[13px] text-texto-2 mb-1.5">Importe</div>
      <div className="flex flex-wrap gap-2 mb-2">
        {opciones.map((n) => (
          <button
            key={n}
            className={`chip ${!otro.trim() && importe === n ? "chip-activo" : ""}`}
            onClick={() => {
              setImporte(n);
              setOtro("");
            }}
          >
            {euros(n)}
          </button>
        ))}
        <input
          className="chip !w-[92px] !cursor-text text-center"
          inputMode="decimal"
          placeholder="Otro €"
          value={otro}
          onChange={(e) => setOtro(e.target.value)}
          aria-label="Otro importe en euros"
        />
      </div>
      <div className="text-atenuado text-[12.5px] mb-3">Al apuntarlo, la renovación pasa a la siguiente fecha.</div>
      {error && (
        <div className="text-peligro text-[13px] mb-2 flex items-start gap-1.5">
          <AlertCircle size={14} className="shrink-0 mt-[3px]" />
          <span className="min-w-0">{error}</span>
        </div>
      )}
      <button className="cta !mb-0" onClick={guardar} disabled={!valido || guardando}>
        {guardando ? "Guardando…" : valido ? `Apuntar ${euros(valor!)}` : "Elige el importe"}
      </button>
    </div>
  );
}
