const cacheName = 'capitalspark-' + config.revision;
const scope = self.registration.scope;
const assetUrls = new Set(config.assets.map(path => new URL(path, scope).href));
const indexUrl = new URL('index.html', scope).href;
const archiveUrl = new URL(config.archive, scope).href;
const inFlight = new Map();

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith('capitalspark-') && key !== cacheName).map(key => caches.delete(key)));
  await self.clients.claim();
})()));

async function cachedAsset(url) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(url);
  if (cached) return cached;
  if (!inFlight.has(url)) {
    const download = (async () => {
      const response = await fetch(url);
      if (!response.ok || (url.includes('/models/') && response.headers.get('content-type')?.includes('text/html'))) {
        throw new Error('Unable to download ' + url);
      }
      await cache.put(url, response);
    })();
    inFlight.set(url, download);
    download.then(() => inFlight.delete(url), () => inFlight.delete(url));
  }
  await inFlight.get(url);
  return cache.match(url);
}

function modelArchive() {
  // Deliver the original gzip bytes in order, without a 125 MiB static file or a
  // transient blob URL. Vosk can reuse its extracted model under the same URL.
  let part = 0;
  let reader;
  const body = new ReadableStream({
    async pull(controller) {
      try {
        while (part < config.parts.length) {
          if (!reader) {
            const response = await cachedAsset(new URL(config.parts[part], scope).href);
            reader = response.body.getReader();
          }
          const { done, value } = await reader.read();
          if (!done) { controller.enqueue(value); return; }
          reader = undefined;
          part++;
        }
        controller.close();
      } catch (error) { controller.error(error); }
    },
    cancel() { return reader?.cancel(); }
  });
  return new Response(body, { headers: { 'Content-Type': 'application/gzip' } });
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.href === archiveUrl) {
    event.respondWith(modelArchive());
  } else if (event.request.mode === 'navigate' && url.origin === self.location.origin && [new URL(scope).pathname, new URL(indexUrl).pathname].includes(url.pathname)) {
    event.respondWith(cachedAsset(indexUrl));
  } else if (assetUrls.has(url.href)) {
    event.respondWith(cachedAsset(url.href));
  }
});

self.addEventListener('message', event => {
  if (event.data !== 'prepare-offline') return;
  const port = event.ports[0];
  event.waitUntil((async () => {
    try {
      let completed = 0;
      // Use small batches so large assets cannot overwhelm the browser connection.
      const assets = [...assetUrls];
      for (let index = 0; index < assets.length; index += 4) {
        await Promise.all(assets.slice(index, index + 4).map(async url => {
          await cachedAsset(url);
          port.postMessage({ completed: ++completed, total: assets.length });
        }));
      }
      port.postMessage({ ready: true });
    } catch (error) {
      port.postMessage({ error: error.message });
    }
  })());
});
