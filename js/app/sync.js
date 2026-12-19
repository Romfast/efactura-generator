// js/app/sync.js — Sincronizare (docs/plan-sincronizare.md, macheta v2): o copie a datelor într-un folder al
// utilizatorului (OneDrive / Google Drive / Dropbox). Sincronizarea ESTE backup-ul: fișierele sunt backup-uri .zip
// (backup.js, format v2), îmbinate pe înregistrare. Romfast nu vede nimic.
//
// Calculator (showDirectoryPicker): <folder ales>/efactura-sync/<RO cui>/<dispozitiv>/<AAAALLZZ-HHMMSS>.zip,
//   scris la câteva secunde după o modificare (ultimele 30), citit la deschidere, la revenire și la câteva minute.
// Telefon, Firefox, Safari: Backup (Web Share / descărcare) și Restaurează (alegi .zip-ul), manual.
// Versiuni: Restaurează = îmbină (ce lipsește intră); „Înlocuiește tot” doar cu confirmare, după o versiune de acum.
//
// Îmbinarea (mergeSync): fiecare înregistrare are updatedAt (ultima schimbare) și _base (updatedAt-ul celeilalte
// variante pe care a văzut-o ultima dată). r._base >= l.updatedAt = celălalt a văzut-o pe a noastră → ia-o pe a lui;
// invers → rămâne a noastră; altfel schimbată pe ambele: facturile emise cu XML diferit → „Conflict” (alege
// utilizatorul), restul → cea mai nouă. Ștergerile: semnele `del:<id>` din meta; schimbată după ștergere → rămâne.

import { tx, req, getMeta, setMeta, broadcast, count, dupKey } from './db.js?v=0.9-beta-76';
import { buildBackup, readBackup, restore, supplierCui, device, mergeSettings, download } from './backup.js?v=0.9-beta-76';
import { prodKey } from './adresar.js?v=0.9-beta-76';
import { whenText, esc } from './ui.js?v=0.9-beta-90';

const KEEP = 30;            // versiuni păstrate pe dispozitiv, în folder
const SNAPS = 10;           // copii locale (fără folder)
const WRITE_DELAY = 4000;   // scrierea după o modificare
const READ_EVERY = 3 * 60 * 1000;
const STALE_DAYS = 7;

