import type { Plan } from "@/lib/tipos";
import { sumarMeses } from "@/lib/renovaciones";

/* La tabla de clientes de escritorio, como la hoja INGRESOS / CLIENTES:
 * una fila por cliente y una pestaña por mes. Aquí solo hay cálculo
 * (sin base de datos), para que cambiar de mes no recargue nada. */

export type FilaTabla = {
  id: string;
  nombre: string;
  plan: Plan | null;
  fecha_alta: string;
  renovacion_base: string | null;
  /** Lo que tienes puesto en su ficha (profiles.cuota_importe) */
  cuotaGuardada: number | null;
  /** Cuota a usar: la guardada o, si no hay, la del último cobro */
  cuota: number | null;
  pagos: { fecha: string; importe: number }[];
  meso: { n: number; semana: number; total: number } | null;
  /** Ya tiene preparado el meso siguiente */
  preparado: boolean;
  dieta: { num: number | null; dias: number } | null;
  peso: { media: number | null; etiqueta: string; tono: "bien" | "mal" | "neutro" } | null;
  diasSinEntrenar: number | null;
  /** Su última nota sin cerrar */
  nota: string | null;
};

export type CobroMes = {
  /** Día de la renovación que cae en ese mes (AAAA-MM-DD), o null */
  fecha: string | null;
  estado: "pagado" | "pendiente" | "vencido" | null;
};

const MESES: Record<Plan, number> = { mensual: 1, trimestral: 3 };
const aFecha = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
};
const aISO = (f: Date) =>
  `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;

/**
 * La renovación de un cliente que cae en el mes `mes` (AAAA-MM) y si
 * está cobrada: vale cualquier cobro desde medio ciclo antes de esa
 * fecha hasta medio ciclo antes de la siguiente (lo mismo que usa
 * lib/renovaciones). Antes de que usaras los cobros con él, lo que no
 * está apuntado sale «No», nunca «Vencido».
 */
export function cobroDelMes(f: Pick<FilaTabla, "plan" | "fecha_alta" | "renovacion_base" | "pagos">, mes: string, hoyISO: string): CobroMes {
  if (!f.plan || !f.fecha_alta) return { fecha: null, estado: null };
  const paso = MESES[f.plan];
  const margen = paso === 1 ? 15 : 45;
  const base = aFecha(f.renovacion_base ?? f.fecha_alta);
  const kMin = f.renovacion_base ? -240 : 1;
  /* Primer k cuyo mes es >= el mes pedido */
  const [am, mm] = mes.split("-").map(Number);
  const objetivo = am * 12 + (mm - 1);
  let k = Math.max(kMin, Math.floor((objetivo - (base.getFullYear() * 12 + base.getMonth())) / paso) - 1);
  let fecha = sumarMeses(base, k * paso);
  let guard = 0;
  while (aISO(fecha).slice(0, 7) < mes && guard++ < 500) {
    k++;
    fecha = sumarMeses(base, k * paso);
  }
  if (aISO(fecha).slice(0, 7) !== mes) return { fecha: null, estado: null };
  const siguiente = sumarMeses(base, (k + 1) * paso);
  const menos = (d: Date, n: number) => aISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n));
  const desde = menos(fecha, margen);
  const hasta = menos(siguiente, margen);
  const iso = aISO(fecha);
  if (f.pagos.some((p) => p.fecha >= desde && p.fecha < hasta)) return { fecha: iso, estado: "pagado" };
  const primero = f.pagos.reduce<string | null>((a, p) => (a === null || p.fecha < a ? p.fecha : a), null);
  const yaUsabasCobros = primero !== null && primero <= hasta;
  return { fecha: iso, estado: iso < hoyISO && yaUsabasCobros ? "vencido" : "pendiente" };
}

/** Los meses de las pestañas: dos atrás, el actual y el siguiente */
export function mesesPestanas(hoyISO: string): string[] {
  const [a, m] = hoyISO.split("-").map(Number);
  return [-2, -1, 0, 1].map((d) => {
    const f = new Date(a, m - 1 + d, 1);
    return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}`;
  });
}

export function nombreMes(mes: string, conAno = false) {
  const [a, m] = mes.split("-").map(Number);
  const t = new Date(a, m - 1, 1).toLocaleDateString("es-ES", conAno ? { month: "long", year: "numeric" } : { month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export const euros = (n: number) =>
  `${n.toLocaleString("es-ES", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2, useGrouping: true })} €`;
