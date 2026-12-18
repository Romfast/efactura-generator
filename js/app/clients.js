// js/app/clients.js — adresarul de clienți (E3): sugestii la Nume / Cod TVA, pagina Clienți, fișa clientului.
// Desktop: tabel; telefon: carduri (CSS). Datele: sertarul `clients` + facturile din memorie (număr, total, ultima).

import { tx, req, getAll, customerKeyOf, broadcast } from './db.js?v=0.9-beta-76';
import { CUSTOMER_FIELDS, clientKeys, fold, fillCustomer } from './adresar.js?v=0.9-beta-76';
import { esc } from './ui.js?v=0.9-beta-70';
import { Big, format2 } from '../numeric.js?v=0.9-beta-70';

const api = () => window.efacturaApi;
const toast = (...a) => window.showToast?.(...a);
const roIso = (s) => (s ? s.split('-').reverse().join('.') : '');
const facturi = (n) => (n === 1 ? '1 factură' : `${n} facturi`);
const isStorno = (i) => i.typeCode === '381' || String(i.totals?.payable || '').startsWith('-');
const byNewest = (a, b) => (b.issueDate || '').localeCompare(a.issueDate || '') || (b.number || '').localeCompare(a.number || '', 'ro', { numeric: true });
const cuiShown = (c) => c.vat || (c.key?.startsWith('pf:') ? '' : c.key) || '';

/** Totalul pe monede (Big): „2.082,50” (RON) sau „100,00 RON + 50,00 EUR”. */
function money(list) {
    const by = new Map();
    for (const i of list) by.set(i.currency || 'RON', (by.get(i.currency || 'RON') || new Big(0)).plus(new Big(i.totals?.payable || '0')));
    if (!by.size) return '0,00';
    if (by.size === 1 && by.has('RON')) return format2(by.get('RON'));
    return [...by].map(([c, v]) => `${format2(v)} ${c}`).join(' + ');
}

/** Clienții, fiecare cu facturile lui din memorie (cele mai noi primele). */
async function loadClients() {
    const [clients, invs] = await Promise.all([getAll('clients'), getAll('invoices')]);
    const by = new Map();
    for (const i of invs) (by.get(i.customerKey) || by.set(i.customerKey, []).get(i.customerKey)).push(i);
    return clients.map(c => ({ ...c, invoices: (by.get(c.key) || []).sort(byNewest) }));
}

// ---------------------------------------------------------------------------
// Sugestii la Nume (de la 2 litere) și la Cod TVA (după cifre, fără „RO”)
// ---------------------------------------------------------------------------

let _timer = null;

function onType(e) {
    const input = e.target;
    const field = input.name === 'customerName' ? 'name' : input.name === 'customerVAT' ? 'vat' : null;
    if (!field || !e.isTrusted) return;
    clearTimeout(_timer);
    const raw = input.value.trim();
    const q = field === 'name' ? fold(raw) : raw.replace(/^RO/i, '').replace(/\s/g, '');
    if (q.length < 2 || (field === 'vat' && !/^\d+$/.test(q))) { api().hideSuggest(); return; }
    _timer = setTimeout(async () => {
        let list;
        try { list = await loadClients(); } catch (_) { return; }
        if (input.value.trim() !== raw) return;
        const hits = list
            .filter(c => (field === 'name' ? fold(c.name).includes(q) : cuiShown(c).replace(/^RO/i, '').startsWith(q)))
            .sort((a, b) => b.invoices.length - a.invoices.length || (a.name || '').localeCompare(b.name || '', 'ro'))
            .slice(0, 8);
        if (!hits.length) { api().hideSuggest(); return; }
        api().showSuggest(input, hits.map(c => ({
            id: c.key, name: c.name,
            meta: [cuiShown(c) || 'fără CUI', c.city].filter(Boolean).join(' · '),
            priceText: facturi(c.invoices.length), note: '',
            client: c,
        })), it => fillCustomer(it.client), { label: 'Clienți din adresar', head: 'Din adresar · ↑↓ Enter' });
    }, 150);
}

