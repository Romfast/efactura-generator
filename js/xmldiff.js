// Diferențe XML (A15): fișierul încărcat față de XML-ul pe care l-ar genera editorul acum, rând cu rând.
// Ambele trec prin formatXML (aceeași indentare), deci apar doar diferențele reale de conținut sau de scriere.

/** Diff pe rânduri: [{t:' '|'-'|'+', a, b, s}] (a/b = nr. rândului în original / acum, de la 1). */
export function diffLines(A, B) {
    let p = 0, sa = A.length, sb = B.length;
    while (p < sa && p < sb && A[p] === B[p]) p++;
    while (sa > p && sb > p && A[sa - 1] === B[sb - 1]) { sa--; sb--; }
    const a = A.slice(p, sa), b = B.slice(p, sb), n = a.length, m = b.length;
    const mid = [];
    // ponytail: LCS O(n·m) pe partea din mijloc; peste 4M celule (fișiere foarte diferite) totul șters + adăugat. Myers dacă e nevoie.
    if (n * m > 4e6) {
        a.forEach((s, i) => mid.push({ t: '-', a: p + i + 1, s }));
        b.forEach((s, j) => mid.push({ t: '+', b: p + j + 1, s }));
    } else {
        const L = new Uint32Array((n + 1) * (m + 1)), W = m + 1;
        for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
            L[i * W + j] = a[i] === b[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
        let i = 0, j = 0;
        while (i < n || j < m) {
            if (i < n && j < m && a[i] === b[j]) { mid.push({ t: ' ', a: p + i + 1, b: p + j + 1, s: a[i] }); i++; j++; }
            else if (j >= m || (i < n && L[(i + 1) * W + j] >= L[i * W + j + 1])) { mid.push({ t: '-', a: p + i + 1, s: a[i] }); i++; }
            else { mid.push({ t: '+', b: p + j + 1, s: b[j] }); j++; }
        }
    }
    const same = (s, k, d) => ({ t: ' ', a: k + 1, b: k + 1 + d, s });
    return [...A.slice(0, p).map((s, k) => same(s, k, 0)), ...mid, ...A.slice(sa).map((s, k) => same(s, sa + k, sb - sa))];
}

/** Blocuri de schimbări cu `ctx` rânduri de context în jur (Infinity = tot fișierul). */
export function hunks(ops, ctx = 1) {
    const keep = ops.map(() => false);
    ops.forEach((o, i) => { if (o.t !== ' ') for (let k = Math.max(0, i - ctx); k <= Math.min(ops.length - 1, i + ctx); k++) keep[k] = true; });
    const out = [];
    let cur = null;
    ops.forEach((o, i) => {
        if (!keep[i]) { cur = null; return; }
        if (!cur) out.push(cur = []);
        cur.push(o);
    });
    return out.filter(h => h.some(o => o.t !== ' '));
}

const LABEL = {
    ID: 'Numărul', IssueDate: 'Data emiterii', DueDate: 'Data scadenței', InvoiceTypeCode: 'Tipul facturii', Note: 'Note',
    DocumentCurrencyCode: 'Moneda', TaxCurrencyCode: 'Moneda TVA', BillingReference: 'Factura referită', InvoicePeriod: 'Perioada',
    AccountingSupplierParty: 'Furnizor', AccountingCustomerParty: 'Client', Delivery: 'Livrare', PaymentMeans: 'Plata',
    PaymentTerms: 'Termeni de plată', AllowanceCharge: 'Reduceri / taxe', TaxTotal: 'TVA', LegalMonetaryTotal: 'Totaluri',
    InvoiceLine: 'Articolul', CreditNoteLine: 'Articolul', CustomizationID: 'Versiunea CIUS',
};
const tagOf = (s) => /^\s*<\/?(?:\w+:)?(\w+)/.exec(s)?.[1];
const depth = (s) => /^ */.exec(s)[0].length;

/** Titlul blocului: elementul de pe primul nivel în care e prima schimbare (Articolul 2 · Produs Alfa). */
function hunkTitle(h, lines) {
    const first = h.find(o => o.t !== ' ');
    const at = (first.t === '+' ? first.b : first.a) - 1;
    let k = at;
    while (k > 0 && depth(lines[k]) > 2) k--;
    const tag = depth(lines[k]) <= 2 ? tagOf(lines[k]) : null;
    let label = LABEL[tag] || tag || '';
    if (/Line$/.test(tag || '')) {
        const body = lines.slice(k, k + 80).join('\n');
        const id = /<cbc:ID>([^<]*)</.exec(body)?.[1], name = /<cbc:Name>([^<]*)</.exec(body)?.[1];
        label = `Articolul ${id || ''}${name ? ' · ' + name : ''}`.trim();
    }
    const nums = h.filter(o => o.t !== ' ').map(o => o.t === '+' ? o.b : o.a);
    const lo = Math.min(...nums), hi = Math.max(...nums);
    return (lo === hi ? `Rândul ${lo}` : `Rândurile ${lo}–${hi}`) + (label ? ' · ' + label : '');
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Perechea − / + : partea diferită din mijloc îngroșată. */
function marked(x, y) {
    let p = 0, q = 0;
    while (p < x.length && p < y.length && x[p] === y[p]) p++;
    while (q < x.length - p && q < y.length - p && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
    const one = (s) => esc(s.slice(0, p)) + (s.length - q > p ? `<b>${esc(s.slice(p, s.length - q))}</b>` : '') + esc(s.slice(s.length - q));
    return [one(x), one(y)];
}

/** Într-un bloc: rândurile − și + vecine se împerechează (pentru îngroșare și pentru „Alături”). */
function rows(h) {
    const out = [];
    for (let i = 0; i < h.length;) {
        if (h[i].t === ' ') { out.push({ ctx: h[i] }); i++; continue; }
        const del = [], add = [];
        while (i < h.length && h[i].t === '-') del.push(h[i++]);
        while (i < h.length && h[i].t === '+') add.push(h[i++]);
        for (let k = 0; k < Math.max(del.length, add.length); k++) {
            const d = del[k], a = add[k];
            const [hd, ha] = d && a ? marked(d.s, a.s) : [d && esc(d.s), a && esc(a.s)];
            out.push({ del: d && { ...d, h: hd }, add: a && { ...a, h: ha } });
        }
    }
    return out;
}

function unified(hs, origLines, nowLines) {
    return hs.map(h => {
        const rs = rows(h);
        const line = (cls, a, b, sign, html) => `<div class="dx-l ${cls}"><span>${a ?? ''}</span><span>${b ?? ''}</span><span>${sign}</span><span>${html}</span></div>`;
        let html = '', i = 0;
        // ordinea: context, apoi toate −, apoi toate + ale grupului (ca în diff)
        while (i < rs.length) {
            if (rs[i].ctx) { const c = rs[i++].ctx; html += line('', c.a, c.b, ' ', esc(c.s)); continue; }
            const grp = [];
            while (i < rs.length && !rs[i].ctx) grp.push(rs[i++]);
            grp.filter(r => r.del).forEach(r => { html += line('del', r.del.a, '', '−', r.del.h); });
            grp.filter(r => r.add).forEach(r => { html += line('add', '', r.add.b, '+', r.add.h); });
        }
        return `<div class="dx-hunk">${esc(hunkTitle(h, h.find(o => o.t !== ' ').t === '+' ? nowLines : origLines))}</div>${html}`;
    }).join('');
}

function sideBySide(hs, origLines, nowLines, name) {
    let left = '', right = '';
    const cell = (cls, n, html) => `<div class="dx-l ${cls}"><span>${n ?? ''}</span><span>${html}</span></div>`;
    for (const h of hs) {
        left += `<div class="dx-hunk">${esc(hunkTitle(h, h.find(o => o.t !== ' ').t === '+' ? nowLines : origLines))}</div>`;
        right += '<div class="dx-hunk">&nbsp;</div>';
        for (const r of rows(h)) {
            if (r.ctx) { left += cell('', r.ctx.a, esc(r.ctx.s)); right += cell('', r.ctx.b, esc(r.ctx.s)); continue; }
            left += r.del ? cell('del', r.del.a, r.del.h) : cell('empty', '', ' ');
            right += r.add ? cell('add', r.add.b, r.add.h) : cell('empty', '', ' ');
        }
    }
    return `<div class="dx-sbs"><div class="col"><div class="ch">${esc(name)} (încărcat)</div>${left}</div><div class="col"><div class="ch">Acum (ce se generează la XML)</div>${right}</div></div>`;
}

const split = (s) => s.replace(/^﻿/, '').split(/\r?\n/);
let _mode = 'u';

/** Fereastra „Diferențe XML”. orig și now: texte deja formatate (formatXML). */
export function showXmlDiff({ name, number, orig, now }) {
    const A = split(orig), B = split(now);
    const ops = diffLines(A, B);
    const minus = ops.filter(o => o.t === '-').length, plus = ops.filter(o => o.t === '+').length;
    document.getElementById('modal-xmldiff')?.remove();
    const modal = document.createElement('div');
    modal.id = 'modal-xmldiff';
    modal.className = 'modal-overlay is-open';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'xmldiff-title');
    modal.innerHTML = `
<div class="dx">
    <div class="dx-head"><h2 id="xmldiff-title">Diferențe XML</h2><span class="sub">${esc(name)} → XML-ul de acum${number ? ` (${esc(number)})` : ''}</span>
        <span class="sum">${minus || plus ? `<span class="m">− ${minus} ${minus === 1 ? 'rând' : 'rânduri'}</span> · <span class="p">+ ${plus} ${plus === 1 ? 'rând' : 'rânduri'}</span>` : 'Fără diferențe'}</span></div>
    <div class="dx-body"></div>
    <div class="dx-foot">
        <span class="seg" role="group" aria-label="Afișare"><button type="button" data-mode="u">Unul sub altul</button><button type="button" data-mode="s">Alături</button></span>
        <label class="dx-all"><input type="checkbox" id="xmldiff-all"> Tot fișierul</label>
        <span class="sp"></span>
        <button type="button" class="button button-secondary" id="xmldiff-dl"${minus || plus ? '' : ' hidden'}>Descarcă diff</button>
        <button type="button" class="button" id="xmldiff-close">Închide</button>
    </div>
</div>`;
    document.body.appendChild(modal);
    const body = modal.querySelector('.dx-body');
    const render = () => {
        const hs = hunks(ops, modal.querySelector('#xmldiff-all').checked ? Infinity : 1);
        modal.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === _mode));
        body.innerHTML = !hs.length ? '<p class="dx-none">XML-ul generat acum e identic cu fișierul încărcat.</p>'
            : _mode === 's' && !matchMedia('(max-width: 720px)').matches ? sideBySide(hs, A, B, name) : unified(hs, A, B);
    };
    render();
    const close = () => { modal.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    modal.addEventListener('click', (e) => {
        if (e.target === modal || e.target.id === 'xmldiff-close') return close();
        const m = e.target.closest('[data-mode]');
        if (m) { _mode = m.dataset.mode; render(); }
        if (e.target.id === 'xmldiff-dl') {
            const text = `--- ${name}\n+++ ${number || 'acum'}.xml\n` + hunks(ops, 3).map(h =>
                `@@ ${hunkTitle(h, h.find(o => o.t !== ' ').t === '+' ? B : A)} @@\n` + h.map(o => (o.t === ' ' ? ' ' : o.t) + o.s).join('\n')).join('\n') + '\n';
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
            a.download = name.replace(/\.xml$/i, '') + '.diff';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }
    });
    modal.querySelector('#xmldiff-all').addEventListener('change', render);
    modal.querySelector('#xmldiff-close').focus();
}
