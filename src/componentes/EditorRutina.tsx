"use client";

import { avisarCambio } from "@/lib/avisos";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, BookmarkPlus, CalendarRange, Check, GripVertical, Play, AlertCircle, Sparkles, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { guardarEjerciciosDia } from "@/lib/guardarEjerciciosDia";
import {
  aRutinaUI,
  SELECT_RUTINA_COMPLETA,
  type FilaRutina,
} from "@/lib/rutinas";
import EditorDia from "./EditorDia";
import type { DiaUI, Ejercicio, RutinaUI } from "@/lib/tipos";
import { nombreIntervalos, type ConIntervalos } from "@/lib/intervalos";
import AsignarPlantilla, { type PlantillaResumen } from "@/componentes/AsignarPlantilla";
import HojaDuplicarSemana from "@/componentes/HojaDuplicarSemana";
import HojaDuplicarDia from "@/componentes/HojaDuplicarDia";
import HojaGuardarPlantilla from "@/componentes/HojaGuardarPlantilla";

/**
 * Editor de rutina: semanas (microciclos) duplicables, lista de días,
 * panel de volumen por músculo y editor de día estilo Hevy.
 * Se usa tanto en la ficha del cliente como en las plantillas.
 */
/** Un mesociclo: toda rutina tiene como mínimo estas semanas */
const MIN_SEMANAS = 12;