export function initClientSuggest() {
    document.addEventListener('input', onType);
    document.addEventListener('focusout', e => {
        const t = e.target;
        // întârziere: clicul pe o sugestie ajunge înainte; nu închide dacă s-a revenit între timp în câmp
        if (t.name === 'customerName' || t.name === 'customerVAT') setTimeout(() => { if (document.activeElement !== t) api().hideSuggest(); }, 200);
    });
}

// ---------------------------------------------------------------------------
// Pagina Clienți
// ---------------------------------------------------------------------------

let _list = null;    // secțiunea Clienți
let _card = null;    // secțiunea fișa clientului
let _rows = [];
let _cur = null;     // clientul din fișă (null = client nou)
let _nav = {};       // { openClient(key), openInvoice(id), newInvoiceFor(client) }

function renderList() {
    const q = fold(_list.querySelector('#cli-q').value);
    const rows = _rows
        .filter(c => !q || fold(`${c.name} ${cuiShown(c)} ${c.city}`).includes(q))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ro'));
    _list.querySelector('#cli-sum').textContent = `${rows.length} ${rows.length === 1 ? 'client' : 'clienți'}`;
    _list.querySelector('#cli-body').innerHTML = rows.map(c => {
        const last = c.invoices[0];
        return `<tr class="list-row cli-row" data-key="${esc(c.key)}" tabindex="0">
<td class="cli-name">${esc(c.name) || '—'}</td><td class="list-cui mono">${esc(cuiShown(c)) || '—'}</td>
<td class="cli-city">${esc(c.city)}</td><td class="cli-count mono">${c.invoices.length}<span class="cli-count-word"> ${c.invoices.length === 1 ? 'factură' : 'facturi'}</span></td>
<td class="list-total mono">${money(c.invoices)}</td>
<td class="cli-last mono">${last ? `${esc(last.number)} · ${roIso(last.issueDate)}` : '—'}</td></tr>`;
    }).join('');
    const empty = _list.querySelector('#cli-empty');
    empty.hidden = rows.length > 0;
    empty.textContent = _rows.length ? 'Niciun client pentru căutarea aleasă.' : 'Niciun client încă. Clienții apar aici după „Salvează” sau „Generează XML”.';
    _list.querySelector('.adr-table').hidden = rows.length === 0;
}

export async function refreshClients() {
    if (!_list || (_list.hidden && _card.hidden)) return;
    try { _rows = await loadClients(); } catch (e) { _rows = []; console.warn('[clienți]', e); }
    if (!_list.hidden) renderList();
    if (!_card.hidden && _cur) { const c = _rows.find(r => r.key === _cur.key); if (c) renderCard(c); }
}

function buildList() {
    const sec = document.createElement('section');
    sec.id = 'app-clients';
    sec.className = 'app-list';
    sec.hidden = true;
    sec.setAttribute('aria-labelledby', 'app-clients-title');
    sec.innerHTML = `
<h2 class="sr-only" id="app-clients-title">Clienți</h2>
<div class="list-bar">
    <input type="search" id="cli-q" class="form-input" placeholder="Caută nume, CUI sau oraș…" aria-label="Caută nume, CUI sau oraș">
    <span class="list-sum" id="cli-sum"></span>
    <button type="button" class="button button-small" id="btnClientNew">Client nou</button>
</div>
<table class="adr-table cli-table">
    <thead><tr><th scope="col">Client</th><th scope="col">CUI</th><th scope="col">Localitate</th><th scope="col">Facturi</th><th scope="col" class="list-total">Total facturat</th><th scope="col">Ultima factură</th></tr></thead>
    <tbody id="cli-body"></tbody>
</table>
<p class="list-empty" id="cli-empty" hidden></p>`;
    sec.querySelector('#cli-q').addEventListener('input', renderList);
    sec.querySelector('#btnClientNew').onclick = () => _nav.openClient(null);
    const body = sec.querySelector('#cli-body');
    body.addEventListener('click', e => { const tr = e.target.closest('.cli-row'); if (tr) _nav.openClient(tr.dataset.key); });
    body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('cli-row')) _nav.openClient(e.target.dataset.key); });
    return sec;
}

// ---------------------------------------------------------------------------
// Fișa clientului: date editabile, facturile lui, „Factură nouă pentru client”
// ---------------------------------------------------------------------------

