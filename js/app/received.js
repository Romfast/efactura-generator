// js/app/received.js — fișa unei facturi primite, doar citire (decizia 2 din plan-e2b-arhiva-spv.md):
// date, articole, totaluri, atașamente, Tipărește / PDF (fișa, într-o fereastră separată; editorul nu se atinge)
// și Descarcă XML (zip-ul SPV original, dacă există). Tot textul din XML trece prin esc().

import { tx, req } from './db.js?v=0.9-beta-76';
import { download } from './backup.js?v=0.9-beta-76';
import { esc } from './ui.js?v=0.9-beta-90';
import { Big, format2 } from '../numeric.js?v=0.9-beta-70';

let _root = null;
let _rec = null;

const kids = (el, n) => (el ? [...el.children].filter(c => c.localName === n) : []);
const kid = (el, n) => kids(el, n)[0] || null;
const at = (el, ...p) => { for (const n of p) { el = kid(el, n); if (!el) return null; } return el; };
const txt = (el) => (el?.textContent || '').trim();
const roIso = (s) => (s ? s.split('-').reverse().join('.') : '');
const money = (v) => { try { return format2(new Big(v || '0')); } catch (_) { return esc(v); } };

function party(p) {
    const a = kid(p, 'PostalAddress');
    return {
        name: txt(at(p, 'PartyLegalEntity', 'RegistrationName')) || txt(at(p, 'PartyName', 'Name')),
        cui: txt(at(p, 'PartyTaxScheme', 'CompanyID')) || txt(at(p, 'PartyLegalEntity', 'CompanyID')),
        address: [txt(kid(a, 'StreetName')), txt(kid(a, 'CityName')), txt(kid(a, 'CountrySubentity')), txt(at(a, 'Country', 'IdentificationCode'))].filter(Boolean).join(', '),
    };
}

/** Ce arată fișa, din XML-ul facturii (sumele rămân șiruri, ca în XML). */
export function cardData(rec) {
    const r = new DOMParser().parseFromString(rec.xml, 'text/xml').documentElement;
    const credit = r.localName === 'CreditNote';
    const lines = kids(r, credit ? 'CreditNoteLine' : 'InvoiceLine').map(l => {
        const item = kid(l, 'Item');
        const q = kid(l, credit ? 'CreditedQuantity' : 'InvoicedQuantity');
        return { name: txt(kid(item, 'Name')), qty: txt(q), unit: q?.getAttribute('unitCode') || '', price: txt(at(l, 'Price', 'PriceAmount')), vat: txt(at(item, 'ClassifiedTaxCategory', 'Percent')), amount: txt(kid(l, 'LineExtensionAmount')) };
    });
    const attachments = kids(r, 'AdditionalDocumentReference').map(d => {
        const bin = at(d, 'Attachment', 'EmbeddedDocumentBinaryObject');
        return bin && { name: bin.getAttribute('filename') || txt(kid(d, 'ID')) || 'atasament', mime: bin.getAttribute('mimeCode') || 'application/octet-stream', b64: txt(bin).replace(/\s+/g, '') };
    }).filter(Boolean);
    return {
        kind: credit || rec.typeCode === '381' ? 'Notă de credit' : 'Factură',
        supplier: party(at(r, 'AccountingSupplierParty', 'Party')),
        customer: party(at(r, 'AccountingCustomerParty', 'Party')),
        lines, attachments,
    };
}

/** HTML-ul fișei (același în pagină și la tipărire). */
/** Cantitate, preț, cotă: exact cum sunt în XML (toate zecimalele), doar cu virgulă. */
const dec = (v) => String(v || '').replace('.', ',');

function cardHtml(rec, d) {
    const cur = esc(rec.currency || 'RON');
    const p = (t, x) => `<div class="recv-party"><h3>${t}</h3><b>${esc(x.name) || '—'}</b><span class="mono">${esc(x.cui)}</span><span>${esc(x.address)}</span></div>`;
    return `
<div class="recv-meta">
    <span>${esc(d.kind)} <b class="mono">${esc(rec.number)}</b></span>
    <span>Data <b class="mono">${roIso(rec.issueDate)}</b></span>
    <span>Scadența <b class="mono">${roIso(rec.dueDate) || '—'}</b></span>
    <span>Moneda <b class="mono">${cur}</b></span>
</div>
<div class="recv-parties">${p('Furnizor', d.supplier)}${p('Client', d.customer)}</div>
<table class="recv-lines">
    <thead><tr><th>Denumire</th><th class="r">Cant.</th><th>UM</th><th class="r">Preț</th><th class="r">TVA %</th><th class="r">Valoare</th></tr></thead>
    <tbody>${d.lines.map(l => `<tr><td>${esc(l.name)}</td><td class="r mono">${esc(dec(l.qty))}</td><td class="mono">${esc(l.unit)}</td><td class="r mono">${esc(dec(l.price))}</td><td class="r mono">${esc(dec(l.vat))}</td><td class="r mono">${money(l.amount)}</td></tr>`).join('')}</tbody>
</table>
<dl class="recv-totals">
    <dt>Bază</dt><dd class="mono">${money(rec.totals?.net)} ${cur}</dd>
    <dt>TVA</dt><dd class="mono">${money(rec.totals?.vat)} ${cur}</dd>
    <dt>Total</dt><dd class="mono">${money(rec.totals?.total)} ${cur}</dd>
    <dt>De plată</dt><dd class="mono"><b>${money(rec.totals?.payable)} ${cur}</b></dd>
</dl>`;
}

