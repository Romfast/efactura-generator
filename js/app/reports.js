// js/app/reports.js — E6 Rapoarte (docs/plan-aplicatie-portabila.md § E6, macheta varianta B).
// Perioadă; carduri Facturat · TVA colectată · TVA deductibilă (Primite) · TVA de plată; pe luni; top clienți;
// „Tipărește / PDF” (A4, într-o fereastră separată). Doar citire din invoices, received, payments.
// Sumele doar cu Big. Valuta → RON cu cursul din factură (TaxTotal în RON / TaxTotal în monedă);
// facturile în valută fără TVA în RON nu intră în totaluri și se numără separat.

import { getAll } from './db.js?v=0.9-beta-76';
import { esc } from './ui.js?v=0.9-beta-70';
import { Big, format2 } from '../numeric.js?v=0.9-beta-70';
import { payStates, isStorno } from './payments.js?v=0.9-beta-76';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const roIso = (s) => (s ? s.split('-').reverse().join('.') : '');
const big = (v) => { try { return new Big(String(v ?? '').trim() || '0'); } catch (_) { return new Big(0); } };
const LUNI = ['Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie', 'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie'];
const facturi = (n) => (n === 1 ? '1 factură' : `${n} facturi`);
const TOP = 5;

let _root = null;

// ---------------------------------------------------------------------------
// Perioada
// ---------------------------------------------------------------------------

/** { range: [de la, până la] yyyy-mm-dd inclusiv, label, due: termenul TVA (25 ale lunii următoare) sau '' }. */
export function reportPeriod(p, now = new Date(), from = '', to = '') {
    const y = now.getFullYear(), m = now.getMonth();
    const q = m - (m % 3);
    const out = (a, b, label, withDue = true) => ({
        range: [iso(a), iso(b)], label,
        due: withDue ? iso(new Date(b.getFullYear(), b.getMonth() + 1, 25)) : '',
    });
    switch (p) {
        case 'month': return out(new Date(y, m, 1), new Date(y, m + 1, 0), `${LUNI[m]} ${y}`);
        case 'prev': { const d = new Date(y, m - 1, 1); return out(d, new Date(y, m, 0), `${LUNI[d.getMonth()]} ${d.getFullYear()}`); }
        case 'quarter': return out(new Date(y, q, 1), new Date(y, q + 3, 0), `Trimestrul ${q / 3 + 1} · ${y}`);
        case 'prevq': { const d = new Date(y, q - 3, 1); return out(d, new Date(y, q, 0), `Trimestrul ${d.getMonth() / 3 + 1} · ${d.getFullYear()}`); }
        case 'year': return out(new Date(y, 0, 1), new Date(y, 11, 31), `Anul ${y}`, false);
        case 'prevy': return out(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31), `Anul ${y - 1}`, false);
        default: {
            const a = from || '0000-01-01', b = to || '9999-12-31';
            return { range: [a, b], label: from || to ? `${roIso(from) || '…'} – ${roIso(to) || '…'}` : 'Tot', due: '' };
        }
    }
}

// ---------------------------------------------------------------------------
// Calculul (pur, fără DOM în afară de DOMParser pentru curs)
// ---------------------------------------------------------------------------

/** Cursul RON al facturii: 1 pentru RON; TaxTotal RON / TaxTotal în monedă; null = fără curs. */
export function ronRate(inv) {
    const cur = inv.currency || 'RON';
    if (cur === 'RON') return new Big(1);
    let doc;
    try { doc = new DOMParser().parseFromString(inv.xml || '', 'application/xml'); } catch (_) { return null; }
    let mine = null, ron = null;
    for (const tt of doc.documentElement?.children || []) {
        if (tt.localName !== 'TaxTotal') continue;
        const a = [...tt.children].find(c => c.localName === 'TaxAmount');
        if (!a) continue;
        const c = a.getAttribute('currencyID');
        if (c === 'RON') ron = big(a.textContent);
        else if (c === cur) mine = big(a.textContent);
    }
    if (!mine || !ron || mine.eq(0)) return null;
    return ron.div(mine);
}

/** Notă de credit / storno cu sume pozitive (forma UBL 381) → cu minus; cele cu minus rămân așa. */
const signed = (inv, v) => (isStorno(inv) && v.gt(0) ? v.times(-1) : v);
const rateKey = (r) => big(r).toString();

