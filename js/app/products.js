// js/app/products.js — produsele (E3): sugestiile de la Denumire cu prețul propus și pagina Produse.
// O singură listă: catalogul („Salvează în catalog”) + produsele din facturi (`fromInvoices`, fără preț de catalog).
// Istoricul prețului se calculează din `invoices.lines`.

import { tx, req, getAll, uuid, broadcast } from './db.js?v=0.9-beta-76';
import { prodKey, fold, priceHistory, proposedPrice, formCustomerKey } from './adresar.js?v=0.9-beta-76';
import { esc } from './ui.js?v=0.9-beta-70';
import { Big, formatDp, parseStrict } from '../numeric.js?v=0.9-beta-70';

const toast = (...a) => window.showToast?.(...a);
const roIso = (s) => (s ? s.split('-').reverse().join('.') : '');
const price = (v) => { try { return formatDp(new Big(v), [2, 6]); } catch (_) { return esc(v); } };
const hasCatalogPrice = (p) => { try { return !!p.price && !new Big(p.price).eq(0); } catch (_) { return false; } };
const UNITS = { EA: 'Bucată', H87: 'Bucată', C62: 'Bucată', HUR: 'Oră', KGM: 'Kg', MTR: 'Metru', LTR: 'Litru', MON: 'Lună', DAY: 'Zi', SET: 'Set', KMT: 'Km' };
const unitName = (u) => UNITS[u] || u || '';
const rate = (r) => { try { return new Big(r || '0').toString(); } catch (_) { return r; } };
const ori = (n) => (n === 1 ? 'folosit o dată' : `folosit de ${n} ori`);

// ---------------------------------------------------------------------------
// Sugestii la Denumire (script.js le cere prin window.efacturaApp.suggestProducts)
// ---------------------------------------------------------------------------

/** Produsele care încep cu `prefix`, cu prețul propus (decizia 3) ca `price`, gata pentru _applyCatalogItem. */
export async function suggestProducts(prefix, limit = 8) {
    const q = fold(prefix);
    const [prods, invs] = await Promise.all([getAll('products'), getAll('invoices')]);
    const ck = formCustomerKey();
    return prods
        .filter(p => fold(p.name).startsWith(q))
        .sort((a, b) => (b.useCount || 0) - (a.useCount || 0) || (a.name || '').localeCompare(b.name || '', 'ro'))
        .slice(0, limit)
        .map(p => {
            const pp = proposedPrice(p, priceHistory(invs, prodKey(p)), ck);
            const note = !pp ? '' : pp.source === 'client' ? `ultimul la ${pp.customerName}` : pp.source === 'catalog' ? 'catalog' : 'ultimul preț';
            return {
                ...p, price: pp?.price || p.price, proposed: true,
                meta: [unitName(p.unit), `TVA ${rate(p.vatRate)}%`, p.useCount ? ori(p.useCount) : 'catalog'].join(' · '),
                priceText: pp ? price(pp.price) : '', note,
            };
        });
}

// ---------------------------------------------------------------------------
// Pagina Produse: tabel (pe telefon carduri); clic deschide fișa produsului (ca la Clienți)
// ---------------------------------------------------------------------------

let _sec = null;     // lista
let _card = null;    // fișa produsului
let _rows = [];
let _invs = [];
let _cur = null;     // produsul din fișă (null = produs nou)
let _nav = {};       // { openProduct(id) }

const facturi = (n) => (n === 1 ? '1 factură' : `${n} facturi`);
/** Numărul de facturi pe care apare produsul (nu de rânduri). */
const invCount = (h) => new Set(h.map(x => x.number)).size;
const catalogText = (p) => (hasCatalogPrice(p) ? `catalog ${price(p.price)}` : 'fără preț în catalog');

function render() {
    const q = fold(_sec.querySelector('#prod-q').value);
    const rows = _rows.filter(p => !q || fold(`${p.name} ${p.sellerItemID || ''}`).includes(q))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ro'));
    _sec.querySelector('#prod-sum').textContent = `${rows.length} ${rows.length === 1 ? 'produs' : 'produse'}`;
    _sec.querySelector('#prod-body').innerHTML = rows.map(p => {
        const h = priceHistory(_invs, prodKey(p));
        return `<tr class="list-row prod-row" data-id="${esc(p.id)}" tabindex="0">
<td class="prod-name">${esc(p.name)}</td>
<td class="prod-meta">${esc(unitName(p.unit))}<span class="prod-meta-m"> · TVA ${esc(rate(p.vatRate))}% · ${facturi(invCount(h))}</span></td>
<td class="prod-vat mono">${esc(rate(p.vatRate))}%</td>
<td class="list-total prod-cat mono"><span class="prod-cat-d">${hasCatalogPrice(p) ? price(p.price) : '—'}</span><span class="prod-cat-m">${catalogText(p)}</span></td>
<td class="list-total prod-last mono">${h[0] ? price(h[0].price) : '—'}</td>
<td class="prod-used mono">${invCount(h)}</td></tr>`;
    }).join('');
    const empty = _sec.querySelector('#prod-empty');
    empty.hidden = rows.length > 0;
    empty.textContent = _rows.length ? 'Niciun produs pentru căutarea aleasă.' : 'Niciun produs încă. Produsele apar aici după „Salvează” sau „Generează XML”, sau cu „Produs nou”.';
    _sec.querySelector('.adr-table').hidden = rows.length === 0;
}

