// js/app/index.js — pornirea aplicației din jurul editorului (E1: memorie, ciornă, backup, meniul ☰).
// Încărcat de script.js cu import(); orice eroare aici lasă editorul să meargă ca înainte.
// Legătura cu editorul: evenimentele efactura:xml-saved / efactura:invoice-loaded și window.efacturaApi.

import { openDb, tx, req, getMeta, setMeta, invoiceFromXml, newInvoiceRecord, invoicesSince, broadcast, onBroadcast, count } from './db.js?v=0.9-beta-70';
import { startDraft, showDraftBand, cancelDraftTimer } from './draft.js?v=0.9-beta-70';
import { saveBackup, buildBackup, readBackup, previewRestore, restore, storageInfo, supplierCui } from './backup.js?v=0.9-beta-70';
import { initMenu, setHint, setDot, setCurrent } from './menu.js?v=0.9-beta-70';
import { initList, showList, hideList, refreshList, openInvoice, okToReplace } from './list.js?v=0.9-beta-70';
import { syncAdresar, backfillAdresar, refreshAdresar, fillCustomer } from './adresar.js?v=0.9-beta-70';
import { initClients, showClients, showClient, hideClients, refreshClients } from './clients.js?v=0.9-beta-70';
import { initProducts, showProducts, showProduct, hideProducts, refreshProducts, suggestProducts } from './products.js?v=0.9-beta-70';
import { band, removeBand, daysSince, roDate, esc } from './ui.js?v=0.9-beta-70';
import { payStateOf, toggleSpv, openPay } from './payments.js?v=0.9-beta-70';
import { initRecurring, linkOnSave, afterSave, checkDue, repLabel, openRepeatFor } from './recurring.js?v=0.9-beta-70';
import { format2 } from '../numeric.js?v=0.9-beta-70';
import { initPwa } from './pwa.js?v=0.9-beta-71';

const BACKUP_DAYS = 7;
const SNOOZE_MS = 24 * 3600 * 1000;

let dbOk = false;
let dbError = null;

const facturi = (n) => (n === 1 ? '1 factură' : `${n} facturi`);
const zile = (n) => (n <= 0 ? 'azi' : n === 1 ? 'acum o zi' : `acum ${n} zile`);
const toast = (...a) => window.showToast?.(...a);

function reason(err) {
    if (err?.name === 'QuotaExceededError') return 'spațiul de stocare al browserului e plin';
    if (err?.message === 'indexeddb-unavailable') return 'memoria browserului nu e disponibilă (mod privat?)';
    if (err?.name === 'VersionError') return 'datele sunt de la o versiune mai nouă a aplicației; reîncărcați pagina';
    return err?.message || String(err);
}

// ---------------------------------------------------------------------------
// Salvează XML → factura intră în memorie
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Butonul „Salvează” arată dacă factura din editor e în memorie, neschimbată
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Breadcrumb sub antet (varianta A, 17.12.2026): stânga calea, doar cu „›” și iconița paginii
// („Clienți › CLIENT TEST SRL”); dreapta, mereu în același loc, butonul „← TST 0001” înapoi la factura din editor.
// În editor: pagina din care s-a venit › factura („Facturi › TST 0001”, „Clienți › CLIENT › TST 0001”).
// ---------------------------------------------------------------------------

/** Numărul facturii din editor, dacă e în memorie; null = „Factură nouă” (încă nesalvată). */
let crumbNumber = null;
/** Pagina afișată: editor | list | clients | client | products | product. */
let view = 'editor';
/** Ultima pagină din afara editorului (de acolo vine calea din editor) și fișa deschisă în ea. */
let from = 'list';
let card = { key: null, name: '' };

const svg = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
    list: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4" cy="6" r=".8" fill="currentColor"/><circle cx="4" cy="12" r=".8" fill="currentColor"/><circle cx="4" cy="18" r=".8" fill="currentColor"/>'),
    clients: svg('<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 1 0 0-6M22 21c0-3-2-5-5-5.5"/>'),
    products: svg('<path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>'),
};
const SECTION = { list: 'Facturi', clients: 'Clienți', products: 'Produse' };
const sectionOf = (v) => (v === 'client' ? 'clients' : v === 'product' ? 'products' : v);

