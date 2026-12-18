// js/app/adresar.js — adresarul (E3): clienții și produsele reținute din facturile din memorie.
//
// La orice salvare (Salvează / Generează XML), în aceeași tranzacție cu factura, syncAdresar():
//   - clientul facturii primește datele din factură (numele și adresa se actualizează la ultima salvare);
//   - `count`, `firstSeen`, `lastInvoice` se recalculează din facturi (re-salvarea nu dublează nimic);
//   - clienții și produsele care lipsesc se creează din facturi (și la prima pornire: meta.e3Backfill).
// Prețul propus și istoricul de prețuri se calculează din `invoices.lines` (fără sertar separat).
//
// ponytail: syncAdresar citește toate facturile la fiecare salvare; sub ~5.000 e instant,
// peste: actualizare doar pentru clientul și produsele facturii salvate.

import { tx, req, getMeta, customerKeyOf, uuid } from './db.js?v=0.9-beta-76';
import { Big } from '../numeric.js?v=0.9-beta-70';

/** Câmpurile clientului din formular (`customer` + nume), în ordinea în care se completează. */
export const CUSTOMER_FIELDS = ['Name', 'VAT', 'CompanyId', 'Address', 'Country', 'CountrySubentity', 'City', 'Phone', 'ContactName', 'Email'];
/** Câmpul din înregistrare: Name → name, VAT → vat, CountrySubentity → countrySubentity. */
const keyOf = (f) => (f === 'VAT' ? 'vat' : f[0].toLowerCase() + f.slice(1));
export const clientKeys = CUSTOMER_FIELDS.map(keyOf);

export const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/** Cheia unui produs: codul articolului, altfel denumirea în litere mici. */
export const prodKey = (p) => (p.sellerItemID || '').trim() || fold(p.name);
/** Ordinea facturilor: data, apoi momentul salvării (ultima la sfârșit). */
const byDate = (a, b) => (a.issueDate || '').localeCompare(b.issueDate || '') || (a.savedAt || '').localeCompare(b.savedAt || '');

// ---------------------------------------------------------------------------
// Clientul dintr-un XML (aceleași reguli ca populatePartyDetails din editor)
// ---------------------------------------------------------------------------

const _kid = (el, n) => (el ? [...el.children].find(c => c.localName === n) || null : null);
const _at = (el, ...p) => { for (const n of p) { el = _kid(el, n); if (!el) return null; } return el; };
const _t = (el) => (el?.textContent || '').trim();

export function clientFromXml(xml) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const party = _at(doc.documentElement, 'AccountingCustomerParty', 'Party');
    const tax = _t(_at(party, 'PartyTaxScheme', 'CompanyID'));
    const legal = _t(_at(party, 'PartyLegalEntity', 'CompanyID'));
    const ident = _t(_at(party, 'PartyIdentification', 'ID'));
    const addr = _kid(party, 'PostalAddress');
    const contact = _kid(party, 'Contact');
    return {
        name: _t(_at(party, 'PartyLegalEntity', 'RegistrationName')) || _t(_at(party, 'PartyName', 'Name')),
        vat: tax || legal,
        companyId: tax ? ((legal && legal !== tax) ? legal : ident) : ident,
        address: _t(_kid(addr, 'StreetName')),
        country: _t(_at(addr, 'Country', 'IdentificationCode')) || 'RO',
        countrySubentity: _t(_kid(addr, 'CountrySubentity')),
        city: _t(_kid(addr, 'CityName')),
        phone: _t(_kid(contact, 'Telephone')),
        contactName: _t(_kid(contact, 'Name')),
        email: _t(_kid(contact, 'ElectronicMail')),
    };
}

// ---------------------------------------------------------------------------
// Scrierea adresarului (în tranzacția salvării: invoices + clients + products)
// ---------------------------------------------------------------------------

/**
 * Pune la zi clienții și produsele din facturile din memorie.
 * @param {Object} s - sertarele tranzacției (invoices, clients, products)
 * @param {Object} [saved] - factura tocmai salvată: clientul ei ia datele din ea
 */
