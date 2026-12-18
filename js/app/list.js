// js/app/list.js — pagina Facturi (E2): lista facturilor din memorie, căutare, perioadă, client,
// meniul ⋯ (Deschide, Duplică, Stornează, Descarcă XML, Șterge). Desktop: tabel; telefon: 2 linii × 3 coloane (CSS).
// E4: scadența, soldul, ✓ SPV, filtrele de stare; în ⋯ „Încasare” și „SPV” (payments.js).
//
// Lista citește tot cu getAll() și filtrează în memorie.
// ponytail: sub ~5.000 de facturi e instant; peste, cursor pe indexul issueDate.

import { tx, req, getAll, broadcast, tomb, untomb } from './db.js?v=0.9-beta-72';
import { readDraft, applyDraft, pauseDraft } from './draft.js?v=0.9-beta-72';
import { removeBand, esc } from './ui.js?v=0.9-beta-70';
import { Big, format2 } from '../numeric.js?v=0.9-beta-70';
import { payStates, isStorno, toggleSpv, openPay } from './payments.js?v=0.9-beta-72';
import { repLabel, openRepeatFor } from './recurring.js?v=0.9-beta-72';
import { resolveConflict } from './sync.js?v=0.9-beta-72';

const api = () => window.efacturaApi;
const toast = (...a) => window.showToast?.(...a);
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const roIso = (s) => (s ? s.split('-').reverse().join('.') : '');
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const LUNI = ['Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie', 'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie'];

let _root = null;
let _onShowEditor = () => {};
let _rows = [];     // facturile din memorie
let _draft = null;  // ciorna (rândul de sus)
let _pays = [];     // încasările (E4)
let _states = new Map(); // id → { sold, due, overdue, storno }
let _state = 'all'; // filtrul de stare: all | unpaid | overdue | nospv

// ---------------------------------------------------------------------------
// Perioada: [de la, până la] ca șiruri yyyy-mm-dd (inclusiv), sau null = tot
// ---------------------------------------------------------------------------

export function periodRange(p, now = new Date(), from = '', to = '') {
    const y = now.getFullYear(), m = now.getMonth();
    const span = (a, b) => [iso(a), iso(b)];
    switch (p) {
        case '3m': return span(new Date(y, m - 2, 1), new Date(y, m + 1, 0));
        case 'month': return span(new Date(y, m, 1), new Date(y, m + 1, 0));
        case 'prev': return span(new Date(y, m - 1, 1), new Date(y, m, 0));
        case 'quarter': { const q = m - (m % 3); return span(new Date(y, q, 1), new Date(y, q + 3, 0)); }
        case 'year': return span(new Date(y, 0, 1), new Date(y, 11, 31));
        case 'range': return [from || '0000-00-00', to || '9999-12-31'];
        default: return null;
    }
}

function filters() {
    const q = _root.querySelector('#list-q').value;
    const p = _root.querySelector('#list-period').value;
    return {
        q: fold(q.trim()),
        range: periodRange(p, new Date(), _root.querySelector('#list-from').value, _root.querySelector('#list-to').value),
        client: _root.querySelector('#list-client').value,
    };
}

function matches(inv, f) {
    if (f.range && !(inv.issueDate >= f.range[0] && inv.issueDate <= f.range[1])) return false;
    if (f.client && inv.customerKey !== f.client) return false;
    if (f.q && !fold(`${inv.number} ${inv.customerName} ${inv.customerCui}`).includes(f.q)) return false;
    const st = _states.get(inv.id);
    if (_state === 'unpaid' && !st?.sold?.gt(0)) return false;
    if (_state === 'overdue' && !st?.overdue) return false;
    if (_state === 'nospv' && inv.anaf?.sent) return false;
    return true;
}

/** Totalul pe monede (Big), ex. „5.271,30 RON + 100,00 EUR”. */
function sumText(list, val = (i) => new Big(i.totals?.payable || '0')) {
    const by = new Map();
    for (const i of list) by.set(i.currency || 'RON', (by.get(i.currency || 'RON') || new Big(0)).plus(val(i)));
    if (!by.size) return `<b class="mono">0,00</b> RON`;
    return [...by].map(([c, v]) => `<b class="mono">${format2(v)}</b> ${esc(c)}`).join(' + ');
}

const money = (v) => { try { return format2(new Big(v || '0')); } catch (_) { return esc(v); } };
const plural = (n) => (n === 1 ? '1 factură' : `${n} facturi`);

