import { compararMeso, type SesionComparar } from "@/lib/comparaMeso";
import { semanasDelMeso } from "@/lib/semanasMeso";
import type { RutinaUI } from "@/lib/tipos";

/**
 * Informe de fin de meso: las 12 semanas en una pantalla, para el
 * cliente. Sale de lo que ya se guarda (sus sesiones del meso y sus
 * medidas) con los mismos cálculos que usa el creador para la línea
 * «Antes» (fuerza estimada por ejercicio de su primera a su última
 * semana).
 */

export interface MedidaInforme {
  fecha: string;
  peso: number | null;
  cintura: number | null;
}

export interface EjercicioInforme {
  nombre: string;
  pct: number;
  mejor: { kg: number; reps: number } | null;
}

export interface InformeMeso {
  nombre: string;
  semanas: number;
  ultimaSemana: number;
  entrenos: number;
  entrenosPautados: number;
  /** Los que más mejoraron (fuerza estimada), hasta 4 */
  fuerza: EjercicioInforme[];
  /** Cuántos ejercicios mejoraron de los que se pudieron medir */
  mejoraron: number;
  medidos: number;
  /** Media de la primera y la última semana con pesajes */
  peso: { inicio: number; fin: number } | null;
  cintura: { inicio: number; fin: number } | null;
  desde: string | null;
  hasta: string | null;
}

const media = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const DIA = 86400000;

export function calcularInformeMeso(
  rutina: RutinaUI,
  sesiones: SesionComparar[],
  medidas: MedidaInforme[],
  nombreDe: Map<string, string>
): InformeMeso {
  const c = compararMeso(rutina, sesiones);
  const fuerzaTodos: EjercicioInforme[] = [];
  for (const [id, r] of c.porEjercicio) {
    if (r.pct === null) continue;
    fuerzaTodos.push({ nombre: nombreDe.get(id) ?? "Ejercicio", pct: r.pct, mejor: r.mejor });
  }
  fuerzaTodos.sort((a, b) => b.pct - a.pct);

  const fechas = sesiones.map((s) => s.fecha_inicio).sort();
  const desde = fechas[0] ?? null;
  const hasta = fechas[fechas.length - 1] ?? null;

  /* Peso: media de los pesajes de su primera semana frente a los de la
   * última (una sola báscula de un día engaña: agua, sal…) */
  let peso: InformeMeso["peso"] = null;
  let cintura: InformeMeso["cintura"] = null;
  if (desde && hasta) {
    const t0 = new Date(desde).getTime() - 3 * DIA;
    const t1 = new Date(hasta).getTime() + 3 * DIA;
    const dentro = medidas
      .filter((m) => {
        const t = new Date(m.fecha).getTime();
        return t >= t0 && t <= t1;
      })
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
    const pesos = dentro.filter((m) => m.peso !== null);
    if (pesos.length >= 2) {
      const ini = new Date(pesos[0].fecha).getTime();
      const fin = new Date(pesos[pesos.length - 1].fecha).getTime();
      if (fin - ini >= 14 * DIA) {
        const primeros = pesos.filter((m) => new Date(m.fecha).getTime() < ini + 7 * DIA).map((m) => Number(m.peso));
        const ultimos = pesos.filter((m) => new Date(m.fecha).getTime() > fin - 7 * DIA).map((m) => Number(m.peso));
        peso = { inicio: media(primeros), fin: media(ultimos) };
      }
    }
    const cinturas = dentro.filter((m) => m.cintura !== null);
    if (cinturas.length >= 2) {
      cintura = { inicio: Number(cinturas[0].cintura), fin: Number(cinturas[cinturas.length - 1].cintura) };
    }
  }

  return {
    nombre: rutina.nombre,
    semanas: semanasDelMeso(rutina.dias.map((d) => d.semana)),
    ultimaSemana: c.ultimaSemana,
    entrenos: c.entrenos,
    entrenosPautados: c.entrenosPautados,
    fuerza: fuerzaTodos.filter((f) => f.pct > 0).slice(0, 4),
    mejoraron: fuerzaTodos.filter((f) => f.pct > 0).length,
    medidos: fuerzaTodos.length,
    peso,
    cintura,
    desde,
    hasta,
  };
}

/** Texto para compartir (WhatsApp, redes) */
export function textoCompartirInforme(i: InformeMeso): string {
  const t = [`He terminado mi ${i.nombre} en LivFit 💪`, `${i.entrenos} entrenos en ${i.ultimaSemana} semanas`];
  if (i.fuerza[0]) t.push(`${i.fuerza[0].nombre}: +${i.fuerza[0].pct} % de fuerza`);
  if (i.peso) {
    const d = i.peso.fin - i.peso.inicio;
    t.push(`Peso: ${d > 0 ? "+" : ""}${d.toFixed(1).replace(".", ",")} kg`);
  }
  return t.join("\n");
}

/** ¿Fue un buen meso? Para pedir la opinión solo cuando hay algo que
 * celebrar: mejoró en la mitad o más de lo medido, o entrenó el 75 % o
 * más de lo pautado. */
export function mesoFueBien(i: InformeMeso): boolean {
  const fuerza = i.medidos > 0 && i.mejoraron * 2 >= i.medidos;
  const constancia = i.entrenosPautados > 0 && i.entrenos / i.entrenosPautados >= 0.75;
  return fuerza || constancia;
}

/** «Mesociclo 4 · −4,1 kg · +13 % press banca»: lo que acompaña a la opinión */
export function resumenInforme(i: InformeMeso): string {
  const partes = [i.nombre];
  if (i.peso) {
    const d = Math.round((i.peso.fin - i.peso.inicio) * 10) / 10;
    if (d !== 0) partes.push(`${d > 0 ? "+" : "−"}${Math.abs(d).toLocaleString("es-ES")} kg`);
  }
  if (i.fuerza[0]) partes.push(`+${i.fuerza[0].pct} % ${i.fuerza[0].nombre.toLowerCase()}`);
  return partes.join(" · ");
}