/** Bază și TVA în RON, pe cote, pentru o factură (null = valută fără curs). */
function inRon(inv) {
    const r = ronRate(inv);
    if (!r) return null;
    const conv = (v) => signed(inv, big(v)).times(r).round(2);
    const rates = (inv.vatByRate || []).map(s => ({ rate: rateKey(s.rate), base: conv(s.base), vat: conv(s.vat) }));
    const net = conv(inv.totals?.net);
    const vat = rates.reduce((a, s) => a.plus(s.vat), new Big(0));
    return { r, net, vat, total: net.plus(vat), rates };
}

const add = (map, k, init) => { if (!map.has(k)) map.set(k, init()); return map.get(k); };

/**
 * Raportul pe perioada `range`: { out, in, months, rates, top, noRate }.
 * out: { n, net, vat, total, paid, sold }; in: { n, net, vat }; rates: [{ rate, outBase, outVat, inBase, inVat }].
 */
export function computeReport(invoices, received, payments, range) {
    const inRange = (i) => !!i.issueDate && i.issueDate >= range[0] && i.issueDate <= range[1];
    const Z = () => new Big(0);
    const states = payStates(invoices, payments);
    const out = { n: 0, net: Z(), vat: Z(), total: Z(), paid: Z(), sold: Z() };
    const inn = { n: 0, net: Z(), vat: Z() };
    const months = new Map(), rates = new Map(), clients = new Map();
    const noRate = [];
    for (const inv of invoices.filter(inRange)) {
        const v = inRon(inv);
        if (!v) { noRate.push(inv); continue; }
        const st = states.get(inv.id) || {};
        const paid = (st.paid || Z()).times(v.r).round(2);
        const sold = st.sold ? st.sold.times(v.r).round(2) : Z();
        out.n++; out.net = out.net.plus(v.net); out.vat = out.vat.plus(v.vat); out.total = out.total.plus(v.total);
        out.paid = out.paid.plus(paid); out.sold = out.sold.plus(sold);
        const mo = add(months, inv.issueDate.slice(0, 7), () => ({ n: 0, net: Z(), vat: Z(), total: Z(), paid: Z() }));
        mo.n++; mo.net = mo.net.plus(v.net); mo.vat = mo.vat.plus(v.vat); mo.total = mo.total.plus(v.total); mo.paid = mo.paid.plus(paid);
        for (const s of v.rates) {
            const x = add(rates, s.rate, () => ({ outBase: Z(), outVat: Z(), inBase: Z(), inVat: Z() }));
            x.outBase = x.outBase.plus(s.base); x.outVat = x.outVat.plus(s.vat);
        }
        const c = add(clients, inv.customerKey || inv.customerName || '—', () => ({ name: inv.customerName || '—', cui: inv.customerCui || '', n: 0, total: Z() }));
        c.n++; c.total = c.total.plus(v.total);
    }
    for (const inv of received.filter(inRange)) {
        const v = inRon(inv);
        if (!v) { noRate.push(inv); continue; }
        inn.n++; inn.net = inn.net.plus(v.net); inn.vat = inn.vat.plus(v.vat);
        for (const s of v.rates) {
            const x = add(rates, s.rate, () => ({ outBase: Z(), outVat: Z(), inBase: Z(), inVat: Z() }));
            x.inBase = x.inBase.plus(s.base); x.inVat = x.inVat.plus(s.vat);
        }
    }
    const sorted = [...clients.values()].sort((a, b) => b.total.cmp(a.total) || a.name.localeCompare(b.name, 'ro'));
    let top = sorted;
    if (sorted.length > TOP) {
        const rest = sorted.slice(TOP - 1);
        top = [...sorted.slice(0, TOP - 1), { name: `Alți ${rest.length} clienți`, cui: '', n: rest.reduce((a, c) => a + c.n, 0), total: rest.reduce((a, c) => a.plus(c.total), Z()), rest: true }];
    }
    return {
        out, in: inn, payable: out.vat.minus(inn.vat),
        months: [...months].sort((a, b) => a[0].localeCompare(b[0])).map(([k, m]) => ({ key: k, label: `${LUNI[Number(k.slice(5)) - 1]}${k.slice(0, 4) === range[0].slice(0, 4) && k.slice(0, 4) === range[1].slice(0, 4) ? '' : ' ' + k.slice(0, 4)}`, ...m })),
        rates: [...rates].sort((a, b) => big(b[0]).cmp(big(a[0]))).map(([rate, x]) => ({ rate, ...x })),
        top, noRate,
    };
}

// ---------------------------------------------------------------------------
// Afișare
// ---------------------------------------------------------------------------

const m2 = (v) => `<span class="mono">${format2(v)}</span>`;
let _last = null; // { rep, per } pentru tipărire