// ---------------------------------------------------------------------------
// Afișare
// ---------------------------------------------------------------------------

function render() {
    if (!_root) return;
    const f = filters();
    const list = _rows.filter(i => matches(i, f)).sort((a, b) =>
        (b.issueDate || '').localeCompare(a.issueDate || '') || (b.number || '').localeCompare(a.number || '', 'ro', { numeric: true }));
    _root.querySelector('#list-from-wrap').hidden = _root.querySelector('#list-period').value !== 'range';
    _root.querySelector('#list-sum').innerHTML = `${plural(list.length)} · total ${sumText(list)}`;
    _root.querySelector('#list-sold').innerHTML = ` · sold ${sumText(list.filter(i => _states.get(i.id)?.sold), i => _states.get(i.id).sold)}`;
    _root.querySelectorAll('.list-pill').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.state === _state)));

    const body = _root.querySelector('#list-body');
    const rows = [];
    if (_draft && !f.q && !f.client && _state === 'all') {
        rows.push(`<tr class="list-row is-draft" data-draft="1" tabindex="0">
<td class="list-num mono">${esc(_draft.number) || '—'}</td><td class="list-date mono">${esc(_draft.at ? roIso(_draft.at.slice(0, 10)) : '')}</td><td class="list-due mono"></td>
<td class="list-client">${esc(_draft.customerName) || '—'}</td><td class="list-type"><span class="list-chip">Ciornă nesalvată</span></td>
<td class="list-total mono">${_draft.total ? money(_draft.total) : ''}</td><td class="list-sold mono"></td><td class="list-spv"></td><td class="list-act"></td></tr>`);
    }
    for (const i of list) {
        const storno = isStorno(i);
        const p = _states.get(i.id) || {};
        const cur = i.currency && i.currency !== 'RON' ? ' ' + esc(i.currency) : '';
        const chips = (storno ? `<span class="list-chip is-storno">Storno${i.billingRef ? ' · ' + esc(i.billingRef) : ''}</span>` : '') +
            (i.errors ? ' <span class="list-chip is-err">Cu erori</span>' : '') + (i.xmlGenerated === false ? ' <span class="list-chip is-noxml">Fără XML</span>' : '') +
            // sincronizare: schimbată și pe alt dispozitiv; clic = ⋯ cu cele două variante
            (i.conflict ? ` <button type="button" class="list-chip is-conflict" title="Schimbată și pe ${esc(i.conflict.from)}">Conflict</button>` : '');
        const soldCls = !p.sold ? '' : p.overdue ? ' is-over' : p.sold.eq(0) ? ' is-zero' : '';
        rows.push(`<tr class="list-row" data-id="${esc(i.id)}" tabindex="0">
<td class="list-num mono">${esc(i.number)}</td><td class="list-date mono">${roIso(i.issueDate)}</td><td class="list-due mono">${roIso(p.due)}</td>
<td class="list-client">${esc(i.customerName) || '—'}</td><td class="list-type">${chips.trim()}</td>
<td class="list-total mono${storno ? ' is-neg' : ''}">${money(i.totals?.payable)}${cur}</td>
<td class="list-sold mono${soldCls}">${p.sold ? format2(p.sold) : ''}</td>
<td class="list-spv">${i.anaf?.sent ? '<span class="spv-on" title="Trimisă în SPV" aria-label="Trimisă în SPV">✓</span>' : '<span class="spv-off" title="Netrimisă în SPV" aria-label="Netrimisă în SPV">—</span>'}</td>
<td class="list-act"><button type="button" class="list-more" aria-label="Mai multe: ${esc(i.number)}" aria-haspopup="menu">⋯</button></td></tr>`);
    }
    body.innerHTML = rows.join('');
    const empty = _root.querySelector('#list-empty');
    empty.hidden = rows.length > 0;
    empty.textContent = _rows.length
        ? 'Nicio factură în perioada sau căutarea aleasă.'
        : 'Nicio factură în memorie încă. Facturile apar aici după „Salvează” sau „Generează XML”.';
    _root.querySelector('.list-table').hidden = rows.length === 0;
    _root.querySelector('.list-pills').hidden = _rows.length === 0;
}

