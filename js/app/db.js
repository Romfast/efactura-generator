// js/app/db.js — baza din browser (IndexedDB `efactura`), deschisă dintr-un singur loc.
// Folosită și de catalogul de azi (storage.js → openCatalog → openDb).
//
// Schema v2 (docs/plan-aplicatie-portabila.md, „Schema IndexedDB”):
//   products  id        name, sellerItemID, cpvCode
//   invoices  id        number (unic), issueDate, customerKey, savedAt
//   clients   key       name        (E3: câmpurile clientului + firstSeen, lastInvoice, count)
//   payments  id        invoiceId
//   meta      k         { k, v }
// Schema v3 (docs/plan-import-export-zip.md):
//   received  id        issueDate, supplierKey, number, spvId   (facturile primite, importate)
//   spvZips   spvId     —           (zip-ul SPV original: { spvId, name, blob, kind: 'T'|'P'|'E', importedAt })
//
// Orice schimbare de schemă = un `case` nou în upgrade(), cu fixtura și testul ei (tests/migrare.spec.ts).

export const DB_NAME = 'efactura';
export const DB_VERSION = 3;
export const STORES = ['products', 'invoices', 'clients', 'payments', 'meta', 'received', 'spvZips'];

let _db = null;
let _opening = null;

/** Creează ce lipsește, în trepte; nu șterge nimic. */
function upgrade(db, oldVersion) {
    switch (oldVersion) {
        case 0: {
            const p = db.createObjectStore('products', { keyPath: 'id' });
            p.createIndex('name', 'name', { unique: false });
            p.createIndex('sellerItemID', 'sellerItemID', { unique: false });
            p.createIndex('cpvCode', 'cpvCode', { unique: false });
        }
        // fallthrough
        case 1: {
            // v1 = doar catalogul (`products`), folosit numai în teste: se adaugă sertarele noi
            const inv = db.createObjectStore('invoices', { keyPath: 'id' });
            inv.createIndex('number', 'number', { unique: true });
            inv.createIndex('issueDate', 'issueDate', { unique: false });
            inv.createIndex('customerKey', 'customerKey', { unique: false });
            inv.createIndex('savedAt', 'savedAt', { unique: false });
            db.createObjectStore('clients', { keyPath: 'key' }).createIndex('name', 'name', { unique: false });
            db.createObjectStore('payments', { keyPath: 'id' }).createIndex('invoiceId', 'invoiceId', { unique: false });
            db.createObjectStore('meta', { keyPath: 'k' });
        }
        // fallthrough
        case 2: {
            // v3: facturile primite și zip-urile SPV (sertare noi, nimic de transformat)
            const r = db.createObjectStore('received', { keyPath: 'id' });
            r.createIndex('issueDate', 'issueDate', { unique: false });
            r.createIndex('supplierKey', 'supplierKey', { unique: false });
            r.createIndex('number', 'number', { unique: false });
            // nu unic: o dublură n-are voie să anuleze tot lotul de import (dublurile se prind după furnizor+număr+dată)
            r.createIndex('spvId', 'spvId', { unique: false });
            db.createObjectStore('spvZips', { keyPath: 'spvId' });
        }
    }
}

/**
 * Deschide baza (o singură instanță). Respinge cu `indexeddb-unavailable` (mod privat / lipsă),
 * `VersionError` (datele sunt de la o versiune mai nouă a aplicației) sau eroarea browserului.
 */
export function openDb() {
    if (_db) return Promise.resolve(_db);
    if (_opening) return _opening;
    _opening = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined' || !indexedDB) { reject(new Error('indexeddb-unavailable')); return; }
        let req;
        try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(e); return; }
        req.onupgradeneeded = (e) => {
            upgrade(req.result, e.oldVersion);
            req.transaction.objectStore('meta').put({ k: 'schema', v: DB_VERSION });
        };
        req.onsuccess = () => {
            _db = req.result;
            // alt tab deschide o versiune mai nouă: ne închidem ca să nu-i blocăm migrarea
            _db.onversionchange = () => {
                _db.close();
                _db = null;
                document.dispatchEvent(new CustomEvent('efactura:db-versionchange'));
            };
            resolve(_db);
        };
        req.onerror = () => reject(req.error);
        req.onblocked = () => { /* așteaptă: celălalt tab primește versionchange și se închide */ };
    }).finally(() => { _opening = null; });
    return _opening;
}

