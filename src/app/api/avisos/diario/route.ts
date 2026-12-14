import { correoDisponible, correoRevision, enviarCorreo } from "@/lib/correo";
import { clienteServicio, enviarAvisos, pushDisponible } from "@/lib/push";
import { proximaRenovacion } from "@/lib/renovaciones";
import type { Plan } from "@/lib/tipos";
import { calcularRevisionSemanal, ritmoPorDefecto, sugerenciaAjusteKcal } from "@/lib/revision";
import { informeDeLaSemana, avisoDelInforme } from "@/lib/entradasInforme";
import { semanasDelMeso } from "@/lib/semanasMeso";

export const dynamic = "force-dynamic";

const DIA = 86400000;

/**
 * Avisos del día. Lo llama el cron de Vercel una vez por la mañana (ver
 * vercel.json), protegido con CRON_SECRET:
 *  · Entreno: a quien lleva 2 días sin entrenar (y no más de 10: a partir
 *    de ahí es una conversación tuya, no un recordatorio automático).
 *  · Peso: los lunes, a quien aún no se ha pesado ese día.
 *  · Revisión semanal: el sábado por la mañana, a todos («ya está
 *    abierta»); el domingo, a quien aún no la ha enviado.
 *  · Cobros: al entrenador, si hoy renueva alguien que aún no ha pagado.
 *  · Ajustes de dieta: los lunes, al entrenador, quién se ha salido del
 *    ritmo de su objetivo (el ajuste en gramos le espera en la ronda).
 *  · Fin de mesociclo: al entrenador, cuando un cliente termina la
 *    penúltima semana de su rutina (una sola vez por rutina).
 *  · Informe semanal: los sábados, al entrenador, el resumen de la
 *    semana con cuántos clientes hay en cada apartado (como el del Excel).
 *  · Pausas: quita la pausa a quien vuelve hoy.
 */