export default function EditorRutina({
  rutina,
  plantillas,
  clienteId,
  nombreCliente,
  biblioteca,
  ejerciciosExcluidos,
  alEditarDia,
}: {
  rutina: RutinaUI | null;
  /** Plantillas de rutina, para aplicar una sin salir de la ficha. */
  plantillas?: PlantillaResumen[];
  clienteId?: string | null; // null => plantilla
  nombreCliente?: string;
  biblioteca: Ejercicio[];
  ejerciciosExcluidos?: string[]; // ejercicios que el cliente evita (lesión…)
  alEditarDia?: (editando: boolean) => void;
}) {
  const router = useRouter();
  const [dias, setDias] = useState<DiaUI[]>(rutina?.dias ?? []);
  const [semanaActual, setSemanaActual] = useState(rutina?.semana_actual ?? 1);
  const [semanaVista, setSemanaVista] = useState(rutina?.semana_actual ?? 1);
  const [indiceAbierto, setIndiceAbierto] = useState<number | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [mostrarIgualar, setMostrarIgualar] = useState(false);
  const [mostrarDuplicar, setMostrarDuplicar] = useState(false);
  const [duplicandoDia, setDuplicandoDia] = useState<DiaUI | null>(null);
  const [guardandoPlantilla, setGuardandoPlantilla] = useState(false);
  const [plantillaGuardada, setPlantillaGuardada] = useState("");
  /* Cambiar el orden de los días: se toca uno y luego aquel con el que
   * se intercambia. */
  const [ordenando, setOrdenando] = useState(false);
  const [elegido, setElegido] = useState<DiaUI | null>(null);
  const [ultimoCambio, setUltimoCambio] = useState<{
    ordenA: number;
    ordenB: number;
    nombreA: string;
    nombreB: string;
  } | null>(null);

  /* Semanas: como mínimo de la 1 a la 12 (un mesociclo) */
  const semanas = useMemo(() => {
    const set = new Set<number>([semanaActual]);
    for (let s = 1; s <= MIN_SEMANAS; s++) set.add(s);
    for (const d of dias) set.add(d.semana);
    return [...set].sort((a, b) => a - b);
  }, [dias, semanaActual]);

  const diasSemana = useMemo(
    () => dias.filter((d) => d.semana === semanaVista),
    [dias, semanaVista]
  );

  /* Volumen por grupo muscular de la semana en vista (series efectivas) */
  const volumen = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const d of diasSemana) {
      for (const e of d.ejercicios) {
        const efectivas = e.series.filter((s) => s.tipo !== "calentamiento").length;
        if (efectivas > 0) {
          mapa.set(e.grupo_muscular, (mapa.get(e.grupo_muscular) ?? 0) + efectivas);
        }
      }
    }
    return [...mapa.entries()].sort((a, b) => b[1] - a[1]);
  }, [diasSemana]);
  const maxVolumen = volumen.length > 0 ? volumen[0][1] : 1;

  function abrirDia(indice: number | null) {
    setIndiceAbierto(indice);
    alEditarDia?.(indice !== null);
  }

  /* --- Recargar la rutina desde la base de datos (tras duplicar) --- */
  async function recargarDias() {
    if (!rutina) return;
    const supabase = crearClienteNavegador();
    const { data } = await supabase
      .from("rutinas")
      .select(SELECT_RUTINA_COMPLETA)
      .eq("id", rutina.id)
      .maybeSingle();
    if (data) {
      const ui = aRutinaUI(data as unknown as FilaRutina);
      setDias(ui.dias);
      setSemanaActual(ui.semana_actual);
      return ui;
    }
    return null;
  }

  /* --- Mínimo 12 semanas: lo que falta se rellena solo ---
   * 1. Las semanas sin ningún día se copian de la semana con días más
   *    cercana por debajo (la 1 en una rutina nueva; la última en una
   *    rutina que se amplía), con sus cargas.
   * 2. Un día nuevo, al cerrarlo, pasa a las semanas siguientes que no
   *    tienen día en esa posición.
   * Nunca se pisa nada: solo se rellenan huecos. Un día borrado a
   * propósito en una semana (una descarga, por ejemplo) no vuelve. */
  const diasNuevos = useRef<Set<string>>(new Set());
  const rellenando = useRef(false);
  const [avisoSemanas, setAvisoSemanas] = useState("");

  async function rellenarSemanas(actuales: DiaUI[], diaCerrado?: DiaUI) {
    if (!rutina || rellenando.current) return;
    const conDias = [...new Set(actuales.map((d) => d.semana))].sort((a, b) => a - b);
    if (conDias.length === 0) return;
    const total = Math.max(MIN_SEMANAS, ...conDias);
    const supabase = crearClienteNavegador();
    rellenando.current = true;
    let cambio = false;
    const rellenadas: { origen: number; semanas: number[] }[] = [];
    try {
      const porOrigen = new Map<number, number[]>();
      for (let s = 1; s <= total; s++) {
        if (conDias.includes(s)) continue;
        const abajo = conDias.filter((c) => c < s);
        const origen = abajo.length > 0 ? abajo[abajo.length - 1] : conDias[0];
        porOrigen.set(origen, [...(porOrigen.get(origen) ?? []), s]);
      }
      for (const [origen, lista] of porOrigen) {
        const { error: e } = await supabase.rpc("sincronizar_semana", {
          p_rutina: rutina.id,
          p_semana_origen: origen,
          p_semanas: lista,
          p_incluir_cargas: true,
        });
        if (!e) {
          cambio = true;
          rellenadas.push({ origen, semanas: lista });
        }
      }
      if (diaCerrado && diasNuevos.current.has(diaCerrado.id)) {
        diasNuevos.current.delete(diaCerrado.id);
        const destino = conDias.filter(
          (s) => s > diaCerrado.semana && !actuales.some((d) => d.semana === s && d.orden === diaCerrado.orden)
        );
        if (destino.length > 0) {
          const { error: e } = await supabase.rpc("copiar_dia_a_semanas", {
            p_dia: diaCerrado.id,
            p_semanas: destino,
            p_incluir_cargas: true,
          });
          if (!e) cambio = true;
        }
      }
    } finally {
      rellenando.current = false;
    }
    if (!cambio) return;
    await recargarDias();
    /* Lo de alrededor (el aviso de mesociclo, la ficha) cuenta las semanas nuevas */
    router.refresh();
    if (rellenadas.length > 0) {
      const todas = rellenadas.flatMap((r) => r.semanas).sort((a, b) => a - b);
      const origenes = [...new Set(rellenadas.map((r) => r.origen))];
      const tramo = todas.length === 1 ? `La semana ${todas[0]}` : `Las semanas ${todas[0]} a ${todas[todas.length - 1]}`;
      setAvisoSemanas(
        `${tramo} ${todas.length === 1 ? "se ha rellenado" : "se han rellenado"} con la semana ${origenes.join(" y ")}. Lo que guardes en un día pasa también a las semanas siguientes.`
      );
    }
  }

  /* Al abrir una rutina con días y menos de 12 semanas, se amplía */
  useEffect(() => {
    if (rutina && (rutina.dias ?? []).length > 0) void rellenarSemanas(rutina.dias);
    // Solo al abrir cada rutina
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rutina?.id]);

  /* --- Crear la rutina del cliente si aún no existe --- */
  async function crearRutina() {
    if (!clienteId) return;
    setCargando(true);
    const supabase = crearClienteNavegador();
    const { error } = await supabase.from("rutinas").insert({
      cliente_id: clienteId,
      nombre: nombreCliente ? `Rutina de ${nombreCliente.split(" ")[0]}` : "Rutina",
      activa: true,
    });
    setCargando(false);
    if (error) {
      setError("No se pudo crear la rutina. Inténtalo de nuevo.");
      return;
    }
    router.refresh();
  }

  /* --- Semanas --- */
  async function activarSemana() {
    if (!rutina || !clienteId) return;
    setCargando(true);
    const supabase = crearClienteNavegador();
    const { error } = await supabase
      .from("rutinas")
      .update({ semana_actual: semanaVista })
      .eq("id", rutina.id);
    setCargando(false);
    if (error) {
      setError("No se pudo activar la semana.");
      return;
    }
    setSemanaActual(semanaVista);
  }

  /* --- Días --- */
  async function anadirDia() {
    if (!rutina) return;
    setCargando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const { data, error } = await supabase
      .from("rutina_dias")
      .insert({
        rutina_id: rutina.id,
        orden: diasSemana.length,
        nombre: `Día ${diasSemana.length + 1}`,
        semana: semanaVista,
      })
      .select("id, orden, nombre, semana")
      .single();
    setCargando(false);
    if (error || !data) {
      setError("No se pudo crear el día. Inténtalo de nuevo.");
      return;
    }
    const nuevo: DiaUI = { ...data, ejercicios: [] };
    diasNuevos.current.add(nuevo.id);
    setDias((d) => [...d, nuevo]);
    abrirDia(dias.length); // índice dentro de `dias` (se añade al final)
  }

  /**
   * Intercambia dos posiciones de día en TODAS las semanas.
   *
   * Los días de semanas distintas se emparejan por su posición (así
   * funcionan "Igualar las demás", borrar en todas las semanas y el
   * próximo entreno del cliente): cambiar el orden solo en una semana
   * dejaría "el día 1" de la semana 2 emparejado con otro distinto en la
   * semana 3. Las sesiones ya hechas no se tocan: van con el id del día,
   * no con su posición.
   *
   * No hay restricción de orden único en la tabla, así que bastan dos
   * actualizaciones; si falla la segunda se deshace la primera para no
   * dejar dos días con la misma posición.
   */
  async function intercambiarOrdenes(ordenA: number, ordenB: number) {
    const supabase = crearClienteNavegador();
    const idsA = dias.filter((d) => d.orden === ordenA).map((d) => d.id);
    const idsB = dias.filter((d) => d.orden === ordenB).map((d) => d.id);
    const primero = await supabase.from("rutina_dias").update({ orden: ordenB }).in("id", idsA);
    if (primero.error) return false;
    const segundo = await supabase.from("rutina_dias").update({ orden: ordenA }).in("id", idsB);
    if (segundo.error) {
      await supabase.from("rutina_dias").update({ orden: ordenA }).in("id", idsA);
      return false;
    }
    return true;
  }

  async function tocarParaOrdenar(dia: DiaUI) {
    if (!elegido) {
      setElegido(dia);
      return;
    }
    if (elegido.id === dia.id) {
      setElegido(null);
      return;
    }
    setCargando(true);
    setError("");
    const ok = await intercambiarOrdenes(elegido.orden, dia.orden);
    if (!ok) {
      setCargando(false);
      setError("No se pudo cambiar el orden. Inténtalo de nuevo.");
      return;
    }
    await recargarDias();
    setUltimoCambio({
      ordenA: elegido.orden,
      ordenB: dia.orden,
      nombreA: elegido.nombre,
      nombreB: dia.nombre,
    });
    setElegido(null);
    setOrdenando(false);
    setCargando(false);
  }

  async function deshacerCambio() {
    if (!ultimoCambio) return;
    setCargando(true);
    setError("");
    const ok = await intercambiarOrdenes(ultimoCambio.ordenA, ultimoCambio.ordenB);
    if (ok) await recargarDias();
    else setError("No se pudo deshacer. Inténtalo de nuevo.");
    setUltimoCambio(null);
    setCargando(false);
  }

  function salirDeOrdenar() {
    setOrdenando(false);
    setElegido(null);
  }

  async function eliminarDia(dia: DiaUI) {
    if (!confirm(`¿Eliminar «${dia.nombre}» y todos sus ejercicios?`)) return;

    /* El mismo día en las otras semanas: se empareja por posición, igual
     * que al copiar. No se borra solo —sería la única edición que se
     * propaga sin pedir permiso, y sin deshacer— pero preguntarlo aquí
     * ahorra repetir el borrado semana por semana. */
    const gemelos = dias.filter((d) => d.semana !== dia.semana && d.orden === dia.orden);
    let ids = [dia.id];
    if (gemelos.length > 0) {
      const donde = gemelos
        .map((d) => `semana ${d.semana}`)
        .join(", ");
      if (
        confirm(
          `Ese día también existe en ${donde}.\n\n` +
            "¿Lo borro también ahí? Se irían con sus ejercicios y sus cargas.\n\n" +
            "Aceptar = borrar en todas · Cancelar = solo en esta semana"
        )
      ) {
        ids = [dia.id, ...gemelos.map((d) => d.id)];
      }
    }

    const supabase = crearClienteNavegador();
    const { error } = await supabase.from("rutina_dias").delete().in("id", ids);
    if (error) {
      setError("No se pudo eliminar el día.");
      return;
    }
    setDias((d) => d.filter((x) => !ids.includes(x.id)));
    abrirDia(null);
  }

  /**
   * Guardar un día: actualiza el nombre, sus ejercicios y sus series
   * (los campos flexibles se descomponen en guardarEjerciciosDia).
   */
  /* Hasta dónde llega lo que se guarda en un día: por defecto esa
   * semana y las siguientes (como el Excel); «solo esta semana» para un
   * ajuste puntual (una semana de viaje, una molestia pasajera). */
  const [alcance, setAlcance] = useState<"siguientes" | "solo">("siguientes");

  async function guardarDia(indice: number, dia: DiaUI): Promise<boolean> {
    setCargando(true);
    setError("");
    const supabase = crearClienteNavegador();

    const { error: e1 } = await supabase
      .from("rutina_dias")
      .update({ nombre: dia.nombre, opcional: !!dia.opcional })
      .eq("id", dia.id);
    /* "Opcional" vale para ese día en todas las semanas (misma posición) */
    if (!e1 && rutina && !!dia.opcional !== !!dias[indice]?.opcional) {
      await supabase
        .from("rutina_dias")
        .update({ opcional: !!dia.opcional })
        .eq("rutina_id", rutina.id)
        .eq("orden", dia.orden);
    }

    /* Tabata / circuito: igual que «opcional», vale para ese día en
     * todas las semanas (y los días nuevos en esa posición lo heredan) */
    const intervalos = (dia as DiaUI & ConIntervalos).intervalos ?? null;
    const cambioIntervalos =
      JSON.stringify(intervalos) !== JSON.stringify((dias[indice] as (DiaUI & ConIntervalos) | undefined)?.intervalos ?? null);
    let e4 = null;
    if (!e1 && rutina && cambioIntervalos) {
      ({ error: e4 } = await supabase
        .from("rutina_dias")
        .update({ intervalos })
        .eq("rutina_id", rutina.id)
        .eq("orden", dia.orden));
    }

    /* Actualiza los ejercicios que ya estaban en vez de borrarlos: así
     * lo que el cliente apuntó no pierde su ejercicio (ver la función) */
    const fallo = !!e1 || !!e4 || !(await guardarEjerciciosDia(supabase, dia));

    setCargando(false);
    if (fallo) {
      setError("No se pudo guardar el día. Revisa la conexión e inténtalo de nuevo.");
      return false;
    }
    /* El opcional se ve ya en todas las semanas, sin recargar */
    setDias((d) =>
      d.map((x, i) =>
        i === indice ? dia : x.orden === dia.orden ? { ...x, opcional: !!dia.opcional, intervalos } : x
      )
    );

    /* Como en el Excel de Liviu, la pauta es la misma todo el mesociclo:
     * lo que se guarda en un día pasa a ese mismo día de las semanas
     * SIGUIENTES (las anteriores no se tocan: ya se entrenaron). Antes
     * cada semana era una copia aparte y, al avanzar el cliente, se
     * encontraba días vacíos o viejos (Daniela, 1-dic-2026). */
    const posteriores = alcance === "solo" ? [] : semanas.filter((s) => s > dia.semana);
    if (rutina && posteriores.length > 0) {
      const { error: e2 } = await supabase.rpc("copiar_dia_a_semanas", {
        p_dia: dia.id,
        p_semanas: posteriores,
        p_incluir_cargas: true,
      });
      if (e2) {
        setError(`Guardado en la semana ${dia.semana}, pero no se pudo pasar a las siguientes. Usa «Igualar».`);
      } else {
        await recargarDias();
        setAvisoSemanas(
          posteriores.length === 1
            ? `También guardado en la semana ${posteriores[0]}.`
            : `También guardado en las semanas ${posteriores[0]} a ${posteriores[posteriores.length - 1]}.`
        );
      }
    }
    if (clienteId) avisarCambio(clienteId, "rutina");
    return true;
  }

  /* --- Sin rutina todavía --- */
  if (!rutina) {
    return (
      <section className="tarjeta">
        <div className="text-atenuado text-[13.5px] mb-3">
          Sin rutina asignada todavía.
        </div>
        {clienteId && plantillas && (
          <AsignarPlantilla tipo="rutina" plantillas={plantillas} clienteId={clienteId} />
        )}
        {error && <div className="text-peligro text-[13.5px] mb-3 flex items-start gap-1.5"><AlertCircle size={14} className="shrink-0 mt-[3px]" /><span className="min-w-0">{error}</span></div>}
        <button className="ghost w-full" onClick={crearRutina} disabled={cargando}>
          {cargando ? "Creando…" : "+ Crear rutina desde cero"}
        </button>
      </section>
    );
  }

  /* --- Editor de un día abierto --- */
  if (indiceAbierto !== null && dias[indiceAbierto]) {
    const semanaDia = dias[indiceAbierto].semana;
    const despues = semanas.filter((x) => x > semanaDia);
    return (
      <>
      {despues.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap mb-3 text-[12.5px]">
          <span className="text-atenuado">Al guardar, cambia:</span>
          <button
            className={alcance === "siguientes" ? "chip chip-activo" : "chip"}
            onClick={() => setAlcance("siguientes")}
          >
            Semana {semanaDia} y siguientes ({despues.length === 1 ? `S${despues[0]}` : `S${despues[0]}–S${despues[despues.length - 1]}`})
          </button>
          <button className={alcance === "solo" ? "chip chip-activo" : "chip"} onClick={() => setAlcance("solo")}>
            Solo la semana {semanaDia}
          </button>
          <span className="text-atenuado basis-full">Las semanas anteriores a la {semanaDia} no se tocan: ya están entrenadas.</span>
        </div>
      )}
      <EditorDia
        dia={dias[indiceAbierto]}
        biblioteca={biblioteca}
        ejerciciosExcluidos={ejerciciosExcluidos}
        guardando={cargando}
        error={error}
        semanas={semanas}
        onGuardar={(d) => guardarDia(indiceAbierto, d)}
        onVolver={() => {
          const cerrado = dias[indiceAbierto];
          abrirDia(null);
          void rellenarSemanas(dias, cerrado);
        }}
        onEliminar={() => eliminarDia(dias[indiceAbierto])}
        onCopiado={() => {
          recargarDias();
          abrirDia(null);
        }}
        onDuplicar={rutina ? () => setDuplicandoDia(dias[indiceAbierto]) : undefined}
      />
      {duplicandoDia && rutina && (
        <HojaDuplicarDia
          rutinaId={rutina.id}
          dia={duplicandoDia}
          dias={dias}
          onCerrar={() => setDuplicandoDia(null)}
          onHecho={async (aviso) => {
            const semana = duplicandoDia.semana;
            setDuplicandoDia(null);
            await recargarDias();
            abrirDia(null);
            setSemanaVista(semana);
            setError(aviso ?? "");
          }}
        />
      )}
      </>
    );
  }

  /* --- Vista de semanas + días --- */
  return (
    <>
      {avisoSemanas && (
        <div className="banner banner-accion mb-3 !items-start">
          <CalendarRange size={15} className="shrink-0 mt-0.5" />
          <span className="min-w-0 flex-1 leading-snug">{avisoSemanas}</span>
          <button className="shrink-0 cursor-pointer" onClick={() => setAvisoSemanas("")} aria-label="Cerrar aviso">
            <X size={15} />
          </button>
        </div>
      )}

      {/* Selector de semanas (microciclos) */}
      {/* Semanas arriba, acciones debajo, y nada deslizándose: en una
        * sola fila que se deslizaba, "Duplicar" salía cortado y "Igualar
        * las demás" quedaba fuera de la pantalla del móvil sin que nada
        * indicara que existía. */}
      <div className="flex flex-wrap gap-1.5 mb-2">
        {semanas.map((s) => (
          <button
            key={s}
            className={semanaVista === s ? "chip chip-activo" : "chip"}
            onClick={() => {
              setSemanaVista(s);
              setError("");
              // Un día elegido de otra semana ya no está en pantalla
              setElegido(null);
            }}
          >
            Semana {s}
            {clienteId && s === semanaActual ? " ●" : ""}
          </button>
        ))}
      </div>
      {/* Tres acciones cortas en una fila. Mientras se ordena se ocultan:
        * la pantalla solo pide una cosa, tocar días. */}
      {!ordenando && (
        <div className="flex gap-2 mb-3">
          <button
            className="tab !text-[12.5px] !px-1 !text-acento !border-acento/40"
            onClick={() => {
              setError("");
              setMostrarDuplicar(true);
            }}
            disabled={cargando}
            title={`Copia la semana ${semanaVista} como semana nueva`}
          >
            ⧉ Duplicar
          </button>
          {semanas.length > 1 && (
            <button
              className="tab !text-[12.5px] !px-1 !text-acento !border-acento/40"
              onClick={() => setMostrarIgualar(true)}
              disabled={cargando}
              title="Deja las demás semanas igual que esta"
            >
              ⇄ Igualar
            </button>
          )}
          {diasSemana.length > 1 && (
            <button
              className="tab !text-[12.5px] !px-1 !text-acento !border-acento/40 flex items-center justify-center gap-1"
              onClick={() => {
                setOrdenando(true);
                setElegido(null);
                setUltimoCambio(null);
                setError("");
              }}
              disabled={cargando}
              title="Cambia el orden de los días"
            >
              <GripVertical size={13} /> Ordenar
            </button>
          )}
        </div>
      )}

      {ordenando && (
        <div className="superficie px-4 py-3 mb-3 flex items-center gap-3 !border-acento/40">
          <ArrowLeftRight size={18} className="text-acento shrink-0" />
          <div className="flex-1 min-w-0 text-[13px] leading-snug">
            {elegido ? (
              <>
                <b>{elegido.nombre}</b> elegido. Ahora toca el día con el que quieres
                cambiarlo.
              </>
            ) : (
              "Toca el día que quieres mover."
            )}
          </div>
          <button className="ghost shrink-0" onClick={salirDeOrdenar} disabled={cargando}>
            Cancelar
          </button>
        </div>
      )}

      {ultimoCambio && !ordenando && (
        <div className="banner banner-accion mb-3 items-center">
          <Check size={15} className="shrink-0" />
          <span className="flex-1 min-w-0">
            <b>{ultimoCambio.nombreA}</b> y <b>{ultimoCambio.nombreB}</b> intercambiados
            {semanas.length > 1 ? ` en las ${semanas.length} semanas` : ""}.
          </span>
          <button
            className="underline underline-offset-2 shrink-0 font-semibold cursor-pointer"
            onClick={deshacerCambio}
            disabled={cargando}
          >
            Deshacer
          </button>
        </div>
      )}

      {mostrarDuplicar && rutina && (
        <HojaDuplicarSemana
          rutinaId={rutina.id}
          semanaOrigen={semanaVista}
          semanaNueva={Math.max(...semanas) + 1}
          diasOrigen={diasSemana}
          nombreCliente={clienteId ? nombreCliente : undefined}
          onCerrar={() => setMostrarDuplicar(false)}
          onHecho={async (nueva, aviso) => {
            setMostrarDuplicar(false);
            await recargarDias();
            setSemanaVista(nueva);
            setError(aviso ?? "");
          }}
        />
      )}

      {mostrarIgualar && rutina && (
        <HojaIgualarSemanas
          rutinaId={rutina.id}
          semanaOrigen={semanaVista}
          dias={dias}
          semanas={semanas}
          onCerrar={() => setMostrarIgualar(false)}
          onHecho={() => {
            setMostrarIgualar(false);
            recargarDias();
          }}
        />
      )}

      {/* Semana activa para el cliente */}
      {clienteId && semanaVista !== semanaActual && (
        <button
          className="w-full bg-transparent border border-dashed border-acento/40 text-acento rounded-[10px] py-2.5 text-[13px] cursor-pointer mb-3"
          onClick={activarSemana}
          disabled={cargando}
        >
          Hacer de la semana {semanaVista} la semana activa del cliente
        </button>
      )}

      {diasSemana.length === 0 && (
        <section className="tarjeta">
          <div className="text-atenuado text-[13.5px]">
            La semana {semanaVista} no tiene días todavía. Crea el primero o
            duplica otra semana.
          </div>
        </section>
      )}

      {diasSemana.map((dia, posicion) => {
        const indiceGlobal = dias.findIndex((d) => d.id === dia.id);
        const efectivas = dia.ejercicios.reduce(
          (a, e) => a + e.series.filter((s) => s.tipo !== "calentamiento").length,
          0
        );
        const esElegido = ordenando && elegido?.id === dia.id;
        const recienMovido =
          !ordenando &&
          ultimoCambio !== null &&
          (dia.orden === ultimoCambio.ordenA || dia.orden === ultimoCambio.ordenB);
        /* El número de sesión, siempre a la vista: es el orden en que el
         * cliente los va a hacer y lo que cambia "Ordenar". */
        const numero = (
          <span
            className={`w-8 h-8 rounded-full flex items-center justify-center text-[13px] font-bold shrink-0 border ${
              esElegido || recienMovido
                ? "bg-acento text-fondo border-acento"
                : "bg-campo text-texto-2 border-borde-2"
            }`}
          >
            {posicion + 1}
          </span>
        );

        if (ordenando) {
          return (
            <button
              key={dia.id}
              className={`tarjeta !mb-2.5 w-full text-left flex items-center gap-3 anim-pulsable ${
                esElegido ? "!border-acento !bg-acento/[0.08]" : ""
              }`}
              onClick={() => tocarParaOrdenar(dia)}
              disabled={cargando}
            >
              {numero}
              <div className="flex-1 min-w-0">
                <div className="font-bold text-[15.5px] leading-tight break-words">{dia.nombre}</div>
                <div className="text-atenuado text-[12.5px]">
                  {dia.ejercicios.length} ejercicios · {efectivas} series efectivas
                </div>
              </div>
              {esElegido ? (
                <span className="text-acento text-[12.5px] font-semibold shrink-0">Elegido</span>
              ) : elegido ? (
                <span className="tab !flex-none !px-3 !py-2 !text-[12.5px] shrink-0 flex items-center gap-1 !text-acento !border-acento/40">
                  <ArrowLeftRight size={13} /> Cambiar
                </span>
              ) : (
                <GripVertical size={16} className="text-atenuado shrink-0" />
              )}
            </button>
          );
        }

        return (
          <div
            key={dia.id}
            className={`tarjeta !mb-2.5 flex items-center gap-3 ${recienMovido ? "!border-acento/50" : ""} ${
              dia.opcional ? "!border-dashed !border-naranja/55" : ""
            }`}
          >
            {dia.opcional ? (
              <span className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 border border-naranja/60 bg-naranja/12 text-naranja">
                <Sparkles size={14} />
              </span>
            ) : (
              numero
            )}
            <button
              className="flex-1 min-w-0 text-left cursor-pointer"
              onClick={() => abrirDia(indiceGlobal)}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-[15.5px] leading-tight break-words">{dia.nombre}</span>
                {dia.opcional && (
                  <span className="text-[10.5px] font-bold tracking-[0.08em] rounded-full px-2 py-0.5 text-naranja bg-naranja/15">
                    OPCIONAL
                  </span>
                )}
                {(dia as DiaUI & ConIntervalos).intervalos && (
                  <span className="text-[10.5px] font-bold tracking-[0.08em] rounded-full px-2 py-0.5 text-peligro bg-peligro/15">
                    {nombreIntervalos((dia as DiaUI & ConIntervalos).intervalos!).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="text-atenuado text-[12.5px]">
                {dia.ejercicios.length} ejercicios · {efectivas} series efectivas
              </div>
            </button>
            {clienteId && (
              <Link
                href={`/clientes/${clienteId}/sesion/${dia.id}`}
                className="text-acento text-[13px] font-semibold shrink-0 flex items-center gap-1"
                title="Registrar esta sesión en directo (entreno presencial)"
              >
                <Play size={13} /> Entrenar
              </Link>
            )}
            <button
              className="text-acento text-[13.5px] shrink-0 cursor-pointer"
              onClick={() => abrirDia(indiceGlobal)}
            >
              Editar →
            </button>
          </div>
        );
      })}

      {error && <div className="text-peligro text-[13.5px] mb-3 flex items-start gap-1.5"><AlertCircle size={14} className="shrink-0 mt-[3px]" /><span className="min-w-0">{error}</span></div>}
      {!ordenando && (
        <button className="cta" onClick={anadirDia} disabled={cargando}>
          + Añadir día a la semana {semanaVista}
        </button>
      )}

      {/* De cliente a Biblioteca: solo en la ficha de un cliente (en una
        * plantilla ya estás en la Biblioteca). */}
      {clienteId && rutina && dias.length > 0 && !ordenando && (
        <>
          {plantillaGuardada && (
            <div className="banner banner-accion mb-3 items-center">
              <Check size={15} className="shrink-0" />
              <span className="flex-1 min-w-0">
                Guardada en Biblioteca › Plantillas como <b>{plantillaGuardada}</b>.
              </span>
              <Link href="/plantillas" className="underline underline-offset-2 shrink-0 font-semibold">
                Ver
              </Link>
            </div>
          )}
          <button
            className="w-full bg-transparent border border-dashed border-acento/40 text-acento rounded-[10px] py-2.5 text-[13px] cursor-pointer flex items-center justify-center gap-1.5 mb-3"
            onClick={() => {
              setPlantillaGuardada("");
              setGuardandoPlantilla(true);
            }}
          >
            <BookmarkPlus size={15} /> Guardar esta rutina como plantilla
          </button>
        </>
      )}
      {guardandoPlantilla && rutina && (
        <HojaGuardarPlantilla
          rutinaId={rutina.id}
          nombreRutina={rutina.nombre}
          nombreCliente={nombreCliente ?? ""}
          semanas={semanas.length}
          onCerrar={() => setGuardandoPlantilla(false)}
          onHecho={(nombre) => {
            setGuardandoPlantilla(false);
            setPlantillaGuardada(nombre);
          }}
        />
      )}

      {/* Volumen semanal por músculo (calculado automáticamente) */}
      {volumen.length > 0 && (
        <section className="tarjeta">
          <div className="titulo-tarjeta">
            VOLUMEN · SERIES EFECTIVAS · SEMANA {semanaVista}
          </div>
          {volumen.map(([grupo, n]) => (
            <div key={grupo} className="flex items-center gap-2.5 py-1.5">
              <span className="text-[13px] w-[110px] shrink-0">{grupo}</span>
              <div className="flex-1 h-2 rounded bg-borde-2 overflow-hidden">
                <div
                  className="h-full bg-acento/80"
                  style={{ width: `${(n / maxVolumen) * 100}%` }}
                />
              </div>
              <span className="text-[13px] font-bold w-6 text-right">{n}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}


/* ============================================================
   Hoja inferior: dejar las demás semanas igual que la que se ve.
   Es la única acción del editor que BORRA días, así que enseña
   exactamente cuáles antes de tocar nada.
   ============================================================ */
function HojaIgualarSemanas({
  rutinaId,
  semanaOrigen,
  dias,
  semanas,
  onCerrar,
  onHecho,
}: {
  rutinaId: string;
  semanaOrigen: number;
  dias: DiaUI[];
  semanas: number[];
  onCerrar: () => void;
  onHecho: () => void;
}) {
  const otras = semanas.filter((s) => s !== semanaOrigen);
  /* Por defecto SOLO las semanas siguientes: igualar hacia atrás pisó la
   * semana 1 buena de Daniela con una semana 2 a medias (1-dic-2026) */
  const [elegidas, setElegidas] = useState<number[]>(otras.filter((s) => s > semanaOrigen));
  const [incluirCargas, setIncluirCargas] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState("");

  const diasOrigen = dias.filter((d) => d.semana === semanaOrigen);
  const maxOrden = Math.max(...diasOrigen.map((d) => d.orden), -1);
  const vacios = diasOrigen.filter((d) => d.ejercicios.length === 0);
  const anteriores = elegidas.filter((s) => s < semanaOrigen);

  /* Lo que se va a borrar: los días que sobran en cada semana elegida */
  const sobran = elegidas.flatMap((s) =>
    dias
      .filter((d) => d.semana === s && d.orden > maxOrden)
      .map((d) => ({ semana: s, nombre: d.nombre || "(sin nombre)" }))
  );

  const alternar = (s: number) =>
    setElegidas((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s].sort((a, b) => a - b)
    );

  async function igualar() {
    if (elegidas.length === 0) return;
    if (
      (anteriores.length > 0 || vacios.length > 0) &&
      !confirm(
        [
          anteriores.length > 0
            ? `Vas a sobrescribir ${anteriores.length === 1 ? "la semana" : "las semanas"} ${anteriores.join(", ")}, anterior${anteriores.length === 1 ? "" : "es"} a la ${semanaOrigen}.`
            : "",
          vacios.length > 0
            ? `En la semana ${semanaOrigen} ${vacios.map((d) => `«${d.nombre}»`).join(", ")} no ${vacios.length === 1 ? "tiene" : "tienen"} ejercicios y se copiará${vacios.length === 1 ? "" : "n"} vacío${vacios.length === 1 ? "" : "s"}.`
            : "",
          "¿Seguro?",
        ]
          .filter(Boolean)
          .join("\n\n")
      )
    )
      return;
    setTrabajando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const { error: e } = await supabase.rpc("sincronizar_semana", {
      p_rutina: rutinaId,
      p_semana_origen: semanaOrigen,
      p_semanas: elegidas,
      p_incluir_cargas: incluirCargas,
    });
    if (e) {
      setTrabajando(false);
      setError("No se pudo igualar. Inténtalo de nuevo.");
      return;
    }
    /* No se suelta el bloqueo: hasta que la rutina se relea, otra
     * pulsación repetiría el borrado y la copia. */
    onHecho();
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-[3px] z-40 flex items-end justify-center anim-fondo-aparece"
      onClick={onCerrar}
    >
      <div
        className="w-full max-w-[480px] max-h-[86vh] bg-[#0E1215] border border-borde rounded-t-[20px] p-[18px] flex flex-col overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-3">
          <div className="titulo-tarjeta !m-0">IGUALAR A LA SEMANA {semanaOrigen}</div>
          <button className="ghost" onClick={onCerrar}>
            Cerrar
          </button>
        </div>

        <p className="text-texto-2 text-[13.5px] leading-relaxed mb-3.5">
          Las semanas que elijas quedarán con los mismos{" "}
          <b>
            {diasOrigen.length} {diasOrigen.length === 1 ? "día" : "días"}
          </b>{" "}
          que la semana {semanaOrigen}, en el mismo orden.
        </p>

        {vacios.length > 0 && (
          <div className="tarjeta !border-peligro/50 !mb-3.5 text-[13px] leading-relaxed">
            <b className="text-peligro">Ojo:</b> en la semana {semanaOrigen},{" "}
            {vacios.map((d) => `«${d.nombre}»`).join(", ")} no {vacios.length === 1 ? "tiene" : "tienen"} ejercicios.
            Si igualas desde aquí, quedarán vacíos también en las semanas que elijas.
          </div>
        )}

        <div className="titulo-tarjeta">Semanas</div>
        <div className="text-atenuado text-[12px] -mt-1 mb-2">
          Vienen marcadas las siguientes a la {semanaOrigen}. Las anteriores ya se entrenaron: márcalas solo si estás seguro.
        </div>
        <div className="flex flex-wrap gap-1.5 mb-4">
          {otras.map((s) => (
            <button
              key={s}
              className={`${elegidas.includes(s) ? "chip chip-activo" : "chip"} ${s < semanaOrigen ? "opacity-70" : ""}`}
              onClick={() => alternar(s)}
            >
              Semana {s}
            </button>
          ))}
        </div>

        <div className="titulo-tarjeta">Qué se copia</div>
        <button
          className={`w-full text-left rounded-[12px] border p-3 mb-2 cursor-pointer ${
            !incluirCargas ? "border-acento bg-acento/10" : "border-borde-2 bg-campo"
          }`}
          onClick={() => setIncluirCargas(false)}
        >
          <div className="font-bold text-[14.5px]">Solo los ejercicios</div>
          <div className="text-atenuado text-[12.5px] leading-relaxed mt-0.5">
            Los kilos y las reps que ya tuvieras ajustados en esas semanas{" "}
            <b>se conservan</b>.
          </div>
        </button>
        <button
          className={`w-full text-left rounded-[12px] border p-3 mb-4 cursor-pointer ${
            incluirCargas ? "border-aviso bg-aviso/10" : "border-borde-2 bg-campo"
          }`}
          onClick={() => setIncluirCargas(true)}
        >
          <div className="font-bold text-[14.5px]">Todo, cargas incluidas</div>
          <div className="text-atenuado text-[12.5px] leading-relaxed mt-0.5">
            <b className="text-aviso">Pisa las progresiones</b> que hubiera.
          </div>
        </button>

        {sobran.length > 0 && (
          <div className="tarjeta !border-peligro/50 !mb-4">
            <div className="titulo-tarjeta !text-peligro">
              SE BORRARÁN {sobran.length} {sobran.length === 1 ? "DÍA" : "DÍAS"}
            </div>
            {sobran.map((d, i) => (
              <div key={i} className="text-[13.5px] py-0.5">
                <b>{d.nombre}</b> <span className="text-atenuado">· semana {d.semana}</span>
              </div>
            ))}
            <p className="text-atenuado text-[12px] mt-2 leading-relaxed">
              Los entrenos que el cliente ya tenga registrados de esos días no se
              borran: siguen en su historial con sus series.
            </p>
          </div>
        )}

        {error && <div className="text-peligro text-[13.5px] mb-3 flex items-start gap-1.5"><AlertCircle size={14} className="shrink-0 mt-[3px]" /><span className="min-w-0">{error}</span></div>}

        <button
          className="cta !mb-0"
          onClick={igualar}
          disabled={trabajando || elegidas.length === 0}
        >
          {trabajando
            ? "Igualando…"
            : elegidas.length === 0
              ? "Elige al menos una semana"
              : `Igualar ${elegidas.length} ${elegidas.length === 1 ? "semana" : "semanas"}`}
        </button>
      </div>
    </div>
  );
}
