// Service worker del agente de voz (/agente). Guarda SOLO la interfaz (la pagina y sus archivos
// /_astro con nombre versionado) para abrir rapido y mostrar "Sin conexion". NUNCA guarda respuestas
// con datos: /api/ y Supabase (otro dominio) pasan directo a la red.
const CACHE = 'agente-ui-v2';   // v2: borra la v1, que acumulaba archivos de versiones viejas
const MAX_ARCHIVOS = 80;        // /_astro y /brand guardados como maximo; se borran los mas antiguos

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.add('/agente')).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate' && url.pathname.replace(/\/$/, '') === '/agente') {
    // la pagina: primero la red (siempre la ultima version); sin conexion, la guardada
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put('/agente', c)); return r; }).catch(() => caches.match('/agente')));
    return;
  }
  if (url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/brand/')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put(req, c)).then(recortar); } return r; })));
  }
});

// Cada publicacion trae archivos /_astro con nombre nuevo: sin esto el celular guardaria todos para siempre.
async function recortar() {
  const k = await caches.open(CACHE);
  const archivos = (await k.keys()).filter(q => !new URL(q.url).pathname.replace(/\/$/, '').endsWith('/agente'));
  for (const q of archivos.slice(0, Math.max(0, archivos.length - MAX_ARCHIVOS))) await k.delete(q);
}
