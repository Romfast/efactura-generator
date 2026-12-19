// Calculul facturii (Big): valorile pe linie și pe reducere/taxă, totalurile, defalcarea TVA, verificarea A11 (badge-uri).
// Nu depinde de script.js; citește doar formularul. Mutat din script.js (beta-86, docs/plan-script-split.md pasul 1).
import { Big, parseStrictOr, format2, getRaw } from './numeric.js?v=0.9-beta-70';

// ============================================================================
// Calculul facturii: O SINGURĂ funcție pe linie (lineAmounts) și una pe reducere/taxă
// (chargeAmounts), folosite de totaluri, defalcarea TVA, XML, A11 și BR.
// Cu „Prețuri cu TVA inclus” prețul, discountul și valoarea reducerilor sunt cu TVA și se
// calculează ca la bonul fiscal: G = round2(cant × preț − discount), TVA = round2(G × cotă / (100 + cotă)),
// net = G − TVA. TVA-ul pe cotă = Σ TVA articole, deci baza + TVA = Σ valori cu TVA, exact.
// ============================================================================

/** Prețurile din formular sunt cu TVA inclus? */
export function inclVat() {
    return !!document.getElementById('pricesInclVat')?.checked;
}

/** TVA-ul cuprins într-o valoare cu TVA: round2(g × cotă / (100 + cotă)). */
export function vatPart(gross, rate) {
    return gross.times(rate).div(rate.plus(100)).round(2, 1);
}

/** Prețul fără TVA dintr-un preț cu TVA, cu 6 zecimale (drumul înapoi e exact până la 4 zecimale). */
export function netPrice(gross, rate) {
    return gross.times(100).div(rate.plus(100)).round(6, 1);
}

/** Prețul cu TVA dintr-un preț fără TVA, rotunjit la `dp` zecimale. */
export function grossPrice(net, rate, dp = 2) {
    return net.times(rate.plus(100)).div(100).round(dp, 1);
}

/** Valoarea fără TVA dintr-o valoare cu TVA (discount, reducere/taxă pe factură). */
export const netOfGross = (gross, rate) => gross.minus(vatPart(gross, rate));

/** Cota liniei/reducerii: doar categoria S are cotă; restul (Z, E, AE, K, G, O) = 0. */
export function _rateOf(typeEl, rateEl) {
    const type = typeEl?.value || 'S';
    return { type, rate: type === 'S' ? getRaw(rateEl) : new Big('0') };
}

/**
 * Valorile unei linii (Big): price/discount fără TVA (ce merge în XML), net = LineExtensionAmount,
 * vat = TVA-ul liniei (doar cu TVA inclus; altfel null, TVA-ul se calculează pe cotă), gross = valoarea cu TVA.
 */
export function lineAmounts(idx) {
    const q = getRaw(document.querySelector(`[name="quantity${idx}"]`));
    const p = getRaw(document.querySelector(`[name="price${idx}"]`));
    const d = getRaw(document.querySelector(`[name="lineDiscount${idx}"]`));
    const { type, rate } = _rateOf(document.querySelector(`[name="vatType${idx}"]`), document.querySelector(`[name="vatRate${idx}"]`));
    if (!inclVat()) {
        const net = q.times(p).minus(d).round(2, 1);
        return { q, type, rate, price: p, discount: d, net, vat: null, gross: null };
    }
    const gross = q.times(p).minus(d).round(2, 1);
    const vat = vatPart(gross, rate);
    return { q, type, rate, price: netPrice(p, rate), priceGross: p, discount: netOfGross(d, rate), net: gross.minus(vat), vat, gross };
}

/** Valorile unei reduceri/taxe pe factură (Big); cu TVA inclus, suma și baza sunt cu TVA. */
export function chargeAmounts(idx) {
    const amount = getRaw(document.querySelector(`[name="chargeAmount${idx}"]`));
    const base = getRaw(document.querySelector(`[name="chargeBaseAmount${idx}"]`));
    const isCharge = document.querySelector(`[name="chargeType${idx}"]`)?.value === 'true';
    const { type, rate } = _rateOf(document.querySelector(`[name="chargeVatType${idx}"]`), document.querySelector(`[name="chargeVatRate${idx}"]`));
    if (!inclVat()) return { isCharge, type, rate, net: amount, base, vat: null };
    const vat = vatPart(amount, rate);
    return { isCharge, type, rate, net: amount.minus(vat), base: netOfGross(base, rate), vat };
}

