// Formularul facturii: articole, reduceri/taxe, rânduri TVA, modalități de plată, totaluri, prețuri cu TVA inclus,
// curs valutar, Stornează, validarea formularului. Mutat din script.js (beta-88, docs/plan-script-split.md pasul 5b).
import { formatter } from './formatter.js?v=0.9-beta-87';
import { Big, parseStrict, parseStrictOr, format2, setRaw, getRaw, markDirty, DP_QTY, DP_PRICE, DP_RATE, wireDatasetRaw } from './numeric.js?v=0.9-beta-70';
import { bnrFill, bnrCurrencyChanged, bnrTaxCurrencyTyped, bnrMarkManual } from './bnr.js?v=0.9-beta-77';
import { revealField, mobileOpenLine } from './mobile.js?v=0.9-beta-96';
import { VAT_TYPES, PAYMENT_MEANS_CODES, VAT_EXEMPTION_CODES, UNIT_CODES, CHARGE_REASON_CODES, ALLOWANCE_REASON_CODES, IDENTIFICATION_TYPES } from './codes.js?v=0.9-beta-80';
import { getXMLValue, finalXMLDoc } from './xml.js?v=0.9-beta-80';
import { showToast, _escapeHtml } from './dom.js?v=0.9-beta-87';
import { validateDateInput } from './dates.js?v=0.9-beta-85';
import { inclVat, netPrice, grossPrice, netOfGross, _rateOf, computeInvoice, calculateVATBreakdown, validateMath, isVATRegistered, isEmptyLineItem } from './totals.js?v=0.9-beta-86';
import { _updateBRPanel } from './br-panel.js?v=0.9-beta-96';
import { updateTaxTotals, fillXmlFromForm } from './xml-write.js?v=0.9-beta-87';
import { S, _markDirty } from './state.js?v=0.9-beta-88';

// Inline editing setup function
export function setupInlineEditing(element) {
    let originalValue;

    element.addEventListener('click', function() {
        this.setAttribute('contenteditable', 'true');
        // Store exact displayed value
        originalValue = this.textContent;
        this.focus();
    });

    element.addEventListener('blur', function() {
        this.setAttribute('contenteditable', 'false');
        if (this.textContent !== originalValue) {
            updateTotals();
        }
    });

    element.addEventListener('keydown', function(event) {
        if (event.key === 'Enter') {
            event.preventDefault();
            this.blur();
        }
    });
}

export function updateTotalDisplay(elementId, value) {
    const element = document.getElementById(elementId);
    if (element) {
        element.textContent = formatter.formatCurrency(formatter.parseNumber(value));
    }
}

export function displayTotals(totals) {
    // Actualizează toate totalurile cu formatare
    updateTotalDisplay('subtotal', totals.subtotal);
    updateTotalDisplay('totalAllowances', totals.allowances);
    updateTotalDisplay('totalCharges', totals.charges);
    updateTotalDisplay('netAmount', totals.netAmount);
    updateTotalDisplay('vat', totals.totalVat);
    updateTotalDisplay('total', totals.total);

    // Actualizează defalcarea TVA dacă există
    const container = document.getElementById('vatBreakdownRows');
    if (container) {
        // reținem scutirile (cod/motiv) pe cotă+tip și rândurile adăugate manual înainte de reconstruire
        const kept = new Map();
        const manualRows = [];
        container.querySelectorAll('.vat-row').forEach(r => {
            const type = r.querySelector('.vat-type').value;
            const rate = getRaw(r.querySelector('.vat-rate')).toFixed(2);
            const code = r.querySelector('.vat-exemption-code')?.value || '';
            const reason = r.querySelector('.vat-exemption-reason')?.value || '';
            kept.set(`${rate}-${type}`, { code, reason });
            if (r.dataset.manual) {
                manualRows.push({ id: r.id, rate, type, code, reason,
                    base: getRaw(r.querySelector('.vat-base')).toFixed(2),
                    amount: getRaw(r.querySelector('.vat-amount')).toFixed(2) });
            }
        });
        container.innerHTML = '';
        if (totals.vatBreakdown) {
            totals.vatBreakdown.forEach((data, key) => {
                const [rate, type] = key.split('-');
                const ex = kept.get(key) || {};
                addVATBreakdownRow(
                    formatter.parseNumber(rate),
                    data.baseAmount,
                    data.vatAmount,
                    type,
                    null,
                    ex.code || '',
                    ex.reason || ''
                );
            });
        }
        manualRows.forEach(m => {
            addVATBreakdownRow(formatter.parseNumber(m.rate), m.base, m.amount, m.type, m.id, m.code, m.reason);
            document.getElementById(m.id).dataset.manual = '1';
        });
    }
}

export function validateVATExemption() {
    const vatRows = document.querySelectorAll('.vat-row');
    let isValid = true;
    
    vatRows.forEach(row => {
        const vatType = row.querySelector('.vat-type').value;
        if (['E', 'K', 'G', 'AE', 'O'].includes(vatType)) {
            const exemptionCodeInput = row.querySelector('.vat-exemption-code');
            const exemptionReasonInput = row.querySelector('.vat-exemption-reason');
            const exemptionCode = exemptionCodeInput?.value;
            const exemptionReason = exemptionReasonInput?.value;
            
            // Pentru neplătitori de TVA (tip O), verificăm să aibă valorile corecte
            if (vatType === 'O') {
                if (exemptionCode !== 'VATEX-EU-O') {
                    isValid = false;
                    exemptionCodeInput?.classList.add('invalid');
                }
            }
            // Pentru celelalte tipuri de scutire, trebuie să aibă cel puțin unul dintre câmpuri completat
            else if (!exemptionCode && !exemptionReason) {
                isValid = false;
                exemptionCodeInput?.classList.add('invalid');
                exemptionReasonInput?.classList.add('invalid');
            } else {
                exemptionCodeInput?.classList.remove('invalid');
                exemptionReasonInput?.classList.remove('invalid');
            }
        }
    });

    return isValid;
}

export function addDynamicVatExemptionCode(vatType, exemptionCode, exemptionReason) {
    if (!vatType || !exemptionCode) return;
    
    if (vatType === 'E') {
        // Verifică dacă codul există deja
        const exists = VAT_EXEMPTION_CODES.E.some(e => e.code === exemptionCode);
        if (!exists) {
            VAT_EXEMPTION_CODES.E.push({
                code: exemptionCode,
                reason: exemptionReason || exemptionCode
            });
        }
    } else if (!VAT_EXEMPTION_CODES[vatType]) {
        // Adaugă un nou tip de TVA dacă nu există
        VAT_EXEMPTION_CODES[vatType] = {
            code: exemptionCode,
            reason: exemptionReason || exemptionCode
        };
    }
}

