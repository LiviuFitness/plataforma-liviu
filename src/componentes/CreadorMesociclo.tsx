"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowDown, ArrowUp, Check, Copy, History, Plus, RefreshCw, Search, Sparkles, Trash2, Undo2, Weight, X, Zap } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { avisarCambio } from "@/lib/avisos";
import { copiarRutina } from "@/lib/copiarPlan";
import { candidatos, proponerAlternativas } from "@/lib/alternativasMeso";
import { aRutinaUI, esRir, SELECT_RUTINA_COMPLETA, type FilaRutina } from "@/lib/rutinas";
import {
  TECNICAS,
  cargaHeredada,
  kgVigente,
  desdeRutina,
  diasDeSemana,
  etiquetaRir,
  guardarMeso,
  leerNotas,
  mensajeWhatsApp,
  nombreSiguiente,
  parsearRapido,
  resumenSemana,
  textoSeries,
  uid,
  volumen,
  type CabeceraMeso,
  type DiaMeso,
  type EjMeso,
  type Nivel,
  type SerieMeso,
} from "@/lib/creadorMeso";
import type { PlantillaResumen } from "@/componentes/AsignarPlantilla";
import type { Ejercicio, RutinaUI } from "@/lib/tipos";
import { SEMANAS_MESO, semanasDelMeso } from "@/lib/semanasMeso";
import { borrarBorrador, cambiarVisible, guardarCuenta, guardarLocal, leerCuenta, leerLocal, leerVisible, masReciente, type BorradorMeso, type OrigenMeso } from "@/lib/borradorMeso";
import { compararMeso, saltadas, textoResultado, type ComparaMeso, type SesionComparar } from "@/lib/comparaMeso";

/**
 * Crear un mesociclo como en la plantilla MESOCICLO de su Excel, en
 * cuatro pasos: cabecera y de dónde se parte → la hoja (días, ejercicios
 * y series, con escritura rápida) → semanas (copias de la 1, con
 * descarga) → revisar y enviar (comprobaciones y mensaje de WhatsApp).
 * El borrador se guarda en su cuenta (y en este navegador de respaldo)
 * hasta que se crea: se puede empezar en el ordenador y seguir en el móvil.
 * Con un meso anterior, en el ordenador se ve al lado (como el Excel viejo
 * en otra pestaña) y cada ejercicio lleva su línea «Antes».
 */

type Origen = OrigenMeso;
type Paso = 0 | 1 | 2 | 3;

const sinTildes = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** "3× 8-10@1, 6-8@P" → "3× 8–10 RIR 1, 6–8 P" */
const pautaCorta = (series: DiaMeso["ejercicios"][number]["series"]) =>
  textoSeries(series)
    .replace(/@-/g, "")
    .replace(/@(\d[\d-]*)/g, " RIR $1")
    .replace(/@/g, " ")
    .replace(/(\d)-(\d)/g, "$1–$2");

