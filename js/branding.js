// js/branding.js — logo, certificări și modelul facturii (PDF + tipărire).
//
// Totul stă în browser (localStorage, efactura.branding.v1), separat de profilul furnizorului:
//   { logo: dataURL PNG | null, certs: [dataURL PNG, …] (max 6), model: 'clasic'|'antet'|'centrat' }
// Imaginile (PNG, JPG, BMP, WebP, SVG — ce poate desena browserul) se micșorează printr-un canvas,
// li se taie marginile albe/transparente și se salvează PNG. XML-ul facturii nu se schimbă.

import { getJSON, setJSON } from './storage.js?v=0.9-beta-72';
// escapare locală: editorul nu depinde de js/app/ (merge și dacă modulul e blocat)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const BRANDING_KEY = 'efactura.branding.v1';
export const MODELS = { clasic: 'Clasic', antet: 'Antet lat', centrat: 'Centrat' };
export const DEFAULT_MODEL = 'clasic';
export const MAX_CERTS = 6;
// px după micșorare: logo max 60×18 mm și certificări 15 mm înălțime, la ~300 dpi
const LOGO_MAX = { w: 900, h: 300 };
const CERT_MAX = { w: 500, h: 200 };

/** Starea curentă, curățată (valori lipsă sau stricate → implicite). */
export function getBranding() {
    const b = getJSON(BRANDING_KEY, null) || {};
    return {
        logo: typeof b.logo === 'string' && b.logo.startsWith('data:image/') ? b.logo : null,
        certs: (Array.isArray(b.certs) ? b.certs : []).filter(c => typeof c === 'string' && c.startsWith('data:image/')).slice(0, MAX_CERTS),
        model: MODELS[b.model] ? b.model : DEFAULT_MODEL,
        format: b.format === 'compact' ? 'compact' : 'standard', // tipărirea: print.html / print-compact.html
    };
}

/** Salvează modificările; false dacă browserul n-a avut loc (toast-ul îl dă storage.js). */
export function setBranding(patch) {
    return setJSON(BRANDING_KEY, { ...getBranding(), ...patch });
}

/**
 * Fișier imagine → PNG dataURL micșorat, fără margini albe/transparente.
 * Aruncă Error cu mesaj pentru utilizator dacă fișierul nu e o imagine.
 */
export async function imageToPng(file, max = LOGO_MAX) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    try {
        img.src = url;
        await img.decode();
    } catch {
        throw new Error(`„${file.name}” nu este o imagine pe care browserul o poate citi.`);
    } finally {
        URL.revokeObjectURL(url);
    }
    // SVG fără dimensiuni are 0×0: îl desenăm la o mărime rezonabilă
    let w = img.naturalWidth || 600, h = img.naturalHeight || 300;
    const big = Math.min(1, 2000 / Math.max(w, h));
    w = Math.max(1, Math.round(w * big)); h = Math.max(1, Math.round(h * big));
    const c1 = document.createElement('canvas');
    c1.width = w; c1.height = h;
    const x1 = c1.getContext('2d', { willReadFrequently: true });
    x1.drawImage(img, 0, 0, w, h);
    const box = contentBox(x1.getImageData(0, 0, w, h)) || { x: 0, y: 0, w, h };
    const k = Math.min(1, max.w / box.w, max.h / box.h);
    const c2 = document.createElement('canvas');
    c2.width = Math.max(1, Math.round(box.w * k));
    c2.height = Math.max(1, Math.round(box.h * k));
    const x2 = c2.getContext('2d');
    x2.imageSmoothingQuality = 'high';
    x2.drawImage(c1, box.x, box.y, box.w, box.h, 0, 0, c2.width, c2.height);
    return c2.toDataURL('image/png');
}