export const canFolder = typeof window.showDirectoryPicker === 'function';
const isPhone = () => matchMedia('(max-width:720px)').matches;
const toast = (...a) => window.showToast?.(...a);
const facturi = (n) => (n === 1 ? '1 factură' : `${n} facturi`);
const pad = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dispozitiv';
const cuiDirName = () => { const c = supplierCui(); return c ? 'RO' + c : 'fara-CUI'; };
/** Data din numele fișierului (…AAAALLZZ-HHMMSS.zip), ora locală. */
function dateOfName(n) {
    const m = /(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.zip$/i.exec(n);
    return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

/** „acum”, „acum 2 min”, apoi „azi 14:02” / „ieri 18:40” / „16.12.2026 09:15”. */
export function ago(iso) {
    const s = (Date.now() - Date.parse(iso)) / 1000;
    if (!(s >= 0)) return whenText(iso);
    if (s < 60) return 'acum';
    if (s < 3600) return `acum ${Math.floor(s / 60)} min`;
    return whenText(iso);
}

// ---------------------------------------------------------------------------
// Îmbinarea
// ---------------------------------------------------------------------------

/** 'same' | 'remote' | 'local' | 'both' pentru aceeași înregistrare de pe două dispozitive. */
function compare(l, r) {
    const lu = l.updatedAt || '', ru = r.updatedAt || '';
    if (lu === ru) return 'same';
    if ((r._base || '') >= lu) return 'remote';
    if ((l._base || '') >= ru) return 'local';
    return 'both';
}

/**
 * Îmbină un backup de pe alt dispozitiv. Întoarce raportul
 * { from, invoices, payments, other, deleted, kept, conflicts: [numere], dup: [numere], changed }.
 */
export async function mergeSync(b) {
    const from = b.device?.name || 'alt dispozitiv';
    const r = { from, invoices: 0, payments: 0, received: 0, other: 0, deleted: 0, kept: 0, conflicts: [], dup: [], changed: false };
    if (b.xmlOnly) throw new Error('Arhiva are doar XML-uri, fără backup.json.');
    const cui = supplierCui();
    if (b.supplier?.cui && cui && b.supplier.cui !== cui) throw new Error(`Copia e a altei firme (CUI ${b.supplier.cui}).`);
    await tx(['invoices', 'clients', 'products', 'payments', 'meta', 'received', 'spvZips'], 'readwrite', async s => {
        const tombs = new Map((await req(s.meta.getAll())).filter(m => m.k.startsWith('del:')).map(m => [m.k.slice(4), m.v]));
        const put = async (store, rec) => { await req(s[store].put(rec)); r.changed = true; };
        /** Înregistrare care lipsește aici: intră, dacă n-a fost ștearsă aici după ultima ei schimbare. */
        const fresh = async (store, rec, id) => {
            const t = tombs.get(id);
            if (t && t.at >= (rec.updatedAt || rec.createdAt || '')) return false;
            if (t) await req(s.meta.delete('del:' + id));
            await put(store, { ...rec, _base: rec.updatedAt || '' });
            return true;
        };

        // facturi
        const invs = await req(s.invoices.getAll());
        const byId = new Map(invs.map(i => [i.id, i]));
        const byNum = new Map(invs.map(i => [i.number, i]));
        for (const ri of b.invoices) {
            const li = byId.get(ri.id);
            if (!li) {
                const other = byNum.get(ri.number);
                if (other) { if (other.xml !== ri.xml) r.dup.push(ri.number); continue; }
                const { conflict: _c, ...rec } = ri;
                if (await fresh('invoices', rec, ri.id)) { r.invoices++; byNum.set(ri.number, rec); byId.set(ri.id, rec); }
                continue;
            }
            const c = compare(li, ri);
            if (c === 'same' || c === 'local') continue;
            const { conflict: _c, ...rec } = ri;
            if (c === 'remote') { await put('invoices', { ...rec, _base: ri.updatedAt }); r.invoices++; continue; }
            // schimbată pe ambele
            if (li.xml !== ri.xml) {
                if (li.conflict?.updatedAt === ri.updatedAt) continue;
                await put('invoices', { ...li, conflict: { ...rec, from } });
                r.conflicts.push(li.number);
            } else if ((ri.updatedAt || '') > (li.updatedAt || '')) {
                await put('invoices', { ...rec, _base: ri.updatedAt }); r.invoices++;
            } else {
                await put('invoices', { ...li, _base: ri.updatedAt });
            }
        }

        // clienți și produse: cea mai nouă câștigă; produsul nou cu același nume ca unul de aici nu se dublează
        const prods = await req(s.products.getAll());
        const names = new Set(prods.map(prodKey));
        for (const [store, list, key] of [['clients', b.clients, 'key'], ['products', b.products, 'id']]) {
            for (const rr of list) {
                const lr = await req(s[store].get(rr[key]));
                if (!lr) {
                    if (store === 'products' && names.has(prodKey(rr))) continue;
                    if (await fresh(store, rr, rr[key])) { r.other++; if (store === 'products') names.add(prodKey(rr)); }
                    continue;
                }
                const c = compare(lr, rr);
                if (c === 'remote' || (c === 'both' && (rr.updatedAt || '') > (lr.updatedAt || ''))) { await put(store, { ...rr, _base: rr.updatedAt }); r.other++; }
                else if (c === 'both') await put(store, { ...lr, _base: rr.updatedAt });
            }
        }

        // facturile primite: ca ciornele, cea mai nouă (fără „Conflict”); aceeași factură cu alt id nu se dublează
        const recv = await req(s.received.getAll());
        const recvKeys = new Set(recv.map(dupKey));
        for (const rr of b.received || []) {
            const lr = recv.find(x => x.id === rr.id);
            if (!lr) {
                if (recvKeys.has(dupKey(rr))) continue;
                if (await fresh('received', rr, rr.id)) { r.received++; recvKeys.add(dupKey(rr)); }
            } else if ((rr.updatedAt || '') > (lr.updatedAt || '')) { await put('received', { ...rr, _base: rr.updatedAt }); r.received++; }
        }
        for (const z of b.spvZips || []) if (!(await req(s.spvZips.get(z.spvId)))) await put('spvZips', z);

        // încasările se adună (fiecare are id propriu), doar la facturile de aici
        for (const p of b.payments) {
            if (!byId.has(p.invoiceId) || await req(s.payments.get(p.id))) continue;
            if (await fresh('payments', p, p.id)) r.payments++;
        }

        // ștergerile de pe celălalt dispozitiv; schimbată aici după ștergere → rămâne
        for (const t of b.tombstones || []) {
            if (!['invoices', 'clients', 'products', 'payments'].includes(t.store)) continue;
            const lr = await req(s[t.store].get(t.id));
            if (lr && (lr.updatedAt || lr.createdAt || '') > t.at) { r.kept++; continue; }
            if (lr) {
                await req(s[t.store].delete(t.id));
                if (t.store === 'invoices') {
                    r.deleted++;
                    for (const p of await req(s.payments.index('invoiceId').getAll(t.id))) await req(s.payments.delete(p.id));
                }
                r.changed = true;
            }
            const mine = tombs.get(t.id);
            if (!mine || mine.at < t.at) await req(s.meta.put({ k: 'del:' + t.id, v: { store: t.store, at: t.at } }));
        }
    });
    mergeSettings(b.settings, false);
    if (r.changed) broadcast('sync');
    return r;
}

/** Textul anunțului: „3 facturi aduse de pe Laptop · 1 încasare · 1 ștearsă”. */
function summary(r) {
    const parts = [];
    if (r.invoices) parts.push(`${facturi(r.invoices)} ${r.invoices === 1 ? 'adusă' : 'aduse'} de pe ${r.from}`);
    if (r.payments) parts.push(r.payments === 1 ? '1 încasare' : `${r.payments} încasări`);
    if (r.deleted) parts.push(r.deleted === 1 ? '1 ștearsă' : `${r.deleted} șterse`);
    if (r.received) parts.push(r.received === 1 ? '1 factură primită' : `${r.received} facturi primite`);
    if (!parts.length && r.other) parts.push(`clienți și produse aduse de pe ${r.from}`);
    return parts.join(' · ');
}

function announce(r) {
    const text = summary(r);
    if (text) toast(text, 'success');
    if (r.conflicts.length) toast(`Schimbată și pe ${r.from}: ${r.conflicts.join(', ')}`, 'warning', 'În Facturi, la cipul „Conflict”, alegeți varianta.');
    if (r.dup.length) toast(`Numărul ${r.dup.join(', ')} există de două ori`, 'warning', `Pe ${r.from} e altă factură cu același număr; cea de aici rămâne.`);
    if (r.kept) toast(r.kept === 1 ? 'O factură ștearsă pe alt dispozitiv a rămas: a fost schimbată aici.' : `${r.kept} înregistrări șterse pe alt dispozitiv au rămas: au fost schimbate aici.`, 'info');
}

/** Conflict: `takeRemote` = varianta de pe celălalt dispozitiv; altfel rămâne cea de aici (și o primesc și ceilalți). */
export async function resolveConflict(id, takeRemote) {
    await tx(['invoices'], 'readwrite', async s => {
        const li = await req(s.invoices.get(id));
        if (!li?.conflict) return;
        const { from: _f, ...rem } = li.conflict;
        const { conflict: _c, ...loc } = li;
        await req(s.invoices.put(takeRemote ? { ...rem, _base: rem.updatedAt } : { ...loc, updatedAt: new Date().toISOString(), _base: rem.updatedAt }));
    });
    broadcast('invoices');
}

// ---------------------------------------------------------------------------
// Dispozitivul și copiile locale (fără folder)
// ---------------------------------------------------------------------------

/** Numele dispozitivului, cerut o dată (precompletat „Calculator” / „Telefon”). */
async function ensureName() {
    const d = await device();
    if (d.name) return d;
    return { ...d, name: await askName() };
}
async function askName(cur) {
    const def = cur || (isPhone() ? 'Telefon' : 'Calculator');
    const n = (window.prompt('Numele acestui dispozitiv (apare la Versiuni):', def) ?? def).trim() || def;
    await setMeta('deviceName', n);
    return n;
}

async function snapshot(blob, count) {
    const d = await device();
    const at = new Date().toISOString();
    await tx(['meta'], 'readwrite', async s => {
        await req(s.meta.put({ k: 'snap:' + at, v: { blob, count, device: d.name } }));
        const old = (await req(s.meta.getAllKeys())).filter(k => String(k).startsWith('snap:')).sort();
        for (const k of old.slice(0, -SNAPS)) await req(s.meta.delete(k));
    });
}

const markSynced = (count) => tx(['meta'], 'readwrite', s => {
    s.meta.put({ k: 'lastBackupAt', v: new Date().toISOString() });
    s.meta.put({ k: 'lastBackupInvoiceCount', v: count });
});

// ---------------------------------------------------------------------------
// Folderul (calculator)
// ---------------------------------------------------------------------------

let _state = '';         // '' | 'perm' | 'error'
let _err = '';
let _busy = null;
let _again = false;
let _silent = false;     // scrierile făcute de îmbinare nu programează încă o scriere
let _timer = null;
let _onChange = () => {};

const rootDir = () => getMeta('syncDir');
async function baseDir(root, create = true) {
    return root.name === 'efactura-sync' ? root : root.getDirectoryHandle('efactura-sync', { create });
}
async function ownFolder() {
    let f = await getMeta('syncFolder');
    if (!f) { const d = await ensureName(); f = `${slug(d.name)}-${d.id.slice(0, 4)}`; await setMeta('syncFolder', f); }
    return f;
}
async function zipsIn(dir) {
    const out = [];
    for await (const [n, h] of dir.entries()) if (h.kind === 'file' && /\.zip$/i.test(n)) out.push({ name: n, h });
    return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Toate fișierele din folderul firmei: { key (dispozitivul sau „loose:<nume>”), name, h, own }. */
async function scan(root) {
    const base = await baseDir(root);
    const cuiDir = await base.getDirectoryHandle(cuiDirName(), { create: true });
    const own = await ownFolder();
    const out = [];
    for (const f of await zipsIn(base)) out.push({ ...f, key: 'loose:' + f.name, own: false });
    for await (const [n, h] of cuiDir.entries()) {
        if (h.kind === 'file' && /\.zip$/i.test(n)) out.push({ name: n, h, key: 'loose:' + n, own: false });
        else if (h.kind === 'directory') for (const f of await zipsIn(h)) out.push({ ...f, key: n, own: n === own });
    }
    return { out, cuiDir, own };
}

/** Citește ce e nou de la celelalte dispozitive (cel mai nou fișier al fiecăruia + cele trimise de pe telefon). */
async function pull(root) {
    const { out } = await scan(root);
    const seen = (await getMeta('syncSeen')) || {};
    const newest = new Map();
    for (const f of out) if (!f.own && (!newest.has(f.key) || f.name > newest.get(f.key).name)) newest.set(f.key, f);
    let changed = false;
    for (const [key, f] of newest) {
        const file = await f.h.getFile().catch(() => null); // șters chiar acum de celălalt dispozitiv: la trecerea următoare
        if (!file) continue;
        const tag = `${f.name}|${file.lastModified}`;
        if (seen[key] === tag) continue;
        try {
            const b = await readBackup(file);
            const r = await mergeSync(b);
            announce(r);
            changed ||= r.changed;
        } catch (e) { console.warn('[sincronizare]', f.name, e); }
        seen[key] = tag;
    }
    await setMeta('syncSeen', seen);
    return changed;
}

/** Scrie versiunea de acum în folderul dispozitivului; păstrează ultimele 30. */
async function push(root) {
    const base = await baseDir(root);
    const dir = await (await base.getDirectoryHandle(cuiDirName(), { create: true })).getDirectoryHandle(await ownFolder(), { create: true });
    const b = await buildBackup();
    const w = await (await dir.getFileHandle(stamp() + '.zip', { create: true })).createWritable();
    await w.write(b.blob);
    await w.close();
    const all = await zipsIn(dir);
    for (const f of all.slice(0, -KEEP)) await dir.removeEntry(f.name);
    await markSynced(b.counts.invoices);
}

async function permitted(root, ask) {
    const o = { mode: 'readwrite' };
    if (!root.queryPermission || (await root.queryPermission(o)) === 'granted') return true;
    return ask && root.requestPermission ? (await root.requestPermission(o)) === 'granted' : false;
}

/** O trecere: citește, îmbină, scrie (dacă `write` sau dacă s-a adus ceva). `ask` = după un clic (permisiunea). */
export async function syncNow({ write = false, ask = false } = {}) {
    if (_busy) { _again ||= write; return _busy; }
    const root = await rootDir().catch(() => null);
    if (!root) return;
    let changed = false;
    _busy = (async () => {
        try {
            if (!(await permitted(root, ask))) { _state = 'perm'; return; }
            const run = async () => {
                _silent = true;
                try { changed = await pull(root); } finally { _silent = false; }
                if (write || changed) await push(root);
            };
            if (navigator.locks) await navigator.locks.request('efactura-sync', run); else await run();
            _state = ''; _err = '';
        } catch (e) {
            console.warn('[sincronizare]', e);
            _state = 'error'; _err = e?.message || String(e);
        }
    })();
    await _busy;
    _busy = null;
    await _onChange(changed);
    if (_again) { _again = false; return syncNow({ write: true }); }
}

async function chooseFolder() {
    let root;
    try { root = await window.showDirectoryPicker({ id: 'efactura-sync', mode: 'readwrite' }); } catch (e) { if (e?.name !== 'AbortError') toast('Folderul nu s-a putut alege', 'error', e.message); return; }
    await ensureName();
    await setMeta('syncDir', root);
    await setMeta('syncSeen', {});
    await syncNow({ write: true, ask: true });
    render();
}

// ---------------------------------------------------------------------------
// Backup / Restaurează (.zip): peste tot; singurele pe telefon, Firefox, Safari
// ---------------------------------------------------------------------------

async function send(forceDownload = false) {
    const d = await ensureName();
    const b = await buildBackup();
    const name = `efactura-sync-${slug(d.name)}-${stamp()}.zip`;
    const file = new File([b.blob], name, { type: 'application/zip' });
    let shared = false;
    if (!forceDownload && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: name }); shared = true; } catch (e) { if (e?.name === 'AbortError') return; }
    }
    if (!shared) download(b.blob, name);
    await snapshot(b.blob, b.counts.invoices);
    await markSynced(b.counts.invoices);
    toast(shared ? 'Backup trimis.' : `Backup descărcat: ${name}`, 'success', forceDownload ? 'Se aduce înapoi cu Restaurează.' : 'Puneți-l în folderul efactura-sync.');
    _onChange();
    render();
}

