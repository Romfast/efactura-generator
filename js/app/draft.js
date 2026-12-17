// js/app/draft.js — ciorna automată (meta.draft) și banda „Ai o factură nesalvată”.
//
// La tastare în #invoiceForm, după 1 s fără tastare, formularul se scrie într-un XML (fillXmlFromForm pe o
// copie a facturii curente) + valorile tastate cu TVA. Doar tab-ul care ține lock-ul `efactura-editor` scrie.
// Modul multi-fișier (bulk) nu are ciornă. La pornire, dacă există ciornă: banda cu Continuă / Renunță.

import { getMeta, setMeta, delMeta } from './db.js?v=0.9-beta-62';
import { band, removeBand, whenText } from './ui.js?v=0.9-beta-62';

const DELAY = 1000;
let _owner = false;
let _timer = null;
let _paused = false;

const api = () => window.efacturaApi;
const val = (n) => document.querySelector(`[name="${n}"]`)?.value.trim() || '';

/** Formularul de acum, ca ciornă. Întoarce null dacă nu se poate scrie (formular în lucru, eroare). */
function snapshot() {
    const doc = api().currentInvoiceCopy();
    api().fillXmlFromForm(doc);
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
        new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^?]*\?>\s*/, '');
    const payable = doc.getElementsByTagNameNS('*', 'PayableAmount')[0]?.textContent.trim() || '';
    return {
        xml,
        inclRaw: api().keepInclVatRaw(),
        number: val('invoiceNumber'),
        customerName: val('customerName'),
        total: payable,
        currency: val('documentCurrencyCode') || 'RON',
        at: new Date().toISOString(),
    };
}

async function write() {
    _timer = null;
    if (!_owner || _paused || document.body.classList.contains('has-xml-sidebar')) return;
    let d;
    try { d = snapshot(); } catch (e) { console.warn('[ciornă] nu s-a putut scrie:', e); return; }
    await setMeta('draft', d).catch(e => console.warn('[ciornă]', e));
}

function schedule(e) {
    if (!e.isTrusted || !e.target.closest?.('#invoiceForm')) return;
    clearTimeout(_timer);
    _timer = setTimeout(write, DELAY);
}

/** Ciorna se oprește cât e banda „Ai o factură nesalvată” (altfel prima tastare ar suprascrie-o). */
export function pauseDraft(p) { _paused = p; }

/** După „Salvează XML” (ciorna e ștearsă în aceeași tranzacție): fără scriere întârziată, fără bandă veche. */
export function cancelDraftTimer() {
    clearTimeout(_timer);
    _timer = null;
    _paused = false;
    removeBand('draft');
}

export async function clearDraft() {
    clearTimeout(_timer);
    _timer = null;
    await delMeta('draft');
}

/** Pornește scrierea ciornei; `owner` = acest tab ține lock-ul. */
export function startDraft(owner) {
    _owner = owner;
    if (startDraft.wired) return;
    startDraft.wired = true;
    document.addEventListener('input', schedule);
    document.addEventListener('change', schedule);
}

/** Ciorna salvată, citită cu grijă: una coruptă e ștearsă și ignorată. */
export async function readDraft() {
    try {
        const d = await getMeta('draft');
        if (!d) return null;
        if (typeof d.xml !== 'string' || !d.xml.includes('<')) throw new Error('ciornă fără XML');
        return d;
    } catch (e) {
        console.warn('[ciornă] ignorată:', e);
        await delMeta('draft').catch(() => {});
        return null;
    }
}

/** Aplică ciorna în formular: parseXML + valorile cu TVA + recalculare. */
export function applyDraft(d) {
    api().parseXML(d.xml);
    if (Array.isArray(d.inclRaw)) api().restoreInclVatRaw(d.inclRaw);
}

function fmtTotal(d) {
    if (!d.total) return '';
    const [i, f = ''] = d.total.replace('-', '').split('.');
    const s = (d.total.startsWith('-') ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + (f + '00').slice(0, 2);
    return `${s} ${d.currency || 'RON'}`;
}

/** Banda de la pornire. */
export async function showDraftBand() {
    const d = await readDraft();
    if (!d) return;
    pauseDraft(true);
    const info = [d.number, d.customerName, fmtTotal(d), whenText(d.at)].filter(Boolean).join(' · ');
    band('draft', {
        kind: 'info',
        title: 'Ai o factură nesalvată',
        text: info,
        actions: [
            { label: 'Continuă', primary: true, id: 'btnDraftContinue', onClick: () => {
                removeBand('draft');
                pauseDraft(false);
                applyDraft(d);
            } },
            { label: 'Renunță', id: 'btnDraftDiscard', onClick: async () => {
                removeBand('draft');
                pauseDraft(false);
                await clearDraft();
                window.showToast('Ciorna a fost ștearsă.', 'info', '', {
                    label: 'Anulează',
                    onClick: async () => { await setMeta('draft', d); showDraftBand(); },
                });
            } },
        ],
    });
}