async function load() {
    try { [_rows, _invs] = await Promise.all([getAll('products'), getAll('invoices')]); } catch (e) { _rows = []; _invs = []; console.warn('[produse]', e); }
}

export async function refreshProducts() {
    if (!_sec || (_sec.hidden && _card.hidden)) return;
    await load();
    if (!_sec.hidden) render();
    if (!_card.hidden && _cur) { const p = _rows.find(r => r.id === _cur.id); if (p) renderCard(p); }
}

/** Prețul tastat (format românesc) → șir zecimal; '' = gol; null = greșit. */
function readPrice(v) {
    if (!v.trim()) return '';
    const b = parseStrict(v);
    return b == null || b.lt(0) ? null : b.toString();
}

function buildList() {
    const sec = document.createElement('section');
    sec.id = 'app-products';
    sec.className = 'app-list';
    sec.hidden = true;
    sec.setAttribute('aria-labelledby', 'app-products-title');
    sec.innerHTML = `
<h2 class="sr-only" id="app-products-title">Produse</h2>
<div class="list-bar">
    <input type="search" id="prod-q" class="form-input" placeholder="Caută produs sau cod…" aria-label="Caută produs sau cod">
    <span class="list-sum" id="prod-sum"></span>
    <button type="button" class="button button-small" id="btnProductNew">Produs nou</button>
</div>
<table class="adr-table prod-table">
    <thead><tr><th scope="col">Produs</th><th scope="col">UM</th><th scope="col" class="prod-vat">TVA</th><th scope="col" class="list-total">Preț catalog</th><th scope="col" class="list-total">Ultimul preț</th><th scope="col" class="prod-used">Facturi</th></tr></thead>
    <tbody id="prod-body"></tbody>
</table>
<p class="list-empty" id="prod-empty" hidden></p>
<p class="cli-card__note">Catalogul („Salvează în catalog”) e aceeași listă: produsele din facturi apar aici automat, fără preț în catalog până îl setați.</p>`;
    sec.querySelector('#prod-q').addEventListener('input', render);
    sec.querySelector('#btnProductNew').onclick = () => _nav.openProduct(null);
    const body = sec.querySelector('#prod-body');
    body.addEventListener('click', e => { const tr = e.target.closest('.prod-row'); if (tr) _nav.openProduct(tr.dataset.id); });
    body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('prod-row')) _nav.openProduct(e.target.dataset.id); });
    return sec;
}

// ---------------------------------------------------------------------------
// Fișa produsului: date editabile + ultimul preț la fiecare client (ce folosește prețul propus)
// ---------------------------------------------------------------------------

const VAT_RATES = ['21', '11', '0'];

function renderCard(p) {
    _cur = p;
    const isNew = !p.id;
    const h = isNew ? [] : priceHistory(_invs, prodKey(p));
    const f = (id) => _card.querySelector(id);
    f('#prod-card-title').textContent = isNew ? 'Produs nou' : p.name;
    f('#prod-card-since').textContent = isNew ? '' : facturi(invCount(h));
    f('#prod-f-name').value = p.name || '';
    // denumirea leagă produsul de facturi (când n-are cod): schimbată, istoricul s-ar rupe
    f('#prod-f-name').readOnly = !!h.length && !p.sellerItemID;
    f('#prod-f-unit').innerHTML = window.efacturaApi?.unitOptions?.(p.unit || 'EA') || `<option value="${esc(p.unit || 'EA')}">${esc(p.unit || 'EA')}</option>`;
    f('#prod-f-unit').value = p.unit || 'EA';
    const r = rate(p.vatRate || '21');
    f('#prod-f-vat').innerHTML = [...new Set([...VAT_RATES, r])].map(v => `<option value="${esc(v)}">${esc(v)}%</option>`).join('');
    f('#prod-f-vat').value = r;
    f('#prod-f-price').value = hasCatalogPrice(p) ? price(p.price) : '';
    // ultimul preț la fiecare client (istoricul e deja cel mai nou primul)
    const seen = new Set();
    const last = h.filter(x => !seen.has(x.customerKey) && seen.add(x.customerKey));
    const box = f('#prod-prices');
    box.hidden = isNew;
    f('#prod-prices-sum').textContent = last.length ? `Ultimul preț la fiecare client` : 'Nefolosit încă pe facturi.';
    f('#prod-prices-body').innerHTML = last.map(x => `<tr class="prod-price-row">
<td class="prod-price-client">${esc(x.customerName) || '—'}</td>
<td class="list-total mono">${price(x.price)}${x.currency && x.currency !== 'RON' ? ' ' + esc(x.currency) : ''}</td>
<td class="prod-price-when mono">${roIso(x.issueDate)} · ${esc(x.number)}</td></tr>`).join('');
    f('.prod-prices-table').hidden = !last.length;
}