const _req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const _done = (tx) => new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error || new Error('tranzacție anulată'));
});

/**
 * Rulează `fn(stores)` într-o singură tranzacție; întoarce ce întoarce fn după `complete`.
 * La eroare tranzacția se anulează întreagă (nimic pe jumătate).
 */
export async function tx(names, mode, fn) {
    const db = await openDb();
    const t = db.transaction(names, mode);
    const stores = Object.fromEntries(names.map(n => [n, t.objectStore(n)]));
    const done = _done(t);
    let out;
    try {
        out = await fn(stores, t);
    } catch (e) {
        try { t.abort(); } catch (_) { /* deja terminată */ }
        await done.catch(() => {});
        throw e;
    }
    await done;
    if (mode === 'readwrite' && names.some(n => n !== 'meta')) dataChanged();
    return out;
}

export const req = _req;

/** Datele (nu doar meta) s-au schimbat în acest tab: sincronizarea scrie o versiune nouă (sync.js). */
export const dataChanged = () => document.dispatchEvent(new Event('efactura:data-changed'));

/**
 * Semnul de ștergere `del:<id>` în meta (aceeași tranzacție, cu 'meta' în ea): la sincronizare
 * înregistrarea se șterge și pe celelalte dispozitive și nu mai revine.
 */
export const tomb = (s, store, id, at = new Date().toISOString()) => _req(s.meta.put({ k: 'del:' + id, v: { store, at } }));
export const untomb = (s, id) => _req(s.meta.delete('del:' + id));

export const getAll = (store) => tx([store], 'readonly', s => _req(s[store].getAll()));
export const count = (store) => tx([store], 'readonly', s => _req(s[store].count()));

export async function getMeta(k) {
    const row = await tx(['meta'], 'readonly', s => _req(s.meta.get(k)));
    return row ? row.v : undefined;
}
export const setMeta = (k, v) => tx(['meta'], 'readwrite', s => _req(s.meta.put({ k, v })));
export const delMeta = (k) => tx(['meta'], 'readwrite', s => _req(s.meta.delete(k)));

/** Toate sertarele, pentru backup și pentru fixturile de test. */
export async function dumpAll() {
    return tx(STORES, 'readonly', async s => {
        const out = {};
        for (const n of STORES) out[n] = await _req(s[n].getAll());
        return out;
    });
}

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15;
        return (c === 'x' ? r : (r & 3) | 8).toString(16);
    }));

// ---------------------------------------------------------------------------
// Factura din memorie, citită din XML (sumele rămân șiruri zecimale, ca în XML)
// ---------------------------------------------------------------------------

const _kids = (el, name) => el ? [...el.children].filter(c => c.localName === name) : [];
const _kid = (el, name) => _kids(el, name)[0] || null;
/** Primul descendent pe drumul dat de nume locale (fără prefix): _at(root, 'AccountingCustomerParty', 'Party'). */
function _at(el, ...path) {
    for (const n of path) { el = _kid(el, n); if (!el) return null; }
    return el;
}
const _txt = (el) => (el?.textContent || '').trim();

/** Cheia clientului: CUI fără „RO”; persoane fizice fără CUI: `pf:` + numele în litere mici. */
export function customerKeyOf(cui, name) {
    const c = (cui || '').trim().replace(/^RO/i, '').trim();
    return c || ('pf:' + (name || '').trim().toLowerCase());
}