function renderCrumb() {
    const nav = document.getElementById('app-crumb');
    if (!nav) return;
    const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
    const link = (cls, text, onClick) => {
        const a = el('a', cls, text);
        a.href = '#';
        a.addEventListener('click', e => { e.preventDefault(); onClick(); });
        return a;
    };
    const sep = () => { const e = el('span', 'app-crumb-sep', '›'); e.setAttribute('aria-hidden', 'true'); return e; };
    const current = (text, cls = '') => { const e = el('span', `app-crumb-cur ${cls}`.trim(), text); e.setAttribute('aria-current', 'page'); return e; };
    const invoice = crumbNumber || 'Factură nouă';
    const open = { list: showListView, clients: showClientsView, products: showProductsView };
    const cardOpen = { clients: () => showClientView(card.key), products: () => showProductView(card.key) };
    // calea: secțiunea (cu iconiță), apoi fișa, dacă e cazul
    const where = view === 'editor' ? from : view;
    const sec = sectionOf(where);
    const isCard = where !== sec;
    nav.replaceChildren();
    if (view === 'editor' || isCard) {
        const a = link('app-crumb-list', SECTION[sec], open[sec]);
        a.insertAdjacentHTML('afterbegin', ICONS[sec]);
        nav.append(a, sep());
        if (isCard && view === 'editor' && card.key) nav.append(link('app-crumb-card', card.name, cardOpen[sec]), sep());
        nav.append(view === 'editor' ? current(invoice, crumbNumber ? 'is-number' : '') : current(card.name, 'is-card'));
    } else {
        const cur = current(SECTION[sec]);
        cur.insertAdjacentHTML('afterbegin', ICONS[sec]);
        nav.append(cur);
    }
    if (view !== 'editor') nav.append(link('app-crumb-back', `← ${invoice}`, showEditor));
    nav.hidden = false;
    renderState();
}

// ---------------------------------------------------------------------------
// E4: sub breadcrumb, pentru o factură din memorie, două plăci egale: SPV (atingere = comută)
// și Sold („Încasare ›” deschide fereastra).
// ---------------------------------------------------------------------------

let _stateRun = 0;

async function renderState() {
    const run = ++_stateRun;
    let box = document.getElementById('app-state');
    if (!box) {
        box = document.createElement('div');
        box.id = 'app-state';
        box.className = 'app-state';
        box.hidden = true;
        document.getElementById('app-crumb')?.after(box);
        box.addEventListener('click', async (e) => {
            const t = e.target.closest('.app-tile');
            if (!t) return;
            if (t.dataset.tile === 'spv') { await toggleSpv(t.dataset.id); renderState(); refreshList(); }
            else if (t.dataset.tile === 'rep') openRepeatFor(t.dataset.id, () => { renderState(); refreshList(); });
            else openPay(t.dataset.id, () => { renderState(); refreshList(); });
        });
    }
    let st = null;
    try {
        if (dbOk && view === 'editor' && crumbNumber) {
            const inv = await tx(['invoices'], 'readonly', s => req(s.invoices.index('number').get(crumbNumber)));
            if (inv) st = await payStateOf(inv.id);
        }
    } catch (e) { console.warn('[stare]', e); }
    if (run !== _stateRun) return;
    box.hidden = !st;
    if (!st) { box.replaceChildren(); return; }
    const id = esc(st.inv.id);
    const sent = !!st.inv.anaf?.sent;
    const tile = (kind, head, go, val, cls) => `<button type="button" class="app-tile" data-tile="${kind}" data-id="${id}">` +
        `<span class="app-tile__head"><span>${head}</span>${go ? `<span class="app-tile__go">${go}</span>` : ''}</span><b class="app-tile__val ${cls}">${val}</b></button>`;
    box.innerHTML = tile('spv', 'SPV', '', sent ? 'Trimisă' : 'Netrimisă', sent ? 'is-on' : '') +
        (st.storno ? '' : tile('pay', 'Sold', 'Încasare ›', format2(st.sold), 'mono' + (st.overdue ? ' is-over' : st.sold.eq(0) ? ' is-zero' : '')) +
            tile('rep', 'Repetă', '›', repLabel(st.inv.recurring), ''));
}

