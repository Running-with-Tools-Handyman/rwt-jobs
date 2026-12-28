// Lets the installed app open with a weak or missing signal. It keeps only the app itself (the page, its code and
// its icons). Jobs, customers, photos and sign-ins live on other addresses and are never touched or kept here.
// The page always comes from the internet first, so an update shows up the next time the app is opened.
const CACHE = 'rwt-app-1';
const HOME = new URL('./', self.location).pathname;
const isPage = (p) => p === HOME || p === HOME + 'index.html';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    const page = await fetch(HOME, { cache: 'no-cache' });
    if (!page.ok) return;
    await keepPage(c, page);
    const files = [...(await (await c.match(HOME)).text()).matchAll(/(?:src|href)="\.\/(assets\/[^"]+|manifest\.webmanifest|icons\/[^"]+)"/g)].map((m) => HOME + m[1]);
    await c.addAll(files);
  }));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('rwt-app-') && k !== CACHE).map((k) => caches.delete(k)))));
});

// Save the newest page and drop code files from older versions of the app.
async function keepPage(cache, res) {
  const html = await res.clone().text();
  await cache.put(HOME, res);
  for (const req of await cache.keys()) {
    const p = new URL(req.url).pathname;
    if (p.startsWith(HOME + 'assets/index-') && !html.includes(p.slice(HOME.length))) await cache.delete(req);
  }
}

async function page(req) {
  const cache = await caches.open(CACHE);
  const old = await cache.match(HOME);
  const fresh = fetch(req).then(async (res) => { if (res.ok) await keepPage(cache, res.clone()); return res; });
  if (!old) return fresh;
  // One bar of signal can hang for a minute: after 5 seconds, open the copy already on the device.
  const slow = new Promise((done) => { setTimeout(() => done(old), 5000); });
  return Promise.race([fresh.catch(() => old), slow]);
}

async function file(req) {
  const cache = await caches.open(CACHE);
  const have = await cache.match(req);
  if (have) return have;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') { if (isPage(url.pathname)) e.respondWith(page(e.request)); return; }
  if (url.pathname.startsWith(HOME + 'assets/') || url.pathname.startsWith(HOME + 'icons/')) e.respondWith(file(e.request));
});
