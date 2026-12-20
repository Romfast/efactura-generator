// Erorile: pe câmp (CIF / IBAN la ieșirea din câmp) și panoul BR/CIUS-RO (regulile din validation/br-ro.js pe datele formularului).
// Nu depinde de script.js. Mutat din script.js (beta-87, docs/plan-script-split.md pasul 3).
import { getRaw } from './numeric.js?v=0.9-beta-70';
import { validateCIF } from './validation/cif.js?v=0.9-beta-95';
import { validateIBAN } from './validation/iban.js?v=0.9-beta-70';
import { runBRRules, BR_RULES } from './validation/br-ro.js?v=0.9-beta-95';
import { mobileRefresh, revealField } from './mobile.js?v=0.9-beta-95';
import { _escapeHtml } from './dom.js?v=0.9-beta-87';
import { inclVat, lineAmounts, isEmptyLineItem } from './totals.js?v=0.9-beta-86';

// ============================================================================
// PR-VALID-IDS (A9 + A10): Helpers validare CIF și IBAN pe blur.
// Afișează eroare inline sub câmp: border --danger + bg --danger-soft +
// mesaj 11px. Curăță eroarea la re-focus sau la câmp valid.
// ============================================================================

/**
 * Afișează sau actualizează mesajul de eroare sub un câmp de input.
 * @param {HTMLInputElement} input
 * @param {string} errorId — ID-ul elementului helper text (ex: "supplierVAT-error")
 * @param {string} message — mesajul de afișat
 */
export function _setFieldError(input, errorId, message) {
    input.style.borderColor = 'var(--danger)';
    input.style.backgroundColor = 'var(--danger-soft)';
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', errorId);

    let helper = document.getElementById(errorId);
    if (!helper) {
        helper = document.createElement('span');
        helper.id = errorId;
        helper.style.cssText = 'display:block;font-size:11px;color:var(--danger);margin-top:3px;';
        // sub rândul câmp + buton („Caută”), nu lângă: altfel mesajul îngustează câmpul până nu se mai vede
        (input.closest('.input-with-action') || input).after(helper);
    }
    helper.textContent = message;
}

/**
 * Curăță eroarea de validare de pe un câmp.
 * @param {HTMLInputElement} input
 * @param {string} errorId
 */
export function _clearFieldError(input, errorId) {
    input.style.borderColor = '';
    input.style.backgroundColor = '';
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');

    const helper = document.getElementById(errorId);
    if (helper) helper.remove();
}

/**
 * Wire blur + validare CIF pe un câmp dat.
 * @param {HTMLInputElement} input
 * @param {string} errorId
 */
export function _wireCIFValidation(input, errorId) {
    if (!input) return;
    input.addEventListener('blur', function() {
        const result = validateCIF(this.value);
        if (!result.valid) {
            _setFieldError(this, errorId, result.message);
        } else {
            _clearFieldError(this, errorId);
        }
    });
    // Curăță eroarea la tastare (nu re-validează — doar curăță indicatorul vizual)
    input.addEventListener('input', function() {
        _clearFieldError(this, errorId);
    });
}

// ============================================================================
// PR-BR (A2): Floating BR Validation Panel (D5)
// Panel sticky bottom-right — colecteaza snapshot form, rulează cele 30
// reguli BR/CIUS-RO și afișează violările cu link la câmp + highlight 2s.
// ============================================================================

/**
 * Colectează snapshot-ul datelor din formular pentru validarea BR.
 * Citește valorile afișate (sau dataset.raw pentru numerice).
 */
