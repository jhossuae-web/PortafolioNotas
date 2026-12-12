// Service worker: guarda la app para que abra rápido e instalable.
// Siempre intenta la red primero, así nunca muestra una versión vieja si hay internet.
const CACHE = "notas-v2";
const BASE = ["./", "index.html", "docente.html", "css/estilos.css", "js/config.js", "js/calculo.js", "js/insignias.js", "js/alumno.js", "js/docente.js", "manifest.webmanifest", "iconos/icono192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request))
  );
});
