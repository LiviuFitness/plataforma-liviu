import type { CarpetaCliente, ItemCarpeta } from "@/app/(panel)/clientes/[id]/CarpetasCliente";

/* Arma las cuatro subcarpetas de la ficha (Entreno, Dietas, Peso y
 * revisiones, Pagos) a partir de lo que ya está guardado. Solo lee. */

export type RutinaCarpeta = {
  id: string;
  nombre: string | null;
  activa: boolean;
  semana_actual: number | null;
  creada_en: string;
  empieza_tras: string | null;
  semanas: number;
};

export type DatosCarpetas = {
  rutinas: RutinaCarpeta[];
  dietas: { numero: number | null; tipo: string; kcal_obj: number; carb_obj: number; activa: boolean; creada_en: string }[];
  pesos: { fecha: string; peso: number }[];
  fotos: string[];
  revisionesKcal: number;
  cuestionarios: number;
  pagos: { fecha: string; importe: number | null }[];
  plan: string | null;
  /** «renueva el 4 ene» / «sin cobrar desde el 2 dic» */
  renovacion: string | null;
  hoyISO: string;
  /** Meso nuevo empezado y sin crear (borrador guardado en la cuenta) */
  borrador?: { nombre: string; guardado: string } | null;
};

const MOSTRAR = 3;
const dos = (n: number) => String(n).padStart(2, "0");
const num = (n: number, d = 1) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
const fechaCorta = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00Z`)
    .toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" })
    .replace(".", "");
const dias = (a: string, b: string) =>
  Math.round((new Date(`${b.slice(0, 10)}T12:00:00Z`).getTime() - new Date(`${a.slice(0, 10)}T12:00:00Z`).getTime()) / 86400000);
const semanasTxt = (d: number) => {
  const s = Math.max(1, Math.round(d / 7));
  return `${s} ${s === 1 ? "semana" : "semanas"}`;
};
const diaISO = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function partir(items: ItemCarpeta[]) {
  return items.length > MOSTRAR + 1 ? { items: items.slice(0, MOSTRAR), ocultos: items.slice(MOSTRAR) } : { items };
}

export function armarCarpetas(d: DatosCarpetas): CarpetaCliente[] {
  /* ---- Entreno: MESOCICLO_01… por orden de creación; si el nombre ya
   * trae número («Mesociclo 7») manda el nombre */
  const rut = d.rutinas.slice().sort((a, b) => a.creada_en.localeCompare(b.creada_en));
  const numerada = rut.map((r, i) => {
    const n = Number(String(r.nombre ?? "").match(/mesociclo\s*(\d+)/i)?.[1] ?? 0) || i + 1;
    return { r, n };
  });
  const entreno: ItemCarpeta[] = numerada
    .slice()
    .reverse()
    .map(({ r, n }) => {
      const titulo = `MESOCICLO_${dos(n)}`;
      const otroNombre = r.nombre && !/^mesociclo\s*\d+$/i.test(r.nombre.trim()) ? `${r.nombre} · ` : "";
      if (r.activa) {
        return {
          titulo,
          detalle: `${otroNombre}Semana ${Math.min(r.semana_actual ?? 1, r.semanas)} de ${r.semanas}`,
          marca: "ACTUAL",
          vista: "entreno" as const,
        };
      }
      if (r.empieza_tras) return { titulo, detalle: `${otroNombre}Empieza al acabar el actual`, marca: "PREPARADO" };
      return { titulo, detalle: `${otroNombre}Terminado · ${r.semanas} ${r.semanas === 1 ? "semana" : "semanas"}`, apagado: true };
    });
  if (d.borrador) {
    const n = Number(d.borrador.nombre.match(/(\d+)\s*$/)?.[1] ?? 0) || Math.max(0, ...numerada.map((x) => x.n)) + 1;
    entreno.unshift({
      titulo: `MESOCICLO_${dos(n)}`,
      detalle: `Borrador sin crear · guardado el ${fechaCorta(d.borrador.guardado)}`,
      marca: "BORRADOR",
      vista: "entreno" as const,
    });
  }
  const actual = numerada.find((x) => x.r.activa);

  /* ---- Dietas: las de día de entreno, Dieta_01… (su número guardado) */
  const ds = d.dietas
    .filter((x) => x.tipo === "entreno")
    .slice()
    .sort((a, b) => b.creada_en.localeCompare(a.creada_en));
  const dietas: ItemCarpeta[] = ds.map((x, i) => {
    const titulo = `Dieta_${dos(x.numero ?? ds.length - i)}`;
    const kcal = `${x.kcal_obj.toLocaleString("es-ES")} kcal · ${x.carb_obj} g HC`;
    if (x.activa) return { titulo, detalle: kcal, marca: "ACTUAL", vista: "dieta" as const };
    const siguiente = ds[i - 1];
    return {
      titulo,
      detalle: siguiente ? `${kcal} · usada ${semanasTxt(dias(x.creada_en, siguiente.creada_en))}` : kcal,
      apagado: true,
    };
  });
  const dietaActiva = ds.find((x) => x.activa);

  /* ---- Peso y revisiones */
  const lunes = diaISO(d.hoyISO, -((new Date(`${d.hoyISO}T12:00:00Z`).getUTCDay() + 6) % 7));
  const pesajesSemana = d.pesos.filter((p) => p.fecha >= lunes).length;
  const media = (v: number[]) => v.reduce((s, n) => s + n, 0) / v.length;
  const ult7 = d.pesos.filter((p) => p.fecha > diaISO(d.hoyISO, -7)).map((p) => p.peso);
  const prev7 = d.pesos.filter((p) => p.fecha > diaISO(d.hoyISO, -14) && p.fecha <= diaISO(d.hoyISO, -7)).map((p) => p.peso);
  const seguimiento: ItemCarpeta[] = [];
  if (ult7.length) {
    const m = media(ult7);
    const cambio = prev7.length ? ((m - media(prev7)) / media(prev7)) * 100 : null;
    seguimiento.push({
      titulo: `Peso medio ${num(m)} kg`,
      detalle:
        cambio === null
          ? "últimos 7 días"
          : `${cambio > 0 ? "+" : cambio < 0 ? "−" : ""}${num(Math.abs(cambio), 2)} % frente a la semana anterior`,
      vista: "progreso",
    });
  } else if (d.pesos.length) {
    const u = d.pesos[d.pesos.length - 1];
    seguimiento.push({ titulo: `Último peso ${num(u.peso)} kg`, detalle: `el ${fechaCorta(u.fecha)}`, vista: "progreso" });
  } else {
    seguimiento.push({ titulo: "Sin pesos todavía", apagado: true });
  }
  const ultFoto = d.fotos.slice().sort().at(-1);
  seguimiento.push({
    titulo: "Fotos de progreso",
    detalle: ultFoto ? `${d.fotos.length} ${d.fotos.length === 1 ? "entrada" : "entradas"} · última: ${fechaCorta(ultFoto)}` : "Ninguna aún",
    vista: ultFoto ? "progreso" : undefined,
    apagado: !ultFoto,
  });
  seguimiento.push({
    titulo: "Revisiones semanales",
    detalle: `${d.cuestionarios} ${d.cuestionarios === 1 ? "cuestionario" : "cuestionarios"} · ${d.revisionesKcal} ${
      d.revisionesKcal === 1 ? "ajuste" : "ajustes"
    } de kcal`,
    vista: "progreso",
  });

  /* ---- Pagos: como la hoja INGRESOS, uno por cobro apuntado */
  const pagos: ItemCarpeta[] = d.pagos
    .slice()
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .map((p) => {
      const mes = new Date(`${p.fecha.slice(0, 10)}T12:00:00Z`).toLocaleDateString("es-ES", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
      return {
        titulo: mes.charAt(0).toUpperCase() + mes.slice(1),
        detalle: `Pagado el ${fechaCorta(p.fecha)}${p.importe ? ` · ${num(Number(p.importe), Number(p.importe) % 1 ? 2 : 0)} €` : ""}`,
      };
    });
  const ultimoImporte = d.pagos.slice().sort((a, b) => b.fecha.localeCompare(a.fecha))[0]?.importe;
  const plan = d.plan ? d.plan.charAt(0).toUpperCase() + d.plan.slice(1) : "Sin plan";

  return [
    {
      clave: "entreno",
      titulo: "Entreno",
      sub: rut.length
        ? `${rut.length} ${rut.length === 1 ? "mesociclo" : "mesociclos"}${actual ? ` · ahora MESO_${dos(actual.n)}` : " · ninguno activo"}`
        : "Sin mesociclos aún",
      color: "var(--color-dorado)",
      ...partir(entreno),
    },
    {
      clave: "dietas",
      titulo: "Dietas",
      sub: ds.length
        ? `${ds.length} ${ds.length === 1 ? "dieta" : "dietas"}${
            dietaActiva ? ` · la actual desde hace ${semanasTxt(dias(dietaActiva.creada_en, d.hoyISO))}` : " · ninguna activa"
          }`
        : "Sin dietas aún",
      color: "var(--color-verde)",
      ...partir(dietas),
    },
    {
      clave: "seguimiento",
      titulo: "Peso y revisiones",
      sub: `${pesajesSemana} de 7 pesajes esta semana`,
      color: "var(--color-acento)",
      items: seguimiento,
    },
    {
      clave: "pagos",
      titulo: "Pagos",
      sub: [plan, ultimoImporte ? `${num(Number(ultimoImporte), Number(ultimoImporte) % 1 ? 2 : 0)} €` : null, d.renovacion]
        .filter(Boolean)
        .join(" · "),
      color: "var(--color-turquesa)",
      ...partir(pagos),
    },
  ];
}