function fillClients() {
    const sel = _root.querySelector('#list-client');
    const cur = sel.value;
    const by = new Map();
    for (const i of _rows) if (!by.has(i.customerKey)) by.set(i.customerKey, i.customerName || i.customerKey);
    sel.innerHTML = '<option value="">Toți clienții</option>' +
        [...by].sort((a, b) => a[1].localeCompare(b[1], 'ro')).map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
    sel.value = by.has(cur) ? cur : '';
}

/** Recitește din memorie și redesenează (după salvare, restaurare, alt tab). */
export async function refreshList() {
    if (!_root || _root.hidden) return;
    try {
        [_rows, _draft, _pays] = await Promise.all([getAll('invoices'), readDraft(), getAll('payments')]);
    } catch (e) {
        _rows = []; _draft = null; _pays = [];
        console.warn('[listă]', e);
    }
    _states = payStates(_rows, _pays);
    fillClients();
    render();
    if (_menuId) fillStateItems(_menuId);
}

// ---------------------------------------------------------------------------
// Acțiuni
// ---------------------------------------------------------------------------

/** Factura din editor are modificări nesalvate: întreabă înainte de a o înlocui. */
export function okToReplace() {
    if (!api().isUnsaved?.()) return true;
    return window.confirm('Factura din editor are modificări nesalvate. Le pierzi și deschizi alta?');
}

async function byId(id) {
    return tx(['invoices'], 'readonly', s => req(s.invoices.get(id)));
}

export async function openInvoice(id, asSaved = true, force = false) {
    const inv = await byId(id);
    if (!inv || (!force && !okToReplace())) return null;
    removeBand('draft');
    pauseDraft(false);
    api().parseXML(inv.xml);
    // „Prețuri cu TVA inclus”: comutatorul pornit, prețurile cum au fost tastate
    if (Array.isArray(inv.inclRaw)) api().restoreInclVatRaw(inv.inclRaw);
    else if (inv.inclVat) api().setPricesInclVat(true); // salvate înainte de beta-58: recalculate din prețul fără TVA
    _onShowEditor(asSaved);
    return inv;
}

async function duplicate(id) {
    const inv = await openInvoice(id, false);
    if (!inv) return;
    // factură nouă cu clientul și articolele ei: număr următor, data de azi, fără referințe
    window.generateNewInvoice({ keep: true });
}

/** Stornează: storno cu numărul următor din serie și data de azi (altfel „Salvează XML” ar înlocui în memorie
 *  factura stornată, care are același număr); referința rămâne la factura stornată. */
async function storno(id) {
    const inv = await openInvoice(id, false);
    if (!inv) return;
    const set = (n, v) => { const el = document.querySelector(`[name="${n}"]`); if (el) el.value = v; };
    const today = new Date();
    set('billingRefId', inv.number);
    set('billingRefDate', roIso(inv.issueDate));
    set('invoiceNumber', api().nextInvoiceNumber());
    set('issueDate', `${pad(today.getDate())}.${pad(today.getMonth() + 1)}.${today.getFullYear()}`);
    api().handleStorno(); // neagă cantitățile și recalculează tot (totaluri, erori BR)
}

async function downloadXml(id) {
    const inv = await byId(id);
    if (!inv) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([inv.xml], { type: 'application/xml' }));
    a.download = `factura_${inv.number}.xml`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function remove(id) {
    const inv = await byId(id);
    if (!inv) return;
    if (!window.confirm(`Ștergi factura ${inv.number} din memorie? Fișierele XML descărcate rămân.`)) return;
    const pays = await tx(['invoices', 'payments', 'meta'], 'readwrite', async s => {
        const p = await req(s.payments.index('invoiceId').getAll(id));
        for (const x of p) { await req(s.payments.delete(x.id)); await tomb(s, 'payments', x.id); }
        await req(s.invoices.delete(id));
        await tomb(s, 'invoices', id);
        return p;
    });
    broadcast('invoices');
    await refreshList();
    toast(`Factura ${inv.number} a fost ștearsă din memorie.`, 'info', '', {
        label: 'Anulează',
        onClick: async () => {
            await tx(['invoices', 'payments', 'meta'], 'readwrite', async s => {
                await req(s.invoices.put(inv));
                await untomb(s, inv.id);
                for (const x of pays) { await req(s.payments.put(x)); await untomb(s, x.id); }
            });
            broadcast('invoices');
            await refreshList();
        },
    });
}

async function openDraft() {
    const d = await readDraft();
    if (!d || !okToReplace()) return;
    removeBand('draft');
    pauseDraft(false);
    applyDraft(d);
    _onShowEditor();
}