/** Totalurile și defalcarea TVA pe cote (Number, 2 zecimale), din lineAmounts + chargeAmounts. */
export function computeInvoice() {
    const vatBreakdown = new Map();
    const add = (type, rate, net, vat) => {
        const key = `${rate.toFixed(2)}-${type}`;
        if (!vatBreakdown.has(key)) {
            vatBreakdown.set(key, { baseAmount: 0, vatAmount: 0, rate: Number(rate.toString()), type, _base: new Big('0'), _vat: new Big('0') });
        }
        const e = vatBreakdown.get(key);
        e._base = e._base.plus(net);
        if (vat) e._vat = e._vat.plus(vat);
    };

    let subtotal = new Big('0'), allowances = new Big('0'), charges = new Big('0');
    document.querySelectorAll('.line-item').forEach((item, index) => {
        const a = lineAmounts(index);
        subtotal = subtotal.plus(a.net);
        add(a.type, a.rate, a.net, a.vat);
    });
    document.querySelectorAll('.allowance-charge').forEach((item, index) => {
        const c = chargeAmounts(index);
        if (c.net.eq(0) && !c.vat) return;
        if (c.isCharge) charges = charges.plus(c.net); else allowances = allowances.plus(c.net);
        const sign = c.isCharge ? 1 : -1;
        add(c.type, c.rate, c.net.times(sign), c.vat && c.vat.times(sign));
    });

    const incl = inclVat();
    let totalVat = new Big('0');
    vatBreakdown.forEach(e => {
        const base = e._base.round(2, 1);
        const vat = e.type !== 'S' ? new Big('0')
            : incl ? e._vat : base.times(e.rate).div(100).round(2, 1);
        e.baseAmount = Number(base.toFixed(2));
        e.vatAmount = Number(vat.toFixed(2));
        totalVat = totalVat.plus(vat);
        delete e._base; delete e._vat;
    });

    const netAmount = subtotal.minus(allowances).plus(charges).round(2, 1);
    const num = (b) => Number(b.round(2, 1).toFixed(2));
    return {
        subtotal: num(subtotal),
        allowances: num(allowances),
        charges: num(charges),
        netAmount: num(netAmount),
        totalVat: num(totalVat),
        total: num(netAmount.plus(totalVat)),
        vatBreakdown
    };
}


export function calculateVATBreakdown() {
    const { vatBreakdown, totalVat } = computeInvoice();
    return { vatBreakdown, totalVat };
}

// ============================================================================
// PR-A11: math validation inline (badge per-line / per-VAT-row / footer total)
// ============================================================================

export const A11_TOLERANCE_LEGACY = new Big('0.01'); // ±0.01 RON pe rows complet clean
export const A11_TOLERANCE_DIRTY = new Big('0');     // zero pe rows cu dirty='1'

export function _a11RowDirty(rowEl) {
    if (!rowEl) return false;
    return Array.from(rowEl.querySelectorAll('input')).some(
        i => i.dataset && i.dataset.dirty === '1'
    );
}

export function _a11Tolerance(rowEl) {
    return _a11RowDirty(rowEl) ? A11_TOLERANCE_DIRTY : A11_TOLERANCE_LEGACY;
}

export function _a11SetBadge(badgeEl, computedBig, displayedBig, epsBig, opts = {}) {
    if (!badgeEl) return;
    const { footer = false } = opts;
    const diff = computedBig.minus(displayedBig);
    const absDiff = diff.abs();
    badgeEl.classList.remove('badge-ok', 'badge-warn', 'badge-error');
    if (absDiff.lte(epsBig)) {
        badgeEl.classList.add('badge-ok');
        badgeEl.textContent = '✓';
        return false;
    }
    if (footer) {
        badgeEl.classList.add('badge-warn');
        badgeEl.textContent = `diferență ${absDiff.toFixed(2)} RON`;
    } else {
        badgeEl.classList.add('badge-error');
        const sign = diff.gte(0) ? '+' : '−';
        badgeEl.textContent = `${sign}${absDiff.toFixed(2)} RON`;
    }
    return true;
}

/**
 * PR-A11: validează consistența matematică a formularului și actualizează
 * badge-urile (per-line, per-VAT-row, footer total).
 *
 * Lect: input.dataset.raw (canonical decimal-dot, source of truth E1).
 * Compară:
 *   - line item: computed (qty*price-discount) vs XML loaded LineExtensionAmount.
 *   - VAT row: computed (base*rate/100, doar pentru type='S') vs vat-amount input.
 *   - footer total: computed (subtotal-allow+charges+totalVat) vs #total displayed.
 *
 * Tolerance switching pe row: dacă orice input din row are dataset.dirty='1' →
 * zero (newly computed must match exact). Altfel ±0.01 RON (legacy float
 * reconciliation pe XML încărcat).
 *
 * @returns {{footerDiff: Big, footerOver: boolean}} info pentru save toast.
 */
