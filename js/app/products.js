// js/app/products.js — produsele (E3): sugestiile de la Denumire cu prețul propus și pagina Produse.
// O singură listă: catalogul („Salvează în catalog”) + produsele din facturi (`fromInvoices`, fără preț de catalog).
// Istoricul prețului se calculează din `invoices.lines`.

import { tx, req, getAll, uuid, broadcast } from './db.js?v=0.9-beta-63';
import { prodKey, fold, priceHistory, proposedPrice, formCustomerKey } from './adresar.js?v=0.9-beta-63';
import { esc } from './ui.js?v=0.9-beta-63';
import { Big, formatDp, parseStrict } from '../numeric.js?v=0.9-beta-63';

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
// Pagina Produse: tabel, rândul se desface în istoricul prețului
// ---------------------------------------------------------------------------

let _sec = null;
let _rows = [];
let _invs = [];
const _open = new Set();

function render() {
    const q = fold(_sec.querySelector('#prod-q').value);
    const rows = _rows.filter(p => !q || fold(`${p.name} ${p.sellerItemID || ''}`).includes(q))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ro'));
    _sec.querySelector('#prod-sum').textContent = `${rows.length} ${rows.length === 1 ? 'produs' : 'produse'}`;
    _sec.querySelector('#prod-body').innerHTML = rows.map(p => {
        const h = priceHistory(_invs, prodKey(p));
        const open = _open.has(p.id);
        const main = `<tr class="list-row prod-row${open ? ' is-open' : ''}" data-id="${esc(p.id)}" tabindex="0" aria-expanded="${open}">
<td class="prod-name"><span class="prod-caret" aria-hidden="true">${open ? '▾' : '▸'}</span> ${esc(p.name)}</td>
<td class="prod-unit">${esc(unitName(p.unit))}</td><td class="prod-vat mono">${esc(rate(p.vatRate))}%</td>
<td class="list-total prod-cat mono">${hasCatalogPrice(p) ? price(p.price) : '—'}</td>
<td class="list-total prod-last mono">${h[0] ? price(h[0].price) : '—'}</td>
<td class="prod-used mono">${p.useCount || h.length || 0}×</td></tr>`;
        if (!open) return main;
        return main + `<tr class="prod-hist" data-for="${esc(p.id)}"><td colspan="6">
<div class="prod-hist__box">
    <p class="prod-hist__title">Istoric preț · ${esc(p.name)}</p>
    ${h.length ? `<table class="prod-hist__table"><tbody>${h.map(x => `<tr><td class="mono">${roIso(x.issueDate)}</td><td>${esc(x.customerName)}</td><td class="list-total mono">${price(x.price)}${x.currency && x.currency !== 'RON' ? ' ' + esc(x.currency) : ''}</td><td class="mono">${esc(x.number)}</td></tr>`).join('')}</tbody></table>`
        : '<p class="prod-hist__empty">Nefolosit încă pe facturi.</p>'}
    <div class="prod-hist__cat">
        <label class="form-label" for="prod-cat-${esc(p.id)}">Preț catalog (fără TVA)</label>
        <input type="text" inputmode="decimal" class="form-input mono prod-cat-input" id="prod-cat-${esc(p.id)}" value="${hasCatalogPrice(p) ? price(p.price) : ''}" placeholder="gol">
        <button type="button" class="button button-small button-secondary prod-cat-save" data-id="${esc(p.id)}">Salvează prețul</button>
    </div>
</div></td></tr>`;
    }).join('');
    const empty = _sec.querySelector('#prod-empty');
    empty.hidden = rows.length > 0;
    empty.textContent = _rows.length ? 'Niciun produs pentru căutarea aleasă.' : 'Niciun produs încă. Produsele apar aici după „Salvează” sau „Generează XML”, sau cu „Produs nou”.';
    _sec.querySelector('.adr-table').hidden = rows.length === 0;
}

export async function refreshProducts() {
    if (!_sec || _sec.hidden) return;
    try { [_rows, _invs] = await Promise.all([getAll('products'), getAll('invoices')]); } catch (e) { _rows = []; _invs = []; console.warn('[produse]', e); }
    render();
}

/** Prețul tastat (format românesc) → șir zecimal; '' = gol; null = greșit. */
function readPrice(v) {
    if (!v.trim()) return '';
    const b = parseStrict(v);
    return b == null || b.lt(0) ? null : b.toString();
}

async function saveCatalogPrice(id) {
    const v = readPrice(_sec.querySelector(`#prod-cat-${CSS.escape(id)}`).value);
    if (v === null) { toast('Preț greșit.', 'warning', 'Exemplu: 100,00'); return; }
    await tx(['products'], 'readwrite', async s => {
        const p = await req(s.products.get(id));
        if (p) await req(s.products.put({ ...p, price: v }));
    });
    broadcast('products');
    toast('Prețul de catalog a fost salvat.', 'success');
    await refreshProducts();
}