const ICON_SAVE = 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7';
const ICON_SAVED = 'M5 12.5l4.5 4.5L19 7.5';
function setSaved(saved) {
    if (saved) crumbNumber = document.querySelector('[name="invoiceNumber"]')?.value.trim() || null;
    renderCrumb();
    const b = document.getElementById('btnSave');
    if (b) {
        b.classList.toggle('is-saved', saved);
        b.disabled = saved;
        // iconiță + nume (G4): dischetă → bifă, „Salvează” → „Salvată”
        (b.querySelector('span') || b).textContent = saved ? 'Salvată' : 'Salvează';
        b.querySelector('path')?.setAttribute('d', saved ? ICON_SAVED : ICON_SAVE);
    }
    const m = document.querySelector('.m-bar-store');
    if (m) {
        m.classList.toggle('is-saved', saved);
        m.disabled = saved;
        m.setAttribute('aria-label', saved ? 'Salvată' : 'Salvează');
        m.querySelector('path')?.setAttribute('d', saved ? ICON_SAVED : ICON_SAVE);
    }
}

async function remember({ xml, number, generated = true, errors = 0 }) {
    try {
        if (!dbOk) throw dbError || new Error('indexeddb-unavailable');
        const data = invoiceFromXml(xml);
        if (!data.number) throw new Error('factura nu are număr');
        data.inclVat = !!document.getElementById('pricesInclVat')?.checked;
        // prețurile tastate cu TVA, exact (din XML ies doar cele fără TVA); null când comutatorul e oprit
        data.inclRaw = window.efacturaApi.keepInclVatRaw();
        const old = await tx(['invoices'], 'readonly', s => req(s.invoices.index('number').get(data.number)));
        if (old?.anaf?.sent && !window.confirm(`Factura ${data.number} e marcată „Trimisă ANAF”. Înlocuiești în memorie factura trimisă cu XML-ul nou?`)) { if (!generated) window.efacturaApi.markDirty(); return; }
        cancelDraftTimer();
        const now = new Date().toISOString();
        const total = await tx(['invoices', 'clients', 'products', 'meta'], 'readwrite', async s => {
            const cur = await req(s.invoices.index('number').get(data.number));
            // „Fără XML”: salvată, dar XML-ul negenerat sau altul decât ultimul generat
            data.xmlGenerated = generated || (cur?.xmlGenerated !== false && cur?.xml === data.xml);
            data.errors = errors;
            // aceeași factură (același număr) = actualizare; starea, încasările și data primei salvări rămân
            const rec = cur ? { ...cur, ...data, updatedAt: now } : newInvoiceRecord(data, 'editor', now);
            await linkOnSave(s, rec); // E5: regula „Repetă” din Factură Nouă sau lanțul recurentelor
            await req(s.invoices.put(rec));
            // E3: clientul și produsele intră în adresar, în aceeași tranzacție
            await syncAdresar(s, data);
            await req(s.meta.delete('draft'));
            return req(s.invoices.count());
        });
        broadcast('invoices');
        refreshViews();
        setSaved(true);
        if (generated) toast(`XML descărcat · factura ${number || data.number} e în memorie (${facturi(total)})`, 'success');
        else toast(`Factura ${data.number} a fost salvată (${facturi(total)})`, errors ? 'warning' : 'success',
            errors ? `Are ${errors === 1 ? 'o eroare' : `${errors} erori`}: XML-ul se generează după corectare.` : 'XML-ul îl generați când e gata.');
        if (!(await getMeta('noticeSeen'))) firstNotice();
        refreshBackup();
        afterSave();
    } catch (err) {
        console.warn('[memorie]', err);
        // „Salvează” nereușit: factura rămâne nesalvată (avertismentul la închiderea paginii revine)
        if (!generated) window.efacturaApi.markDirty();
        toast(generated ? 'XML-ul s-a descărcat, dar factura nu a intrat în memorie' : 'Factura nu a putut fi salvată', 'error', reason(err));
    }
}