function period() {
    return reportPeriod(_root.querySelector('#rep-period').value, new Date(), _root.querySelector('#rep-from').value, _root.querySelector('#rep-to').value);
}

function card(id, label, value, sub, cls = '') {
    return `<div class="rep-card" id="${id}"><span class="rep-label">${label}</span><b class="rep-val mono${cls}">${format2(value)}</b><span class="rep-sub">${sub}</span></div>`;
}

function render(rep, per) {
    _last = { rep, per };
    _root.querySelector('#rep-range-wrap').hidden = _root.querySelector('#rep-period').value !== 'range';
    const rates = rep.rates.filter(r => !r.outVat.eq(0) || !r.outBase.eq(0));
    _root.querySelector('#rep-cards').innerHTML =
        card('rep-billed', 'Facturat', rep.out.total, `încasat ${m2(rep.out.paid)} · sold <span class="mono${rep.out.sold.gt(0) ? ' is-over' : ''}">${format2(rep.out.sold)}</span>`) +
        card('rep-vat-out', 'TVA colectată', rep.out.vat, rates.length ? rates.map(r => `${esc(r.rate)}% ${m2(r.outVat)}`).join(' · ') : facturi(rep.out.n)) +
        card('rep-vat-in', 'TVA deductibilă', rep.in.vat, `${facturi(rep.in.n)} primite`) +
        card('rep-vat-pay', 'TVA de plată', rep.payable, per.due ? `până la <span class="mono">${roIso(per.due)}</span>` : per.label, rep.payable.lt(0) ? ' is-neg' : '');
    const nr = _root.querySelector('#rep-norate');
    nr.hidden = !rep.noRate.length;
    nr.textContent = rep.noRate.length
        ? `${facturi(rep.noRate.length)} în valută fără curs, în afara totalurilor: ${rep.noRate.map(i => i.number).join(', ')}`
        : '';
    const months = _root.querySelector('#rep-months tbody');
    months.innerHTML = rep.months.length
        ? rep.months.map(m => `<tr><td>${esc(m.label)}<span class="rep-n mono"> · ${m.n}</span></td><td class="r mono rep-c-n">${m.n}</td><td class="r mono rep-c-base">${format2(m.net)}</td><td class="r mono">${format2(m.vat)}</td><td class="r mono">${format2(m.total)}</td></tr>`).join('') +
          `<tr class="rep-total"><td>Total<span class="rep-n mono"> · ${rep.out.n}</span></td><td class="r mono rep-c-n">${rep.out.n}</td><td class="r mono rep-c-base">${format2(rep.out.net)}</td><td class="r mono">${format2(rep.out.vat)}</td><td class="r mono">${format2(rep.out.total)}</td></tr>`
        : '<tr><td colspan="5" class="rep-empty">Nicio factură în perioadă</td></tr>';
    const max = rep.top.reduce((a, c) => (c.total.gt(a) ? c.total : a), new Big(0));
    _root.querySelector('#rep-top-list').innerHTML = rep.top.length
        ? rep.top.map(c => {
            const w = max.gt(0) && c.total.gt(0) ? Number(c.total.div(max).times(100).round(0).toString()) : 0;
            return `<li class="rep-top-row"><span class="rep-top-name">${esc(c.name)}</span><span class="mono">${format2(c.total)}</span><span class="rep-meter" aria-hidden="true"><span style="width:${w}%"></span></span></li>`;
        }).join('')
        : '<li class="rep-empty">Nicio factură în perioadă</li>';
}

export async function refreshReports() {
    if (!_root || _root.hidden) return;
    let inv = [], recv = [], pays = [];
    try { [inv, recv, pays] = await Promise.all([getAll('invoices'), getAll('received'), getAll('payments')]); }
    catch (e) { console.warn('[rapoarte]', e); }
    const per = period();
    render(computeReport(inv, recv, pays, per.range), per);
}

// ---------------------------------------------------------------------------
// Tipărește / PDF (A4, fereastră separată, ca fișa primitei)
// ---------------------------------------------------------------------------

