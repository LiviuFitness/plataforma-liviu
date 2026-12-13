/**
 * Informe semanal (arriba de Revisiones y en el paso 1 de cada cliente):
 * un resumen de la semana y los avisos por tema — Dieta, Contactar,
 * Corregir datos y Entreno —, calculado solo con lo que han apuntado.
 * Nada de IA: reglas fijas, para que diga siempre lo mismo con los
 * mismos datos.
 */

export type TemaAviso = "dieta" | "contactar" | "datos" | "entreno";

export interface AvisoInforme {
  tema: TemaAviso;
  clienteId: string;
  nombre: string;
  avatar: string | null;
  texto: string;
  dato: string;
  sub: string | null;
}

export interface SuSemana {
  media: number | null;
  variacionPct: number | null;
  diasConPeso: number;
  entrenos: number;
  objetivoEntrenos: number;
  frase: string;
  sube: string[];
  estanca: string[];
  conto: string[];
  /** Objetivo de variación semanal (%) y cómo va respecto a él */
  ritmo: number;
  estadoRitmo: EstadoRitmo | null;
  /** Semanas seguidas sin avanzar hacia el objetivo */
  sinAvanzar: number;
  /** Ha contestado el formulario de esa semana */
  contesto: boolean;
}

/** Cómo va la media de peso frente al ritmo que tiene marcado. */
export type EstadoRitmo = "en-ritmo" | "rapido" | "lento" | "estancado" | "al-reves";

export function estadoDelRitmo(v: number, ritmo: number, sinAvanzar: number): EstadoRitmo {
  if (sinAvanzar >= 2) return "estancado";
  if (ritmo < 0) {
    if (v > 0.1) return "al-reves";
    if (v < ritmo - 0.5) return "rapido";
    if (v > ritmo / 2) return "lento";
    return "en-ritmo";
  }
  if (ritmo > 0) {
    if (v < -0.1) return "al-reves";
    if (v > ritmo + 0.5) return "rapido";
    if (v < ritmo / 2) return "lento";
    return "en-ritmo";
  }
  return Math.abs(v) > 0.6 ? "al-reves" : "en-ritmo";
}

export interface Informe {
  lunes: string;
  domingo: string;
  conPesos: number;
  clientes: number;
  pctEntrenos: number | null;
  avisos: AvisoInforme[];
  frase: string;
}

export interface EntradaCliente {
  id: string;
  nombre: string;
  avatar: string | null;
  ritmo: number;
  pesos: { fecha: string; peso: number | null }[];
  /** Fechas (Madrid, AAAA-MM-DD) de sus entrenos */
  entrenos: string[];
  objetivoEntrenos: number;
  semanaRutina: number | null;
  totalSemanas: number;
  /** clave de la pregunta → respuesta, de la semana del informe */
  respuestas: Record<string, string>;
  /** Respuestas de texto de la semana, con su pregunta corta */
  textos: { titulo: string; respuesta: string }[];
  /** Si ha contestado cualquier pregunta del formulario de la semana */
  contesto?: boolean;
  series: { fecha: string; ejercicioId: string; kg: number; reps: number }[];
  nombresEjercicio: Map<string, string>;
}

