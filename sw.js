// sw.js — E7: aplicația se deschide și merge fără internet.
// Pagina (și șabloanele de tipărire) se iau întâi din rețea, ca o versiune nouă să ajungă imediat;
// fără rețea, din copia păstrată. Fișierele cu ?v= nu se schimbă niciodată sub același URL → întâi din copie.
// Restul (js/vendor, fonturi, iconițe) din copie, reîmprospătate în fundal.
// receiver.php (ANAF), temp/ și cererile „no-store” (verificarea versiunii) merg mereu prin rețea, neatinse.
// Lista fișierelor de păstrat o face pagina (js/app/pwa.js), nu acest fișier: așa nu trebuie schimbat la fiecare versiune.
const CACHE = 'efactura-app';
const TIMEOUT_MS = 4000; // rețea lentă: după 4 s se arată copia, iar răspunsul din rețea o actualizează

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
    const req = e.request;
    const url = new URL(req.url);
    if (req.method !== 'GET' || url.origin !== location.origin || req.cache === 'no-store') return;
    if (/receiver\.php$|\/temp\//.test(url.pathname)) return;
    if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html')) e.respondWith(networkFirst(e, req, url));
    else if (url.searchParams.has('v')) e.respondWith(cacheFirst(req));
    else e.respondWith(staleWhileRevalidate(e, req));
});

const keep = (req, res) => {
    if (res.ok && res.type === 'basic') caches.open(CACHE).then(c => c.put(req, res));
};

function networkFirst(e, req, url) {
    const key = url.origin + url.pathname + (url.pathname.endsWith('.html') ? url.search : '');
    const net = fetch(req).then(res => { keep(key, res.clone()); return res; });
    e.waitUntil(net.catch(() => {}));
    // fără rețea: copia imediat; rețea lentă: copia după TIMEOUT_MS (dacă există)
    const answer = net.catch(() => caches.match(key).then(c => c || Response.error()));
    const slow = new Promise(r => setTimeout(r, TIMEOUT_MS)).then(() => caches.match(key)).then(c => c || answer);
    return Promise.race([answer, slow]);
}

async function cacheFirst(req) {
    const hit = await caches.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    keep(req, res.clone());
    return res;
}

async function staleWhileRevalidate(e, req) {
    const hit = await caches.match(req);
    const net = fetch(req).then(res => { keep(req, res.clone()); return res; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
}