/** Datele unei facturi (fără id/stare) dintr-un XML UBL (Invoice sau CreditNote). */
export function invoiceFromXml(xml) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    if (doc.querySelector('parsererror')) throw new Error('XML invalid');
    const r = doc.documentElement;
    const credit = r.localName === 'CreditNote';
    const cust = _at(r, 'AccountingCustomerParty', 'Party');
    const customerName = _txt(_at(cust, 'PartyLegalEntity', 'RegistrationName')) || _txt(_at(cust, 'PartyName', 'Name'));
    const customerCui = _txt(_at(cust, 'PartyTaxScheme', 'CompanyID')) || _txt(_at(cust, 'PartyLegalEntity', 'CompanyID'));
    const currency = _txt(_kid(r, 'DocumentCurrencyCode')) || 'RON';
    const lmt = _kid(r, 'LegalMonetaryTotal');
    // TaxTotal în moneda facturii (al doilea, dacă există, e în RON pentru facturile în valută)
    const taxTotals = _kids(r, 'TaxTotal');
    const tt = taxTotals.find(t => _kid(t, 'TaxAmount')?.getAttribute('currencyID') === currency) || taxTotals[0] || null;
    const lines = _kids(r, credit ? 'CreditNoteLine' : 'InvoiceLine').map(l => {
        const item = _kid(l, 'Item');
        const q = _kid(l, credit ? 'CreditedQuantity' : 'InvoicedQuantity');
        return {
            name: _txt(_kid(item, 'Name')),
            qty: _txt(q),
            unit: q?.getAttribute('unitCode') || '',
            price: _txt(_at(l, 'Price', 'PriceAmount')),
            vatRate: _txt(_at(item, 'ClassifiedTaxCategory', 'Percent')),
            vatType: _txt(_at(item, 'ClassifiedTaxCategory', 'ID')),
            sellerItemID: _txt(_at(item, 'SellersItemIdentification', 'ID')),
        };
    });
    return {
        number: _txt(_kid(r, 'ID')),
        typeCode: _txt(_kid(r, credit ? 'CreditNoteTypeCode' : 'InvoiceTypeCode')) || '380',
        issueDate: _txt(_kid(r, 'IssueDate')),
        dueDate: _txt(_kid(r, 'DueDate')) || _txt(_at(r, 'PaymentMeans', 'PaymentDueDate')),
        customerKey: customerKeyOf(customerCui, customerName),
        customerName,
        customerCui,
        currency,
        totals: {
            net: _txt(_kid(lmt, 'TaxExclusiveAmount')) || '0',
            vat: _txt(_kid(tt, 'TaxAmount')) || '0',
            total: _txt(_kid(lmt, 'TaxInclusiveAmount')) || '0',
            payable: _txt(_kid(lmt, 'PayableAmount')) || '0',
        },
        vatByRate: _kids(tt, 'TaxSubtotal').map(s => ({
            rate: _txt(_at(s, 'TaxCategory', 'Percent')) || '0',
            type: _txt(_at(s, 'TaxCategory', 'ID')),
            base: _txt(_kid(s, 'TaxableAmount')) || '0',
            vat: _txt(_kid(s, 'TaxAmount')) || '0',
        })),
        lines,
        billingRef: _txt(_at(r, 'BillingReference', 'InvoiceDocumentReference', 'ID')),
        xml,
    };
}

/** Aceeași factură primită = același CUI furnizor + număr + dată + tip (factură / notă de credit). */
export const dupKey = (r) => `${r.supplierKey}|${r.number}|${r.issueDate}|${r.typeCode === '381' ? '381' : '380'}`;

/** Înregistrare nouă completă (câmpurile E3–E5 cu valorile implicite). */
export function newInvoiceRecord(data, origin, now = new Date().toISOString()) {
    return {
        id: uuid(), inclVat: false, ...data,
        anaf: { sent: false, index: '', at: null },
        recurring: null,
        savedAt: now, updatedAt: now, origin,
    };
}

/** Câte facturi au fost salvate după `since` (ISO) — toate, dacă since lipsește. */
export async function invoicesSince(since) {
    const all = await getAll('invoices');
    return { total: all.length, fresh: since ? all.filter(i => i.savedAt > since).length : all.length, oldest: all.reduce((m, i) => (!m || i.savedAt < m ? i.savedAt : m), null) };
}

/** Trimite celorlalte tab-uri că datele s-au schimbat. */
let _bc = null;
export function broadcast(what) {
    try { (_bc ||= new BroadcastChannel('efactura')).postMessage({ what }); } catch (_) { /* fără BroadcastChannel */ }
}
export function onBroadcast(fn) {
    try { (_bc ||= new BroadcastChannel('efactura')).addEventListener('message', e => fn(e.data)); } catch (_) { /* idem */ }
}
