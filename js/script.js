import { formatter } from './formatter.js?v=0.9-beta-87';
import { Big, parseStrict, parseStrictOr, format2, formatDp, setRaw, getRaw, markDirty, DP_QTY, DP_PRICE, DP_RATE, wireDatasetRaw } from './numeric.js?v=0.9-beta-70';
import { getJSON, setJSON } from './storage.js?v=0.9-beta-76';
import JSZip from './vendor/jszip.mjs';
import { validateCIF } from './validation/cif.js?v=0.9-beta-70';
import { validateIBAN } from './validation/iban.js?v=0.9-beta-70';
import { runBRRules } from './validation/br-ro.js?v=0.9-beta-75';
import { probeReceiver, sendErrorsTo, anafValidate, anafCifLookup, anafPdf } from './anaf.js?v=0.9-beta-74';
import { bnrFill, bnrCurrencyChanged, bnrTaxCurrencyTyped, bnrMarkManual } from './bnr.js?v=0.9-beta-77';
import { catalogAdd, catalogSearch } from './catalog.js?v=0.9-beta-76';
import { revealField, mobileOpenLine, mobileAfterLoad, mobileStartWizard } from './mobile.js?v=0.9-beta-79';
import { _seqRead, _seqWrite, _seqAdvanceIfUsed, _seqFormat } from './numbering.js?v=0.9-beta-81';
import { VAT_TYPES, INVOICE_TYPES, PAYMENT_MEANS_CODES, VAT_EXEMPTION_CODES, UNIT_CODES, CHARGE_REASON_CODES, ALLOWANCE_REASON_CODES, IDENTIFICATION_TYPES } from './codes.js?v=0.9-beta-80';
import { getXMLValue, formatXML, creditNoteToInvoiceDoc, finalXMLDoc, serializeXML } from './xml.js?v=0.9-beta-80';
import { showXmlDiff } from './xmldiff.js?v=0.9-beta-84';
import { showToast, _escapeHtml, handleError } from './dom.js?v=0.9-beta-87';
import { formatDateToRomanian, createDatePicker, validateDateInput, restrictDateInput } from './dates.js?v=0.9-beta-85';
import { initializeLocationSelectors, bucharestSector } from './locations.js?v=0.9-beta-85';
import { parseIdentifications } from './identifications.js?v=0.9-beta-87';
import { inclVat, netPrice, grossPrice, netOfGross, _rateOf, lineAmounts, computeInvoice, calculateVATBreakdown, validateMath, isVATRegistered, isEmptyLineItem } from './totals.js?v=0.9-beta-86';
import { buildInvoicePdf } from './pdf.js?v=0.9-beta-70';
import { getBranding, setBranding, MODELS, openBrandingDialog, onBrandingChange } from './branding.js?v=0.9-beta-76';
import { InvoicePrintHandler } from './print.js?v=0.9-beta-87';
import { _setFieldError, _clearFieldError, _wireCIFValidation, collectInvoiceDataForBR, _setCifNote, _updateBRPanel } from './br-panel.js?v=0.9-beta-87';
import { createEmptyInvoice, fillXmlFromForm, updateTaxTotals } from './xml-write.js?v=0.9-beta-87';



// Global variables
let currentInvoice = null;
let originalTotals = null;
let manuallyEditedVatRows = new Set();

// PR-A14: Multi-XML bulk state
let _multiXmlFiles = [];   // [{name, content, orig, dirty}]
// Fișierul XML încărcat, așa cum a venit ({name, xml}): „XML ▾ → Diferențe față de …”. Orice alt parseXML îl uită.
let _xmlOrig = null;
function _setXmlOrig(v) {
    _xmlOrig = v;
    const btn = document.getElementById('btnXml');
    if (!btn) return;
    btn.hidden = !v;
    document.body.classList.toggle('has-xml-orig', !!v);
    const it = document.getElementById('btnXmlDiff');
    if (it) it.querySelector('small').textContent = v ? `față de ${v.name}` : '';
}
let _activeFileIdx = -1;   // index în _multiXmlFiles (-1 = single-file mode)
let _loadingFile = false;  // suprimă dirty events cât timp parseXML populează formularul

// Initialize event listeners
document.addEventListener('DOMContentLoaded', async function() {
    document.getElementById('fileInput').addEventListener('change', handleFileSelect);
    setupDragAndDrop();
    initializeUI();
    
    if (!currentInvoice) {
        currentInvoice = createEmptyInvoice();
    }

    const totalElements = [
        'subtotal', 'totalAllowances', 'totalCharges', 
        'netAmount', 'vat', 'total'
    ];
    
    totalElements.forEach(elementId => {
        const element = document.getElementById(elementId);
        setupInlineEditing(element);
    });

    // Add currency code validation
    const currencyInputs = document.querySelectorAll('[name="documentCurrencyCode"], [name="taxCurrencyCode"]');
    currencyInputs.forEach(input => {
        input.addEventListener('input', function(e) {
            // Convert to uppercase
            this.value = this.value.toUpperCase();
            // Remove any non-letter characters
            this.value = this.value.replace(/[^A-Z]/g, '');
            // Limit to 3 characters
            if (this.value.length > 3) {
                this.value = this.value.slice(0, 3);
            }
        });
    });
    
    // Make document currency code required
    const documentCurrencyInput = document.querySelector('[name="documentCurrencyCode"]');
    if (documentCurrencyInput) {
        documentCurrencyInput.required = true;
    }    

    const supplierVATInput = document.querySelector('[name="supplierVAT"]');
    if (supplierVATInput) {
        supplierVATInput.addEventListener('change', function() {
            updateAllVATTypes();
        });
    }
        
    addExchangeRateField();

    initializeLocationSelectors();  
    
    // Verifică dacă avem parametru XML în URL
    const urlParams = new URLSearchParams(window.location.search);
    const xmlFileName = urlParams.get('xml');
    
    if (xmlFileName) {
        try {
            // Încarcă XML-ul din fișierul temporar
            const response = await fetch('temp/' + xmlFileName);
            if (response.ok) {
                const xmlContent = await response.text();
                parseXML(xmlContent);
                _setXmlOrig({ name: xmlFileName, xml: xmlContent });

                // Curăță fișierul temporar
                fetch('receiver.php?cleanup=' + xmlFileName)
                    .catch(error => console.error('Eroare la ștergerea fișierului temporar:', error));
            }
        } catch (error) {
            console.error('Eroare la încărcarea XML:', error);
        }
    }

    // Pre-populare număr factură din secvență dacă câmpul e gol — înainte de addLineItem(),
    // care recalculează erorile BR (altfel apare „lipsește numărul” deși e completat)
    const numEl = document.querySelector('[name="invoiceNumber"]');
    if (numEl && !numEl.value) {
        const seq = _seqRead();
        numEl.value = _seqFormat(seq);
    }

    if (!document.querySelector('.line-item')) {
        addLineItem();
        document.getElementById('br-panel')?.classList.add('br-panel--hidden'); // panoul apare doar după prima editare
    }

    // Memorie, ciornă, backup (js/app/). Dacă modulul nu pornește, editorul merge ca până acum.
    import('./app/index.js?v=0.9-beta-87').catch(err => { window.efacturaAppFailed = true; console.warn('[app] modulul nou nu a pornit:', err); });
});

// Initialize event listeners for existing line items
document.querySelectorAll('.line-item').forEach((item, index) => {
    handleLineItemChange(index);
});

