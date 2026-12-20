// Ergonomie: bară jos, foaie de erori, „Mai multe” (mobil ≤720px), plus comun cu desktopul:
// lista TVA combinată (tip + cotă) a articolului și secțiunile opționale goale afișate ca cipuri.
// Modulul doar comută clase/atribute; nu păstrează referințe la elemente (formularul se reconstruiește).
import { getRaw, setRaw, format2, formatDp, DP_RATE } from './numeric.js?v=0.9-beta-70';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const isMobile = () => window.matchMedia('(max-width:720px)').matches;

let lastViolations = [];

// Câmpul are o valoare „reală” (altfel grupul rar rămâne ascuns în spatele lui „Mai multe”)?
function groupHasValue(group) {
    const el = $('input[name], select[name], textarea[name]', group);
    if (!el) return false;
    const name = el.name;
    if (name.startsWith('lineDiscount') || name.startsWith('chargeBaseAmount')) return !getRaw(el).eq(0);
    if (name === 'invoiceTypeCode') return el.value !== '380'; // 380 = implicit, stă după „Mai multe”
    if (name.startsWith('discountReasonCode')) {
        const d = group.closest('.line-item')?.querySelector('[name^="lineDiscount"]');
        return !!d && !getRaw(d).eq(0);
    }
    return el.value.trim() !== '';
}

function refreshRare(violations) {
    const bad = new Set();
    violations.forEach(v => {
        const t = v.fieldRef && $(v.fieldRef);
        const g = t && t.closest('.form-group');
        if (g) bad.add(g);
    });
    const type = $('[name="invoiceTypeCode"]')?.value;
    $$('.m-rare, .m-ref').forEach(g => {
        if (g.contains(document.activeElement)) return; // nu ascunde câmpul în care se scrie
        const invalid = bad.has(g) || !!$('.invalid, [aria-invalid="true"]', g);
        const refType = g.classList.contains('m-ref') && (type === '381' || type === '384');
        g.classList.toggle('m-has', groupHasValue(g) || invalid || refType);
    });
}

function refreshBar(violations) {
    const crit = violations.filter(v => v.severity === 'fatal' || v.severity === 'error').length;
    const warn = violations.length - crit;
    const total = $('#total')?.textContent.trim() || '0,00';
    const cur = $('[name="documentCurrencyCode"]')?.value.trim();
    const t = $('.m-bar-total');
    if (t) t.textContent = cur ? `${total} ${cur}` : total;
    const b = $('.m-bar-err');
    if (!b) return;
    b.textContent = crit ? `${crit} ${crit === 1 ? 'eroare' : 'erori'}` : warn ? `${warn} avertismente` : '✓ fără erori';
    b.classList.toggle('is-bad', crit > 0);
    b.classList.toggle('is-warn', !crit && warn > 0);
    b.disabled = !violations.length;
}

