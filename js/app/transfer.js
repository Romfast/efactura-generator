// js/app/transfer.js — Import și export XML în ZIP (docs/plan-import-export-zip.md).
//
// Import: XML-uri, ZIP-uri, zip cu zip-uri, zip-uri SPV (<index>.xml + semnatura_<index>.xml). Nimic nu se deschide
// în editor. Emise / Primite după CUI-ul firmei: furnizorul = firma → Emise; clientul = firma → Primite; altfel Emise.
// Dubluri: același CUI furnizor + număr + dată + tip; nu se suprascriu. Emisele importate nu ating contorul seriei.
// Export: lista de acum (fila + filtrele) → <Emise|Primite>/<aaaa-ll>/<număr>.xml + facturi.csv.

import JSZip from '../vendor/jszip.mjs';
import { tx, req, getMeta, setMeta, invoiceFromXml, newInvoiceRecord, customerKeyOf, uuid, broadcast, dupKey } from './db.js?v=0.9-beta-76';
import { supplierCui, download } from './backup.js?v=0.9-beta-76';
import { refreshAdresar } from './adresar.js?v=0.9-beta-76';
import { esc } from './ui.js?v=0.9-beta-90';
import { Big } from '../numeric.js?v=0.9-beta-70';

const UBL = { Invoice: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2', CreditNote: 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2' };
const BATCH = 50;
const toast = (...a) => window.showToast?.(...a);
const fisiere = (n, t) => (n === 1 ? `1 fișier ${t}` : `${n} fișiere ${t}`);
const facturi = (n) => (n === 1 ? '1 factură' : `${n} facturi`);

// ---------------------------------------------------------------------------
// Citire: fișiere → { items: [{ name, xml, spv? }], bad: [{ name, why }], zips, xmls }
// ---------------------------------------------------------------------------

async function isZip(blob) {
    if (!blob || blob.size < 4) return false;
    const b = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    return b[0] === 0x50 && b[1] === 0x4B && b[2] === 0x03 && b[3] === 0x04;
}

const base = (n) => String(n).split('/').pop();

async function collect(name, blob, out, depth = 0) {
    if (await isZip(blob)) {
        let zip;
        try { zip = await JSZip.loadAsync(blob); } catch (_) { out.bad.push({ name, why: 'arhivă .zip stricată' }); return; }
        const files = Object.values(zip.files).filter(f => !f.dir);
        // zip SPV: <index>.xml + semnatura_<index>.xml; se păstrează zip-ul original
        const sig = files.find(f => /^semnatura_(.+)\.xml$/i.test(base(f.name)));
        if (sig) {
            const index = /^semnatura_(.+)\.xml$/i.exec(base(sig.name))[1];
            const main = files.find(f => base(f.name).toLowerCase() === `${index}.xml`.toLowerCase());
            if (main) { out.items.push({ name, xml: await main.async('string'), spv: { spvId: index, name: base(name), blob } }); return; }
        }
        for (const f of files) {
            if (/\.zip$/i.test(f.name) && depth < 3) await collect(`${name}/${f.name}`, await f.async('blob'), out, depth + 1);
            else if (/\.xml$/i.test(f.name)) out.items.push({ name: `${name}/${f.name}`, xml: await f.async('string') });
            // alte fișiere din arhivă (README, PDF, backup.json): nu sunt facturi, se trec cu vederea
        }
        return;
    }
    if (/\.xml$/i.test(name) || (blob.type || '').includes('xml')) out.items.push({ name, xml: await blob.text() });
    else out.bad.push({ name, why: 'nu e XML sau ZIP' });
}

export async function readFiles(files) {
    const out = { items: [], bad: [], zips: 0, xmls: 0 };
    for (const f of files) {
        if (await isZip(f)) out.zips++; else if (/\.xml$/i.test(f.name)) out.xmls++;
        await collect(f.name, f, out);
    }
    return out;
}