// Create allowance charge HTML
export function createAllowanceChargeHTML(index, charge) {
    return `
        <div class="allowance-charge" data-index="${index}">
            <div class="grid">
                <div class="form-group">
                    <label class="form-label">Tip</label>
                    <select class="form-input" name="chargeType${index}" data-change="updateReasonCodeOptions(${index})">
                        <option value="true" ${charge.isCharge ? 'selected' : ''}>Taxă</option>
                        <option value="false" ${!charge.isCharge ? 'selected' : ''}>Reducere</option>
                    </select>
                </div>
                <div class="form-group">
                    <label class="form-label">Cod Motiv</label>
                    <select class="form-input" name="chargeReasonCode${index}">
                        ${createReasonCodeOptions(charge.isCharge, charge.reasonCode)}
                    </select>
                </div>
                <div class="form-group">
                    <label class="form-label">Motiv</label>
                    <input type="text" class="form-input" name="chargeReason${index}" 
                           value="${_escapeHtml(charge.reason || '')}">
                </div>
                <div class="form-group">
                    <label class="form-label">Valoare<span class="iv"> cu TVA</span></label>
                    <input type="text" inputmode="decimal" class="form-input num" name="chargeAmount${index}"
                           value="${_escapeHtml(charge.amount)}" data-change="updateTotals()">
                </div>
                <div class="form-group m-rare">
                    <label class="form-label" title="Opțional: suma la care se aplică procentul reducerii/taxei. Nu schimbă totalul; în XML se scriu baza și procentul.">Bază (pentru %)<span class="iv"> cu TVA</span></label>
                    <input type="text" inputmode="decimal" class="form-input num" name="chargeBaseAmount${index}"
                           value="${_escapeHtml(charge.baseAmount)}" data-change="updateTotals()">
                </div>
                <div class="form-group">
                    <label class="form-label">Tip TVA</label>
                    <select class="form-input" name="chargeVatType${index}">
                        ${Object.entries(VAT_TYPES).map(([key, value]) => 
                            `<option value="${key}" ${key === charge.vatTypeId ? 'selected' : ''}>${value}</option>`
                        ).join('')}
                    </select>
                </div>
                <div class="form-group">
                    <label class="form-label">Cotă TVA (%)</label>
                    <input type="text" inputmode="decimal" class="form-input num" name="chargeVatRate${index}"
                           value="${_escapeHtml(charge.vatRate)}" ${charge.vatTypeId !== 'S' ? 'disabled' : ''}>
                </div>
                <button type="button" class="m-more-btn" data-m-more>Mai multe</button>
            </div>
            <button type="button" class="button button-small button-danger remove-line-item" data-click="removeAllowanceCharge(${index})">
                ✕
            </button>
        </div>
    `;
}

export function createReasonCodeOptions(isCharge, selectedCode = '') {
    const codes = isCharge ? CHARGE_REASON_CODES : ALLOWANCE_REASON_CODES;
    return Object.entries(codes)
        .map(([code, description]) => 
            `<option value="${code}" ${code === selectedCode ? 'selected' : ''}>${description} (${code})</option>`
        ).join('');
}

window.updateReasonCodeOptions = function(index) {
    const chargeTypeSelect = document.querySelector(`[name="chargeType${index}"]`);
    const reasonCodeSelect = document.querySelector(`[name="chargeReasonCode${index}"]`);
    const reasonInput = document.querySelector(`[name="chargeReason${index}"]`);
    
    const isCharge = chargeTypeSelect.value === 'true';
    reasonCodeSelect.innerHTML = createReasonCodeOptions(isCharge);
    
    // Update reason text based on selected code
    const selectedCode = reasonCodeSelect.value;
    const codes = isCharge ? CHARGE_REASON_CODES : ALLOWANCE_REASON_CODES;
    reasonInput.value = codes[selectedCode] || '';
}

// Create line item HTML
export function createLineItemHTML(index, description = '', quantity = '1', price = '0', vatRate = '21', 
    unitCode = 'EA', vatTypeId = 'S', itemDescription = '', lineDiscount = '0', discountReasonCode = '') {
    
    return `
        <div class="line-item" data-index="${index}">
            <button type="button" class="m-line-head" aria-expanded="false"></button>
            <div class="grid">
                <div class="form-group">
                    <label class="form-label">Denumire</label>
                    <div class="description-wrapper">
                        <input type="text" class="form-input" name="description${index}" value="${_escapeHtml(description)}"
                               autocomplete="off" data-catalog-input="${index}">
                    </div>
                </div>
                <div class="form-group m-half">
                    <label class="form-label">Cantitate</label>
                    <div class="num-wrap">
                    <input type="text" class="form-input num" name="quantity${index}"
                        value="${_escapeHtml(quantity)}" data-change="updateTotals()">
                    <span class="num-step"><button type="button" tabindex="-1" data-step="1" aria-label="Crește cu 1">▲</button><button type="button" tabindex="-1" data-step="-1" aria-label="Scade cu 1">▼</button></span></div>
                </div>
                <div class="form-group m-half">
                    <label class="form-label">UM</label>
                    <select class="form-input" name="unit${index}">
                        ${createUnitCodeOptionsHTML(unitCode)}
                    </select>
                </div>
                <div class="form-group m-half">
                    <label class="form-label">Preț<span class="iv"> cu TVA</span></label>
                    <div class="num-wrap">
                    <input type="text" inputmode="decimal" class="form-input num" name="price${index}"
                        value="${_escapeHtml(price)}" data-change="updateTotals()">
                    <span class="num-step"><button type="button" tabindex="-1" data-step="1" aria-label="Crește cu 1">▲</button><button type="button" tabindex="-1" data-step="-1" aria-label="Scade cu 1">▼</button></span></div>
                </div>
                <div class="form-group m-rare l-disc">
                    <label class="form-label">Discount<span class="iv"> cu TVA</span></label>
                    <div class="num-wrap">
                    <input type="text" inputmode="decimal" class="form-input num" name="lineDiscount${index}"
                        value="${_escapeHtml(lineDiscount)}" data-change="updateTotals()">
                    <span class="num-step"><button type="button" tabindex="-1" data-step="1" aria-label="Crește cu 1">▲</button><button type="button" tabindex="-1" data-step="-1" aria-label="Scade cu 1">▼</button></span></div>
                </div>
                <div class="form-group m-rare l-reason">
                    <label class="form-label">Cod Motiv Reducere</label>
                    <select class="form-input" name="discountReasonCode${index}" ${lineDiscount == 0 ? 'disabled' : ''}>
                        ${createLineDiscountReasonOptions(discountReasonCode)}
                    </select>
                </div>
                <div class="form-group m-half l-vat">
                    <label class="form-label" for="vatCombo${index}">TVA</label>
                    <div class="vat-combo-wrap">
                        <select class="form-input vat-combo" id="vatCombo${index}" data-vat-combo="${index}"></select>
                        <input type="text" inputmode="decimal" class="form-input num vat-custom" data-vat-custom="${index}"
                               placeholder="%" aria-label="Altă cotă TVA (%)" hidden>
                    </div>
                </div>
                <div class="form-group l-vat-src">
                    <label class="form-label">Tip TVA</label>
                    <select class="form-input" name="vatType${index}" data-change="handleVatTypeChange(${index})">
                        ${Object.entries(VAT_TYPES).map(([key, value]) => 
                            `<option value="${key}" ${key === vatTypeId ? 'selected' : ''}>${value}</option>`
                        ).join('')}
                    </select>
                </div>
                <div class="form-group l-vat-src">
                    <label class="form-label">Cotă TVA (%)</label>
                    <input type="number" step="1" inputmode="decimal" class="form-input num" name="vatRate${index}"
                        value="${_escapeHtml(vatRate)}" data-change="updateTotals()">
                </div>
            </div>

            <div class="line-total-row">
                <span class="line-total-label">Total linie:</span>
                <span class="line-total-value mono" data-line-total-index="${index}">0,00</span>
                <span class="iv line-total-iv">cu TVA</span>
                <span class="badge" data-line-badge-index="${index}"></span>
            </div>

            <div class="optional-details-toggle">
                <button type="button" class="button button-secondary"
                    data-click="toggleOptionalDetails(${index})">
                    ▼ Detalii Suplimentare
                </button>
                <button type="button" class="button button-secondary"
                        data-click="window.saveLineToLocalCatalog(${index})"
                        title="Salvează articolul curent în catalogul local (IndexedDB)">
                    Salvează în catalog
                </button>
            </div>

            <div class="optional-details" id="optionalDetails${index}" style="display: none;">
                <div class="optional-details-content">
                    <div class="form-group description-group">
                        <label class="form-label">Descriere</label>
                        <textarea class="form-input" name="itemDescription${index}" rows="2">${_escapeHtml(itemDescription)}</textarea>
                    </div>
                    <div class="identifications-container" id="identifications${index}">
                        <div class="identifications-header">
                            <h4>Coduri de Identificare</h4>
                            <div class="identification-buttons">
                                ${Object.entries(IDENTIFICATION_TYPES).map(([type, info]) => `
                                    <button type="button" class="button button-small" 
                                            data-click="window.addIdentification(${index}, '${type}')">
                                        + ${info.label}
                                    </button>
                                `).join('')}
                            </div>
                        </div>
                        <div class="identifications-list"></div>
                    </div>
                </div>
            </div>

            <button type="button" class="button button-small button-danger remove-line-item" data-click="removeLineItem(${index})">
                ✕
            </button>
        </div>
    `;
}