async function saveNew() {
    const f = (id) => _sec.querySelector(id).value.trim();
    const name = f('#prod-new-name');
    if (!name) { toast('Introduceți o denumire.', 'warning'); _sec.querySelector('#prod-new-name').focus(); return; }
    const p = readPrice(f('#prod-new-price'));
    const rate = readPrice(f('#prod-new-vat'));
    if (p === null || rate === null) { toast('Preț sau cotă TVA greșită.', 'warning'); return; }
    const key = prodKey({ name });
    const dup = (await getAll('products')).some(x => prodKey(x) === key);
    if (dup) { toast('Produsul există deja.', 'warning', 'Prețul de catalog se schimbă din rândul lui.'); return; }
    // aceeași structură ca „Salvează în catalog” (catalog.js)
    await tx(['products'], 'readwrite', s => req(s.products.put({
        id: uuid(), name, unit: f('#prod-new-unit') || 'EA', price: p || '0', vatType: rate === '0' ? 'Z' : 'S', vatRate: rate || '21',
        description: '', sellerItemID: '', cpvCode: '',
    })));
    broadcast('products');
    toast(`"${name}" salvat în catalog.`, 'success');
    toggleNew(false);
    await refreshProducts();
}

function toggleNew(open) {
    const box = _sec.querySelector('#prod-new');
    box.hidden = !open;
    if (open) { box.querySelectorAll('input').forEach(i => { i.value = i.dataset.default || ''; }); box.querySelector('#prod-new-name').focus(); }
}

function build() {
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
<div class="prod-new form-section" id="prod-new" hidden>
    <div class="prod-new__grid">
        <div class="form-group prod-new__name"><label class="form-label" for="prod-new-name">Denumire</label><input type="text" class="form-input" id="prod-new-name" autocomplete="off"></div>
        <div class="form-group"><label class="form-label" for="prod-new-unit">UM (cod)</label><input type="text" class="form-input mono" id="prod-new-unit" data-default="EA" autocomplete="off"></div>
        <div class="form-group"><label class="form-label" for="prod-new-vat">TVA %</label><input type="text" inputmode="decimal" class="form-input mono" id="prod-new-vat" data-default="21"></div>
        <div class="form-group"><label class="form-label" for="prod-new-price">Preț fără TVA</label><input type="text" inputmode="decimal" class="form-input mono" id="prod-new-price"></div>
    </div>
    <div class="cli-card__actions">
        <button type="button" class="button button-secondary" id="btnProductCancel">Renunță</button>
        <button type="button" class="button" id="btnProductSave">Salvează în catalog</button>
    </div>
</div>
<table class="adr-table prod-table">
    <thead><tr><th scope="col">Produs</th><th scope="col">UM</th><th scope="col">TVA</th><th scope="col" class="list-total">Preț catalog</th><th scope="col" class="list-total">Ultimul preț</th><th scope="col">Folosit</th></tr></thead>
    <tbody id="prod-body"></tbody>
</table>
<p class="list-empty" id="prod-empty" hidden></p>
<p class="cli-card__note">Catalogul („Salvează în catalog”) e aceeași listă: produsele din facturi apar aici automat, cu „Preț catalog” gol până îl setați.</p>`;
    sec.querySelector('#prod-q').addEventListener('input', render);
    sec.querySelector('#btnProductNew').onclick = () => toggleNew(true);
    sec.querySelector('#btnProductCancel').onclick = () => toggleNew(false);
    sec.querySelector('#btnProductSave').onclick = saveNew;
    const body = sec.querySelector('#prod-body');
    const toggle = (id) => { _open.has(id) ? _open.delete(id) : _open.add(id); render(); };
    body.addEventListener('click', e => {
        const save = e.target.closest('.prod-cat-save');
        if (save) { saveCatalogPrice(save.dataset.id); return; }
        const tr = e.target.closest('.prod-row');
        if (tr) toggle(tr.dataset.id);
    });
    body.addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.target.classList.contains('prod-row')) toggle(e.target.dataset.id);
        if (e.key === 'Enter' && e.target.classList.contains('prod-cat-input')) saveCatalogPrice(e.target.id.slice('prod-cat-'.length));
    });
    return sec;
}

export function initProducts() {
    _sec = build();
    (document.getElementById('app-client') || document.getElementById('app-list') || document.getElementById('app-crumb')).after(_sec);
}

export async function showProducts() {
    _sec.hidden = false;
    await refreshProducts();
}

export function hideProducts() {
    if (_sec) _sec.hidden = true;
}
