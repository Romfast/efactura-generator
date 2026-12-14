// Ergonomie mobilă (≤720px): bară jos, foaie de erori, „Mai multe”.
// Modulul doar comută clase/atribute; CSS-ul din main.css le folosește exclusiv sub @media (max-width:720px),
// deci pe desktop nu are niciun efect vizibil. Nu păstrează referințe la elemente (formularul se reconstruiește).
import { getRaw, format2 } from './numeric.js?v=0.9-beta-28';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const isMobile = () => window.matchMedia('(max-width:720px)').matches;

let lastViolations = [];

// Câmpul are o valoare „reală” (altfel grupul rar rămâne ascuns în spatele lui „Mai multe”)?
function groupHasValue(group) {
    const el = $('input[name], select[name], textarea[name]', group);
    if (!el) return false;
    const name = el.name;
    if (name.startsWith('lineDiscount')) return !getRaw(el).eq(0);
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
        head.lastElementChild.textContent = `${getRaw(f('quantity')).toString()} ${um} × ${format2(getRaw(f('price')))} · ${vat}`;
        head.setAttribute('aria-expanded', line.classList.contains('m-line-open'));
        line.classList.toggle('m-err', bad.has(line));
    });
    // Defalcare TVA restrânsă: rezumat pe titlu
    const h = $('#vatBreakdown > h3');
    if (h) {
        h.dataset.mSummary = $$('#vatBreakdownRows .vat-row').map(r =>
            `${getRaw($('.vat-rate', r)).toString()}%: ${format2(getRaw($('.vat-base', r)))} → ${format2(getRaw($('.vat-amount', r)))}`).join(' · ') || '—';
        h.setAttribute('role', 'button');
        h.tabIndex = 0;
        h.setAttribute('aria-expanded', $('#vatBreakdown').classList.contains('m-open'));
    }
}

// Apelat din _updateBRPanel() la fiecare reîmprospătare.
export function mobileRefresh(violations) {
    lastViolations = violations || [];
    refreshRare(lastViolations);
    refreshLines(lastViolations);
    refreshBar(lastViolations);
}

// O singură linie deschisă o dată.
export function mobileOpenLine(line, open = true) {
    $$('.line-item.m-line-open').forEach(l => { if (l !== line) l.classList.remove('m-line-open'); });
    line.classList.toggle('m-line-open', open);
    $('.m-line-head', line)?.setAttribute('aria-expanded', open);
}

// Face vizibil un câmp ascuns (Livrare, „Mai multe”, linie) înainte de scroll/focus.
export function revealField(el) {
    if (!el) return;
    if (el.closest('#deliveryFields')) window.toggleDelivery(true);
    if (el.closest('.m-rare, .m-ref')) el.closest('.line-item, [data-m-sec]')?.classList.add('m-more-open');
    const line = el.closest('.line-item');
    if (line) mobileOpenLine(line);
    if (el.closest('#vatBreakdownRows')) $('#vatBreakdown').classList.add('m-open');
    // foaia de erori se închide ca să nu acopere câmpul
    const panel = $('#br-panel');
    if (isMobile() && panel?.classList.contains('is-expanded')) $('#br-panel-header').click();
}

document.addEventListener('click', (e) => {
    const more = e.target.closest('[data-m-more]');
    if (more) {
        const open = more.closest('[data-m-sec]').classList.toggle('m-more-open');
        more.textContent = open ? 'Mai puține' : 'Mai multe';
        return;
    }
    const head = e.target.closest('.m-line-head');
    if (head) {
        const line = head.closest('.line-item');
        mobileOpenLine(line, !line.classList.contains('m-line-open'));
        return;
    }
    const vh = e.target.closest('#vatBreakdown > h3');
    if (vh && !e.target.closest('button')) {
        vh.setAttribute('aria-expanded', $('#vatBreakdown').classList.toggle('m-open'));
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
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('#vatBreakdown > h3')) { e.preventDefault(); e.target.click(); }
});