export function createLineDiscountReasonOptions(selectedCode = '') {
    return Object.entries(ALLOWANCE_REASON_CODES)
        .map(([code, description]) => 
            `<option value="${code}" ${code === selectedCode ? 'selected' : ''}>${description} (${code})</option>`
        ).join('');
}

// Add VAT breakdown row
export let _vatRowCounter = 0;

export function addVATBreakdownRow(rate, baseAmount, vatAmount, vatType = 'S', existingRowId = null, exemptionCode = '', exemptionReason = '') {
    const container = document.getElementById('vatBreakdownRows');
    // ID unic chiar dacă mai multe rânduri sunt create în același ms (Date.now()
    // singur cauza coliziuni → querySelector(#id) pică pe primul match și
    // dataset.raw al rândurilor noi era fie suprascris, fie nesetat → BR-CO-15
    // false positive după Recalculează Totaluri.
    const rowId = existingRowId || `vat-row-${Date.now()}-${++_vatRowCounter}`;

    const rowHtml = `
        <div class="vat-row" id="${rowId}">
            <div class="total-row">
                <div class="vat-inputs">
                    <label>Tip</label>
                    <select class="form-input vat-type" data-change="window.updateVATRow('${rowId}', 'manual')">
                        ${Object.entries(VAT_TYPES).map(([key, value]) =>
                            `<option value="${key}" ${key === vatType ? 'selected' : ''}>${value}</option>`
                        ).join('')}
                    </select>
                    <label>Cotă %</label>
                    <input type="text" inputmode="decimal" class="form-input vat-rate num" value="${_escapeHtml(rate)}"
                           data-change="window.updateVATRow('${rowId}', 'manual')">
                    <label>Bază</label>
                    <input type="text" class="form-input vat-base num" value="${_escapeHtml(baseAmount)}"
                           data-change="window.updateVATRow('${rowId}', 'manual')">
                    <label>TVA</label>
                    <input type="text" class="form-input vat-amount num" value="${_escapeHtml(vatAmount)}"
                           data-change="window.updateVATRowFromAmount('${rowId}')">
                    <span class="badge vat-amount-badge"></span>
                </div>
                <div class="vat-exemption ${['E', 'K', 'G', 'O', 'AE'].includes(vatType) ? '' : 'hidden'}">
                    <div class="form-group">
                        <label>Cod Scutire:</label>
                        <select class="form-input vat-exemption-code" data-change="window.updateExemptionReason('${rowId}')">
                            ${generateExemptionCodeOptions(vatType, exemptionCode)}
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Motiv Scutire:</label>
                        <input type="text" class="form-input vat-exemption-reason" value="${_escapeHtml(exemptionReason)}"
                               placeholder="Motiv scutire TVA">
                    </div>
                </div>
                <button type="button" class="button button-small button-danger delete-identification"
                        data-click="window.removeVATRow('${rowId}')">✕</button>
            </div>
        </div>
    `;

    container.insertAdjacentHTML('beforeend', rowHtml);

    // PR-E E1: seed dataset.raw pentru rate/base/amount + wire blur listeners.
    const rateEl = document.querySelector(`#${rowId} .vat-rate`);
    const baseEl = document.querySelector(`#${rowId} .vat-base`);
    const amountEl = document.querySelector(`#${rowId} .vat-amount`);
    [
        { el: rateEl, val: rate, decimals: DP_RATE },
        { el: baseEl, val: baseAmount, decimals: 2 },
        { el: amountEl, val: vatAmount, decimals: 2 }
    ].forEach(f => {
        if (!f.el) return;
        const big = parseStrict(f.val);
        if (big !== null) setRaw(f.el, big, f.decimals);
        wireDatasetRaw(f.el, f.decimals);
    });

    // Add event listener for VAT type changes
    const vatTypeSelect = document.querySelector(`#${rowId} .vat-type`);
    vatTypeSelect.addEventListener('change', () => {
        const exemptionContainer = document.querySelector(`#${rowId} .vat-exemption`);
        const newVatType = vatTypeSelect.value;

        if (['E', 'K', 'G', 'O', 'AE'].includes(newVatType)) {
            exemptionContainer.classList.remove('hidden');

            // Update exemption code options
            const codeSelect = document.querySelector(`#${rowId} .vat-exemption-code`);
            codeSelect.innerHTML = generateExemptionCodeOptions(newVatType);

            // Set default values
            const defaultExemption = getDefaultExemption(newVatType);
            if (defaultExemption) {
                codeSelect.value = defaultExemption.code;
                document.querySelector(`#${rowId} .vat-exemption-reason`).value = defaultExemption.reason;
            }
        } else {
            exemptionContainer.classList.add('hidden');
        }
    });
}

export function generateExemptionCodeOptions(vatType, selectedCode = '') {
    if (vatType === 'E') {
        return VAT_EXEMPTION_CODES.E.map(exemption => 
            `<option value="${exemption.code}" ${exemption.code === selectedCode ? 'selected' : ''}>
                ${exemption.code || 'Scutit'}
            </option>`
        ).join('');
    } else if (vatType === 'K' || vatType === 'G' || vatType === 'AE' || vatType === 'O') {
        const exemption = VAT_EXEMPTION_CODES[vatType];
        return `<option value="${exemption.code}" selected>${exemption.code}</option>`;
    }
    return '<option value="">-</option>';
}

export function getDefaultExemption(vatType) {
    if (vatType === 'E') {
        return VAT_EXEMPTION_CODES.E[0];
    }
    return VAT_EXEMPTION_CODES[vatType];
}

