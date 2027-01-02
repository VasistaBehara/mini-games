const scope = new URL(self.registration.scope);
const cachePrefix = `mini-games:${scope.pathname}:`;
const cacheName = `${cachePrefix}v3`;
const onlinePage = new URL('multiplayer.html', scope).href;
const precache = [
    './', 'index.html', 'tictactoe.html', 'bingo.html', 'dotsandboxes.html', 'puzzle.html',
    'manifest.webmanifest', 'css/styles.css', 'css/bonus-games.css', 'js/install.js',
    'js/board-ui.mjs', 'js/bonus-boards.mjs', 'js/bonus-local.mjs', 'js/bonus-rules.mjs',
    'js/tictactoe.js', 'js/bingo.js', 'js/dotsandboxes.js',
    'icons/arcade-180.png', 'icons/arcade-192.png', 'icons/arcade-512.png'
].map(path => new URL(path, scope).href);
const offlineAssets = new Set(precache);

self.addEventListener('install', event => {
    event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(precache)));
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
            .map(name => caches.delete(name)));
        await self.clients.claim();
    })());
});

function offlineGameNotice() {
    return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Online rooms need internet</title><link rel="stylesheet" href="css/styles.css"></head>
<body><main class="container online-page"><h1>You’re offline</h1>
<p>Online multiplayer needs an internet connection.</p><p><a class="btn btn-secondary" href="./">Play local games</a></p>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== scope.origin) return;
    url.search = '';
    if (request.mode === 'navigate' && url.href === onlinePage) {
        event.respondWith(fetch(request).catch(offlineGameNotice));
        return;
    }
    if (!offlineAssets.has(url.href)) return;

    // Only the local arcade shell is cached. Invitations and room requests stay on the network.
    event.respondWith((async () => {
        try {
            return await fetch(request);
        } catch {
            const cache = await caches.open(cacheName);
            const fallback = await cache.match(url.href);
            return fallback ?? Response.error();
        }
    })());
});
