// Articole (20.12.2026): câmpurile numerice selectează textul la focus; Cantitate / Preț / Discount au ▲▼ și ↑↓ (pas 1, Shift = 10).
import { getRaw } from './numeric.js?v=0.9-beta-70';

const NUM = '#lineItems input.num';
const STEP = '#lineItems input[name^="quantity"], #lineItems input[name^="price"], #lineItems input[name^="lineDiscount"]';

function step(input, dir, big = false) {
    if (input.disabled || input.readOnly) return;
    let v = getRaw(input).plus(dir * (big ? 10 : 1));
    if (v.lt(0) && !input.name.startsWith('quantity')) v = v.times(0); // prețul și discountul nu scad sub 0; cantitatea da (storno)
    input.value = v.toString().replace('.', ',');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true })); // reformatare (wireDatasetRaw) + totaluri
}

// Selectează tot la focus; mouseup-ul clicului care a dat focusul ar deselecta, deci se oprește o dată.
let justFocused = null;
document.addEventListener('focusin', e => {
    if (!e.target.matches?.(NUM)) return;
    e.target.select();
    justFocused = e.target;
});
document.addEventListener('mouseup', e => {
    if (justFocused && e.target === justFocused) e.preventDefault();
    justFocused = null;
}, true);

document.addEventListener('keydown', e => {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !e.target.matches?.(STEP)) return;
    e.preventDefault();
    step(e.target, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey);
    e.target.select();
});

// ▲▼: nu iau focusul (câmpul rămâne în editare, fără blur intermediar)
document.addEventListener('pointerdown', e => { if (e.target.closest('.num-step button')) e.preventDefault(); });
document.addEventListener('click', e => {
    const b = e.target.closest('.num-step button');
    if (!b) return;
    step(b.closest('.num-wrap').querySelector('input'), Number(b.dataset.step));
});
