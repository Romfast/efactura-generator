// Citire/scriere în documentul UBL și conversia Invoice ↔ CreditNote (381). Fără starea formularului.
import { XML_NAMESPACES } from './codes.js?v=0.9-beta-80';

export function getXMLValue(xmlDoc, selector, defaultValue = '') {
    if (!xmlDoc) return defaultValue;
    try {
        const element = xmlDoc.querySelector(selector);
        const value = element ? element.textContent : defaultValue;
        // console.log(`getXMLValue: Selector: ${selector}, Value: ${value}`);
        return value;
    } catch (error) {
        console.warn(`Eroare la obținerea valorii pentru selectorul ${selector}:`, error);
        return defaultValue;
    }
}

export function setXMLValue(xmlDoc, selector, value) {
    try {
        const element = xmlDoc.querySelector(selector);
        if (element) {
            element.textContent = value;
            return true;
        }
        return false;
    } catch (error) {
        console.warn(`Eroare la setarea valorii pentru selectorul ${selector}:`, error);
        return false;
    }
}

export function createXMLElement(xmlDoc, namespace, elementName, value = '', attributes = {}) {
    const element = xmlDoc.createElementNS(namespace, elementName);
    if (value) {
        element.textContent = value;
    }
    Object.entries(attributes).forEach(([key, value]) => {
        element.setAttribute(key, value);
    });
    return element;
}

export function formatXML(xmlString) {
    let formatted = '';
    let indent = '';
    const tab = '  ';
    
    xmlString.split(/>\s*</).forEach(node => {
        if (node.match(/^\/\w/)) {
            indent = indent.substring(tab.length);
        }
        formatted += indent + '<' + node + '>\r\n';
        if (node.match(/^<?\w[^>]*[^\/]$/) && !node.startsWith("?")) {
            indent += tab;
        }
    });
    
    return formatted.substring(1, formatted.length - 3);
}

const CREDIT_NOTE_NS = "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2";

// 381 se scrie ca <CreditNote> (ANAF FCN); documentul intern ramane <Invoice>.
function renameXMLElement(el, localName) {
    const n = el.ownerDocument.createElementNS(el.namespaceURI, (el.prefix ? el.prefix + ':' : '') + localName);
    Array.from(el.attributes).forEach(a => n.setAttribute(a.name, a.value));
    while (el.firstChild) n.appendChild(el.firstChild);
    el.replaceWith(n);
    return n;
}

function changeRootElement(doc, ns, name) {
    const root = doc.documentElement;
    const nr = doc.createElementNS(ns, name);
    Array.from(root.attributes).forEach(a => {
        if (a.name !== 'xmlns' && a.localName !== 'schemaLocation') nr.setAttributeNS(a.namespaceURI, a.name, a.value);
    });
    while (root.firstChild) nr.appendChild(root.firstChild);
    doc.replaceChild(nr, root);
}

function renameAllXML(doc, from, to) {
    doc.querySelectorAll(`cac\\:${from}, cbc\\:${from}, ${from}`).forEach(el => renameXMLElement(el, to));
}

function toCreditNoteDoc(xmlDoc) {
    const doc = xmlDoc.cloneNode(true);
    changeRootElement(doc, CREDIT_NOTE_NS, 'CreditNote');
    const due = doc.querySelector('cbc\\:DueDate, DueDate');
    if (due) {
        // CreditNote nu are DueDate la radacina: scadenta merge in PaymentMeans (daca nu exista, nu se scrie)
        const code = doc.querySelector('cac\\:PaymentMeans > cbc\\:PaymentMeansCode, PaymentMeans > PaymentMeansCode');
        if (code && due.textContent) code.after(createXMLElement(doc, XML_NAMESPACES.cbc, 'cbc:PaymentDueDate', due.textContent));
        due.remove();
    }
    const typeEl = renameXMLElement(doc.querySelector('cbc\\:InvoiceTypeCode, InvoiceTypeCode'), 'CreditNoteTypeCode');
    const taxPoint = doc.querySelector('cbc\\:TaxPointDate, TaxPointDate');
    if (taxPoint) typeEl.before(taxPoint);
    renameAllXML(doc, 'InvoiceLine', 'CreditNoteLine');
    renameAllXML(doc, 'InvoicedQuantity', 'CreditedQuantity');
    return doc;
}

export function creditNoteToInvoiceDoc(doc) {
    changeRootElement(doc, XML_NAMESPACES.ubl, 'Invoice');
    const typeEl = renameXMLElement(doc.querySelector('cbc\\:CreditNoteTypeCode, CreditNoteTypeCode'), 'InvoiceTypeCode');
    const pdd = doc.querySelector('cbc\\:PaymentDueDate, PaymentDueDate');
    if (pdd) {
        typeEl.before(createXMLElement(doc, XML_NAMESPACES.cbc, 'cbc:DueDate', pdd.textContent));
        pdd.remove();
    }
    const taxPoint = doc.querySelector('cbc\\:TaxPointDate, TaxPointDate');
    const cur = doc.querySelector('cbc\\:DocumentCurrencyCode, DocumentCurrencyCode');
    if (taxPoint && cur) cur.before(taxPoint);
    renameAllXML(doc, 'CreditNoteLine', 'InvoiceLine');
    renameAllXML(doc, 'CreditedQuantity', 'InvoicedQuantity');
    return doc;
}

export function finalXMLDoc(xmlDoc) {
    const typeEl = xmlDoc.querySelector('cbc\\:InvoiceTypeCode, InvoiceTypeCode');
    return typeEl && typeEl.textContent === '381' ? toCreditNoteDoc(xmlDoc) : xmlDoc;
}


/** Textul XML final (declarație + formatare), exact ce se descarcă. */
export function serializeXML(xmlDoc) {
    let xmlString = new XMLSerializer().serializeToString(finalXMLDoc(xmlDoc));
    if (!xmlString.startsWith('<?xml')) {
        xmlString = '<?xml version="1.0" encoding="UTF-8"?>\n' + xmlString;
    }
    return formatXML(xmlString);
}
