/**
 * Teléfono del cliente para WhatsApp: se guarda solo con cifras y prefijo
 * de país (34612345678). Un móvil español de 9 cifras lleva el 34 delante.
 */
export function normalizarTelefono(texto: string): string | null {
  let d = texto.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  d = d.replace(/\D/g, "");
  if (/^[6789]\d{8}$/.test(d)) d = `34${d}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

/** 34612345678 → "+34 612 345 678" */
export function verTelefono(t: string): string {
  if (t.startsWith("34") && t.length === 11) return `+34 ${t.slice(2, 5)} ${t.slice(5, 8)} ${t.slice(8)}`;
  return `+${t}`;
}

/** Enlace de WhatsApp: directo a su chat si hay teléfono; si no, eliges el contacto */
export function enlaceWhatsApp(texto: string, telefono?: string | null): string {
  return `https://wa.me/${telefono ?? ""}?text=${encodeURIComponent(texto)}`;
}
