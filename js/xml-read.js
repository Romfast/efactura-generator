// XML → formular: parseXML și populate* (antet, părți, livrare, articole, reduceri, plată) + totalurile din XML.
// Mutat din script.js (beta-88, docs/plan-script-split.md pasul 6).
import { formatter } from './formatter.js?v=0.9-beta-87';
import { Big, parseStrict } from './numeric.js?v=0.9-beta-70';
import { bnrMarkManual } from './bnr.js?v=0.9-beta-77';
import { mobileAfterLoad } from './mobile.js?v=0.9-beta-96';
import { INVOICE_TYPES } from './codes.js?v=0.9-beta-80';
import { getXMLValue, creditNoteToInvoiceDoc } from './xml.js?v=0.9-beta-80';
import { handleError } from './dom.js?v=0.9-beta-87';
import { initializeLocationSelectors } from './locations.js?v=0.9-beta-94';
import { parseIdentifications } from './identifications.js?v=0.9-beta-87';
import { validateMath } from './totals.js?v=0.9-beta-86';
import { _updateBRPanel } from './br-panel.js?v=0.9-beta-96';
import { S, _setXmlOrig } from './state.js?v=0.9-beta-88';
import { addDynamicVatExemptionCode, createLineItemHTML, addVATBreakdownRow, addUnitCode, populatePaymentMeans, seedNumericRawForLineItem, setupAllowanceChargeListeners, addChargeVatTypeChangeListener, displayAllowanceCharges, handleLineItemChange, _setInclVatState, _syncInclVatToggle, displayVATBreakdown, _updateExchangeRateField } from './form.js?v=0.9-beta-97';

export function parseXML(xmlContent) {
    S.unsaved = false;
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

        S.invoice = xmlDoc;
        S.manualVatRows.clear();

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

export function storeOriginalTotals(xmlDoc) {
    const taxTotal = xmlDoc.querySelector('cac\\:TaxTotal, TaxTotal');
    const monetaryTotal = xmlDoc.querySelector('cac\\:LegalMonetaryTotal, LegalMonetaryTotal');

    S.originalTotals = {
        subtotal: getXMLValue(monetaryTotal, 'cbc\\:LineExtensionAmount, LineExtensionAmount'),
        allowances: getXMLValue(monetaryTotal, 'cbc\\:AllowanceTotalAmount, AllowanceTotalAmount', '0'),
        charges: getXMLValue(monetaryTotal, 'cbc\\:ChargeTotalAmount, ChargeTotalAmount', '0'),
        netAmount: getXMLValue(monetaryTotal, 'cbc\\:TaxExclusiveAmount, TaxExclusiveAmount'),
        totalVat: getXMLValue(taxTotal, 'cbc\\:TaxAmount, TaxAmount'),
        total: getXMLValue(monetaryTotal, 'cbc\\:TaxInclusiveAmount, TaxInclusiveAmount')
    };

    // console.log('Original totals from XML:', S.originalTotals);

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
    S.originalTotals.vatBreakdown = vatBreakdown;
}

export function restoreOriginalTotals() {
    if (!S.originalTotals) return;

    // Display exact values from XML with formatting
    document.getElementById('subtotal').textContent = formatter.formatCurrency(S.originalTotals.subtotal);
    document.getElementById('totalAllowances').textContent = formatter.formatCurrency(S.originalTotals.allowances);
    document.getElementById('totalCharges').textContent = formatter.formatCurrency(S.originalTotals.charges);
    document.getElementById('netAmount').textContent = formatter.formatCurrency(S.originalTotals.netAmount);
    document.getElementById('vat').textContent = formatter.formatCurrency(S.originalTotals.totalVat);
    
    document.getElementById('total').textContent = formatter.formatCurrency(S.originalTotals.total);

    const container = document.getElementById('vatBreakdownRows');
    if (container) {
        container.innerHTML = '';

        if (S.originalTotals.vatBreakdown && S.originalTotals.vatBreakdown.length > 0) {
            S.originalTotals.vatBreakdown.forEach(vat => {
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

export function updateNoteCounter() {
    const noteInput = document.querySelector('[name="invoiceNote"]');
    const counter = document.querySelector('.note-counter');
    if (noteInput && counter) {
        const length = noteInput.value.length;
        counter.textContent = `${length}/900 caractere`;
    }
}

export function populateBasicDetails(xmlDoc) {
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

export function populatePartyDetails(xmlDoc) {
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
export function populateDelivery(xmlDoc) {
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

export function populateAllowanceCharges(xmlDoc) {
    const charges = parseAllowanceCharges(xmlDoc);
    displayAllowanceCharges(charges);

    charges.forEach((_, index) => {
        setupAllowanceChargeListeners(index);
        addChargeVatTypeChangeListener(index);
    });
}

export function populateBillingReference(xmlDoc) {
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

export function populateLineItems(xmlDoc) {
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

export function parseAllowanceCharges(xmlDoc) {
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
