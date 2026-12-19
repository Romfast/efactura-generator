// js/app/index.js — pornirea aplicației din jurul editorului (E1: memorie, ciornă, backup, meniul ☰).
// Încărcat de script.js cu import(); orice eroare aici lasă editorul să meargă ca înainte.
// Legătura cu editorul: evenimentele efactura:xml-saved / efactura:invoice-loaded și window.efacturaApi.

import { openDb, tx, req, getMeta, setMeta, invoiceFromXml, newInvoiceRecord, invoicesSince, broadcast, onBroadcast } from './db.js?v=0.9-beta-76';
import { startDraft, showDraftBand, cancelDraftTimer } from './draft.js?v=0.9-beta-90';
import { buildBackup } from './backup.js?v=0.9-beta-76';
import { initSync, openSyncDialog, syncStatus, ago } from './sync.js?v=0.9-beta-90';
import { initMenu, setHint, setDot, setCurrent } from './menu.js?v=0.9-beta-70';
import { initList, showList, hideList, refreshList, openInvoice, okToReplace } from './list.js?v=0.9-beta-90';
import { initReceived, showReceived, hideReceived } from './received.js?v=0.9-beta-90';
import { syncAdresar, backfillAdresar, refreshAdresar, fillCustomer } from './adresar.js?v=0.9-beta-76';
import { initClients, showClients, showClient, hideClients, refreshClients } from './clients.js?v=0.9-beta-90';
import { initProducts, showProducts, showProduct, hideProducts, refreshProducts, suggestProducts } from './products.js?v=0.9-beta-90';
import { band, removeBand, daysSince, esc } from './ui.js?v=0.9-beta-90';
import { payStateOf, toggleSpv, openPay } from './payments.js?v=0.9-beta-90';
import { initRecurring, linkOnSave, afterSave, checkDue, repLabel, openRepeatFor } from './recurring.js?v=0.9-beta-90';
import { format2 } from '../numeric.js?v=0.9-beta-70';
import { initPwa } from './pwa.js?v=0.9-beta-87';
import { initReports, showReports, hideReports, refreshReports } from './reports.js?v=0.9-beta-90';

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
/** Pagina afișată: editor | list | recv (fișa primitei) | clients | client | products | product. */
let view = 'editor';
/** Ultima pagină din afara editorului (de acolo vine calea din editor) și fișa deschisă în ea. */
let from = 'list';
let card = { key: null, name: '' };