// Inline editing setup function
function setupInlineEditing(element) {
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

function updateTotalDisplay(elementId, value) {
    const element = document.getElementById(elementId);
    if (element) {
        element.textContent = formatter.formatCurrency(formatter.parseNumber(value));
    }
}

function displayTotals(totals) {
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

function validateVATExemption() {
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

function addDynamicVatExemptionCode(vatType, exemptionCode, exemptionReason) {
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

// Event delegation for dynamic elements
document.addEventListener('click', function(event) {
    const target = event.target;
    
    if (target.matches('.delete-line-item')) {
        const lineItem = target.closest('.line-item');
        if (lineItem) {
            removeLineItem(parseInt(lineItem.dataset.index));
        }
    }
    
    if (target.matches('.delete-allowance-charge')) {
        const charge = target.closest('.allowance-charge');
        if (charge) {
            removeAllowanceCharge(parseInt(charge.dataset.index));
        }
    }
});

// File handling functions

// ZIP magic bytes: "PK\x03\x04" — local file header signature.
async function isZipFile(file) {
    if (!file || file.size < 4) return false;
    const head = await file.slice(0, 4).arrayBuffer();
    const b = new Uint8Array(head);
    return b[0] === 0x50 && b[1] === 0x4B && b[2] === 0x03 && b[3] === 0x04;
}

// Încarcă un fișier (XML simplu sau ZIP cu un XML eFactura înăuntru).
// Detectează ZIP pe magic bytes (PK\x03\x04). Fallback la text() pentru XML.
async function loadInvoiceFile(file) {
    if (!file) return;
    try {
        if (await isZipFile(file)) {
            const buf = await file.arrayBuffer();
            const zip = await JSZip.loadAsync(buf);
            const xmlEntries = Object.values(zip.files).filter(f => !f.dir && f.name.toLowerCase().endsWith('.xml'));
            if (xmlEntries.length === 0) {
                alert('Arhiva ZIP nu conține niciun fișier .xml.');
                return;
            }
            // Primul .xml din arhivă (sortat după nume pentru determinism).
            xmlEntries.sort((a, b) => a.name.localeCompare(b.name));
            const xmlContent = await xmlEntries[0].async('string');
            parseXML(xmlContent);
            _setXmlOrig({ name: xmlEntries[0].name.split('/').pop(), xml: xmlContent });
        } else {
            const xmlContent = await file.text();
            parseXML(xmlContent);
            _setXmlOrig({ name: file.name, xml: xmlContent });
        }
    } catch (err) {
        console.error('Eroare la încărcarea fișierului:', err);
        alert('Nu s-a putut încărca fișierul: ' + (err && err.message ? err.message : err));
    }
}

function handleFileSelect(event) {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    if (files.length === 1) {
        loadInvoiceFile(files[0]);
    } else {
        loadMultipleFiles(Array.from(files));
    }
    // Reset input so same file(s) can be re-selected
    event.target.value = '';
}

// ─────────────────────────────────────────────────────────
// PR-A14: Multi-XML bulk mode
// ─────────────────────────────────────────────────────────

/**
 * Citește conținutul text al unui fișier XML sau al primului XML dintr-un ZIP.
 * @param {File} file
 * @returns {Promise<string|null>} conținut XML sau null la eroare
 */
async function _readFileContent(file) {
    try {
        if (await isZipFile(file)) {
            const buf = await file.arrayBuffer();
            const zip = await JSZip.loadAsync(buf);
            const xmlEntries = Object.values(zip.files)
                .filter(f => !f.dir && f.name.toLowerCase().endsWith('.xml'));
            if (xmlEntries.length === 0) return null;
            xmlEntries.sort((a, b) => a.name.localeCompare(b.name));
            return await xmlEntries[0].async('string');
        } else {
            return await file.text();
        }
    } catch (err) {
        console.error('_readFileContent:', file.name, err);
        return null;
    }
}

/**
 * Încarcă mai multe fișiere XML/ZIP în modul bulk.
 * - Citește fișierele async cu yield între ele (responsivitate UI).
 * - Aplică limitarea la 50 de fișiere, cu toast de avertizare.
 * - Afișează sidebar-ul și încarcă primul fișier în formular.
 * @param {File[]} files
 */
async function loadMultipleFiles(files) {
    const MAX = 50;
    const existing = _multiXmlFiles.length;
    const available = Math.max(0, MAX - existing);
    let dropped = 0;

    if (files.length > available) {
        dropped = files.length - available;
        files = files.slice(0, available);
    }

    if (files.length === 0) {
        if (dropped > 0) {
            showToast(`Limita de ${MAX} fișiere atinsă — ${dropped} fișier(e) ignorat(e).`, 'warning');
        }
        return;
    }

    // Citire async cu yield între iterații
    const newEntries = [];
    for (const file of files) {
        const content = await _readFileContent(file);
        if (content !== null) {
            newEntries.push({ name: file.name, content, orig: content, dirty: false });
        }
        // yield pentru ca UI să rămână responsiv
        await new Promise(r => setTimeout(r, 0));
    }

    if (newEntries.length === 0) {
        showToast('Niciun fișier XML valid găsit.', 'error');
        return;
    }

    const wasEmpty = _multiXmlFiles.length === 0;
    _multiXmlFiles.push(...newEntries);

    if (dropped > 0) {
        showToast(`Limita de ${MAX} fișiere: ${dropped} fișier(e) ignorat(e).`, 'warning');
    }

    // Prima activare: dacă nu era niciun fișier activ sau era single-file mode
    if (wasEmpty) {
        _activeFileIdx = 0;
    }
    // Altfel păstrăm indexul activ curent

    _renderXmlSidebar();
    _activateFile(_activeFileIdx, false /* nu salva — tocmai am intrat în bulk mode */);
}

/**
 * Salvează starea curentă a formularului înapoi în _multiXmlFiles[idx].content.
 * Apelat înaintea switch-ului de fișier.
 */
function _saveCurrentFileState() {
    if (_activeFileIdx < 0 || _activeFileIdx >= _multiXmlFiles.length) return;
    const xml = _currentXMLString();
    if (xml) {
        _multiXmlFiles[_activeFileIdx].content = xml;
    }
}

/**
 * Activează fișierul la indexul dat: parsează XML-ul în formular.
 * @param {number} idx
 * @param {boolean} [saveFirst=true] dacă să salveze starea fișierului activ înainte de switch
 */
function _activateFile(idx, saveFirst = true) {
    if (idx < 0 || idx >= _multiXmlFiles.length) return;

    if (saveFirst && _activeFileIdx >= 0 && _activeFileIdx !== idx) {
        _saveCurrentFileState();
    }

    _activeFileIdx = idx;
    const entry = _multiXmlFiles[idx];

    _loadingFile = true;
    parseXML(entry.content);
    _setXmlOrig({ name: entry.name, xml: entry.orig ?? entry.content });
    // Suprimă dirty events generate de popularea formularului
    queueMicrotask(() => { _loadingFile = false; });

    _renderXmlSidebar();
}

/**
 * Marchează fișierul activ ca dirty (modificat).
 * Apelat din event delegation pe formularul de editare.
 */
function _markActiveDirty() {
    if (_loadingFile) return;
    if (_activeFileIdx < 0 || _activeFileIdx >= _multiXmlFiles.length) return;
    if (_multiXmlFiles[_activeFileIdx].dirty) return; // deja marcat
    _multiXmlFiles[_activeFileIdx].dirty = true;
    _updateSidebarItem(_activeFileIdx);
}

/** Redă întregul sidebar cu lista de fișiere. */
function _renderXmlSidebar() {
    const hasBulk = _multiXmlFiles.length >= 2;
    document.body.classList.toggle('has-xml-sidebar', hasBulk);

    if (!hasBulk) {
        const old = document.getElementById('xml-sidebar');
        if (old) old.remove();
        return;
    }

    let sidebar = document.getElementById('xml-sidebar');
    if (!sidebar) {
        sidebar = document.createElement('div');
        sidebar.id = 'xml-sidebar';
        sidebar.setAttribute('role', 'navigation');
        sidebar.setAttribute('aria-label', 'Fișiere XML');
        document.body.insertBefore(sidebar, document.body.firstChild);
    }

    sidebar.innerHTML = '';

    // Header
    const hdr = document.createElement('div');
    hdr.className = 'xml-sidebar-header';
    hdr.textContent = `Fișiere (${_multiXmlFiles.length})`;
    sidebar.appendChild(hdr);

    // Items
    const list = document.createElement('ul');
    list.className = 'xml-sidebar-list';
    _multiXmlFiles.forEach((entry, idx) => {
        const li = _buildSidebarItem(entry, idx);
        list.appendChild(li);
    });
    sidebar.appendChild(list);
}

/** Construiește un <li> pentru un fișier din sidebar. */
function _buildSidebarItem(entry, idx) {
    const li = document.createElement('li');
    li.className = 'xml-sidebar-item' + (idx === _activeFileIdx ? ' is-active' : '');
    li.dataset.idx = idx;
    li.title = entry.name;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'xml-sidebar-item-name';
    nameSpan.textContent = entry.name;

    const dirtyDot = document.createElement('span');
    dirtyDot.className = 'xml-sidebar-dirty' + (entry.dirty ? ' is-dirty' : '');
    dirtyDot.title = entry.dirty ? 'Modificat (nesalvat)' : '';
    dirtyDot.setAttribute('aria-hidden', 'true');

    li.appendChild(nameSpan);
    li.appendChild(dirtyDot);

    li.addEventListener('click', () => {
        if (idx === _activeFileIdx) return;
        _activateFile(idx, true);
    });

    return li;
}

/** Actualizează doar un item din sidebar (fără re-render complet). */
function _updateSidebarItem(idx) {
    const sidebar = document.getElementById('xml-sidebar');
    if (!sidebar) return;
    const list = sidebar.querySelector('.xml-sidebar-list');
    if (!list) return;
    const items = list.querySelectorAll('.xml-sidebar-item');
    if (!items[idx]) return;
    const entry = _multiXmlFiles[idx];
    const old = items[idx];
    const replacement = _buildSidebarItem(entry, idx);
    list.replaceChild(replacement, old);
}

// Expune pe window pentru butonul "Salvează XML" în bulk mode
window.saveCurrentFileAndMark = function() {
    if (_activeFileIdx < 0) return;
    _saveCurrentFileState();
    _multiXmlFiles[_activeFileIdx].dirty = false;
    _updateSidebarItem(_activeFileIdx);
};

// ─────────────────────────────────────────────────────────

// Drag-and-drop: acceptă XML sau ZIP la drop pe oriunde în pagină.
function setupDragAndDrop() {
    const target = document.body;
    const prevent = (e) => { e.preventDefault(); e.stopPropagation(); };
    ['dragenter', 'dragover'].forEach(ev => {
        target.addEventListener(ev, (e) => {
            if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
                prevent(e);
                e.dataTransfer.dropEffect = 'copy';
                target.classList.add('drag-over');
            }
        });
    });
    ['dragleave', 'dragend'].forEach(ev => {
        target.addEventListener(ev, (e) => {
            if (e.target === target) target.classList.remove('drag-over');
        });
    });
    target.addEventListener('drop', (e) => {
        if (!e.dataTransfer || !e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
        prevent(e);
        target.classList.remove('drag-over');
        const files = Array.from(e.dataTransfer.files);
        if (files.length === 1) {
            loadInvoiceFile(files[0]);
        } else {
            loadMultipleFiles(files);
        }
    });
}

// Modificări nesalvate: orice tastare a utilizatorului în formular; se șterg la salvarea XML
// și la încărcarea/crearea unei facturi. Cu modificări, închiderea paginii cere confirmare.
let _unsaved = false;
/** Prima modificare după o salvare: butonul „Salvează” (js/app/) trece înapoi pe „de salvat”. */
function _markDirty() {
    if (_unsaved) return;
    _unsaved = true;
    document.dispatchEvent(new CustomEvent('efactura:dirty'));
}
document.addEventListener('input', (e) => { if (e.isTrusted && e.target.closest?.('#invoiceForm')) _markDirty(); });
document.addEventListener('change', (e) => { if (e.isTrusted && e.target.closest?.('#invoiceForm')) _markDirty(); });
window.addEventListener('beforeunload', (e) => {
    if (!_unsaved) return;
    e.preventDefault();
    e.returnValue = '';
});

function parseXML(xmlContent) {
    _unsaved = false;
    _setXmlOrig(null);
    try {
        const parser = new DOMParser();
        let xmlDoc = parser.parseFromString(xmlContent, "text/xml");
        
        const parserError = xmlDoc.querySelector('parsererror');
        if (parserError) {
            throw new Error('Eroare la parsarea XML: ' + parserError.textContent);
        }
        if (xmlDoc.documentElement.localName === 'CreditNote') xmlDoc = creditNoteToInvoiceDoc(xmlDoc);

        // Extrage și adaugă codurile de scutire din TaxTotal
        const taxSubtotals = xmlDoc.querySelectorAll('cac\\:TaxSubtotal, TaxSubtotal');
        taxSubtotals.forEach(subtotal => {
            const taxCategory = subtotal.querySelector('cac\\:TaxCategory, TaxCategory');
            if (taxCategory) {
                const vatType = getXMLValue(taxCategory, 'cbc\\:ID, ID');
                const exemptionCode = getXMLValue(taxCategory, 'cbc\\:TaxExemptionReasonCode, TaxExemptionReasonCode');
                const exemptionReason = getXMLValue(taxCategory, 'cbc\\:TaxExemptionReason, TaxExemptionReason');
                
                if (vatType && exemptionCode) {
                    addDynamicVatExemptionCode(vatType, exemptionCode, exemptionReason);
                }
            }
        });

        currentInvoice = xmlDoc;
        manuallyEditedVatRows.clear();

        // XML-ul are prețuri fără TVA: comutatorul pornește oprit (Factură Nouă cu „Păstrează” îl repune)
        _setInclVatState(false);
        populateBasicDetails(xmlDoc);
        populatePartyDetails(xmlDoc);
        populateBillingReference(xmlDoc);
        populateDelivery(xmlDoc);
        populatePaymentMeans(xmlDoc);
        populateAllowanceCharges(xmlDoc);
        populateLineItems(xmlDoc);
        storeOriginalTotals(xmlDoc);
        restoreOriginalTotals();
        displayVATBreakdown(xmlDoc);
        _syncInclVatToggle();

        // PR-A11: după ce toate elementele sunt populate, rulează math
        // validation pentru a popula badge-urile (per-line + per-VAT-row + footer).
        validateMath();

        // PR-BR: inițializează panelul de validare după load XML.
        _updateBRPanel();
        mobileAfterLoad();
        document.dispatchEvent(new CustomEvent('efactura:invoice-loaded'));
    } catch (error) {
        handleError(error, 'Eroare la parsarea fișierului XML');
    }
}

// Create allowance charge HTML
function createAllowanceChargeHTML(index, charge) {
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

function createReasonCodeOptions(isCharge, selectedCode = '') {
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
function createLineItemHTML(index, description = '', quantity = '1', price = '0', vatRate = '21', 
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
                    <input type="text" class="form-input num" name="quantity${index}"
                        value="${_escapeHtml(quantity)}" data-change="updateTotals()">
                </div>
                <div class="form-group m-half">
                    <label class="form-label">UM</label>
                    <select class="form-input" name="unit${index}">
                        ${createUnitCodeOptionsHTML(unitCode)}
                    </select>
                </div>
                <div class="form-group">
                    <label class="form-label">Preț<span class="iv"> cu TVA</span></label>
                    <input type="text" inputmode="decimal" class="form-input num" name="price${index}"
                        value="${_escapeHtml(price)}" data-change="updateTotals()">
                </div>
                <div class="form-group m-rare l-disc">
                    <label class="form-label">Discount<span class="iv"> cu TVA</span></label>
                    <input type="text" inputmode="decimal" class="form-input num" name="lineDiscount${index}"
                        value="${_escapeHtml(lineDiscount)}" data-change="updateTotals()">
                </div>
                <div class="form-group m-rare l-reason">
                    <label class="form-label">Cod Motiv Reducere</label>
                    <select class="form-input" name="discountReasonCode${index}" ${lineDiscount == 0 ? 'disabled' : ''}>
                        ${createLineDiscountReasonOptions(discountReasonCode)}
                    </select>
                </div>
                <div class="form-group l-vat">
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

function createLineDiscountReasonOptions(selectedCode = '') {
    return Object.entries(ALLOWANCE_REASON_CODES)
        .map(([code, description]) => 
            `<option value="${code}" ${code === selectedCode ? 'selected' : ''}>${description} (${code})</option>`
        ).join('');
}

// Add VAT breakdown row
let _vatRowCounter = 0;
function addVATBreakdownRow(rate, baseAmount, vatAmount, vatType = 'S', existingRowId = null, exemptionCode = '', exemptionReason = '') {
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

function generateExemptionCodeOptions(vatType, selectedCode = '') {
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

function getDefaultExemption(vatType) {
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
function validateForm(silent = false) {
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


function initializeUI() {
    document.getElementById('pricesInclVat')?.addEventListener('change', e => setPricesInclVat(e.target.checked));
    _syncInclVatToggle();

    document.querySelectorAll('.form-input').forEach(input => {
        input.addEventListener('input', function() {
            this.classList.remove('invalid');
            updateTotals();
        });
    });

    document.addEventListener('keydown', function(event) {
        if (event.ctrlKey || event.metaKey) {
            switch (event.key.toLowerCase()) {
                case 's':
                    event.preventDefault();
                    saveXML();
                    break;
                case 'o':
                    event.preventDefault();
                    document.getElementById('fileInput').click();
                    break;
                case 'n':
                    event.preventDefault();
                    addLineItem();
                    break;
            }
        }
    });

    // Initialize date pickers
    const dateInputs = document.querySelectorAll('.date-input');
    dateInputs.forEach(input => {
        const button = input.parentElement.querySelector('.calendar-button');
        createDatePicker(input, button, (el) => { if (el.name === 'deliveryDate' || el.name === 'dueDate') _updateBRPanel(); });
        restrictDateInput(input);
    });

    if (!currentInvoice) {
        const today = new Date();
        const dueDate = new Date();
        dueDate.setDate(today.getDate() + 30);

        document.querySelector('[name="issueDate"]').value = formatDateToRomanian(today);
        document.querySelector('[name="dueDate"]').value = formatDateToRomanian(dueDate);
    }

    // Add note counter event listener
    const noteInput = document.querySelector('[name="invoiceNote"]');
    if (noteInput) {
        noteInput.addEventListener('input', updateNoteCounter);
        updateNoteCounter(); // Initial count
    }

    // Initialize location selectors
    initializeLocationSelectors();

    window.addLineItem = addLineItem;
    window.removeLineItem = removeLineItem;
    window.addAllowanceCharge = addAllowanceCharge;
    window.removeAllowanceCharge = removeAllowanceCharge;
    window.addPaymentMeansRow = addPaymentMeansRow;
    window.removePaymentMeansRow = removePaymentMeansRow;
    window.handleStorno = handleStorno;
    window.stornoCurrent = handleStorno; // fără js/app/ (modulul refuzat): doar negarea; js/app/index.js o înlocuiește
    window.updateTotals = updateTotals;
    window.saveXML = saveXML;
    window.saveInvoice = saveInvoice;
    window.refreshTotals = refreshTotals;
    window.displayVATBreakdown = displayVATBreakdown;

    // A12: expune butoane profil furnizor și inițializează starea.
    window.saveSupplierProfile = saveSupplierProfile;
    window.useSupplierProfile = useSupplierProfile;
    window.deleteSupplierProfile = deleteSupplierProfile;
    _updateProfileButtons();

    // PR-VALID-IDS (A9 + A10): wire CIF și IBAN pe blur.
    _wireCIFValidation(document.querySelector('[name="supplierVAT"]'), 'supplierVAT-error');
    _wireCIFValidation(document.querySelector('[name="customerVAT"]'), 'customerVAT-error');

    // IBAN: delegare pe containerul de Payment Means (câmpuri dinamice).
    const pmContainer = document.getElementById('paymentMeansRows');
    if (pmContainer) {
        pmContainer.addEventListener('blur', function(e) {
            const input = e.target;
            if (!input || !input.name || !input.name.startsWith('paymentMeansIBAN')) return;
            const errorId = input.name + '-error';
            const result = validateIBAN(input.value);
            if (!result.valid) {
                _setFieldError(input, errorId, result.message);
            } else {
                _clearFieldError(input, errorId);
            }
        }, true); // capture=true pentru blur care nu bubblează
        pmContainer.addEventListener('input', function(e) {
            const input = e.target;
            if (!input || !input.name || !input.name.startsWith('paymentMeansIBAN')) return;
            _clearFieldError(input, input.name + '-error');
        });
    }

    // PR-A14: dirty tracking — marcăm fișierul activ la orice editare a formularului
    const invoiceForm = document.getElementById('invoiceForm');
    if (invoiceForm) {
        invoiceForm.addEventListener('input', () => _markActiveDirty());
        invoiceForm.addEventListener('change', () => _markActiveDirty());
        // Regulile BR se reevaluează live la orice câmp (înainte doar Livrare/scadență/tip,
        // iar numărul de erori rămânea vechi după completarea Furnizorului/Clientului)
        ['input', 'change'].forEach(ev => invoiceForm.addEventListener(ev, (e) => {
            if (e.target.name) _updateBRPanel();
        }));
    }
}

// ============================================================================
// A12: Profil furnizor (PR-PROFIL)
// Salvează / aplică / șterge datele furnizorului în localStorage.
// Cheia: efactura.profil.v1  (prefix enforced de storage.js).
// ============================================================================

const SUPPLIER_PROFILE_KEY = 'efactura.profil.v1';

const SUPPLIER_FIELDS = [
    'supplierName', 'supplierVAT', 'supplierCompanyId',
    'supplierAddress', 'supplierCity', 'supplierCountrySubentity',
    'supplierCountry', 'supplierPhone', 'supplierContactName', 'supplierEmail'
];

/** Actualizează vizibilitatea butoanelor "Folosește / Șterge profil". */
function _updateProfileButtons() {
    const profile = getJSON(SUPPLIER_PROFILE_KEY);
    const hasProfile = profile !== null;
    const btnUse    = document.getElementById('btnUseProfile');
    const btnDelete = document.getElementById('btnDeleteProfile');
    if (btnUse)    btnUse.style.display    = hasProfile ? '' : 'none';
    if (btnDelete) btnDelete.style.display = hasProfile ? '' : 'none';
}

/** Salvează câmpurile furnizorului în localStorage. */
function saveSupplierProfile() {
    const profile = {};
    SUPPLIER_FIELDS.forEach(f => {
        const el = document.querySelector(`[name="${f}"]`);
        if (el) profile[f] = el.value;
    });
    profile.pricesInclVat = inclVat();
    setJSON(SUPPLIER_PROFILE_KEY, profile);
    _updateProfileButtons();
    showToast('Profil furnizor salvat.', 'success');
}

/** Populează câmpurile furnizorului din profilul salvat. */
function useSupplierProfile() {
    const profile = getJSON(SUPPLIER_PROFILE_KEY);
    if (!profile) {
        showToast('Nu există profil salvat.', 'info');
        return;
    }
    SUPPLIER_FIELDS.forEach(f => {
        const el = document.querySelector(`[name="${f}"]`);
        if (el && profile[f] !== undefined) el.value = profile[f];
    });
    // ca la tastarea Codului TVA: articolele „Neplătitor” devin cota standard dacă furnizorul e RO
    updateAllVATTypes(); // include recalcularea erorilor BR
    _applyProfileInclVat(profile);
    showToast('Profil furnizor aplicat.', 'success');
}

/** Șterge profilul furnizorului din localStorage. */
function deleteSupplierProfile() {
    localStorage.removeItem(SUPPLIER_PROFILE_KEY);
    _updateProfileButtons();
    showToast('Profil furnizor șters.', 'info');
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


function handleChargeVatTypeChange(index) {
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
    manuallyEditedVatRows.clear();
    refreshTotals();
}

// Funcție pentru actualizarea tuturor categoriilor TVA când se modifică codul fiscal
function updateAllVATTypes() {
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
function addUnitCode(code) {
    if (!UNIT_CODES.has(code)) {
        UNIT_CODES.set(code, `${code} (${code})`);
    }
}

function createUnitCodeOptionsHTML(selectedCode = 'EA') {
    return Array.from(UNIT_CODES.entries())
        .map(([code, description]) => 
            `<option value="${_escapeHtml(code)}" ${code === selectedCode ? 'selected' : ''}>${_escapeHtml(description)}</option>`
        )
        .join('');
}

function storeOriginalTotals(xmlDoc) {
    const taxTotal = xmlDoc.querySelector('cac\\:TaxTotal, TaxTotal');
    const monetaryTotal = xmlDoc.querySelector('cac\\:LegalMonetaryTotal, LegalMonetaryTotal');

    originalTotals = {
        subtotal: getXMLValue(monetaryTotal, 'cbc\\:LineExtensionAmount, LineExtensionAmount'),
        allowances: getXMLValue(monetaryTotal, 'cbc\\:AllowanceTotalAmount, AllowanceTotalAmount', '0'),
        charges: getXMLValue(monetaryTotal, 'cbc\\:ChargeTotalAmount, ChargeTotalAmount', '0'),
        netAmount: getXMLValue(monetaryTotal, 'cbc\\:TaxExclusiveAmount, TaxExclusiveAmount'),
        totalVat: getXMLValue(taxTotal, 'cbc\\:TaxAmount, TaxAmount'),
        total: getXMLValue(monetaryTotal, 'cbc\\:TaxInclusiveAmount, TaxInclusiveAmount')
    };

    // console.log('Original totals from XML:', originalTotals);

    const vatBreakdown = [];
    const taxSubtotals = xmlDoc.querySelectorAll('cac\\:TaxSubtotal, TaxSubtotal');
    taxSubtotals.forEach(subtotal => {
        const taxCategory = subtotal.querySelector('cac\\:TaxCategory, TaxCategory');
        vatBreakdown.push({
            taxableAmount: getXMLValue(subtotal, 'cbc\\:TaxableAmount, TaxableAmount'),
            taxAmount: getXMLValue(subtotal, 'cbc\\:TaxAmount, TaxAmount'),
            percent: getXMLValue(taxCategory, 'cbc\\:Percent, Percent'),
            type: getXMLValue(taxCategory, 'cbc\\:ID, ID', 'S'),
            exemptionCode: getXMLValue(taxCategory, 'cbc\\:TaxExemptionReasonCode, TaxExemptionReasonCode'),
            exemptionReason: getXMLValue(taxCategory, 'cbc\\:TaxExemptionReason, TaxExemptionReason')
        });
    });
    originalTotals.vatBreakdown = vatBreakdown;
}

function restoreOriginalTotals() {
    if (!originalTotals) return;

    // Display exact values from XML with formatting
    document.getElementById('subtotal').textContent = formatter.formatCurrency(originalTotals.subtotal);
    document.getElementById('totalAllowances').textContent = formatter.formatCurrency(originalTotals.allowances);
    document.getElementById('totalCharges').textContent = formatter.formatCurrency(originalTotals.charges);
    document.getElementById('netAmount').textContent = formatter.formatCurrency(originalTotals.netAmount);
    document.getElementById('vat').textContent = formatter.formatCurrency(originalTotals.totalVat);
    
    document.getElementById('total').textContent = formatter.formatCurrency(originalTotals.total);

    const container = document.getElementById('vatBreakdownRows');
    if (container) {
        container.innerHTML = '';

        if (originalTotals.vatBreakdown && originalTotals.vatBreakdown.length > 0) {
            originalTotals.vatBreakdown.forEach(vat => {
                addVATBreakdownRow(
                    vat.percent,
                    vat.taxableAmount,
                    vat.taxAmount,
                    vat.type,
                    null,
                    vat.exemptionCode,
                    vat.exemptionReason
                );
            });
        }
    }

    // PR-A11: run math validation după ce displayed-urile sunt setate la
    // valorile XML loaded (înainte ca user să editeze ceva).
    validateMath();
}

function updateNoteCounter() {
    const noteInput = document.querySelector('[name="invoiceNote"]');
    const counter = document.querySelector('.note-counter');
    if (noteInput && counter) {
        const length = noteInput.value.length;
        counter.textContent = `${length}/900 caractere`;
    }
}


function populateBasicDetails(xmlDoc) {
    document.querySelector('[name="invoiceNumber"]').value = getXMLValue(xmlDoc, 'cbc\\:ID, ID');

    // PR-TIPURI (A4): citește cbc:InvoiceTypeCode (default 380 dacă absent).
    const invoiceTypeCode = getXMLValue(xmlDoc, 'cbc\\:InvoiceTypeCode, InvoiceTypeCode', '380');
    const typeSelect = document.querySelector('[name="invoiceTypeCode"]');
    if (typeSelect) {
        // Dacă XML conține un cod necunoscut, păstrează default-ul 380.
        typeSelect.value = INVOICE_TYPES[invoiceTypeCode] ? invoiceTypeCode : '380';
    }

    // Get and combine all Note elements
    const notes = xmlDoc.querySelectorAll('cbc\\:Note, Note');
    const combinedNotes = Array.from(notes).map(note => note.textContent).join('\n');
    document.querySelector('[name="invoiceNote"]').value = combinedNotes;
    updateNoteCounter();

    const issueDate = getXMLValue(xmlDoc, 'cbc\\:IssueDate, IssueDate');
    const dueDate = getXMLValue(xmlDoc, 'cbc\\:DueDate, DueDate');
    
    if (issueDate) {
        const [year, month, day] = issueDate.split('-');
        document.querySelector('[name="issueDate"]').value = `${day}.${month}.${year}`;
    }
    
    if (dueDate) {
        const [year, month, day] = dueDate.split('-');
        document.querySelector('[name="dueDate"]').value = `${day}.${month}.${year}`;
    }

    // Add currency code handling
    const documentCurrencyCode = getXMLValue(xmlDoc, 'cbc\\:DocumentCurrencyCode, DocumentCurrencyCode', 'RON');
    const taxCurrencyCode = getXMLValue(xmlDoc, 'cbc\\:TaxCurrencyCode, TaxCurrencyCode', '');
    
    document.querySelector('[name="documentCurrencyCode"]').value = documentCurrencyCode;
    const taxCurEl = document.querySelector('[name="taxCurrencyCode"]');
    taxCurEl.value = taxCurrencyCode;
    delete taxCurEl.dataset.auto;
    _updateExchangeRateField();
    // Cursul din XML (nu e scris în XML: TVA în moneda TVA / TVA în moneda facturii, 4 zecimale) e al omului
    const rateEl = document.querySelector('[name="exchangeRate"]');
    if (rateEl) {
        const vatIn = (c) => parseStrict([...xmlDoc.querySelectorAll('TaxTotal > TaxAmount')]
            .find(e => (e.getAttribute('currencyID') || '').toUpperCase() === c.toUpperCase())?.textContent);
        const a = vatIn(documentCurrencyCode), b = vatIn(taxCurrencyCode);
        rateEl.value = a && b && !a.eq(0) ? b.div(a).round(4, Big.roundHalfUp).toFixed(4) : '';
        bnrMarkManual(rateEl);
    }
    
}

function populatePartyDetails(xmlDoc) {
    function extractPartyDetails(party, prefix) {
        // Extract contact information
        const contact = party.querySelector('cac\\:Contact, Contact');
        const phone = contact?.querySelector('cbc\\:Telephone, Telephone')?.textContent || '';
        const contactName = contact?.querySelector('cbc\\:Name, Name')?.textContent || '';
        const email = contact?.querySelector('cbc\\:ElectronicMail, ElectronicMail')?.textContent || '';
    
        // Country Code Extraction
        const countryCodeElement = party.querySelector('cac\\:Country cbc\\:IdentificationCode, Country IdentificationCode');
        const countryCode = countryCodeElement ? countryCodeElement.textContent.trim() : 'RO';
     
        // Postal Address Details
        const postalAddress = party.querySelector('cac\\:PostalAddress, PostalAddress');
        const streetName = postalAddress ? 
            getXMLValue(postalAddress, 'cbc\\:StreetName, StreetName') : '';
        const cityName = postalAddress ? 
            getXMLValue(postalAddress, 'cbc\\:CityName, CityName') : '';
        const countyCode = postalAddress ? 
            getXMLValue(postalAddress, 'cbc\\:CountrySubentity, CountrySubentity') : '';
     
        // Set inputs
        document.querySelector(`[name="${prefix}Name"]`).value =
            getXMLValue(party, 'cac\\:PartyLegalEntity cbc\\:RegistrationName, PartyLegalEntity RegistrationName');

        // Cod TVA / Nr. înregistrare — derivă în funcție de prezența PartyTaxScheme.
        // Plătitor TVA: PartyTaxScheme/CompanyID e codul TVA, PartyLegalEntity/CompanyID e nr. registru.
        // Neplătitor TVA: PartyTaxScheme lipsește; CIF-ul stă în PartyLegalEntity/CompanyID,
        // iar nr. registru în PartyIdentification/ID. Trebuie inversate la încărcare ca să apară
        // în câmpurile corecte din formular (simetric cu createPartyElement la salvare).
        const taxSchemeCompanyId = getXMLValue(party, 'cac\\:PartyTaxScheme cbc\\:CompanyID, PartyTaxScheme CompanyID');
        const legalEntityCompanyId = getXMLValue(party, 'cac\\:PartyLegalEntity cbc\\:CompanyID, PartyLegalEntity CompanyID');
        const partyIdentificationId = getXMLValue(party, 'cac\\:PartyIdentification cbc\\:ID, PartyIdentification ID');
        let vatValue, companyIdValue;
        if (taxSchemeCompanyId) {
            vatValue = taxSchemeCompanyId;
            companyIdValue = (legalEntityCompanyId && legalEntityCompanyId !== taxSchemeCompanyId) ? legalEntityCompanyId : partyIdentificationId;
        } else {
            vatValue = legalEntityCompanyId;
            companyIdValue = partyIdentificationId;
        }
        document.querySelector(`[name="${prefix}VAT"]`).value = vatValue;
        document.querySelector(`[name="${prefix}CompanyId"]`).value = companyIdValue;
        document.querySelector(`[name="${prefix}Address"]`).value = streetName;
        document.querySelector(`[name="${prefix}City"]`).value = cityName;
        document.querySelector(`[name="${prefix}Phone"]`).value = phone;
        document.querySelector(`[name="${prefix}ContactName"]`).value = contactName;
        document.querySelector(`[name="${prefix}Email"]`).value = email;
     
        // Country Select
        const countrySelect = document.querySelector(`[name="${prefix}Country"]`);
        if (countrySelect) {
            countrySelect.value = countryCode;
            countrySelect.dataset.xmlValue = countryCode;
        }
     
        // County Select
        const countySelect = document.querySelector(`[name="${prefix}CountrySubentity"]`);
        if (countySelect) {
            countySelect.value = countyCode;
            countySelect.dataset.xmlValue = countyCode;
        }
    }
 
    const supplierParty = xmlDoc.querySelector('cac\\:AccountingSupplierParty, AccountingSupplierParty');
    if (supplierParty) {
        const supplierPartyDetails = supplierParty.querySelector('cac\\:Party, Party');
        if (supplierPartyDetails) {
            extractPartyDetails(supplierPartyDetails, 'supplier');
        }
    }
 
    const customerParty = xmlDoc.querySelector('cac\\:AccountingCustomerParty, AccountingCustomerParty');
    if (customerParty) {
        const customerPartyDetails = customerParty.querySelector('cac\\:Party, Party');
        if (customerPartyDetails) {
            extractPartyDetails(customerPartyDetails, 'customer');
        }
    }
 
    initializeLocationSelectors();
 }

 // Livrare (BG-13): cac:Delivery opțional, la citire din XML (data, destinatar, adresă)
function populateDelivery(xmlDoc) {
    const delivery = Array.from(xmlDoc.documentElement.children).find(e => e.localName === 'Delivery');
    const val = (sel) => (delivery ? getXMLValue(delivery, sel) : '').trim();
    const rawDate = val('cbc\\:ActualDeliveryDate, ActualDeliveryDate');
    const set = (name, v) => {
        const el = document.querySelector(`[name="${name}"]`);
        if (!el) return;
        el.value = v;
        if (el.tagName === 'SELECT') el.dataset.xmlValue = v;
    };
    set('deliveryDate', rawDate ? rawDate.split('-').reverse().join('.') : '');
    set('deliveryName', val('cac\\:DeliveryParty cac\\:PartyName cbc\\:Name, DeliveryParty PartyName Name'));
    set('deliveryAddress', val('cac\\:DeliveryLocation cac\\:Address cbc\\:StreetName, DeliveryLocation Address StreetName'));
    set('deliveryCity', val('cac\\:DeliveryLocation cac\\:Address cbc\\:CityName, DeliveryLocation Address CityName'));
    set('deliveryPostalZone', val('cac\\:DeliveryLocation cac\\:Address cbc\\:PostalZone, DeliveryLocation Address PostalZone'));
    const subentity = val('cac\\:DeliveryLocation cac\\:Address cbc\\:CountrySubentity, DeliveryLocation Address CountrySubentity');
    const country = val('cac\\:DeliveryLocation cac\\:Address cac\\:Country cbc\\:IdentificationCode, DeliveryLocation Address Country IdentificationCode');
    set('deliveryCountrySubentity', country === 'RO' ? subentity : '');
    set('deliverySubdivision', country === 'RO' ? '' : subentity);
    set('deliveryCountry', country);
    initializeLocationSelectors();
    window.toggleDelivery(!!delivery);
}


window.toggleDelivery = function(open) {
    const fields = document.getElementById('deliveryFields');
    const btn = document.getElementById('btnToggleDelivery');
    if (!fields || !btn) return;
    const show = typeof open === 'boolean' ? open : fields.style.display === 'none';
    fields.style.display = show ? '' : 'none';
    btn.textContent = show ? '▲ Ascunde' : '▼ Afișează';
};

function populateAllowanceCharges(xmlDoc) {
    const charges = parseAllowanceCharges(xmlDoc);
    displayAllowanceCharges(charges);

    charges.forEach((_, index) => {
        setupAllowanceChargeListeners(index);
        addChargeVatTypeChangeListener(index);
    });
}

// ============================================================================
// A6: BillingReference (cac:BillingReference / cac:InvoiceDocumentReference)
// Populate + update helpers. UI: câmpuri billingRefId + billingRefDate în
// Detalii Factură. La Stornare, handleStorno() auto-populează cu ID + dată
// facturii originale.
// ============================================================================

function populateBillingReference(xmlDoc) {
    const refEl = xmlDoc.querySelector('cac\\:BillingReference cac\\:InvoiceDocumentReference, BillingReference InvoiceDocumentReference');
    const idInput = document.querySelector('[name="billingRefId"]');
    const dateInput = document.querySelector('[name="billingRefDate"]');
    if (!idInput || !dateInput) return;

    if (refEl) {
        idInput.value = getXMLValue(refEl, 'cbc\\:ID, ID') || '';
        const rawDate = getXMLValue(refEl, 'cbc\\:IssueDate, IssueDate') || '';
        if (rawDate) {
            const [year, month, day] = rawDate.split('-');
            dateInput.value = `${day}.${month}.${year}`;
        } else {
            dateInput.value = '';
        }
    } else {
        idInput.value = '';
        dateInput.value = '';
    }
}


// ============================================================================
// A5: PaymentMeans (cac:PaymentMeans multiple)
// UI: secțiune "Modalități de Plată" cu rânduri dinamice (cod + IBAN).
// PAYMENT_MEANS_CODES definit la top lângă VAT_TYPES (nu duplicat).
// ============================================================================

let _paymentMeansCount = 0;

function createPaymentMeansRowHTML(index, code = '30', iban = '') {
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

function addPaymentMeansRow(code = '30', iban = '') {
    const container = document.getElementById('paymentMeansRows');
    if (!container) return;
    const index = _paymentMeansCount++;
    container.insertAdjacentHTML('beforeend', createPaymentMeansRowHTML(index, code, iban));
    _updateBRPanel();
}

function removePaymentMeansRow(index) {
    const row = document.querySelector(`.payment-means-row[data-pm-index="${index}"]`);
    if (row) row.remove();
    _updateBRPanel();
}

function populatePaymentMeans(xmlDoc) {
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


function populateLineItems(xmlDoc) {
    const lineItems = xmlDoc.querySelectorAll('cac\\:InvoiceLine, InvoiceLine');
    const lineItemsContainer = document.getElementById('lineItems');
    lineItemsContainer.querySelectorAll('.line-item').forEach(el => el.remove());

    lineItems.forEach((item, index) => {
        const quantity = getXMLValue(item, 'cbc\\:InvoicedQuantity, InvoicedQuantity', '0');
        const unitCode = item.querySelector('cbc\\:InvoicedQuantity, InvoicedQuantity')?.getAttribute('unitCode') || 'EA';
        const price = getXMLValue(item, 'cac\\:Price cbc\\:PriceAmount, Price PriceAmount', '0');
        // PR-A11: capture original LineExtensionAmount from XML for math validation badge.
        const xmlLineAmount = getXMLValue(item, 'cbc\\:LineExtensionAmount, LineExtensionAmount', '');
        const itemElement = item.querySelector('cac\\:Item, Item');
        const description = getXMLValue(itemElement, 'cbc\\:Name, Name', '');
        const itemDescription = getXMLValue(itemElement, 'cbc\\:Description, Description', '');

        const taxCategory = itemElement.querySelector('cac\\:ClassifiedTaxCategory, ClassifiedTaxCategory');
        const vatType = getXMLValue(taxCategory, 'cbc\\:ID, ID') || 'S';
        const vatRate = getXMLValue(taxCategory, 'cbc\\:Percent, Percent') || '21';

        // Extragem discountul și codul de motiv de pe linie dacă există
        let lineDiscount = 0;
        let discountReasonCode = '';
        const allowanceCharge = item.querySelector('cac\\:AllowanceCharge, AllowanceCharge');
        if (allowanceCharge) {
            const chargeIndicator = getXMLValue(allowanceCharge, 'cbc\\:ChargeIndicator, ChargeIndicator');
            if (chargeIndicator === 'false') {
                lineDiscount = formatter.parseNumber(getXMLValue(allowanceCharge, 'cbc\\:Amount, Amount', '0'));
                discountReasonCode = getXMLValue(allowanceCharge, 'cbc\\:AllowanceChargeReasonCode, AllowanceChargeReasonCode', '');
            }
        }

        addUnitCode(unitCode);
        const lineItemHtml = createLineItemHTML(
            index, description, quantity, price, vatRate, unitCode, vatType,
            itemDescription, lineDiscount, discountReasonCode
        );
        lineItemsContainer.insertAdjacentHTML('beforeend', lineItemHtml);

        // PR-A11: stash original XML LineExtensionAmount on the line-item element
        // for math validation badge (compare computed vs XML loaded with ±0.01 RON
        // tolerance când row-ul e clean — toate input-urile dataset.dirty='0').
        const lineItemEl = lineItemsContainer.querySelector(`.line-item[data-index="${index}"]`);
        if (lineItemEl && xmlLineAmount !== '') {
            const parsedXmlAmount = parseStrict(xmlLineAmount);
            if (parsedXmlAmount !== null) {
                lineItemEl.dataset.xmlLineAmount = parsedXmlAmount.toFixed(2);
            }
        }

        // PR-E E1: dataset.raw seeded din XML (canonical source of truth).
        // Wire blur listeners care normalizează la commit (parseStrict + setRaw).
        seedNumericRawForLineItem(index, { quantity, price, lineDiscount, vatRate });

        // Parse identifications after adding the line item HTML
        if (itemElement) {
            parseIdentifications(itemElement, index);
        }
        
        // Enable/disable discount reason code field based on discount value
        const discountInput = document.querySelector(`[name="lineDiscount${index}"]`);
        const reasonCodeSelect = document.querySelector(`[name="discountReasonCode${index}"]`);
        if (discountInput && reasonCodeSelect) {
            reasonCodeSelect.disabled = lineDiscount <= 0;
        }

        handleLineItemChange(index);
    });

}

// PR-E E1: helper care setează dataset.raw + wire blur normalize pe toate
// input-urile numerice ale unei linii de factură. Se apelează după
// insertAdjacentHTML, când DOM-ul există.
function seedNumericRawForLineItem(index, raw) {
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
function seedNumericRawForCharge(index, raw) {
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

function setupAllowanceChargeListeners(index) {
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
                manuallyEditedVatRows.clear();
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

function addChargeVatTypeChangeListener(index) {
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

function parseAllowanceCharges(xmlDoc) {
    const charges = [];
    // Folosim Set pentru a preveni dublarea elementelor din cauza namespace-urilor
    const processedIds = new Set();
    
    // Selectăm toate elementele AllowanceCharge care sunt copii direcți ai Invoice
    const allowanceCharges = xmlDoc.querySelectorAll('cac\\:AllowanceCharge, AllowanceCharge');
    
    allowanceCharges.forEach(ac => {
        // Verificăm dacă elementul este copil direct al Invoice și nu a fost deja procesat
        if (ac.parentElement === xmlDoc.documentElement) {
            const amount = getXMLValue(ac, 'cbc\\:Amount, Amount');
            const reasonCode = getXMLValue(ac, 'cbc\\:AllowanceChargeReasonCode, AllowanceChargeReasonCode');
            
            // Creăm un ID unic bazat pe cod și valoare pentru a evita duplicatele
            const uniqueId = `${reasonCode}-${amount}`;
            
            if (!processedIds.has(uniqueId)) {
                processedIds.add(uniqueId);
                
                const charge = {
                    isCharge: getXMLValue(ac, 'cbc\\:ChargeIndicator, ChargeIndicator') === 'true',
                    reasonCode: reasonCode,
                    reason: getXMLValue(ac, 'cbc\\:AllowanceChargeReason, AllowanceChargeReason'),
                    amount: formatter.parseNumber(amount),
                    baseAmount: formatter.parseNumber(getXMLValue(ac, 'cbc\\:BaseAmount, BaseAmount')),
                    vatRate: formatter.parseNumber(getXMLValue(ac, 'cac\\:TaxCategory cbc\\:Percent, TaxCategory Percent')),
                    vatTypeId: getXMLValue(ac, 'cac\\:TaxCategory cbc\\:ID, TaxCategory ID', 'S'),
                    multiplierFactorNumeric: formatter.parseNumber(getXMLValue(ac, 'cbc\\:MultiplierFactorNumeric, MultiplierFactorNumeric'))
                };
                charges.push(charge);
            }
        }
    });

    return charges;
}

function displayAllowanceCharges(charges) {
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

function addAllowanceCharge() {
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

function removeAllowanceCharge(index) {
    const charge = document.querySelector(`.allowance-charge[data-index="${index}"]`);
    if (charge) {
        // Remove the element
        charge.remove();
        
        // Renumber remaining charges
        renumberAllowanceCharges();
        
        // Clear manual edits and refresh totals
        manuallyEditedVatRows.clear();
        refreshTotals();
    }
}

function renumberAllowanceCharges() {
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


function addLineItem() {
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
    
    manuallyEditedVatRows.clear();
    mobileOpenLine(newItem);
    refreshTotals();
}

// Rând complet gol: fără denumire și cu preț 0/gol (cantitatea implicită nu contează).

// Rulează fn fără rândurile complet goale (scoase temporar din formular, apoi puse la loc).
function withoutEmptyLines(fn, notify = false) {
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

function removeLineItem(index) {
    const lineItem = document.querySelector(`.line-item[data-index="${index}"]`);
    if (lineItem) {
        const parent = lineItem.parentNode, next = lineItem.nextSibling;
        const name = lineItem.querySelector('[name^="description"]')?.value.trim();
        lineItem.remove();
        renumberLineItems();
        manuallyEditedVatRows.clear(); // Clear manual edits
        refreshTotals(); // Recalculate all totals
        _markDirty();
        // „Anulează”: articolul (cu valorile lui) se pune la loc, în aceeași poziție
        showToast(name ? `Articol șters: ${name}` : 'Articol șters', 'info', '', {
            label: 'Anulează',
            onClick: () => {
                parent.insertBefore(lineItem, next && next.parentNode === parent ? next : null);
                renumberLineItems();
                manuallyEditedVatRows.clear();
                refreshTotals();
            },
        });
    }
}

function handleLineItemChange(index) {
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
function moveNegativePriceToQuantity(index) {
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

function handleStorno() {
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

    manuallyEditedVatRows.clear();
    refreshTotals();
    
    if (currentInvoice) {
        updateTaxTotals(currentInvoice);
    }
}

function updateTotals() {
    displayTotals(computeInvoice());
    // PR-A11: refresh badge-uri math validation după displayTotals.
    validateMath();
    // PR-BR: actualizează panelul de validare BR live pe orice editare.
    _updateBRPanel();
}

const refreshTotals = updateTotals;

function _setInclVatState(on) {
    const box = document.getElementById('pricesInclVat');
    if (box) box.checked = on;
    document.body.classList.toggle('incl-vat', on);
}

/**
 * Pornește/oprește „Prețuri cu TVA inclus”. Cu convert, prețurile, discounturile și reducerile/taxele
 * se rescriu în noul mod (pornit: round2(net × (1 + cotă)); oprit: prețul fără TVA cu 6 zecimale).
 */
function setPricesInclVat(on, convert = true) {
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
    manuallyEditedVatRows.clear();
    updateTotals();
}

/** Comutatorul apare doar la furnizorul plătitor de TVA; la neplătitor se oprește. */
function _syncInclVatToggle() {
    const label = document.getElementById('inclVatToggle');
    if (label) label.hidden = !isVATRegistered();
    if (!isVATRegistered() && inclVat()) setPricesInclVat(false);
}

/** Starea implicită a comutatorului, din profilul furnizorului. */
function _applyProfileInclVat(profile) {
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
        manuallyEditedVatRows.add(rowId);
        // Keep existing values, just update totals
        updateTotalVAT();
        return;
    }
    
    // Only calculate VAT amount for non-manual updates
    if (!manuallyEditedVatRows.has(rowId)) {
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
    manuallyEditedVatRows.add(rowId);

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
        manuallyEditedVatRows.delete(rowId);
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

function updateTotalVAT() {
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

function updateVATBreakdown() {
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

function displayVATBreakdown(xmlDoc = null) {
    const container = document.getElementById('vatBreakdownRows');
    if (!container) return;

    // Clear container
    container.innerHTML = '';

    // If XML is provided, use its VAT breakdown
    if (xmlDoc && originalTotals && originalTotals.vatBreakdown) {
        originalTotals.vatBreakdown.forEach((vat, index) => {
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


function saveXML() {
    withoutEmptyLines(saveXMLCore, true);
}

/** XML ▾ → Diferențe: fișierul încărcat față de ce ar genera „Generează XML” acum (aceeași formatare). */
function openXmlDiff() {
    if (!_xmlOrig) return;
    let now;
    withoutEmptyLines(() => {
        const doc = (currentInvoice || createEmptyInvoice()).cloneNode(true);
        fillXmlFromForm(doc);
        now = serializeXML(doc);
    });
    const orig = formatXML(_xmlOrig.xml.replace(/^\uFEFF/, '').trim());
    showXmlDiff({ name: _xmlOrig.name, number: document.querySelector('[name="invoiceNumber"]')?.value.trim(), orig, now });
}

/**
 * „Salvează”: factura intră în memoria browserului (lista Facturi), fără fișier. Merge și cu erori
 * (se țin minte: cipul „Cu erori” din listă); „Generează XML” verifică. Cere doar numărul (cheia din memorie).
 */
function saveInvoice() {
    const numEl = document.querySelector('[name="invoiceNumber"]');
    const number = numEl?.value.trim();
    if (!number) {
        numEl?.classList.add('invalid');
        numEl?.focus();
        showToast('Completați numărul facturii înainte de salvare.', 'warning', 'După număr găsiți factura în lista Facturi.');
        return;
    }
    withoutEmptyLines(() => {
        try {
            if (!currentInvoice) currentInvoice = createEmptyInvoice();
            fillXmlFromForm(currentInvoice);
            const xml = serializeXML(currentInvoice);
            const errors = runBRRules(collectInvoiceDataForBR()).filter(v => v.severity === 'fatal' || v.severity === 'error').length;
            _unsaved = false;
            _seqAdvanceIfUsed(number);
            document.dispatchEvent(new CustomEvent('efactura:xml-saved', { detail: { xml, number, generated: false, errors } }));
        } catch (error) {
            handleError(error, 'Eroare la salvarea facturii');
        }
    });
}

function saveXMLCore() {
    if (!validateForm()) return;

    // PR-A11: math validation pre-save. Ruleaza validateMath și dacă footer
    // diff > tolerance, afișează toast warning ORANGE — DAR NU bloca save-ul.
    try {
        const { footerDiff, footerOver } = validateMath();
        if (footerOver) {
            showToast(
                `Atenție: totalul afișat diferă cu ${footerDiff.toFixed(2)} RON față de calculul intern.`,
                'warning',
                'Verifică liniile și defalcarea TVA. Salvarea continuă.'
            );
        }
    } catch (_) { /* validation must never block save */ }

    // 381: scadenta se scrie doar cu o modalitate de plata
    if (document.querySelector('[name="invoiceTypeCode"]')?.value === '381' && document.querySelector('[name="dueDate"]')?.value.trim() && !document.querySelector('.payment-means-row')) {
        showToast('Nota de credit: data scadenței nu a fost scrisă în XML (nu există modalitate de plată).', 'warning');
    }

    try {
        if (!currentInvoice) {
            currentInvoice = createEmptyInvoice();
        }

        const xmlDoc = currentInvoice;
        fillXmlFromForm(xmlDoc);

        const xml = downloadXML(xmlDoc);
        _unsaved = false;
        const number = document.querySelector('[name="invoiceNumber"]')?.value;
        _seqAdvanceIfUsed(number);
        // memoria din browser (js/app/) ascultă; descărcarea e deja făcută, deci memoria nu o poate bloca
        document.dispatchEvent(new CustomEvent('efactura:xml-saved', { detail: { xml, number, generated: true, errors: 0 } }));
    } catch (error) {
        handleError(error, 'Eroare la salvarea fișierului XML');
    }
}

/** Scrie tot formularul în documentul XML (date, părți, linii, totaluri) — folosit la salvare și la Factură Nouă cu păstrare. */
const _bnrFilled = () => { updateTotals(); _updateBRPanel(); };
let _updateExchangeRateField = () => {};

function addExchangeRateField() {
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


// Utility functions

function downloadXML(xmlDoc) {
    const xmlString = serializeXML(xmlDoc);

    const blob = new Blob([xmlString], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'factura_' + document.querySelector('[name="invoiceNumber"]').value + '.xml';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return xmlString;
}

function renumberLineItems() {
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
function reindexHandlers(root, newIndex) {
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


// Expose pentru consumeri externi / debugging.
window.showToast = showToast;

window.openFilePicker = () => document.getElementById('fileInput').click();
// Bara de jos pe telefon: XML = Generează; cu un fișier XML încărcat deschide XML ▾ (Generează / Diferențe), ca pe desktop.
// Pe buton, nu prin data-click: altfel clicul ajunge la document și închide meniul abia deschis.
document.querySelector('.m-bar-save')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (_xmlOrig) document.getElementById('btnXml')?.click(); else saveXML();
});


// ============================================================================
// PR-ANAF: Integrare API ANAF (validare + CIF lookup)
// Butonul "Validare ANAF" și butoanele "Caută CIF" sunt ascunse la start;
// probeReceiver() le afișează dacă receiver.php este disponibil.
// ============================================================================

/**
 * Serializează starea curentă a formularului în XML string.
 * Atenție: mutează currentInvoice in-place (la fel ca saveXML).
 * @returns {string|null} XML string sau null dacă nu există factură.
 */
function _currentXMLString() {
    return withoutEmptyLines(_currentXMLStringCore);
}

function _currentXMLStringCore() {
    if (!currentInvoice) return null;
    const xmlDoc = currentInvoice;
    fillXmlFromForm(xmlDoc);
    // fără formatXML (serializeXML): ce pleacă la ANAF rămâne ca până acum
    const serializer = new XMLSerializer();
    let xmlString = serializer.serializeToString(finalXMLDoc(xmlDoc));
    if (!xmlString.startsWith('<?xml')) {
        xmlString = '<?xml version="1.0" encoding="UTF-8"?>\n' + xmlString;
    }
    return xmlString;
}

/** Setează starea loading pe un buton (spinner braille + disabled). */
// conținutul original (iconiță + nume, din index.html) se pune la loc întreg, nu doar textul
const _btnOrig = new WeakMap();
function _btnLoading(btn, label) {
    btn.disabled = true;
    if (!_btnOrig.has(btn)) _btnOrig.set(btn, [...btn.childNodes].map(n => n.cloneNode(true)));
    btn.innerHTML = `<span class="spinner-mono"></span> ${label}`;
}

/** Restaurează starea normală a unui buton. */
function _btnDone(btn) {
    btn.disabled = false;
    const orig = _btnOrig.get(btn);
    if (orig) { btn.replaceChildren(...orig.map(n => n.cloneNode(true))); _btnOrig.delete(btn); }
}

/**
 * Validează factura curentă prin API-ul ANAF.
 * Necesită receiver.php cu "anaf_token" configurat în config.json.
 */
window.validateAnaf = async function() {
    if (!currentInvoice) {
        showToast('Nicio factură încărcată. Deschideți un XML eFactura mai întâi.', 'warning');
        return;
    }
    const btn = document.getElementById('btnValidateAnaf');
    if (btn) _btnLoading(btn, 'Se validează...');
    try {
        const xmlString = _currentXMLString();
        if (!xmlString) throw new Error('Nu s-a putut genera XML-ul facturii.');

        const result = await anafValidate(xmlString);
        if (result.valid) {
            showToast('Factură validă ANAF — nicio eroare detectată.', 'success');
        } else {
            const errors = result.messages.filter(m => m.severity === 'ERROR' || m.severity === 'FATAL');
            const warns  = result.messages.filter(m => m.severity === 'WARNING');
            const parts  = [];
            if (errors.length) parts.push(`${errors.length} erori`);
            if (warns.length)  parts.push(`${warns.length} avertismente`);
            const sub = result.messages.slice(0, 3).map(m => m.message).join(' | ');
            showToast(`ANAF: ${parts.join(', ')}`, 'error', sub.slice(0, 200));
        }
    } catch (err) {
        showToast('Eroare validare ANAF: ' + err.message, 'error',
                  'Verificați că receiver.php este configurat cu anaf_token valid.');
    } finally {
        if (btn) _btnDone(btn);
    }
};

/**
 * Descarcă PDF-ul oficial generat de ANAF din XML-ul curent.
 * Apelează endpoint-ul ANAF /transformare/FACT1 (validează implicit).
 * Dacă XML-ul nu trece validarea ANAF, afișează erorile în loc să descarce.
 * Necesită receiver.php disponibil pe server (proxy CORS).
 */
window.downloadPdfAnaf = async function() {
    if (!currentInvoice) {
        showToast('Nicio factură încărcată. Deschideți un XML eFactura mai întâi.', 'warning');
        return;
    }
    const btn = document.getElementById('btnPdfAnaf');
    if (btn) _btnLoading(btn, 'Generare PDF ANAF...');

    try {
        const xmlString = _currentXMLString();
        if (!xmlString) throw new Error('Nu s-a putut genera XML-ul facturii.');

        const result = await anafPdf(xmlString);

        if (result.errors && result.errors.length) {
            // ANAF a respins XML-ul la validare; afișează primele erori în toast.
            const errs = result.errors.filter(m => m.severity === 'ERROR' || m.severity === 'FATAL');
            const sub = result.errors.slice(0, 3).map(m => m.message).join(' | ');
            showToast(
                `ANAF a respins XML-ul: ${errs.length || result.errors.length} mesaje`,
                'error',
                sub.slice(0, 220)
            );
            return;
        }

        if (!(result.pdf instanceof Blob)) {
            throw new Error('Răspuns ANAF fără PDF.');
        }

        // Descarcă blob-ul ca fișier PDF.
        const inv = printHandler.collectInvoiceData();
        const safeNum = String(inv.invoiceNumber || 'factura').replace(/[^a-z0-9_-]+/gi, '_');
        const url = URL.createObjectURL(result.pdf);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeNum}_ANAF.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);

        showToast('PDF ANAF descărcat.', 'success');
    } catch (err) {
        showToast('Eroare PDF ANAF: ' + err.message, 'error',
                  'Verificați că receiver.php este disponibil pe server.');
    } finally {
        if (btn) _btnDone(btn);
    }
};

/**
 * Caută datele firmei după CIF din câmpul supplierVAT / customerVAT.
 * @param {'supplier'|'customer'} party
 */
window.lookupCif = async function(party) {
    const isSupplier = party === 'supplier';
    const cifInput   = document.querySelector(`[name="${isSupplier ? 'supplier' : 'customer'}VAT"]`);
    if (!cifInput) return;

    const cif = (cifInput.value || '').trim();
    if (!cif) {
        showToast('Introduceți un CIF/CUI în câmpul Cod TVA mai întâi.', 'warning');
        return;
    }

    // CIF greșit: eroarea la câmp, fără cerere la ANAF
    const check = validateCIF(cif);
    if (!check.valid) {
        _setFieldError(cifInput, cifInput.name + '-error', check.message);
        showToast('Corectați CIF-ul înainte de căutare.', 'warning', check.message);
        cifInput.focus();
        return;
    }

    const btnId = isSupplier ? 'btnLookupSupplierCif' : 'btnLookupCustomerCif';
    const btn   = document.getElementById(btnId);
    if (btn) _btnLoading(btn, 'Caută...');

    try {
        const result = await anafCifLookup(cif);
        if (!result.found) {
            const note = result.async
                ? 'API ANAF asincron — rezultatele nu sunt disponibile imediat. Reîncercați.'
                : 'CIF-ul nu a fost găsit în baza de date ANAF.';
            showToast('CIF negăsit în ANAF.', 'info', note);
            return;
        }

        // Populează câmpurile firmei
        const prefix = isSupplier ? 'supplier' : 'customer';
        const set = (name, val) => {
            const el = document.querySelector(`[name="${prefix}${name}"]`);
            if (el && val) el.value = val;
        };

        set('Name',      result.denumire);
        set('CompanyId', result.nrRegCom);

        // CIF cu prefix RO dacă plătitor TVA
        if (result.cui) {
            const cifFinal = result.tvaActiv ? `RO${result.cui}` : String(result.cui);
            const vatEl = document.querySelector(`[name="${prefix}VAT"]`);
            if (vatEl) vatEl.value = cifFinal;
        }

        // Adresă structurată cu fallback la string brut
        set('Address', result.strada || result.adresa);
        // Țara și județul întâi: schimbarea județului comută câmpul Oraș (input <-> select sector)
        const countryEl = document.querySelector(`[name="${prefix}Country"]`);
        if (countryEl) countryEl.value = 'RO';
        // CountrySubentity este SELECT cu valori RO-XX
        if (result.judetCod) {
            const countyEl = document.querySelector(`[name="${prefix}CountrySubentity"]`);
            if (countyEl && [...countyEl.options].some(o => o.value === result.judetCod)) {
                countyEl.value = result.judetCod;
                countyEl.dispatchEvent(new Event('change'));
            }
        }
        if (result.judetCod === 'RO-B') {
            // București: SECTOR1..SECTOR6, nu localitatea întoarsă de ANAF
            const cityEl = document.querySelector(`[name="${prefix}City"]`);
            const sector = bucharestSector(result.oras, result.adresa, result.codPostal);
            if (cityEl) cityEl.value = sector;
            if (!sector) showToast('Selectați sectorul (București).', 'warning', 'ANAF nu a indicat sectorul în adresă.');
        } else {
            set('City', result.oras);
        }
        set('Phone',   result.telefon);
        // câmpurile s-au completat fără evenimente: CIF-ul și erorile BR se recalculează în _updateBRPanel
        if (isSupplier) updateAllVATTypes(); // plătitor TVA → articolele trec pe cota standard
        _updateBRPanel();

        _setCifNote(document.querySelector(`[name="${prefix}VAT"]`), result);
        // Toast cu status TVA + eFactura
        const statuses = [
            result.tvaActiv ? 'Plătitor TVA' : 'Neplătitor TVA',
            result.statusEFactura ? 'Înregistrat eFactura' : null
        ].filter(Boolean).join(' · ');
        const bad = result.inactiv || result.dataRadiere;
        showToast(`Date ANAF importate: ${result.denumire || cif}`, bad ? 'warning' : 'success', statuses);
    } catch (err) {
        showToast('Eroare lookup CIF ANAF: ' + err.message, 'error',
                  'Verificați că receiver.php este disponibil pe server.');
    } finally {
        if (btn) _btnDone(btn);
    }
};

// Probează receiver.php — dacă e disponibil, afișează item-urile ANAF.
// Pornită fără internet (sau rețeaua telefonului încă se reconectează): se reîncearcă la revenirea
// internetului, la revenirea în aplicație și după 5 / 15 / 45 s, până răspunde o dată.
let _receiverOk = false, _probing = false;
async function _probeAnaf() {
    if (_receiverOk || _probing) return;
    _probing = true;
    const available = await probeReceiver().catch(() => false);
    _probing = false;
    if (!available && _receiverOk) return;
    _receiverOk = available;
    sendErrorsTo(available);
    // subsolul „Date și confidențialitate”: adresa reală a receiver.php, fără https://
    document.body.classList.toggle('has-receiver', available);
    if (available) {
        // Item-urile ANAF din meniul "Acțiuni" sunt grupate într-un wrapper hidden.
        document.querySelectorAll('.actions-menu-anaf').forEach(el => el.removeAttribute('hidden'));
        document.querySelectorAll('.anaf-cif-btn').forEach(b => b.style.removeProperty('display'));
    }
}
{
    const url = new URL('./receiver.php', location.href);
    document.querySelectorAll('.receiver-url').forEach(el => { el.textContent = url.host + url.pathname; });
    _probeAnaf();
    [5000, 15000, 45000].forEach(ms => setTimeout(_probeAnaf, ms));
    window.addEventListener('online', _probeAnaf);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) _probeAnaf(); });
}

// ============================================================================
// Descarcă PDF: PDF cu text real (jsPDF + font DejaVu cu diacritice), vezi js/pdf.js.
// ============================================================================

window.downloadPDF = async function() {
    if (!currentInvoice) {
        showToast('Nicio factură încărcată. Deschideți un XML eFactura mai întâi.', 'warning');
        return;
    }
    const btn = document.getElementById('btnDownloadPDF');
    if (btn) _btnLoading(btn, 'Generare PDF...');

    try {
        const data = withoutEmptyLines(() => {
            const d = printHandler.collectInvoiceData();
            // prețul și cota ca în formular (prețul cu toate zecimalele, cota fără ,00)
            document.querySelectorAll('.line-item').forEach((el, i) => {
                const idx = el.dataset.index;
                if (!d.items[i]) return;
                const pEl = document.querySelector(`[name="price${idx}"]`);
                if (pEl && !d.pricesInclVat) d.items[i].price = formatDp(getRaw(pEl), DP_PRICE);
                const t = document.querySelector(`[name="vatType${idx}"]`)?.value;
                d.items[i].vatRate = t && t !== 'S' ? t : formatDp(getRaw(document.querySelector(`[name="vatRate${idx}"]`)), DP_RATE);
            });
            d.typeCode = document.querySelector('[name="invoiceTypeCode"]')?.value || '380';
            d.payments = Array.from(document.querySelectorAll('.payment-means-row')).map(r => ({
                label: (r.querySelector('[name^="paymentMeansCode"]')?.selectedOptions[0]?.textContent || '').trim(),
                iban: (r.querySelector('[name^="paymentMeansIBAN"]')?.value || '').trim(),
            })).filter(p => p.iban || p.label);
            return d;
        });
        const doc = await buildInvoicePdf(data);
        doc.save('factura_' + (data.invoiceNumber || 'factura').replace(/[^a-zA-Z0-9_-]/g, '_') + '.pdf');
        showToast('PDF generat și descărcat.', 'success');
    } catch (err) {
        showToast('Eroare la generarea PDF: ' + err.message, 'error',
                  'Verificați că js/vendor/jspdf.umd.min.js și js/vendor/fonts/ sunt prezente.');
    } finally {
        if (btn) _btnDone(btn);
    }
};

// ============================================================================
// PR-A19 (Track 2 D): Numerotare automată cu serie + contor + an
// Cheia localStorage: efactura.sequence.v1
// Structura: { serie: string, an: number, contor: number }
// Generează numere de forma: RFT2026-0001
// ============================================================================


/** Actualizează previzualizarea din modal cu valorile curente. */
function _seqUpdatePreview() {
    const preview = document.getElementById('seq-preview');
    if (preview) preview.textContent = _seqFormat({
        serie:     (document.getElementById('seq-serie')?.value || '').trim().toUpperCase(),
        an:        parseInt(document.getElementById('seq-year')?.value) || new Date().getFullYear(),
        contor:    Math.max(1, parseInt(document.getElementById('seq-counter')?.value) || 1),
        includeAn: document.getElementById('seq-include-an')?.checked ?? true,
        cifre:     document.getElementById('seq-cifre')?.value,
    });
}

/** Injectează modal-ul în DOM dacă nu există deja. */
function _ensureNewInvoiceModal() {
    if (document.getElementById('modal-new-invoice')) return;
    const modal = document.createElement('div');
    modal.id = 'modal-new-invoice';
    modal.className = 'modal-overlay';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'modal-new-invoice-title');
    modal.innerHTML = `
<div class="modal-box">
    <h2 class="modal-title" id="modal-new-invoice-title">Numerotare</h2>
    <p class="modal-sub">Seria și numărul următor. Contorul crește când salvezi XML-ul; un număr nesalvat se refolosește.</p>
    <div class="form-group">
        <label class="form-label" for="seq-serie">Serie</label>
        <input id="seq-serie" class="form-input mono" maxlength="10" placeholder="RFT" style="text-transform:uppercase">
    </div>
    <div class="compact-grid" style="grid-template-columns:1fr 1fr;gap:8px">
        <div class="form-group">
            <label class="form-label" for="seq-year">An</label>
            <input id="seq-year" class="form-input mono" type="number" min="2000" max="2099" readonly>
        </div>
        <div class="form-group">
            <label class="form-label" for="seq-counter">Nr. următor</label>
            <input id="seq-counter" class="form-input mono" type="number" min="1" max="99999" step="1">
        </div>
    </div>
    <div class="compact-grid" style="grid-template-columns:1fr 1fr;gap:8px">
        <div class="form-group">
            <label class="form-label" for="seq-cifre">Cifre contor</label>
            <input id="seq-cifre" class="form-input mono" type="number" min="1" max="8" step="1" value="4">
        </div>
        <div class="form-group" style="display:flex;align-items:center;gap:8px;padding-top:22px">
            <input id="seq-include-an" type="checkbox" checked>
            <label for="seq-include-an" class="form-label" style="margin:0">Include an în număr</label>
        </div>
    </div>
    <div class="form-group">
        <label class="form-label">Previzualizare număr factură</label>
        <div id="seq-preview" class="modal-preview">RFT ${new Date().getFullYear()}0001</div>
    </div>
    <div class="modal-actions">
        <button type="button" class="button button-secondary" id="btnCloseNewInvoice">Anulează</button>
        <button type="button" class="button" id="btnSaveNumbering">Salvează</button>
    </div>
</div>`;
    document.body.appendChild(modal);

    // Wire events
    document.getElementById('btnCloseNewInvoice').addEventListener('click', window.closeNewInvoiceModal);
    document.getElementById('btnSaveNumbering').addEventListener('click', _saveNumbering);
    document.getElementById('seq-serie').addEventListener('input', _seqUpdatePreview);
    document.getElementById('seq-counter').addEventListener('input', _seqUpdatePreview);
    document.getElementById('seq-include-an').addEventListener('change', _seqUpdatePreview);
    document.getElementById('seq-cifre').addEventListener('input', _seqUpdatePreview);

    // Close on backdrop click
    modal.addEventListener('click', function(e) {
        if (e.target === modal) window.closeNewInvoiceModal();
    });

    // Esc key
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && modal.classList.contains('is-open')) {
            window.closeNewInvoiceModal();
        }
    });
}

/**
 * Deschide „Numerotare” (⚙ de lângă Număr Factură) cu valorile curente din secvență.
 */
window.openNewInvoiceModal = function() {
    _ensureNewInvoiceModal();
    const seq = _seqRead();

    const serieEl      = document.getElementById('seq-serie');
    const yearEl       = document.getElementById('seq-year');
    const counterEl    = document.getElementById('seq-counter');
    const includeAnEl  = document.getElementById('seq-include-an');
    const cifreEl      = document.getElementById('seq-cifre');

    if (serieEl)      serieEl.value     = seq.serie || 'RFT';
    if (yearEl)       yearEl.value      = new Date().getFullYear();
    if (counterEl)    counterEl.value   = seq.contor || 1;
    if (includeAnEl)  includeAnEl.checked = seq.includeAn !== false;
    if (cifreEl)      cifreEl.value     = seq.cifre || 4;

    _seqUpdatePreview();

    const modal = document.getElementById('modal-new-invoice');
    modal.classList.add('is-open');
    serieEl?.focus();
};

/** Formularul are o factură (client sau un articol cu denumire)? */
function _formHasContent() {
    if (document.querySelector('[name="customerName"]')?.value.trim()) return true;
    return [...document.querySelectorAll('[name^="description"]')].some(el => el.value.trim());
}

/** Închide modal-ul "Factură Nouă". */
window.closeNewInvoiceModal = function() {
    document.getElementById('modal-new-invoice')?.classList.remove('is-open');
};

/** Seria din „Numerotare”. */
function _seqFromModal() {
    const v = id => document.getElementById(id);
    return {
        serie: (v('seq-serie')?.value || 'RFT').trim().toUpperCase(),
        an: new Date().getFullYear(),
        contor: Math.max(1, parseInt(v('seq-counter')?.value) || 1),
        includeAn: v('seq-include-an') ? v('seq-include-an').checked : true,
        cifre: Math.max(1, Math.min(8, parseInt(v('seq-cifre')?.value) || 4)),
    };
}

/** „Numerotare” → Salvează: seria nouă; o factură nouă încă nesalvată (cu numărul vechi din serie) primește numărul nou. */
function _saveNumbering() {
    const before = _seqFormat({ ..._seqRead(), an: new Date().getFullYear() });
    const seq = _seqFromModal();
    _seqWrite(seq);
    const numEl = document.querySelector('[name="invoiceNumber"]');
    if (numEl && numEl.value.trim() === before && numEl.value.trim() !== _seqFormat(seq)) {
        numEl.value = _seqFormat(seq);
        numEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    window.closeNewInvoiceModal();
    showToast(`Numărul următor: ${_seqFormat(seq)}`, 'success');
}

/**
 * Factură nouă cu numărul următor din serie (contorul crește la Salvează XML).
 * keep: clientul și articolele facturii deschise (Duplică, recurente).
 */
window.generateNewInvoice = function({ keep = false } = {}) {
    const seq = { ..._seqRead(), an: new Date().getFullYear() };
    const invoiceNumber = _seqFormat(seq);

    // Contorul crește abia la „Salvează XML” (_seqAdvanceIfUsed): un număr generat și
    // abandonat se refolosește, ca seria să nu aibă găuri.
    _seqWrite(seq);

    // keep: formularul curent scris într-un XML curat — fără atașamente/referințe din factura veche;
    // scadența păstrează același număr de zile.
    keep = keep && _formHasContent();
    const ro = (v) => { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec((v || '').trim()); return m ? new Date(+m[3], m[2] - 1, +m[1]) : null; };
    const oldIssue = ro(document.querySelector('[name="issueDate"]')?.value);
    const oldDue = ro(document.querySelector('[name="dueDate"]')?.value);
    const dueDays = oldIssue && oldDue ? Math.round((oldDue - oldIssue) / 86400000) : null;

    // Cu prețuri cu TVA inclus, valorile tastate (cu TVA) se pun la loc exact după drumul prin XML
    const inclKept = keep && _keepInclVatRaw();

    // Creează o factură goală (sau din formularul curent) și populează formularul
    currentInvoice = createEmptyInvoice();
    if (keep) fillXmlFromForm(currentInvoice);
    const serializer = new XMLSerializer();
    const serialized = serializer.serializeToString(currentInvoice).replace(/^<\?xml[^?]*\?>\s*/, '');
    const xmlString = '<?xml version="1.0" encoding="UTF-8"?>\n' + serialized;
    parseXML(xmlString);

    // Setează numărul de factură generat
    const numEl = document.querySelector('[name="invoiceNumber"]');
    if (numEl) numEl.value = invoiceNumber;

    // Setează data emiterii la azi
    const today = new Date();
    const pad   = n => String(n).padStart(2, '0');
    const dateStr = `${pad(today.getDate())}.${pad(today.getMonth() + 1)}.${today.getFullYear()}`;
    const dateEl = document.querySelector('[name="issueDate"]');
    if (dateEl) dateEl.value = dateStr;
    if (keep) {
        const dueEl = document.querySelector('[name="dueDate"]');
        if (dueEl && dueDays !== null) {
            const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + dueDays);
            dueEl.value = `${pad(due.getDate())}.${pad(due.getMonth() + 1)}.${due.getFullYear()}`;
        }
        ['billingRefId', 'billingRefDate', 'deliveryDate'].forEach(n => {
            const el = document.querySelector(`[name="${n}"]`);
            if (el) el.value = '';
        });
    }

    // Populează furnizorul din profil dacă există
    const profil = getJSON('efactura.profil.v1', null);
    if (profil) {
        SUPPLIER_FIELDS.forEach(f => {
            const el = document.querySelector(`[name="${f}"]`);
            if (el && profil[f] !== undefined) el.value = profil[f];
        });
    }
    if (inclKept) {
        _restoreInclVatRaw(inclKept);
    } else if (!keep) {
        _applyProfileInclVat(profil);
    } else {
        _syncInclVatToggle();
    }

    if (!keep) addLineItem();
    mobileStartWizard();
    _updateBRPanel();
    bnrFill({ force: true, onFilled: _bnrFilled }); // factură în valută: cursul pentru data de azi
    showToast(`Factură nouă creată: ${invoiceNumber}`, 'success', 'Contorul crește când salvezi XML-ul.');
};

// Factură Nouă din antet; js/app/index.js o înlocuiește cu varianta care întreabă de modificările nesalvate.
window.newInvoice = () => window.generateNewInvoice();

/** Valorile tastate cu TVA (preț, discount, reduceri/taxe), dacă e pornit „Prețuri cu TVA inclus”; altfel null. */
function _keepInclVatRaw() {
    if (!inclVat()) return null;
    return ['price', 'lineDiscount', 'chargeAmount', 'chargeBaseAmount']
        .map(n => [...document.querySelectorAll(`[name^="${n}"]`)].map(el => el.dataset.raw ?? el.value));
}

/** Pune la loc valorile din _keepInclVatRaw după drumul prin XML, pornește comutatorul și recalculează tot. */
function _restoreInclVatRaw(kept) {
    ['price', 'lineDiscount', 'chargeAmount', 'chargeBaseAmount'].forEach((n, k) =>
        document.querySelectorAll(`[name^="${n}"]`).forEach((el, i) => { if (kept[k][i] !== undefined && kept[k][i] !== '') setRaw(el, kept[k][i], n === 'price' ? DP_PRICE : 2); }));
    _setInclVatState(true);
    _syncInclVatToggle();
    updateTotals();
}

// Legătura cu modulul nou (js/app/): doar funcții care există deja, expuse.
window.efacturaApi = {
    parseXML, fillXmlFromForm, createEmptyInvoice, handleStorno,
    generateNewInvoice: (...a) => window.generateNewInvoice(...a),
    currentInvoiceCopy: () => (currentInvoice ? currentInvoice.cloneNode(true) : createEmptyInvoice()),
    keepInclVatRaw: _keepInclVatRaw,
    restoreInclVatRaw: _restoreInclVatRaw,
    isUnsaved: () => _unsaved, markDirty: _markDirty,
    setPricesInclVat,
    // E3: lista de sugestii (adresar clienți) și recalcularea după câmpuri completate prin cod
    showSuggest: _showSuggest, hideSuggest: () => _hideCatalogDropdown(),
    unitOptions: (code) => { if (code) addUnitCode(code); return createUnitCodeOptionsHTML(code); },
    refreshAfterFill: () => { updateTotals(); _updateBRPanel(); _markDirty(); },
    // numărul următor din serie, ca la Factură Nouă (contorul crește abia la „Salvează XML”)
    nextInvoiceNumber: () => _seqFormat({ ..._seqRead(), an: new Date().getFullYear() }),
};

/**
 * Banner an nou (D24) — resetează contorul la 1 pentru noul an.
 */
window.yearRolloverReset = function() {
    const seq = _seqRead();
    const newYear = new Date().getFullYear();
    _seqWrite({ ...seq, an: newYear, contor: 1 });
    document.getElementById('year-rollover-banner')?.remove();
    showToast(`Seria ${seq.serie}: contor resetat la 1 pentru ${newYear}.`, 'success');
};

/**
 * Banner an nou (D24) — continuă cu contorul existent pentru noul an.
 */
window.yearRolloverContinue = function() {
    const seq = _seqRead();
    const newYear = new Date().getFullYear();
    _seqWrite({ ...seq, an: newYear });
    document.getElementById('year-rollover-banner')?.remove();
    showToast(`Seria ${seq.serie}: continuă cu nr. ${seq.contor} pentru ${newYear}.`, 'info');
};

/** Verifică dacă secvența aparține unui an anterior → injectează banner D24. */
function _checkYearRollover() {
    const seq  = _seqRead();
    const year = new Date().getFullYear();
    if (!seq.an || seq.an >= year) return; // nicio problemă

    // Evită duplicat
    if (document.getElementById('year-rollover-banner')) return;

    const banner = document.createElement('div');
    banner.id        = 'year-rollover-banner';
    banner.className = 'year-rollover-banner';
    banner.innerHTML = `
<p>
    <strong>An nou ${year} detectat.</strong>
    Seria <em>${_escapeHtml(seq.serie)}</em> are contorul la ${seq.contor} (an ${seq.an}).
    Alegeți cum să continuați numerotarea în ${year}.
</p>
<div class="banner-actions">
    <button type="button" class="button button-small button-secondary" data-click="window.yearRolloverContinue()">
        Continuă cu ${seq.contor}
    </button>
    <button type="button" class="button button-small" data-click="window.yearRolloverReset()">
        Resetează la 1
    </button>
</div>`;

    // Injectează sub header (primul copil al .container)
    const container = document.querySelector('.container');
    const header    = container?.querySelector('.header');
    if (header?.nextSibling) {
        container.insertBefore(banner, header.nextSibling);
    } else if (container) {
        container.appendChild(banner);
    }
}

// Verifică rollover la DOMContentLoaded (după ce restul UI este inițializat)
document.addEventListener('DOMContentLoaded', _checkYearRollover);

// ============================================================================
// PR-A13: Catalog produse IndexedDB — autocomplete + save (D15)
// Câmpul "Denumire" din fiecare linie factură primește sugestii din catalog.
// ============================================================================

/** ID-ul timeout-ului de debounce pentru autocomplete. */
let _catalogDebounceTimer = null;

/** Dropdown curent deschis (referință pentru cleanup). */
let _activeCatalogDropdown = null;

/**
 * Lista de sugestii sub un câmp (catalog la Denumire; adresarul aplicației la client).
 * Clic sau ↑↓ + Enter alege, Esc închide.
 * @param {HTMLInputElement} input
 * @param {Array<{name:string, meta?:string, priceText?:string, note?:string}>} items
 * @param {(item:Object) => void} onPick
 * @param {{label?:string, head?:string, empty?:string}} opts
 */
function _showSuggest(input, items, onPick, opts = {}) {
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
function _showCatalogDropdown(input, items, lineIndex) {
    _showSuggest(input, items.map(item => item.proposed != null
        ? item
        : { ...item, meta: `${item.unit} · ${item.price} RON · TVA ${item.vatType} ${item.vatRate}%` }),
        chosen => _applyCatalogItem(chosen, lineIndex),
        { label: 'Sugestii catalog produse', empty: `Niciun produs în catalog pentru "${input.value}"`, head: items.some(i => i.proposed != null) ? 'Produse' : '' });
}

/** Ascunde dropdown-ul activ. */
function _hideCatalogDropdown() {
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
function _applyCatalogItem(item, lineIndex) {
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
}

/**
 * Inițializează event delegation pe #lineItems pentru autocomplete catalog.
 * Apelat din initializeUI().
 */
function _initCatalogAutocomplete() {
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

// Inițializare catalog la DOMContentLoaded
document.addEventListener('DOMContentLoaded', _initCatalogAutocomplete);




// Create print handler instance
const printHandler = new InvoicePrintHandler();

// Cu prețuri cu TVA inclus, factura tipărită (standard, compact, PDF) arată prețul fără TVA cu 4 zecimale
// (obligatoriu, Codul fiscal art. 319), coloana „Preț cu TVA”, reducerea și valoarea liniei fără TVA.
{
    const collect = printHandler.collectInvoiceData.bind(printHandler);
    printHandler.collectInvoiceData = () => {
        const d = collect();
        if (!inclVat()) return d;
        d.pricesInclVat = true;
        document.querySelectorAll('.line-item').forEach((el, i) => {
            const it = d.items[i];
            if (!it) return;
            const a = lineAmounts(el.dataset.index);
            it.price = formatDp(a.price, 4);
            it.priceGross = formatDp(a.priceGross, [2, 4]);
            it.discount = a.discount.eq(0) ? '' : format2(a.discount);
            it.totalAmount = format2(a.net);
        });
        return d;
    };
}

// Initialize when the document is ready
document.addEventListener('DOMContentLoaded', () => {
    setupActionsMenu();
});

/**
 * Acțiunile de sub total: Salvează XML (onclick), meniul „Tipărește / PDF ▾” (standard, compact,
 * Descarcă PDF, modelul facturii, Logo și certificări) și, cu receiver.php, Validare ANAF / PDF ANAF.
 * Toate au data-action.
 */
document.querySelector('.footer-privacy-btn')?.addEventListener('click', (e) => {
    const open = e.currentTarget.getAttribute('aria-expanded') !== 'true';
    e.currentTarget.setAttribute('aria-expanded', String(open));
    document.getElementById('privacyPanel').hidden = !open;
});

/** Meniu ▾ sub un buton: clic deschide/închide, clic în afară sau Escape închide. shouldOpen=false → clicul nu deschide. */
function _dropdown(trigger, menu, shouldOpen = () => true) {
    const setOpen = (open) => {
        menu.hidden = !open;
        trigger.setAttribute('aria-expanded', String(open));
        if (!open) return;
        // jos nu încape (pagina derulată la capăt): deasupra, dacă acolo încape
        menu.classList.remove('opens-up');
        const r = menu.getBoundingClientRect();
        if (r.bottom > innerHeight && trigger.getBoundingClientRect().top > r.height + 8) menu.classList.add('opens-up');
    };
    trigger.addEventListener('click', (e) => {
        if (!shouldOpen()) return;
        e.stopPropagation();
        setOpen(menu.hidden);
    });
    document.addEventListener('click', (e) => {
        if (!menu.hidden && !menu.contains(e.target) && e.target !== trigger) setOpen(false);
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !menu.hidden) {
            setOpen(false);
            trigger.focus();
        }
    });
    return setOpen;
}

function setupActionsMenu() {
    const trigger = document.getElementById('btnPrintMenu');
    const menu = document.getElementById('printMenu');
    const box = document.querySelector('.doc-actions');
    if (!trigger || !menu || !box) return;

    const setOpen = _dropdown(trigger, menu);
    // XML ▾ (doar cu un fișier XML încărcat): Generează XML / Diferențe XML; „XML” rămâne un clic
    const xmlBtn = document.getElementById('btnXml'), xmlMenu = document.getElementById('xmlMenu');
    const setXmlOpen = xmlBtn && xmlMenu ? _dropdown(xmlBtn, xmlMenu) : () => {};

    // starea meniului: modelul bifat și câte imagini sunt (ex. „1 + 4”)
    const syncBranding = (b = getBranding()) => {
        menu.querySelectorAll('[data-action="model"]').forEach(el =>
            el.setAttribute('aria-checked', String(el.dataset.model === b.model)));
        menu.querySelectorAll('[data-action="format"]').forEach(el =>
            el.setAttribute('aria-checked', String(el.dataset.format === b.format)));
        const count = document.getElementById('brandingCount');
        if (count) count.textContent = b.logo || b.certs.length ? `${b.logo ? 1 : 0} + ${b.certs.length}` : '';
    };
    syncBranding();
    onBrandingChange(syncBranding);

    box.addEventListener('click', (e) => {
        const item = e.target.closest('[data-action]');
        if (!item) return;
        if (item.dataset.action === 'model') {
            // meniul rămâne deschis: se vede bifa mutată
            if (MODELS[item.dataset.model]) setBranding({ model: item.dataset.model });
            syncBranding();
            return;
        }
        if (item.dataset.action === 'format') {
            // „Format la tipărire” e o opțiune, ca modelul: meniul rămâne deschis
            setBranding({ format: item.dataset.format });
            syncBranding();
            return;
        }
        setOpen(false);
        setXmlOpen(false);
        switch (item.dataset.action) {
            case 'xml':
                saveXML();
                break;
            case 'xmlDiff':
                openXmlDiff();
                break;
            case 'branding':
                openBrandingDialog();
                break;
            case 'print':
                printHandler.setTemplate(getBranding().format);
                printHandler.print();
                break;
            case 'downloadPdf':
                window.downloadPDF?.();
                break;
            case 'pdfAnaf':
                window.downloadPdfAnaf?.();
                break;
            case 'validateAnaf':
                window.validateAnaf?.();
                break;
        }
    });
}