const DIA = 86_400_000;
const aUTC = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(a, m - 1, d);
};
const sumar = (iso: string, dias: number) => new Date(aUTC(iso) + dias * DIA).toISOString().slice(0, 10);
const lunesDeISO = (iso: string) => sumar(iso, -((new Date(aUTC(iso)).getUTCDay() + 6) % 7));
import { coma } from "./historial";
const pct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${coma(Math.abs(n), 2)} %`;
const NOMBRES_DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const e1rm = (kg: number, reps: number) => kg * (1 + reps / 30);

/** Media de peso por semana (lunes, en UTC: no depende de la zona horaria
 * de quien lo calcule) y variación % frente a la semana anterior con datos. */
function mediasSemanales(pesos: { fecha: string; peso: number | null }[]) {
  const por = new Map<string, number[]>();
  for (const p of pesos) {
    if (p.peso === null) continue;
    const k = lunesDeISO(p.fecha);
    por.set(k, [...(por.get(k) ?? []), Number(p.peso)]);
  }
  const lista = [...por.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([inicioSemana, xs]) => ({ inicioSemana, mediaPeso: xs.reduce((a, b) => a + b, 0) / xs.length }));
  return lista.map((s, i) => ({ ...s, variacionPct: i > 0 ? ((s.mediaPeso - lista[i - 1].mediaPeso) / lista[i - 1].mediaPeso) * 100 : null }));
}

/** Semana que se revisa: la en curso a partir del jueves; antes, la pasada. */
export function semanaDelInforme(hoy: string): string {
  const lunes = lunesDeISO(hoy);
  const dow = (new Date(aUTC(hoy)).getUTCDay() + 6) % 7; // 0 = lunes
  return dow >= 3 ? lunes : sumar(lunes, -7);
}

export function suSemana(c: EntradaCliente, lunes: string, hoy: string): { semana: SuSemana; avisos: AvisoInforme[] } {
  const domingo = sumar(lunes, 6);
  const cerrada = domingo < hoy;
  const avisos: AvisoInforme[] = [];
  const aviso = (tema: TemaAviso, texto: string, dato: string, sub: string | null = null) =>
    avisos.push({ tema, clienteId: c.id, nombre: c.nombre, avatar: c.avatar, texto, dato, sub });

  /* Peso */
  const semanas = mediasSemanales(c.pesos.filter((p) => p.fecha <= domingo));
  const esta = semanas.find((s) => s.inicioSemana === lunes) ?? null;
  const pesosSemana = c.pesos.filter((p) => p.peso !== null && p.fecha >= lunes && p.fecha <= domingo) as { fecha: string; peso: number }[];
  const diasConPeso = new Set(pesosSemana.map((p) => p.fecha)).size;

  let sinAvanzar = 0;
  if (esta && esta.variacionPct !== null) {
    for (let i = semanas.indexOf(esta); i >= 0; i--) {
      const v = semanas[i].variacionPct;
      if (v === null) break;
      const quieto = c.ritmo < 0 ? v > -0.1 : c.ritmo > 0 ? v < 0.1 : false;
      if (!quieto) break;
      sinAvanzar++;
    }
  }
  const objetivoTxt = `objetivo ${pct(c.ritmo)}/sem`;
  if (esta && esta.variacionPct !== null) {
    const v = esta.variacionPct;
    if (sinAvanzar >= 2) {
      aviso("dieta", `Media estancada ${sinAvanzar} semanas (${objetivoTxt})`, `${coma(esta.mediaPeso, 1)} kg`, pct(v));
    } else if (c.ritmo < 0 && v < c.ritmo - 0.5) {
      aviso("dieta", `Baja más rápido de lo previsto (${objetivoTxt})`, `${coma(esta.mediaPeso, 1)} kg`, pct(v));
    } else if (c.ritmo > 0 && v > c.ritmo + 0.5) {
      aviso("dieta", `Sube más rápido de lo previsto (${objetivoTxt})`, `${coma(esta.mediaPeso, 1)} kg`, pct(v));
    } else if (c.ritmo === 0 && Math.abs(v) > 0.6) {
      aviso("dieta", `Se aleja del mantenimiento`, `${coma(esta.mediaPeso, 1)} kg`, pct(v));
    }
  }

  /* Pesos que no cuadran: uno muy lejos de la mediana del resto */
  if (pesosSemana.length >= 3) {
    for (const p of pesosSemana) {
      const resto = pesosSemana.filter((x) => x !== p).map((x) => x.peso).sort((a, b) => a - b);
      const mediana = resto[Math.floor(resto.length / 2)];
      if (Math.abs(p.peso - mediana) > Math.max(2.5, mediana * 0.04)) {
        const dia = NOMBRES_DIA[(new Date(aUTC(p.fecha)).getUTCDay() + 6) % 7];
        aviso("datos", `El ${dia} apuntó ${coma(p.peso)} kg (el resto de días, ${coma(mediana)})`, coma(p.peso), dia);
        break;
      }
    }
  }

  /* Entrenos */
  const entrenos = new Set(c.entrenos.filter((f) => f >= lunes && f <= domingo)).size;
  const findeOCerrada = cerrada || [5, 6].includes((new Date(aUTC(hoy)).getUTCDay() + 6) % 7);
  if (diasConPeso === 0 && entrenos === 0) {
    aviso("contactar", cerrada ? "Sin pesos ni entrenos en toda la semana" : "Sin pesos ni entrenos desde el lunes", "—");
  } else if (c.objetivoEntrenos > 0 && findeOCerrada && entrenos <= c.objetivoEntrenos / 2) {
    aviso("contactar", `${entrenos} de ${c.objetivoEntrenos} entrenos hechos`, `${entrenos}/${c.objetivoEntrenos}`, "entrenos");
  }
  const motivacion = Number(c.respuestas.motivacion);
  const estres = Number(c.respuestas.estres);
  if (motivacion && motivacion <= 4) aviso("contactar", `Motivación ${motivacion}/10 en su revisión`, `${motivacion}/10`, "motivación");
  else if (estres && estres >= 8) aviso("contactar", `Estrés ${estres}/10 en su revisión`, `${estres}/10`, "estrés");

  /* Ejercicios: mejor serie de cada semana, las 3 últimas hasta esta */
  const sube: string[] = [];
  const estanca: string[] = [];
  const porEj = new Map<string, Map<string, { kg: number; reps: number }>>();
  for (const s of c.series) {
    if (s.fecha > domingo || s.fecha < sumar(lunes, -14)) continue;
    const sem = lunesDeISO(s.fecha);
    const m = porEj.get(s.ejercicioId) ?? new Map();
    const prev = m.get(sem);
    if (!prev || e1rm(s.kg, s.reps) > e1rm(prev.kg, prev.reps)) m.set(sem, { kg: s.kg, reps: s.reps });
    porEj.set(s.ejercicioId, m);
  }
  const serie = (x: { kg: number; reps: number }) => `${coma(x.kg, 2)} kg × ${x.reps}`;
  for (const [id, m] of porEj) {
    const nombre = c.nombresEjercicio.get(id);
    if (!nombre) continue;
    const s0 = m.get(sumar(lunes, -14));
    const s1 = m.get(sumar(lunes, -7));
    const s2 = m.get(lunes);
    if (s1 && s2 && e1rm(s2.kg, s2.reps) > e1rm(s1.kg, s1.reps) * 1.005) {
      sube.push(s2.kg !== s1.kg ? `${nombre}: ${coma(s1.kg, 2)} → ${serie(s2)}` : `${nombre}: ${serie(s1)} → ${serie(s2)}`);
    }
    if (s0 && s1 && s2 && e1rm(s2.kg, s2.reps) <= e1rm(s0.kg, s0.reps) * 1.005 && e1rm(s1.kg, s1.reps) <= e1rm(s0.kg, s0.reps) * 1.005) {
      const igual = s0.kg === s2.kg && s0.reps === s2.reps;
      const texto = igual ? `${nombre}: ${serie(s2)} las 3 últimas semanas` : `${nombre}: de ${serie(s0)} a ${serie(s2)} en 3 semanas`;
      estanca.push(texto);
      aviso(
        "entreno",
        igual ? `${nombre} estancado 3 semanas en ${serie(s2)}` : `${nombre} sin progresar en 3 semanas`,
        c.semanaRutina ? `S${c.semanaRutina}` : "—",
        c.semanaRutina ? `/${c.totalSemanas}` : null
      );
    }
  }

  /* Lo que contó */
  const conto: string[] = [];
  const escalas: [string, string][] = [
    ["dieta", "Dieta"],
    ["hambre", "Hambre"],
    ["sueno", "Sueño"],
    ["energia", "Energía"],
    ["estres", "Estrés"],
    ["motivacion", "Motivación"],
  ];
  const nums = escalas.filter(([k]) => c.respuestas[k]).map(([k, t]) => `${t} ${c.respuestas[k]}/10`);
  if (c.respuestas.pasos) nums.push(`${coma(Number(c.respuestas.pasos), 0)} pasos/día`);
  if (nums.length) conto.push(nums.join(" · "));
  for (const k of ["entrenos", "sobrecarga", "cardio"]) if (c.respuestas[k]) conto.push(c.respuestas[k]);
  for (const t of c.textos) conto.push(`${t.titulo}: «${t.respuesta}»`);

  /* La frase */
  const partes: string[] = [];
  if (c.objetivoEntrenos > 0) {
    partes.push(
      entrenos >= c.objetivoEntrenos
        ? `Ha cumplido los ${c.objetivoEntrenos} entrenos`
        : `Ha hecho ${entrenos} de ${c.objetivoEntrenos} entrenos`
    );
  } else if (entrenos > 0) partes.push(`Ha entrenado ${entrenos} ${entrenos === 1 ? "día" : "días"}`);
  partes.push(
    diasConPeso === 7 ? "apuntado el peso los 7 días" : diasConPeso === 0 ? "no ha apuntado el peso" : `apuntado el peso ${diasConPeso} ${diasConPeso === 1 ? "día" : "días"}`
  );
  let frase = partes.join(" y ") + ".";
  if (esta && esta.variacionPct !== null) {
    const v = esta.variacionPct;
    const como = Math.abs(v) < 0.1 ? "está igual que la semana pasada" : v < 0 ? `ha bajado un ${coma(Math.abs(v), 2)} %` : `ha subido un ${coma(v, 2)} %`;
    frase += ` La media ${como}`;
    frase += sinAvanzar >= 2 ? ` y lleva ${sinAvanzar} semanas sin ${c.ritmo < 0 ? "bajar" : "subir"}, con ${objetivoTxt.replace("objetivo", "objetivo de")}.` : `, con ${objetivoTxt.replace("objetivo", "objetivo de")}.`;
  }

  return {
    semana: {
      media: esta?.mediaPeso ?? null,
      variacionPct: esta?.variacionPct ?? null,
      diasConPeso,
      entrenos,
      objetivoEntrenos: c.objetivoEntrenos,
      frase,
      sube,
      estanca,
      conto,
      ritmo: c.ritmo,
      estadoRitmo: esta && esta.variacionPct !== null ? estadoDelRitmo(esta.variacionPct, c.ritmo, sinAvanzar) : null,
      sinAvanzar,
      contesto: c.contesto ?? (Object.keys(c.respuestas).length > 0 || c.textos.length > 0),
    },
    avisos,
  };
}

export function informe(clientes: EntradaCliente[], lunes: string, hoy: string, listosParaSubir: number): { informe: Informe; porCliente: Map<string, SuSemana> } {
  const porCliente = new Map<string, SuSemana>();
  const avisos: AvisoInforme[] = [];
  let hechos = 0;
  let previstos = 0;
  for (const c of clientes) {
    const r = suSemana(c, lunes, hoy);
    porCliente.set(c.id, r.semana);
    avisos.push(...r.avisos);
    if (c.objetivoEntrenos > 0) {
      previstos += c.objetivoEntrenos;
      hechos += Math.min(r.semana.entrenos, c.objetivoEntrenos);
    }
  }
  const conPesos = [...porCliente.values()].filter((s) => s.diasConPeso > 0).length;
  const conAviso = new Set(avisos.filter((a) => a.tema !== "entreno").map((a) => a.clienteId));
  const bien = clientes.length - conAviso.size;
  const estancados = avisos.filter((a) => a.tema === "dieta" && a.texto.startsWith("Media estancada")).length;
  const nada = avisos.filter((a) => a.tema === "contactar" && a.dato === "—").length;

  const frases: string[] = [];
  const tono = bien >= clientes.length * 0.75 ? "Semana buena en general" : bien >= clientes.length * 0.5 ? "Semana regular" : "Semana floja";
  frases.push(`${tono}: ${bien} de ${clientes.length} clientes van según lo previsto.`);
  const extra: string[] = [];
  if (estancados) extra.push(`${estancados === 1 ? "uno lleva" : `${estancados} llevan`} el peso estancado`);
  if (nada) extra.push(`${nada === 1 ? "uno no ha" : `${nada} no han`} apuntado nada`);
  if (extra.length) frases.push(`${extra.join(" y ").replace(/^./, (x) => x.toUpperCase())}.`);
  if (listosParaSubir > 0) frases.push(`En entreno, ${listosParaSubir} ${listosParaSubir === 1 ? "ejercicio está listo" : "ejercicios están listos"} para subir carga.`);

  return {
    informe: {
      lunes,
      domingo: sumar(lunes, 6),
      conPesos,
      clientes: clientes.length,
      pctEntrenos: previstos ? Math.round((hechos / previstos) * 100) : null,
      avisos,
      frase: frases.join(" "),
    },
    porCliente,
  };
}