const svg = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
    list: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4" cy="6" r=".8" fill="currentColor"/><circle cx="4" cy="12" r=".8" fill="currentColor"/><circle cx="4" cy="18" r=".8" fill="currentColor"/>'),
    clients: svg('<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 1 0 0-6M22 21c0-3-2-5-5-5.5"/>'),
    products: svg('<path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>'),
    reports: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
};
const SECTION = { list: 'Facturi', clients: 'Clienți', products: 'Produse', reports: 'Rapoarte' };
const sectionOf = (v) => (v === 'client' ? 'clients' : v === 'product' ? 'products' : v === 'recv' ? 'list' : v);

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
    // numărul din formular (și pentru o factură deschisă din fișier sau din ciornă), altfel „Factură nouă”
    const number = document.querySelector('[name="invoiceNumber"]')?.value.trim();
    const invoice = number || 'Factură nouă';
    const open = { list: showListView, clients: showClientsView, products: showProductsView, reports: showReportsView };
    const cardOpen = { clients: () => showClientView(card.key), products: () => showProductView(card.key), list: () => showReceivedView(card.key) };
    // calea: secțiunea (cu iconiță), apoi fișa, dacă e cazul
    const where = view === 'editor' ? from : view;
    const sec = sectionOf(where);
    const isCard = where !== sec;
    nav.replaceChildren();
    if (view === 'editor' || isCard) {
        const a = link('app-crumb-list', SECTION[sec], open[sec]);
        a.insertAdjacentHTML('afterbegin', ICONS[sec]);
        nav.append(a, sep());
        // fișa unei primite nu are legătură cu factura din editor: calea rămâne „Facturi › număr”
        if (isCard && view === 'editor' && card.key && sec !== 'list') nav.append(link('app-crumb-card', card.name, cardOpen[sec]), sep());
        nav.append(view === 'editor' ? current(invoice, number ? 'is-number' : '') : current(card.name, 'is-card'));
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
        document.getElementById('page-bar')?.after(box);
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

// Factură deja în listă (același număr ca la ultima salvare): modificările se scriu singure, la 1 s după ultima.
// Număr schimbat, factură nouă sau mod multi-fișier: rămâne „Salvează”.
let _autoTimer = null;
function scheduleAutoSave() {
    clearTimeout(_autoTimer);
    _autoTimer = setTimeout(() => {
        const n = document.querySelector('[name="invoiceNumber"]')?.value.trim();
        if (view === 'editor' && crumbNumber && n === crumbNumber && window.efacturaApi.isUnsaved() &&
            !document.body.classList.contains('has-xml-sidebar')) window.saveInvoice(true);
    }, 1000);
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

async function remember({ xml, number, generated = true, errors = 0, auto = false }) {
    try {
        if (!dbOk) throw dbError || new Error('indexeddb-unavailable');
        const data = invoiceFromXml(xml);
        if (!data.number) throw new Error('factura nu are număr');
        data.inclVat = !!document.getElementById('pricesInclVat')?.checked;
        // prețurile tastate cu TVA, exact (din XML ies doar cele fără TVA); null când comutatorul e oprit
        data.inclRaw = window.efacturaApi.keepInclVatRaw();
        const old = await tx(['invoices'], 'readonly', s => req(s.invoices.index('number').get(data.number)));
        // salvarea automată nu rescrie o factură trimisă: acolo rămâne „Salvează”, cu întrebarea de mai jos
        if (old?.anaf?.sent && auto) { window.efacturaApi.markDirty(); return; }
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
        if (auto) return;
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
    band('notice', {
        kind: 'info',
        title: 'Facturile stau în acest browser.',
        text: 'Le găsiți aici și după închidere, dar curățarea browserului le șterge. Păstrați o copie: ☰ → Sincronizare.',
        actions: [{ label: 'Am înțeles', primary: true, id: 'btnNoticeOk', onClick: async () => { removeBand('notice'); await setMeta('noticeSeen', true).catch(() => {}); } }],
    });
}

// ---------------------------------------------------------------------------
// Amintirea de sincronizare (fostul backup, decizia 4): după 7 zile, doar cu facturi noi de la ultima copie;
// starea în ☰ („✓ acum 2 min”), cu punct când e veche
// ---------------------------------------------------------------------------

async function refreshBackup() {
    if (!dbOk) return;
    try {
        const [last, snooze] = await Promise.all([getMeta('lastBackupAt'), getMeta('backupSnooze')]);
        const { fresh, oldest } = await invoicesSince(last);
        const ref = last || oldest;
        const days = ref ? daysSince(ref) : 0;
        const due = fresh > 0 && !!ref && days >= BACKUP_DAYS;
        const st = await syncStatus();
        setHint('sync', st.dot === 'warn' && st.folder ? st.title : last ? (due ? zile(daysSince(last)) : `✓ ${ago(last)}`) : (fresh ? 'nesincronizat' : ''), due || (st.dot === 'warn' && !!st.folder));
        setDot(due || (st.dot === 'warn' && !!st.folder));
        if (!due || (snooze && Date.now() < Date.parse(snooze))) { removeBand('backup'); return; }
        band('backup', {
            kind: 'warn',
            title: last ? `Ultima sincronizare: ${zile(days)}.` : 'Nesincronizat.',
            text: last ? `${fresh === 1 ? '1 factură nouă' : `${fresh} facturi noi`} de atunci.` : `${facturi(fresh)} doar în acest browser.`,
            actions: [
                { label: 'Sincronizează', primary: true, id: 'btnBandBackup', onClick: () => openSyncDialog() },
                { label: 'Mai târziu', id: 'btnBandLater', onClick: async () => {
                    removeBand('backup');
                    await setMeta('backupSnooze', new Date(Date.now() + SNOOZE_MS).toISOString());
                } },
            ],
        });
    } catch (e) { console.warn('[backup]', e); }
}

// ---------------------------------------------------------------------------
// Editor ↔ paginile Facturi, Clienți, Produse (aceeași pagină: `body.app-view-list` ascunde formularul)
// ---------------------------------------------------------------------------

function refreshViews() {
    renderState();
    refreshList();
    refreshClients();
    refreshProducts();
    refreshReports();
}

/** Trece la pagina `v` (alta decât editorul); `menuId` = intrarea din ☰ marcată. */
function switchTo(v, menuId) {
    view = v;
    from = v;
    document.body.classList.add('app-view-list');
    hideList();
    hideReceived();
    hideClients();
    hideProducts();
    hideReports();
    setCurrent(menuId);
    window.scrollTo(0, 0);
}

function showEditor() {
    if (!document.body.classList.contains('app-view-list')) return;
    view = 'editor';
    document.body.classList.remove('app-view-list');
    hideList();
    hideReceived();
    hideClients();
    hideProducts();
    hideReports();
    setCurrent('invoice');
    renderCrumb();
    window.scrollTo(0, 0);
}

async function showListView() {
    switchTo('list', 'list');
    renderCrumb();
    await showList();
}

/** Fișa unei facturi primite (doar citire): „Facturi › FE 884213”. */
async function showReceivedView(id) {
    switchTo('recv', 'list');
    card = { key: id, name: '' };
    renderCrumb();
    card.name = await showReceived(id);
    renderCrumb();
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

async function showReportsView() {
    switchTo('reports', 'reports');
    renderCrumb();
    await showReports();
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
        { id: 'reports', label: 'Rapoarte', onClick: showReportsView },
        { id: 'sync', label: 'Sincronizare', sep: true, onClick: () => openSyncDialog() },
        { id: 'install', label: 'Instalează aplicația', sep: true, onClick: () => document.getElementById('app-menu-install')?.efacturaInstall?.() },
    ]);
    setHint('install', matchMedia('(max-width:720px)').matches ? 'pictogramă pe ecran, merge și fără internet' : 'pictogramă pe desktop, merge și fără internet');
    initPwa({ installItem: document.getElementById('app-menu-install') });
    // deschisă din listă așa cum e în memorie = „✓ Salvată”; Duplică / Stornează = factură nouă
    initList(saved => { showEditor(); setSaved(!!saved); }, showReceivedView);
    initReceived();
    initClients({ openClient: showClientView, openInvoice: id => openInvoice(id), newInvoiceFor });
    initProducts({ openProduct: showProductView });
    initReports();
    initRecurring({ openInvoice });
    renderCrumb();
    document.addEventListener('efactura:xml-saved', e => remember(e.detail || {}));
    // orice factură pusă în editor (fișier, Factură Nouă, din listă) întoarce la editor și e încă nesalvată
    document.addEventListener('efactura:invoice-loaded', () => { crumbNumber = null; showEditor(); setSaved(false); });
    document.addEventListener('efactura:dirty', () => { setSaved(false); scheduleAutoSave(); });
    document.addEventListener('input', e => {
        if (!e.target.closest?.('#invoiceForm')) return;
        if (e.target.name === 'invoiceNumber' && view === 'editor') renderCrumb(); // breadcrumb = numărul din formular
        scheduleAutoSave();
    });
    document.addEventListener('change', e => { if (e.target.closest?.('#invoiceForm')) scheduleAutoSave(); });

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
    // sincronizarea: după fiecare trecere (poate aduce facturi) se redesenează listele și starea din ☰
    initSync(async (changed) => { if (changed) await refreshAdresar().catch(() => {}); refreshBackup(); if (changed) refreshViews(); });
    setInterval(refreshBackup, 60000);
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

// Stornează (antet și ⋯ din listă): storno nou pentru factura din editor, nu negarea ei pe loc.
// Număr: următorul din ⚙ Numerotare dacă factura e din seria aplicației; altfel același număr + „S” (XML din alt program).
// Banda „Storno pentru …”: comută între cele două numere; Renunță pune la loc factura stornată, cum era.
function stornoCurrent() {
    const api = window.efacturaApi;
    const f = (n) => document.querySelector(`[name="${n}"]`);
    const orig = { number: f('invoiceNumber')?.value.trim() || '', date: f('issueDate')?.value || '' };
    const doc = api.currentInvoiceCopy();
    api.fillXmlFromForm(doc);
    const back = { xml: new XMLSerializer().serializeToString(doc), inclRaw: api.keepInclVatRaw(), saved: !!document.getElementById('btnSave')?.disabled };
    const next = api.nextInvoiceNumber();
    const serie = next.slice(0, next.lastIndexOf(' '));
    const withS = orig.number + 'S';
    const fromSeries = !!serie && orig.number.startsWith(serie + ' ');
    const d = new Date(), pad = (n) => String(n).padStart(2, '0');
    api.handleStorno(); // referința (dacă lipsește), cantități negative, recalcularea
    f('invoiceNumber').value = fromSeries ? next : withS;
    f('issueDate').value = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
    api.refreshAfterFill();
    crumbNumber = null; showEditor(); setSaved(false);
    const show = () => {
        const other = f('invoiceNumber').value.trim() === next ? withS : next;
        band('storno', { kind: 'info', title: `Storno pentru ${orig.number}${orig.date ? ' din ' + orig.date : ''}.`,
            text: `Factură nouă, nesalvată; ${orig.number} rămâne neschimbată.`,
            actions: [
                { label: other === next ? `Număr nou: ${next}` : withS, onClick: () => { f('invoiceNumber').value = other; renderCrumb(); api.refreshAfterFill(); show(); } },
                { label: 'Renunță', onClick: () => {
                    removeBand('storno');
                    api.parseXML(back.xml);
                    if (Array.isArray(back.inclRaw)) api.restoreInclVatRaw(back.inclRaw);
                    setSaved(back.saved);
                } },
            ] });
    };
    show();
}
document.addEventListener('efactura:invoice-loaded', () => removeBand('storno'));
document.addEventListener('efactura:xml-saved', () => removeBand('storno'));
window.stornoCurrent = stornoCurrent;

const ready = start().catch(e => console.warn('[app] pornire:', e));

// pentru teste și pentru etapele următoare
// Factură Nouă (antet): direct factura goală; fără fereastră la mijloc, deci întâi „modificări nesalvate?”
window.newInvoice = () => { if (okToReplace()) window.generateNewInvoice(); };

window.efacturaApp = { ready, openSyncDialog, buildBackup, refreshBackup, showListView, showEditor, showClientsView, showProductsView, showReportsView, checkDue,
    // sugestiile de la Denumire (script.js): catalog + produsele din facturi, cu prețul propus; fără memorie → catalogul de azi
    suggestProducts: (prefix) => (dbOk ? suggestProducts(prefix) : undefined) };