async function bring(file) {
    const rep = el('sync-report');
    try {
        const b = await readBackup(file);
        const pre = await buildBackup();
        await snapshot(pre.blob, pre.counts.invoices);
        const r = b.xmlOnly ? { ...(await restore(b, 'merge')), xmlOnly: true } : await mergeSync(b);
        if (r.xmlOnly) toast(`${facturi(r.added)} din arhivă`, 'success');
        else { announce(r); if (!summary(r) && !r.conflicts.length && !r.dup.length) toast('Nimic nou în backup.', 'info'); }
        await markSynced(await count('invoices'));
        rep.hidden = true;
    } catch (e) {
        report(e.message || String(e), true);
    }
    await _onChange(true);
    render();
}

// ---------------------------------------------------------------------------
// Versiuni
// ---------------------------------------------------------------------------

const _info = new Map(); // nume|lastModified → { device, count }

async function versions() {
    const root = await rootDir().catch(() => null);
    if (root && canFolder) {
        if (!(await permitted(root, true))) return [];
        const { out } = await scan(root);
        const rows = [];
        for (const f of out.sort((a, b) => (dateOfName(b.name) || 0) - (dateOfName(a.name) || 0)).slice(0, KEEP)) {
            const file = await f.h.getFile();
            const k = `${f.name}|${file.lastModified}`;
            if (!_info.has(k)) {
                try { const b = await readBackup(file); _info.set(k, { device: b.device?.name || '', count: b.invoices.length }); } catch (_) { _info.set(k, null); }
            }
            const i = _info.get(k);
            if (i) rows.push({ at: dateOfName(f.name) || new Date(file.lastModified), ...i, load: () => f.h.getFile() });
        }
        return rows;
    }
    const snaps = await tx(['meta'], 'readonly', s => req(s.meta.getAll(IDBKeyRange.bound('snap:', 'snap:￿'))));
    return snaps.reverse().map(m => ({ at: new Date(m.k.slice(5)), device: m.v.device, count: m.v.count, load: async () => m.v.blob }));
}

