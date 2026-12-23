// Service worker do Diecord: abre na hora pela cópia guardada e confere no servidor, em segundo plano, se há versão nova
const CACHE = 'diecord-v10', HOME = './index.html', FIXED = ['./manifest.webmanifest', './icon-192.png'];
const partsOf = (html) => Array.from(new Set(html.match(/[\w.-]+\?v=[a-f0-9]{12}/g) || [])).map((p) => `./${p}`);

// Só troca a página guardada depois que todas as partes da versão nova chegaram inteiras
let running = null;
const update = () => running || (running = (async () => {
  const res = await fetch(HOME, { cache: 'no-cache' }), html = res.ok ? await res.text() : '';
  if (!html.includes('<meta name="diecord"')) return false;   // a tela de espera da hospedagem não é o app
  const c = await caches.open(CACHE), old = await c.match(HOME), before = old && await old.text();
  if (before === html) return false;
  const parts = partsOf(html);
  await Promise.all(parts.map(async (p) => { if (!(await c.match(p))) await c.add(p); }));
  await c.put(HOME, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  const keep = [...parts, ...(before ? partsOf(before) : []), HOME, ...FIXED].map((p) => new URL(p, location).href);   // a página aberta ainda usa a versão de antes
  await Promise.all((await c.keys()).map((r) => (keep.includes(r.url) ? null : c.delete(r))));
  return Boolean(before);
})().finally(() => { running = null; }));

async function check(wait) {
  const ready = new Promise((r) => setTimeout(r, wait));
  try {
    if (!(await update())) return;
    await ready;
    (await self.clients.matchAll({ type: 'window' })).forEach((w) => w.postMessage('nova-versao'));
  } catch (err) {}
}
// O programa pode ficar dias aberto: ao reconectar depois de um reinício do servidor, a página pede para conferir
self.addEventListener('message', (e) => { if (e.data === 'conferir') e.waitUntil(check(0)); });

self.addEventListener('install', (e) => {
  e.waitUntil(update().then(() => caches.open(CACHE)).then(async (c) => { if (!(await c.match(HOME))) throw new Error('sem página'); return c.addAll(FIXED); }));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), scope = new URL('./', location);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    // Todo link de sala (?room=...) é a mesma página; os outros endereços (arquivos enviados) seguem direto
    if (url.pathname !== scope.pathname && url.pathname !== `${scope.pathname}index.html`) return;
    const cached = caches.open(CACHE).then((c) => c.match(HOME));
    e.respondWith(cached.then((r) => r || fetch(e.request)));
    e.waitUntil(cached.then(() => check(1200)));   // a página precisa já existir para receber o aviso
    return;
  }
  if (url.searchParams.has('v') || FIXED.some((a) => url.pathname.endsWith(a.slice(1)))) e.respondWith(caches.open(CACHE).then((c) => c.match(e.request)).then((r) => r || fetch(e.request)));
});
// Tocar no aviso traz o Diecord para a frente
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow('./'))));
});