// ---------------------------------------------------------------------------
// Ce e în XML: factura UBL, eroarea ANAF, sau altceva
// ---------------------------------------------------------------------------

const kids = (el, n) => (el ? [...el.children].filter(c => c.localName === n) : []);
const kid = (el, n) => kids(el, n)[0] || null;
const at = (el, ...p) => { for (const n of p) { el = kid(el, n); if (!el) return null; } return el; };
const txt = (el) => (el?.textContent || '').trim();

/** { kind: 'invoice', data, supplier…, attachments } | { kind: 'error', index, message } | { kind: 'bad', why } */
export function parseItem(xml) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    if (doc.querySelector('parsererror')) return { kind: 'bad', why: 'XML stricat' };
    const r = doc.documentElement;
    if (r.localName === 'header' && kids(r, 'Error').length) {
        const index = r.getAttribute('Index_incarcare') || r.getAttribute('index_incarcare') || '';
        return { kind: 'error', index, message: kids(r, 'Error').map(e => e.getAttribute('errorMessage') || txt(e)).filter(Boolean).join(' · ') };
    }
    if (UBL[r.localName] !== r.namespaceURI) return { kind: 'bad', why: 'nu e factură UBL (eFactura)' };
    const data = invoiceFromXml(xml);
    if (!data.number) return { kind: 'bad', why: 'factura nu are număr' };
    const sup = at(r, 'AccountingSupplierParty', 'Party');
    const supplierName = txt(at(sup, 'PartyLegalEntity', 'RegistrationName')) || txt(at(sup, 'PartyName', 'Name'));
    const supplierCui = txt(at(sup, 'PartyTaxScheme', 'CompanyID')) || txt(at(sup, 'PartyLegalEntity', 'CompanyID'));
    const attachments = kids(r, 'AdditionalDocumentReference').map(d => {
        const bin = at(d, 'Attachment', 'EmbeddedDocumentBinaryObject');
        if (!bin) return null;
        const b64 = txt(bin).replace(/\s+/g, '');
        return { name: bin.getAttribute('filename') || txt(kid(d, 'ID')) || 'atasament', mime: bin.getAttribute('mimeCode') || '', size: Math.floor(b64.length * 3 / 4) };
    }).filter(Boolean);
    return { kind: 'invoice', data, supplierName, supplierCui, supplierKey: customerKeyOf(supplierCui, supplierName), attachments };
}

const credit = (d) => (d.typeCode === '381' ? '381' : '380');

/** CUI-ul firmei: din profil; altfel cel răspuns la primul import (meta.importCui). */
export async function firmCui() {
    return supplierCui() || (await getMeta('importCui').catch(() => '')) || '';
}

// ---------------------------------------------------------------------------
// Importul: citire, apoi scriere în loturi de câte 50 (o tranzacție fiecare)
// ---------------------------------------------------------------------------

/**
 * Importă fișierele. `progress(done, total)` la fiecare lot. Întoarce raportul
 * { zips, xmls, invoices, out, in, dup, anafErr, bad: [{name, why}] } sau null dacă utilizatorul a renunțat.
 */