async function restoreVersion(load) {
    const keepNow = async () => {
        const root = await rootDir().catch(() => null);
        if (root && canFolder) await push(root);
        else { const b = await buildBackup(); await snapshot(b.blob, b.counts.invoices); }
    };
    let b;
    try { b = await readBackup(await load()); } catch (e) { report(e.message || String(e), true); return; }
    const other = b.supplier?.cui && supplierCui() && b.supplier.cui !== supplierCui();
    const replaceLink = `<button type="button" class="sync-link" id="btnSyncReplace">Înlocuiește tot cu această versiune…</button>`;
    try {
        if (other) {
            report(`Copia e a altei firme (CUI ${esc(b.supplier.cui)}). ${replaceLink}`, true, true);
        } else {
            const r = await restore(b, 'merge', keepNow);
            report(`<strong>Restaurare gata:</strong> adăugate ${r.added} · identice ${r.identical}` + (r.received ? ` · primite ${r.received}` : '') +
                (r.differentKept.length ? ` · diferite, păstrate cele de aici: ${r.differentKept.length}<span class="app-dialog__list mono">${r.differentKept.map(esc).join(', ')}</span>` : '') +
                `<br>${replaceLink}`, false, true);
        }
    } catch (e) { report(e.message || String(e), true); return; }
    el('btnSyncReplace').onclick = async () => {
        if (!window.confirm('Înlocuiești toate datele din acest browser cu această versiune? Datele de acum rămân ca versiune nouă în listă.')) return;
        try {
            const r = await restore(b, 'replace', keepNow);
            report(`<strong>Înlocuit:</strong> ${facturi(r.added)}. Datele de dinainte sunt în Versiuni.`, false, true);
        } catch (e) { report(e.message || String(e), true); }
        await _onChange(true);
    };
    await _onChange(true);
}