// Rezumat pe o linie al fiecărui articol (capul liniei compacte) + marcaj de eroare.
function refreshLines(violations) {
    const bad = new Set();
    violations.forEach(v => { const l = v.fieldRef && $(v.fieldRef)?.closest('.line-item'); if (l) bad.add(l); });
    $$('.line-item').forEach(line => {
        const f = (p) => $(`[name^="${p}"]`, line);
        const head = $('.m-line-head', line);
        if (!head) return;
        if (!head.firstElementChild) head.innerHTML = '<span class="m-line-title"></span><span class="m-line-sub mono"></span>';
        const um = (f('unit')?.selectedOptions[0]?.textContent || '').replace(/\s*\(.*$/, '');
        const vt = f('vatType')?.value;
        const vat = vt && vt !== 'S' ? `TVA ${vt}` : `TVA ${getRaw(f('vatRate')).toString()}%`;
        head.firstElementChild.textContent = f('description')?.value.trim() || 'Articol nou';
        head.lastElementChild.textContent = `${formatDp(getRaw(f('quantity')), [0, 3])} ${um} × ${format2(getRaw(f('price')))}${document.body.classList.contains('incl-vat') ? ' cu TVA' : ''} · ${vat}`;
        head.setAttribute('aria-expanded', line.classList.contains('m-line-open'));
        line.classList.toggle('m-err', bad.has(line));
    });
    // Defalcare TVA restrânsă: se vede doar „Total TVA”; eticheta lui (și titlul, când e deschisă) o extinde/restrânge
    const open = !!$('#vatBreakdown')?.classList.contains('m-open');
    const lbl = $('#vatBreakdown .vat-total-group > .total-row > span:first-child');
    lbl?.classList.add('vat-toggle');
    [$('#vatBreakdown > h3'), lbl].forEach(el => {
        if (el) { el.setAttribute('role', 'button'); el.tabIndex = 0; el.setAttribute('aria-expanded', open); }
    });
}

// --- Acordeon: titlul fiecărei secțiuni arată un rezumat + starea (✓ / N erori) ---
const val = (n) => $(`[name="${n}"]`)?.value.trim() || '';
const dot = (a) => a.filter(Boolean).join(' · ');
const city = (p) => { const m = /^SECTOR(\d)$/i.exec(val(p + 'City')); return m ? `București S${m[1]}` : val(p + 'City'); };
const party = (p) => () => dot([val(p + 'Name'), val(p + 'VAT'), city(p)]);
const SUMMARY = {
    doc: () => {
        const i = val('issueDate'), d = val('dueDate');
        const dates = i && d ? `${i.slice(6) === d.slice(6) ? i.slice(0, 5) : i} → ${d}` : i || d;
        return dot([val('invoiceNumber'), val('invoiceTypeCode'), dates, val('documentCurrencyCode')]);
    },
    supplier: party('supplier'),
    customer: party('customer'),
    payment: () => {
        const rows = $$('.payment-means-row');
        if (!rows.length) return '';
        const iban = $('[name^="paymentMeansIBAN"]', rows[0])?.value.trim();
        return dot([$('[name^="paymentMeansCode"]', rows[0])?.value, iban && '••••' + iban.slice(-4), rows.length > 1 && `+${rows.length - 1}`]);
    },
    lines: () => {
        const n = $$('.line-item').length;
        return n ? `${n} ${n === 1 ? 'articol' : 'articole'} · ${$('#subtotal')?.textContent.trim()}` : '';
    },
    charges: () => {
        const n = $$('.allowance-charge').length;
        const t = (id) => { const x = $(id)?.textContent.trim() || ''; return /^[-0.,\s]*$/.test(x) ? '' : x; };
        return n ? dot([n, t('#totalAllowances') && '−' + t('#totalAllowances'), t('#totalCharges') && '+' + t('#totalCharges')]) : '';
    },
    note: () => { const t = val('invoiceNote'); return t.length > 40 ? t.slice(0, 40) + '…' : t; },
    delivery: () => dot([val('deliveryDate'), val('deliveryCity')]),
};

// erori critice (fatal + error) pe secțiune
function critBySection(violations) {
    const m = new Map();
    violations.forEach(v => {
        if (v.severity !== 'fatal' && v.severity !== 'error') return;
        const sec = v.fieldRef && $(v.fieldRef)?.closest('[data-m-sec]');
        if (sec) m.set(sec, (m.get(sec) || 0) + 1);
    });
    return m;
}

const isCrit = (v) => v.severity === 'fatal' || v.severity === 'error';

// Lista problemelor secțiunii, sub titlu: ce anume e greșit și dacă e obligatoriu. Tap → câmpul.
function refreshSecErrors(sec, t, violations) {
    const own = violations.filter(v => v.fieldRef && $(v.fieldRef)?.closest('[data-m-sec]') === sec)
        .sort((a, b) => isCrit(b) - isCrit(a));
    let box = $(':scope > .m-sec-errs', sec);
    if (!own.length) { box?.remove(); return; }
    if (!box) { box = document.createElement('div'); box.className = 'm-sec-errs'; t.after(box); }
    box.replaceChildren(...own.map(v => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'm-sec-err' + (isCrit(v) ? ' is-crit' : '');
        b.dataset.fieldRef = v.fieldRef;
        const tag = document.createElement('span');
        tag.className = 'm-sec-err-tag';
        tag.textContent = isCrit(v) ? 'Obligatoriu' : 'Recomandat';
        const msg = document.createElement('span');
        msg.textContent = v.message;
        b.append(tag, msg);
        return b;
    }));
}

function refreshSections(violations) {
    const crit = critBySection(violations);
    $$('[data-m-sec]').forEach(sec => {
        const t = $(':scope > .section-title', sec);
        if (!t) return;
        refreshSecErrors(sec, t, violations);
        const sum = SUMMARY[sec.dataset.mSec]?.() || '';
        const n = crit.get(sec) || 0;
        t.dataset.mSummary = sum || '—';
        t.dataset.mStatus = n ? String(n) : sum ? 'ok' : '';
        // buton accesibil doar pe mobil și doar cât e închisă (deschisă, titlul conține butoane proprii)
        const btn = isMobile() && !sec.classList.contains('m-open');
        if (btn) { t.setAttribute('role', 'button'); t.setAttribute('aria-expanded', 'false'); t.tabIndex = 0; }
        else { t.removeAttribute('role'); t.removeAttribute('aria-expanded'); t.removeAttribute('tabindex'); }
    });
}

