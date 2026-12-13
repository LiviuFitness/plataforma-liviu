/* Service worker: hace la app instalable (PWA), recibe las
   notificaciones push (mensajes, recordatorios de entreno y de peso) y
   guarda en el móvil Inicio, Mi rutina y las sesiones del cliente para
   que pueda entrenar sin cobertura (el entreno se sube solo después). */
const PAGINAS = "livfit-paginas-v1";
const ESTATICOS = "livfit-estaticos-v1";

/* Solo estas pantallas se guardan: lo que hace falta para entrenar */
const GUARDABLE = /^\/(inicio|mi-rutina|sesion\/[^/]+)\/?$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evento) =>
  evento.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(
          claves
            .filter((c) => c.startsWith("livfit-") && c !== PAGINAS && c !== ESTATICOS)
            .map((c) => caches.delete(c))
        )
      )
      .then(() => self.clients.claim())
  )
);

/** Página sencilla cuando no hay red ni copia guardada */
function paginaSinRed() {
  return new Response(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin conexión · LivFit</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0d10;color:#e8eaed;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px}button{margin-top:18px;background:#27a9e1;color:#06141c;border:0;border-radius:14px;padding:12px 22px;font-weight:700;font-size:15px}</style></head>
<body><div><div style="font-size:40px">📶</div><h1 style="font-size:22px;margin:8px 0">Sin conexión</h1>
<p style="color:#9aa3ad;margin:0">Esta pantalla no está guardada en tu móvil.<br>Tus entrenos sí: abre la app con conexión una vez y luego podrás entrenar sin cobertura.</p>
<button onclick="location.href='/inicio'">Ir a Inicio</button></div></body></html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

/** Guarda la página y los archivos de la app que necesita para funcionar */
async function guardarPagina(url, respuesta) {
  const cache = await caches.open(PAGINAS);
  const html = await respuesta.clone().text();
  await cache.put(url, respuesta);
  const estaticos = await caches.open(ESTATICOS);
  const rutas = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)]+/g) || [])];
  await Promise.all(
    rutas.map(async (r) => {
      if (await estaticos.match(r)) return;
      try {
        const res = await fetch(r);
        if (res.ok) await estaticos.put(r, res);
      } catch {
        /* sin red: ya se guardará otro día */
      }
    })
  );
}

async function navegar(evento, url) {
  try {
    const res = await fetch(evento.request);
    const final = new URL(res.url || url.href);
    if (res.ok && res.status === 200 && final.origin === url.origin && GUARDABLE.test(final.pathname)) {
      evento.waitUntil(guardarPagina(final.pathname, res.clone()).catch(() => {}));
    }
    return res;
  } catch {
    const cache = await caches.open(PAGINAS);
    const ruta = url.pathname === "/" ? "/inicio" : url.pathname.replace(/\/$/, "");
    return (await cache.match(ruta, { ignoreSearch: true, ignoreVary: true })) || paginaSinRed();
  }
}

self.addEventListener("fetch", (evento) => {
  const pet = evento.request;
  if (pet.method !== "GET") return;
  const url = new URL(pet.url);
  if (url.origin !== self.location.origin) return;

  /* Pantallas: primero la red (siempre lo último); sin red, la copia */
  if (pet.mode === "navigate") {
    evento.respondWith(navegar(evento, url));
    return;
  }

  /* Archivos de la app (llevan huella en el nombre: no cambian nunca) */
  if (url.pathname.startsWith("/_next/static/")) {
    evento.respondWith(
      caches.open(ESTATICOS).then(async (cache) => {
        const guardado = await cache.match(pet);
        if (guardado) return guardado;
        const res = await fetch(pet);
        if (res.ok) evento.waitUntil(cache.put(pet, res.clone()));
        return res;
      })
    );
  }
  /* Lo demás (datos, vídeos, fotos): directo a red, como siempre */
});

/* La app pide guardar las sesiones de su meso para tenerlas sin red */
self.addEventListener("message", (evento) => {
  const d = evento.data || {};
  if (d.tipo === "guardar-paginas" && Array.isArray(d.rutas)) {
    evento.waitUntil(
      Promise.all(
        d.rutas
          .filter((r) => typeof r === "string" && GUARDABLE.test(r))
          .map(async (r) => {
            try {
              const res = await fetch(r, { credentials: "same-origin" });
              const final = new URL(res.url);
              if (res.ok && !res.redirected && GUARDABLE.test(final.pathname)) await guardarPagina(r, res);
            } catch {
              /* sin red: se intentará la próxima vez */
            }
          })
      )
    );
  }
  if (d.tipo === "olvidar-paginas") {
    evento.waitUntil(caches.delete(PAGINAS));
  }
});

self.addEventListener("push", (evento) => {
  let datos = {};
  try {
    datos = evento.data ? evento.data.json() : {};
  } catch {
    datos = { titulo: "LivFit", cuerpo: evento.data ? evento.data.text() : "" };
  }
  const titulo = datos.titulo || "LivFit";
  /* Número sobre el icono de la app (iPhone y Android, con la app instalada) */
  const insignia =
    typeof datos.insignia === "number" && self.navigator.setAppBadge
      ? self.navigator.setAppBadge(datos.insignia).catch(() => {})
      : Promise.resolve();
  evento.waitUntil(
    Promise.all([insignia, self.registration.showNotification(titulo, {
      body: datos.cuerpo || "",
      icon: "/icono-192.png",
      badge: "/icono-192.png",
      tag: datos.etiqueta || undefined,
      data: { url: datos.url || "/" },
    })])
  );
});

/* Al tocarla: si la app ya está abierta, se va a esa pantalla; si no, se abre */
self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const url = new URL((evento.notification.data && evento.notification.data.url) || "/", self.location.origin).href;
  evento.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ventanas) => {
      for (const v of ventanas) {
        if ("focus" in v) {
          v.navigate(url).catch(() => {});
          return v.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
