import {
  itemsDeOpcion,
  macrosDe,
  sumar,
  type Alimento,
  type ComidaEstructurada,
  type Totales,
} from "@/lib/dietas";
import { copiarDieta } from "@/lib/copiarPlan";
import type { Dieta } from "@/lib/tipos";

/**
 * Ajuste de cantidades: convierte "−150 kcal" en gramos concretos de su
 * dieta, como lo haría Liviu a mano:
 *  · solo se tocan los carbohidratos (arroz, pasta, patata, pan…) y las
 *    grasas (aceite, aguacate, frutos secos…), por su categoría; la
 *    proteína, los lácteos, la fruta y la verdura no se tocan;
 *  · 75 % del cambio sale de los hidratos y 25 % de la grasa;
 *  · a cada ración de ese grupo, el mismo porcentaje (como mucho un
 *    40 %) y en saltos de 5 g;
 *  · la opción B de cada comida se ajusta en la misma proporción.
 * Subir funciona igual al revés.
 */

export interface CambioAlimento {
  itemId: string;
  comida: string;
  alimento: string;
  opcion: 0 | 1;
  antes: number;
  despues: number;
}

export interface PropuestaAjuste {
  dietaId: string;
  tipo: "entreno" | "descanso";
  cambios: CambioAlimento[];
  antes: Totales;
  despues: Totales;
  /** Objetivos nuevos de la dieta */
  objetivos: { kcal_obj: number; prot_obj: number; carb_obj: number; gras_obj: number };
}

type Grupo = "carb" | "gras";

/** De qué grupo es un alimento para el ajuste (null: no se toca) */
function grupo(a: Alimento): Grupo | null {
  if (a.categoria === "carbohidrato") return "carb";
  if (a.categoria === "grasa") return "gras";
  if (a.categoria) return null;
  /* Sin categoría: por su macro principal, y si aporta proteína de
   * verdad (≥30 % de sus kcal), se deja como está */
  const p = Number(a.prot_100) * 4;
  const c = Number(a.carb_100) * 4;
  const g = Number(a.gras_100) * 9;
  const total = p + c + g;
  if (total <= 0 || p / total >= 0.3) return null;
  return c >= g ? "carb" : "gras";
}

const cinco = (g: number) => Math.max(5, Math.round(g / 5) * 5);

/** De dónde sale el cambio: lo de siempre (75 % hidratos, 25 % grasa),
 * solo de los hidratos o solo de la grasa */
export type RepartoAjuste = "repartido" | "hidratos" | "grasas";

const REPARTO: Record<RepartoAjuste, Record<Grupo, number>> = {
  repartido: { carb: 0.75, gras: 0.25 },
  hidratos: { carb: 1, gras: 0 },
  grasas: { carb: 0, gras: 1 },
};

/**
 * `manual`: gramos puestos a mano por el entrenador (por id de alimento
 * de la comida); mandan sobre lo calculado.
 */
