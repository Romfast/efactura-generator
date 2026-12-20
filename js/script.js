import { format2, formatDp, getRaw, markDirty, DP_PRICE, DP_RATE } from './numeric.js?v=0.9-beta-70';
import './stepper.js?v=0.9-beta-97';
import { validateCIF } from './validation/cif.js?v=0.9-beta-95';
import { validateIBAN } from './validation/iban.js?v=0.9-beta-70';
import { runBRRules } from './validation/br-ro.js?v=0.9-beta-95';
import { probeReceiver, sendErrorsTo, anafValidate, anafCifLookup, anafPdf } from './anaf.js?v=0.9-beta-74';
import { _seqRead, _seqAdvanceIfUsed, _seqFormat } from './numbering.js?v=0.9-beta-81';
import { formatXML, serializeXML } from './xml.js?v=0.9-beta-80';
import { showXmlDiff } from './xmldiff.js?v=0.9-beta-84';
import { showToast, handleError } from './dom.js?v=0.9-beta-87';
import { formatDateToRomanian, createDatePicker, restrictDateInput } from './dates.js?v=0.9-beta-85';
import { initializeLocationSelectors, bucharestSector } from './locations.js?v=0.9-beta-94';
import { inclVat, lineAmounts, validateMath } from './totals.js?v=0.9-beta-86';
import { buildInvoicePdf } from './pdf.js?v=0.9-beta-70';
import { getBranding, setBranding, MODELS, openBrandingDialog, onBrandingChange } from './branding.js?v=0.9-beta-76';
import { InvoicePrintHandler } from './print.js?v=0.9-beta-87';
import { _setFieldError, _clearFieldError, _wireCIFValidation, collectInvoiceDataForBR, _setCifNote, _updateBRPanel, anafReadable } from './br-panel.js?v=0.9-beta-96';
import { createEmptyInvoice, fillXmlFromForm } from './xml-write.js?v=0.9-beta-87';
import { S, _markDirty, _setXmlOrig } from './state.js?v=0.9-beta-88';
import { _currentXMLString, setupInlineEditing, validateForm, updateAllVATTypes, addUnitCode, createUnitCodeOptionsHTML, addPaymentMeansRow, removePaymentMeansRow, addAllowanceCharge, removeAllowanceCharge, addLineItem, withoutEmptyLines, removeLineItem, handleLineItemChange, handleStorno, updateTotals, refreshTotals, setPricesInclVat, _syncInclVatToggle, displayVATBreakdown, addExchangeRateField } from './form.js?v=0.9-beta-97';
import { parseXML, updateNoteCounter } from './xml-read.js?v=0.9-beta-97';
import { handleFileSelect, _markActiveDirty, setupDragAndDrop } from './files.js?v=0.9-beta-97';
import { _updateProfileButtons, saveSupplierProfile, useSupplierProfile, deleteSupplierProfile, _keepInclVatRaw, _restoreInclVatRaw, _checkYearRollover } from './new-invoice.js?v=0.9-beta-97';
import { _showSuggest, _hideCatalogDropdown, _initCatalogAutocomplete } from './suggest.js?v=0.9-beta-97';

// Global variables