// Add this to window object
window.updateExemptionReason = function(rowId) {
    const row = document.getElementById(rowId);
    if (!row) return;
    
    const vatType = row.querySelector('.vat-type').value;
    const codeSelect = row.querySelector('.vat-exemption-code');
    const reasonInput = row.querySelector('.vat-exemption-reason');
    
    if (vatType === 'E') {
        const selectedExemption = VAT_EXEMPTION_CODES.E.find(e => e.code === codeSelect.value);
        if (selectedExemption) {
            reasonInput.value = selectedExemption.reason;
        }
    } else if (vatType === 'K' || vatType === 'G' || vatType === 'AE') {
        reasonInput.value = VAT_EXEMPTION_CODES[vatType].reason;
    }
};

// Toggle optional details
window.toggleOptionalDetails = function(index) {
    const optionalDetails = document.getElementById(`optionalDetails${index}`);
    const button = optionalDetails.previousElementSibling.querySelector('button');
    
    const open = optionalDetails.style.display === 'none';
    optionalDetails.style.display = open ? 'block' : 'none';
    button.innerHTML = (open ? '▲' : '▼') + ' Detalii Suplimentare';
    optionalDetails.closest('.line-item').classList.toggle('m-more-open', open);
}

// Form validation
export function validateForm(silent = false) {
    let isValid = true;
    let firstInvalidField = null;

    // Validare câmpuri existente...
    const requiredFields = [
        'invoiceNumber',
        'issueDate',
        'dueDate',
        'supplierName',
        'supplierVAT',
        'customerName',
    ];

    requiredFields.forEach(fieldName => {
        const field = document.querySelector(`[name="${fieldName}"]`);
        if (!field || !field.value.trim()) {
            field.classList.add('invalid');
            isValid = false;
            if (!firstInvalidField)
                firstInvalidField = field;
        } else {
            field.classList.remove('invalid');
        }
    });

    // Adaugă validarea TVA
    const vatExemptionValid = validateVATExemption();
    if (!vatExemptionValid) {
        isValid = false;
        if (!silent) {
            alert('Vă rugăm să completați codul și/sau motivul scutirii de TVA pentru toate categoriile care necesită această informație.');
        }
    }

    // Restul validărilor existente...
    const lineItems = document.querySelectorAll('.line-item');
    if (lineItems.length === 0) {
        isValid = false;
        if (!silent) {
            alert('Este necesară cel puțin o linie în factură');
        }
        return false;
    }

    lineItems.forEach((item, index) => {
        const quantity = parseStrict(document.querySelector(`[name="quantity${index}"]`).value) ?? NaN;
        const price = parseStrict(document.querySelector(`[name="price${index}"]`).value) ?? NaN;
        const description = document.querySelector(`[name="description${index}"]`).value;

        if (!description.trim()) {
            document.querySelector(`[name="description${index}"]`).classList.add('invalid');
            isValid = false;
        }
        if (isNaN(quantity)) {
            document.querySelector(`[name="quantity${index}"]`).classList.add('invalid');
            isValid = false;
        }
        if (isNaN(price)) {
            document.querySelector(`[name="price${index}"]`).classList.add('invalid');
            isValid = false;
        }
    });

    const dateInputs = document.querySelectorAll('.date-input');
    dateInputs.forEach(input => {
        if (!validateDateInput(input)) {
            isValid = false;
            if (!firstInvalidField) firstInvalidField = input;
        }
    });

    // Validare curs valutar dacă este cazul
    const taxCurrencyCode = document.querySelector('[name="taxCurrencyCode"]').value.trim();
    const documentCurrencyCode = document.querySelector('[name="documentCurrencyCode"]').value.trim();
    
    if (taxCurrencyCode && taxCurrencyCode !== documentCurrencyCode) {
        const exchangeRate = document.querySelector('[name="exchangeRate"]');
        if (!exchangeRate || !exchangeRate.value || parseStrictOr(exchangeRate.value).lte(0)) {
            exchangeRate.classList.add('invalid');
            isValid = false;
            if (!firstInvalidField) {
                firstInvalidField = exchangeRate;
            }
        } else {
            exchangeRate.classList.remove('invalid');
        }
    }

    if (!isValid && !silent) {
        if (firstInvalidField) {
            revealField(firstInvalidField).focus();
        }
        alert('Vă rugăm să completați toate câmpurile obligatorii');
    }

    return isValid;
}

// Handling VAT type changes
window.handleVatTypeChange = function(index) {
    const vatTypeSelect = document.querySelector(`[name="vatType${index}"]`);
    const vatRateInput = document.querySelector(`[name="vatRate${index}"]`);
    
    // Furnizorul fără RO poate avea și linii cu TVA (CUI-ul se scrie ca BT-32)
    {
        vatTypeSelect.disabled = false;
        
        switch(vatTypeSelect.value) {
            case 'O':  // Pentru neplătitori
                setRaw(vatRateInput, '0', 2);
                vatRateInput.disabled = true;
                break;
            case 'AE':  // Taxare inversă
            case 'K':   // Livrare intracomunitară
            case 'G':   // Export
            case 'Z':   // Cotă 0%
            case 'E':   // Scutit
                setRaw(vatRateInput, '0', 2);
                vatRateInput.disabled = true;
                break;
            case 'S':   // Standard
                setRaw(vatRateInput, '21', 2);
                vatRateInput.disabled = false;
                break;
        }
    }
    
    updateTotals();
}

export function handleChargeVatTypeChange(index) {
    const vatTypeSelect = document.querySelector(`[name="chargeVatType${index}"]`);
    const vatRateInput = document.querySelector(`[name="chargeVatRate${index}"]`);
    
    if (!vatTypeSelect || !vatRateInput) return;
    
    // Furnizorul fără RO poate avea și linii cu TVA (CUI-ul se scrie ca BT-32)
    {
        vatTypeSelect.disabled = false;
        
        switch(vatTypeSelect.value) {
            case 'O':  // Pentru neplătitori
                setRaw(vatRateInput, '0', 2);
                vatRateInput.disabled = true;
                break;
            case 'AE':  // Taxare inversă
            case 'K':   // Livrare intracomunitară
            case 'G':   // Export
            case 'Z':   // Cotă 0%
            case 'E':   // Scutit
                setRaw(vatRateInput, '0', 2);
                vatRateInput.disabled = true;
                break;
            case 'S':   // Standard
                setRaw(vatRateInput, '21', 2);
                vatRateInput.disabled = false;
                break;
        }
    }
    
    // Clear manual edits and refresh
    S.manualVatRows.clear();
    refreshTotals();
}

// Funcție pentru actualizarea tuturor categoriilor TVA când se modifică codul fiscal
export function updateAllVATTypes() {
    const isNotVATRegistered = !isVATRegistered();
    
    // Actualizează toate liniile de articole
    document.querySelectorAll('.line-item').forEach((item, index) => {
        const vatTypeSelect = item.querySelector(`[name="vatType${index}"]`);
        const vatRateInput = item.querySelector(`[name="vatRate${index}"]`);
        
        if (isNotVATRegistered) {
            vatTypeSelect.disabled = false;
        } else {
            vatTypeSelect.disabled = false;
            // Restabilește valorile implicite pentru plătitori
            if (vatTypeSelect.value === 'O') {
                vatTypeSelect.value = 'S';
                setRaw(vatRateInput, '21', 2);
                vatRateInput.disabled = false;
            }
        }
    });

    _syncInclVatToggle();
    // Actualizează breakdown-ul TVA
    updateVATBreakdown();
    refreshTotals();
}

