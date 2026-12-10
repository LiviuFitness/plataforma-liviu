import type { Plan } from "@/lib/tipos";

const MESES_PLAN: Record<Plan, number> = { mensual: 1, trimestral: 3 };

/** Suma meses sin desbordar: 31 de enero + 1 mes = 28/29 de febrero,
 * no 3 de marzo. */
export function sumarMeses(base: Date, meses: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth() + meses, 1);
  const ultimoDia = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(base.getDate(), ultimoDia));
  return d;
}

export interface Renovacion {
  fecha: Date;
  /** 0 = hoy, 1 = mañana… */
  enDias: number;
  /** Meses que lleva contigo cuando renueve. */
  meses: number;
}

/**
 * Próxima renovación de un cliente contando desde su alta, cada 1 mes
 * (mensual) o cada 3 (trimestral). Devuelve la primera que cae hoy o
 * después; sin plan no hay renovación que avisar.
 */
export function proximaRenovacion(fechaAlta: string, plan: Plan | null, hoy: Date): Renovacion | null {
  if (!plan) return null;
  const paso = MESES_PLAN[plan];
  const [a, m, d] = fechaAlta.slice(0, 10).split("-").map(Number);
  const alta = new Date(a, m - 1, d);
  const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  let meses = paso;
  let fecha = sumarMeses(alta, meses);
  /* Tope de 20 años: un dato raro no puede colgar la página */
  while (fecha < inicioHoy && meses < 240) {
    meses += paso;
    fecha = sumarMeses(alta, meses);
  }
  const enDias = Math.round((fecha.getTime() - inicioHoy.getTime()) / 86400000);
  return { fecha, enDias, meses };
}

/** "hoy" · "mañana" · "el jueves 2" */
export function cuandoRenueva(r: Renovacion): string {
  if (r.enDias === 0) return "hoy";
  if (r.enDias === 1) return "mañana";
  return `el ${r.fecha.toLocaleDateString("es-ES", { weekday: "long", day: "numeric" })}`;
}

const aFecha = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
};
const aISO = (f: Date) => f.toLocaleDateString("sv-SE");
const mesesEntre = (desde: Date, hasta: Date) =>
  Math.max(0, (hasta.getFullYear() - desde.getFullYear()) * 12 + hasta.getMonth() - desde.getMonth());

export interface EstadoRenovacion {
  /** La próxima renovación sin cobrar. Si ya pasó, está vencida. */
  pendiente: Renovacion;
  vencida: boolean;
  /** La última renovación ya cobrada (para el "Pagado" de Hoy). */
  cobrada: Renovacion | null;
}

/**
 * Renovación de un cliente contando sus cobros: cada pago apuntado cubre
 * una renovación y la siguiente pasa a ser la pendiente (quitar el pago
 * la deshace). Un pago vale desde medio ciclo antes de la fecha.
 *
 * - Con `renovacion_base` (la pones tú): las fechas son base, base+plan…
 *   y cuentan los pagos desde medio ciclo antes de la base.
 * - Sin ella: alta+plan, alta+2·plan… Si nunca se apuntó un cobro, solo
 *   se avisa de la próxima (no se marca nada "sin cobrar" de antes de
 *   que usaras los cobros); si los hay, se cuenta desde el primero.
 */
export function estadoRenovacion(
  cliente: { fecha_alta: string; plan: Plan | null; renovacion_base?: string | null },
  pagosFechas: string[],
  hoy: Date
): EstadoRenovacion | null {
  if (!cliente.plan || !cliente.fecha_alta) return null;
  const paso = MESES_PLAN[cliente.plan];
  const alta = aFecha(cliente.fecha_alta);
  const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const base = cliente.renovacion_base ? aFecha(cliente.renovacion_base) : null;
  /* Renovación k-ésima: con base, k = 0, 1, 2…; sin ella, k = 1, 2… */
  const fechaK = (k: number) => (base ? sumarMeses(base, k * paso) : sumarMeses(alta, k * paso));
  /* Desde cuándo vale un pago para una renovación: medio ciclo antes
   * (15 días en mensual, 45 en trimestral). Así, apuntar el cobro desde
   * la ficha aunque falten dos semanas ya la da por cobrada. */
  const margen = paso === 1 ? 15 : 45;
  const ventana = (f: Date) => aISO(new Date(f.getFullYear(), f.getMonth(), f.getDate() - margen));
  const aRenovacion = (f: Date): Renovacion => ({
    fecha: f,
    enDias: Math.round((f.getTime() - inicioHoy.getTime()) / 86400000),
    meses: mesesEntre(alta, f),
  });

  let k0 = base ? 0 : 1;
  let pagos = 0;
  if (base) {
    const desde = ventana(base);
    pagos = pagosFechas.filter((p) => p >= desde).length;
  } else if (pagosFechas.length > 0) {
    const primero = pagosFechas.reduce((a, b) => (a < b ? a : b));
    /* k0: la última renovación cuya ventana  ya
     * había empezado al apuntar el primer pago */
    while (k0 < 240 && ventana(fechaK(k0 + 1)) <= primero) k0++;
    const desde = ventana(fechaK(k0));
    pagos = pagosFechas.filter((p) => p >= desde).length;
  } else {
    while (fechaK(k0) < inicioHoy && k0 < 240) k0++;
  }
  const k = Math.min(k0 + pagos, 1000);
  const pendiente = aRenovacion(fechaK(k));
  return {
    pendiente,
    vencida: pendiente.enDias < 0,
    cobrada: pagos > 0 ? aRenovacion(fechaK(k - 1)) : null,
  };
}

/** Texto corto para listas: "hoy", "mañana", "el jueves", "15 dic". */
export function fechaCorta(r: Renovacion): string {
  if (r.enDias === 0) return "hoy";
  if (r.enDias === 1) return "mañana";
  if (r.enDias > 1 && r.enDias < 7) return `el ${r.fecha.toLocaleDateString("es-ES", { weekday: "long" })}`;
  return r.fecha.toLocaleDateString("es-ES", { day: "numeric", month: "short" }).replace(".", "");
}