export async function importFiles(files, progress = () => {}) {
    const read = await readFiles(files);
    const rep = { zips: read.zips, xmls: read.xmls, invoices: 0, out: 0, in: 0, dup: 0, anafErr: 0, bad: [...read.bad] };
    const parsed = [];
    for (const it of read.items) {
        const p = parseItem(it.xml);
        if (p.kind === 'bad') rep.bad.push({ name: it.name, why: p.why });
        else parsed.push({ ...it, ...p });
    }
    const invs = parsed.filter(p => p.kind === 'invoice');
    rep.invoices = invs.length;

    let cui = await firmCui();
    if (!cui && invs.length) {
        // fără profil: întrebarea din E2b, cu CUI-ul cel mai des întâlnit ca furnizor
        const freq = new Map();
        for (const p of invs) freq.set(p.supplierKey, (freq.get(p.supplierKey) || 0) + 1);
        const best = [...freq].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
        const ans = window.prompt('Care e CUI-ul firmei tale? Facturile emise de ea intră la Emise, cele primite de ea la Primite.', best.startsWith('pf:') ? '' : best);
        if (ans === null) return null;
        cui = ans.trim().replace(/^RO/i, '').trim();
        if (cui) await setMeta('importCui', cui);
    }

    // facturile întâi (ca erorile ANAF să-și găsească factura după index), apoi erorile
    const work = [...invs, ...parsed.filter(p => p.kind === 'error')];
    const now = new Date().toISOString();
    const [haveOut, haveIn] = await tx(['invoices', 'received'], 'readonly', s => Promise.all([req(s.invoices.getAll()), req(s.received.getAll())]));
    const byNum = new Map(haveOut.map(i => [i.number, i]));
    const inKeys = new Set(haveIn.map(dupKey));
    progress(0, work.length);
    for (let i = 0; i < work.length; i += BATCH) {
        await tx(['invoices', 'received', 'spvZips', 'meta'], 'readwrite', async s => {
            for (const p of work.slice(i, i + BATCH)) {
                const spvRec = (kind) => p.spv && req(s.spvZips.put({ ...p.spv, kind, importedAt: now }));
                if (p.kind === 'error') {
                    const inv = p.index && [...byNum.values()].find(x => x.anaf?.index === p.index);
                    if (!inv) { rep.bad.push({ name: p.name, why: `eroare ANAF (index ${p.index || '?'}) fără factura ei în listă` }); continue; }
                    const rec = { ...inv, anaf: { ...(inv.anaf || {}), error: p.message }, updatedAt: now };
                    await req(s.invoices.put(rec));
                    byNum.set(rec.number, rec);
                    rep.anafErr++; // zip-ul erorii nu se păstrează: are același index ca zip-ul facturii
                    continue;
                }
                const d = p.data;
                const isIn = p.supplierKey !== cui && d.customerKey === cui;
                if (isIn) {
                    const rec = { id: uuid(), ...d, supplierKey: p.supplierKey, supplierName: p.supplierName, supplierCui: p.supplierCui,
                        attachments: p.attachments, spvId: p.spv?.spvId || null, savedAt: now, updatedAt: now, origin: 'import' };
                    if (inKeys.has(dupKey(rec))) { rep.dup++; continue; }
                    await req(s.received.put(rec));
                    await spvRec('P');
                    inKeys.add(dupKey(rec));
                    rep.in++;
                    continue;
                }
                const cur = byNum.get(d.number);
                if (cur) {
                    if (cur.issueDate !== d.issueDate || credit(cur) !== credit(d)) { rep.bad.push({ name: p.name, why: `numărul ${d.number} există deja, la altă factură` }); continue; }
                    rep.dup++;
                    // emisă existentă + zip SPV: doar „Trimisă ANAF ✓” și indexul
                    if (p.spv && !cur.anaf?.sent) {
                        const rec = { ...cur, anaf: { ...(cur.anaf || {}), sent: true, index: p.spv.spvId, at: now }, spvId: p.spv.spvId, updatedAt: now };
                        await req(s.invoices.put(rec));
                        byNum.set(rec.number, rec);
                    }
                    if (p.spv) await spvRec('T');
                    continue;
                }
                const rec = newInvoiceRecord(d, 'import', now);
                if (p.spv) { rec.anaf = { sent: true, index: p.spv.spvId, at: now }; rec.spvId = p.spv.spvId; }
                await req(s.invoices.put(rec));
                await spvRec('T');
                byNum.set(rec.number, rec);
                rep.out++;
            }
        });
        progress(Math.min(i + BATCH, work.length), work.length);
    }
    // emisele importate intră în adresar (clienți, produse), ca după o restaurare
    if (rep.out) await refreshAdresar().catch(e => console.warn('[import] adresar:', e));
    if (rep.out || rep.in || rep.anafErr) broadcast('import');
    return rep;
}