// XML modifications
export function addUnitCode(code) {
    if (!UNIT_CODES.has(code)) {
        UNIT_CODES.set(code, `${code} (${code})`);
    }
}

export function createUnitCodeOptionsHTML(selectedCode = 'EA') {
    return Array.from(UNIT_CODES.entries())
        .map(([code, description]) => 
            `<option value="${_escapeHtml(code)}" ${code === selectedCode ? 'selected' : ''}>${_escapeHtml(description)}</option>`
        )
        .join('');
}

window.toggleDelivery = function(open) {
    const fields = document.getElementById('deliveryFields');
    const btn = document.getElementById('btnToggleDelivery');
    if (!fields || !btn) return;
    const show = typeof open === 'boolean' ? open : fields.style.display === 'none';
    fields.style.display = show ? '' : 'none';
    btn.textContent = show ? '▲ Ascunde' : '▼ Afișează';
};

export let _paymentMeansCount = 0;

export function createPaymentMeansRowHTML(index, code = '30', iban = '') {
    const options = Object.entries(PAYMENT_MEANS_CODES)
        .map(([val, label]) =>
            `<option value="${val}" ${val === String(code) ? 'selected' : ''}>${val} — ${label}</option>`)
        .join('');

    return `
        <div class="payment-means-row" data-pm-index="${index}">
            <div class="payment-means-grid">
                <div class="form-group">
                    <label class="form-label">Cod Modalitate</label>
                    <select class="form-input" name="paymentMeansCode${index}">${options}</select>
                </div>
                <div class="form-group">
                    <label class="form-label">IBAN</label>
                    <input type="text" class="form-input mono" name="paymentMeansIBAN${index}"
                           value="${_escapeHtml(iban)}" placeholder="RO49AAAA1B31007593840000" autocapitalize="characters" spellcheck="false" autocomplete="off" style="text-align:left">
                </div>
                <button type="button" class="button button-small button-danger"
                        data-click="window.removePaymentMeansRow(${index})" style="align-self:flex-end">✕</button>
            </div>
        </div>
    `;
}

export function addPaymentMeansRow(code = '30', iban = '') {
    const container = document.getElementById('paymentMeansRows');
    if (!container) return;
    const index = _paymentMeansCount++;
    container.insertAdjacentHTML('beforeend', createPaymentMeansRowHTML(index, code, iban));
    _updateBRPanel();
}

export function removePaymentMeansRow(index) {
    const row = document.querySelector(`.payment-means-row[data-pm-index="${index}"]`);
    if (row) row.remove();
    _updateBRPanel();
}

export function populatePaymentMeans(xmlDoc) {
    const container = document.getElementById('paymentMeansRows');
    if (!container) return;
    container.innerHTML = '';
    _paymentMeansCount = 0;

    const pmElements = xmlDoc.querySelectorAll('cac\\:PaymentMeans, PaymentMeans');
    pmElements.forEach(pmEl => {
        const code = getXMLValue(pmEl, 'cbc\\:PaymentMeansCode, PaymentMeansCode') || '30';
        const iban = getXMLValue(pmEl, 'cac\\:PayeeFinancialAccount cbc\\:ID, PayeeFinancialAccount ID') || '';
        addPaymentMeansRow(code, iban);
    });
}

// PR-E E1: helper care setează dataset.raw + wire blur normalize pe toate
// input-urile numerice ale unei linii de factură. Se apelează după
// insertAdjacentHTML, când DOM-ul există.
export function seedNumericRawForLineItem(index, raw) {
    const fields = [
        { name: 'quantity', decimals: DP_QTY, value: raw.quantity },
        { name: 'price', decimals: DP_PRICE, value: raw.price },
        { name: 'lineDiscount', decimals: 2, value: raw.lineDiscount },
        { name: 'vatRate', decimals: DP_RATE, value: raw.vatRate },
    ];
    fields.forEach(f => {
        const input = document.querySelector(`[name="${f.name}${index}"]`);
        if (!input) return;
        const big = parseStrict(f.value);
        // raw canonic (punct) + afișaj ro-RO (1.234,56)
        if (big !== null) setRaw(input, big, f.decimals);
        wireDatasetRaw(input, f.decimals);
    });
}

// PR-E E1: idem pentru allowance/charge.
export function seedNumericRawForCharge(index, raw) {
    const fields = [
        { name: 'chargeAmount', decimals: 2, value: raw.amount },
        { name: 'chargeBaseAmount', decimals: 2, value: raw.baseAmount },
        { name: 'chargeVatRate', decimals: DP_RATE, value: raw.vatRate },
    ];
    fields.forEach(f => {
        const input = document.querySelector(`[name="${f.name}${index}"]`);
        if (!input) return;
        const big = parseStrict(f.value);
        if (big !== null) setRaw(input, big, f.decimals);
        wireDatasetRaw(input, f.decimals);
    });
}

export function setupAllowanceChargeListeners(index) {
    const chargeAmountInput = document.querySelector(`[name="chargeAmount${index}"]`);
    const chargeTypeInput = document.querySelector(`[name="chargeType${index}"]`);
    const chargeVatTypeInput = document.querySelector(`[name="chargeVatType${index}"]`);
    const chargeVatRateInput = document.querySelector(`[name="chargeVatRate${index}"]`);
    const reasonCodeSelect = document.querySelector(`[name="chargeReasonCode${index}"]`);
    const reasonInput = document.querySelector(`[name="chargeReason${index}"]`);
    
    // Add change listeners to all inputs
    [chargeAmountInput, chargeTypeInput, chargeVatTypeInput, chargeVatRateInput].forEach(input => {
        if (input) {
            input.addEventListener('change', () => {
                S.manualVatRows.clear();
                refreshTotals();
            });
        }
    });
    
    // Add reason code change listener
    if (reasonCodeSelect) {
        reasonCodeSelect.addEventListener('change', () => {
            const isCharge = chargeTypeInput.value === 'true';
            const codes = isCharge ? CHARGE_REASON_CODES : ALLOWANCE_REASON_CODES;
            reasonInput.value = codes[reasonCodeSelect.value] || '';
        });
    }
    
    // Special handling for VAT type changes
    if (chargeVatTypeInput) {
        chargeVatTypeInput.addEventListener('change', () => handleChargeVatTypeChange(index));
    }
}

export function addChargeVatTypeChangeListener(index) {
    const vatTypeSelect = document.querySelector(`[name="chargeVatType${index}"]`);
    if (vatTypeSelect) {
        vatTypeSelect.addEventListener('change', function() {
            handleChargeVatTypeChange(index);
            // Force refresh of VAT breakdown
            displayVATBreakdown();
            updateTotals();
        });
    }
}