const LABELS = { Name: 'Nume', VAT: 'Cod TVA', CompanyId: 'Nr. înregistrare', Address: 'Adresă', Country: 'Țară', CountrySubentity: 'Județ', City: 'Oraș', Phone: 'Telefon', ContactName: 'Persoană contact', Email: 'Email' };

/** Țară și Județ: aceleași opțiuni ca în editor (selecturile clientului din formular). */
function fillSelects() {
    for (const f of ['Country', 'CountrySubentity']) {
        const el = _card.querySelector(`#cli-f-${f}`);
        const src = document.querySelector(`select[name="customer${f}"]`);
        if (src) el.innerHTML = (f === 'CountrySubentity' ? '<option value=""></option>' : '') + src.innerHTML;
        [...el.options].forEach(o => { o.selected = false; o.removeAttribute('selected'); });
    }
}

/** Județul are sens doar pentru România (ca în editor). */
function syncCounty() {
    const ro = _card.querySelector('#cli-f-Country').value === 'RO';
    _card.querySelector('#cli-f-CountrySubentity').closest('.form-group').hidden = !ro;
}

function renderCard(c) {
    _cur = c;
    const isNew = !c.key;
    _card.querySelector('#cli-card-title').textContent = isNew ? 'Client nou' : (c.name || '—');
    _card.querySelector('#cli-card-since').textContent = c.firstSeen ? `din ${roIso(c.firstSeen)}` : '';
    fillSelects();
    CUSTOMER_FIELDS.forEach((f, k) => {
        const el = _card.querySelector(`#cli-f-${f}`);
        const v = c[clientKeys[k]] || (f === 'Country' ? 'RO' : '');
        // cod care nu e în listă (factură veche, subdiviziune străină): îl adăugăm, ca să nu se piardă la salvare
        if (el.tagName === 'SELECT' && v && ![...el.options].some(o => o.value === v)) el.add(new Option(v, v));
        el.value = v;
    });
    syncCounty();
    _card.querySelector('#btnClientInvoice').hidden = isNew;
    const inv = c.invoices || [];
    const box = _card.querySelector('#cli-invoices');
    box.hidden = isNew;
    _card.querySelector('#cli-inv-sum').innerHTML = `${facturi(inv.length)} · total <b class="mono">${money(inv)}</b>${inv.length && money(inv).match(/^[-\d.,]+$/) ? ' RON' : ''}` +
        (inv[0] ? ` <span class="cli-inv-last">ultima: ${roIso(inv[0].issueDate)}</span>` : '');
    _card.querySelector('#cli-inv-body').innerHTML = inv.map(i => `<tr class="list-row cli-inv-row" data-id="${esc(i.id)}" tabindex="0">
<td class="list-num mono">${esc(i.number)}</td><td class="list-date mono">${roIso(i.issueDate)}</td>
<td class="list-total mono${isStorno(i) ? ' is-neg' : ''}">${money([i])}</td>
<td class="list-type">${isStorno(i) ? '<span class="list-chip is-storno">Storno</span>' : 'Factură'}</td></tr>`).join('');
    _card.querySelector('.cli-inv-table').hidden = !inv.length;
}

/** Datele din fișă, ca înregistrare de client. */
function cardData() {
    const out = {};
    CUSTOMER_FIELDS.forEach((f, k) => { out[clientKeys[k]] = _card.querySelector(`#cli-f-${f}`).value.trim(); });
    if (out.country !== 'RO') out.countrySubentity = '';
    return out;
}

async function saveCard() {
    const data = cardData();
    if (!data.name) { toast('Completați numele clientului.', 'warning'); _card.querySelector('#cli-f-Name').focus(); return; }
    // ponytail: cheia rămâne cea de la prima salvare (CUI-ul schimbat în fișă nu mută facturile vechi)
    const key = _cur?.key || customerKeyOf(data.vat, data.name);
    const saved = await tx(['clients'], 'readwrite', async s => {
        const cur = await req(s.clients.get(key));
        if (!_cur?.key && cur) return null; // client nou cu un CUI deja în adresar
        const rec = { firstSeen: '', lastInvoice: '', count: 0, ...(cur || {}), ...data, key, updatedAt: new Date().toISOString() };
        await req(s.clients.put(rec));
        return rec;
    });
    if (!saved) { toast('Clientul există deja în adresar.', 'warning', 'Îl găsiți în lista Clienți.'); return; }
    broadcast('clients');
    toast(`Clientul ${saved.name} a fost salvat.`, 'success', 'Schimbările merg pe facturile viitoare.');
    _rows = await loadClients();
    _nav.openClient(key);
}

