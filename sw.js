const CACHE = "provepar-asistencia-v6";
const ARCHIVOS = ["./", "./index.html", "./estilos.css", "./app.js", "./config.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-192.png", "./icon-maskable-512.png", "./apple-touch-icon.png", "./favicon-32.png", "./logo-provepar.png", "./isotipo.png"];

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ARCHIVOS)));
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(caches.keys().then((claves) => Promise.all(claves
    .filter((clave) => clave.startsWith("provepar-asistencia-") && clave !== CACHE)
    .map((clave) => caches.delete(clave)))));
});

self.addEventListener("fetch", (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== "GET" || url.origin !== self.location.origin ||
      !ARCHIVOS.some((archivo) => new URL(archivo, self.registration.scope).pathname === url.pathname)) return;
  evento.respondWith(fetch(evento.request).catch(async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(evento.request, { ignoreSearch: true })) || Response.error();
  }));
});