export function collectInvoiceDataForBR() {
    const lineItemEls = Array.from(document.querySelectorAll('.line-item')).filter(el => !isEmptyLineItem(el));

    const incl = inclVat();
    const lineItems = lineItemEls.map(el => {
        const idx = el.dataset.index;
        // cu TVA inclus regulile văd valorile fără TVA din XML (prețul și totalul liniei)
        const a = incl ? lineAmounts(idx) : null;
        const qEl = document.querySelector(`[name="quantity${idx}"]`);
        const pEl = document.querySelector(`[name="price${idx}"]`);
        const dEl = document.querySelector(`[name="lineDiscount${idx}"]`);
        const tEl = document.querySelector(`[data-line-total-index="${idx}"]`);
        return {
            index: parseInt(idx, 10),
            description: (document.querySelector(`[name="description${idx}"]`)?.value || '').trim(),
            quantity: qEl ? (qEl.dataset.raw || qEl.value) : '',
            unitPrice: a ? a.price.toString() : pEl ? (pEl.dataset.raw || pEl.value) : '',
            discount: a ? a.discount.toString() : dEl ? (dEl.dataset.raw || dEl.value || '0') : '0',
            vatType: (document.querySelector(`[name="vatType${idx}"]`)?.value || ''),
            vatRate: getRaw(document.querySelector(`[name="vatRate${idx}"]`)).toString(),
            lineTotal: a ? a.net.toFixed(2) : tEl ? tEl.textContent.replace(/[^\d,.-]/g, '') : '0',
        };
    });

    const vatRows = Array.from(document.querySelectorAll('.vat-row')).map(row => {
        const rEl = row.querySelector('.vat-rate');
        const bEl = row.querySelector('.vat-base');
        const aEl = row.querySelector('.vat-amount');
        return {
            type: (row.querySelector('.vat-type')?.value || ''),
            rate: rEl ? (rEl.dataset.raw || rEl.value) : '0',
            base: bEl ? (bEl.dataset.raw || bEl.value) : '0',
            amount: aEl ? (aEl.dataset.raw || aEl.value) : '0',
            exemption: ((row.querySelector('.vat-exemption-code')?.value || '') + (row.querySelector('.vat-exemption-reason')?.value || '')).trim(),
        };
    });

    // IBAN-uri din rândurile Payment Means dinamice
    const ibans = Array.from(document.querySelectorAll('[name^="paymentMeansIBAN"]'))
        .map(el => el.value.trim());

    const parseDisplay = (id) => {
        const el = document.getElementById(id);
        if (!el) return '0';
        return el.textContent.replace(/[^\d,.-]/g, '');
    };

    return {
        invoiceNumber: (document.querySelector('[name="invoiceNumber"]')?.value || '').trim(),
        issueDate: (document.querySelector('[name="issueDate"]')?.value || '').trim(),
        dueDate: (document.querySelector('[name="dueDate"]')?.value || '').trim(),
        invoiceTypeCode: (document.querySelector('[name="invoiceTypeCode"]')?.value || '').trim(),
        currencyCode: (document.querySelector('[name="documentCurrencyCode"]')?.value || '').trim(),

        supplierName: (document.querySelector('[name="supplierName"]')?.value || '').trim(),
        supplierVAT: (document.querySelector('[name="supplierVAT"]')?.value || '').trim(),
        supplierCity: (document.querySelector('[name="supplierCity"]')?.value || '').trim(),
        supplierCountry: (document.querySelector('[name="supplierCountry"]')?.value || '').trim(),

        customerName: (document.querySelector('[name="customerName"]')?.value || '').trim(),
        customerVAT: (document.querySelector('[name="customerVAT"]')?.value || '').trim(),
        customerCity: (document.querySelector('[name="customerCity"]')?.value || '').trim(),
        customerCountry: (document.querySelector('[name="customerCountry"]')?.value || '').trim(),

        deliveryDate: (document.querySelector('[name="deliveryDate"]')?.value || '').trim(),
        deliveryCountry: (document.querySelector('[name="deliveryCountry"]')?.value || '').trim(),
        deliveryAddressFilled: ['deliveryAddress', 'deliveryCity', 'deliveryPostalZone', 'deliveryCountrySubentity', 'deliverySubdivision', 'deliveryCountry']
            .some(n => (document.querySelector(`[name="${n}"]`)?.value || '').trim() !== ''),
        deliveryStreet: (document.querySelector('[name="deliveryAddress"]')?.value || '').trim(),
        deliveryCity: (document.querySelector('[name="deliveryCity"]')?.value || '').trim(),
        deliveryCounty: (document.querySelector('[name="deliveryCountry"]')?.value === 'RO'
            ? document.querySelector('[name="deliveryCountrySubentity"]')?.value
            : document.querySelector('[name="deliverySubdivision"]')?.value || '').trim(),
        chargeVatTypes: Array.from(document.querySelectorAll('[name^="chargeVatType"]')).map(el => el.value),

        lineItems,
        vatRows,
        ibans,
        paymentMeansCount: document.querySelectorAll('.payment-means-row').length,

        subtotal: parseDisplay('subtotal'),
        allowances: parseDisplay('totalAllowances'),
        charges: parseDisplay('totalCharges'),
        totalVat: parseDisplay('vat'),
        grandTotal: parseDisplay('total'),
    };
}

