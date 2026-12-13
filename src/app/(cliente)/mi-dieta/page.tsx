import { redirect } from "next/navigation";
import { esSoloEntreno } from "@/lib/soloEntreno";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import {
  SELECT_DIETA_COMPLETA,
  type Alimento,
  type Alternativa,
  type ComidaEstructurada,
} from "@/lib/dietas";
import type { Dieta } from "@/lib/tipos";
import { ChevronRight, Pill, ShoppingCart, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { type PlanDieta } from "./VistaDietas";
import DietasPorTurno, { type DietaTurno } from "./DietasPorTurno";
import PreferenciasAlimentos from "./PreferenciasAlimentos";
import AsistenteDieta from "./AsistenteDieta";
import EscanerProducto from "./EscanerProducto";
import AvisoAjuste, { type CambioVisible } from "./AvisoAjuste";
import EstadoVacio from "@/componentes/EstadoVacio";

export const dynamic = "force-dynamic";

function aPlan(fila: unknown): PlanDieta | null {
  const dieta = fila as Dieta | null;
  if (!dieta) return null;
  const comidas = ((dieta.dieta_comidas ?? []) as unknown as ComidaEstructurada[])
    .slice()
    .sort((a, b) => a.orden - b.orden);
  return { dieta, comidas };
}

/** Dieta del cliente: día de entreno y día de descanso, comidas por
 * gramos y equivalencias. */
export default async function PaginaMiDieta() {
  const supabase = await crearClienteServidor();
  const user = await obtenerUsuario();
  if (!user) redirect("/login");
  /* «Solo entrenamiento»: no tiene dieta */
  if (await esSoloEntreno(supabase, user.id)) redirect("/inicio");

  const [{ data: filaEntreno }, { data: filaDescanso }, { data: filasTurno }] = await Promise.all([
    supabase
      .from("dietas")
      .select(SELECT_DIETA_COMPLETA)
      .eq("cliente_id", user.id)
      .eq("activa", true)
      .eq("tipo", "entreno")
      .order("creada_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("dietas")
      .select(SELECT_DIETA_COMPLETA)
      .eq("cliente_id", user.id)
      .eq("activa", true)
      .eq("tipo", "descanso")
      .order("creada_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
    /* Dietas por turno (Mañanas, Noches…): se eligen arriba en Mi dieta */
    supabase
      .from("dietas")
      .select(SELECT_DIETA_COMPLETA)
      .eq("cliente_id", user.id)
      .not("variante", "is", null)
      .order("creada_en"),
  ]);

  const entreno = aPlan(filaEntreno);
  const descanso = aPlan(filaDescanso);
  const variantes: DietaTurno[] = [];
  for (const f of (filasTurno ?? []) as unknown as Dieta[]) {
    let v = variantes.find((x) => x.nombre === f.variante);
    if (!v) variantes.push((v = { nombre: f.variante ?? "", entreno: null, descanso: null }));
    v[f.tipo === "descanso" ? "descanso" : "entreno"] = aPlan(f);
  }

  // Equivalencias de todos los alimentos que aparecen en ambas dietas
  const idsAlimentos = [
    ...new Set(
      [
        ...(entreno?.comidas ?? []),
        ...(descanso?.comidas ?? []),
        ...variantes.flatMap((v) => [...(v.entreno?.comidas ?? []), ...(v.descanso?.comidas ?? [])]),
      ].flatMap((c) =>
        (c.dieta_comida_alimentos ?? []).map((i) => i.alimento_id)
      )
    ),
  ];
  let equivalencias: Alternativa[] = [];
  if (idsAlimentos.length > 0) {
    const { data: alt } = await supabase
      .from("alimento_alternativas")
      .select("alimento_id, nombre, gramos, orden")
      .in("alimento_id", idsAlimentos)
      .order("orden");
    equivalencias = (alt ?? []) as Alternativa[];
  }
  const equivPorAlimento = new Map<string, Alternativa[]>();
  for (const e of equivalencias) {
    const lista = equivPorAlimento.get(e.alimento_id) ?? [];
    lista.push(e);
    equivPorAlimento.set(e.alimento_id, lista);
  }

  /* Comidas marcadas hoy (fecha de Madrid: de madrugada sigue siendo
   * el día en que se cena, no el siguiente del servidor en UTC) */
  const hoyMadrid = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const [{ data: catalogo }, { data: exclusiones }, { data: hechasHoy }, { data: ultimoAjuste }, { data: suplementos }] = await Promise.all([
    supabase
      .from("alimentos")
      .select("id, nombre, kcal_100, prot_100, carb_100, gras_100, fibra_100, categoria")
      .neq("nombre", "Añadir alimento")
      .order("nombre"),
    supabase
      .from("alimentos_excluidos")
      .select("alimento_id")
      .eq("cliente_id", user.id),
    supabase.from("comidas_hechas").select("comida").eq("cliente_id", user.id).eq("fecha", hoyMadrid),
    /* El último ajuste de cantidades (de las 2 últimas semanas) */
    supabase
      .from("revisiones_kcal")
      .select("id, creado_en, cambios")
      .eq("cliente_id", user.id)
      .not("cambios", "is", null)
      .gte("creado_en", new Date(new Date().setDate(new Date().getDate() - 14)).toISOString())
      .order("creado_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
    /* Sus suplementos (si la tabla aún no existe, sale sin ellos) */
    supabase.from("suplementos").select("id, nombre, pauta").eq("cliente_id", user.id).order("orden").order("creado_en"),
  ]);

  return (
    <>
      <h1 className="h1">Mi dieta</h1>
      <div className="sub mb-4">Tu plan de hoy</div>

      {ultimoAjuste && (
        <AvisoAjuste
          id={ultimoAjuste.id as string}
          fecha={ultimoAjuste.creado_en as string}
          cambios={(ultimoAjuste.cambios ?? []) as CambioVisible[]}
        />
      )}

      {!entreno && !descanso ? (
        <section className="tarjeta">
          <EstadoVacio
            Icono={UtensilsCrossed}
            color="var(--color-verde)"
            imagen="/vacios/dieta.webp"
            titulo="Tu dieta está en el horno 🔥"
            descripcion="En cuanto tu entrenador te asigne el plan de comidas, aparecerá aquí con las cantidades exactas de cada alimento."
          />
        </section>
      ) : (
        <>
          {/* La dieta no se rompe en el súper, se rompe en la nevera
            * vacía. Esto suma la semana entera y la ordena por pasillos. */}
          <Link href="/mi-dieta/compra" className="fila anim-pulsable !py-3 mb-3">
            <ShoppingCart size={17} className="text-acento shrink-0" />
            <div className="flex-1 min-w-0 text-[13.5px] text-texto-2">
              Lista de la compra de la semana
            </div>
            <ChevronRight size={16} className="text-atenuado shrink-0" />
          </Link>

          {/* Solo aparece cuando la clave de la IA está puesta en Vercel */}
          {process.env.ANTHROPIC_API_KEY && (
            <>
              <EscanerProducto />
              <AsistenteDieta />
            </>
          )}

          <DietasPorTurno
            principal={{
              nombre: entreno?.dieta.numero ? `Dieta ${entreno.dieta.numero}` : "Mi dieta",
              entreno,
              descanso,
            }}
            variantes={variantes}
            equivalencias={equivPorAlimento}
            registro={{
              clienteId: user.id,
              fecha: hoyMadrid,
              hechas: (hechasHoy ?? []).map((h) => h.comida as string),
            }}
          />
        </>
      )}

      {(suplementos ?? []).length > 0 && (
        <>
          <div className="titulo-seccion flex items-center gap-2 mt-6">
            <Pill size={16} className="text-acento" /> Tus suplementos
          </div>
          <section className="tarjeta !py-1">
            {(suplementos ?? []).map((s) => (
              <div key={s.id as string} className="py-2.5 border-b border-borde last:border-0">
                <div className="text-[14px] font-semibold break-words">{s.nombre as string}</div>
                {s.pauta && <div className="text-atenuado text-[12.5px] break-words">{s.pauta as string}</div>}
              </div>
            ))}
          </section>
        </>
      )}

      <PreferenciasAlimentos
        clienteId={user.id}
        catalogo={(catalogo ?? []) as Alimento[]}
        excluidosIniciales={(exclusiones ?? []).map((e) => e.alimento_id)}
      />
    </>
  );
}