function openSection(sec) {
    $$('[data-m-sec].m-open').forEach(s => { if (s !== sec) s.classList.remove('m-open'); });
    sec?.classList.add('m-open');
}

// --- Pași (factură nouă pe mobil): 1 Document, 2 Furnizor(+Plată), 3 Client, 4 Articole(+Reduceri), 5 Verificare (acordeon) ---
const STEPS = ['Document', 'Furnizor', 'Client', 'Articole', 'Verificare'];
const curStep = () => +document.body.dataset.mStep || 0;

function setStep(n) {
    const b = document.body;
    b.classList.add('m-wiz');
    b.classList.toggle('m-acc', n === 5);
    b.dataset.mStep = n;
    if (n === 5) openSection(null);
    const next = $('.m-bar-next');
    if (next) {
        next.dataset.label = n < 5 ? `Continuă: ${STEPS[n]}` : '';
        next.setAttribute('aria-label', next.dataset.label || 'Continuă');
    }
    mobileRefresh(lastViolations);
    window.scrollTo(0, 0);
}

// Apelat după crearea unei facturi noi; doar pe mobil.
export function mobileStartWizard() {
    if (isMobile()) setStep(1);
}

function refreshSteps(violations) {
    if (!document.body.classList.contains('m-wiz')) return;
    const per = {};
    critBySection(violations).forEach((n, sec) => { const k = sec.dataset.mStep || 5; per[k] = (per[k] || 0) + n; });
    $$('[data-m-goto]').forEach(btn => {
        const k = btn.dataset.mGoto;
        if (per[k]) btn.dataset.mCount = per[k]; else delete btn.dataset.mCount;
        if (+k === curStep()) btn.setAttribute('aria-current', 'step'); else btn.removeAttribute('aria-current');
    });
}

// După orice încărcare de XML: pașii, pe Verificare (acordeon), cu prima secțiune cu erori deschisă (altfel totul închis).
export function mobileAfterLoad() {
    if (isMobile()) setStep(5);
    else {
        document.body.classList.remove('m-wiz');
        delete document.body.dataset.mStep;
        document.body.classList.add('m-acc');
    }
    const crit = critBySection(lastViolations);
    openSection($$('[data-m-sec]').find(s => crit.has(s)));
    mobileRefresh(lastViolations);
}

// --- TVA pe articol: o singură listă (tip + cotă). Sursa rămâne vatType{i} + vatRate{i} (ascunse). ---
const VAT_SPECIAL = [['Z', 'Cotă 0%'], ['AE', 'Taxare inversă'], ['K', 'Livrare intracomunitară'],
    ['G', 'Export'], ['E', 'Neimpozabil / scutit'], ['O', 'Neplătitor TVA']];
const extraRates = new Set(); // cote scrise cu „Altă cotă…” (rămân în listă cât e pagina deschisă)
const rateKey = (r) => r.toString();
const comboValue = (type, rate) => type === 'S' ? `S:${rateKey(rate)}` : type;

function syncVatCombos() {
    const lines = $$('.line-item');
    const rates = new Map([['21', 21], ['11', 11]]);
    lines.forEach(l => {
        if ($('[name^="vatType"]', l)?.value === 'S') { const r = getRaw($('[name^="vatRate"]', l)); rates.set(rateKey(r), r); }
    });
    extraRates.forEach(r => rates.set(r, r));
    const sorted = [...rates.keys()].sort((a, b) => b - a);
    const opts = [...sorted.map(r => [`S:${r}`, `${r.replace('.', ',')}%`]), ...VAT_SPECIAL, ['custom', 'Altă cotă…']];
    const sig = opts.map(o => o[0]).join('|');
    lines.forEach(l => {
        const sel = $('.vat-combo', l);
        if (!sel || document.activeElement === sel) return;
        if (sel.dataset.sig !== sig) {
            sel.replaceChildren(...opts.map(([v, t]) => new Option(t, v)));
            sel.dataset.sig = sig;
        }
        sel.value = comboValue($('[name^="vatType"]', l).value, getRaw($('[name^="vatRate"]', l)));
    });
}