// ---------------------------------------------------------------------------
// Fereastra
// ---------------------------------------------------------------------------

const el = (id) => document.getElementById(id);
let _view = 'main';

function report(html, error = false, isHtml = false) {
    const r = el('sync-report');
    r.hidden = false;
    r.className = 'app-dialog__report' + (error ? ' is-error' : '');
    if (isHtml) r.innerHTML = html; else r.textContent = html;
}

function ensureDialog() {
    let m = el('modal-sync');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'modal-sync';
    m.className = 'modal-overlay app-sheet';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'modal-sync-title');
    m.innerHTML = `
<div class="modal-box app-dialog sync-dialog">
    <div class="app-dialog__head">
        <h2 class="modal-title" id="modal-sync-title">Sincronizare</h2>
        <button type="button" class="app-dialog__x" id="btnSyncClose" aria-label="Închide">✕</button>
    </div>
    <div id="sync-main">
        <p class="sync-state"><span class="sync-dot" id="sync-dot"></span><strong id="sync-title"></strong></p>
        <p class="sync-sub" id="sync-sub"></p>
        <div class="sync-actions is-one" id="sync-primary"></div>
        <div class="sync-actions" id="sync-actions"></div>
        <p class="sync-foot" id="sync-foot"></p>
    </div>
    <div id="sync-versions" hidden>
        <ul class="sync-list" id="sync-list"></ul>
        <p class="sync-foot">Restaurează îmbină; nimic nu se șterge fără întrebare.
            <button type="button" class="sync-link" id="btnSyncFile">Alt fișier .zip…</button></p>
    </div>
    <div class="app-dialog__report" id="sync-report" role="status" hidden></div>
    <input type="file" id="sync-file" accept=".zip,application/zip,application/x-zip-compressed" hidden>
</div>`;
    document.body.appendChild(m);
    const close = () => m.classList.remove('is-open');
    m.addEventListener('click', e => { if (e.target === m) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('is-open')) close(); });
    el('btnSyncClose').onclick = close;
    el('btnSyncFile').onclick = () => { _pickFor = 'version'; el('sync-file').click(); };
    el('sync-file').onchange = e => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        if (_pickFor === 'version') restoreVersion(async () => f); else bring(f);
    };
    return m;
}
let _pickFor = 'bring';