// ---------------------------------------------------------------------------
// Fereastra după import (o stare, 2 butoane)
// ---------------------------------------------------------------------------

function ensureDialog() {
    let m = document.getElementById('modal-import');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'modal-import';
    m.className = 'modal-overlay app-sheet';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'modal-import-title');
    m.innerHTML = `
<div class="modal-box app-dialog imp-dialog">
    <div>
        <h2 class="modal-title" id="modal-import-title">Import</h2>
        <p class="imp-sub" id="imp-sub"></p>
    </div>
    <ul class="imp-rows" id="imp-rows"></ul>
    <details class="imp-bad" id="imp-bad" hidden><summary>Fișierele care nu s-au putut citi</summary><ul id="imp-bad-list"></ul></details>
    <div class="modal-actions imp-actions">
        <button type="button" class="button button-secondary" id="btnImpClose">Închide</button>
        <button type="button" class="button" id="btnImpGo"></button>
    </div>
</div>`;
    document.body.appendChild(m);
    const close = () => m.classList.remove('is-open');
    m.addEventListener('click', e => { if (e.target === m) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('is-open')) close(); });
    m.querySelector('#btnImpClose').onclick = close;
    return m;
}

/** Arată raportul; `onGo(tab)` = „Vezi Primite” / „Vezi Emise” (după ce s-a adăugat mai mult). */
export function showImportReport(rep, onGo) {
    const m = ensureDialog();
    const head = [rep.zips && fisiere(rep.zips, 'ZIP'), rep.xmls && fisiere(rep.xmls, 'XML')].filter(Boolean).join(' + ');
    m.querySelector('#imp-sub').textContent = `${head} · ${facturi(rep.invoices)}`;
    const row = (label, n, cls = '') => `<li class="imp-row${cls}"><span>${label}</span><b class="mono">${n}</b></li>`;
    m.querySelector('#imp-rows').innerHTML = row('Emise, adăugate', rep.out) + row('Primite, adăugate', rep.in) +
        row('Erau deja în listă', rep.dup, ' is-muted') +
        (rep.anafErr ? row('Erori ANAF, puse pe factura lor', rep.anafErr, ' is-warn') : '') +
        (rep.bad.length ? row('Nu s-au putut citi', rep.bad.length, ' is-err') : '');
    const bad = m.querySelector('#imp-bad');
    bad.hidden = !rep.bad.length;
    bad.open = false;
    m.querySelector('#imp-bad-list').innerHTML = rep.bad.map(b => `<li><span class="mono">${esc(b.name)}</span> — ${esc(b.why)}</li>`).join('');
    const go = m.querySelector('#btnImpGo');
    const tab = rep.in > rep.out ? 'in' : 'out';
    go.hidden = !(rep.in || rep.out);
    go.textContent = tab === 'in' ? 'Vezi Primite' : 'Vezi Emise';
    go.onclick = () => { m.classList.remove('is-open'); onGo(tab); };
    m.classList.add('is-open');
    (go.hidden ? m.querySelector('#btnImpClose') : go).focus();
}

// ---------------------------------------------------------------------------
// Export: ZIP cu XML-urile pe luni + facturi.csv
// ---------------------------------------------------------------------------

const pad = (n) => String(n).padStart(2, '0');
const roIso = (s) => (s ? s.split('-').reverse().join('.') : '');
const cleanName = (s) => String(s || 'fara-numar').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'fara-numar';
const big = (v) => { try { return new Big(v || '0'); } catch (_) { return new Big(0); } };