export function proponerAjuste(
  plan: { dieta: Dieta; comidas: ComidaEstructurada[] },
  deltaKcal: number,
  reparto: RepartoAjuste = "repartido",
  manual: Record<string, number> = {}
): PropuestaAjuste {
  const { dieta, comidas } = plan;
  const itemsA = comidas.flatMap((c) => itemsDeOpcion(c, 0).filter((i) => i.alimentos));
  const nuevos = new Map<string, number>();

  const deGrupo = (m: Grupo) => itemsA.filter((i) => grupo(i.alimentos!) === m && Number(i.gramos) > 0);
  const kcalDe = (m: Grupo) => deGrupo(m).reduce((s, i) => s + (Number(i.alimentos!.kcal_100) * Number(i.gramos)) / 100, 0);
  const disponible: Record<Grupo, number> = { carb: kcalDe("carb"), gras: kcalDe("gras") };
  /* 75/25, y lo que no quepa en un grupo (como mucho un 40 % de lo suyo)
   * pasa al otro */
  const kcal: Record<Grupo, number> = { carb: deltaKcal * REPARTO[reparto].carb, gras: deltaKcal * REPARTO[reparto].gras };
  for (const [m, otro] of [["carb", "gras"], ["gras", "carb"]] as const) {
    const tope = disponible[m] * 0.4;
    if (Math.abs(kcal[m]) > tope) {
      kcal[otro] += kcal[m] - Math.sign(kcal[m]) * tope;
      kcal[m] = Math.sign(kcal[m]) * tope;
    }
  }

  for (const m of ["carb", "gras"] as const) {
    /* El mismo porcentaje a cada ración del grupo, en kcal reales */
    const lista = deGrupo(m);
    const kcalGrupo = disponible[m];
    if (kcalGrupo <= 0 || kcal[m] === 0) continue;
    const factor = Math.min(1.4, Math.max(0.6, 1 + kcal[m] / kcalGrupo));
    for (const i of lista) {
      const antes = Number(i.gramos);
      const despues = cinco(antes * factor);
      if (despues !== antes) nuevos.set(i.id, despues);
    }
  }

  /* La opción B: misma proporción que la A de esa comida, por grupo */
  for (const c of comidas) {
    const a = itemsDeOpcion(c, 0).filter((i) => i.alimentos);
    const b = itemsDeOpcion(c, 1).filter((i) => i.alimentos);
    if (b.length === 0) continue;
    for (const m of ["carb", "gras"] as const) {
      const suyosA = a.filter((i) => grupo(i.alimentos!) === m);
      const antes = suyosA.reduce((s, i) => s + Number(i.gramos), 0);
      const despues = suyosA.reduce((s, i) => s + (nuevos.get(i.id) ?? Number(i.gramos)), 0);
      if (antes <= 0 || despues === antes) continue;
      for (const i of b.filter((x) => grupo(x.alimentos!) === m && Number(x.gramos) > 0)) {
        const g = cinco((Number(i.gramos) * despues) / antes);
        if (g !== Number(i.gramos)) nuevos.set(i.id, g);
      }
    }
  }

  /* Lo puesto a mano manda; si lo deja como estaba, no es un cambio */
  const todos = new Map(comidas.flatMap((c) => (c.dieta_comida_alimentos ?? []).map((i) => [i.id, Number(i.gramos)] as const)));
  for (const [id, g] of Object.entries(manual)) {
    if (!todos.has(id)) continue;
    if (g === todos.get(id)) nuevos.delete(id);
    else nuevos.set(id, g);
  }

  const cambios: CambioAlimento[] = comidas.flatMap((c) =>
    (c.dieta_comida_alimentos ?? [])
      .filter((i) => i.alimentos && nuevos.has(i.id))
      .sort((x, y) => (x.opcion ?? 0) - (y.opcion ?? 0) || x.orden - y.orden)
      .map((i) => ({
        itemId: i.id,
        comida: c.nombre,
        alimento: i.alimentos!.nombre,
        opcion: (i.opcion ?? 0) === 1 ? (1 as const) : (0 as const),
        antes: Number(i.gramos),
        despues: nuevos.get(i.id)!,
      }))
  );

  const totales = (conCambios: boolean) =>
    sumar(itemsA.map((i) => macrosDe(i.alimentos!, conCambios ? (nuevos.get(i.id) ?? Number(i.gramos)) : Number(i.gramos))));
  const antes = totales(false);
  const despues = totales(true);

  return {
    dietaId: dieta.id,
    tipo: dieta.tipo,
    cambios,
    antes,
    despues,
    objetivos: {
      kcal_obj: Math.max(800, Math.round(Number(dieta.kcal_obj) + (despues.kcal - antes.kcal))),
      prot_obj: Math.round(Number(dieta.prot_obj)),
      carb_obj: Math.max(0, Math.round(Number(dieta.carb_obj) + (despues.carb - antes.carb))),
      gras_obj: Math.max(0, Math.round(Number(dieta.gras_obj) + (despues.gras - antes.gras))),
    },
  };
}

/**
 * Ajuste en gramos de hidratos ("−50 g HC", como lo pauta Liviu). Los
 * alimentos de hidratos también llevan algo de proteína y grasa, así que
 * quitar 200 kcal de arroz no son 50 g de hidratos: se busca el ajuste
 * cuyo cambio real de hidratos (tras redondear a 5 g) más se acerque.
 */