export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || request.headers.get("authorization") !== `Bearer ${secreto}`) {
    return Response.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }
  const db = clienteServicio();
  const ahora = Date.now();
  const hoyMadrid = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

  /* Pausas que acaban hoy (o antes): vuelven a estar activos. Se deja
   * pausa_hasta para que «Hoy» te diga «vuelve de su pausa». */
  const { data: vuelven } = await db
    .from("profiles")
    .update({ estado: "activo" })
    .eq("rol", "cliente")
    .eq("estado", "pausado")
    .lte("pausa_hasta", hoyMadrid)
    .select("id");

  if (!pushDisponible()) return Response.json({ ok: true, enviados: 0, motivo: "sin claves", vuelven: vuelven?.length ?? 0 });
  const diaSemana = new Date().toLocaleDateString("en-GB", { weekday: "long", timeZone: "Europe/Madrid" });
  const esLunes = diaSemana === "Monday";
  const esDomingo = diaSemana === "Sunday";
  const esSabado = diaSemana === "Saturday";

  const [{ data: clientes }, { data: sesiones }, { data: rutinas }, { data: pesosHoy }] = await Promise.all([
    db.from("profiles").select("id, nombre, fecha_alta, plan").eq("rol", "cliente").eq("estado", "activo"),
    db
      .from("sesiones")
      .select("cliente_id, fecha_inicio")
      .gte("fecha_inicio", new Date(ahora - 12 * DIA).toISOString())
      .order("fecha_inicio", { ascending: false }),
    db.from("rutinas").select("cliente_id").eq("activa", true).not("cliente_id", "is", null),
    db.from("medidas").select("cliente_id").eq("fecha", hoyMadrid).not("peso", "is", null),
  ]);

  const conRutina = new Set((rutinas ?? []).map((r) => r.cliente_id as string));
  const ultima = new Map<string, number>();
  for (const s of sesiones ?? []) {
    if (!ultima.has(s.cliente_id)) ultima.set(s.cliente_id, new Date(s.fecha_inicio).getTime());
  }
  const pila = new Map((clientes ?? []).map((c) => [c.id as string, String(c.nombre).split(" ")[0]]));

  /* Entreno */
  const paraEntreno = (clientes ?? [])
    .filter((c) => conRutina.has(c.id))
    .filter((c) => {
      const t = ultima.get(c.id);
      /* Sin sesiones en 12 días: o es nuevo (y aún no ha empezado) o
       * lleva mucho parado; en los dos casos no toca un aviso automático */
      if (t === undefined) return false;
      const dias = Math.floor((ahora - t) / DIA);
      return dias >= 2 && dias <= 10;
    })
    .map((c) => c.id as string);
  const enviadosEntreno = await enviarAvisos(paraEntreno, "entreno", (id) => ({
    titulo: `¿Entrenamos hoy, ${pila.get(id)}? 💪`,
    cuerpo: "Llevas un par de días sin entrenar. Tu próximo entreno te espera en la app.",
    url: "/inicio",
    etiqueta: "entreno",
  }));

  /* Peso, los lunes */
  let enviadosPeso = 0;
  if (esLunes) {
    const yaPesados = new Set((pesosHoy ?? []).map((m) => m.cliente_id as string));
    const paraPeso = (clientes ?? []).map((c) => c.id as string).filter((id) => !yaPesados.has(id));
    enviadosPeso = await enviarAvisos(paraPeso, "peso", () => ({
      titulo: "Toca pesarse ⚖️",
      cuerpo: "En ayunas y después del baño. Apúntalo en Inicio en un momento.",
      url: "/inicio",
      etiqueta: "peso",
    }));
  }

  /* Revisión semanal: el sábado se abre, el domingo se recuerda y el
   * lunes (último día, cuenta como la semana pasada) a quien falte */
  let enviadosRevision = 0;
  /* Hasta el 6-dic los clientes aún contestan el Google Forms */
  if ((esSabado || esDomingo || esLunes) && hoyMadrid >= "2026-12-12") {
    const [a, m, d] = hoyMadrid.split("-").map(Number);
    const lunes = new Date(Date.UTC(a, m - 1, d - (esSabado ? 5 : esDomingo ? 6 : 7))).toISOString().slice(0, 10);
    const [{ count: preguntas }, { data: respondidos }] = await Promise.all([
      db.from("preguntas_revision").select("id", { count: "exact", head: true }).eq("activa", true),
      db.from("respuestas_revision").select("cliente_id").eq("semana", lunes),
    ]);
    if ((preguntas ?? 0) > 0) {
      const ya = new Set((respondidos ?? []).map((r) => r.cliente_id as string));
      /* El lunes, último día: por correo a quien le falta y no tiene
       * avisos en el móvil (solo si el correo está configurado) */
      if (esLunes && correoDisponible()) {
        const faltan = (clientes ?? []).map((c) => c.id as string).filter((id) => !ya.has(id));
        if (faltan.length) {
          const [{ data: subs }, { data: datos }] = await Promise.all([
            db.from("push_suscripciones").select("usuario_id").in("usuario_id", faltan),
            db.from("profiles").select("id, nombre, email").in("id", faltan),
          ]);
          const conMovil = new Set((subs ?? []).map((s) => s.usuario_id as string));
          await Promise.all(
            (datos ?? [])
              .filter((p) => !conMovil.has(p.id as string) && String(p.email ?? "").includes("@"))
              .map(async (p) => {
                const c = correoRevision(String(p.nombre), true);
                if (await enviarCorreo(String(p.email), c.asunto, c.html, c.texto)) enviadosRevision++;
              })
          );
        }
      }
      enviadosRevision = await enviarAvisos(
        (clientes ?? []).map((c) => c.id as string).filter((id) => !ya.has(id)),
        "revision",
        (id) =>
          esSabado
            ? {
                titulo: `Tu revisión de la semana ya está abierta, ${pila.get(id)} 📋`,
                cuerpo: "Tienes hasta el domingo a las 23:59. Son un par de minutos.",
                url: "/mi-progreso?revision=1",
                etiqueta: "revision",
              }
            : esDomingo
              ? {
                  titulo: `¿Cómo ha ido tu semana, ${pila.get(id)}?`,
                  cuerpo: "Envía hoy tu revisión de la semana. Si no te da tiempo, tienes hasta mañana.",
                  url: "/mi-progreso?revision=1",
                  etiqueta: "revision",
                }
              : {
                  titulo: `Último día para tu revisión, ${pila.get(id)} 📋`,
                  cuerpo: "Hoy hasta las 23:59. Tu entrenador la necesita para ajustar tu semana.",
                  url: "/mi-progreso?revision=1",
                  etiqueta: "revision",
                }
      );
    }
  }

  /* Cobros de hoy, al entrenador */
  let enviadosCobros = 0;
  const [a, m, d] = hoyMadrid.split("-").map(Number);
  const hoyFecha = new Date(a, m - 1, d);
  const renuevanHoy = (clientes ?? []).filter((c) => {
    if (!c.fecha_alta) return false;
    const r = proximaRenovacion(String(c.fecha_alta), c.plan as Plan | null, hoyFecha);
    return r?.enDias === 0;
  });
  if (renuevanHoy.length > 0) {
    const hace10 = new Date(Date.UTC(a, m - 1, d - 10)).toISOString().slice(0, 10);
    const { data: pagos } = await db
      .from("pagos")
      .select("cliente_id, importe, fecha")
      .in("cliente_id", renuevanHoy.map((c) => c.id as string))
      .order("fecha", { ascending: false });
    const pagado = new Set((pagos ?? []).filter((p) => p.fecha >= hace10).map((p) => p.cliente_id as string));
    const ultimoImporte = new Map<string, number>();
    for (const p of pagos ?? []) if (!ultimoImporte.has(p.cliente_id)) ultimoImporte.set(p.cliente_id, Number(p.importe));
    const pendientes = renuevanHoy.filter((c) => !pagado.has(c.id));
    if (pendientes.length > 0) {
      const lista = pendientes
        .map((c) => {
          const imp = ultimoImporte.get(c.id);
          return `${c.nombre}${imp ? ` (${imp.toLocaleString("es-ES")} €)` : ""}`;
        })
        .join(", ");
      const { data: entrenadores } = await db.from("profiles").select("id").eq("rol", "entrenador");
      enviadosCobros = await enviarAvisos(
        (entrenadores ?? []).map((e) => e.id as string),
        "cobros",
        () => ({
          titulo: pendientes.length === 1 ? "Hoy renueva 1 cliente" : `Hoy renuevan ${pendientes.length} clientes`,
          cuerpo: `${lista}. Toca para marcar el pago.`,
          url: "/hoy",
          etiqueta: "cobros",
        })
      );
    }
  }

  const { data: entrenadores } = await db.from("profiles").select("id").eq("rol", "entrenador");
  const idsEntrenador = (entrenadores ?? []).map((e) => e.id as string);

  /* Ajustes de dieta, los lunes */
  let enviadosAjustes = 0;
  if (esLunes && idsEntrenador.length > 0) {
    const lunesISO = hoyMadrid;
    const [{ data: perfiles }, { data: medidas }, { data: ajustados }, { data: conDieta }] = await Promise.all([
      db.from("profiles").select("id, nombre, objetivo, objetivo_ritmo_semanal_pct").eq("rol", "cliente").eq("estado", "activo"),
      db
        .from("medidas")
        .select("cliente_id, fecha, peso")
        .not("peso", "is", null)
        .gte("fecha", new Date(ahora - 42 * DIA).toISOString().slice(0, 10)),
      db.from("revisiones_kcal").select("cliente_id").gte("creado_en", `${lunesISO}T00:00:00`),
      db.from("dietas").select("cliente_id").eq("activa", true).eq("tipo", "entreno").not("cliente_id", "is", null),
    ]);
    const yaAjustados = new Set((ajustados ?? []).map((x) => x.cliente_id as string));
    const tienenDieta = new Set((conDieta ?? []).map((x) => x.cliente_id as string));
    const fuera = (perfiles ?? []).filter((c) => {
      if (yaAjustados.has(c.id) || !tienenDieta.has(c.id)) return false;
      const semanas = calcularRevisionSemanal(
        (medidas ?? [])
          .filter((m) => m.cliente_id === c.id)
          .map((m) => ({ fecha: String(m.fecha), peso: Number(m.peso) }))
      ).filter((x) => x.inicioSemana < lunesISO);
      const ultimaSemana = semanas[semanas.length - 1];
      if (!ultimaSemana) return false;
      const ritmo = (c.objetivo_ritmo_semanal_pct as number | null) ?? ritmoPorDefecto(c.objetivo as string | null);
      return sugerenciaAjusteKcal(ultimaSemana.variacionPct, ritmo) !== null;
    });
    if (fuera.length > 0) {
      const nombres = fuera.map((c) => String(c.nombre).split(" ")[0]);
      const lista = nombres.length <= 3 ? nombres.join(", ").replace(/, ([^,]*)$/, " y $1") : `${nombres.slice(0, 3).join(", ")} y ${nombres.length - 3} más`;
      enviadosAjustes = await enviarAvisos(idsEntrenador, "revision", () => ({
        titulo: fuera.length === 1 ? "1 ajuste de dieta preparado" : `${fuera.length} ajustes de dieta preparados`,
        cuerpo: `${lista} ${fuera.length === 1 ? "se ha salido" : "se han salido"} del ritmo de su objetivo. Revísalo en la ronda: los gramos ya están calculados.`,
        url: "/revision",
        etiqueta: "ajustes",
      }));
    }
  }

  /* Informe semanal, los sábados */
  let enviadosInforme = 0;
  if (esSabado && idsEntrenador.length > 0) {
    const { titulo, cuerpo } = avisoDelInforme(await informeDeLaSemana(db, hoyMadrid));
    enviadosInforme = await enviarAvisos(idsEntrenador, "revision", () => ({
      titulo,
      cuerpo,
      url: "/revision",
      etiqueta: "informe-semanal",
    }));
  }

  /* Fin de mesociclo: terminó la penúltima semana de su rutina */
  let enviadosMesociclo = 0;
  if (idsEntrenador.length > 0) {
    const { data: rutinasMeso } = await db
      .from("rutinas")
      .select("id, nombre, semana_actual, cliente_id, aviso_fin_meso_en, rutina_dias ( id, semana, opcional )")
      .eq("activa", true)
      .eq("es_plantilla", false)
      .not("cliente_id", "is", null)
      .is("aviso_fin_meso_en", null);
    const activos = new Set((clientes ?? []).map((c) => c.id as string));
    const candidatas = (rutinasMeso ?? []).filter((r) => {
      const dias = (r.rutina_dias ?? []) as { id: string; semana: number }[];
      const total = dias.length ? semanasDelMeso(dias.map((d) => d.semana)) : 0;
      return activos.has(r.cliente_id as string) && total >= 4 && Number(r.semana_actual) >= total - 1;
    });
    if (candidatas.length > 0) {
      /* ¿Tiene hecho cada día de la penúltima semana? (o ya está en la última) */
      const idsDias = candidatas.flatMap((r) => ((r.rutina_dias ?? []) as { id: string }[]).map((d) => d.id));
      const { data: hechas } = await db.from("sesiones").select("dia_id").in("dia_id", idsDias);
      const conSesion = new Set((hechas ?? []).map((x) => x.dia_id as string));
      const terminadas: { id: string; cliente: string; nombre: string; total: number }[] = [];
      for (const r of candidatas) {
        const dias = (r.rutina_dias ?? []) as { id: string; semana: number; opcional?: boolean }[];
        const total = semanasDelMeso(dias.map((d) => d.semana));
        /* Los días opcionales no hacen falta para dar la semana por hecha */
        const penultima = dias.filter((d) => d.semana === total - 1 && !d.opcional);
        const terminada = Number(r.semana_actual) >= total || (penultima.length > 0 && penultima.every((d) => conSesion.has(d.id)));
        if (terminada) terminadas.push({ id: r.id as string, cliente: r.cliente_id as string, nombre: r.nombre as string, total });
      }
      if (terminadas.length > 0) {
        /* Uno solo con todos: varios a la vez serían ruido */
        const nombres = terminadas.map((t) => pila.get(t.cliente) ?? "un cliente");
        const lista = nombres.length <= 4 ? nombres.join(", ").replace(/, ([^,]*)$/, " y $1") : `${nombres.slice(0, 4).join(", ")} y ${nombres.length - 4} más`;
        const uno = terminadas[0];
        enviadosMesociclo = await enviarAvisos(idsEntrenador, "revision", () =>
          terminadas.length === 1
            ? {
                titulo: `Nuevo mesociclo para ${nombres[0]}`,
                cuerpo: `Ha terminado la semana ${uno.total - 1} de ${uno.total} de «${uno.nombre}». Prepárale el siguiente.`,
                url: `/clientes/${uno.cliente}?vista=entreno`,
                etiqueta: `mesociclo-${uno.id}`,
              }
            : {
                titulo: `${terminadas.length} clientes acaban el mesociclo`,
                cuerpo: `${lista}. Prepárales el siguiente: los tienes en Hoy.`,
                url: "/hoy",
                etiqueta: "mesociclos",
              }
        );
        /* Solo cuenta como avisado si te ha llegado: sin avisos activados
         * se vuelve a intentar al día siguiente */
        if (enviadosMesociclo > 0)
          await db
            .from("rutinas")
            .update({ aviso_fin_meso_en: new Date().toISOString() })
            .in("id", terminadas.map((t) => t.id));
      }
    }
  }

  return Response.json({
    ok: true,
    ajustes: enviadosAjustes,
    informe: enviadosInforme,
    mesociclo: enviadosMesociclo,
    entreno: enviadosEntreno,
    peso: enviadosPeso,
    revision: enviadosRevision,
    cobros: enviadosCobros,
    momento: new Date().toISOString(),
  });
}
