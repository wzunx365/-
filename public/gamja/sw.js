// Keep only the standalone game document. Never cache leaderboard responses.
const game = new URL('/gamja/', self.location.origin).href;
const bucket = 'gamja-document-v1';
async function save(response) {
  if (response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) return;
  const copy = response.clone();
  if (!(await copy.clone().text()).includes('id="rankBox"')) return;
  await (await caches.open(bucket)).put(game, copy);
}
self.addEventListener('install', e => e.waitUntil((async () => {
  await save(await fetch(game, {cache:'reload'}));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.mode !== 'navigate' ||
      !['/gamja/','/gamja','/gamja/index.html'].includes(new URL(req.url).pathname)) return;
  const fresh = fetch(req);
  e.waitUntil(fresh.then(save).catch(()=>{}));
  e.respondWith((async () => {
    let timer;
    try {
      const result = await Promise.race([fresh, new Promise(resolve => {timer=setTimeout(resolve,3500)})]).catch(()=>null);
      if (result && result.status < 500) return result;
      const cached = await caches.match(game,{cacheName:bucket}).catch(()=>null);
      return cached || result || await fresh;
    } finally { clearTimeout(timer) }
  })());
});
