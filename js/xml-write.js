// Formular → XML: factura goală (createEmptyInvoice) și scrierea tuturor câmpurilor în documentul UBL (fillXmlFromForm).
// Fără stare: primește documentul, citește formularul. Nu depinde de script.js. Mutat din script.js (beta-87, docs/plan-script-split.md pasul 4).
import { formatter } from './formatter.js?v=0.9-beta-87';
import { Big, parseStrict, formatRaw, getRaw, DP_PRICE } from './numeric.js?v=0.9-beta-70';
import { XML_NAMESPACES, INVOICE_TYPES, ISO_3166_1_CODES, ROMANIAN_COUNTY_CODES, ALLOWANCE_REASON_CODES } from './codes.js?v=0.9-beta-80';
import { setXMLValue, createXMLElement } from './xml.js?v=0.9-beta-80';
import { parseRomanianDate } from './dates.js?v=0.9-beta-85';
import { saveIdentificationsToXML } from './identifications.js?v=0.9-beta-87';
import { lineAmounts, chargeAmounts } from './totals.js?v=0.9-beta-86';

export function splitNoteIntoChunks(text, maxLength) {
    if (!text) return [];
    const chunks = [];
    let remainingText = text;

    while (remainingText.length > 0) {
        if (remainingText.length <= maxLength) {
            chunks.push(remainingText);
            break;
        }

        let splitPoint = remainingText.substr(0, maxLength).lastIndexOf('\n');
        if (splitPoint === -1) {
            splitPoint = remainingText.substr(0, maxLength).lastIndexOf(' ');
        }
        if (splitPoint === -1) splitPoint = maxLength;

        chunks.push(remainingText.substr(0, splitPoint));
        remainingText = remainingText.substr(splitPoint + 1);
    }

    return chunks.filter(chunk => chunk.trim().length > 0);
}

export function updateDelivery(xmlDoc) {
    const root = xmlDoc.documentElement;
    Array.from(root.children).filter(e => e.localName === 'Delivery').forEach(e => e.remove());

    const get = (name) => (document.querySelector(`[name="${name}"]`)?.value || '').trim();
    const dateRaw = get('deliveryDate');
    const isoDate = /^\d{2}\.\d{2}\.\d{4}$/.test(dateRaw) ? parseRomanianDate(dateRaw) : '';
    const name = get('deliveryName');
    const country = get('deliveryCountry');
    const county = country === 'RO' ? get('deliveryCountrySubentity') : get('deliverySubdivision');
    const addr = { street: get('deliveryAddress'), city: get('deliveryCity'), zip: get('deliveryPostalZone') };
    const hasAddress = country || county || addr.street || addr.city || addr.zip;
    if (!isoDate && !name && !hasAddress) return;

    const el = (ns, tag, text) => createXMLElement(xmlDoc, ns, tag, text);
    const cbc = XML_NAMESPACES.cbc, cac = XML_NAMESPACES.cac;
    const deliveryEl = el(cac, 'cac:Delivery');
    if (isoDate) deliveryEl.appendChild(el(cbc, 'cbc:ActualDeliveryDate', isoDate));
    if (hasAddress) {
        const loc = el(cac, 'cac:DeliveryLocation');
        const address = el(cac, 'cac:Address');
        if (addr.street) address.appendChild(el(cbc, 'cbc:StreetName', addr.street));
        if (addr.city) address.appendChild(el(cbc, 'cbc:CityName', addr.city));
        if (addr.zip) address.appendChild(el(cbc, 'cbc:PostalZone', addr.zip));
        if (county) address.appendChild(el(cbc, 'cbc:CountrySubentity', county));
        if (country) {
            const countryEl = el(cac, 'cac:Country');
            countryEl.appendChild(el(cbc, 'cbc:IdentificationCode', country));
            address.appendChild(countryEl);
        }
        loc.appendChild(address);
        deliveryEl.appendChild(loc);
    }
    if (name) {
        const party = el(cac, 'cac:DeliveryParty');
        const partyName = el(cac, 'cac:PartyName');
        partyName.appendChild(el(cbc, 'cbc:Name', name));
        party.appendChild(partyName);
        deliveryEl.appendChild(party);
    }

    // Poziție UBL: după părți, înaintea PaymentMeans/PaymentTerms/AllowanceCharge/TaxTotal
    const before = Array.from(root.children).find(e => ['PaymentMeans', 'PaymentTerms', 'AllowanceCharge', 'TaxTotal', 'LegalMonetaryTotal', 'InvoiceLine'].includes(e.localName));
    if (before) root.insertBefore(deliveryEl, before);
    else root.appendChild(deliveryEl);
}

