import { crearClienteNavegador } from "@/lib/supabase/cliente";

/** Activar las notificaciones en este móvil (solo navegador). */

const CLAVE_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

/** La clave VAPID viene en base64url; el navegador la quiere en bytes. */
function aBytes(base64: string): Uint8Array<ArrayBuffer> {
  const relleno = "=".repeat((4 - (base64.length % 4)) % 4);
  const b = atob((base64 + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(b.length));
  for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
  return bytes;
}

export type EstadoAvisos = "cargando" | "no-soportado" | "instalar" | "bloqueado" | "apagado" | "activo";

export const esIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const esAndroid = () => /android/i.test(navigator.userAgent);
export const appInstalada = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

async function registro(): Promise<ServiceWorkerRegistration> {
  return (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register("/sw.js");
}

/** Cómo están los avisos en este móvil. En iPhone, sin instalar, no hay. */
export async function estadoAvisos(): Promise<EstadoAvisos> {
  const soporta = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!soporta || !CLAVE_PUBLICA) return esIOS() && !appInstalada() ? "instalar" : "no-soportado";
  if (Notification.permission === "denied") return "bloqueado";
  const reg = await navigator.serviceWorker.getRegistration();
  const sus = await reg?.pushManager.getSubscription();
  return sus && Notification.permission === "granted" ? "activo" : "apagado";
}

/** Pide permiso, se suscribe y lo guarda. Lanza si algo falla. */
export async function activarAvisos(usuarioId: string): Promise<EstadoAvisos> {
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") return permiso === "denied" ? "bloqueado" : "apagado";
  const reg = await registro();
  await navigator.serviceWorker.ready;
  const sus =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(CLAVE_PUBLICA) }));
  const json = sus.toJSON();
  const { error } = await crearClienteNavegador()
    .from("push_suscripciones")
    .upsert({
      endpoint: sus.endpoint,
      usuario_id: usuarioId,
      p256dh: json.keys?.p256dh ?? "",
      auth: json.keys?.auth ?? "",
    });
  if (error) throw error;
  return "activo";
}