const btn = (id, label, primary, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'button' + (primary ? '' : ' button-secondary');
    b.textContent = label;
    b.onclick = fn;
    return b;
};
const link = (id, label, fn) => Object.assign(document.createElement('button'), { type: 'button', id, className: 'sync-link', textContent: label, onclick: fn });

/** Starea pentru ☰ și fereastră: { title, dot: 'off'|'ok'|'warn', last }. */
export async function syncStatus() {
    const [root, last] = await Promise.all([canFolder ? rootDir().catch(() => null) : null, getMeta('lastBackupAt')]);
    const stale = !last || (Date.now() - Date.parse(last)) / 86400000 >= STALE_DAYS;
    if (root && _state === 'perm') return { folder: root, title: 'Apasă Sincronizează', dot: 'warn', last };
    if (root && _state === 'error') return { folder: root, title: 'Nu s-a putut sincroniza', dot: 'warn', last };
    if (root) return { folder: root, title: last ? `Sincronizat ${ago(last)}` : 'Se sincronizează…', dot: 'ok', last }; // scrie singur la fiecare schimbare
    if (!last) return { folder: null, title: 'Nesincronizat', dot: 'off', last };
    return { folder: null, title: canFolder ? 'Nesincronizat' : `Ultima: ${whenText(last)}`, dot: canFolder ? 'off' : stale ? 'warn' : 'ok', last };
}