export function updateBillingReference(xmlDoc) {
    // Remove existing BillingReference elements.
    xmlDoc.querySelectorAll('cac\\:BillingReference, BillingReference').forEach(el => el.remove());

    const id = (document.querySelector('[name="billingRefId"]')?.value || '').trim();
    if (!id) return; // Nu scriem BillingReference dacă câmpul e gol.

    const dateRaw = (document.querySelector('[name="billingRefDate"]')?.value || '').trim();
    let isoDate = '';
    if (dateRaw && /^\d{2}\.\d{2}\.\d{4}$/.test(dateRaw)) {
        const [dd, mm, yyyy] = dateRaw.split('.');
        isoDate = `${yyyy}-${mm}-${dd}`;
    }

    const billingRef = createXMLElement(xmlDoc, XML_NAMESPACES.cac, 'cac:BillingReference');
    const docRef = createXMLElement(xmlDoc, XML_NAMESPACES.cac, 'cac:InvoiceDocumentReference');
    docRef.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 'cbc:ID', id));
    if (isoDate) {
        docRef.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 'cbc:IssueDate', isoDate));
    }
    billingRef.appendChild(docRef);

    // Insert before cac:AccountingSupplierParty (per UBL 2.1 ordering).
    const supplierParty = xmlDoc.querySelector('cac\\:AccountingSupplierParty, AccountingSupplierParty');
    if (supplierParty) {
        xmlDoc.documentElement.insertBefore(billingRef, supplierParty);
    } else {
        xmlDoc.documentElement.appendChild(billingRef);
    }
}

export function updatePaymentMeans(xmlDoc) {
    // Remove existing PaymentMeans elements.
    xmlDoc.querySelectorAll('cac\\:PaymentMeans, PaymentMeans').forEach(el => el.remove());

    const rows = document.querySelectorAll('.payment-means-row');
    if (rows.length === 0) return;

    // Insert before cac:AllowanceCharge (sau TaxTotal dacă nu există AllowanceCharge).
    const refEl = xmlDoc.querySelector('cac\\:AllowanceCharge, AllowanceCharge') ||
                  xmlDoc.querySelector('cac\\:TaxTotal, TaxTotal');

    rows.forEach(row => {
        const idx = row.dataset.pmIndex;
        const code = document.querySelector(`[name="paymentMeansCode${idx}"]`)?.value || '30';
        const iban = (document.querySelector(`[name="paymentMeansIBAN${idx}"]`)?.value || '').trim();

        const pmEl = createXMLElement(xmlDoc, XML_NAMESPACES.cac, 'cac:PaymentMeans');
        pmEl.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 'cbc:PaymentMeansCode', code));

        if (iban) {
            const account = createXMLElement(xmlDoc, XML_NAMESPACES.cac, 'cac:PayeeFinancialAccount');
            account.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 'cbc:ID', iban));
            pmEl.appendChild(account);
        }

        if (refEl) {
            xmlDoc.documentElement.insertBefore(pmEl, refEl);
        } else {
            xmlDoc.documentElement.appendChild(pmEl);
        }
    });
}