export function displayAllowanceCharges(charges) {
    const container = document.getElementById('allowanceCharges');
    container.innerHTML = '<h2 class="section-title">Reduceri și Taxe Suplimentare <button type="button" class="button button-small" data-click="addAllowanceCharge()">Adaugă Reducere/Taxă</button></h2>';

    charges.forEach((charge, index) => {
        const html = createAllowanceChargeHTML(index, charge);
        container.insertAdjacentHTML('beforeend', html);
        // PR-E E1: seed dataset.raw + wire blur listeners.
        seedNumericRawForCharge(index, {
            amount: charge.amount,
            baseAmount: charge.baseAmount,
            vatRate: charge.vatRate
        });
    });
}

export function addAllowanceCharge() {
    const container = document.getElementById('allowanceCharges');
    const index = document.querySelectorAll('.allowance-charge').length;

    // Create new charge with default values
    const newCharge = {
        isCharge: true,
        reasonCode: 'TV',
        reason: 'Cheltuieli transport',
        amount: 0,
        vatRate: isVATRegistered() ? 21.0 : 0,
        vatTypeId: isVATRegistered() ? 'S' : 'O'
    };

    // Add the HTML
    const html = createAllowanceChargeHTML(index, newCharge);
    container.insertAdjacentHTML('beforeend', html);

    // PR-E E1: seed dataset.raw + wire blur listeners.
    seedNumericRawForCharge(index, {
        amount: newCharge.amount,
        baseAmount: newCharge.baseAmount,
        vatRate: newCharge.vatRate
    });

    // Setup event listeners
    setupAllowanceChargeListeners(index);
    if (newCharge.vatTypeId === 'O') document.querySelector(`[name="chargeVatRate${index}"]`).disabled = true;

    // Force refresh of totals and VAT
    refreshTotals();
}

export function removeAllowanceCharge(index) {
    const charge = document.querySelector(`.allowance-charge[data-index="${index}"]`);
    if (charge) {
        // Remove the element
        charge.remove();
        
        // Renumber remaining charges
        renumberAllowanceCharges();
        
        // Clear manual edits and refresh totals
        S.manualVatRows.clear();
        refreshTotals();
    }
}

export function renumberAllowanceCharges() {
    document.querySelectorAll('.allowance-charge').forEach((charge, newIndex) => {
        // Update data-index
        charge.dataset.index = newIndex;
        reindexHandlers(charge, newIndex);
        
        // Update all input names
        charge.querySelectorAll('input, select').forEach(input => {
            const name = input.getAttribute('name');
            if (name) {
                const baseName = name.replace(/\d+$/, '');
                input.setAttribute('name', baseName + newIndex);
            }
        });
    });
}

export function addLineItem() {
    const container = document.getElementById('lineItems');
    const index = document.querySelectorAll('.line-item').length;
    
    // Linie nouă: 21% la furnizor cu RO; fără RO pornește ca neplătitor (0%), dar categoria se poate schimba
    const defaultVatType = isVATRegistered() ? 'S' : 'O';
    const defaultVatRate = isVATRegistered() ? '21' : '0';
    
    const lineItemHtml = createLineItemHTML(index, '', '1', '0', defaultVatRate, 'EA', defaultVatType);
    container.insertAdjacentHTML('beforeend', lineItemHtml);

    const newItem = container.lastElementChild;
    const vatTypeSelect = newItem.querySelector(`[name="vatType${index}"]`);

    // PR-E E1: seed dataset.raw + wire blur listeners.
    seedNumericRawForLineItem(index, {
        quantity: '1', price: '0', lineDiscount: '0', vatRate: defaultVatRate
    });

    if (defaultVatType === 'O') {
        newItem.querySelector(`[name="vatRate${index}"]`).disabled = true;
    }

    // Adăugăm event handlers pentru noua linie
    handleLineItemChange(index);
    
    S.manualVatRows.clear();
    mobileOpenLine(newItem);
    refreshTotals();
}

// Rulează fn fără rândurile complet goale (scoase temporar din formular, apoi puse la loc).
export function withoutEmptyLines(fn, notify = false) {
    const empties = Array.from(document.querySelectorAll('.line-item')).filter(isEmptyLineItem);
    if (!empties.length) return fn();
    const marks = empties.map(el => { const m = document.createComment(''); el.replaceWith(m); return [m, el]; });
    renumberLineItems();
    refreshTotals();
    if (notify) showToast('Rândul gol a fost ignorat la salvare', 'warning');
    try {
        return fn();
    } finally {
        marks.forEach(([m, el]) => m.replaceWith(el));
        renumberLineItems();
        refreshTotals();
    }
}

export function removeLineItem(index) {
    const lineItem = document.querySelector(`.line-item[data-index="${index}"]`);
    if (lineItem) {
        const parent = lineItem.parentNode, next = lineItem.nextSibling;
        const name = lineItem.querySelector('[name^="description"]')?.value.trim();
        lineItem.remove();
        renumberLineItems();
        S.manualVatRows.clear(); // Clear manual edits
        refreshTotals(); // Recalculate all totals
        _markDirty();
        // „Anulează”: articolul (cu valorile lui) se pune la loc, în aceeași poziție
        showToast(name ? `Articol șters: ${name}` : 'Articol șters', 'info', '', {
            label: 'Anulează',
            onClick: () => {
                parent.insertBefore(lineItem, next && next.parentNode === parent ? next : null);
                renumberLineItems();
                S.manualVatRows.clear();
                refreshTotals();
            },
        });
    }
}

export function handleLineItemChange(index) {
    const quantityInput = document.querySelector(`[name="quantity${index}"]`);
    const priceInput = document.querySelector(`[name="price${index}"]`);
    const discountInput = document.querySelector(`[name="lineDiscount${index}"]`);
    const reasonCodeSelect = document.querySelector(`[name="discountReasonCode${index}"]`);
    
    // Handler pentru schimbarea discount-ului
    discountInput?.addEventListener('input', function() {
        const discountValue = Number(parseStrictOr(this.value, '0').toString());
        if (reasonCodeSelect) {
            reasonCodeSelect.disabled = discountValue == 0;  // activat pentru orice valoare nenulă
            // Dacă discount != 0 și nu e selectat niciun cod, selectăm codul implicit
            if (discountValue != 0 && !reasonCodeSelect.value) {
                reasonCodeSelect.value = '95'; // Cod implicit pentru reducere
            }
        }
        updateTotals();
    });

    // Handlers pentru cantitate și preț
    quantityInput?.addEventListener('change', updateTotals);
    priceInput?.addEventListener('change', () => {
        if (moveNegativePriceToQuantity(index)) {
            showToast('Prețul unitar nu poate fi negativ: semnul minus a fost mutat pe cantitate.', 'warning');
        }
        updateTotals();
    });

    moveNegativePriceToQuantity(index);
    // Force refresh
    updateTotals();
}

// BR-27: prețul unitar nu poate fi negativ; minusul trece pe cantitate, totalul liniei rămâne același.
export function moveNegativePriceToQuantity(index) {
    const priceInput = document.querySelector(`[name="price${index}"]`);
    const quantityInput = document.querySelector(`[name="quantity${index}"]`);
    if (!priceInput || !quantityInput) return false;
    // la 'change' dataset.raw nu e încă actualizat (se face la blur), deci citim value
    const price = parseStrict(priceInput.value) ?? getRaw(priceInput);
    if (price.gte(0)) return false;
    setRaw(priceInput, price.abs(), DP_PRICE);
    setRaw(quantityInput, (parseStrict(quantityInput.value) ?? getRaw(quantityInput)).times(-1), DP_QTY);
    return true;
}