/** Injectează panelul BR în DOM dacă nu există deja. */
export function _ensureBRPanel() {
    if (document.getElementById('br-panel')) return;

    const panel = document.createElement('div');
    panel.id = 'br-panel';
    panel.className = 'br-panel br-panel--hidden';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Probleme de validare');
    panel.setAttribute('aria-live', 'polite');

    panel.innerHTML = `
        <div class="br-panel__header" id="br-panel-header" tabindex="0" aria-expanded="false">
            <span class="br-panel__summary" id="br-panel-summary">Verificare BR...</span>
            <span class="br-panel__toggle" id="br-panel-toggle">▲ extinde</span>
        </div>
        <div class="br-panel__body" id="br-panel-body" aria-labelledby="br-panel-header">
            <p class="br-panel__empty">Toate verificările trecute.</p>
        </div>
    `;

    document.body.appendChild(panel);

    // Toggle expand/collapse
    const header = panel.querySelector('#br-panel-header');
    header.addEventListener('click', () => {
        const expanded = panel.classList.toggle('is-expanded');
        header.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        panel.querySelector('#br-panel-toggle').textContent = expanded ? '▼ restrânge' : '▲ extinde';
    });
    header.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); header.click(); }
    });
}

/**
 * Actualizează panelul BR cu lista de violări.
 * Apelat după fiecare updateTotals() și după parseXML().
 */
/**
 * Re-validează CIF/IBAN după completări prin cod (profil, XML, Factură Nouă, Stornează, Caută):
 * altfel eroarea de la blur rămânea pe valoarea veche. Câmpul în care se tastează e sărit.
 */
export function _revalidateIdFields() {
    document.querySelectorAll('[name="supplierVAT"],[name="customerVAT"],[name^="paymentMeansIBAN"]').forEach(el => {
        if (el === document.activeElement) return;
        const r = (el.name.startsWith('paymentMeansIBAN') ? validateIBAN : validateCIF)(el.value);
        if (r.valid) _clearFieldError(el, el.name + '-error');
        else _setFieldError(el, el.name + '-error', r.message);
    });
}

// Rândul de sub Cod TVA după „Caută” (firmă inactivă / radiată / TVA la încasare): rămâne cât timp CIF-ul e același.
export const _cifKey = v => String(v || '').replace(/^RO/i, '').replace(/\s/g, '');
export function _setCifNote(input, r) {
    const id = input.name + '-anaf';
    document.getElementById(id)?.remove();
    const roDate = d => (d || '').split('-').reverse().join('.');
    const lines = [
        r.dataRadiere ? [`Radiată din ${roDate(r.dataRadiere)} (ANAF)`, 'warn']
            : r.inactiv ? [`Inactivă fiscal${r.dataInactivare ? ` din ${roDate(r.dataInactivare)}` : ''} (ANAF)`, 'warn'] : null,
        r.tvaIncasare ? ['TVA la încasare', 'info'] : null,
    ].filter(Boolean);
    if (!lines.length) return;
    const box = document.createElement('div');
    box.id = id;
    box.className = 'cif-note';
    box.dataset.cif = _cifKey(input.value);
    for (const [t, k] of lines) {
        const p = document.createElement('p');
        p.className = `cif-note__line is-${k}`;
        p.textContent = t;
        box.append(p);
    }
    input.closest('.form-group').append(box);
}
export function _syncCifNotes() {
    document.querySelectorAll('.cif-note').forEach(n => {
        const input = document.querySelector(`[name="${n.id.replace(/-anaf$/, '')}"]`);
        if (!input || _cifKey(input.value) !== n.dataset.cif) n.remove();
    });
}