async function saveCard() {
    const f = (id) => _card.querySelector(id).value.trim();
    const name = f('#prod-f-name');
    if (!name) { toast('Introduceți o denumire.', 'warning'); _card.querySelector('#prod-f-name').focus(); return; }
    const p = readPrice(f('#prod-f-price'));
    if (p === null) { toast('Preț greșit.', 'warning', 'Exemplu: 100,00'); return; }
    const vatRate = f('#prod-f-vat');
    const old = _cur || {};
    // cota schimbată: S pentru cote pozitive, Z pentru 0 (scutirile rămân cum erau, dacă rata nu s-a schimbat)
    const vatType = rate(old.vatRate || '') === vatRate && old.vatType ? old.vatType : (vatRate === '0' ? 'Z' : 'S');
    const key = prodKey({ name, sellerItemID: old.sellerItemID });
    const dup = (await getAll('products')).some(x => x.id !== old.id && prodKey(x) === key);
    if (dup) { toast('Produsul există deja.', 'warning', 'Îl găsiți în lista Produse.'); return; }
    // aceeași structură ca „Salvează în catalog” (catalog.js)
    const rec = { description: '', sellerItemID: '', cpvCode: '', ...old, id: old.id || uuid(), name, unit: f('#prod-f-unit') || 'EA', price: p === '' && !old.id ? '0' : p, vatType, vatRate, updatedAt: new Date().toISOString() };
    await tx(['products'], 'readwrite', s => req(s.products.put(rec)));
    broadcast('products');
    toast(`"${name}" a fost salvat.`, 'success');
    await load();
    _nav.openProduct(rec.id);
}

function buildCard() {
    const sec = document.createElement('section');
    sec.id = 'app-product';
    sec.className = 'app-list cli-card';
    sec.hidden = true;
    sec.setAttribute('aria-labelledby', 'prod-card-title');
    sec.innerHTML = `
<div class="cli-card__head">
    <h2 class="cli-card__title" id="prod-card-title"></h2>
    <span class="cli-card__since" id="prod-card-since"></span>
</div>
<div class="cli-card__grid">
    <div class="cli-card__form form-section">
        <div class="compact-grid">
            <div class="form-group cli-wide"><label class="form-label" for="prod-f-name">Denumire</label><input type="text" class="form-input" id="prod-f-name" autocomplete="off"></div>
            <div class="form-group"><label class="form-label" for="prod-f-unit">UM</label><select class="form-input" id="prod-f-unit"></select></div>
            <div class="form-group"><label class="form-label" for="prod-f-vat">TVA</label><select class="form-input" id="prod-f-vat"></select></div>
            <div class="form-group cli-wide"><label class="form-label" for="prod-f-price">Preț catalog (fără TVA)</label><input type="text" inputmode="decimal" class="form-input mono" id="prod-f-price" placeholder="gol: se propune ultimul preț"></div>
        </div>
        <div class="cli-card__actions">
            <button type="button" class="button" id="btnProductSave">Salvează</button>
        </div>
    </div>
    <div class="cli-card__inv" id="prod-prices">
        <p class="cli-inv-sum" id="prod-prices-sum"></p>
        <table class="adr-table prod-prices-table">
            <thead><tr><th scope="col">Client</th><th scope="col" class="list-total">Preț</th><th scope="col">Factura</th></tr></thead>
            <tbody id="prod-prices-body"></tbody>
        </table>
    </div>
</div>`;
    sec.querySelector('#btnProductSave').onclick = saveCard;
    sec.querySelector('#prod-f-price').addEventListener('keydown', e => { if (e.key === 'Enter') saveCard(); });
    return sec;
}

export function initProducts(nav = {}) {
    _nav = nav;
    _sec = buildList();
    _card = buildCard();
    (document.getElementById('app-client') || document.getElementById('app-list') || document.getElementById('app-crumb')).after(_sec, _card);
}

export async function showProducts() {
    _card.hidden = true;
    _sec.hidden = false;
    await refreshProducts();
}

/** Fișa produsului `id` (null = produs nou). Întoarce numele, pentru breadcrumb. */
export async function showProduct(id) {
    _sec.hidden = true;
    _card.hidden = false;
    await load();
    const p = id && _rows.find(r => r.id === id);
    if (p) { renderCard(p); return p.name; }
    renderCard({ unit: 'EA', vatRate: '21', vatType: 'S' });
    _card.querySelector('#prod-f-name').focus();
    return 'Produs nou';
}

export function hideProducts() {
    if (_sec) _sec.hidden = true;
    if (_card) _card.hidden = true;
}
