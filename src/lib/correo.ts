/**
 * Correos de la app (recordatorios a quien no tiene las notificaciones
 * activadas), con Resend por su API HTTP: sin librerías.
 *
 * Se activa con RESEND_API_KEY en Vercel. Sin ella no se envía nada y la
 * app sigue igual. El remitente sale de CORREO_REMITENTE (por defecto
 * «Liviu · LivFit <avisos@livfit.es>»): el dominio tiene que estar
 * verificado en Resend.
 */

export function correoDisponible(): boolean {
  return !!process.env.RESEND_API_KEY;
}

const URL_APP = process.env.NEXT_PUBLIC_URL_APP ?? "https://app.livfit.es";

const escapar = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plantilla sencilla con un botón (se ve bien en Gmail, Outlook y el móvil) */
export function plantillaCorreo({
  saludo,
  parrafos,
  boton,
  ruta,
  pie,
}: {
  saludo: string;
  parrafos: string[];
  boton: string;
  ruta: string;
  pie?: string;
}): string {
  const enlace = `${URL_APP}${ruta}`;
  return `<!doctype html><html lang="es"><body style="margin:0;padding:0;background:#f3f5f7">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f7;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;padding:28px 24px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#15181c">
<tr><td style="font-size:13px;font-weight:700;letter-spacing:.08em;color:#1f9bd1;padding-bottom:14px">LIVFIT</td></tr>
<tr><td style="font-size:20px;font-weight:700;line-height:1.3;padding-bottom:12px">${escapar(saludo)}</td></tr>
${parrafos.map((p) => `<tr><td style="font-size:15px;line-height:1.55;color:#3b424a;padding-bottom:12px">${escapar(p)}</td></tr>`).join("")}
<tr><td style="padding:10px 0 18px"><a href="${enlace}" style="display:inline-block;background:#27a9e1;color:#06141c;text-decoration:none;font-weight:700;font-size:15px;padding:13px 22px;border-radius:12px">${escapar(boton)}</a></td></tr>
<tr><td style="font-size:14px;line-height:1.5;color:#3b424a">Liviu</td></tr>
${pie ? `<tr><td style="font-size:12px;line-height:1.5;color:#8a939c;padding-top:18px;border-top:1px solid #e6e9ec">${escapar(pie)}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}

/** Envía un correo. Devuelve true si Resend lo aceptó. */
export async function enviarCorreo(para: string, asunto: string, html: string, texto: string): Promise<boolean> {
  const clave = process.env.RESEND_API_KEY;
  if (!clave || !para.includes("@")) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.CORREO_REMITENTE ?? "Liviu · LivFit <avisos@livfit.es>",
        to: [para],
        subject: asunto,
        html,
        text: texto,
      }),
      signal: AbortSignal.timeout(10000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** El recordatorio de la revisión semanal, por correo */
export function correoRevision(nombre: string, ultimoDia: boolean) {
  const pila = nombre.split(" ")[0] || "";
  const asunto = ultimoDia ? `Último día para tu revisión de la semana, ${pila}` : `Te falta tu revisión de la semana, ${pila}`;
  const parrafos = [
    ultimoDia
      ? "Hoy es el último día para enviar tu revisión semanal (hasta las 23:59)."
      : "Aún no me has enviado tu revisión de esta semana.",
    "Son un par de minutos y la necesito para ajustar tu plan de la semana que viene.",
  ];
  const pie = "Te escribo por correo porque no tienes activadas las notificaciones de la app. Puedes activarlas en Perfil › Avisos para recibirlas en el móvil.";
  return {
    asunto,
    html: plantillaCorreo({ saludo: `¡Hola ${pila}!`, parrafos, boton: "Rellenar mi revisión", ruta: "/mi-progreso?revision=1", pie }),
    texto: `¡Hola ${pila}!\n\n${parrafos.join("\n\n")}\n\nRellénala aquí: ${URL_APP}/mi-progreso?revision=1\n\nLiviu\n\n${pie}`,
  };
}

/** Pedir que activen los avisos de la app (a quien no los tiene) */
export function correoActivarAvisos(nombre: string) {
  const pila = nombre.split(" ")[0] || "";
  const asunto = `${pila}, activa los avisos de LivFit para no perderte nada`;
  const parrafos = [
    "Ahora mismo no tienes activados los avisos de la app, así que no te llegan mis mensajes, los recordatorios de entrenar ni el de la revisión semanal.",
    "Activarlos son 20 segundos: abre la app y, en Inicio, toca la tarjeta «Activa tus avisos».",
    "En iPhone, antes tienes que añadir la app a la pantalla de inicio (botón Compartir › «Añadir a pantalla de inicio») y abrirla desde ese icono. En Android, acepta cuando el móvil te pregunte si permites las notificaciones.",
  ];
  return {
    asunto,
    html: plantillaCorreo({ saludo: `¡Hola ${pila}!`, parrafos, boton: "Abrir LivFit", ruta: "/inicio" }),
    texto: `¡Hola ${pila}!\n\n${parrafos.join("\n\n")}\n\nAbre la app: ${URL_APP}/inicio\n\nLiviu`,
  };
}