function buildCard() {
    const sec = document.createElement('section');
    sec.id = 'app-client';
    sec.className = 'app-list cli-card';
    sec.hidden = true;
    sec.setAttribute('aria-labelledby', 'cli-card-title');
    const fields = CUSTOMER_FIELDS.map(f => `<div class="form-group${['Address', 'Name'].includes(f) ? ' cli-wide' : ''}">
        <label class="form-label" for="cli-f-${f}">${LABELS[f]}</label>
        ${['Country', 'CountrySubentity'].includes(f) ? `<select class="form-input" id="cli-f-${f}"></select>`
        : `<input type="${f === 'Email' ? 'email' : f === 'Phone' ? 'tel' : 'text'}" class="form-input${['VAT', 'CompanyId', 'Phone'].includes(f) ? ' mono' : ''}" id="cli-f-${f}" autocomplete="off">`}</div>`).join('');
    sec.innerHTML = `
<div class="cli-card__head">
    <h2 class="cli-card__title" id="cli-card-title"></h2>
    <span class="cli-card__since" id="cli-card-since"></span>
</div>
<div class="cli-card__grid">
    <div class="cli-card__form form-section">
        <div class="compact-grid">${fields}</div>
        <div class="cli-card__actions">
            <button type="button" class="button button-secondary" id="btnClientInvoice">Factură nouă pentru client</button>
            <button type="button" class="button" id="btnClientSave">Salvează</button>
        </div>
        <p class="cli-card__note">Schimbările merg pe facturile viitoare; cele emise rămân cum au fost.</p>
    </div>
    <div class="cli-card__inv" id="cli-invoices">
        <p class="cli-inv-sum" id="cli-inv-sum"></p>
        <table class="adr-table cli-inv-table">
            <thead><tr><th scope="col">Număr</th><th scope="col">Data</th><th scope="col" class="list-total">Total</th><th scope="col">Tip</th></tr></thead>
            <tbody id="cli-inv-body"></tbody>
        </table>
    </div>
</div>`;
    sec.querySelector('#btnClientSave').onclick = saveCard;
    sec.querySelector('#cli-f-Country').addEventListener('change', syncCounty);
    sec.querySelector('#btnClientInvoice').onclick = () => _cur && _nav.newInvoiceFor({ ..._cur, ...cardData() });
    const body = sec.querySelector('#cli-inv-body');
    body.addEventListener('click', e => { const tr = e.target.closest('.cli-inv-row'); if (tr) _nav.openInvoice(tr.dataset.id); });
    body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('cli-inv-row')) _nav.openInvoice(e.target.dataset.id); });
    return sec;
}

// ---------------------------------------------------------------------------
// Pornire și afișare (index.js le schimbă între ele)
// ---------------------------------------------------------------------------

export function initClients(nav) {
    _nav = nav;
    _list = buildList();
    _card = buildCard();
    const anchor = document.getElementById('app-list') || document.getElementById('app-bands') || document.getElementById('app-crumb');
    anchor.after(_list, _card);
    initClientSuggest();
}

export async function showClients() {
    _card.hidden = true;
    _list.hidden = false;
    await refreshClients();
}

/** Fișa clientului `key` (null = client nou, fișă goală). Întoarce numele, pentru breadcrumb. */
export async function showClient(key) {
    _list.hidden = true;
    _card.hidden = false;
    if (key) {
        _rows = await loadClients();
        const c = _rows.find(r => r.key === key);
        if (c) { renderCard(c); return c.name; }
    }
    renderCard({ key: '', country: 'RO', invoices: [] });
    _card.querySelector('#cli-f-Name').focus();
    return 'Client nou';
}

export function hideClients() {
    if (_list) _list.hidden = true;
    if (_card) _card.hidden = true;
}