// ---------------------------------------------------------------------------
// Meniul ⋯ (pe telefon se deschide de jos)
// ---------------------------------------------------------------------------

const ACTIONS = [
    ['open', 'Deschide', openInvoice],
    ['dup', 'Duplică', duplicate],
    ['storno', 'Stornează', storno],
    ['xml', 'Descarcă XML', downloadXml],
    ['del', 'Șterge…', remove],
];

let _menuId = null;

function closeRowMenu() {
    _menuId = null;
    document.getElementById('list-menu')?.remove();
    document.getElementById('list-menu-backdrop')?.remove();
}

/** E4: în ⋯, primele două rânduri arată starea în dreapta: „Încasare  900,00 ›” și „SPV  Trimisă”. */
function fillStateItems(id) {
    const m = document.getElementById('list-menu');
    const inv = _rows.find(i => i.id === id);
    if (!m || !inv) return;
    const p = _states.get(id) || {};
    const pay = m.querySelector('[data-act="pay"]');
    if (pay) pay.querySelector('.list-menu__val').textContent = `${p.sold ? format2(p.sold) : ''} ›`;
    const spv = m.querySelector('[data-act="spv"] .list-menu__val');
    spv.textContent = inv.anaf?.sent ? 'Trimisă' : 'Netrimisă';
    spv.classList.toggle('is-on', !!inv.anaf?.sent);
    const rep = m.querySelector('[data-act="rep"] .list-menu__val');
    if (rep) rep.textContent = `${repLabel(inv.recurring)} ›`;
}

function openRowMenu(btn, id) {
    closeRowMenu();
    const m = document.createElement('div');
    m.id = 'list-menu';
    m.className = 'list-menu';
    m.setAttribute('role', 'menu');
    _menuId = id;
    const inv = _rows.find(i => i.id === id);
    if (inv?.conflict) {
        // conflict de sincronizare: întâi alegerea variantei (totalul fiecăreia în dreapta)
        const pick = (take) => async () => { closeRowMenu(); await resolveConflict(id, take); await refreshList(); toast(`Factura ${inv.number}: ${take ? `varianta de pe ${inv.conflict.from}` : 'varianta de aici'} rămâne.`, 'success'); };
        for (const [key, label, val, fn] of [['keep', 'Păstrează varianta de aici', inv.totals?.payable, pick(false)], ['take', `Ia varianta de pe ${inv.conflict.from}`, inv.conflict.totals?.payable, pick(true)]]) {
            const b = document.createElement('button');
            b.type = 'button';
            b.setAttribute('role', 'menuitem');
            b.className = 'list-menu__item list-menu__state is-conflict';
            b.dataset.act = key;
            b.innerHTML = `<span>${esc(label)}</span><span class="list-menu__val mono">${money(val)}</span>`;
            b.onclick = fn;
            m.append(b);
        }
    }
    const state = [['spv', 'SPV', async () => { await toggleSpv(id); await refreshList(); }]];
    if (inv && !isStorno(inv)) {
        state.unshift(['pay', 'Încasare', () => { closeRowMenu(); openPay(id, refreshList); }]);
        state.push(['rep', 'Repetă', () => { closeRowMenu(); openRepeatFor(id, refreshList); }]); // E5
    }
    for (const [key, label, fn] of state) {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.className = 'list-menu__item list-menu__state';
        b.dataset.act = key;
        b.innerHTML = `<span>${label}</span><span class="list-menu__val mono"></span>`;
        b.onclick = fn;
        m.append(b);
    }
    for (const [key, label, fn] of ACTIONS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.className = 'list-menu__item' + (key === 'del' ? ' is-danger' : key === 'open' ? ' is-first' : '');
        b.dataset.act = key;
        b.textContent = label;
        b.onclick = () => { closeRowMenu(); fn(id); };
        m.append(b);
    }
    const bd = document.createElement('div');
    bd.id = 'list-menu-backdrop';
    bd.className = 'list-menu-backdrop';
    bd.onclick = closeRowMenu;
    document.body.append(bd, m);
    fillStateItems(id);
    const r = btn.getBoundingClientRect();
    m.style.top = `${r.bottom + window.scrollY + 4}px`;
    m.style.left = `${Math.max(8, r.right + window.scrollX - m.offsetWidth)}px`;
    m.querySelector('button').focus();
}

// ---------------------------------------------------------------------------
// Construire
// ---------------------------------------------------------------------------