/** La prima factură din memorie: unde stau facturile + cererea de păstrare a datelor. */
function firstNotice() {
    navigator.storage?.persist?.().catch(() => {});
    band('notice', {
        kind: 'info',
        title: 'Facturile stau în acest browser.',
        text: 'Le găsiți aici și după închidere, dar curățarea browserului le șterge. Faceți backup (☰ → Backup / Restaurare).',
        actions: [{ label: 'Am înțeles', primary: true, id: 'btnNoticeOk', onClick: async () => { removeBand('notice'); await setMeta('noticeSeen', true).catch(() => {}); } }],
    });
}

// ---------------------------------------------------------------------------
// Amintirea de backup (decizia 4): după 7 zile, doar cu facturi noi de la ultimul backup
// ---------------------------------------------------------------------------

async function refreshBackup() {
    if (!dbOk) return;
    try {
        const [last, snooze] = await Promise.all([getMeta('lastBackupAt'), getMeta('backupSnooze')]);
        const { fresh, oldest } = await invoicesSince(last);
        const ref = last || oldest;
        const days = ref ? daysSince(ref) : 0;
        const due = fresh > 0 && !!ref && days >= BACKUP_DAYS;
        setHint('backup', last ? zile(daysSince(last)) : (fresh ? 'niciodată' : ''), due);
        setDot(due);
        if (!due || (snooze && Date.now() < Date.parse(snooze))) { removeBand('backup'); return; }
        band('backup', {
            kind: 'warn',
            title: last ? `Ultimul backup: ${zile(days)}.` : 'Niciun backup până acum.',
            text: last ? `${fresh === 1 ? '1 factură nouă' : `${fresh} facturi noi`} de atunci.` : `${facturi(fresh)} doar în acest browser.`,
            actions: [
                { label: 'Salvează backup', primary: true, id: 'btnBandBackup', onClick: () => doBackup() },
                { label: 'Mai târziu', id: 'btnBandLater', onClick: async () => {
                    removeBand('backup');
                    await setMeta('backupSnooze', new Date(Date.now() + SNOOZE_MS).toISOString());
                } },
            ],
        });
    } catch (e) { console.warn('[backup]', e); }
}

async function doBackup() {
    try {
        const b = await saveBackup();
        toast(`Backup salvat: ${b.name}`, 'success', `${facturi(b.counts.invoices)}`);
        await refreshBackup();
        if (document.getElementById('modal-backup')?.classList.contains('is-open')) fillBackupStats();
    } catch (e) {
        toast('Backup-ul nu s-a putut face', 'error', reason(e));
    }
}

// ---------------------------------------------------------------------------
// Fereastra Backup și restaurare
// ---------------------------------------------------------------------------

let _pending = null; // backup citit, gata de restaurat

function ensureBackupDialog() {
    let m = document.getElementById('modal-backup');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'modal-backup';
    m.className = 'modal-overlay app-sheet';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'modal-backup-title');
    m.innerHTML = `
<div class="modal-box app-dialog">
    <div class="app-dialog__head">
        <h2 class="modal-title" id="modal-backup-title">Backup și restaurare</h2>
        <button type="button" class="app-dialog__x" id="btnBackupClose" aria-label="Închide">✕</button>
    </div>
    <p class="modal-sub" id="backup-stats"></p>
    <p class="app-dialog__warn" id="backup-quota" hidden></p>
    <button type="button" class="button app-dialog__wide" id="btnBackupSave">Salvează backup (.zip)</button>
    <div class="app-dialog__file mono" id="backup-filename"></div>
    <hr class="app-dialog__sep">
    <h3 class="app-dialog__h">Restaurează din backup</h3>
    <input type="file" id="backup-file" accept=".zip,application/zip,application/x-zip-compressed" hidden>
    <button type="button" class="button button-secondary app-dialog__wide" id="btnBackupPick">Alege fișierul .zip…</button>
    <div id="backup-restore" hidden>
        <p class="app-dialog__preview" id="backup-preview"></p>
        <label class="app-opt"><input type="radio" name="backup-mode" value="merge" checked>
            <span><strong>Adaugă la ce am</strong><span class="app-opt__sub">Facturile lipsă intră; cele cu același număr rămân cum sunt aici.</span></span></label>
        <label class="app-opt"><input type="radio" name="backup-mode" value="replace">
            <span><strong>Înlocuiește tot</strong><span class="app-opt__sub">Șterge datele din browser și pune backup-ul. Întâi se descarcă automat un backup al datelor de acum.</span></span></label>
        <div class="modal-actions">
            <button type="button" class="button button-secondary" id="btnRestoreCancel">Renunță</button>
            <button type="button" class="button" id="btnRestore">Restaurează</button>
        </div>
    </div>
    <div class="app-dialog__report" id="backup-report" role="status" hidden></div>
</div>`;
    document.body.appendChild(m);
    const close = () => m.classList.remove('is-open');
    m.addEventListener('click', e => { if (e.target === m) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('is-open')) close(); });
    m.querySelector('#btnBackupClose').onclick = close;
    m.querySelector('#btnBackupSave').onclick = doBackup;
    m.querySelector('#btnBackupPick').onclick = () => m.querySelector('#backup-file').click();
    m.querySelector('#backup-file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) pickBackup(f); };
    m.querySelector('#btnRestoreCancel').onclick = resetRestore;
    m.querySelector('#btnRestore').onclick = doRestore;
    m.querySelectorAll('[name="backup-mode"]').forEach(r => { r.onchange = syncRestoreButton; });
    return m;
}