export function createEmptyInvoice() {
    const parser = new DOMParser();
    const xmlString = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
    <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:efactura.mfinante.ro:CIUS-RO:1.0.1</cbc:CustomizationID>
    <cbc:ID></cbc:ID>
    <cbc:IssueDate></cbc:IssueDate>
    <cbc:DueDate></cbc:DueDate>
    <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
    <cbc:DocumentCurrencyCode>RON</cbc:DocumentCurrencyCode>
    <cac:AccountingSupplierParty>
        <cac:Party>
            <cac:PartyName>
                <cbc:Name></cbc:Name>
            </cac:PartyName>
            <cac:PostalAddress>
                <cbc:StreetName></cbc:StreetName>
                <cbc:CityName></cbc:CityName>
                <cbc:CountrySubentity></cbc:CountrySubentity>
                <cac:Country>
                    <cbc:IdentificationCode>RO</cbc:IdentificationCode>
                </cac:Country>
            </cac:PostalAddress>
            <cac:PartyTaxScheme>
                <cbc:CompanyID>RO</cbc:CompanyID>
                <cac:TaxScheme>
                    <cbc:ID>VAT</cbc:ID>
                </cac:TaxScheme>
            </cac:PartyTaxScheme>
            <cac:PartyLegalEntity>
                <cbc:RegistrationName></cbc:RegistrationName>
                <cbc:CompanyID></cbc:CompanyID>
            </cac:PartyLegalEntity>
            <cac:Contact>
                <cbc:Telephone></cbc:Telephone>
            </cac:Contact>
        </cac:Party>
    </cac:AccountingSupplierParty>
    <cac:AccountingCustomerParty>
        <cac:Party>
            <cac:PartyName>
                <cbc:Name></cbc:Name>
            </cac:PartyName>
            <cac:PostalAddress>
                <cbc:StreetName></cbc:StreetName>
                <cbc:CityName></cbc:CityName>
                <cbc:CountrySubentity></cbc:CountrySubentity>
                <cac:Country>
                    <cbc:IdentificationCode>RO</cbc:IdentificationCode>
                </cac:Country>
            </cac:PostalAddress>
            <cac:PartyTaxScheme>
                <cbc:CompanyID></cbc:CompanyID>
                <cac:TaxScheme>
                    <cbc:ID>VAT</cbc:ID>
                </cac:TaxScheme>
            </cac:PartyTaxScheme>
            <cac:PartyLegalEntity>
                <cbc:RegistrationName></cbc:RegistrationName>
                <cbc:CompanyID></cbc:CompanyID>
            </cac:PartyLegalEntity>
            <cac:Contact>
                <cbc:Telephone></cbc:Telephone>
            </cac:Contact>
        </cac:Party>
    </cac:AccountingCustomerParty>
</Invoice>`;
    return parser.parseFromString(xmlString, "text/xml");
}

export function fillXmlFromForm(xmlDoc) {
    // Update all the data
    updateBasicDetails(xmlDoc);
    updatePartyDetails(xmlDoc);
    updateBillingReference(xmlDoc);
    updateDelivery(xmlDoc);
    updatePaymentMeans(xmlDoc);
    updateAllowanceCharges(xmlDoc);
    
    // Remove existing TaxTotal and LegalMonetaryTotal elements
    const existingTaxTotals = xmlDoc.querySelectorAll('cac\\:TaxTotal, TaxTotal');
    existingTaxTotals.forEach(el => el.remove());
    
    const existingMonetaryTotal = xmlDoc.querySelector('cac\\:LegalMonetaryTotal, LegalMonetaryTotal');
    if (existingMonetaryTotal) {
        existingMonetaryTotal.remove();
    }
    
    // Remove existing InvoiceLine elements
    const existingLines = xmlDoc.querySelectorAll('cac\\:InvoiceLine, InvoiceLine');
    existingLines.forEach(el => el.remove());
    
    // Add elements in the correct order
    updateTaxTotals(xmlDoc);
    updateMonetaryTotals(xmlDoc);
    updateLineItems(xmlDoc);
}

export function updateBasicDetails(xmlDoc) {
    setXMLValue(xmlDoc, 'cbc\\:ID, ID', document.querySelector('[name="invoiceNumber"]').value);

    // PR-TIPURI (A4): scrie cbc:InvoiceTypeCode din dropdown. Dacă elementul
    // lipsește (factură creată cu createEmptyInvoice care îl include deja, sau
    // XML legacy fără el), îl creăm și inserăm imediat după cbc:DueDate.
    const typeSelect = document.querySelector('[name="invoiceTypeCode"]');
    const typeCode = (typeSelect && INVOICE_TYPES[typeSelect.value]) ? typeSelect.value : '380';
    let typeEl = xmlDoc.querySelector('cbc\\:InvoiceTypeCode, InvoiceTypeCode');
    if (typeEl) {
        typeEl.textContent = typeCode;
    } else {
        typeEl = createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 'cbc:InvoiceTypeCode', typeCode);
        const after = xmlDoc.querySelector('cbc\\:DueDate, DueDate') ||
                      xmlDoc.querySelector('cbc\\:IssueDate, IssueDate');
        if (after && after.parentNode) {
            after.parentNode.insertBefore(typeEl, after.nextSibling);
        } else {
            xmlDoc.documentElement.appendChild(typeEl);
        }
    }

    // Remove existing Note elements
    const existingNotes = xmlDoc.querySelectorAll('cbc\\:Note, Note');
    existingNotes.forEach(note => note.remove());

    // Split note text and create new Note elements
    const noteText = document.querySelector('[name="invoiceNote"]').value;
    if (noteText) {
        const insertAfter = xmlDoc.querySelector('cbc\\:InvoiceTypeCode, InvoiceTypeCode');
        const chunks = splitNoteIntoChunks(noteText, 300);
        chunks.forEach(chunk => {
            const noteElement = createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:Note", chunk);
            if (insertAfter && insertAfter.parentNode) {
                insertAfter.parentNode.insertBefore(noteElement, insertAfter.nextSibling);
            }
        });
    }

    const issueDateValue = document.querySelector('[name="issueDate"]').value;
    const dueDateValue = document.querySelector('[name="dueDate"]').value;
    
    setXMLValue(xmlDoc, 'cbc\\:IssueDate, IssueDate', parseRomanianDate(issueDateValue));
    setXMLValue(xmlDoc, 'cbc\\:DueDate, DueDate', parseRomanianDate(dueDateValue));

   // Update currency codes
   const documentCurrencyCode = document.querySelector('[name="documentCurrencyCode"]').value.toUpperCase() || 'RON';
   setXMLValue(xmlDoc, 'cbc\\:DocumentCurrencyCode, DocumentCurrencyCode', documentCurrencyCode);
   
   const taxCurrencyCode = document.querySelector('[name="taxCurrencyCode"]').value.toUpperCase();
   if (taxCurrencyCode) {
       let taxCurrencyElement = xmlDoc.querySelector('cbc\\:TaxCurrencyCode, TaxCurrencyCode');
       if (!taxCurrencyElement) {
           taxCurrencyElement = createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:TaxCurrencyCode");
           const insertAfter = xmlDoc.querySelector('cbc\\:DocumentCurrencyCode, DocumentCurrencyCode');
           if (insertAfter && insertAfter.parentNode) {
               insertAfter.parentNode.insertBefore(taxCurrencyElement, insertAfter.nextSibling);
           }
       }
       taxCurrencyElement.textContent = taxCurrencyCode;
   } else {
       // Remove TaxCurrencyCode if it exists and is empty
       const taxCurrencyElement = xmlDoc.querySelector('cbc\\:TaxCurrencyCode, TaxCurrencyCode');
       if (taxCurrencyElement) {
           taxCurrencyElement.parentNode.removeChild(taxCurrencyElement);
       }
   }    
}

export function createPartyElement(xmlDoc, isSupplier, partyData) {
    const party = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:Party");
    const hasVatPrefix = /^[A-Z]{2}/.test(partyData.vat?.trim() || '');
    const IsNeplatitor = vatHasO();    

    // Add PartyIdentification
    if (partyData.companyId) {
        const partyIdentification = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:PartyIdentification");
        partyIdentification.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ID", partyData.companyId));
        party.appendChild(partyIdentification);
    }

    function validateCountryCode(countryCode) {
        const code = countryCode?.trim().toUpperCase() || 'RO';
        return ISO_3166_1_CODES.has(code) ? code : 'RO';
    }

    function validateCountyCode(countryCode, countyCode) {
        if (countryCode === 'RO') {
            return ROMANIAN_COUNTY_CODES.has(countyCode) ? countyCode : 'RO-B';
        }
        return countyCode;
    }

    const postalAddress = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:PostalAddress");
    postalAddress.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:StreetName", partyData.address));
    postalAddress.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:CityName", partyData.city));
    postalAddress.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:CountrySubentity", partyData.county));
    
    const country = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:Country");
    // Ensure country code is valid ISO 3166-1 format (2 uppercase letters)
    const countryCode = partyData.country?.trim().toUpperCase() || 'RO';
    country.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:IdentificationCode", countryCode));
    postalAddress.appendChild(country);
    party.appendChild(postalAddress);

    const vatTypesInUse = new Set();
    document.querySelectorAll('.line-item').forEach((item, index) => {
        const vatType = document.querySelector(`[name="vatType${index}"]`).value;
        vatTypesInUse.add(vatType);
    });
    
    // Add PartyTaxScheme for all suppliers VAT types except 'O' or all customers with VAT prefix
    const needsBT32 = isSupplier && !hasVatPrefix && partyData.vat?.trim() && [...vatTypesInUse].some(t => t !== 'O');
    if (hasVatPrefix || needsBT32) {
        const partyTaxScheme = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:PartyTaxScheme");
        partyTaxScheme.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:CompanyID", partyData.vat.toUpperCase()));
        const taxScheme = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:TaxScheme");
        if (hasVatPrefix && !IsNeplatitor) {
            taxScheme.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ID", "VAT"));
        }  
        else     {
            // console.log('not adding VAT ID');
        }    
        partyTaxScheme.appendChild(taxScheme);
        
        party.appendChild(partyTaxScheme);
    }

    // Funcție pentru detectarea dacă există un VAT cu tipul 'O' Neplatitor de TVA
    // În cazul în care există, nu se va adăuga un element TaxScheme cu ID-ul 'VAT'
    function vatHasO() {
        const vatTypesInUse = new Set();
        document.querySelectorAll('.line-item').forEach((item, index) => {
            const vatType = document.querySelector(`[name="vatType${index}"]`).value;
            vatTypesInUse.add(vatType);
        });
        return vatTypesInUse.size > 0 && vatTypesInUse.has('O');
    }

    // Add PartyLegalEntity
    const partyLegalEntity = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:PartyLegalEntity");
    partyLegalEntity.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:RegistrationName", partyData.name));

    // Add CompanyID 
    if (!hasVatPrefix) {
        // For non-VAT registered supplier, use VAT number in CompanyID.
        // Client persoană fizică fără CUI/CNP: ANAF cere 13 zerouri (altfel ERRIdentif).
        const legalId = partyData.vat?.trim() || (isSupplier ? partyData.vat : '0000000000000');
        partyLegalEntity.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:CompanyID", legalId));
    } else {
        // For others, use companyId
        partyLegalEntity.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:CompanyID", partyData.companyId));
    }

    party.appendChild(partyLegalEntity);

    // Add Contact if phone, email or contactName exists
    if (partyData.phone || partyData.email || partyData.contactName) {
        const contact = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:Contact");
        
        if (partyData.contactName) {
            contact.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:Name", partyData.contactName));
        }
        if (partyData.phone) {
            contact.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:Telephone", partyData.phone));
        }
        if (partyData.email) {
            contact.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ElectronicMail", partyData.email));
        }
        party.appendChild(contact);
    }
    return party;
}

export function updatePartyDetails(xmlDoc) {
    // Update supplier details
    const supplierData = {
        name: document.querySelector('[name="supplierName"]').value,
        vat: document.querySelector('[name="supplierVAT"]').value,
        companyId: document.querySelector('[name="supplierCompanyId"]').value,
        address: document.querySelector('[name="supplierAddress"]').value,
        city: document.querySelector('[name="supplierCity"]').value,
        county: document.querySelector('[name="supplierCountrySubentity"]').value,
        country: document.querySelector('[name="supplierCountry"]').value,
        phone: document.querySelector('[name="supplierPhone"]').value,
        contactName: document.querySelector('[name="supplierContactName"]').value,
        email: document.querySelector('[name="supplierEmail"]').value
    };
    
    updatePartyXML(xmlDoc, true, supplierData);

    // Update customer details
    const customerData = {
        name: document.querySelector('[name="customerName"]').value,
        vat: document.querySelector('[name="customerVAT"]').value,
        companyId: document.querySelector('[name="customerCompanyId"]').value,
        address: document.querySelector('[name="customerAddress"]').value,
        city: document.querySelector('[name="customerCity"]').value,
        county: document.querySelector('[name="customerCountrySubentity"]').value,
        country: document.querySelector('[name="customerCountry"]').value,
        phone: document.querySelector('[name="customerPhone"]').value,
        contactName: document.querySelector('[name="customerContactName"]').value,
        email: document.querySelector('[name="customerEmail"]').value
    };
    
    updatePartyXML(xmlDoc, false, customerData);
}

export function updatePartyXML(xmlDoc, isSupplier, partyData) {
    const partyElement = createPartyElement(xmlDoc, isSupplier, partyData);
    const parentTag = isSupplier ? 'AccountingSupplierParty' : 'AccountingCustomerParty';
    let parentElement = xmlDoc.querySelector(`cac\\:${parentTag}, ${parentTag}`);
    
    if (!parentElement) {
        parentElement = createXMLElement(xmlDoc, XML_NAMESPACES.cac, `cac:${parentTag}`);
        const insertPoint = isSupplier ? 
            xmlDoc.querySelector('cbc\\:DocumentCurrencyCode, DocumentCurrencyCode') : 
            xmlDoc.querySelector('cac\\:AccountingSupplierParty, AccountingSupplierParty');
            
        if (insertPoint && insertPoint.parentNode) {
            insertPoint.parentNode.insertBefore(parentElement, insertPoint.nextSibling);
        } else {
            xmlDoc.documentElement.appendChild(parentElement);
        }
    }

    // Remove existing Party element if it exists
    const existingParty = parentElement.querySelector('cac\\:Party, Party');
    if (existingParty) {
        existingParty.remove();
    }

    parentElement.appendChild(partyElement);
}

export function updateAllowanceCharges(xmlDoc) {
    const currencyID = document.querySelector('[name="documentCurrencyCode"]').value.toUpperCase() || 'RON';
    
    // Remove existing global allowances/charges
    const existingCharges = xmlDoc.querySelectorAll('Invoice > cac\\:AllowanceCharge, Invoice > AllowanceCharge');
    existingCharges.forEach(charge => charge.remove());
    
    // Add global allowances
    document.querySelectorAll('.allowance-charge').forEach((item, index) => {
        const allowanceElement = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:AllowanceCharge");
        
        const isCharge = document.querySelector(`[name="chargeType${index}"]`).value === 'true';
        const ca = chargeAmounts(index);
        const amount = Number(ca.net.toString());
        const baseAmount = Number(ca.base.toString());
        const reasonCode = document.querySelector(`[name="chargeReasonCode${index}"]`).value;
        const reason = document.querySelector(`[name="chargeReason${index}"]`).value;
        const vatTypeId = document.querySelector(`[name="chargeVatType${index}"]`).value;
        const vatRate = Number(getRaw(document.querySelector(`[name="chargeVatRate${index}"]`)).toString());

        allowanceElement.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ChargeIndicator", 
            isCharge.toString()));
        
        if (reasonCode) {
            allowanceElement.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 
                "cbc:AllowanceChargeReasonCode", reasonCode));
        }
        
        if (reason) {
            allowanceElement.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 
                "cbc:AllowanceChargeReason", reason));
        }
        
        // Add multiplier if exists
        if (baseAmount > 0) {
            const multiplier = (amount / baseAmount) * 100;
            allowanceElement.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc,
                "cbc:MultiplierFactorNumeric", multiplier.toFixed(2)));
        }
        
        allowanceElement.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:Amount", 
            amount.toFixed(2), { currencyID }));
            
        if (baseAmount > 0) {
            allowanceElement.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:BaseAmount",
                baseAmount.toFixed(2), { currencyID }));
        }
        
        // Add tax category
        const taxCategory = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:TaxCategory");
        taxCategory.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ID", vatTypeId));
        taxCategory.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:Percent",
            vatRate.toString()));
            
        const taxScheme = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:TaxScheme");
        taxScheme.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ID", "VAT"));
        taxCategory.appendChild(taxScheme);
        
        allowanceElement.appendChild(taxCategory);
        
        // Insert before TaxTotal
        const taxTotal = xmlDoc.querySelector('cac\\:TaxTotal, TaxTotal');
        if (taxTotal) {
            xmlDoc.documentElement.insertBefore(allowanceElement, taxTotal);
        } else {
            xmlDoc.documentElement.appendChild(allowanceElement);
        }
    });
}

export function updateLineItems(xmlDoc) {
    const currencyID = xmlDoc.querySelector('cbc\\:DocumentCurrencyCode, DocumentCurrencyCode').textContent;
    
    // Șterge liniile existente
    const existingLines = xmlDoc.querySelectorAll('cac\\:InvoiceLine, InvoiceLine');
    existingLines.forEach(line => line.remove());
    
    document.querySelectorAll('.line-item').forEach((item, index) => {
        const invoiceLine = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:InvoiceLine");
        
        // Obține valorile liniei
        // XML: canonic cu punct, cantitate cu 3 zecimale (ca înainte), cota cu 2
        const quantity = formatRaw(getRaw(document.querySelector(`[name="quantity${index}"]`)), 3);
        const unitCode = document.querySelector(`[name="unit${index}"]`)?.value || 'EA';
        const amounts = lineAmounts(index);
        const price = formatRaw(amounts.price, DP_PRICE);
        const description = document.querySelector(`[name="description${index}"]`)?.value || '';
        const itemDescription = document.querySelector(`[name="itemDescription${index}"]`)?.value || '';
        const vatType = document.querySelector(`[name="vatType${index}"]`)?.value || 'S';
        const vatRate = vatType === 'AE' ? '0.00' : 
            formatRaw(getRaw(document.querySelector(`[name="vatRate${index}"]`)), 2);
        const lineDiscount = Number(amounts.discount.toString());

        // Valorile liniei (fără TVA), din același calcul ca totalurile
        const baseLineAmount = Number(amounts.q.times(amounts.price).toString());
        const lineAmount = Number(amounts.net.toString());

        // Adaugă elementele liniei
        invoiceLine.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ID", (index + 1).toString()));
        
        const quantityElement = createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:InvoicedQuantity", quantity);
        quantityElement.setAttribute('unitCode', unitCode);
        invoiceLine.appendChild(quantityElement);
        
        // Adaugă LineExtensionAmount (valoarea după discount)
        invoiceLine.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:LineExtensionAmount", 
            lineAmount.toFixed(2), { currencyID }));
        
        // Adaugă discount pe linie dacă există
        if (lineDiscount != 0) {
            const allowanceCharge = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:AllowanceCharge");
            allowanceCharge.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ChargeIndicator", 
                lineDiscount < 0 ? "true" : "false"));
            
            const reasonCode = document.querySelector(`[name="discountReasonCode${index}"]`)?.value || '95';
            allowanceCharge.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 
                "cbc:AllowanceChargeReasonCode", reasonCode));
            allowanceCharge.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 
                "cbc:AllowanceChargeReason", ALLOWANCE_REASON_CODES[reasonCode] || 'Reducere'));
            
            // BaseAmount trebuie să fie valoarea netă înainte de discount
            const baseAmount = Math.abs(baseLineAmount);
            const discountAmount = Math.abs(lineDiscount);
            const multiplierFactor = (discountAmount / baseAmount * 100).toFixed(2);

            allowanceCharge.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc,
                "cbc:MultiplierFactorNumeric", multiplierFactor));
                
            allowanceCharge.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:Amount", 
                discountAmount.toFixed(2), { currencyID }));
                
            allowanceCharge.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:BaseAmount", 
                baseAmount.toFixed(2), { currencyID }));
                
            invoiceLine.appendChild(allowanceCharge);
        }

        // Adaugă detaliile articolului
        const itemElement = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:Item");
        
        if (itemDescription) {
            itemElement.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:Description", 
                itemDescription));
        }
        
        itemElement.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:Name", description));
        
        // Adaugă identificările
        const identificationsContainer = document.querySelector(`#identifications${index}`);
        if (identificationsContainer) {
            saveIdentificationsToXML(xmlDoc, itemElement, index);
        }

        // Adaugă categoria de taxă
        const taxCategory = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:ClassifiedTaxCategory");
        taxCategory.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ID", vatType));
        if (vatType !== 'O') {
            taxCategory.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:Percent", vatRate));
        }
               
        const taxScheme = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:TaxScheme");
        taxScheme.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ID", "VAT"));
        taxCategory.appendChild(taxScheme);
        itemElement.appendChild(taxCategory);

        invoiceLine.appendChild(itemElement);
        
        // Adaugă prețul
        const priceElement = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:Price");
        priceElement.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:PriceAmount", 
            price, { currencyID }));
        invoiceLine.appendChild(priceElement);
        
        xmlDoc.documentElement.appendChild(invoiceLine);
    });
}