export function _updateBRPanel() {
    _syncCifNotes();
    _revalidateIdFields();
    _ensureBRPanel();
    const panel = document.getElementById('br-panel');
    const summary = document.getElementById('br-panel-summary');
    const body = document.getElementById('br-panel-body');
    if (!panel || !summary || !body) return;

    // Rulează regulile
    const data = collectInvoiceDataForBR();
    const violations = runBRRules(data);
    mobileRefresh(violations);

    const fatals = violations.filter(v => v.severity === 'fatal').length;
    const errors = violations.filter(v => v.severity === 'error').length;
    const warnings = violations.filter(v => v.severity === 'warning').length;
    const totalIssues = fatals + errors + warnings;

    if (totalIssues === 0) {
        panel.classList.add('br-panel--hidden');
        panel.classList.remove('br-panel--errors');
        summary.className = 'br-panel__summary br-panel__summary--ok';
        summary.textContent = '✓ 0 erori BR, 0 warnings';
        body.innerHTML = '<p class="br-panel__empty">Toate verificările trecute.</p>';
        return;
    }

    panel.classList.remove('br-panel--hidden');
    panel.classList.toggle('br-panel--errors', (fatals + errors) > 0);

    // Summary text
    const parts = [];
    if (fatals > 0) parts.push(`${fatals} critice`);
    if (errors > 0) parts.push(`${errors} erori`);
    if (warnings > 0) parts.push(`${warnings} warning${warnings > 1 ? 's' : ''}`);
    summary.textContent = parts.join(' / ');
    summary.className = 'br-panel__summary ' + (
        (fatals + errors) > 0 ? 'br-panel__summary--errors' : 'br-panel__summary--warnings'
    );

    // Render items
    body.innerHTML = violations.map(v => {
        const sev = v.severity === 'fatal' ? 'fatal' : v.severity;
        return `<div class="br-panel__item br-panel__item--${sev}"
                     data-field-ref="${(v.fieldRef || '').replace(/"/g, '&quot;')}"
                     role="button" tabindex="0"
                     aria-label="${v.code}: ${v.message.replace(/"/g, '&quot;')}">
            <span class="br-panel__item-code">${v.code}</span>
            <span class="br-panel__item-msg">${_escapeHtml(v.message)}</span>
        </div>`;
    }).join('');

    // Wire click → scroll + highlight
    body.querySelectorAll('.br-panel__item').forEach(item => {
        const handler = () => {
            const ref = item.dataset.fieldRef;
            if (!ref) return;
            const found = document.querySelector(ref);
            if (!found) return;
            const target = revealField(found);
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            target.classList.remove('br-field-highlight');
            void target.offsetWidth; // reflow to restart animation
            target.classList.add('br-field-highlight');
            setTimeout(() => target.classList.remove('br-field-highlight'), 2100);
            target.focus?.();
        };
        item.addEventListener('click', handler);
        item.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handler(); }
        });
    });
}

/**
 * Mesajele ANAF („tipAssert=…; codEroare=BR-IC-02; localizareEroare=…; textEroare=[BR-IC-02]-An Invoice…”), lizibile:
 * „BR-IC-02: <mesajul aplicației în română>” când avem regula, altfel „cod: textEroare” fără prefixul [cod]-.
 */
export function anafReadable(messages) {
    let d = null;
    try { d = collectInvoiceDataForBR(); } catch { /* fără formular: textul ANAF */ }
    return messages.map(m => {
        const raw = String(m.message ?? m);
        const code = (raw.match(/codEroare=([^;]*)/) || [])[1]?.trim() || '';
        let text = ((raw.match(/textEroare=([\s\S]*?)(?:;\s*expresieValidata=|$)/) || [])[1] || raw)
            .replace(/^\s*\[[^\]]+\]\s*-?\s*/, '').replace(/\s+/g, ' ').trim();
        const rule = code && BR_RULES.find(r => r.code === code);
        if (rule) {
            try { text = typeof rule.message === 'function' ? rule.message(d) : rule.message; } catch { /* textul ANAF */ }
        }
        // client cu cod TVA străin: validarea ANAF caută CUI-ul în registrul român; la trimitere ROA pune extern=DA
        if (code === 'ERRIdentif' && /^(?!RO)[A-Z]{2}/i.test((d?.customerVAT || '').trim())) {
            text = 'ANAF nu găsește clientul străin în registrul român. Validarea ANAF nu are opțiunea extern; factura se trimite în SPV cu extern=DA.';
        }
        return code ? `${code}: ${text}` : text;
    });
}