async function render() {
    const m = el('modal-sync');
    if (!m?.classList.contains('is-open')) return;
    el('modal-sync-title').textContent = _view === 'versions' ? 'Versiuni' : 'Sincronizare';
    el('sync-main').hidden = _view !== 'main';
    el('sync-versions').hidden = _view !== 'versions';
    if (_view === 'versions') return renderVersions();

    const st = await syncStatus();
    const d = await device();
    el('sync-dot').className = `sync-dot is-${st.dot}`;
    el('sync-title').textContent = st.title;
    // un singur fel de lucru peste tot: butonul principal (calculator), apoi Backup · Restaurează, apoi legăturile mici
    const prim = el('sync-primary');
    const acts = el('sync-actions');
    const foot = el('sync-foot');
    prim.replaceChildren();
    acts.replaceChildren();
    foot.replaceChildren();
    const sep = () => foot.childNodes.length && foot.append(' · ');
    acts.append(btn('btnSyncSend', 'Backup', !canFolder, () => send(canFolder)), // calculator: descarcă .zip-ul
        btn('btnSyncBring', 'Restaurează', false, () => { _pickFor = 'bring'; el('sync-file').click(); }));
    foot.append(link('btnSyncVersions', 'Versiuni', () => { _view = 'versions'; render(); }));

    if (canFolder && !st.folder) {
        el('sync-sub').textContent = 'Un folder din OneDrive, Google Drive sau Dropbox.';
        prim.append(btn('btnSyncChoose', 'Alege folderul…', true, chooseFolder));
    } else if (st.folder) {
        let devices = 0;
        try { if (await permitted(st.folder, false)) { const { out } = await scan(st.folder); devices = new Set(out.filter(f => !f.key.startsWith('loose:')).map(f => f.key)).size; } } catch (_) { /* fără acces */ }
        const path = st.folder.name === 'efactura-sync' ? 'efactura-sync' : `${st.folder.name} › efactura-sync`;
        el('sync-sub').textContent = path + (devices ? ` · ${devices === 1 ? '1 dispozitiv' : `${devices} dispozitive`}` : '') + (_state === 'error' && _err ? ` · ${_err}` : '');
        prim.append(btn('btnSyncNow', 'Sincronizează', true, async () => { await syncNow({ write: true, ask: true }); toastSynced(); render(); }));
        sep(); foot.append(link('btnSyncChange', 'Schimbă folderul', chooseFolder));
    } else {
        el('sync-sub').textContent = `${isPhone() ? 'Pe telefon' : 'În acest browser'} se face manual, din folderul efactura-sync.`;
    }
    prim.hidden = !prim.childNodes.length;
    if (d.name) { sep(); foot.append(link('btnSyncDevice', `Dispozitiv: ${d.name}`, async () => { await askName(d.name); render(); })); }
}

