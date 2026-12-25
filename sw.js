const CONFIG = {"version":"5f9272ffb57d","files":["index.html","styles.css","page-cache.js","project-logo.png","img/xmb.png","src/core.js","src/firmware/calibration/14.00.js","src/firmware/calibration/14.10.js","src/firmware/calibration/14.20.js","src/firmware/calibration/14.22.js","src/firmware/calibration/14.23.js","src/firmware/calibration/14.40.js","src/firmware/calibration/14.42.js","src/firmware/impl.js","src/firmware/offsets/14.00.js","src/firmware/offsets/14.10.js","src/firmware/offsets/14.20.js","src/firmware/offsets/14.22.js","src/firmware/offsets/14.23.js","src/firmware/offsets/14.40.js","src/firmware/offsets/14.42.js","src/firmware/supported.js","src/main.js","src/native/arena.js","src/native/boot.fast.js","src/native/boot.js","src/native/boot.original.js","src/native/call.js","src/native/rop.js","src/poc/payload.js","src/userland.js","src/webkit/arw.js","src/webkit/fontranges-entry.js","cache-meta.js"],"entry":"index.html"};
/* Generated cache configuration is prepended by appcache_manifest_generator.py. */
'use strict';
const SCOPE = self.registration.scope;
const PREFIX = 'elnino-cache:' + SCOPE + ':';
const CACHE = PREFIX + CONFIG.version;
const URLS = CONFIG.files.map(path => new URL(path, SCOPE).href);
const INDEX = new URL(CONFIG.entry, SCOPE).href;
const ASSETS = new Set(URLS);
async function broadcast(message) {
  const clients = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
  for (const client of clients) {
    if (client.url.startsWith(SCOPE)) client.postMessage(message);
  }
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    let done = 0;
    try {
      await broadcast({type:'CACHE_PROGRESS', version:CONFIG.version, done, total:URLS.length});
      for (let i = 0; i < URLS.length; i++) {
        const resource = await fetch(URLS[i], {cache:'reload', credentials:'same-origin'});
        if (!resource.ok || resource.redirected) throw new Error('Cache fetch failed: ' + CONFIG.files[i]);
        await cache.put(URLS[i], resource);
        done++;
        await broadcast({type:'CACHE_PROGRESS', version:CONFIG.version, done, total:URLS.length, file:CONFIG.files[i]});
      }
      await broadcast({type:'CACHE_FINISHED', version:CONFIG.version, total:URLS.length});
    } catch (err) {
      await caches.delete(CACHE);
      await broadcast({type:'CACHE_ERROR', version:CONFIG.version, message:String(err)});
      throw err;
    }
  })());
});
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'ACTIVATE_UPDATE') {
    event.waitUntil(self.skipWaiting());
  } else if (event.data && event.data.type === 'GET_CACHE_STATUS') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE);
      const keys = await cache.keys();
      const exists = new Set(keys.map(request => request.url));
      const complete = URLS.every(url => exists.has(url));
      if (event.source) event.source.postMessage({
        type:'CACHE_STATUS', version:CONFIG.version, total:URLS.length, complete
      });
    })());
  }
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
    await broadcast({type:'CACHE_ACTIVE', version:CONFIG.version, total:URLS.length});
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const exact = url.origin + url.pathname;
  if (!ASSETS.has(exact) && !(request.mode === 'navigate' && exact === SCOPE)) return;
  const target = request.mode === 'navigate' && (exact === SCOPE || exact === INDEX) ? INDEX : exact;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(target);
    return saved || fetch(request);
  })());
});
