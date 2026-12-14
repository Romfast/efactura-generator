// Ergonomie mobilă (≤720px): bară jos, foaie de erori, „Mai multe”.
// Modulul doar comută clase/atribute; CSS-ul din main.css le folosește exclusiv sub @media (max-width:720px),
// deci pe desktop nu are niciun efect vizibil. Nu păstrează referințe la elemente (formularul se reconstruiește).
import { getRaw } from './numeric.js?v=0.9-beta-27';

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

// Apelat din _updateBRPanel() la fiecare reîmprospătare.
export function mobileRefresh(violations) {
    lastViolations = violations || [];
    refreshRare(lastViolations);
    refreshBar(lastViolations);
}

// Face vizibil un câmp ascuns (Livrare, „Mai multe”, linie) înainte de scroll/focus.
export function revealField(el) {
    if (!el) return;
    if (el.closest('#deliveryFields')) window.toggleDelivery(true);
    el.closest('.line-item, [data-m-sec]')?.classList.add('m-more-open');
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