export function handleStorno() {
    // A6: populează câmpurile BillingReference cu datele facturii curente
    // înainte de negare (referința facturii originale pentru nota de credit).
    const currentInvoiceNumber = document.querySelector('[name="invoiceNumber"]')?.value || '';
    const currentIssueDate = document.querySelector('[name="issueDate"]')?.value || '';
    const billingRefIdInput = document.querySelector('[name="billingRefId"]');
    const billingRefDateInput = document.querySelector('[name="billingRefDate"]');
    if (billingRefIdInput && !billingRefIdInput.value && currentInvoiceNumber) {
        billingRefIdInput.value = currentInvoiceNumber;
    }
    if (billingRefDateInput && !billingRefDateInput.value && currentIssueDate) {
        billingRefDateInput.value = currentIssueDate;
    }

    // Storno = factură 380 cu cantități negative; 381 doar la alegerea manuală a tipului.
    const typeSelect = document.querySelector('[name="invoiceTypeCode"]');
    if (typeSelect) typeSelect.value = '380';

    // PR-A11: folosim getRaw/setRaw/markDirty (numeric.js), nu Number/parseFloat
    // pentru a păstra dataset.raw consistent cu input.value după negare.
    document.querySelectorAll('.line-item').forEach((item, index) => {
        const quantityInput = document.querySelector(`[name="quantity${index}"]`);
        if (!quantityInput) return;
        setRaw(quantityInput, getRaw(quantityInput).times(-1), DP_QTY);
        markDirty(quantityInput);
    });

    document.querySelectorAll('.allowance-charge').forEach((item, index) => {
        const amountInput = document.querySelector(`[name="chargeAmount${index}"]`);
        if (!amountInput) return;
        setRaw(amountInput, getRaw(amountInput).times(-1), 2);
        markDirty(amountInput);
    });

    document.querySelectorAll('.vat-row').forEach(row => {
        const baseInput = row.querySelector('.vat-base');
        const amountInput = row.querySelector('.vat-amount');

        if (baseInput) {
            setRaw(baseInput, getRaw(baseInput).times(-1), 2);
            markDirty(baseInput);
        }

        if (amountInput) {
            setRaw(amountInput, getRaw(amountInput).times(-1), 2);
            markDirty(amountInput);
        }
    });

    S.manualVatRows.clear();
    refreshTotals();
    
    if (S.invoice) {
        updateTaxTotals(S.invoice);
    }
}

export function updateTotals() {
    displayTotals(computeInvoice());
    // PR-A11: refresh badge-uri math validation după displayTotals.
    validateMath();
    // PR-BR: actualizează panelul de validare BR live pe orice editare.
    _updateBRPanel();
}

export const refreshTotals = updateTotals;

export function _setInclVatState(on) {
    const box = document.getElementById('pricesInclVat');
    if (box) box.checked = on;
    document.body.classList.toggle('incl-vat', on);
}

/**
 * Pornește/oprește „Prețuri cu TVA inclus”. Cu convert, prețurile, discounturile și reducerile/taxele
 * se rescriu în noul mod (pornit: round2(net × (1 + cotă)); oprit: prețul fără TVA cu 6 zecimale).
 */
export function setPricesInclVat(on, convert = true) {
    const was = document.body.classList.contains('incl-vat');
    if (convert && was !== on) {
        const conv = (el, rate, dp) => {
            if (!el) return;
            const v = getRaw(el);
            setRaw(el, on ? grossPrice(v, rate) : dp === 2 ? netOfGross(v, rate) : netPrice(v, rate), dp);
        };
        document.querySelectorAll('.line-item').forEach((item, i) => {
            const { rate } = _rateOf(document.querySelector(`[name="vatType${i}"]`), document.querySelector(`[name="vatRate${i}"]`));
            conv(document.querySelector(`[name="price${i}"]`), rate, DP_PRICE);
            conv(document.querySelector(`[name="lineDiscount${i}"]`), rate, 2);
        });
        document.querySelectorAll('.allowance-charge').forEach((item, i) => {
            const { rate } = _rateOf(document.querySelector(`[name="chargeVatType${i}"]`), document.querySelector(`[name="chargeVatRate${i}"]`));
            conv(document.querySelector(`[name="chargeAmount${i}"]`), rate, 2);
            conv(document.querySelector(`[name="chargeBaseAmount${i}"]`), rate, 2);
        });
    }
    _setInclVatState(on);
    S.manualVatRows.clear();
    updateTotals();
}

/** Comutatorul apare doar la furnizorul plătitor de TVA; la neplătitor se oprește. */
export function _syncInclVatToggle() {
    const label = document.getElementById('inclVatToggle');
    if (label) label.hidden = !isVATRegistered();
    if (!isVATRegistered() && inclVat()) setPricesInclVat(false);
}

/** Starea implicită a comutatorului, din profilul furnizorului. */
export function _applyProfileInclVat(profile) {
    _syncInclVatToggle();
    if (isVATRegistered()) setPricesInclVat(!!profile?.pricesInclVat);
}

window.updateVATRow = function(rowId, source) {
    const row = document.getElementById(rowId);
    if (!row) return;

    const typeSelect = row.querySelector('.vat-type');
    const rateInput = row.querySelector('.vat-rate');
    const baseInput = row.querySelector('.vat-base');
    const amountInput = row.querySelector('.vat-amount');
    
    if (source === 'manual') {
        S.manualVatRows.add(rowId);
        // Keep existing values, just update totals
        updateTotalVAT();
        return;
    }
    
    // Only calculate VAT amount for non-manual updates
    if (!S.manualVatRows.has(rowId)) {
        // PR-E E4: Big.js pentru calcul VAT.
        const type = typeSelect.value;
        const rate = getRaw(rateInput);
        const base = getRaw(baseInput);

        let calculatedAmountBig;
        if (type === 'S') {
            calculatedAmountBig = base.times(rate).div(100).round(2, 1);
        } else {
            calculatedAmountBig = new Big('0');
        }
        const calculatedAmount = Number(calculatedAmountBig.toFixed(2));
        setRaw(amountInput, calculatedAmountBig, 2);

        updateTotalVAT();
        refreshTotals();
    }
};

window.updateVATRowFromAmount = function(rowId) {
    const row = document.getElementById(rowId);
    if (!row) return;

    // Just mark as manually edited and update the totals
    // Do not recalculate base amount
    S.manualVatRows.add(rowId);

    const amountInput = row.querySelector('.vat-amount');
    if (amountInput) {
        // PR-E E1+E4: parse strict, sync dataset.raw, format display.
        const valueBig = parseStrictOr(amountInput.value, '0');
        setRaw(amountInput, valueBig, 2);
    }

    updateTotalVAT();
};

window.removeVATRow = function(rowId) {
    const row = document.getElementById(rowId);
    if (row) {
        S.manualVatRows.delete(rowId);
        row.remove();
        updateTotalVAT();
    }
};

