"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { cobroDelMes, euros, mesesPestanas, nombreMes, type CobroMes, type FilaTabla } from "@/lib/tablaClientes";

type Filtro = "todos" | "cobros" | "mesos" | "no-apuntan" | "dieta";

const dos = (n: number) => String(n).padStart(2, "0");
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const kg = (n: number) => `${n.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;

/** Tabla de escritorio, como tu hoja INGRESOS / CLIENTES: una fila por
 * cliente, una pestaña por mes y los totales abajo. Se cambia la cuota
 * y se apunta un cobro con un clic; lo demás lleva a su ficha. */
export default function TablaClientes({ filas, hoyISO, nPausados }: { filas: FilaTabla[]; hoyISO: string; nPausados: number }) {
  const router = useRouter();
  const meses = mesesPestanas(hoyISO);
  const [mes, setMes] = useState(meses[2]);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [editandoCuota, setEditandoCuota] = useState<string | null>(null);
  const [cobrando, setCobrando] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  /* Lo cambiado aquí se ve al momento, sin esperar a recargar */
  const [cuotas, setCuotas] = useState<Record<string, number>>({});
  const [cobrados, setCobrados] = useState<Record<string, { fecha: string; importe: number }>>({});

  const datos = filas.map((f) => {
    const cuota = cuotas[f.id] ?? f.cuota;
    const pagos = cobrados[f.id] ? [...f.pagos, cobrados[f.id]] : f.pagos;
    const cobro: CobroMes = cobroDelMes({ ...f, pagos }, mes, hoyISO);
    const cobradoMes = pagos.filter((p) => p.fecha.slice(0, 7) === mes).reduce((s, p) => s + p.importe, 0);
    return { f, cuota, pagos, cobro, cobradoMes };
  });

  const esCobro = (d: (typeof datos)[number]) => d.cobro.estado === "pendiente" || d.cobro.estado === "vencido";
  const esMeso = (d: (typeof datos)[number]) => !!d.f.meso && d.f.meso.semana >= d.f.meso.total - 1 && !d.f.preparado;
  const esNoApunta = (d: (typeof datos)[number]) => d.f.diasSinEntrenar === null || d.f.diasSinEntrenar >= 5;
  const esDieta = (d: (typeof datos)[number]) =>
    (!!d.f.dieta && d.f.dieta.dias >= 28) || d.f.peso?.etiqueta === "estancado" || d.f.peso?.tono === "mal";

  const FILTROS: { clave: Filtro; t: string; n: number }[] = [
    { clave: "todos", t: "Todos", n: datos.length },
    { clave: "cobros", t: "Cobros pendientes", n: datos.filter(esCobro).length },
    { clave: "mesos", t: "Mesos por preparar", n: datos.filter(esMeso).length },
    { clave: "no-apuntan", t: "No apuntan", n: datos.filter(esNoApunta).length },
    { clave: "dieta", t: "Dieta por revisar", n: datos.filter(esDieta).length },
  ];
  const visibles = datos.filter((d) =>
    filtro === "cobros" ? esCobro(d) : filtro === "mesos" ? esMeso(d) : filtro === "no-apuntan" ? esNoApunta(d) : filtro === "dieta" ? esDieta(d) : true
  );

  /* Totales del mes: lo que toca cobrar (renuevan este mes), lo que ha
   * entrado (cobros apuntados con fecha de este mes) y lo que falta */
  const conRenovacion = visibles.filter((d) => d.cobro.fecha);
  const aCobrar = conRenovacion.reduce((s, d) => s + (d.cuota ?? 0), 0);
  const cobrado = visibles.reduce((s, d) => s + d.cobradoMes, 0);
  const pendiente = conRenovacion.filter(esCobro).reduce((s, d) => s + (d.cuota ?? 0), 0);
  const sinCuota = conRenovacion.filter((d) => d.cuota === null).length;

  async function guardarCuota(id: string, texto: string) {
    const valor = Number(texto.replace(/[€\s]/g, "").replace(",", "."));
    setEditandoCuota(null);
    if (!texto.trim() || !Number.isFinite(valor) || valor <= 0) return;
    setError("");
    const antes = cuotas[id];
    setCuotas({ ...cuotas, [id]: valor });
    const { error } = await crearClienteNavegador().from("profiles").update({ cuota_importe: valor }).eq("id", id);
    if (error) {
      setCuotas((c) => {
        const n = { ...c };
        if (antes === undefined) delete n[id];
        else n[id] = antes;
        return n;
      });
      setError(
        /cuota_importe/.test(error.message)
          ? "Para guardar la cuota falta aplicar la migración «cuota_cliente» en la base de datos."
          : "No se pudo guardar la cuota. Inténtalo de nuevo."
      );
    }
  }

  async function apuntarCobro(id: string, importe: number) {
    setGuardando(true);
    setError("");
    const pago = { fecha: hoyISO, importe };
    const { error } = await crearClienteNavegador().from("pagos").insert({ cliente_id: id, ...pago });
    setGuardando(false);
    setCobrando(null);
    if (error) {
      setError("No se pudo apuntar el cobro. Inténtalo de nuevo.");
      return;
    }
    setCobrados({ ...cobrados, [id]: pago });
    router.refresh();
  }

  return (
    /* Sale del ancho del panel (760 px) para ocupar la pantalla */
    <div className="lg:w-[min(1240px,calc(100vw-48px))] lg:relative lg:left-1/2 lg:-translate-x-1/2">
      <Link href="/clientes" className="text-atenuado text-[13.5px] inline-flex items-center gap-1 mb-2">
        <ArrowLeft size={14} /> Clientes
      </Link>
      <div className="flex flex-wrap justify-between items-end gap-3 mb-3">
        <div>
          <h1 className="h1">Clientes · {nombreMes(mes).toLowerCase()}</h1>
          <div className="sub !mb-0">
            Todo en una tabla, como tu hoja de INGRESOS / CLIENTES. Toca la cuota para cambiarla o «No» para apuntar el cobro.
          </div>
        </div>
        <div className="flex gap-1 bg-campo border border-borde rounded-[10px] p-1" role="tablist" aria-label="Mes">
          {meses.map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={m === mes}
              className={`px-3 py-1.5 rounded-[8px] text-[13px] font-semibold ${m === mes ? "bg-borde-2 text-white" : "text-atenuado"}`}
              onClick={() => setMes(m)}
            >
              {nombreMes(m)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        {FILTROS.map((x) => (
          <button key={x.clave} className={`chip ${filtro === x.clave ? "chip-activo" : ""}`} onClick={() => setFiltro(x.clave)}>
            {x.t} <span className="opacity-70 tabular-nums">{x.n}</span>
          </button>
        ))}
        {nPausados > 0 && (
          <span className="text-atenuado text-[12.5px] self-center ml-1">
            Sin los {nPausados} pausados y bajas: no cuentan
          </span>
        )}
      </div>

      {error && <div className="tarjeta !py-2.5 !mb-3 text-aviso text-[13.5px]">{error}</div>}

      <div className="overflow-x-auto rounded-[14px] border border-borde mb-6">
        <table className="w-full min-w-[1080px] border-collapse text-[13.5px]">
          <thead>
            <tr className="bg-campo text-atenuado text-[11px] font-bold uppercase tracking-wide text-left">
              {["Cliente", "Cuota", "Próx. pago", "Pagado", "Entreno", "Dieta", "Peso", "Últ. entreno", "Notas"].map((h) => (
                <th key={h} scope="col" className="px-3 py-2.5 border-b border-borde font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map(({ f, cuota, cobro }) => (
              <tr key={f.id} className="border-b border-borde last:border-0 align-middle">
                <th scope="row" className="px-3 py-2.5 text-left font-semibold">
                  <Link href={`/clientes/${f.id}`} className="hover:underline">
                    {f.nombre}
                  </Link>
                </th>
                <td className="px-3 py-1.5 tabular-nums">
                  {editandoCuota === f.id ? (
                    <input
                      autoFocus
                      inputMode="decimal"
                      aria-label={`Cuota de ${f.nombre}`}
                      defaultValue={cuota ?? ""}
                      className="input !mb-0 !py-1 !px-2 !h-8 w-[90px]"
                      onBlur={(e) => guardarCuota(f.id, e.currentTarget.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                        if (e.key === "Escape") setEditandoCuota(null);
                      }}
                    />
                  ) : (
                    <button
                      className="text-left hover:underline decoration-dotted"
                      onClick={() => setEditandoCuota(f.id)}
                      title={cuotas[f.id] || f.cuotaGuardada ? "Cuota guardada" : cuota ? "Del último cobro: toca para fijarla" : "Pon su cuota"}
                    >
                      {f.plan ? f.plan.charAt(0).toUpperCase() + f.plan.slice(1) : "Sin plan"} ·{" "}
                      {cuota ? euros(cuota) : <span className="text-atenuado">poner €</span>}
                    </button>
                  )}
                </td>
                <td className="px-3 py-2.5 tabular-nums">{cobro.fecha ? ddmm(cobro.fecha) : <span className="text-atenuado">—</span>}</td>
                <td className="px-3 py-1.5">
                  {cobro.estado === "pagado" ? (
                    <span className="text-[12px] font-bold px-2 py-0.5 rounded-[6px] bg-verde/15 text-verde">Sí</span>
                  ) : cobro.estado === null ? (
                    <span className="text-atenuado">—</span>
                  ) : cobrando === f.id ? (
                    cuota ? (
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <button
                          className="text-[12px] font-bold px-2 py-1 rounded-[6px] bg-verde text-black disabled:opacity-60"
                          disabled={guardando}
                          onClick={() => apuntarCobro(f.id, cuota)}
                        >
                          Apuntar {euros(cuota)} hoy
                        </button>
                        <button className="text-atenuado text-[12px]" onClick={() => setCobrando(null)}>
                          Cancelar
                        </button>
                      </span>
                    ) : (
                      <span className="text-atenuado text-[12px]">Pon antes su cuota</span>
                    )
                  ) : (
                    <button
                      onClick={() => setCobrando(f.id)}
                      className={`text-[12px] font-bold px-2 py-0.5 rounded-[6px] ${
                        cobro.estado === "vencido" ? "bg-aviso/15 text-aviso" : "bg-campo border border-borde-2 text-texto-2"
                      }`}
                      title="Apuntar el cobro"
                    >
                      {cobro.estado === "vencido" ? "Vencido" : "No"}
                    </button>
                  )}
                </td>
                <td className="px-3 py-2.5 tabular-nums whitespace-nowrap">
                  {f.meso ? (
                    <>
                      Meso {dos(f.meso.n)} · S{f.meso.semana}/{f.meso.total}
                      {f.preparado && <span className="block text-atenuado text-[11.5px]">siguiente preparado</span>}
                    </>
                  ) : (
                    <span className="text-atenuado">Sin meso</span>
                  )}
                </td>
                <td className="px-3 py-2.5 tabular-nums">
                  {f.dieta ? (
                    <>
                      {f.dieta.num ? `Dieta_${dos(f.dieta.num)}` : "Dieta"}
                      <span className={`block text-[11.5px] ${f.dieta.dias >= 28 ? "text-aviso" : "text-atenuado"}`}>
                        hace {Math.max(1, Math.round(f.dieta.dias / 7))} sem.
                      </span>
                    </>
                  ) : (
                    <span className="text-atenuado">Sin dieta</span>
                  )}
                </td>
                <td className="px-3 py-2.5 tabular-nums">
                  {f.peso ? (
                    <>
                      {f.peso.media !== null ? kg(f.peso.media) : "—"}
                      <span
                        className={`block text-[11.5px] ${
                          f.peso.tono === "bien" ? "text-verde" : f.peso.tono === "mal" ? "text-aviso" : "text-atenuado"
                        }`}
                      >
                        {f.peso.etiqueta}
                      </span>
                    </>
                  ) : (
                    <span className="text-atenuado">sin pesajes</span>
                  )}
                </td>
                <td
                  className={`px-3 py-2.5 whitespace-nowrap ${
                    f.diasSinEntrenar === null || f.diasSinEntrenar >= 7 ? "text-aviso" : ""
                  }`}
                >
                  {f.diasSinEntrenar === null
                    ? "nunca"
                    : f.diasSinEntrenar === 0
                      ? "hoy"
                      : f.diasSinEntrenar === 1
                        ? "ayer"
                        : `hace ${f.diasSinEntrenar} d`}
                </td>
                <td className="px-3 py-2.5 text-texto-2 max-w-[220px]">
                  {f.nota ? (
                    <Link href={`/clientes/${f.id}`} className="line-clamp-2 break-words hover:underline" title={f.nota}>
                      {f.nota}
                    </Link>
                  ) : null}
                </td>
              </tr>
            ))}
            {visibles.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-atenuado">
                  Nadie en este filtro.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="bg-campo font-bold tabular-nums">
              <th scope="row" className="px-3 py-2.5 text-left">
                {visibles.length} de {datos.length}
              </th>
              <td className="px-3 py-2.5" title="Lo que toca cobrar: renuevan este mes">
                {euros(aCobrar)}
                <span className="block text-atenuado text-[11px] font-medium">
                  a cobrar{sinCuota ? ` · ${sinCuota} sin cuota` : ""}
                </span>
              </td>
              <td />
              <td className="px-3 py-2.5 text-verde" title="Cobros apuntados con fecha de este mes">
                {euros(cobrado)}
                <span className="block text-atenuado text-[11px] font-medium">cobrado</span>
              </td>
              <td colSpan={4} />
              <td className="px-3 py-2.5 text-atenuado font-medium">{euros(pendiente)} pendiente</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