function build() {
    const now = new Date();
    const sec = document.createElement('section');
    sec.id = 'app-list';
    sec.className = 'app-list';
    sec.hidden = true;
    sec.setAttribute('aria-labelledby', 'app-list-title');
    sec.innerHTML = `
<h2 class="sr-only" id="app-list-title">Facturi</h2>
<div class="list-bar">
    <input type="search" id="list-q" class="form-input" placeholder="Caută număr, client sau CUI…" aria-label="Caută număr, client sau CUI">
    <select id="list-period" class="form-input" aria-label="Perioadă">
        <option value="3m">Ultimele 3 luni</option>
        <option value="month">${LUNI[now.getMonth()]} ${now.getFullYear()}</option>
        <option value="prev">Luna trecută</option>
        <option value="quarter">Trimestrul acesta</option>
        <option value="year">Anul ${now.getFullYear()}</option>
        <option value="all">Tot</option>
        <option value="range">Interval…</option>
    </select>
    <span id="list-from-wrap" class="list-range" hidden>
        <input type="date" id="list-from" class="form-input" aria-label="De la">
        <input type="date" id="list-to" class="form-input" aria-label="Până la">
    </span>
    <select id="list-client" class="form-input" aria-label="Client"><option value="">Toți clienții</option></select>
    <span class="list-sums"><span class="list-sum" id="list-sum"></span><span class="list-sum" id="list-sold"></span></span>
</div>
<div class="list-pills" role="group" aria-label="Stare">
    <button type="button" class="list-pill" data-state="all">Toate</button>
    <button type="button" class="list-pill" data-state="unpaid">Neîncasate</button>
    <button type="button" class="list-pill" data-state="overdue">Restante</button>
    <button type="button" class="list-pill" data-state="nospv">Netrimise SPV</button>
</div>
<table class="list-table">
    <thead><tr class="list-dhead"><th scope="col">Număr</th><th scope="col">Data</th><th scope="col">Scadența</th><th scope="col">Client</th><th scope="col"><span class="sr-only">Tip</span></th><th scope="col" class="list-total">Valoare</th><th scope="col" class="list-sold">Sold</th><th scope="col" class="list-spv">SPV</th><th scope="col"><span class="sr-only">Acțiuni</span></th></tr>
    <tr class="list-mhead" aria-hidden="true"><th class="mh-client">Client</th><th class="mh-date">Data</th><th class="mh-total">Valoare</th><th class="mh-num">Număr · SPV</th><th class="mh-due">Scadența</th><th class="mh-sold">Sold</th></tr></thead>
    <tbody id="list-body"></tbody>
</table>
<p class="list-empty" id="list-empty" hidden></p>`;
    // sub benzi (ui.js le pune imediat după antet, deci rămân deasupra listei și când apar mai târziu)
    (document.getElementById('app-bands') || document.getElementById('app-crumb') || document.querySelector('.container > .header')).after(sec);

    ['#list-q', '#list-from', '#list-to'].forEach(s => sec.querySelector(s).addEventListener('input', render));
    ['#list-period', '#list-client'].forEach(s => sec.querySelector(s).addEventListener('change', render));
    sec.querySelector('.list-pills').addEventListener('click', (e) => {
        const b = e.target.closest('.list-pill');
        if (b) { _state = b.dataset.state; render(); }
    });
    const body = sec.querySelector('#list-body');
    body.addEventListener('click', (e) => {
        const tr = e.target.closest('.list-row');
        if (!tr) return;
        const more = e.target.closest('.list-more') || e.target.closest('.is-conflict');
        if (more) { e.stopPropagation(); openRowMenu(more, tr.dataset.id); return; }
        tr.dataset.draft ? openDraft() : openInvoice(tr.dataset.id);
    });
    body.addEventListener('keydown', (e) => {
        const tr = e.target.closest?.('.list-row');
        if (e.key === 'Enter' && e.target === tr) tr.dataset.draft ? openDraft() : openInvoice(tr.dataset.id);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeRowMenu(); });
    return sec;
}

/** Pagina Facturi: `onShowEditor` = întoarcerea la editor (după Deschide, Duplică etc.). */
export function initList(onShowEditor) {
    _onShowEditor = onShowEditor;
    _root = build();
}

export async function showList() {
    _root.hidden = false;
    await refreshList();
}

export function hideList() {
    closeRowMenu();
    if (_root) _root.hidden = true;
}