export default function CreadorMesociclo({
  clienteId,
  nombreCliente,
  rutina,
  biblioteca,
  excluidos,
  plantillas,
  preparadoId,
  objetivoInicial,
  onConIA,
  onCerrar,
  sesionesViejo,
}: {
  clienteId: string;
  nombreCliente: string;
  /** Su mesociclo actual (o null si aún no tiene) */
  rutina: RutinaUI | null;
  biblioteca: Ejercicio[];
  excluidos: string[];
  plantillas: PlantillaResumen[];
  /** Mesociclo ya preparado que este sustituye */
  preparadoId: string | null;
  /** Propuesta de objetivo de la app (con sus sesiones); él la edita */
  objetivoInicial?: string;
  onConIA: () => void;
  onCerrar: () => void;
  /** Lo que hizo en el meso viejo, si ya se tiene (si no, se carga) */
  sesionesViejo?: SesionComparar[];
}) {
  const router = useRouter();
  const total = rutina ? semanasDelMeso(rutina.dias.map((d) => d.semana)) : 0;
  const notasAntes = leerNotas(rutina?.notas);
  const sesionesAntes = rutina ? new Set(rutina.dias.filter((d) => !d.opcional).map((d) => d.orden)).size : 4;

  const cabInicial: CabeceraMeso = {
    nombre: nombreSiguiente(rutina?.nombre),
    nivel: notasAntes.nivel ?? "INTERMEDIO",
    orden: "Secuencial",
    sesiones: sesionesAntes || 4,
    descansos: Math.max(0, 7 - (sesionesAntes || 4)),
    semanas: total >= 4 ? total : SEMANAS_MESO,
    objetivo: "",
    macro: notasAntes.macro,
    comentarios: notasAntes.comentarios,
    cuando: rutina ? "al_terminar" : "ya",
    descarga: false,
  };

  /* Si hay un borrador, se sigue por donde iba: primero el de este
   * navegador y, en cuanto llega, el de la cuenta si es más reciente */
  const [borrador] = useState<BorradorMeso | null>(() => leerLocal(clienteId));
  const [paso, setPaso] = useState<Paso>(borrador ? 1 : 0);
  const [cab, setCab] = useState<CabeceraMeso>(borrador?.cab ?? cabInicial);
  const [objTocado, setObjTocado] = useState(!!borrador);
  const [origen, setOrigen] = useState<Origen>(borrador?.origen ?? (rutina ? "anterior" : "blanco"));
  const [plantillaId, setPlantillaId] = useState<string | null>(plantillas[0]?.id ?? null);
  const [dias, setDias] = useState<DiaMeso[]>(borrador?.dias ?? []);
  const [diaOn, setDiaOn] = useState(0);
  const [recuperado, setRecuperado] = useState<string | null>(borrador?.guardado ?? null);
  const [rapido, setRapido] = useState<{ uid: string; texto: string; error: boolean } | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [serie, setSerie] = useState<{ ej: string; i: number } | null>(null);
  const [buscador, setBuscador] = useState<{ modo: "anadir" } | { modo: "cambiar"; ej: string } | null>(null);
  const [q, setQ] = useState("");
  const [historial, setHistorial] = useState<Map<string, string>>(new Map());
  const [diaMatriz, setDiaMatriz] = useState(0);
  const [comoPlantilla, setComoPlantilla] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  /* Dónde ha quedado guardado: null mientras no hay nada que guardar */
  const [guardadoEn, setGuardadoEn] = useState<"cuenta" | "dispositivo" | null>(borrador ? "dispositivo" : null);
  const cuentaLeida = useRef(false);
  const tocadoAlAbrir = useRef(false);
  const ultimoGuardado = useRef<string>(borrador ? JSON.stringify({ cab: borrador.cab, dias: borrador.dias, origen: borrador.origen }) : "");
  /* Deshacer: las últimas versiones de la hoja (cualquier cambio) */
  const historia = useRef<DiaMeso[][]>([]);
  const diasPrevios = useRef<DiaMeso[]>(dias);
  const deshaciendo = useRef(false);
  const [puedeDeshacer, setPuedeDeshacer] = useState(0);
  const [aviso, setAviso] = useState<string | null>(null);
  /* El meso anterior al lado: qué hizo con cada ejercicio */
  const [comparaCargada, setCompara] = useState<ComparaMeso | null>(null);
  const [verViejo, setVerViejo] = useState(false);
  const [diaViejoManual, setDiaViejoManual] = useState<{ para: number; idx: number } | null>(null);
  /* La propuesta de objetivo de la app llega después; vale mientras él no lo toque */
  const cabEf = useMemo<CabeceraMeso>(() => (objTocado ? cab : { ...cab, objetivo: objetivoInicial ?? "" }), [cab, objTocado, objetivoInicial]);

  const porId = useMemo(() => new Map(biblioteca.map((e) => [e.id, e])), [biblioteca]);

  /* El borrador de la cuenta: si es más reciente que el de aquí (y aún no
   * se ha tocado nada), se sigue desde él */
  useEffect(() => {
    let vivo = true;
    void leerCuenta(crearClienteNavegador(), clienteId).then((cuenta) => {
      if (!vivo) return;
      cuentaLeida.current = true;
      if (cuenta && masReciente(borrador, cuenta) === cuenta && cuenta !== borrador && !tocadoAlAbrir.current) {
        ultimoGuardado.current = JSON.stringify({ cab: cuenta.cab, dias: cuenta.dias, origen: cuenta.origen });
        setCab(cuenta.cab);
        setObjTocado(true);
        setOrigen(cuenta.origen);
        setDias(cuenta.dias);
        setDiaOn(0);
        setPaso(1);
        setRecuperado(cuenta.guardado);
        setGuardadoEn("cuenta");
      } else if (cuenta) setGuardadoEn("cuenta");
    });
    return () => {
      vivo = false;
    };
  }, [clienteId, borrador]);

  /* ¿Lo ve el cliente? Él decide: «Enseñar a …» en la hoja */
  const [visible, setVisible] = useState<boolean>(false);
  const [avisoVisible, setAvisoVisible] = useState<string | null>(null);
  useEffect(() => {
    void leerVisible(crearClienteNavegador(), clienteId).then((v) => setVisible(v === true));
  }, [clienteId]);
  async function alternarVisible() {
    if (dias.length === 0) return;
    const b: BorradorMeso = { cab: cabEf, dias, origen, guardado: new Date().toISOString() };
    const nuevo = !visible;
    const r = await cambiarVisible(crearClienteNavegador(), clienteId, b, nuevo);
    if (r === "ok") {
      setVisible(nuevo);
      setGuardadoEn("cuenta");
      setAvisoVisible(nuevo ? `${nombreCliente.split(" ")[0]} ya lo ve en su Inicio, solo para mirar. Cada cambio que hagas le llega.` : null);
    } else {
      setAvisoVisible(
        r === "sin-columna"
          ? "Para enseñarlo falta aplicar la migración del 13-dic (borrador_meso_visible) en Supabase."
          : "No se ha podido cambiar. Revisa la conexión e inténtalo de nuevo."
      );
    }
  }

  /* Cada cambio se guarda: al momento en este navegador y, al segundo, en la cuenta */
  useEffect(() => {
    if (dias.length === 0) return;
    const contenido = JSON.stringify({ cab: cabEf, dias, origen });
    if (contenido === ultimoGuardado.current) return;
    tocadoAlAbrir.current = true;
    ultimoGuardado.current = contenido;
    const b: BorradorMeso = { cab: cabEf, dias, origen, guardado: new Date().toISOString() };
    guardarLocal(clienteId, b);
    setGuardadoEn((g) => g ?? "dispositivo");
    const t = setTimeout(() => {
      void guardarCuenta(crearClienteNavegador(), clienteId, b).then((ok) => setGuardadoEn(ok ? "cuenta" : "dispositivo"));
    }, 900);
    return () => clearTimeout(t);
  }, [cabEf, dias, origen, clienteId]);

  /* Cada cambio de la hoja guarda la versión anterior para poder deshacerlo */
  useEffect(() => {
    const antes = diasPrevios.current;
    diasPrevios.current = dias;
    if (deshaciendo.current) {
      deshaciendo.current = false;
      return;
    }
    if (antes === dias || antes.length === 0) return;
    historia.current = [...historia.current.slice(-39), antes];
    setPuedeDeshacer(historia.current.length);
  }, [dias]);

  function deshacer() {
    const ultima = historia.current.pop();
    setPuedeDeshacer(historia.current.length);
    setAviso(null);
    if (!ultima) return;
    deshaciendo.current = true;
    setDias(ultima);
    setDiaOn((i) => Math.min(i, Math.max(0, ultima.length - 1)));
  }

  /* Lo que hizo en el meso anterior, para compararlo */
  useEffect(() => {
    if (!rutina || rutina.dias.length === 0) return;
    if (sesionesViejo) return;
    void crearClienteNavegador()
      .from("sesiones")
      .select("id, fecha_inicio, dia_id, series_realizadas ( ejercicio_id, kg, reps, completada, tipo )")
      .in("dia_id", rutina.dias.map((d) => d.id))
      .order("fecha_inicio")
      .then(({ data }) => setCompara(compararMeso(rutina, (data ?? []) as unknown as SesionComparar[])));
  }, [rutina, sesionesViejo]);
  const compara = useMemo(
    () => (sesionesViejo && rutina ? compararMeso(rutina, sesionesViejo) : comparaCargada),
    [sesionesViejo, rutina, comparaCargada]
  );

  /* Qué ejercicios ha hecho ya en mesos anteriores (ejercicio → meso) */
  useEffect(() => {
    void crearClienteNavegador()
      .from("rutinas")
      .select("nombre, creada_en, rutina_dias ( rutina_ejercicios ( ejercicio_id ) )")
      .eq("cliente_id", clienteId)
      .order("creada_en")
      .then(({ data }) => {
        const m = new Map<string, string>();
        for (const r of data ?? [])
          for (const d of (r.rutina_dias ?? []) as { rutina_ejercicios: { ejercicio_id: string }[] }[])
            for (const e of d.rutina_ejercicios ?? []) m.set(e.ejercicio_id, r.nombre as string);
        setHistorial(m);
      });
  }, [clienteId]);

  /* Bloquea el scroll de la ficha mientras está abierto */
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = antes;
    };
  }, []);

  const dia = dias[Math.min(diaOn, Math.max(0, dias.length - 1))];
  const vol = useMemo(() => volumen(dias), [dias]);
  const volAntes = useMemo(() => (rutina ? volumen(desdeRutina(rutina)) : new Map<string, number>()), [rutina]);
  const idsAnterior = useMemo(() => new Set(rutina?.dias.flatMap((d) => d.ejercicios.map((e) => e.ejercicio_id)) ?? []), [rutina]);
  /* El meso anterior tal como lo pautaste (su primera semana) */
  const viejo = useMemo(() => (rutina ? desdeRutina(rutina) : []), [rutina]);
  const diaViejoIdx = viejo.length ? (diaViejoManual?.para === diaOn ? diaViejoManual.idx : Math.min(diaOn, viejo.length - 1)) : 0;
  const conViejo = !!rutina && viejo.length > 0 && paso === 1;

  /* La línea «Antes» de un ejercicio de la hoja nueva */
  function lineaAntes(e: EjMeso): { texto: string; ojo: boolean } | null {
    if (!rutina) return null;
    const ref = e.antes?.id ?? e.ejercicio_id;
    const delDia = viejo[diaOn]?.ejercicios.find((x) => x.ejercicio_id === ref);
    const v = delDia ?? viejo.flatMap((d) => d.ejercicios).find((x) => x.ejercicio_id === ref);
    if (!v) return historial.has(e.ejercicio_id) ? null : { texto: "Nuevo: no lo ha hecho en ningún meso", ojo: false };
    const r = compara?.porEjercicio.get(ref);
    const salt = saltadas(r);
    const pauta = pautaCorta(v.series);
    const partes = [
      e.antes ? `Sustituye a ${e.antes.nombre}: ${pauta}` : pautaCorta(e.series) === pauta ? "Antes: igual" : `Antes: ${pauta}`,
      textoResultado(r),
      salt >= 2 && r ? `lo saltó ${salt} de ${r.pautadas} semanas` : "",
    ].filter(Boolean);
    return { texto: partes.join(" · "), ojo: salt >= 2 || !!r?.estancadoDesde };
  }

  /* Pasar del meso viejo a la hoja nueva */
  function copiarDiaViejo() {
    const v = viejo[diaViejoIdx];
    if (!v || !dia) return;
    if (dia.ejercicios.length > 0 && !confirm(`¿Cambiar los ejercicios de «${dia.nombre}» por los de «${v.nombre}» del meso viejo?`)) return;
    setDia((d) => ({ ...d, ejercicios: v.ejercicios.map((e) => ({ ...e, uid: uid(), series: e.series.map((x) => ({ ...x })), antes: null })) }));
  }
  function copiarEjViejo(e: EjMeso) {
    setDia((d) => ({ ...d, ejercicios: [...d.ejercicios, { ...e, uid: uid(), series: e.series.map((x) => ({ ...x })), antes: null }] }));
  }
  const cambiar = (c: Partial<CabeceraMeso>) => setCab((x) => ({ ...x, ...c }));


  function setDia(fn: (d: DiaMeso) => DiaMeso) {
    setDias((ds) => ds.map((d, i) => (i === diaOn ? fn(d) : d)));
  }
  function setEj(ejUid: string, fn: (e: EjMeso) => EjMeso) {
    setDia((d) => ({ ...d, ejercicios: d.ejercicios.map((e) => (e.uid === ejUid ? fn(e) : e)) }));
  }

  async function abrirHoja() {
    setError("");
    if (dias.length > 0 && !confirm("Ya tienes una hoja empezada. ¿Empezar de nuevo desde lo elegido?")) {
      setPaso(1);
      return;
    }
    if (origen === "anterior" && rutina) {
      setDias(desdeRutina(rutina));
    } else if (origen === "plantilla" && plantillaId) {
      setCargando(true);
      const { data, error: e } = await crearClienteNavegador().from("rutinas").select(SELECT_RUTINA_COMPLETA).eq("id", plantillaId).single();
      setCargando(false);
      if (e || !data) {
        setError("No se ha podido cargar la plantilla.");
        return;
      }
      setDias(desdeRutina(aRutinaUI(data as unknown as FilaRutina)));
    } else {
      setDias(Array.from({ length: Math.max(1, cab.sesiones) }, (_, i) => ({ uid: uid(), nombre: `Día ${i + 1}`, opcional: false, ejercicios: [] })));
    }
    setDiaOn(0);
    setRecuperado(null);
    setPaso(1);
  }

  /* Cargas de partida desde el meso anterior: en todos los días, cada
   * ejercicio que hizo (o al que sustituye) recibe el peso que le toca
   * en su rango nuevo. Lo que ya tenga una carga escrita no se toca. */
  function rellenarCargas() {
    if (!compara) return;
    let puestas = 0;
    let sinDatos = 0;
    setDias((ds) =>
      ds.map((d) => ({
        ...d,
        ejercicios: d.ejercicios.map((e) => {
          if (kgVigente(e) !== null) return e;
          const ref = e.antes?.id ?? e.ejercicio_id;
          const mejor = compara.porEjercicio.get(ref)?.mejor ?? null;
          const kg = cargaHeredada(mejor, e.series);
          if (kg === null || !mejor) {
            sinDatos++;
            return e;
          }
          puestas++;
          const deOtro = e.antes ? ` (era ${e.antes.nombre})` : "";
          return {
            ...e,
            kgInicio: String(kg).replace(".", ","),
            kgDe: e.ejercicio_id,
            kgOrigen: `meso anterior: ${String(mejor.kg).replace(".", ",")} × ${mejor.reps}${deOtro}`,
          };
        }),
      }))
    );
    setAviso(
      puestas === 0
        ? "No hay cargas que heredar: estos ejercicios no tienen series con peso en el meso anterior."
        : `${puestas} ${puestas === 1 ? "ejercicio con su carga" : "ejercicios con su carga"} de partida${sinDatos ? ` · ${sinDatos} sin datos (nuevos o sin peso)` : ""}. Revísalas antes de enviar.`
    );
  }

  function proponerTodo() {
    const lista = dias.flatMap((d) =>
      d.ejercicios
        .map((e) => ({ clave: e.uid, ejercicio: porId.get(e.antes?.id ?? e.ejercicio_id) }))
        .filter((x): x is { clave: string; ejercicio: Ejercicio } => !!x.ejercicio)
    );
    const prop = proponerAlternativas(lista, biblioteca, [...excluidos, ...historial.keys()]);
    let n = 0;
    setDias((ds) =>
      ds.map((d) => ({
        ...d,
        ejercicios: d.ejercicios.map((e) => {
          const nuevo = prop.get(e.uid);
          const ej = nuevo ? porId.get(nuevo) : null;
          if (!ej) return e;
          n++;
          return { ...e, ejercicio_id: ej.id, nombre: ej.nombre, grupo: ej.grupo_muscular, video: ej.video_url, notas: "", antes: e.antes ?? { id: e.ejercicio_id, nombre: e.nombre } };
        }),
      }))
    );
    setAviso(n ? `${n} ejercicios cambiados por uno nuevo del mismo músculo.` : "No he encontrado alternativas parecidas.");
  }

  function elegirEjercicio(ej: Ejercicio) {
    if (!buscador) return;
    if (buscador.modo === "anadir") {
      setDia((d) => ({
        ...d,
        ejercicios: [
          ...d.ejercicios,
          { uid: uid(), ejercicio_id: ej.id, nombre: ej.nombre, grupo: ej.grupo_muscular, video: ej.video_url, notas: "", descanso_seg: 120, grupoSuperserie: null, series: parsearRapido("3× 8-10@1", [])! },
        ],
      }));
    } else {
      setEj(buscador.ej, (e) => ({
        ...e,
        ejercicio_id: ej.id,
        nombre: ej.nombre,
        grupo: ej.grupo_muscular,
        video: ej.video_url,
        notas: "",
        antes: e.antes ?? (idsAnterior.has(e.ejercicio_id) ? { id: e.ejercicio_id, nombre: e.nombre } : null),
      }));
    }
    setBuscador(null);
    setQ("");
    setMenu(null);
  }

  const resultados = useMemo(() => {
    if (!buscador) return [];
    const usados = new Set(dias.flatMap((d) => d.ejercicios.map((e) => e.ejercicio_id)));
    const fuera = new Set(excluidos);
    const t = sinTildes(q.trim());
    if (!t && buscador.modo === "cambiar") {
      const e = dia?.ejercicios.find((x) => x.uid === buscador.ej);
      const original = e ? porId.get(e.antes?.id ?? e.ejercicio_id) : null;
      return original ? candidatos(original, biblioteca, new Set([...usados, ...fuera])).slice(0, 10) : [];
    }
    if (t.length < 2) return [];
    const palabras = t.split(/\s+/);
    return biblioteca
      .filter((e) => !fuera.has(e.id))
      .filter((e) => {
        const h = sinTildes(`${e.nombre} ${e.grupo_muscular}`);
        return palabras.every((p) => h.includes(p));
      })
      .sort((a, b) => Number(historial.has(a.id)) - Number(historial.has(b.id)) || Number(!a.video_url) - Number(!b.video_url))
      .slice(0, 25);
  }, [buscador, q, dias, dia, excluidos, biblioteca, porId, historial]);

  function aplicarRapido() {
    if (!rapido) return;
    const e = dia?.ejercicios.find((x) => x.uid === rapido.uid);
    if (!e) return;
    const r = parsearRapido(rapido.texto, e.series);
    if (!r) {
      setRapido({ ...rapido, error: true });
      return;
    }
    setEj(rapido.uid, (x) => ({ ...x, series: r }));
    setRapido(null);
  }

  /* Comprobaciones antes de enviar (lo que en el Excel mira él) */
  const todos = dias.flatMap((d) => d.ejercicios.map((e) => ({ d, e })));
  const repetidos = todos.filter(({ e }) => historial.has(e.ejercicio_id));
  const sinVideo = todos.filter(({ e }) => !(porId.get(e.ejercicio_id)?.video_url ?? e.video));
  const sinRir = todos.filter(({ e }) => e.series.some((s) => s.tipo !== "calentamiento" && !s.rir.trim()));
  const sinSeries = todos.filter(({ e }) => e.series.length === 0);
  const diasVacios = dias.filter((d) => d.ejercicios.length === 0);
  const cambiosVol = [...new Set([...vol.keys(), ...volAntes.keys()])]
    .map((g) => ({ g, n: vol.get(g) ?? 0, a: volAntes.get(g) ?? 0 }))
    .filter((x) => rutina && Math.abs(x.n - x.a) >= 4);

  const semanasQueLeQuedan = rutina ? Math.max(0, total - rutina.semana_actual + 1) : null;
  const textoWA = mensaje ?? mensajeWhatsApp(nombreCliente, cabEf, dias, semanasQueLeQuedan);

  async function crear() {
    if (!cab.nombre.trim() || dias.length === 0) return;
    if (diasVacios.length > 0 && !confirm(`${diasVacios.map((d) => d.nombre).join(", ")} no tiene ejercicios. ¿Crear igualmente?`)) return;
    setCargando(true);
    setError("");
    const supabase = crearClienteNavegador();
    const esperar = cab.cuando === "al_terminar" && !!rutina;
    const nuevaId = await guardarMeso(supabase, clienteId, cab, dias, esperar ? rutina!.id : null, cabEf.objetivo.trim() || null);
    if (!nuevaId) {
      setCargando(false);
      setError("No se ha podido crear. Inténtalo de nuevo: tu hoja sigue guardada.");
      return;
    }
    if (!esperar) {
      if (rutina) {
        const { error: e1 } = await supabase.from("rutinas").update({ activa: false }).eq("id", rutina.id);
        if (e1) {
          await supabase.from("rutinas").delete().eq("id", nuevaId);
          setCargando(false);
          setError("No se ha podido activar. Inténtalo de nuevo.");
          return;
        }
      }
      const { error: e2 } = await supabase.from("rutinas").update({ activa: true }).eq("id", nuevaId);
      if (e2) {
        if (rutina) await supabase.from("rutinas").update({ activa: true }).eq("id", rutina.id);
        await supabase.from("rutinas").delete().eq("id", nuevaId);
        setCargando(false);
        setError("No se ha podido activar. Inténtalo de nuevo.");
        return;
      }
      avisarCambio(clienteId, "rutina");
    }
    if (preparadoId) await supabase.from("rutinas").delete().eq("id", preparadoId);
    if (comoPlantilla)
      await copiarRutina(supabase, nuevaId, { nombre: `${cab.nombre.trim()} · ${nombreCliente.split(" ")[0]}`, cliente_id: null, es_plantilla: true, activa: false }, { semanaInicial: 1 });
    await borrarBorrador(supabase, clienteId);
    setCargando(false);
    onCerrar();
    router.refresh();
  }

  function descartarBorrador() {
    if (!confirm("¿Tirar la hoja empezada y volver a empezar?")) return;
    void borrarBorrador(crearClienteNavegador(), clienteId);
    ultimoGuardado.current = "";
    setGuardadoEn(null);
    setDias([]);
    setCab(cabInicial);
    setObjTocado(false);
    setRecuperado(null);
    setPaso(0);
  }

  const PASOS = ["Empezar", "La hoja", "Semanas", "Enviar"];
  const serieAbierta = serie && dia ? dia.ejercicios.find((e) => e.uid === serie.ej) : null;
  const s = serieAbierta && serie ? serieAbierta.series[serie.i] : null;

  return (
    <div className="fixed inset-0 z-50 bg-fondo overflow-y-auto overflow-x-hidden anim-fondo-aparece">
      <div className={`${conViejo ? "max-w-[640px] lg:max-w-[1140px]" : "max-w-[640px]"} mx-auto px-4 pb-28`} style={{ paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}>
        {/* Cabecera fija con los pasos */}
        <div className="sticky top-0 z-30 bg-fondo pt-1 pb-2 -mx-4 px-4">
          <div className="flex items-center gap-2 mb-2">
            <div className="flex-1 min-w-0">
              <div className="font-bold text-[17px] leading-tight break-words">{cab.nombre || "Nuevo mesociclo"}</div>
              <div className="text-atenuado text-[12px] break-words">{nombreCliente}</div>
            </div>
            {paso === 1 && puedeDeshacer > 0 && (
              <button className="chip shrink-0 !flex items-center gap-1.5" onClick={deshacer} title="Deshacer el último cambio">
                <Undo2 size={15} /> Deshacer
              </button>
            )}
            <button className="ghost !px-2 shrink-0" onClick={onCerrar} aria-label="Cerrar">
              <X size={20} />
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {PASOS.map((t, i) => (
              <button
                key={t}
                className={`rounded-full py-2 text-[12.5px] border ${paso === i ? "bg-acento border-acento text-fondo font-semibold" : "bg-campo border-borde-2 text-atenuado"} disabled:opacity-40`}
                disabled={i > 0 && dias.length === 0}
                onClick={() => setPaso(i as Paso)}
              >
                {i + 1} · {t}
              </button>
            ))}
          </div>
        </div>

        {recuperado && paso > 0 && (
          <div className="flex items-center gap-2 text-[12.5px] text-atenuado border border-dashed border-borde-2 rounded-[12px] px-3 py-2 mb-3">
            <span className="flex-1">Borrador recuperado ({new Date(recuperado).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })})</span>
            <button className="mini" onClick={descartarBorrador}>Empezar de cero</button>
          </div>
        )}

        {error && (
          <div className="banner banner-peligro mb-3 flex items-center gap-2">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        {/* ── 1 · EMPEZAR ── */}
        {paso === 0 && (
          <>
            <section className="tarjeta">
              <div className="titulo-tarjeta">CABECERA · COMO TU PLANTILLA</div>
              <div className="grid grid-cols-2 gap-2">
                <Campo etiqueta="Mesociclo" className="col-span-2">
                  <input className="w-full bg-transparent outline-0 font-semibold" value={cab.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} />
                </Campo>
                <Campo etiqueta="Nivel">
                  <select className="w-full bg-transparent outline-0 font-semibold" value={cab.nivel} onChange={(e) => cambiar({ nivel: e.target.value as Nivel })}>
                    <option value="INICIADO/A">Iniciado/a</option>
                    <option value="INTERMEDIO">Intermedio</option>
                    <option value="AVANZADO/A">Avanzado/a</option>
                  </select>
                </Campo>
                <Campo etiqueta="Orden de sesiones">
                  <select className="w-full bg-transparent outline-0 font-semibold" value={cab.orden} onChange={(e) => cambiar({ orden: e.target.value as CabeceraMeso["orden"] })}>
                    <option>Secuencial</option>
                    <option>Semanal</option>
                  </select>
                </Campo>
                <Campo etiqueta="Sesiones / semana">
                  <Numero valor={cab.sesiones} min={1} max={7} onChange={(n) => cambiar({ sesiones: n, descansos: Math.max(0, 7 - n) })} />
                </Campo>
                <Campo etiqueta="Descansos / micro">
                  <Numero valor={cab.descansos} min={0} max={6} onChange={(n) => cambiar({ descansos: n })} />
                </Campo>
                <Campo etiqueta="Semanas (micros)">
                  <Numero valor={cab.semanas} min={1} max={16} onChange={(n) => cambiar({ semanas: n })} />
                </Campo>
                <Campo etiqueta="Empieza">
                  <select className="w-full bg-transparent outline-0 font-semibold" value={cab.cuando} onChange={(e) => cambiar({ cuando: e.target.value as CabeceraMeso["cuando"] })}>
                    {rutina && <option value="al_terminar">Al acabar este</option>}
                    <option value="ya">Hoy</option>
                  </select>
                </Campo>
                <Campo etiqueta="Objetivo del meso" className="col-span-2">
                  <textarea className="w-full bg-transparent outline-0 text-[14px] resize-y min-h-[60px]" value={cabEf.objetivo} onChange={(e) => { setObjTocado(true); cambiar({ objetivo: e.target.value }); }} placeholder="Qué buscas en este bloque (lo ve en su hoja)" />
                </Campo>
                <Campo etiqueta="Objetivo macro" className="col-span-2">
                  <textarea className="w-full bg-transparent outline-0 text-[14px] resize-y min-h-[52px]" value={cab.macro} onChange={(e) => cambiar({ macro: e.target.value })} />
                </Campo>
                <Campo etiqueta="Comentarios para el cliente" className="col-span-2">
                  <textarea className="w-full bg-transparent outline-0 text-[14px] resize-y min-h-[60px]" value={cab.comentarios} onChange={(e) => cambiar({ comentarios: e.target.value })} />
                </Campo>
              </div>
            </section>

            <section className="tarjeta">
              <div className="titulo-tarjeta">¿DE DÓNDE PARTO?</div>
              {rutina && (
                <Opcion on={origen === "anterior"} onClick={() => setOrigen("anterior")} icono="↻" titulo={`De «${rutina.nombre}»`} etiqueta="recomendado">
                  Mismos días, ejercicios y series: cambias los que quieras. Si te apetece, un botón te propone uno nuevo para cada uno (mismo músculo, que no haya hecho).
                </Opcion>
              )}
              {plantillas.length > 0 && (
                <Opcion on={origen === "plantilla"} onClick={() => setOrigen("plantilla")} icono="▦" titulo="De una plantilla">
                  {origen === "plantilla" ? (
                    <select className="input !mt-1.5 !py-2" value={plantillaId ?? ""} onChange={(e) => setPlantillaId(e.target.value)} onClick={(e) => e.stopPropagation()}>
                      {plantillas.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nombre}
                        </option>
                      ))}
                    </select>
                  ) : (
                    "Las que tienes guardadas en Plantillas."
                  )}
                </Opcion>
              )}
              <Opcion
                on={false}
                onClick={() => {
                  onCerrar();
                  onConIA();
                }}
                icono="✦"
                titulo="Borrador con IA"
              >
                Le dices el objetivo con tus palabras y te deja la rutina hecha para revisarla.
              </Opcion>
              <Opcion on={origen === "blanco"} onClick={() => setOrigen("blanco")} icono="＋" titulo="En blanco">
                {cab.sesiones} días vacíos, como abrir la plantilla MESOCICLO vacía.
              </Opcion>
            </section>
            <button className="cta" onClick={() => void abrirHoja()} disabled={cargando}>
              {cargando ? "Cargando…" : dias.length ? "Volver a la hoja →" : "Abrir la hoja →"}
            </button>
            {dias.length > 0 && (
              <button className="ghost w-full" onClick={() => void abrirHoja()}>
                Rehacer la hoja desde lo elegido
              </button>
            )}
          </>
        )}

        {/* ── 2 · LA HOJA ── (en el ordenador, con el meso viejo a la izquierda) */}
        {paso === 1 && dia && (
          <div className={conViejo ? "lg:grid lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:gap-6 lg:items-start" : ""}>
            {conViejo && rutina && (
              <aside className="hidden lg:block sticky top-[104px] max-h-[calc(100dvh-120px)] overflow-y-auto pr-1">
                <PanelViejo
                  rutina={rutina}
                  viejo={viejo}
                  idx={diaViejoIdx}
                  onIdx={(i) => setDiaViejoManual({ para: diaOn, idx: i })}
                  compara={compara}
                  diaNuevo={dia.nombre}
                  onCopiarDia={copiarDiaViejo}
                  onCopiarEj={copiarEjViejo}
                />
              </aside>
            )}
            <div className="min-w-0">
            {conViejo && (
              <div className="lg:hidden mb-2">
                <button className="chip w-full !flex items-center justify-center gap-1.5" onClick={() => setVerViejo(true)}>
                  <History size={14} /> Ver «{rutina?.nombre}» (el viejo)
                </button>
              </div>
            )}
            <div className="flex gap-1.5 overflow-x-auto scroll-sin-barra pb-1 mb-2 -mx-4 px-4">
              {dias.map((d, i) => (
                <button
                  key={d.uid}
                  className={`shrink-0 text-left rounded-[12px] border px-3 py-1.5 ${i === diaOn ? "border-acento bg-acento/10" : "border-borde-2 bg-campo"}`}
                  onClick={() => {
                    setDiaOn(i);
                    setMenu(null);
                    setRapido(null);
                  }}
                >
                  <span className={`block text-[13px] font-semibold whitespace-nowrap ${i === diaOn ? "text-acento" : ""}`}>{d.nombre || `Día ${i + 1}`}</span>
                  <span className="block text-[11px] text-atenuado whitespace-nowrap">
                    {d.ejercicios.length} ej · {d.ejercicios.reduce((a, e) => a + e.series.filter((x) => x.tipo !== "calentamiento").length, 0)} series{d.opcional ? " · extra" : ""}
                  </span>
                </button>
              ))}
              <button
                className="shrink-0 rounded-[12px] border border-dashed border-borde-2 px-3 text-atenuado text-[13px]"
                onClick={() => {
                  setDias((ds) => [...ds, { uid: uid(), nombre: `Día ${ds.length + 1}`, opcional: false, ejercicios: [] }]);
                  setDiaOn(dias.length);
                }}
              >
                ＋ Día
              </button>
            </div>

            <div className="flex items-center gap-2 mb-2">
              <input className="input !py-2 flex-1 !font-semibold" value={dia.nombre} onChange={(e) => setDia((d) => ({ ...d, nombre: e.target.value }))} aria-label="Nombre del día" />
              <button className={`chip shrink-0 ${dia.opcional ? "chip-activo" : ""}`} onClick={() => setDia((d) => ({ ...d, opcional: !d.opcional }))} title="Día extra: no cuenta en su objetivo semanal">
                Extra
              </button>
              <button
                className="mini mini-peligro shrink-0"
                aria-label="Quitar día"
                onClick={() => {
                  if (!confirm(`¿Quitar «${dia.nombre}»?`)) return;
                  setDias((ds) => ds.filter((_, i) => i !== diaOn));
                  setDiaOn(Math.max(0, diaOn - 1));
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>

            {origen === "anterior" && rutina && (
              <button className="chip w-full !flex items-center justify-center gap-1.5 mb-2.5 !text-acento !border-acento/40" onClick={proponerTodo}>
                <RefreshCw size={14} /> Proponer ejercicios nuevos para todos los días
              </button>
            )}
            {rutina && compara && (
              <button className="chip w-full !flex items-center justify-center gap-1.5 mb-2.5" onClick={rellenarCargas}>
                <Weight size={14} /> Rellenar cargas desde el meso anterior
              </button>
            )}
            {aviso && (
              <div className="flex items-center gap-2 rounded-[12px] border border-acento/40 bg-acento/10 px-3 py-2 mb-2.5 text-[13px]">
                <span className="flex-1 min-w-0">{aviso}</span>
                {puedeDeshacer > 0 && /cambiados/.test(aviso) && (
                  <button className="mini !text-acento shrink-0 !flex items-center gap-1" onClick={deshacer}>
                    <Undo2 size={13} /> Deshacer
                  </button>
                )}
                <button className="ghost !px-1 shrink-0" onClick={() => setAviso(null)} aria-label="Cerrar aviso">
                  <X size={14} />
                </button>
              </div>
            )}

            {dia.ejercicios.map((e, i) => (
              <div key={e.uid} className="bg-panel border border-borde rounded-[14px] px-3 py-2.5 mb-2">
                <div className="flex gap-2.5 items-start">
                  <span className="w-[22px] h-[22px] rounded-[7px] bg-campo border border-borde-2 grid place-items-center text-[11.5px] font-bold text-atenuado shrink-0 mt-0.5">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-[14px] leading-snug break-words">{e.nombre}</div>
                    <div className="flex gap-x-2 gap-y-0.5 flex-wrap text-[11.5px] text-atenuado mt-0.5">
                      <span>{e.grupo}</span>
                      {porId.get(e.ejercicio_id)?.video_url || e.video ? <span className="text-verde">▶ vídeo</span> : <span className="text-aviso">sin vídeo</span>}
                      {historial.has(e.ejercicio_id) && <span className="text-aviso">ya en {historial.get(e.ejercicio_id)}</span>}
                      {e.antes && !lineaAntes(e) && (
                        <button
                          className="text-acento underline-offset-2 hover:underline"
                          onClick={() => {
                            const a = porId.get(e.antes!.id);
                            setEj(e.uid, (x) => ({ ...x, ejercicio_id: e.antes!.id, nombre: e.antes!.nombre, grupo: a?.grupo_muscular ?? x.grupo, video: a?.video_url ?? null, antes: null }));
                          }}
                        >
                          antes: {e.antes.nombre} · deshacer
                        </button>
                      )}
                    </div>
                    {(() => {
                      const a = lineaAntes(e);
                      return a ? (
                        <div className={`text-[11.5px] leading-snug mt-1 rounded-[8px] px-2 py-1 break-words ${a.ojo ? "bg-aviso/10 text-aviso" : "bg-campo text-atenuado"}`}>
                          {a.texto}
                          {e.antes && (
                            <button
                              className="text-acento font-semibold ml-1.5"
                              onClick={() => {
                                const p = porId.get(e.antes!.id);
                                setEj(e.uid, (x) => ({ ...x, ejercicio_id: e.antes!.id, nombre: e.antes!.nombre, grupo: p?.grupo_muscular ?? x.grupo, video: p?.video_url ?? null, antes: null }));
                              }}
                            >
                              · volver al de antes
                            </button>
                          )}
                        </div>
                      ) : null;
                    })()}
                    {e.series.some((x) => x.tipo !== "calentamiento") && (
                      <div className="flex items-center gap-2 mt-1.5 text-[11.5px] text-atenuado flex-wrap">
                        <label className="inline-flex items-center gap-1.5">
                          <Weight size={12} />
                          Carga S1
                          <input
                            className="input !py-0.5 !px-1.5 !w-[64px] !text-[12.5px] tabular-nums text-center"
                            inputMode="decimal"
                            placeholder="kg"
                            value={kgVigente(e) === null && e.kgDe && e.kgDe !== e.ejercicio_id ? "" : (e.kgInicio ?? "")}
                            onChange={(ev) => {
                              const v = ev.target.value.replace(/[^\d.,]/g, "");
                              setEj(e.uid, (x) => ({ ...x, kgInicio: v, kgDe: x.ejercicio_id, kgOrigen: null }));
                            }}
                            aria-label={`Carga de partida de ${e.nombre}`}
                          />
                          kg
                        </label>
                        {kgVigente(e) !== null && e.kgOrigen && <span className="break-words">· {e.kgOrigen}</span>}
                      </div>
                    )}
                  </div>
                  <button className="mini !px-2 shrink-0" title="Escritura rápida" onClick={() => setRapido(rapido?.uid === e.uid ? null : { uid: e.uid, texto: textoSeries(e.series), error: false })}>
                    <Zap size={14} className="text-acento" />
                  </button>
                  <button className="mini !px-2 shrink-0" onClick={() => setMenu(menu === e.uid ? null : e.uid)} aria-label="Más">
                    ⋯
                  </button>
                </div>

                {menu === e.uid && (
                  <div className="flex gap-1.5 flex-wrap mt-2 ml-[32px]">
                    <button className="mini" disabled={i === 0} onClick={() => setDia((d) => ({ ...d, ejercicios: mover(d.ejercicios, i, -1) }))}>
                      <ArrowUp size={13} />
                    </button>
                    <button className="mini" disabled={i === dia.ejercicios.length - 1} onClick={() => setDia((d) => ({ ...d, ejercicios: mover(d.ejercicios, i, 1) }))}>
                      <ArrowDown size={13} />
                    </button>
                    <button
                      className="mini"
                      onClick={() => {
                        setBuscador({ modo: "cambiar", ej: e.uid });
                        setQ("");
                      }}
                    >
                      Cambiar por otro
                    </button>
                    <button className="mini mini-peligro" onClick={() => setDia((d) => ({ ...d, ejercicios: d.ejercicios.filter((x) => x.uid !== e.uid) }))}>
                      Quitar
                    </button>
                  </div>
                )}

                <div className="flex gap-1.5 flex-wrap mt-2 ml-[32px]">
                  {e.series.map((x, j) => (
                    <button key={j} className="bg-campo border border-borde-2 rounded-[9px] px-2 py-1 text-[12.5px] leading-tight text-center tabular-nums min-w-[46px]" onClick={() => setSerie({ ej: e.uid, i: j })}>
                      {x.reps ? x.reps.replace("-", "–") : "?"}
                      <span className={`block text-[10px] ${x.tipo === "calentamiento" ? "text-atenuado" : !x.rir ? "text-aviso" : x.rir === "0" ? "text-peligro" : "text-atenuado"}`}>{etiquetaRir(x)}</span>
                    </button>
                  ))}
                  <button
                    className="border border-dashed border-borde-2 rounded-[9px] px-2 py-1 text-[12.5px] text-atenuado leading-tight"
                    onClick={() => setEj(e.uid, (x) => ({ ...x, series: [...x.series, { ...(x.series[x.series.length - 1] ?? { reps: "8-10", rir: "1", tipo: "efectiva" }) }] }))}
                  >
                    ＋<span className="block text-[10px]">serie</span>
                  </button>
                </div>

                {rapido?.uid === e.uid && (
                  <div className="ml-[32px] mt-2">
                    <div className="flex gap-1.5">
                      <input
                        autoFocus
                        className={`flex-1 min-w-0 bg-campo border rounded-[9px] px-2.5 py-1.5 text-[13.5px] outline-0 tabular-nums ${rapido.error ? "border-peligro" : "border-acento"}`}
                        value={rapido.texto}
                        onChange={(ev) => setRapido({ ...rapido, texto: ev.target.value, error: false })}
                        onKeyDown={(ev) => ev.key === "Enter" && aplicarRapido()}
                        inputMode="text"
                        autoCapitalize="off"
                        autoCorrect="off"
                      />
                      <button className="mini !text-acento" onClick={aplicarRapido}>
                        OK
                      </button>
                    </div>
                    <div className={`text-[11px] mt-1 ${rapido.error ? "text-peligro" : "text-atenuado"}`}>
                      {rapido.error ? "No lo entiendo. Ejemplos: " : ""}«3× 8-10@1» · «6-8@0, 8-10@P» · «+1»
                    </div>
                  </div>
                )}

                <input
                  className="w-full bg-transparent outline-0 text-[12.5px] text-texto-2 placeholder:text-atenuado mt-1.5 ml-[32px] pr-8"
                  style={{ width: "calc(100% - 32px)" }}
                  value={e.notas}
                  placeholder="✎ Añadir observación"
                  onChange={(ev) => setEj(e.uid, (x) => ({ ...x, notas: ev.target.value }))}
                />
              </div>
            ))}

            <button
              className="w-full border border-dashed border-borde-2 rounded-[14px] px-3 py-3 text-atenuado text-[14px] text-left mb-3 flex items-center gap-2"
              onClick={() => {
                setBuscador({ modo: "anadir" });
                setQ("");
              }}
            >
              <Plus size={16} /> Añadir ejercicio
            </button>

            <section className="tarjeta">
              <div className="titulo-tarjeta">SERIES EFECTIVAS POR SEMANA</div>
              <div className="grid gap-x-2 gap-y-1.5 items-center text-[12px]" style={{ gridTemplateColumns: "auto 1fr auto" }}>
                {[...vol.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([g, n]) => (
                    <FilaVol key={g} g={g} n={n} max={Math.max(20, ...vol.values())} antes={rutina ? volAntes.get(g) ?? 0 : null} />
                  ))}
              </div>
              <div className="text-[11.5px] text-atenuado mt-2">En ámbar, más de 20 a la semana.{rutina ? " Entre paréntesis, las del meso actual." : ""}</div>
            </section>

            <div className="fixed bottom-0 inset-x-0 z-30 bg-gradient-to-t from-fondo via-fondo to-transparent pt-6 px-4" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}>
              <div className={conViejo ? "max-w-[640px] mx-auto lg:max-w-[1140px] lg:pl-[484px]" : "max-w-[640px] mx-auto"}>
                <button className="cta !mb-1" onClick={() => setPaso(2)}>
                  Semanas →
                </button>
                <div className="flex items-center justify-center gap-2 flex-wrap text-[11.5px] text-center">
                  <span className="text-verde">
                    ✓ Borrador guardado {guardadoEn === "cuenta" ? "en tu cuenta (lo sigues desde el móvil o el ordenador)" : "en este dispositivo"} ·{" "}
                    {visible ? `${nombreCliente.split(" ")[0]} lo ve` : `${nombreCliente.split(" ")[0]} aún no lo ve`}
                  </span>
                  <button className={`chip !py-0.5 !text-[11.5px] ${visible ? "chip-activo" : ""}`} onClick={() => void alternarVisible()}>
                    {visible ? "Dejar de enseñarlo" : `Enseñárselo a ${nombreCliente.split(" ")[0]}`}
                  </button>
                </div>
                {avisoVisible && <div className="text-[11.5px] text-atenuado text-center mt-0.5">{avisoVisible}</div>}
              </div>
            </div>
            </div>
          </div>
        )}

        {/* ── 3 · SEMANAS ── */}
        {paso === 2 && (
          <>
            <section className="tarjeta">
              <div className="titulo-tarjeta">CÓMO AVANZAN LAS SEMANAS</div>
              <div className="flex items-center gap-3 mb-2">
                <span className="flex-1 text-[14px]">Semanas del mesociclo</span>
                <Numero valor={cab.semanas} min={1} max={16} onChange={(n) => cambiar({ semanas: n })} />
              </div>
              <label className="flex items-center gap-3 py-2 cursor-pointer">
                <span className="flex-1 text-[14px]">
                  Última semana de descarga
                  <span className="block text-[12px] text-atenuado">−1 serie por ejercicio y RIR +2</span>
                </span>
                <input type="checkbox" className="w-5 h-5 accent-[#29abe2]" checked={cab.descarga} onChange={(e) => cambiar({ descarga: e.target.checked })} />
              </label>
              <div className="mt-2">
                {Array.from({ length: cab.semanas }, (_, k) => k + 1).map((sm) => {
                  const desc = cab.descarga && cab.semanas > 1 && sm === cab.semanas;
                  return (
                    <div key={sm} className="grid items-center gap-2.5 py-2 border-b border-borde last:border-0" style={{ gridTemplateColumns: "44px 1fr" }}>
                      <span className={`text-center font-bold text-[14px] rounded-[10px] border py-1 ${sm === 1 ? "border-acento text-acento" : "border-borde-2 bg-campo"}`}>S{sm}</span>
                      <span className="text-[13px] leading-snug">
                        {sm === 1 ? (
                          <>
                            <b>La hoja que has hecho</b>
                            <span className="block text-[11.5px] text-atenuado">Base: las demás salen de aquí, como las fórmulas de MICRO_02, 03…</span>
                          </>
                        ) : desc ? (
                          <>
                            <span className="text-[10.5px] font-bold rounded-[6px] px-1.5 py-px mr-1.5 bg-verde/15 text-verde">descarga</span>−1 serie y RIR +2
                          </>
                        ) : (
                          <>
                            <span className="text-[10.5px] font-bold rounded-[6px] px-1.5 py-px mr-1.5 bg-acento/15 text-acento">= S1</span>Igual que la S1
                          </>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="text-[11.5px] text-atenuado mt-2">Para cambiar algo de una semana concreta, hazlo después en el editor de la rutina, semana a semana.</div>
            </section>

            <section className="tarjeta">
              <div className="titulo-tarjeta">VISTA HOJA</div>
              <select className="input !py-2 mb-2" value={diaMatriz} onChange={(e) => setDiaMatriz(Number(e.target.value))}>
                {dias.map((d, i) => (
                  <option key={d.uid} value={i}>
                    {d.nombre}
                  </option>
                ))}
              </select>
              <div className="overflow-x-auto border border-borde rounded-[12px]" style={{ width: 0, minWidth: "100%" }}>
                <table className="border-collapse text-[12px] tabular-nums">
                  <thead>
                    <tr>
                      <th className="sticky left-0 bg-campo text-left text-atenuado font-semibold text-[10.5px] px-2 py-1.5 border-b border-r border-borde">Ejercicio</th>
                      {Array.from({ length: cab.semanas }, (_, k) => (
                        <th key={k} className="bg-campo text-atenuado font-semibold text-[10.5px] px-2 py-1.5 border-b border-borde">
                          S{k + 1}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(dias[diaMatriz]?.ejercicios ?? []).map((e, j) => (
                      <tr key={e.uid}>
                        <td className="sticky left-0 bg-panel text-texto-2 font-semibold px-2 py-1.5 border-b border-r border-borde max-w-[140px] truncate">{e.nombre}</td>
                        {Array.from({ length: cab.semanas }, (_, k) => {
                          const sem = diasDeSemana(dias, k + 1, cab)[diaMatriz]?.ejercicios[j];
                          const igual = k > 0 && sem && resumenSemana(sem) === resumenSemana(diasDeSemana(dias, k, cab)[diaMatriz].ejercicios[j]);
                          return (
                            <td key={k} className={`px-2 py-1.5 border-b border-borde text-center whitespace-nowrap ${igual ? "text-[#56626c]" : k > 0 ? "text-aviso font-bold" : ""}`}>
                              {sem ? (igual ? "=" : resumenSemana(sem)) : ""}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="text-[11.5px] text-atenuado mt-2">«3 · 2/1/1» = 3 series con RIR 2, 1 y 1 · «=» igual que la semana anterior.</div>
            </section>
            <button className="cta" onClick={() => setPaso(3)}>
              Revisar y enviar →
            </button>
          </>
        )}

        {/* ── 4 · ENVIAR ── */}
        {paso === 3 && (
          <>
            <section className="tarjeta">
              <div className="titulo-tarjeta">ANTES DE CREARLO</div>
              <Check1 ok={repetidos.length === 0} texto={repetidos.length ? `${repetidos.length} ${repetidos.length === 1 ? "ejercicio ya lo ha hecho" : "ejercicios ya los ha hecho"} en otro meso` : "Ningún ejercicio repetido de mesos anteriores"}>
                {repetidos.map(({ d, e }) => `${e.nombre} (${d.nombre} · ${historial.get(e.ejercicio_id)})`)}
              </Check1>
              <Check1 ok={sinVideo.length === 0} texto={sinVideo.length ? `${sinVideo.length} sin vídeo de técnica` : `Los ${todos.length} ejercicios tienen vídeo`}>
                {sinVideo.map(({ d, e }) => `${e.nombre} (${d.nombre})`)}
              </Check1>
              <Check1 ok={sinRir.length === 0 && sinSeries.length === 0} texto={sinRir.length || sinSeries.length ? "Hay series sin RIR o ejercicios sin series" : "Todas las series llevan RIR"}>
                {[...sinRir.map(({ d, e }) => `${e.nombre} (${d.nombre}): falta RIR`), ...sinSeries.map(({ d, e }) => `${e.nombre} (${d.nombre}): sin series`)]}
              </Check1>
              {rutina && (
                <Check1 ok={cambiosVol.length === 0} texto={cambiosVol.length ? "Cambia bastante el volumen respecto al meso actual" : "Volumen parecido al meso actual"}>
                  {cambiosVol.map((x) => `${x.g}: ${x.n} series/semana (${x.n > x.a ? "+" : ""}${x.n - x.a})`)}
                </Check1>
              )}
            </section>

            <section className="tarjeta">
              <div className="titulo-tarjeta">MENSAJE PARA {nombreCliente.split(" ")[0].toUpperCase()} · WHATSAPP</div>
              <textarea
                className="w-full bg-[#0b1f17] border border-[#1d4a35] rounded-[14px] p-3 text-[13.5px] leading-relaxed outline-0 resize-y"
                rows={Math.min(14, textoWA.split("\n").length + 1)}
                value={textoWA}
                onChange={(e) => setMensaje(e.target.value)}
              />
              <div className="flex gap-2 mt-2">
                <button
                  className="chip flex-1 flex items-center justify-center gap-1.5"
                  onClick={() => {
                    void navigator.clipboard.writeText(textoWA);
                    setCopiado(true);
                    setTimeout(() => setCopiado(false), 1500);
                  }}
                >
                  {copiado ? <Check size={14} /> : <Copy size={14} />} {copiado ? "Copiado" : "Copiar"}
                </button>
                <a className="chip flex-1 flex items-center justify-center" href={`https://wa.me/?text=${encodeURIComponent(textoWA)}`} target="_blank" rel="noreferrer">
                  Abrir WhatsApp
                </a>
              </div>
            </section>

            <label className="flex items-center gap-3 px-1 py-2 mb-2 cursor-pointer text-[14px]">
              <input type="checkbox" className="w-5 h-5 accent-[#29abe2]" checked={comoPlantilla} onChange={(e) => setComoPlantilla(e.target.checked)} />
              Guardarlo también como plantilla
            </label>
            <button className="cta flex items-center justify-center gap-2" onClick={() => void crear()} disabled={cargando || !cab.nombre.trim()}>
              <Sparkles size={16} />
              {cargando ? "Creando…" : `Crear ${cab.nombre.trim() || "mesociclo"}`}
            </button>
            <div className="text-[12px] text-atenuado text-center">
              {cab.cuando === "al_terminar" && rutina
                ? `Empezará solo cuando termine la semana ${total} de «${rutina.nombre}».`
                : "Lo verá al momento y le llegará un aviso."}
            </div>
          </>
        )}
      </div>

      {/* El meso viejo en el móvil: encima, sin salir de la hoja */}
      {verViejo && rutina && dia && (
        <Hoja onCerrar={() => setVerViejo(false)}>
          <PanelViejo
            rutina={rutina}
            viejo={viejo}
            idx={diaViejoIdx}
            onIdx={(i) => setDiaViejoManual({ para: diaOn, idx: i })}
            compara={compara}
            diaNuevo={dia.nombre}
            onCopiarDia={() => {
              copiarDiaViejo();
              setVerViejo(false);
            }}
            onCopiarEj={copiarEjViejo}
          />
        </Hoja>
      )}

      {/* Editar una serie */}
      {serie && serieAbierta && s && (
        <Hoja onCerrar={() => setSerie(null)}>
          <div className="font-bold text-[15.5px] break-words">{serieAbierta.nombre}</div>
          <div className="text-atenuado text-[12.5px] mb-3">Serie {serie.i + 1} de {serieAbierta.series.length}</div>
          <EditorSerie
            serie={s}
            onChange={(n, todas) =>
              setEj(serieAbierta.uid, (x) => ({ ...x, series: x.series.map((y, k) => (todas ? (y.tipo === "calentamiento" && n.tipo !== "calentamiento" ? y : { ...n }) : k === serie.i ? n : y)) }))
            }
          />
          <button className="cta !mt-3" onClick={() => setSerie(null)}>
            Listo
          </button>
          <button
            className="ghost ghost-peligro w-full"
            onClick={() => {
              setEj(serieAbierta.uid, (x) => ({ ...x, series: x.series.filter((_, k) => k !== serie.i) }));
              setSerie(null);
            }}
          >
            Quitar serie
          </button>
        </Hoja>
      )}

      {/* Buscar ejercicio (añadir o cambiar) */}
      {buscador && (
        <Hoja onCerrar={() => setBuscador(null)}>
          <div className="font-bold text-[15.5px] mb-2">{buscador.modo === "anadir" ? `Añadir a ${dia?.nombre ?? "el día"}` : `Cambiar «${dia?.ejercicios.find((x) => x.uid === buscador.ej)?.nombre ?? ""}»`}</div>
          <div className="relative mb-2">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-atenuado" />
            <input autoFocus className="input !pl-9" placeholder="Escribe «remo», «femoral», «polea»…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {buscador.modo === "cambiar" && !q.trim() && resultados.length > 0 && <div className="text-[11.5px] text-atenuado mb-1">Mismo músculo, que no esté ya en la hoja:</div>}
          <div className="border border-borde-2 rounded-[12px] overflow-hidden">
            {resultados.map((ej) => (
              <button key={ej.id} className="w-full flex justify-between gap-2 px-3 py-2.5 border-b border-borde last:border-0 text-left text-[13.5px]" onClick={() => elegirEjercicio(ej)}>
                <span className={`min-w-0 break-words ${historial.has(ej.id) ? "text-atenuado" : ""}`}>{ej.nombre}</span>
                <span className="shrink-0 text-[11px] text-right leading-tight">
                  <span className="block text-atenuado">{ej.grupo_muscular}</span>
                  {historial.has(ej.id) ? <span className="block text-aviso">ya en {historial.get(ej.id)}</span> : ej.video_url ? <span className="block text-verde">▶</span> : <span className="block text-aviso">sin vídeo</span>}
                </span>
              </button>
            ))}
            {resultados.length === 0 && <div className="px-3 py-3 text-[13px] text-atenuado">{q.trim().length < 2 ? "Escribe al menos 2 letras." : "No hay ninguno con ese nombre en la biblioteca."}</div>}
          </div>
        </Hoja>
      )}
    </div>
  );
}

/** El meso viejo, solo para ver: lo que pautaste y lo que hizo, día a día */
function PanelViejo({
  rutina,
  viejo,
  idx,
  onIdx,
  compara,
  diaNuevo,
  onCopiarDia,
  onCopiarEj,
}: {
  rutina: RutinaUI;
  viejo: DiaMeso[];
  idx: number;
  onIdx: (i: number) => void;
  compara: ComparaMeso | null;
  diaNuevo: string;
  onCopiarDia: () => void;
  onCopiarEj: (e: EjMeso) => void;
}) {
  const d = viejo[idx];
  return (
    <section className="rounded-[16px] border border-borde bg-campo/60 p-3">
      <div className="flex items-center gap-2">
        <History size={16} className="text-atenuado shrink-0" />
        <span className="flex-1 min-w-0 font-semibold text-[14px] break-words">{rutina.nombre} · el viejo</span>
        <span className="text-[10.5px] text-atenuado border border-borde-2 rounded-full px-2 py-px shrink-0">solo ver</span>
      </div>
      <div className="text-[11.5px] text-atenuado mt-0.5 mb-2">
        {compara
          ? compara.ultimaSemana
            ? `Hasta la S${compara.ultimaSemana}: ${compara.entrenos} de ${compara.entrenosPautados} entrenos · pauta de la S1`
            : "Aún no ha entrenado este meso · pauta de la S1"
          : "Cargando lo que hizo…"}
      </div>
      <div className="flex gap-1.5 overflow-x-auto scroll-sin-barra pb-1 mb-2">
        {viejo.map((x, i) => (
          <button
            key={x.uid}
            className={`shrink-0 rounded-[10px] border px-2.5 py-1 text-[12px] whitespace-nowrap ${i === idx ? "border-acento bg-acento/10 text-acento font-semibold" : "border-borde-2 bg-panel text-atenuado"}`}
            onClick={() => onIdx(i)}
          >
            {x.nombre}
          </button>
        ))}
      </div>
      {d?.ejercicios.map((e) => {
        const r = compara?.porEjercicio.get(e.ejercicio_id);
        const salt = saltadas(r);
        const res = textoResultado(r);
        return (
          <div key={e.uid} className="flex gap-2 items-start border-t border-borde py-2">
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-semibold leading-snug break-words">{e.nombre}</div>
              <div className="text-[11.5px] text-atenuado">{pautaCorta(e.series)}</div>
              {res && <div className={`text-[11.5px] ${r?.estancadoDesde ? "text-aviso" : r?.pct && r.pct > 0 ? "text-verde" : "text-atenuado"}`}>{res}</div>}
              {salt >= 2 && r && <div className="text-[11.5px] text-aviso">Lo saltó {salt} de {r.pautadas} semanas</div>}
              {r && r.pautadas > 0 && r.hechas === 0 && salt < 2 && <div className="text-[11.5px] text-aviso">No lo ha hecho</div>}
            </div>
            <button className="mini !px-2 shrink-0" title={`Añadir a «${diaNuevo}»`} aria-label={`Añadir ${e.nombre} a ${diaNuevo}`} onClick={() => onCopiarEj(e)}>
              <Plus size={13} />
            </button>
          </div>
        );
      })}
      {d && (
        <button className="chip w-full !flex items-center justify-center gap-1.5 mt-1" onClick={onCopiarDia}>
          <Copy size={13} /> Copiar «{d.nombre}» a «{diaNuevo}»
        </button>
      )}
    </section>
  );
}

function mover<T>(l: T[], i: number, d: number): T[] {
  const j = i + d;
  if (j < 0 || j >= l.length) return l;
  const n = [...l];
  [n[i], n[j]] = [n[j], n[i]];
  return n;
}

function Campo({ etiqueta, className = "", children }: { etiqueta: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block bg-campo border border-borde-2 rounded-[12px] px-2.5 py-2 ${className}`}>
      <span className="block text-[11px] text-atenuado leading-tight mb-0.5">{etiqueta}</span>
      {children}
    </label>
  );
}

function Numero({ valor, min, max, onChange }: { valor: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <span className="flex items-center gap-1">
      <button type="button" className="mini !px-2.5" onClick={() => onChange(Math.max(min, valor - 1))} aria-label="Menos">
        −
      </button>
      <span className="w-7 text-center font-bold tabular-nums">{valor}</span>
      <button type="button" className="mini !px-2.5" onClick={() => onChange(Math.min(max, valor + 1))} aria-label="Más">
        +
      </button>
    </span>
  );
}

function Opcion({ on, onClick, icono, titulo, etiqueta, children }: { on: boolean; onClick: () => void; icono: string; titulo: string; etiqueta?: string; children: React.ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === "Enter" && onClick()}
      className={`flex gap-3 items-start rounded-[14px] border p-3 mb-2 cursor-pointer ${on ? "border-acento bg-acento/[0.07]" : "border-borde-2 bg-campo"}`}
    >
      <span className="w-9 h-9 rounded-[10px] bg-[#16222b] grid place-items-center text-[17px] shrink-0">{icono}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-[14.5px] break-words">
          {titulo}
          {etiqueta && <span className="ml-1.5 text-[10.5px] font-bold text-fondo bg-verde rounded-[6px] px-1.5 py-px align-[1px]">{etiqueta}</span>}
        </span>
        <span className="block text-[12.5px] text-atenuado leading-snug">{children}</span>
      </span>
    </div>
  );
}

function FilaVol({ g, n, max, antes }: { g: string; n: number; max: number; antes: number | null }) {
  return (
    <>
      <span className="break-words">{g}</span>
      <span className="h-[7px] rounded bg-borde-2 overflow-hidden">
        <span className={`block h-full rounded ${n > 20 ? "bg-aviso" : "bg-acento"}`} style={{ width: `${(n / max) * 100}%` }} />
      </span>
      <span className="text-right tabular-nums text-texto-2 whitespace-nowrap">
        {n}
        {antes !== null && antes !== n && <span className="text-atenuado"> ({antes})</span>}
      </span>
    </>
  );
}

function Check1({ ok, texto, children }: { ok: boolean; texto: string; children: string[] }) {
  const [ver, setVer] = useState(false);
  return (
    <div className="py-1.5 text-[13.5px]">
      <button className="flex gap-2.5 items-start text-left w-full" onClick={() => setVer(!ver)} disabled={ok || children.length === 0}>
        <span className={`shrink-0 font-bold ${ok ? "text-verde" : "text-aviso"}`}>{ok ? "✓" : "!"}</span>
        <span className="flex-1">
          {texto}
          {!ok && children.length > 0 && <span className="text-acento text-[12px]"> · {ver ? "ocultar" : "ver"}</span>}
        </span>
      </button>
      {ver && (
        <ul className="ml-6 mt-1 text-[12.5px] text-atenuado list-disc pl-4">
          {children.map((c, i) => (
            <li key={i} className="break-words">
              {c}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Hoja({ onCerrar, children }: { onCerrar: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-end justify-center anim-fondo-aparece" onClick={onCerrar}>
      <div
        className="w-full max-w-[560px] max-h-[88dvh] overflow-y-auto overflow-x-hidden bg-panel border border-borde-2 rounded-t-[20px] p-4 anim-hoja-sube"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

function EditorSerie({ serie, onChange }: { serie: SerieMeso; onChange: (s: SerieMeso, todas: boolean) => void }) {
  const [todas, setTodas] = useState(false);
  const [min, max] = serie.reps.includes("-") ? serie.reps.split("-") : [serie.reps, ""];
  const tecnica = esRir(serie.rir) || !serie.rir ? null : serie.rir.toUpperCase();
  const poner = (c: Partial<SerieMeso>) => onChange({ ...serie, ...c }, todas);
  const reps = (a: string, b: string) => (b && b !== a ? `${a}-${b}` : a);
  return (
    <>
      <div className="grid grid-cols-3 gap-2 mb-3">
        <Campo etiqueta="Reps mín">
          <input className="w-full bg-transparent outline-0 font-bold text-[17px]" inputMode="numeric" value={min} onChange={(e) => poner({ reps: reps(e.target.value.replace(/\D/g, ""), max) })} />
        </Campo>
        <Campo etiqueta="Reps máx">
          <input className="w-full bg-transparent outline-0 font-bold text-[17px]" inputMode="numeric" value={max} onChange={(e) => poner({ reps: reps(min, e.target.value.replace(/\D/g, "")) })} />
        </Campo>
        <Campo etiqueta="RIR (o 1-2)">
          <input
            className="w-full bg-transparent outline-0 font-bold text-[17px]"
            value={tecnica ? "" : serie.rir}
            placeholder={tecnica ? "—" : ""}
            onChange={(e) => poner({ rir: e.target.value.replace(/[^\d-]/g, ""), tipo: serie.tipo === "calentamiento" ? "calentamiento" : "efectiva" })}
          />
        </Campo>
      </div>
      <div className="flex gap-1.5 flex-wrap mb-3">
        <button className={`chip ${!tecnica && serie.tipo !== "calentamiento" ? "chip-activo" : ""}`} onClick={() => poner({ rir: esRir(serie.rir) ? serie.rir : "1", tipo: "efectiva" })}>
          Normal
        </button>
        {TECNICAS.map((t) => (
          <button key={t.codigo} className={`chip ${tecnica === t.codigo ? "chip-activo" : ""}`} onClick={() => poner({ rir: t.codigo, tipo: t.codigo === "F" ? "fallo" : t.codigo === "D" ? "dropset" : "efectiva" })}>
            {t.etiqueta}
          </button>
        ))}
        <button className={`chip ${serie.tipo === "calentamiento" ? "chip-activo" : ""}`} onClick={() => poner({ tipo: "calentamiento", rir: "" })}>
          Calentamiento
        </button>
      </div>
      <label className="flex items-center gap-2.5 text-[13.5px] cursor-pointer">
        <input type="checkbox" className="w-5 h-5 accent-[#29abe2]" checked={todas} onChange={(e) => setTodas(e.target.checked)} />
        Aplicar los cambios a todas sus series
      </label>
    </>
  );
}