export function proponerAjusteHC(
  plan: { dieta: Dieta; comidas: ComidaEstructurada[] },
  gramosHC: number,
  manual: Record<string, number> = {}
): PropuestaAjuste {
  let mejor = proponerAjuste(plan, gramosHC * 4, "hidratos");
  let mejorKcal = gramosHC * 4;
  let error = Math.abs(mejor.despues.carb - mejor.antes.carb - gramosHC);
  for (let k = Math.abs(gramosHC) * 4; k <= Math.abs(gramosHC) * 7; k += 5) {
    const kcal = Math.sign(gramosHC) * k;
    const p = proponerAjuste(plan, kcal, "hidratos");
    const e = Math.abs(p.despues.carb - p.antes.carb - gramosHC);
    if (e < error - 0.5) {
      mejor = p;
      mejorKcal = kcal;
      error = e;
    }
  }
  return Object.keys(manual).length ? proponerAjuste(plan, mejorKcal, "hidratos", manual) : mejor;
}

/** Cliente de Supabase (el del navegador del entrenador) */
type Db = ReturnType<typeof import("@/lib/supabase/cliente").crearClienteNavegador>;

/**
 * Aplica el ajuste como Liviu en su Excel: no toca la dieta que tiene,
 * crea la siguiente (Dieta N+1, entreno y descanso) con los gramos y
 * objetivos nuevos, la activa y deja la anterior guardada en el
 * historial. Los suplementos son del cliente: pasan solos. Deja
 * constancia en revisiones_kcal con la lista de cambios (el cliente la
 * ve en Mi dieta y en Mi progreso). Devuelve el número de la dieta nueva,
 * o false si algo falló (y entonces no cambia nada).
 */
export async function aplicarAjuste(
  supabase: Db,
  d: {
    clienteId: string;
    dietaEntreno: { id: string; kcal: number };
    propuestas: PropuestaAjuste[];
    delta: number;
    motivo: string;
  }
): Promise<false | { numero: number }> {
  if (d.propuestas.length === 0) return false;
  const ids = d.propuestas.map((p) => p.dietaId);
  const [{ data: origen }, { data: ultima }] = await Promise.all([
    supabase.from("dietas").select("id, nombre").in("id", ids),
    supabase
      .from("dietas")
      .select("numero")
      .eq("cliente_id", d.clienteId)
      .eq("es_plantilla", false)
      .not("numero", "is", null)
      .order("numero", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!origen) return false;
  const numero = Number(ultima?.numero ?? 0) + 1;
  const nombre = new Map(origen.map((o) => [o.id as string, (o.nombre as string | null) ?? null]));

  /* 1 · Las copias, todavía sin activar */
  const nuevas: { de: string; id: string; tipo: PropuestaAjuste["tipo"] }[] = [];
  const deshacer = async () => {
    if (nuevas.length) await supabase.from("dietas").delete().in("id", nuevas.map((n) => n.id));
    return false as const;
  };
  for (const p of d.propuestas) {
    const id = await copiarDieta(
      supabase,
      p.dietaId,
      { nombre: nombre.get(p.dietaId) ?? null, cliente_id: d.clienteId, es_plantilla: false, activa: false, numero, motivo: d.motivo },
      { gramos: new Map(p.cambios.map((c) => [c.itemId, c.despues])), objetivos: p.objetivos }
    );
    if (!id) return deshacer();
    nuevas.push({ de: p.dietaId, id, tipo: p.tipo });
  }

  /* 2 · La anterior se guarda y la nueva pasa a ser la activa */
  const { error: e1 } = await supabase.from("dietas").update({ activa: false }).in("id", ids);
  if (e1) return deshacer();
  const { error: e2 } = await supabase.from("dietas").update({ activa: true }).in("id", nuevas.map((n) => n.id));
  if (e2) {
    await supabase.from("dietas").update({ activa: true }).in("id", ids);
    return deshacer();
  }

  /* 3 · Constancia del ajuste */
  const entreno = d.propuestas.find((p) => p.tipo === "entreno");
  const nuevaEntreno = nuevas.find((n) => n.tipo === "entreno");
  await supabase.from("revisiones_kcal").insert({
    cliente_id: d.clienteId,
    dieta_id: nuevaEntreno?.id ?? d.dietaEntreno.id,
    kcal_anterior: d.dietaEntreno.kcal,
    kcal_nuevo: entreno ? entreno.objetivos.kcal_obj : Math.max(800, d.dietaEntreno.kcal + d.delta),
    delta: d.delta,
    motivo: d.motivo,
    cambios: d.propuestas.flatMap((p) =>
      p.cambios.map((c) => ({ tipo: p.tipo, comida: c.comida, alimento: c.alimento, opcion: c.opcion, antes: c.antes, despues: c.despues }))
    ),
  });
  return { numero };
}