function applyVat(line, type, rate) {
    const idx = line.dataset.index;
    $(`[name="vatType${idx}"]`).value = type;
    window.handleVatTypeChange(idx); // pune 21 pentru S, 0 altfel, și recalculează
    if (type === 'S' && rate !== undefined && rateKey(rate) !== '21') {
        setRaw($(`[name="vatRate${idx}"]`), rate, DP_RATE);
        window.updateTotals();
    }
    syncVatCombos();
}

document.addEventListener('change', (e) => {
    const sel = e.target.closest('.vat-combo');
    if (sel) {
        const line = sel.closest('.line-item');
        const custom = $('.vat-custom', line);
        if (sel.value === 'custom') { custom.hidden = false; custom.value = ''; custom.focus(); return; }
        custom.hidden = true;
        const [type, rate] = sel.value.split(':');
        applyVat(line, type, rate);
        return;
    }
    const inp = e.target.closest('.vat-custom');
    if (inp) {
        const r = Number(inp.value.replace(',', '.').trim());
        if (!inp.value.trim() || !isFinite(r) || r < 0 || r >= 100) { inp.setCustomValidity('Cotă între 0 și 99'); inp.reportValidity(); return; }
        inp.setCustomValidity('');
        inp.hidden = true;
        extraRates.add(rateKey(r));
        applyVat(inp.closest('.line-item'), 'S', String(r));
    }
});

// --- Desktop: secțiunile opționale goale (Text adițional, Livrare, Plată, Reduceri) stau ca cipuri pe un rând ---
function refreshOptional() {
    $$('.opt-sections > [data-m-sec]').forEach(sec => {
        const k = sec.dataset.mSec;
        const empty = k === 'note' ? !val('invoiceNote')
            : k === 'delivery' ? $('#deliveryFields')?.style.display === 'none'
            : k === 'payment' ? !$('.payment-means-row', sec)
            : !$('.allowance-charge', sec);
        const keep = sec.classList.contains('d-open') || sec.contains(document.activeElement);
        sec.classList.toggle('d-chip', empty && !keep);
    });
    const noCharges = !$('.allowance-charge');
    ['#subtotal', '#totalAllowances', '#totalCharges'].forEach(id => $(id)?.closest('.total-row')?.classList.toggle('d-zero', noCharges));
}

// Apelat din _updateBRPanel() la fiecare reîmprospătare.
export function mobileRefresh(violations) {
    lastViolations = violations || [];
    syncVatCombos();
    refreshOptional();
    refreshRare(lastViolations);
    refreshLines(lastViolations);
    refreshSections(lastViolations);
    refreshSteps(lastViolations);
    refreshBar(lastViolations);
}

// O singură linie deschisă o dată.
export function mobileOpenLine(line, open = true) {
    $$('.line-item.m-line-open').forEach(l => { if (l !== line) l.classList.remove('m-line-open'); });
    line.classList.toggle('m-line-open', open);
    $('.m-line-head', line)?.setAttribute('aria-expanded', open);
}

// Face vizibil un câmp ascuns (Livrare, „Mai multe”, linie) înainte de scroll/focus.
// Întoarce câmpul care trebuie focalizat (tipul/cota TVA ascunse → lista TVA a liniei).
export function revealField(el) {
    if (!el) return el;
    if (el.closest('.l-vat-src')) el = $('.vat-combo', el.closest('.line-item')) || el;
    el.closest('.opt-sections > [data-m-sec]')?.classList.add('d-open');
    if (el.closest('#deliveryFields')) window.toggleDelivery(true);
    if (el.closest('.m-rare, .m-ref')) el.closest('.line-item, [data-m-sec]')?.classList.add('m-more-open');
    const sec = el.closest('[data-m-sec]');
    // în pași: câmpul poate fi pe alt pas (Livrare și Text adițional sunt doar la Verificare)
    if (document.body.classList.contains('m-wiz') && isMobile()) {
        const st = +sec?.dataset.mStep || 5;
        if (st !== curStep()) setStep(st);
    }
    openSection(sec);
    const line = el.closest('.line-item');
    if (line) mobileOpenLine(line);
    if (el.closest('#vatBreakdownRows')) $('#vatBreakdown').classList.add('m-open');
    // foaia de erori se închide ca să nu acopere câmpul
    const panel = $('#br-panel');
    if (isMobile() && panel?.classList.contains('is-expanded')) $('#br-panel-header').click();
    refreshOptional();
    return el;
}

