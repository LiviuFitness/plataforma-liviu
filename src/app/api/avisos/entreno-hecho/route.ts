import { obtenerUsuario } from "@/lib/supabase/servidor";
import { avisarEntrenadores, clienteServicio, pushDisponible } from "@/lib/push";
import { textoIntervalosHechos, type IntervalosHechos } from "@/lib/intervalos";

export const dynamic = "force-dynamic";

interface FilaSerie {
  kg: number | null;
  tipo: string;
  completada: boolean;
  ejercicio_id?: string | null;
  ejercicio_sustituto_id?: string | null;
  rutina_ejercicios: { ejercicio_id: string } | null;
}

const kgTexto = (kg: number) => `${String(Math.round(kg * 100) / 100).replace(".", ",")} kg`;

/**
 * «Jaume ha terminado Torso A 💪»: aviso al entrenador cada vez que un
 * cliente guarda un entreno, con la duración, las series y los récords.
 * Todo se lee de la sesión guardada; el cuerpo solo dice cuál. Si la
 * apunta el entrenador por el cliente, no se avisa (ya lo sabe).
 */
export async function POST(request: Request) {
  const usuario = await obtenerUsuario();
  if (!usuario) return Response.json({ ok: false }, { status: 401 });
  if (!pushDisponible()) return Response.json({ ok: true });

  const { sesionId } = (await request.json().catch(() => ({}))) as { sesionId?: string };
  if (!sesionId) return Response.json({ ok: false }, { status: 400 });

  const db = clienteServicio();
  /* «*»: así vale con y sin la columna de intervalos (SQL del 8-dic) */
  const { data: sesion } = await db
    .from("sesiones")
    .select("*, rutina_dias ( nombre ), series_realizadas ( *, rutina_ejercicios ( ejercicio_id ) )")
    .eq("id", sesionId)
    .maybeSingle();
  if (!sesion || sesion.cliente_id !== usuario.id) return Response.json({ ok: true });

  const { data: perfil } = await db.from("profiles").select("nombre").eq("id", usuario.id).maybeSingle();
  const pila = String(perfil?.nombre ?? "Un cliente").split(" ")[0];
  const dia = (sesion.rutina_dias as { nombre: string } | null)?.nombre || "su entreno";
  const minutos = sesion.fecha_fin
    ? Math.max(1, Math.round((new Date(sesion.fecha_fin).getTime() - new Date(sesion.fecha_inicio).getTime()) / 60000))
    : null;
  const sensacion = typeof sesion.sensacion === "number" ? ` Sensación: ${sesion.sensacion}/5.` : "";
  const intervalos = (sesion as { intervalos?: IntervalosHechos | null }).intervalos ?? null;

  let titulo: string;
  let cuerpo: string;
  if (intervalos) {
    titulo = `${pila} ha terminado ${dia} 🔥`;
    cuerpo = `${textoIntervalosHechos(intervalos)}${minutos ? ` · ${minutos} min` : ""}.${sensacion}`;
  } else {
    const series = (sesion.series_realizadas ?? []) as FilaSerie[];
    const hechas = series.filter((s) => s.completada && s.tipo !== "calentamiento");
    if (hechas.length === 0) return Response.json({ ok: true });

    /* Récords: el kg más alto de hoy en un ejercicio supera a todo lo de antes */
    const idDe = (s: FilaSerie) => (s.ejercicio_sustituto_id ? null : (s.ejercicio_id ?? s.rutina_ejercicios?.ejercicio_id ?? null));
    const hoy = new Map<string, number>();
    for (const s of hechas) {
      const id = idDe(s);
      if (id && s.kg !== null) hoy.set(id, Math.max(hoy.get(id) ?? 0, Number(s.kg)));
    }
    const records: { id: string; kg: number }[] = [];
    if (hoy.size > 0) {
      const { data: previas } = await db
        .from("sesiones")
        .select("series_realizadas ( *, rutina_ejercicios ( ejercicio_id ) )")
        .eq("cliente_id", usuario.id)
        .lt("fecha_inicio", sesion.fecha_inicio)
        .order("fecha_inicio", { ascending: false })
        .limit(80);
      const antes = new Map<string, number>();
      for (const p of previas ?? []) {
        for (const s of (p.series_realizadas ?? []) as FilaSerie[]) {
          const id = idDe(s);
          if (!id || !hoy.has(id) || !s.completada || s.tipo === "calentamiento" || s.kg === null) continue;
          antes.set(id, Math.max(antes.get(id) ?? 0, Number(s.kg)));
        }
      }
      for (const [id, kg] of hoy) {
        const previo = antes.get(id);
        if (previo !== undefined && kg > previo) records.push({ id, kg });
      }
    }
    let textoRecords = "";
    if (records.length > 0) {
      records.sort((a, b) => b.kg - a.kg);
      const { data: ej } = await db.from("ejercicios").select("nombre").eq("id", records[0].id).maybeSingle();
      const nombre = String(ej?.nombre ?? "").trim();
      const primero = nombre ? `${nombre.charAt(0).toLowerCase()}${nombre.slice(1)} ${kgTexto(records[0].kg)}` : kgTexto(records[0].kg);
      textoRecords = ` · ${records.length} ${records.length === 1 ? "récord" : "récords"} (${primero})`;
    }
    titulo = `${pila} ha terminado ${dia} 💪`;
    cuerpo = `${minutos ? `${minutos} min · ` : ""}${hechas.length} ${hechas.length === 1 ? "serie" : "series"}${textoRecords}. Toca para verlo.`;
  }

  await avisarEntrenadores("entreno_hecho", {
    titulo,
    cuerpo,
    url: `/clientes/${usuario.id}?vista=historial`,
    etiqueta: `entreno-${sesionId}`,
  }).catch(() => 0);
  return Response.json({ ok: true });
}
