// Sugestii la tastare (catalogul de produse) și „Salvează în catalog” pe linie.
// Mutat din script.js (beta-88, docs/plan-script-split.md pasul 7).
import { parseStrictOr, setRaw, getRaw, DP_PRICE, DP_RATE } from './numeric.js?v=0.9-beta-70';
import { catalogAdd, catalogSearch } from './catalog.js?v=0.9-beta-76';
import { showToast, _escapeHtml } from './dom.js?v=0.9-beta-87';
import { inclVat, grossPrice, _rateOf, lineAmounts } from './totals.js?v=0.9-beta-86';
import { S, _markDirty } from './state.js?v=0.9-beta-88';
import { updateTotals } from './form.js?v=0.9-beta-93';

/** ID-ul timeout-ului de debounce pentru autocomplete. */
export let _catalogDebounceTimer = null;

/** Dropdown curent deschis (referință pentru cleanup). */
export let _activeCatalogDropdown = null;

/**
 * Lista de sugestii sub un câmp (catalog la Denumire; adresarul aplicației la client).
 * Clic sau ↑↓ + Enter alege, Esc închide.
 * @param {HTMLInputElement} input
 * @param {Array<{name:string, meta?:string, priceText?:string, note?:string}>} items
 * @param {(item:Object) => void} onPick
 * @param {{label?:string, head?:string, empty?:string}} opts
 */
export function _showSuggest(input, items, onPick, opts = {}) {
    _hideCatalogDropdown();
    // căutarea a terminat după ieșirea din câmp: lista ar rămâne deschisă peste butoanele de sub câmp
    if (document.activeElement !== input) return;

    const wrapper = input.closest('.description-wrapper, .form-group');
    if (!wrapper) return;
    wrapper.classList.add('has-suggest');

    const dd = document.createElement('div');
    dd.className = 'catalog-dropdown';
    dd.setAttribute('role', 'listbox');
    dd.setAttribute('aria-label', opts.label || 'Sugestii');

    if (!items.length) {
        dd.innerHTML = `<div class="catalog-item-empty">${_escapeHtml(opts.empty || 'Nicio potrivire')}</div>`;
    } else {
        dd.innerHTML = (opts.head ? `<div class="catalog-dropdown-head">${_escapeHtml(opts.head)}</div>` : '') + items.map((item, i) => `
<div class="catalog-dropdown-item${item.priceText != null ? ' has-price' : ''}" role="option" id="suggest-opt-${i}" data-catalog-id="${_escapeHtml(item.id || '')}" data-catalog-idx="${i}">
    <div class="catalog-item-name">${_escapeHtml(item.name)}</div>
    <div class="catalog-item-meta">${_escapeHtml(item.meta || '')}</div>${item.priceText != null ? `
    <div class="catalog-item-price"><span class="mono">${_escapeHtml(item.priceText)}</span><small>${_escapeHtml(item.note || '')}</small></div>` : ''}
</div>`).join('');

        // Click pe un item → aplică (mousedown: înainte de blur pe input)
        dd.addEventListener('mousedown', function(e) {
            const itemEl = e.target.closest('[data-catalog-idx]');
            if (!itemEl) return;
            e.preventDefault();
            const chosen = items[parseInt(itemEl.dataset.catalogIdx, 10)];
            _hideCatalogDropdown();
            if (chosen) onPick(chosen);
        });
    }

    // ↑↓ mută selecția, Enter alege, Esc închide
    let cur = -1;
    const opts$ = () => [...dd.querySelectorAll('.catalog-dropdown-item')];
    const onKey = (e) => {
        if (e.key === 'Escape') { _hideCatalogDropdown(); return; }
        const all = opts$();
        if (!all.length) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
            all.forEach((el, i) => { el.classList.toggle('is-highlighted', i === cur); el.setAttribute('aria-selected', String(i === cur)); });
            all[cur].scrollIntoView({ block: 'nearest' });
            input.setAttribute('aria-activedescendant', all[cur].id);
        } else if (e.key === 'Enter' && cur >= 0) {
            e.preventDefault();
            const chosen = items[cur];
            _hideCatalogDropdown();
            onPick(chosen);
        }
    };
    input.addEventListener('keydown', onKey);
    dd._cleanup = () => { input.removeEventListener('keydown', onKey); input.removeAttribute('aria-activedescendant'); };

    wrapper.appendChild(dd);
    _activeCatalogDropdown = dd;
}

/** Dropdown-ul catalogului sub Denumire (lista de sugestii de mai sus). */
export function _showCatalogDropdown(input, items, lineIndex) {
    _showSuggest(input, items.map(item => item.proposed != null
        ? item
        : { ...item, meta: `${item.unit} · ${item.price} RON · TVA ${item.vatType} ${item.vatRate}%` }),
        chosen => _applyCatalogItem(chosen, lineIndex),
        { label: 'Sugestii catalog produse', empty: `Niciun produs în catalog pentru "${input.value}"`, head: items.some(i => i.proposed != null) ? 'Produse' : '' });
}