function toastSynced() {
    if (_state === 'perm') toast('Browserul nu a dat acces la folder.', 'warning', 'Apăsați din nou Sincronizează și alegeți „Permite”.');
    else if (_state === 'error') toast('Nu s-a putut sincroniza', 'error', _err);
    else toast('Sincronizat.', 'success');
}

async function renderVersions() {
    const ul = el('sync-list');
    ul.innerHTML = '<li class="sync-empty">Se citesc versiunile…</li>';
    let rows = [];
    try { rows = await versions(); } catch (e) { ul.innerHTML = `<li class="sync-empty">${esc(e.message || e)}</li>`; return; }
    ul.innerHTML = rows.length ? '' : '<li class="sync-empty">Nicio versiune încă.</li>';
    for (const v of rows) {
        const li = document.createElement('li');
        li.className = 'sync-ver';
        li.innerHTML = `<span class="sync-ver__at">${esc(whenText(v.at.toISOString()))}</span><span class="sync-ver__who">${esc(v.device || '—')} · ${esc(facturi(v.count))}</span>`;
        li.append(btn('', 'Restaurează', false, () => restoreVersion(v.load)));
        li.lastChild.removeAttribute('id');
        li.lastChild.classList.add('button-small');
        ul.append(li);
    }
}

export async function openSyncDialog(view = 'main') {
    const m = ensureDialog();
    _view = view;
    el('sync-report').hidden = true;
    m.classList.add('is-open');
    await render();
}

/**
 * Pornirea: memoria protejată, scrierea după modificări, citirea la deschidere / revenire / la câteva minute.
 * `onChange` = după fiecare trecere (☰, liste).
 */
export function initSync(onChange) {
    // ce face onChange (adresarul pus la zi după îmbinare) nu e o modificare nouă de scris
    _onChange = async (changed = false) => { _silent = true; try { await onChange?.(changed); } finally { _silent = false; } };
    navigator.storage?.persist?.().catch(() => {});
    document.addEventListener('efactura:data-changed', () => {
        if (_silent || !canFolder) return;
        clearTimeout(_timer);
        _timer = setTimeout(() => rootDir().then(r => r && syncNow({ write: true })).catch(() => {}), WRITE_DELAY);
    });
    if (!canFolder) return;
    const read = () => rootDir().then(r => r && syncNow()).catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') read(); });
    setInterval(read, READ_EVERY);
    read();
}

// pentru teste
window.efacturaSync = { mergeSync, syncNow, resolveConflict };