function resetRestore() {
    _pending = null;
    document.getElementById('backup-restore').hidden = true;
}

function syncRestoreButton() {
    const merge = document.querySelector('[name="backup-mode"]:checked')?.value === 'merge';
    document.getElementById('btnRestore').disabled = !!(merge && _pending?.preview.otherFirm);
}

const mb = (n) => `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;

async function fillBackupStats() {
    const stats = document.getElementById('backup-stats');
    try {
        const [inv, prod, cli, pay, last, est] = await Promise.all([count('invoices'), count('products'), count('clients'), count('payments'), getMeta('lastBackupAt'), storageInfo()]);
        const parts = [facturi(inv), `${prod} ${prod === 1 ? 'produs' : 'produse'}`];
        if (cli) parts.splice(1, 0, `${cli} ${cli === 1 ? 'client' : 'clienți'}`);
        if (pay) parts.push(`${pay} ${pay === 1 ? 'încasare' : 'încasări'}`);
        stats.innerHTML = `În acest browser: <strong>${esc(parts.join(' · '))}</strong><br>` +
            `Ultimul backup: <strong>${last ? roDate(new Date(last)) : 'niciodată'}</strong>` +
            (est?.usage != null ? ` · spațiu folosit ${mb(est.usage)}` : '');
        const q = document.getElementById('backup-quota');
        q.hidden = !(est?.quota && est.usage / est.quota > 0.8);
        if (!q.hidden) q.textContent = `Spațiul browserului e folosit peste 80% (${mb(est.usage)} din ${mb(est.quota)}). Faceți backup.`;
    } catch (e) {
        stats.textContent = `Memoria browserului nu e disponibilă: ${reason(e)}.`;
    }
    const cui = supplierCui();
    document.getElementById('backup-filename').textContent = `efactura-backup-${cui ? 'RO' + cui : 'fara-CUI'}-${new Date().toISOString().slice(0, 10)}.zip`;
}

export async function openBackupDialog() {
    const m = ensureBackupDialog();
    resetRestore();
    document.getElementById('backup-report').hidden = true;
    m.classList.add('is-open');
    m.querySelector('#btnBackupSave').disabled = !dbOk;
    m.querySelector('#btnBackupPick').disabled = !dbOk;
    await fillBackupStats();
}

async function pickBackup(file) {
    const rep = document.getElementById('backup-report');
    rep.hidden = true;
    try {
        const b = await readBackup(file);
        const p = await previewRestore(b);
        _pending = { b, preview: p };
        const head = b.xmlOnly ? `Arhivă cu ${facturi(p.invoices)} XML (fără backup.json)` : `Backup din ${b.createdAt ? roDate(new Date(b.createdAt)) : '?'} · ${facturi(p.invoices)}`;
        const same = p.identical ? ` (${p.identical} ${p.identical === 1 ? 'e deja aici, identică' : 'sunt deja aici, identice'})` : '';
        const diff = p.different ? ` · ${p.different} cu același număr, dar diferite` : '';
        const rest = b.xmlOnly ? '' : ` · ${p.clients} clienți · ${p.products} produse`;
        const prev = document.getElementById('backup-preview');
        prev.textContent = head + same + diff + rest;
        if (p.otherFirm) prev.textContent += ` — backup-ul e al altei firme (CUI ${b.supplier.cui}); se poate doar „Înlocuiește tot”.`;
        prev.classList.toggle('is-warn', p.otherFirm);
        document.querySelector(`[name="backup-mode"][value="${p.otherFirm ? 'replace' : 'merge'}"]`).checked = true;
        document.getElementById('backup-restore').hidden = false;
        syncRestoreButton();
    } catch (e) {
        resetRestore();
        rep.hidden = false;
        rep.className = 'app-dialog__report is-error';
        rep.textContent = e.message || String(e);
    }
}

async function doRestore() {
    if (!_pending) return;
    const mode = document.querySelector('[name="backup-mode"]:checked')?.value || 'merge';
    const btn = document.getElementById('btnRestore');
    btn.disabled = true;
    const rep = document.getElementById('backup-report');
    try {
        const r = await restore(_pending.b, mode);
        resetRestore();
        rep.hidden = false;
        rep.className = 'app-dialog__report';
        const lines = [`<strong>Restaurare gata:</strong> adăugate ${r.added} · identice ${r.identical}` +
            (r.differentKept.length ? ` · diferite, păstrate cele din browser: ${r.differentKept.length}` : '')];
        if (r.differentKept.length) lines.push(`<span class="app-dialog__list mono">${r.differentKept.map(esc).join(', ')}</span>`);
        if (mode === 'replace') lines.push('Datele de dinainte s-au descărcat ca backup.');
        rep.innerHTML = lines.join('<br>');
        await refreshAdresar().catch(e => console.warn('[adresar]', e));
        await fillBackupStats();
        refreshBackup();
        refreshViews();
    } catch (e) {
        rep.hidden = false;
        rep.className = 'app-dialog__report is-error';
        rep.textContent = e.message || String(e);
        btn.disabled = false;
    }
}

// ---------------------------------------------------------------------------
// Editor ↔ paginile Facturi, Clienți, Produse (aceeași pagină: `body.app-view-list` ascunde formularul)
// ---------------------------------------------------------------------------

function refreshViews() {
    renderState();
    refreshList();
    refreshClients();
    refreshProducts();
}

/** Trece la pagina `v` (alta decât editorul); `menuId` = intrarea din ☰ marcată. */
function switchTo(v, menuId) {
    view = v;
    from = v;
    document.body.classList.add('app-view-list');
    hideList();
    hideClients();
    hideProducts();
    setCurrent(menuId);
    window.scrollTo(0, 0);
}

function showEditor() {
    if (!document.body.classList.contains('app-view-list')) return;
    view = 'editor';
    document.body.classList.remove('app-view-list');
    hideList();
    hideClients();
    hideProducts();
    setCurrent('invoice');
    renderCrumb();
    window.scrollTo(0, 0);
}

async function showListView() {
    switchTo('list', 'list');
    renderCrumb();
    await showList();
}

async function showClientsView() {
    switchTo('clients', 'clients');
    renderCrumb();
    await showClients();
}

/** Fișa clientului `key` (null = client nou). */
async function showClientView(key) {
    switchTo('client', 'clients');
    card = { key, name: '' };
    renderCrumb();
    card.name = await showClient(key);
    renderCrumb();
}

async function showProductsView() {
    switchTo('products', 'products');
    renderCrumb();
    await showProducts();
}

/** Fișa produsului `id` (null = produs nou). */
async function showProductView(id) {
    switchTo('product', 'products');
    card = { key: id, name: '' };
    renderCrumb();
    card.name = await showProduct(id);
    renderCrumb();
}

/** „Factură nouă pentru client”: Factură Nouă (fără „Păstrează”), apoi clientul completat din fișă. */
function newInvoiceFor(client) {
    if (!okToReplace()) return;
    window.generateNewInvoice();
    fillCustomer(client);
}

// ---------------------------------------------------------------------------
// Pornire
// ---------------------------------------------------------------------------

/** Lock-ul editorului: true dacă acest tab scrie ciorna. */
function acquire(opts) {
    return new Promise(res => {
        navigator.locks.request('efactura-editor', opts, lock => { res(!!lock); return lock ? new Promise(() => {}) : null; })
            .catch(() => res(false));
    });
}

async function start() {
    initMenu([
        { id: 'invoice', label: 'Factură', current: true, onClick: showEditor },
        { id: 'list', label: 'Facturi', onClick: showListView },
        { id: 'clients', label: 'Clienți', onClick: showClientsView },
        { id: 'products', label: 'Produse', onClick: showProductsView },
        { id: 'backup', label: 'Backup / Restaurare', sep: true, onClick: openBackupDialog },
        { id: 'install', label: 'Instalează aplicația', sep: true, onClick: () => document.getElementById('app-menu-install')?.efacturaInstall?.() },
    ]);
    setHint('install', matchMedia('(max-width:720px)').matches ? 'pictogramă pe ecran, merge și fără internet' : 'pictogramă pe desktop, merge și fără internet');
    initPwa({ installItem: document.getElementById('app-menu-install') });
    // deschisă din listă așa cum e în memorie = „✓ Salvată”; Duplică / Stornează = factură nouă
    initList(saved => { showEditor(); setSaved(!!saved); });
    initClients({ openClient: showClientView, openInvoice: id => openInvoice(id), newInvoiceFor });
    initProducts({ openProduct: showProductView });
    initRecurring({ openInvoice });
    renderCrumb();
    document.addEventListener('efactura:xml-saved', e => remember(e.detail || {}));
    // orice factură pusă în editor (fișier, Factură Nouă, din listă) întoarce la editor și e încă nesalvată
    document.addEventListener('efactura:invoice-loaded', () => { crumbNumber = null; showEditor(); setSaved(false); });
    document.addEventListener('efactura:dirty', () => setSaved(false));

    try {
        await openDb();
        dbOk = true;
    } catch (e) {
        dbError = e;
        if (e?.name === 'VersionError') {
            band('db', { kind: 'warn', title: 'Aplicația e mai veche decât datele din acest browser.', text: 'Reîncărcați pagina (Ctrl+F5) ca să primiți versiunea nouă; până atunci nu se scrie nimic în memorie.',
                actions: [{ label: 'Reîncarcă', primary: true, onClick: () => location.reload() }] });
        } else {
            band('db', { kind: 'warn', title: 'Mod privat sau memorie indisponibilă:', text: 'facturile nu se păstrează după închidere. Editorul merge ca de obicei.' });
        }
        return;
    }

    document.addEventListener('efactura:db-versionchange', () => {
        dbOk = false;
        dbError = new Error('aplicația s-a actualizat în alt tab; reîncărcați pagina');
        band('version', { kind: 'warn', title: 'Aplicația s-a actualizat în alt tab.', text: 'Reîncărcați pagina ca să continuați cu memoria.',
            actions: [{ label: 'Reîncarcă', primary: true, id: 'btnReloadVersion', onClick: () => location.reload() }] });
    });
    onBroadcast(() => { refreshBackup(); refreshViews(); });
    // E3: facturile salvate înainte de adresar intră în el o dată, la prima pornire
    await backfillAdresar().catch(e => console.warn('[adresar] completare din facturi:', e));

    const owner = navigator.locks ? await acquire({ ifAvailable: true }) : true;
    startDraft(owner);
    if (owner) {
        await showDraftBand();
    } else {
        band('tab', { kind: 'info', title: 'Aplicația e deschisă și în alt tab;', text: 'ciorna se salvează acolo.' });
        acquire({}).then(() => { removeBand('tab'); startDraft(true); });
    }
    await refreshBackup();
    await checkDue();
}

start().catch(e => console.warn('[app] pornire:', e));

// pentru teste și pentru etapele următoare
// Factură Nouă (antet): direct factura goală; fără fereastră la mijloc, deci întâi „modificări nesalvate?”
window.newInvoice = () => { if (okToReplace()) window.generateNewInvoice(); };

window.efacturaApp = { openBackupDialog, buildBackup, refreshBackup, showListView, showEditor, showClientsView, showProductsView, checkDue,
    // sugestiile de la Denumire (script.js): catalog + produsele din facturi, cu prețul propus; fără memorie → catalogul de azi
    suggestProducts: (prefix) => (dbOk ? suggestProducts(prefix) : undefined) };