/** Ascunde dropdown-ul activ. */
export function _hideCatalogDropdown() {
    if (_activeCatalogDropdown) {
        _activeCatalogDropdown._cleanup?.();
        _activeCatalogDropdown.remove();
        _activeCatalogDropdown = null;
    }
}

/**
 * Aplică un produs din catalog în câmpurile liniei de factură.
 * @param {Object} item - Produs din catalog
 * @param {number} lineIndex
 */
export function _applyCatalogItem(item, lineIndex) {
    const set = (name, val) => {
        const el = document.querySelector(`[name="${name}${lineIndex}"]`);
        if (el && val !== undefined) {
            // unitatea din catalog absentă din listă: o adăugăm ca să nu rămână select-ul gol
            if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === val)) el.add(new Option(val, val));
            el.value = val;
        }
    };

    set('description', item.name);
    set('unit', item.unit);

    const vatTypeEl = document.querySelector(`[name="vatType${lineIndex}"]`);
    if (vatTypeEl && item.vatType) vatTypeEl.value = item.vatType;

    const vatRateEl = document.querySelector(`[name="vatRate${lineIndex}"]`);
    if (vatRateEl && item.vatRate !== undefined) setRaw(vatRateEl, item.vatRate, DP_RATE);

    // catalogul ține prețul fără TVA; cu TVA inclus se reface prețul cu TVA (exact până la 4 zecimale)
    const priceEl = document.querySelector(`[name="price${lineIndex}"]`);
    if (priceEl && item.price) {
        const net = parseStrictOr(item.price, '0');
        setRaw(priceEl, inclVat() ? grossPrice(net, _rateOf(vatTypeEl, vatRateEl).rate, 4) : net, DP_PRICE);
    }

    if (item.description) {
        const descEl = document.querySelector(`[name="itemDescription${lineIndex}"]`);
        if (descEl) descEl.value = item.description;
    }

    updateTotals();
    _markDirty();
}

/**
 * Inițializează event delegation pe #lineItems pentru autocomplete catalog.
 * Apelat din initializeUI().
 */
export function _initCatalogAutocomplete() {
    const container = document.getElementById('lineItems');
    if (!container) return;

    container.addEventListener('input', function(e) {
        const input = e.target;
        if (!input.dataset.catalogInput) return;
        const lineIndex = parseInt(input.dataset.catalogInput, 10);
        const prefix    = input.value.trim();

        clearTimeout(_catalogDebounceTimer);

        if (!prefix || prefix.length < 2) {
            _hideCatalogDropdown();
            return;
        }

        _catalogDebounceTimer = setTimeout(async () => {
            try {
                // cu aplicația pornită (js/app/): catalog + produsele din facturi, cu prețul propus
                const items = await (window.efacturaApp?.suggestProducts?.(prefix) ?? catalogSearch(prefix, 8));
                if (input.value.trim() !== prefix) return;
                _showCatalogDropdown(input, items, lineIndex);
            } catch (err) {
                // IndexedDB indisponibil (private browsing) — ignorat silențios
            }
        }, 200);
    });

    container.addEventListener('blur', function(e) {
        if (!e.target.dataset?.catalogInput) return;
        // Delay pentru a permite click pe dropdown înainte de close
        setTimeout(_hideCatalogDropdown, 200);
    }, true);

}

/**
 * Salvează linia de factură curentă în catalog local (IndexedDB).
 * @param {number} lineIndex
 */
window.saveLineToLocalCatalog = async function(lineIndex) {
    const nameInput = document.querySelector(`[name="description${lineIndex}"]`);
    const name      = (nameInput?.value || '').trim();

    if (!name) {
        showToast('Introduceți o denumire înainte de a salva în catalog.', 'warning');
        return;
    }

    const priceEl   = document.querySelector(`[name="price${lineIndex}"]`);
    const vatTypeEl = document.querySelector(`[name="vatType${lineIndex}"]`);
    const vatRateEl = document.querySelector(`[name="vatRate${lineIndex}"]`);
    const unitEl    = document.querySelector(`[name="unit${lineIndex}"]`);
    const descEl    = document.querySelector(`[name="itemDescription${lineIndex}"]`);

    const product = {
        name,
        unit:        unitEl?.value         || 'EA',
        // prețul fără TVA (cu TVA inclus: 6 zecimale), structura catalogului rămâne aceeași
        price:       inclVat() ? lineAmounts(lineIndex).price.toString() : (priceEl?.dataset?.raw || priceEl?.value || '0'),
        vatType:     vatTypeEl?.value      || 'S',
        vatRate:     vatRateEl ? getRaw(vatRateEl).toString() : '21',
        description: descEl?.value        || '',
    };

    try {
        const id = await catalogAdd(product);
        showToast(`"${name}" salvat în catalog.`, 'success', `ID: ${id.slice(0, 8)}…`);
    } catch (err) {
        const isUnavailable = err?.message?.includes('indexeddb');
        showToast(
            isUnavailable
                ? 'Catalogul nu este disponibil (private browsing sau browser blocat IndexedDB).'
                : 'Eroare la salvare în catalog: ' + err.message,
            'error'
        );
    }
};