window.addVATRate = function() {
    const container = document.getElementById('vatBreakdownRows');
    addVATBreakdownRow(21, 0, 0);
    container.lastElementChild.dataset.manual = '1';
    updateTotalVAT();
};

export function updateTotalVAT() {
    // PR-E E4: Big.js. Citește din dataset.raw → fallback parseStrict pe value.
    const totalVatBig = Array.from(document.querySelectorAll('.vat-amount'))
        .reduce((sum, input) => sum.plus(getRaw(input)), new Big('0'));

    document.getElementById('vat').textContent = format2(totalVatBig);

    const netAmountBig = parseStrictOr(document.getElementById('netAmount').textContent, '0');
    const total = netAmountBig.plus(totalVatBig);
    document.getElementById('total').textContent = format2(total);

    // TVA editat de mână schimbă totalul: badge-uri, erori BR, bara de jos și rezumatul de pe mobil
    validateMath();
    _updateBRPanel();
}

export function updateVATBreakdown() {
    // Șterge și reconstruiește rândurile TVA
    const container = document.getElementById('vatBreakdownRows');
    if (!container) return;

    container.innerHTML = '';
    const { vatBreakdown } = calculateVATBreakdown();
    
    vatBreakdown.forEach((data, key) => {
        const [rate, type] = key.split('-');
        addVATBreakdownRow(
            formatter.parseNumber(rate),
            data.baseAmount,
            data.vatAmount,
            type
        );
    });
}

export function displayVATBreakdown(xmlDoc = null) {
    const container = document.getElementById('vatBreakdownRows');
    if (!container) return;

    // Clear container
    container.innerHTML = '';

    // If XML is provided, use its VAT breakdown
    if (xmlDoc && S.originalTotals && S.originalTotals.vatBreakdown) {
        S.originalTotals.vatBreakdown.forEach((vat, index) => {
            addVATBreakdownRow(
                vat.percent,
                vat.taxableAmount,
                vat.taxAmount,
                vat.type,
                `vat-row-${index}`,
                vat.exemptionCode,
                vat.exemptionReason
            );
        });
    } else {
        // Calculate current VAT breakdown
        const { vatBreakdown } = calculateVATBreakdown();
        vatBreakdown.forEach((data, key) => {
            const [rate, type] = key.split('-');
            addVATBreakdownRow(
                formatter.parseNumber(rate),
                data.baseAmount,
                data.vatAmount,
                type
            );
        });
    }
}

/** Scrie tot formularul în documentul XML (date, părți, linii, totaluri) — folosit la salvare și la Factură Nouă cu păstrare. */
export const _bnrFilled = () => { updateTotals(); _updateBRPanel(); };

export let _updateExchangeRateField = () => {};

export function addExchangeRateField() {
    const taxCurrencyInput = document.querySelector('[name="taxCurrencyCode"]');
    const documentCurrencyInput = document.querySelector('[name="documentCurrencyCode"]');
    
    function updateExchangeRateVisibility() {
        const taxCurrency = taxCurrencyInput.value.toUpperCase();
        const documentCurrency = documentCurrencyInput.value.toUpperCase();
        
        let exchangeRateContainer = document.getElementById('exchangeRateContainer');
        if (taxCurrency && taxCurrency !== documentCurrency) {
            if (!exchangeRateContainer) {
                const container = document.createElement('div');
                container.id = 'exchangeRateContainer';
                container.className = 'form-group';
                container.innerHTML = `
                    <label class="form-label">Curs Valutar ${_escapeHtml(documentCurrency)}/${_escapeHtml(taxCurrency)}</label>
                    <input type="number" class="form-input mono" name="exchangeRate" 
                           step="0.0001" min="0" value="" 
                           data-change="refreshTotals()">
                `;
                taxCurrencyInput.parentNode.after(container);
            } else {
                // Update label if currencies changed
                const label = exchangeRateContainer.querySelector('label');
                label.textContent = `Curs Valutar ${_escapeHtml(documentCurrency)}/${_escapeHtml(taxCurrency)}`;
            }
        } else if (exchangeRateContainer) {
            exchangeRateContainer.remove();
        }
    }

    _updateExchangeRateField = updateExchangeRateVisibility;
    taxCurrencyInput.addEventListener('input', () => { bnrTaxCurrencyTyped(); updateExchangeRateVisibility(); });
    // Monedă Factură în valută: Monedă TVA RON și cursul BNR (js/bnr.js)
    documentCurrencyInput.addEventListener('input', () => {
        bnrCurrencyChanged();
        updateExchangeRateVisibility();
        bnrFill({ force: true, onFilled: _bnrFilled });
    });
    document.addEventListener('input', (e) => { if (e.isTrusted && e.target.name === 'exchangeRate') bnrMarkManual(e.target); });
    // Altă Dată a Emiterii: cursul noii date, doar dacă nu e scris de mână (Pikaday trimite și el 'change')
    document.querySelector('[name="issueDate"]')?.addEventListener('change', () => bnrFill({ onFilled: _bnrFilled }));
    
    // Initial check
    updateExchangeRateVisibility();
}

export function renumberLineItems() {
    document.querySelectorAll('.line-item').forEach((item, newIndex) => {
        item.dataset.index = newIndex;
        
        item.querySelectorAll('input, select').forEach(input => {
            const name = input.getAttribute('name');
            if (name) {
                const baseName = name.replace(/\d+$/, '');
                input.setAttribute('name', baseName + newIndex);
            }
        });
        reindexHandlers(item, newIndex);
    });
}

// după ștergere, data-click/data-change/id/data-* rămân pe indexul vechi: le aliniem la noul index
export function reindexHandlers(root, newIndex) {
    root.querySelectorAll('[data-click], [data-change], [id], [data-catalog-input], [data-line-total-index], [data-line-badge-index]').forEach(el => {
        for (const a of ['data-click', 'data-change']) {
            const v = el.getAttribute(a);
            if (v) el.setAttribute(a, v.replace(/\((\d+)/, `(${newIndex}`));
        }
        if (/^(optionalDetails|identifications)\d+$/.test(el.id)) el.id = el.id.replace(/\d+$/, newIndex);
        for (const a of ['data-catalog-input', 'data-line-total-index', 'data-line-badge-index']) {
            if (el.hasAttribute(a)) el.setAttribute(a, newIndex);
        }
    });
}

// Textul XML trimis la ANAF (Validare, PDF ANAF) și ținut pe fișier în modul multi-fișier.
/**
 * Serializează starea curentă a formularului în XML string.
 * Atenție: mutează S.invoice in-place (la fel ca saveXML).
 * @returns {string|null} XML string sau null dacă nu există factură.
 */
export function _currentXMLString() {
    return withoutEmptyLines(_currentXMLStringCore);
}
export function _currentXMLStringCore() {
    if (!S.invoice) return null;
    const xmlDoc = S.invoice;
    fillXmlFromForm(xmlDoc);
    // fără formatXML (serializeXML): ce pleacă la ANAF rămâne ca până acum
    const serializer = new XMLSerializer();
    let xmlString = serializer.serializeToString(finalXMLDoc(xmlDoc));
    if (!xmlString.startsWith('<?xml')) {
        xmlString = '<?xml version="1.0" encoding="UTF-8"?>\n' + xmlString;
    }
    return xmlString;
}