export function updateTaxTotals(xmlDoc) {
    const currencyID = document.querySelector('[name="documentCurrencyCode"]').value.toUpperCase() || 'RON';
    const taxCurrencyCode = document.querySelector('[name="taxCurrencyCode"]').value.toUpperCase();
    
    // Remove existing TaxTotal elements
    const existingTaxTotals = xmlDoc.querySelectorAll('cac\\:TaxTotal, TaxTotal');
    existingTaxTotals.forEach(element => element.parentNode.removeChild(element));

    // Create main TaxTotal for document currency
    const taxTotal = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:TaxTotal");
    
    // Use precise currency parsing for total VAT
    const uiTotalVat = formatter.parseCurrency(document.getElementById('vat').textContent);
    const taxAmountElement = createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:TaxAmount", 
        uiTotalVat.toFixed(2), { currencyID });
    taxTotal.appendChild(taxAmountElement);

    // Add TaxSubtotal elements to the main TaxTotal
    const vatRows = document.querySelectorAll('.vat-row');
    vatRows.forEach(row => {
        const taxSubtotal = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:TaxSubtotal");
        
        const baseAmount = Number(getRaw(row.querySelector('.vat-base')).toString());
        const vatAmount = Number(getRaw(row.querySelector('.vat-amount')).toString());
        const vatType = row.querySelector('.vat-type').value;
        const vatRate = Number(getRaw(row.querySelector('.vat-rate')).toString());

        taxSubtotal.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:TaxableAmount", 
            baseAmount.toFixed(2), { currencyID }));
        taxSubtotal.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:TaxAmount", 
            vatAmount.toFixed(2), { currencyID }));

        const taxCategory = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:TaxCategory");
        taxCategory.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ID", vatType));
        
        const percent = vatType === 'AE' ? '0.00' : vatRate.toFixed(2);
        taxCategory.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:Percent", percent));
        
        // Add exemption code and reason for special VAT types
        if (['E', 'K', 'G', 'O', 'AE'].includes(vatType)) {
            const exemptionCode = row.querySelector('.vat-exemption-code')?.value;
            const exemptionReason = row.querySelector('.vat-exemption-reason')?.value;
            
            if (exemptionCode) {
                taxCategory.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 
                    "cbc:TaxExemptionReasonCode", exemptionCode));
            }
            if (exemptionReason) {
                taxCategory.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 
                    "cbc:TaxExemptionReason", exemptionReason));
            }
        }
        
        const taxScheme = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:TaxScheme");
        taxScheme.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:ID", "VAT"));
        taxCategory.appendChild(taxScheme);
        
        taxSubtotal.appendChild(taxCategory);
        taxTotal.appendChild(taxSubtotal);
    });

    // Insert TaxTotal in the correct position
    let insertionPoint = xmlDoc.querySelector('cac\\:AllowanceCharge, AllowanceCharge');
    if (insertionPoint) {
        while (insertionPoint.nextElementSibling && 
               (insertionPoint.nextElementSibling.localName === 'AllowanceCharge' ||
                insertionPoint.nextElementSibling.localName === 'TaxTotal')) {
            insertionPoint = insertionPoint.nextElementSibling;
        }
        insertionPoint.parentNode.insertBefore(taxTotal, insertionPoint.nextSibling);
    } else {
        const monetaryTotal = xmlDoc.querySelector('cac\\:LegalMonetaryTotal, LegalMonetaryTotal');
        if (monetaryTotal) {
            monetaryTotal.parentNode.insertBefore(taxTotal, monetaryTotal);
        } else {
            xmlDoc.documentElement.appendChild(taxTotal);
        }
    }

    // If tax currency is specified, add another TaxTotal element
    if (taxCurrencyCode && taxCurrencyCode !== currencyID) {
        const taxCurrencyTotal = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:TaxTotal");
        
        const exchangeRateInput = document.querySelector('[name="exchangeRate"]');
        const rate = parseStrict(exchangeRateInput?.value);
        const exchangeRate = rate && rate.gt(0) ? rate : new Big(1);
        // Big: 47.50 × 4.0100 = 190.475 → 190.48 (cu Number ieșea 190.47)
        const taxCurrencyVAT = new Big(uiTotalVat.toFixed(2)).times(exchangeRate).round(2, Big.roundHalfUp);

        const taxCurrencyAmountElement = createXMLElement(xmlDoc, XML_NAMESPACES.cbc, "cbc:TaxAmount",
            taxCurrencyVAT.toFixed(2), { currencyID: taxCurrencyCode });
        taxCurrencyTotal.appendChild(taxCurrencyAmountElement);
        
        // Insert after the main TaxTotal
        taxTotal.parentNode.insertBefore(taxCurrencyTotal, taxTotal.nextSibling);
    }
}