// Initialize event listeners
document.addEventListener('DOMContentLoaded', async function() {
    document.getElementById('fileInput').addEventListener('change', handleFileSelect);
    setupDragAndDrop();
    initializeUI();
    
    if (!S.invoice) {
        S.invoice = createEmptyInvoice();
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
    import('./app/index.js?v=0.9-beta-92').catch(err => { window.efacturaAppFailed = true; console.warn('[app] modulul nou nu a pornit:', err); });
});

// Initialize event listeners for existing line items
document.querySelectorAll('.line-item').forEach((item, index) => {
    handleLineItemChange(index);
});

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

// ─────────────────────────────────────────────────────────
// PR-A14: Multi-XML bulk mode
// ─────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────

// Modificări nesalvate: orice tastare a utilizatorului în formular; se șterg la salvarea XML
// și la încărcarea/crearea unei facturi. Cu modificări, închiderea paginii cere confirmare.
document.addEventListener('input', (e) => { if (e.isTrusted && e.target.closest?.('#invoiceForm')) _markDirty(); });
document.addEventListener('change', (e) => { if (e.isTrusted && e.target.closest?.('#invoiceForm')) _markDirty(); });
window.addEventListener('beforeunload', (e) => {
    if (!S.unsaved) return;
    e.preventDefault();
    e.returnValue = '';
});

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

    if (!S.invoice) {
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

// ============================================================================
// A6: BillingReference (cac:BillingReference / cac:InvoiceDocumentReference)
// Populate + update helpers. UI: câmpuri billingRefId + billingRefDate în
// Detalii Factură. La Stornare, handleStorno() auto-populează cu ID + dată
// facturii originale.
// ============================================================================

// ============================================================================
// A5: PaymentMeans (cac:PaymentMeans multiple)
// UI: secțiune "Modalități de Plată" cu rânduri dinamice (cod + IBAN).
// PAYMENT_MEANS_CODES definit la top lângă VAT_TYPES (nu duplicat).
// ============================================================================

// Rând complet gol: fără denumire și cu preț 0/gol (cantitatea implicită nu contează).

function saveXML() {
    withoutEmptyLines(saveXMLCore, true);
}

/** XML ▾ → Diferențe: fișierul încărcat față de ce ar genera „Generează XML” acum (aceeași formatare). */
function openXmlDiff() {
    if (!S.xmlOrig) return;
    let now;
    withoutEmptyLines(() => {
        const doc = (S.invoice || createEmptyInvoice()).cloneNode(true);
        fillXmlFromForm(doc);
        now = serializeXML(doc);
    });
    const orig = formatXML(S.xmlOrig.xml.replace(/^\uFEFF/, '').trim());
    showXmlDiff({ name: S.xmlOrig.name, number: document.querySelector('[name="invoiceNumber"]')?.value.trim(), orig, now });
}

/**
 * „Salvează”: factura intră în memoria browserului (lista Facturi), fără fișier. Merge și cu erori
 * (se țin minte: cipul „Cu erori” din listă); „Generează XML” verifică. Cere doar numărul (cheia din memorie).
 */
function saveInvoice(auto = false) {
    const numEl = document.querySelector('[name="invoiceNumber"]');
    const number = numEl?.value.trim();
    if (!number) {
        if (auto) return;
        numEl?.classList.add('invalid');
        numEl?.focus();
        showToast('Completați numărul facturii înainte de salvare.', 'warning', 'După număr găsiți factura în lista Facturi.');
        return;
    }
    withoutEmptyLines(() => {
        try {
            if (!S.invoice) S.invoice = createEmptyInvoice();
            fillXmlFromForm(S.invoice);
            const xml = serializeXML(S.invoice);
            const errors = runBRRules(collectInvoiceDataForBR()).filter(v => v.severity === 'fatal' || v.severity === 'error').length;
            S.unsaved = false;
            _seqAdvanceIfUsed(number);
            document.dispatchEvent(new CustomEvent('efactura:xml-saved', { detail: { xml, number, generated: false, errors, auto } }));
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
        if (!S.invoice) {
            S.invoice = createEmptyInvoice();
        }

        const xmlDoc = S.invoice;
        fillXmlFromForm(xmlDoc);

        const xml = downloadXML(xmlDoc);
        S.unsaved = false;
        const number = document.querySelector('[name="invoiceNumber"]')?.value;
        _seqAdvanceIfUsed(number);
        // memoria din browser (js/app/) ascultă; descărcarea e deja făcută, deci memoria nu o poate bloca
        document.dispatchEvent(new CustomEvent('efactura:xml-saved', { detail: { xml, number, generated: true, errors: 0 } }));
    } catch (error) {
        handleError(error, 'Eroare la salvarea fișierului XML');
    }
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

// Expose pentru consumeri externi / debugging.
window.showToast = showToast;

window.openFilePicker = () => document.getElementById('fileInput').click();
// Bara de jos pe telefon: XML = Generează; cu un fișier XML încărcat deschide XML ▾ (Generează / Diferențe), ca pe desktop.
// Pe buton, nu prin data-click: altfel clicul ajunge la document și închide meniul abia deschis.
document.querySelector('.m-bar-save')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (S.xmlOrig) document.getElementById('btnXml')?.click(); else saveXML();
});

// ============================================================================
// PR-ANAF: Integrare API ANAF (validare + CIF lookup)
// Butonul "Validare ANAF" și butoanele "Caută CIF" sunt ascunse la start;
// probeReceiver() le afișează dacă receiver.php este disponibil.
// ============================================================================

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

/** Erorile ANAF, câte una pe rând, lizibile (primele 5). */
function _anafList(messages) {
    const lines = anafReadable(messages);
    return lines.slice(0, 5).map(l => '• ' + l).join('\n') + (lines.length > 5 ? `\n… și încă ${lines.length - 5}` : '');
}

/**
 * Validează factura curentă prin API-ul ANAF.
 * Necesită receiver.php cu "anaf_token" configurat în config.json.
 */
window.validateAnaf = async function() {
    if (!S.invoice) {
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
            showToast(`ANAF a respins factura: ${parts.join(', ')}`, 'error', _anafList(result.messages));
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
    if (!S.invoice) {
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
            showToast(`ANAF a respins XML-ul: ${errs.length || result.errors.length} erori`, 'error', _anafList(result.errors));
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

    if (/^(?!RO)[A-Z]{2}/i.test(cif)) {
        showToast('ANAF caută doar firme din România.', 'warning', 'Completați datele clientului străin manual.');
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
        _markDirty();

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
    if (!S.invoice) {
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

// Legătura cu modulul nou (js/app/): doar funcții care există deja, expuse.
window.efacturaApi = {
    parseXML, fillXmlFromForm, createEmptyInvoice, handleStorno,
    generateNewInvoice: (...a) => window.generateNewInvoice(...a),
    currentInvoiceCopy: () => (S.invoice ? S.invoice.cloneNode(true) : createEmptyInvoice()),
    keepInclVatRaw: _keepInclVatRaw,
    restoreInclVatRaw: _restoreInclVatRaw,
    isUnsaved: () => S.unsaved, markDirty: _markDirty,
    setPricesInclVat,
    // E3: lista de sugestii (adresar clienți) și recalcularea după câmpuri completate prin cod
    showSuggest: _showSuggest, hideSuggest: () => _hideCatalogDropdown(),
    unitOptions: (code) => { if (code) addUnitCode(code); return createUnitCodeOptionsHTML(code); },
    refreshAfterFill: () => { updateTotals(); _updateBRPanel(); _markDirty(); },
    // numărul următor din serie, ca la Factură Nouă (contorul crește abia la „Salvează XML”)
    nextInvoiceNumber: () => _seqFormat({ ..._seqRead(), an: new Date().getFullYear() }),
};

// Verifică rollover la DOMContentLoaded (după ce restul UI este inițializat)
document.addEventListener('DOMContentLoaded', _checkYearRollover);

// ============================================================================
// PR-A13: Catalog produse IndexedDB — autocomplete + save (D15)
// Câmpul "Denumire" din fiecare linie factură primește sugestii din catalog.
// ============================================================================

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