export function printHtml(rep, per, firm, stamp) {
    const row = (l, v, b = false) => `<tr${b ? ' class="b"' : ''}><td>${l}</td><td class="r m">${format2(v)}</td></tr>`;
    const rates = rep.rates.map(r => `<tr><td class="m">${esc(r.rate)}%</td><td class="r m">${format2(r.outBase)}</td><td class="r m">${format2(r.outVat)}</td><td class="r m">${format2(r.inBase)}</td><td class="r m">${format2(r.inVat)}</td></tr>`).join('');
    const months = rep.months.map(m => `<tr><td>${esc(m.label)}</td><td class="r m">${m.n}</td><td class="r m">${format2(m.net)}</td><td class="r m">${format2(m.vat)}</td><td class="r m">${format2(m.total)}</td><td class="r m">${format2(m.paid)}</td></tr>`).join('');
    const top = rep.top.map(c => `<tr><td>${esc(c.name)}</td><td class="m">${esc(c.cui)}</td><td class="r m">${c.n}</td><td class="r m">${format2(c.total)}</td></tr>`).join('');
    const none = '<tr><td colspan="6">Nicio factură în perioadă</td></tr>';
    const dates = per.range[0] > '0000-01-01' && per.range[1] < '9999-12-31' ? ` · <span class="m">${roIso(per.range[0])}–${roIso(per.range[1])}</span>` : '';
    return `<!doctype html><html lang="ro"><head><meta charset="utf-8"><title>Raport ${esc(per.label)}</title><style>
@page{size:A4;margin:14mm}body{font:13px system-ui,sans-serif;color:#1c1917;margin:0}@media screen{body{margin:24px}}.m{font-family:ui-monospace,monospace;font-variant-numeric:tabular-nums}
header{display:flex;justify-content:space-between;border-bottom:2px solid #1c1917;padding-bottom:10px;margin-bottom:18px}header b{font-size:17px}
h2{font-size:13px;margin:18px 0 6px}table{width:100%;border-collapse:collapse}th{font-size:12px;color:#57534e;text-align:left;padding:5px 8px;border-bottom:1px solid #1c1917}
td{padding:5px 8px;border-bottom:1px solid #e7e5e4}.r{text-align:right}.b td{font-weight:700}footer{display:flex;justify-content:space-between;margin-top:24px;padding-top:6px;border-top:1px solid #e7e5e4;font-size:11px;color:#57534e}
</style></head><body>
<header><div><b>${esc(firm.name || '—')}</b><div class="m">${esc(firm.cui)}</div></div><div style="text-align:right"><b>Raport facturare</b><div>${esc(per.label)}${dates}</div></div></header>
<table class="rep-sum"><tbody>
${row(`Facturat (${facturi(rep.out.n)} emise)`, rep.out.total)}${row('Bază impozabilă', rep.out.net)}${row('TVA colectată', rep.out.vat)}
${row(`TVA deductibilă (${facturi(rep.in.n)} primite)`, rep.in.vat)}${row(`TVA de plată${per.due ? ', până la ' + roIso(per.due) : ''}`, rep.payable, true)}
${row('Încasat', rep.out.paid)}${row('Sold de încasat', rep.out.sold)}
</tbody></table>
${rep.noRate.length ? `<p>${facturi(rep.noRate.length)} în valută fără curs, în afara totalurilor: ${esc(rep.noRate.map(i => i.number).join(', '))}</p>` : ''}
<h2>TVA pe cote</h2><table><thead><tr><th>Cota</th><th class="r">Bază emise</th><th class="r">TVA colectată</th><th class="r">Bază primite</th><th class="r">TVA deductibilă</th></tr></thead><tbody>${rates || none}</tbody></table>
<h2>Pe luni (emise)</h2><table class="rep-months"><thead><tr><th>Luna</th><th class="r">Facturi</th><th class="r">Bază</th><th class="r">TVA</th><th class="r">Total</th><th class="r">Încasat</th></tr></thead><tbody>${months ? months + `<tr class="b"><td>Total</td><td class="r m">${rep.out.n}</td><td class="r m">${format2(rep.out.net)}</td><td class="r m">${format2(rep.out.vat)}</td><td class="r m">${format2(rep.out.total)}</td><td class="r m">${format2(rep.out.paid)}</td></tr>` : none}</tbody></table>
<h2>Top clienți</h2><table><thead><tr><th>Client</th><th>CUI</th><th class="r">Facturi</th><th class="r">Total</th></tr></thead><tbody>${top || none}</tbody></table>
<footer><span>Sume în RON; facturile în valută la cursul din factură.</span><span class="m">${esc(stamp)}</span></footer>
</body></html>`;
}

function firm() {
    try { const p = JSON.parse(localStorage.getItem('efactura.profil.v1') || 'null') || {}; return { name: p.supplierName || '', cui: p.supplierVAT || '' }; }
    catch (_) { return { name: '', cui: '' }; }
}