document.addEventListener('click', (e) => {
    setTimeout(refreshOptional); // butoanele din secțiuni (Afișează, + Adaugă) schimbă conținutul
    const err = e.target.closest('.m-sec-err');
    if (err) {
        const ref = $(err.dataset.fieldRef);
        if (!ref) return;
        const target = revealField(ref);
        target.scrollIntoView({ block: 'center' });
        target.classList.remove('br-field-highlight');
        void target.offsetWidth;
        target.classList.add('br-field-highlight');
        setTimeout(() => target.classList.remove('br-field-highlight'), 2100);
        target.focus?.();
        return;
    }
    const more = e.target.closest('[data-m-more]');
    if (more) {
        const sec = more.closest('[data-m-sec]');
        const open = sec.classList.toggle('m-more-open');
        $$('[data-m-more]', sec).forEach(b => { if (b.closest('[data-m-sec]') === sec) b.textContent = open ? 'Mai puține' : 'Mai multe'; });
        return;
    }
    const add = e.target.closest('[data-d-open]');
    if (add) {
        const sec = add.closest('[data-m-sec]');
        sec.classList.add('d-open');
        refreshOptional();
        $('textarea, input', sec)?.focus();
        return;
    }
    const go = e.target.closest('[data-m-goto]');
    if (go) { setStep(+go.dataset.mGoto); return; }
    if (e.target.closest('.m-bar-back')) { setStep(Math.max(1, curStep() - 1)); return; }
    if (e.target.closest('.m-bar-next')) { setStep(Math.min(5, curStep() + 1)); return; }
    const title = e.target.closest('[data-m-sec] > .section-title');
    if (title && !e.target.closest('button, label') && document.body.classList.contains('m-acc')) {
        const sec = title.parentElement;
        openSection(sec.classList.contains('m-open') ? null : sec);
        mobileRefresh(lastViolations);
        return;
    }
    const head = e.target.closest('.m-line-head');
    if (head) {
        const line = head.closest('.line-item');
        mobileOpenLine(line, !line.classList.contains('m-line-open'));
        return;
    }
    const vh = e.target.closest('#vatBreakdown > h3, #vatBreakdown .vat-toggle');
    if (vh && !e.target.closest('button')) {
        const open = $('#vatBreakdown').classList.toggle('m-open');
        $$('#vatBreakdown > h3, #vatBreakdown .vat-toggle').forEach(el => el.setAttribute('aria-expanded', open));
        return;
    }
    if (e.target.closest('.m-bar-err')) {
        const panel = $('#br-panel');
        if (panel && !panel.classList.contains('is-expanded')) $('#br-panel-header').click();
    }
});

// Editările de text (descriere, UM) nu trec prin updateTotals: reîmprospătăm, max o dată pe cadru.
let raf = 0;
document.addEventListener('input', (e) => {
    if (!e.target.closest('#invoiceForm') || raf) return;
    raf = requestAnimationFrame(() => { raf = 0; mobileRefresh(lastViolations); });
});
document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('#vatBreakdown > h3, #vatBreakdown .vat-toggle, [data-m-sec] > .section-title')) { e.preventDefault(); e.target.click(); }
});

// Bara de jos pe Verificare: iconițele trimit clicul la butoanele din card (același meniu, aceleași acțiuni).
// Pe buton, nu pe document: meniul Tipărește se închide la orice clic din afara lui.
$$('[data-m-proxy]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById(b.dataset.mProxy)?.click();
}));

// Android închide tastatura (⌄) fără blur: câmpul rămâne în focus și CSS-ul ar ține bara ascunsă.
// Tastatura deschisă = fereastra vizibilă mai scundă cu peste 150px decât cea mai înaltă văzută (la aceeași lățime).
const vv = window.visualViewport;
if (vv) {
    let maxH = vv.height, w = vv.width;
    vv.addEventListener('resize', () => {
        if (vv.width !== w) { w = vv.width; maxH = vv.height; } // rotire
        maxH = Math.max(maxH, vv.height);
        document.body.classList.toggle('m-kbd-off', vv.height > maxH - 150);
    });
}

// La pornire pe mobil: pașii, de la Document (o factură încărcată trece apoi pe Verificare prin mobileAfterLoad).
// Pe desktop: acordeonul, fără efect vizual.
if (isMobile()) setStep(1);
else { document.body.classList.add('m-acc'); $('[data-m-sec="doc"]')?.classList.add('m-open'); }