export function validateMath() {
    // Per-line: computed line net vs XML loaded LineExtensionAmount.
    document.querySelectorAll('.line-item').forEach(item => {
        const idx = item.dataset.index;
        if (!document.querySelector(`[name="quantity${idx}"]`) || !document.querySelector(`[name="price${idx}"]`)) return;
        const a = lineAmounts(idx);
        const computed = a.net;

        // „Total linie”: valoarea fără TVA sau, cu prețuri cu TVA inclus, cea cu TVA
        const totalEl = item.querySelector(`[data-line-total-index="${idx}"]`);
        if (totalEl) totalEl.textContent = format2(a.gross ?? a.net);

        const badgeEl = item.querySelector(`[data-line-badge-index="${idx}"]`);
        if (!badgeEl) return;

        // Linii nou-adăugate (fără XML referință) → badge ✓ trivial.
        const xmlAmt = item.dataset.xmlLineAmount;
        if (xmlAmt === undefined || xmlAmt === '') {
            badgeEl.textContent = '';
            badgeEl.classList.remove('badge-ok', 'badge-warn', 'badge-error');
            return;
        }
        const displayed = parseStrictOr(xmlAmt, '0');
        const eps = _a11Tolerance(item);
        _a11SetBadge(badgeEl, computed, displayed, eps);
    });

    // Per-VAT-row: computed (base*rate/100; cu TVA inclus, Σ TVA articole) vs vat-amount input.
    const inclBreakdown = inclVat() ? computeInvoice().vatBreakdown : null;
    document.querySelectorAll('.vat-row').forEach(row => {
        const typeSelect = row.querySelector('.vat-type');
        const baseInput = row.querySelector('.vat-base');
        const rateInput = row.querySelector('.vat-rate');
        const amountInput = row.querySelector('.vat-amount');
        const badgeEl = row.querySelector('.vat-amount-badge');
        if (!badgeEl || !typeSelect || !baseInput || !rateInput || !amountInput) return;

        const type = typeSelect.value;
        const base = getRaw(baseInput);
        const rate = getRaw(rateInput);
        const displayed = getRaw(amountInput);

        const inclEntry = inclBreakdown?.get(`${rate.toFixed(2)}-${type}`);
        const computed = (type !== 'S') ? new Big('0')
            : inclEntry ? new Big(String(inclEntry.vatAmount))
            : base.times(rate).div(100).round(2, 1);
        const eps = _a11Tolerance(row);
        _a11SetBadge(badgeEl, computed, displayed, eps);
    });

    // Footer total: computed (subtotal-allow+charges+totalVat) vs #total displayed.
    const totalBadge = document.getElementById('total-badge');
    let footerDiff = new Big('0');
    let footerOver = false;
    if (totalBadge) {
        const subtotalBig = parseStrictOr(document.getElementById('subtotal').textContent, '0');
        const allowancesBig = parseStrictOr(document.getElementById('totalAllowances').textContent, '0');
        const chargesBig = parseStrictOr(document.getElementById('totalCharges').textContent, '0');
        const vatBig = parseStrictOr(document.getElementById('vat').textContent, '0');
        const displayed = parseStrictOr(document.getElementById('total').textContent, '0');

        const computed = subtotalBig.minus(allowancesBig).plus(chargesBig).plus(vatBig).round(2, 1);
        // Footer tolerance: orice input dirty în întreaga formă → zero, altfel ±0.01.
        const anyDirty = Array.from(
            document.querySelectorAll('.line-item, .vat-row, .allowance-charge')
        ).some(_a11RowDirty);
        const eps = anyDirty ? A11_TOLERANCE_DIRTY : A11_TOLERANCE_LEGACY;
        footerDiff = computed.minus(displayed).abs();
        footerOver = _a11SetBadge(totalBadge, computed, displayed, eps, { footer: true }) === true;
    }
    return { footerDiff, footerOver };
}

export function isVATRegistered() {
    const supplierVAT = document.querySelector('[name="supplierVAT"]').value.trim().toUpperCase();
    return supplierVAT.startsWith('RO');
}

export function isEmptyLineItem(item) {
    const idx = item.dataset.index;
    const name = (item.querySelector(`[name="description${idx}"]`)?.value || '').trim();
    const price = item.querySelector(`[name="price${idx}"]`);
    return !name && (!price || getRaw(price).eq(0));
}

window.validateMath = validateMath;