export function updateMonetaryTotals(xmlDoc) {
    const currencyID = document.querySelector('[name="documentCurrencyCode"]').value.toUpperCase() || 'RON';

    // Use direct parsing to preserve full precision and manual edits
    const subtotal = formatter.parseCurrency(document.getElementById('subtotal').textContent);
    const allowances = formatter.parseCurrency(document.getElementById('totalAllowances').textContent);
    const charges = formatter.parseCurrency(document.getElementById('totalCharges').textContent);
    const netAmount = formatter.parseCurrency(document.getElementById('netAmount').textContent);
    const totalVat = formatter.parseCurrency(document.getElementById('vat').textContent);
    const total = formatter.parseCurrency(document.getElementById('total').textContent);

    // Rest of the function remains the same...
    const existingMonetaryTotal = xmlDoc.querySelector('cac\\:LegalMonetaryTotal, LegalMonetaryTotal');
    if (existingMonetaryTotal) {
        existingMonetaryTotal.parentNode.removeChild(existingMonetaryTotal);
    }

    const monetaryTotal = createXMLElement(xmlDoc, XML_NAMESPACES.cac, "cac:LegalMonetaryTotal");

    const amounts = {
        "LineExtensionAmount": subtotal,
        "TaxExclusiveAmount": netAmount,
        "TaxInclusiveAmount": total,
        "AllowanceTotalAmount": allowances,
        "ChargeTotalAmount": charges,
        "PayableAmount": total
    };

    Object.entries(amounts).forEach(([elementName, value]) => {
        monetaryTotal.appendChild(createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 
            `cbc:${elementName}`, value.toFixed(2), { currencyID }));
    });

    // Insertion logic remains the same
    let insertionPoint = xmlDoc.querySelector('cac\\:TaxTotal, TaxTotal');
    if (insertionPoint) {
        while (insertionPoint.nextElementSibling && 
               insertionPoint.nextElementSibling.localName === 'TaxTotal') {
            insertionPoint = insertionPoint.nextElementSibling;
        }
        insertionPoint.parentNode.insertBefore(monetaryTotal, insertionPoint.nextSibling);
    } else {
        const firstInvoiceLine = xmlDoc.querySelector('cac\\:InvoiceLine, InvoiceLine');
        if (firstInvoiceLine) {
            firstInvoiceLine.parentNode.insertBefore(monetaryTotal, firstInvoiceLine);
        } else {
            xmlDoc.documentElement.appendChild(monetaryTotal);
        }
    }
}

// Update the invoice form to include exchange rate when tax currency is different
// Cursul BNR completat prin cod: TVA în RON și erorile BR se recalculează (br-fresh.spec.ts)