function build() {
    const sec = document.createElement('section');
    sec.id = 'app-recv';
    sec.className = 'app-recv';
    sec.hidden = true;
    sec.setAttribute('aria-labelledby', 'recv-title');
    sec.innerHTML = `
<div class="recv-head">
    <h2 class="recv-title" id="recv-title"></h2>
    <div class="recv-actions">
        <button type="button" class="button button-secondary button-small" id="btnRecvPrint">Tipărește / PDF</button>
        <button type="button" class="button button-secondary button-small" id="btnRecvXml">Descarcă XML</button>
    </div>
</div>
<div class="recv-card" id="recv-card"></div>
<div class="recv-att" id="recv-att" hidden><h3>Atașamente</h3><ul id="recv-att-list"></ul></div>`;
    (document.getElementById('app-list') || document.getElementById('app-bands') || document.querySelector('.container > .header')).after(sec);
    sec.querySelector('#btnRecvPrint').onclick = () => printCard();
    sec.querySelector('#btnRecvXml').onclick = () => downloadOriginal();
    sec.querySelector('#recv-att-list').addEventListener('click', e => {
        const b = e.target.closest('[data-att]');
        if (b) downloadAttachment(+b.dataset.att);
    });
    return sec;
}

export function initReceived() { _root = build(); }

/** Deschide fișa; întoarce numărul (pentru breadcrumb). */
export async function showReceived(id) {
    _rec = await tx(['received'], 'readonly', s => req(s.received.get(id)));
    _root.hidden = false;
    if (!_rec) { _root.querySelector('#recv-title').textContent = 'Factura nu mai există.'; _root.querySelector('#recv-card').replaceChildren(); return ''; }
    const d = cardData(_rec);
    _root.querySelector('#recv-title').textContent = `${_rec.supplierName || '—'} · ${_rec.number}`;
    _root.querySelector('#recv-card').innerHTML = cardHtml(_rec, d);
    const att = _root.querySelector('#recv-att');
    att.hidden = !d.attachments.length;
    _root.querySelector('#recv-att-list').innerHTML = d.attachments.map((a, i) =>
        `<li><button type="button" class="button button-secondary button-small" data-att="${i}">${esc(a.name)}</button> <span class="mono">${Math.ceil(a.b64.length * 3 / 4 / 1024)} KB</span></li>`).join('');
    return _rec.number;
}

export function hideReceived() { if (_root) _root.hidden = true; }

async function downloadOriginal() {
    if (!_rec) return;
    const z = _rec.spvId && await tx(['spvZips'], 'readonly', s => req(s.spvZips.get(_rec.spvId)));
    if (z?.blob) download(z.blob, z.name || `${_rec.spvId}.zip`);
    else download(new Blob([_rec.xml], { type: 'application/xml' }), `factura_${_rec.number}.xml`.replace(/[\\/:*?"<>|]/g, '_'));
}

function downloadAttachment(i) {
    const a = _rec && cardData(_rec).attachments[i];
    if (!a) return;
    try {
        const bin = atob(a.b64);
        const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
        download(new Blob([bytes], { type: a.mime }), a.name.replace(/[\\/:*?"<>|]/g, '_'));
    } catch (_) { window.showToast?.('Atașamentul nu se poate citi', 'error'); }
}

/** Tipărește fișa într-o fereastră separată (Salvează ca PDF din dialogul de tipărire). */
function printCard() {
    if (!_rec) return;
    const w = window.open('', '_blank');
    if (!w) { window.showToast?.('Browserul a blocat fereastra de tipărire', 'error', 'Permiteți ferestrele pop-up pentru această pagină.'); return; }
    w.document.open();
    w.document.write(`<!doctype html><html lang="ro"><head><meta charset="utf-8"><title>${esc(_rec.number)}</title><style>
body{font:13px system-ui,sans-serif;color:#1c1917;margin:24px}.mono{font-family:ui-monospace,monospace}
.recv-meta{display:flex;gap:24px;flex-wrap:wrap;margin-bottom:16px}.recv-parties{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-bottom:16px}
.recv-party{display:flex;flex-direction:column;gap:2px}.recv-party h3{margin:0 0 4px;font-size:12px;color:#57534e;text-transform:uppercase}
table{width:100%;border-collapse:collapse}th,td{padding:6px;border-bottom:1px solid #e7e5e4;text-align:left}.r{text-align:right}
.recv-totals{display:grid;grid-template-columns:auto auto;justify-content:end;gap:4px 16px;margin-top:16px}.recv-totals dd{margin:0;text-align:right}
</style></head><body>${cardHtml(_rec, cardData(_rec))}</body></html>`);
    w.document.close();
    w.focus();
    w.print();
}