/** Numele perioadei din filtru: 2026-12, 2026-T4, 2026 sau 2026-10-01_2026-12-18. */
export function periodLabel(p, range, list, now = new Date()) {
    const y = now.getFullYear(), m = now.getMonth();
    if (p === 'month') return `${y}-${pad(m + 1)}`;
    if (p === 'prev') { const d = new Date(y, m - 1, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
    if (p === 'quarter') return `${y}-T${Math.floor(m / 3) + 1}`;
    if (p === 'year') return `${y}`;
    const dates = list.map(i => i.issueDate).filter(Boolean).sort();
    if (!range) return dates.length ? `${dates[0]}_${dates[dates.length - 1]}` : 'toate';
    const from = range[0] === '0000-00-00' ? dates[0] || '' : range[0];
    const to = range[1] === '9999-12-31' ? dates[dates.length - 1] || '' : range[1];
    return from && to ? `${from}_${to}` : 'toate';
}

/** Celulă CSV: între ghilimele când are ; " sau rând nou; textele care încep cu = + - @ primesc ' (Excel nu le ia drept formule). */
function cell(v, text = true) {
    let s = String(v ?? '');
    if (text && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
/** Suma cu virgulă, fără separator de mii; notele de credit (381) cu sume pozitive ies cu minus. */
const num = (v, neg) => { let b = big(v); if (neg && b.gt(0)) b = b.times(-1); return b.toFixed(2).replace('.', ','); };

/**
 * facturi.csv (UTF-8 cu BOM, separator ;). `kind` 'out' | 'in'; `states` = Map id → { sold, paid, due } (emise).
 */
export function buildCsv(list, kind, states = new Map()) {
    const head = kind === 'in'
        ? ['Număr', 'Data', 'Scadența', 'Furnizor', 'CUI', 'Bază', 'TVA', 'Total', 'Monedă']
        : ['Număr', 'Data', 'Scadența', 'Client', 'CUI', 'Bază', 'TVA', 'Total', 'Monedă', 'Încasat', 'Rest', 'ANAF'];
    const rows = list.map(i => {
        const neg = i.typeCode === '381';
        const t = i.totals || {};
        const common = [cell(i.number), roIso(i.issueDate)];
        if (kind === 'in') {
            return [...common, roIso(i.dueDate), cell(i.supplierName), cell(i.supplierCui), num(t.net, neg), num(t.vat, neg), num(t.total, neg), cell(i.currency || 'RON')];
        }
        const st = states.get(i.id) || {};
        return [...common, roIso(st.due || i.dueDate), cell(i.customerName), cell(i.customerCui), num(t.net, neg), num(t.vat, neg), num(t.total, neg), cell(i.currency || 'RON'),
            st.paid ? num(st.paid.toFixed(2)) : '0,00', st.sold ? num(st.sold.toFixed(2)) : '', i.anaf?.sent ? 'Trimisă' : 'Netrimisă'];
    });
    return '﻿' + [head, ...rows].map(r => r.join(';')).join('\r\n') + '\r\n';
}

/** ZIP-ul: { blob, name }. `list` = facturile din listă, așa cum sunt afișate. */
export async function buildExport(list, kind, { period, range, states } = {}) {
    const zip = new JSZip();
    const folder = kind === 'in' ? 'Primite' : 'Emise';
    const used = new Set();
    for (const i of list) {
        const dir = `${folder}/${(i.issueDate || '').slice(0, 7) || 'fara-data'}/`;
        const stem = cleanName(i.number);
        let file = `${dir}${stem}.xml`;
        for (let n = 2; used.has(file.toLowerCase()); n++) file = `${dir}${stem}-${n}.xml`;
        used.add(file.toLowerCase());
        zip.file(file, i.xml);
    }
    zip.file('facturi.csv', buildCsv(list, kind, states));
    const cui = await firmCui();
    const name = `facturi-${cui ? 'RO' + cui : 'fara-CUI'}-${periodLabel(period, range, list)}.zip`;
    return { blob: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), name };
}

export async function exportZip(list, kind, opts) {
    const { blob, name } = await buildExport(list, kind, opts);
    download(blob, name);
    toast(`${facturi(list.length)} ${list.length === 1 ? 'exportată' : 'exportate'}`, 'success', name);
    return name;
}