function printReport() {
    if (!_last) return;
    const w = window.open('', '_blank');
    if (!w) { window.showToast?.('Browserul a blocat fereastra de tipărire', 'error', 'Permiteți ferestrele pop-up pentru această pagină.'); return; }
    const ver = document.getElementById('app-version')?.textContent?.trim() || '';
    const now = new Date();
    w.document.open();
    w.document.write(printHtml(_last.rep, _last.per, firm(), `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} · Editor eFactura ${ver}`));
    w.document.close();
    w.focus();
    w.print();
}

/** Pe telefon: ⋯ cu „Tipărește / PDF”, de jos (aceleași clase ca meniul din Facturi). */
function openMore(btn) {
    closeMore();
    const m = document.createElement('div');
    m.id = 'rep-menu';
    m.className = 'list-menu';
    m.setAttribute('role', 'menu');
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.className = 'list-menu__item';
    b.id = 'rep-menu-print';
    b.textContent = 'Tipărește / PDF';
    b.onclick = () => { closeMore(); printReport(); };
    m.append(b);
    const bd = document.createElement('div');
    bd.id = 'rep-menu-backdrop';
    bd.className = 'list-menu-backdrop';
    bd.onclick = closeMore;
    document.body.append(bd, m);
    const r = btn.getBoundingClientRect();
    m.style.top = `${r.bottom + window.scrollY + 4}px`;
    m.style.left = `${Math.max(8, r.right + window.scrollX - m.offsetWidth)}px`;
    b.focus();
}
function closeMore() {
    document.getElementById('rep-menu')?.remove();
    document.getElementById('rep-menu-backdrop')?.remove();
}

// ---------------------------------------------------------------------------
// Construire
// ---------------------------------------------------------------------------

function build() {
    const now = new Date();
    const lbl = (p) => reportPeriod(p, now).label;
    const sec = document.createElement('section');
    sec.id = 'app-reports';
    sec.className = 'app-list app-reports';
    sec.hidden = true;
    sec.setAttribute('aria-labelledby', 'app-reports-title');
    sec.innerHTML = `
<h2 class="sr-only" id="app-reports-title">Rapoarte</h2>
<div class="list-bar rep-bar">
    <select id="rep-period" class="form-input" aria-label="Perioadă">
        <option value="month">${lbl('month')}</option>
        <option value="prev">${lbl('prev')}</option>
        <option value="quarter" selected>${lbl('quarter')}</option>
        <option value="prevq">${lbl('prevq')}</option>
        <option value="year">${lbl('year')}</option>
        <option value="prevy">${lbl('prevy')}</option>
        <option value="range">Interval…</option>
    </select>
    <span id="rep-range-wrap" class="list-range" hidden>
        <input type="date" id="rep-from" class="form-input" aria-label="De la">
        <input type="date" id="rep-to" class="form-input" aria-label="Până la">
    </span>
    <button type="button" class="button button-secondary button-small rep-print" id="btnRepPrint">Tipărește / PDF</button>
    <button type="button" class="list-more rep-more" id="btnRepMore" aria-label="Mai multe" aria-haspopup="menu">⋯</button>
</div>
<div class="rep-cards" id="rep-cards"></div>
<p class="rep-norate" id="rep-norate" hidden></p>
<div class="rep-grid">
    <table class="rep-months" id="rep-months">
        <thead><tr><th scope="col">Luna</th><th scope="col" class="r rep-c-n">Facturi</th><th scope="col" class="r rep-c-base">Bază</th><th scope="col" class="r">TVA</th><th scope="col" class="r">Total</th></tr></thead>
        <tbody></tbody>
    </table>
    <div class="rep-top">
        <h3 class="rep-top-title">Top clienți</h3>
        <ol class="rep-top-list" id="rep-top-list"></ol>
    </div>
</div>`;
    (document.getElementById('app-bands') || document.getElementById('app-crumb') || document.querySelector('.container > .header')).after(sec);
    sec.querySelector('#rep-period').addEventListener('change', refreshReports);
    ['#rep-from', '#rep-to'].forEach(s => sec.querySelector(s).addEventListener('input', refreshReports));
    sec.querySelector('#btnRepPrint').addEventListener('click', printReport);
    sec.querySelector('#btnRepMore').addEventListener('click', (e) => { e.stopPropagation(); openMore(e.currentTarget); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMore(); });
    return sec;
}

export function initReports() { _root = build(); }

export async function showReports() {
    _root.hidden = false;
    await refreshReports();
}

export function hideReports() {
    closeMore();
    if (_root) _root.hidden = true;
}
