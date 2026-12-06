import type { Alimento } from "@/lib/dietas";
import { cargarContextoCliente } from "@/lib/contextoIA";
import { ERROR_IA, pedirIA, soloEntrenador } from "@/lib/ia";
import type { BorradorComidaIA } from "@/lib/iaTipos";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Cambiar la dieta con palabras: Liviu escribe lo que quiere («quita el
 * pan de la cena y súbele hidratos en la comida») y la IA devuelve la
 * dieta entera con ese cambio y nada más. El editor le enseña la
 * diferencia y solo se aplica si él la acepta (y luego la guarda).
 */

interface ItemIA {
  n: number;
  g: number;
}
interface ComidaIA {
  nombre: string;
  alimentos: ItemIA[];
  nombre_b: string;
  alimentos_b: ItemIA[];
}

const ITEM = {
  type: "object",
  properties: {
    n: { type: "integer", description: "Número del alimento en el catálogo" },
    g: { type: "integer", description: "Gramos" },
  },
  required: ["n", "g"],
  additionalProperties: false,
} as const;

const FORMATO = {
  type: "object",
  properties: {
    comidas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          nombre: { type: "string" },
          alimentos: { type: "array", items: ITEM },
          nombre_b: { type: "string" },
          alimentos_b: { type: "array", items: ITEM },
        },
        required: ["nombre", "alimentos", "nombre_b", "alimentos_b"],
        additionalProperties: false,
      },
    },
    explicacion: { type: "string", description: "Una o dos frases: qué has cambiado y cómo queda el total" },
  },
  required: ["comidas", "explicacion"],
  additionalProperties: false,
} as const;

const INSTRUCCIONES = `Eres el ayudante de Liviu, entrenador personal y nutricionista deportivo de LivFit. Te pasa la dieta actual de un cliente y te pide un cambio con sus palabras. Devuelves la dieta ENTERA ya cambiada.

Reglas:
- Haz SOLO lo que pide. Todo lo demás se queda exactamente igual: mismas comidas, en el mismo orden, mismos alimentos y mismos gramos.
- Usa SOLO alimentos del catálogo, por su número. Nunca los que el cliente no come.
- Gramos en crudo o en seco, en múltiplos de 5.
- Si quita o cambia algo, compensa como lo haría Liviu: con las alternativas igualadas por calorías y procurando que el total del día no se aleje del objetivo, salvo que él pida subir o bajar.
- Si una comida tiene opción B, devuélvela también (igual, salvo que el cambio la afecte). Si no tiene, nombre_b vacío y alimentos_b sin elementos.
- En "explicacion", en español y en una o dos frases, qué has cambiado.`;

export async function POST(request: Request) {
  const acceso = await soloEntrenador();
  if ("error" in acceso) return acceso.error;
  const { supabase } = acceso;

  const cuerpo = (await request.json().catch(() => ({}))) as {
    clienteId?: string;
    tipo?: "entreno" | "descanso";
    instruccion?: string;
    objetivos?: { kcal: number; prot: number; carb: number; gras: number };
    comidas?: BorradorComidaIA[];
  };
  const o = cuerpo.objetivos;
  if (!cuerpo.clienteId || !cuerpo.instruccion?.trim() || !o || !Array.isArray(cuerpo.comidas) || cuerpo.comidas.length === 0)
    return Response.json({ error: "Faltan datos" }, { status: 400 });

  const ctx = await cargarContextoCliente(supabase, cuerpo.clienteId);
  if (!ctx) return Response.json({ error: "Cliente no encontrado" }, { status: 404 });

  /* Catálogo numerado sin lo que no come; los de su dieta van siempre */
  const excluidos = new Set(ctx.excluidosIds);
  const enDieta = new Set(cuerpo.comidas.flatMap((c) => [...c.items, ...(c.itemsB ?? [])].map((i) => i.alimentoId)));
  const lista = ctx.catalogo.filter((a) => !excluidos.has(a.id) || enDieta.has(a.id));
  const numero = new Map(lista.map((a, k) => [a.id, k + 1]));
  const catalogo = lista
    .map((a, k) => `${k + 1}. ${a.nombre} ${Math.round(Number(a.kcal_100))} kcal ${Math.round(Number(a.prot_100))}/${Math.round(Number(a.carb_100))}/${Math.round(Number(a.gras_100))}`)
    .join("\n");

  const texto = (l: { alimentoId: string; gramos: number }[]) =>
    l
      .filter((i) => numero.has(i.alimentoId))
      .map((i) => `#${numero.get(i.alimentoId)} ${lista[numero.get(i.alimentoId)! - 1].nombre} ${Math.round(i.gramos)} g`)
      .join(", ");
  const dieta = cuerpo.comidas
    .map((c) => `- ${c.nombre}: ${texto(c.items)}${c.itemsB ? ` | Opción B${c.nombreB ? ` (${c.nombreB})` : ""}: ${texto(c.itemsB)}` : ""}`)
    .join("\n");

  const peticion = [
    `Dieta del día de ${cuerpo.tipo === "descanso" ? "descanso" : "entreno"}. Objetivo diario: ${Math.round(o.kcal)} kcal · proteína ${Math.round(o.prot)} g · hidratos ${Math.round(o.carb)} g · grasa ${Math.round(o.gras)} g.`,
    `DIETA ACTUAL:\n${dieta}`,
    `LO QUE PIDE LIVIU: ${cuerpo.instruccion.trim().slice(0, 1000)}`,
  ].join("\n\n");

  const r = await pedirIA<{ comidas: ComidaIA[]; explicacion: string }>({
    etiqueta: "dieta-cambio",
    effort: "medium",
    maxTokens: 12000,
    timeoutMs: 110_000,
    schema: FORMATO,
    system: [
      { type: "text", text: INSTRUCCIONES },
      { type: "text", text: `CATÁLOGO (número. nombre kcal proteína/hidratos/grasa por 100 g)\n${catalogo}` },
      { type: "text", text: ctx.estable },
    ],
    messages: [{ role: "user", content: peticion }],
  });
  if (!r.ok || !Array.isArray(r.datos.comidas) || r.datos.comidas.length === 0) return Response.json({ error: ERROR_IA }, { status: 502 });

  const aItems = (l: ItemIA[]) =>
    (l ?? [])
      .map((x) => ({ a: lista[x.n - 1] as Alimento | undefined, g: Math.max(0, Math.round(Number(x.g))) }))
      .filter((x): x is { a: Alimento; g: number } => !!x.a && x.g > 0)
      .map((x) => ({ alimentoId: x.a.id, gramos: x.g }));
  const comidas: BorradorComidaIA[] = r.datos.comidas.map((c, k) => {
    const b = aItems(c.alimentos_b);
    return {
      nombre: String(c.nombre || cuerpo.comidas![k]?.nombre || `Comida ${k + 1}`).slice(0, 40),
      items: aItems(c.alimentos),
      nombreB: b.length ? String(c.nombre_b || "").slice(0, 40) : "",
      itemsB: b.length ? b : null,
    };
  });
  return Response.json({ comidas, explicacion: String(r.datos.explicacion ?? "").trim() });
}