/** Dreptunghiul cu pixeli care nu sunt fundal (alb aproape pur sau transparent); null dacă e gol. */
export function contentBox({ data, width, height }) {
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            const bg = data[i + 3] < 16 || (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240);
            if (bg) continue;
            if (x < x0) x0 = x; if (x > x1) x1 = x;
            if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// ---------------------------------------------------------------------------
// Fereastra „Logo și certificări”
// ---------------------------------------------------------------------------

const toast = (msg, type) => window.showToast?.(msg, type);
let _onChange = () => {};

/** Apelat de script.js: ce se reîmprospătează când se schimbă ceva (ex. meniul). */
export function onBrandingChange(fn) { _onChange = fn; }

function ensureDialog() {
    let modal = document.getElementById('modal-branding');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'modal-branding';
    modal.className = 'modal-overlay';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'modal-branding-title');
    modal.innerHTML = `
<div class="modal-box branding-box">
    <h2 class="modal-title" id="modal-branding-title">Logo și certificări</h2>
    <p class="modal-sub">Apar pe PDF și la tipărire, după modelul ales în meniu. Rămân salvate în acest browser, separat de profilul furnizorului.</p>
    <div class="branding-group">
        <div class="branding-label">Logo firmă</div>
        <div class="branding-row" id="branding-logo"></div>
    </div>
    <div class="branding-group">
        <div class="branding-label">Certificări <span class="branding-count" id="branding-cert-count"></span></div>
        <div class="branding-row" id="branding-certs"></div>
    </div>
    <p class="branding-hint">PNG, JPG, BMP, WebP sau SVG. Marginile albe se taie automat.</p>
    <input type="file" id="branding-file-logo" accept="image/*,.bmp,.svg" hidden>
    <input type="file" id="branding-file-cert" accept="image/*,.bmp,.svg" multiple hidden>
    <div class="modal-actions">
        <button type="button" class="button" id="btnBrandingDone">Gata</button>
    </div>
</div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeBrandingDialog();
        const btn = e.target.closest('[data-branding]');
        if (!btn) return;
        const [act, i] = btn.dataset.branding.split(':');
        if (act === 'pick-logo') modal.querySelector('#branding-file-logo').click();
        if (act === 'pick-cert') modal.querySelector('#branding-file-cert').click();
        if (act === 'del-logo') { setBranding({ logo: null }); render(); }
        if (act === 'del-cert') { const certs = getBranding().certs; certs.splice(+i, 1); setBranding({ certs }); render(); }
    });
    modal.querySelector('#btnBrandingDone').addEventListener('click', closeBrandingDialog);
    modal.querySelector('#branding-file-logo').addEventListener('change', async (e) => {
        const [file] = e.target.files; e.target.value = '';
        if (!file) return;
        try {
            const logo = await imageToPng(file, LOGO_MAX);
            if (setBranding({ logo }) !== false) toast('Logo salvat.', 'success');
        } catch (err) { toast(err.message, 'error'); }
        render();
    });
    modal.querySelector('#branding-file-cert').addEventListener('change', async (e) => {
        const files = [...e.target.files]; e.target.value = '';
        const certs = getBranding().certs;
        let skipped = 0;
        for (const file of files) {
            if (certs.length >= MAX_CERTS) { skipped++; continue; }
            try { certs.push(await imageToPng(file, CERT_MAX)); } catch (err) { toast(err.message, 'error'); }
        }
        if (skipped) toast(`Cel mult ${MAX_CERTS} certificări: ${skipped} ${skipped === 1 ? 'imagine nu a fost adăugată' : 'imagini nu au fost adăugate'}.`, 'warning');
        setBranding({ certs });
        render();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.classList.contains('is-open')) closeBrandingDialog();
    });
    return modal;
}

function chip(src, alt, del) {
    return `<span class="branding-chip"><img src="${esc(src)}" alt="${alt}">` +
        `<button type="button" class="branding-del" data-branding="${del}" aria-label="Șterge ${alt}" title="Șterge">✕</button></span>`;
}

function render() {
    const modal = document.getElementById('modal-branding');
    if (!modal) return;
    const b = getBranding();
    modal.querySelector('#branding-logo').innerHTML = b.logo
        ? chip(b.logo, 'logo', 'del-logo') + '<button type="button" class="button button-secondary" data-branding="pick-logo">Schimbă…</button>'
        : '<button type="button" class="button button-secondary" data-branding="pick-logo">Alege logo…</button>';
    modal.querySelector('#branding-certs').innerHTML = b.certs.map((c, i) => chip(c, `certificarea ${i + 1}`, `del-cert:${i}`)).join('') +
        `<button type="button" class="button button-secondary" data-branding="pick-cert"${b.certs.length >= MAX_CERTS ? ' disabled' : ''}>+ Adaugă</button>`;
    modal.querySelector('#branding-cert-count').textContent = `(${b.certs.length} din ${MAX_CERTS})`;
    _onChange(b);
}

export function openBrandingDialog() {
    const modal = ensureDialog();
    render();
    modal.classList.add('is-open');
    modal.querySelector('[data-branding]')?.focus();
}

export function closeBrandingDialog() {
    document.getElementById('modal-branding')?.classList.remove('is-open');
    document.getElementById('btnPrintMenu')?.focus();
}