export async function syncAdresar(s, saved = null) {
    const invs = (await req(s.invoices.getAll())).sort(byDate);

    // clienți: statistici din facturi; datele din ultima factură a fiecăruia (sau din cea salvată acum)
    const byClient = new Map();
    for (const i of invs) {
        if (!i.customerKey) continue;
        const c = byClient.get(i.customerKey) || { count: 0, first: i, last: i };
        c.count++;
        c.last = i;
        byClient.set(i.customerKey, c);
    }
    for (const [key, st] of byClient) {
        const cur = await req(s.clients.get(key));
        const stats = { count: st.count, firstSeen: st.first.issueDate || '', lastInvoice: st.last.number || '' };
        if (cur && !(saved && saved.customerKey === key)) {
            if (cur.count !== stats.count || cur.firstSeen !== stats.firstSeen || cur.lastInvoice !== stats.lastInvoice) await req(s.clients.put({ ...cur, ...stats }));
            continue;
        }
        const src = saved && saved.customerKey === key ? saved : st.last;
        await req(s.clients.put({ ...(cur || {}), ...clientFromXml(src.xml), key, ...stats, updatedAt: src.updatedAt || new Date().toISOString() }));
    }

    // produse: de câte ori a apărut pe facturi, când ultima dată; cele noi se creează (fără preț de catalog)
    const byProd = new Map();
    for (const i of invs) for (const l of i.lines || []) {
        if (!l.name) continue;
        const k = prodKey(l);
        const p = byProd.get(k) || { useCount: 0, last: null, date: '' };
        p.useCount++;
        p.last = l;
        p.date = i.issueDate || p.date;
        byProd.set(k, p);
    }
    const prods = await req(s.products.getAll());
    const have = new Map(prods.map(p => [prodKey(p), p]));
    for (const [k, st] of byProd) {
        const cur = have.get(k);
        if (cur) {
            if (cur.useCount !== st.useCount || cur.lastUsed !== st.date) await req(s.products.put({ ...cur, useCount: st.useCount, lastUsed: st.date }));
            continue;
        }
        const l = st.last;
        await req(s.products.put({
            id: uuid(), name: l.name, unit: l.unit || 'EA', price: '', vatType: l.vatType || 'S', vatRate: l.vatRate || '0',
            description: '', sellerItemID: l.sellerItemID || '', cpvCode: '',
            useCount: st.useCount, lastUsed: st.date, fromInvoices: true, updatedAt: new Date().toISOString(),
        }));
    }
}

/** La prima pornire după actualizare: adresarul se construiește o dată din facturile din memorie. */
export async function backfillAdresar() {
    if (await getMeta('e3Backfill')) return false;
    await tx(['invoices', 'clients', 'products', 'meta'], 'readwrite', async s => {
        await syncAdresar(s);
        await req(s.meta.put({ k: 'e3Backfill', v: new Date().toISOString() }));
    });
    return true;
}

/** După restaurare: clienții și produsele facturilor restaurate (cei lipsă se creează). */
export const refreshAdresar = () => tx(['invoices', 'clients', 'products'], 'readwrite', s => syncAdresar(s));

// ---------------------------------------------------------------------------
// Prețul propus (decizia 3) și istoricul de prețuri
// ---------------------------------------------------------------------------

/** Liniile cu produsul `key`, cu data, clientul și numărul facturii; cele mai noi primele. */
export function priceHistory(invs, key) {
    const out = [];
    for (const i of invs) for (const l of i.lines || []) {
        if (l.name && prodKey(l) === key) out.push({ issueDate: i.issueDate, savedAt: i.savedAt, customerKey: i.customerKey, customerName: i.customerName, number: i.number, price: l.price, currency: i.currency });
    }
    return out.sort((a, b) => byDate(b, a));
}

/**
 * Ultimul preț facturat acestui client, altfel prețul din catalog, altfel ultimul preț folosit (la oricine).
 * @returns {{price:string, source:'client'|'catalog'|'last', customerName?:string}|null}
 */
export function proposedPrice(product, history, customerKey) {
    const toClient = customerKey && history.find(h => h.customerKey === customerKey);
    if (toClient) return { price: toClient.price, source: 'client', customerName: toClient.customerName };
    if (product.price && !new Big(product.price).eq(0)) return { price: product.price, source: 'catalog' };
    if (history[0]) return { price: history[0].price, source: 'last' };
    return null;
}

/** Cheia clientului din formular (CUI fără „RO”, altfel `pf:` + nume). */
export function formCustomerKey() {
    const v = (n) => document.querySelector(`[name="${n}"]`)?.value || '';
    const name = v('customerName').trim();
    const vat = v('customerVAT').trim();
    return vat || name ? customerKeyOf(vat, name) : '';
}

/** Completează clientul în formular și reface validările (regula din br-fresh). */
export function fillCustomer(c) {
    for (const f of CUSTOMER_FIELDS) {
        const el = document.querySelector(`[name="customer${f}"]`);
        const v = c[keyOf(f)] ?? '';
        if (!el) continue;
        if (el.tagName === 'SELECT' && v && ![...el.options].some(o => o.value === v)) el.add(new Option(v, v));
        el.value = v;
        if (el.tagName === 'SELECT') el.dataset.xmlValue = v;
        // județul comută câmpul Oraș (input ↔ sectoarele Bucureștiului), ca la „Caută” ANAF
        if (f === 'CountrySubentity') el.dispatchEvent(new Event('change'));
    }
    window.efacturaApi.refreshAfterFill();
}

