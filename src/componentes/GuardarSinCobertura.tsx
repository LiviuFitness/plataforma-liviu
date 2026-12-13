"use client";

import { useEffect } from "react";

const CLAVE = "paginas-guardadas-en";
const CADA = 30 * 60 * 1000;

/**
 * Pide al service worker que guarde en el móvil Mi rutina y las sesiones
 * del meso, para poder abrirlas y entrenar sin cobertura. Como mucho una
 * vez cada 30 minutos, y solo con conexión.
 */
export default function GuardarSinCobertura({ diasIds }: { diasIds: string[] }) {
  const clave = diasIds.join(",");
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !navigator.onLine) return;
    try {
      const ultima = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as { t: number; dias: string } | null;
      if (ultima && ultima.dias === clave && Date.now() - ultima.t < CADA) return;
    } catch {
      /* sin almacenamiento: se guarda igual */
    }
    const t = setTimeout(() => {
      void navigator.serviceWorker.ready.then((reg) => {
        reg.active?.postMessage({
          tipo: "guardar-paginas",
          rutas: ["/mi-rutina", ...clave.split(",").filter(Boolean).map((id) => `/sesion/${id}`)],
        });
        try {
          localStorage.setItem(CLAVE, JSON.stringify({ t: Date.now(), dias: clave }));
        } catch {
          /* nada */
        }
      });
    }, 4000);
    return () => clearTimeout(t);
  }, [clave]);
  return null;
}

/** Al cerrar sesión: lo guardado en el móvil es de esta cuenta, se borra */
export async function olvidarPaginasGuardadas() {
  try {
    localStorage.removeItem(CLAVE);
    if ("caches" in window) await caches.delete("livfit-paginas-v1");
  } catch {
    /* nada que borrar */
  }
}
