// js/app/pwa.js — E7: aplicația se instalează (pictogramă) și merge fără internet.
// - înregistrează sw.js și îi pune în copie tot ce trebuie fără internet: fișierele încărcate deja,
//   fonturile, șabloanele de tipărire (cu ce încarcă ele), jsPDF și fonturile PDF-ului;
// - „Fără internet” în antet; butoanele ANAF estompate, la apăsare un mesaj scurt;
// - „Versiune nouă · Reîncarcă” când pe server e altă versiune decât cea deschisă;
// - „Instalează aplicația” în ☰, doar unde browserul permite (pe iPhone: instrucțiunea din Safari).
import { TEMPLATES } from '../print.js?v=0.9-beta-87';

const CACHE = 'efactura-app'; // același nume ca în sw.js
const ANAF = '.anaf-cif-btn, #btnValidateAnaf, #btnPdfAnaf, .m-tool-anaf';
const toast = (...a) => window.showToast?.(...a);
const sameOrigin = (u) => { try { return new URL(u, location.href).origin === location.origin; } catch { return false; } };

export function initPwa({ installItem }) {
    initOffline();
    initInstall(installItem);
    initVersionCheck();
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    // gata = copia completă (testele și „merge fără internet” depind de asta)
    window.efacturaOfflineReady = navigator.serviceWorker.register('./sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then(warmCache)
        .catch(err => console.warn('[pwa] fără copie pentru folosirea fără internet:', err));
}

// ---- copia pentru fără internet ----------------------------------------------------------------
async function warmCache() {
    const urls = new Set([location.origin + location.pathname]);
    for (const e of performance.getEntriesByType('resource')) urls.add(e.name);
    // fonturile din CSS se încarcă doar când e nevoie de ele (greutate, diacritice)
    for (const sheet of document.styleSheets) {
        let rules; try { rules = sheet.cssRules; } catch { continue; }
        for (const r of rules) if (r instanceof CSSFontFaceRule)
            for (const m of r.style.getPropertyValue('src').matchAll(/url\(["']?([^"')]+)/g)) urls.add(new URL(m[1], sheet.href || location.href).href);
    }
    // PDF-ul (Descarcă PDF) și tipărirea se încarcă abia la prima folosire
    for (const f of ['../vendor/jspdf.umd.min.js', '../vendor/fonts/DejaVuSans.ttf', '../vendor/fonts/DejaVuSans-Bold.ttf'])
        urls.add(new URL(f, import.meta.url).href);
    for (const t of Object.values(TEMPLATES)) {
        const href = new URL(t, location.href).href;
        urls.add(href);
        try {
            const html = await (await fetch(href)).text();
            for (const m of html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)) urls.add(new URL(m[1], href).href);
        } catch { /* fără rețea acum: rămâne pentru data viitoare */ }
    }
    const list = [...urls].filter(u => sameOrigin(u) && !/receiver\.php|\/temp\/|^data:|^blob:/.test(u));
    const cache = await caches.open(CACHE);
    await Promise.all(list.map(async u => { if (!(await cache.match(u))) await cache.add(u).catch(() => {}); }));
    // versiunile vechi ale acelorași fișiere (alt ?v=) nu mai trebuie
    const current = new Map(list.map(u => { const x = new URL(u); return [x.pathname, x.search]; }));
    for (const req of await cache.keys()) {
        const x = new URL(req.url);
        if (x.searchParams.has('v') && current.has(x.pathname) && current.get(x.pathname) !== x.search) await cache.delete(req);
    }
}

// ---- fără internet ------------------------------------------------------------------------------
function initOffline() {
    const chip = Object.assign(document.createElement('span'), { className: 'offline-chip', textContent: 'Fără internet' });
    chip.title = 'Facturile, tipărirea, PDF-ul și backup-ul merg. „Caută” ANAF, Validare și PDF ANAF revin când apare conexiunea.';
    chip.setAttribute('role', 'status');
    (document.querySelector('.header-brand .app-author')?.parentElement || document.querySelector('.header-brand'))?.append(chip);
    const set = () => document.body.classList.toggle('is-offline', !navigator.onLine);
    addEventListener('offline', set);
    addEventListener('online', set);
    set();
    // înaintea oricărui alt ascultător (și a butoanelor din bara de jos care trimit clicul mai departe)
    addEventListener('click', (e) => {
        if (navigator.onLine || !e.target.closest?.(ANAF)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        toast('Fără internet', 'warning', '„Caută” ANAF, Validare și PDF ANAF revin când apare conexiunea.');
    }, true);
}

// ---- versiune nouă ------------------------------------------------------------------------------
function initVersionCheck() {
    let shown = false, last = 0;
    const check = async () => {
        if (shown || !navigator.onLine || Date.now() - last < 60_000) return;
        last = Date.now();
        try {
            const html = await (await fetch(location.pathname, { cache: 'no-store' })).text();
            const v = /id="app-version">([^<]+)</.exec(html)?.[1]?.trim();
            const mine = document.getElementById('app-version')?.textContent.trim();
            if (!v || !mine || v === mine || shown) return;
            shown = true;
            toast('Versiune nouă', 'info', 'Facturile rămân salvate.', { label: 'Reîncarcă', onClick: () => location.reload() }, 0);
        } catch { /* fără rețea */ }
    };
    addEventListener('online', check);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 30 * 60_000);
    window.efacturaCheckVersion = () => { last = 0; return check(); };
}

// ---- instalare ----------------------------------------------------------------------------------
function initInstall(item) {
    if (!item) return;
    const show = (on) => { item.hidden = !on; if (item.previousElementSibling?.tagName === 'HR') item.previousElementSibling.hidden = !on; };
    show(false);
    if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let prompt = null;
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; show(true); });
    addEventListener('appinstalled', () => { prompt = null; show(false); });
    if (ios) show(true);
    item.efacturaInstall = async () => {
        if (!prompt) { toast('Instalează pe iPhone / iPad', 'info', 'În Safari: Partajare → Adaugă pe ecranul principal.'); return; }
        // o cerere de instalare se poate arăta o singură dată; dacă e refuzată, browserul trimite alta mai târziu
        const p = prompt; prompt = null;
        show(false);
        await p.prompt();
    };
}
