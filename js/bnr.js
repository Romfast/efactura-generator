// Curs BNR automat (docs/plan-curs-bnr.md, varianta A, decis 18.12.2026).
// Monedă Factură în valută → Monedă TVA RON (BR-RO-030) și cursul BNR publicat ÎNAINTE de Data Emiterii
// (art. 290 Cod fiscal), prin receiver.php?action=bnr. Rândul „BNR, 09.03.2026” de sub câmp spune că valoarea
// e din BNR; scrisă de mână (sau venită dintr-un XML), rămâne a omului. Fără receiver.php sau la eroare,
// câmpul rămâne cum e, fără mesaj.

const field = (n) => document.querySelector(`[name="${n}"]`);
let _seq = 0;
let _lastKey = ''; // data + moneda ultimei cereri: același 'change' repetat nu mai întreabă

/** Data Emiterii (zz.ll.aaaa) → aaaa-ll-zz, sau null. */
function issueIso() {
    const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec((field('issueDate')?.value || '').trim());
    return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Rândul „BNR, zz.ll.aaaa” sub câmpul de curs; fără dată îl scoate. */
function setNote(rate, iso) {
    const box = rate.closest('.form-group');
    box?.querySelector('.bnr-note')?.remove();
    if (!iso) { delete rate.dataset.bnr; return; }
    rate.dataset.bnr = iso;
    const p = document.createElement('p');
    p.className = 'bnr-note';
    p.textContent = `BNR, ${iso.split('-').reverse().join('.')}`;
    box?.append(p);
}

/** Cursul scris de om (sau din XML): rândul dispare și nu se mai schimbă singur. */
export function bnrMarkManual(rate) {
    if (!rate) return;
    rate.dataset.manual = '1';
    setNote(rate, null);
}

/**
 * Monedă Factură schimbată de om: valută → Monedă TVA RON; înapoi la RON → Monedă TVA se golește
 * dacă fusese pusă automat. Apelată înainte ca addExchangeRateField să arate / ascundă câmpul de curs.
 */
export function bnrCurrencyChanged() {
    const doc = (field('documentCurrencyCode')?.value || '').trim().toUpperCase();
    const tax = field('taxCurrencyCode');
    if (!tax) return;
    if (/^[A-Z]{3}$/.test(doc) && doc !== 'RON' && !tax.value.trim()) {
        tax.value = 'RON';
        tax.dataset.auto = '1';
    } else if (doc === 'RON' && tax.dataset.auto) {
        tax.value = '';
        delete tax.dataset.auto;
    }
}

/** Monedă TVA scrisă de om: nu se mai golește singură. */
export function bnrTaxCurrencyTyped() {
    delete field('taxCurrencyCode')?.dataset.auto;
}

/**
 * Cere cursul și îl pune în câmp. force: și peste unul scris de mână (moneda s-a schimbat, Factură Nouă);
 * altfel doar dacă nu e al omului (Data Emiterii schimbată). onFilled: recalculul de după completare.
 */
export async function bnrFill({ force = false, onFilled } = {}) {
    const rate = field('exchangeRate');
    const cur = (field('documentCurrencyCode')?.value || '').trim().toUpperCase();
    const date = issueIso();
    if (!rate || !date || !/^[A-Z]{3}$/.test(cur) || cur === 'RON'
        || (field('taxCurrencyCode')?.value || '').trim().toUpperCase() !== 'RON') return;
    if (rate.dataset.manual && !force) return;
    const key = `${date} ${cur}`;
    if (!force && key === _lastKey) return;
    _lastKey = key;
    if (force) {
        delete rate.dataset.manual;
        if (rate.dataset.bnr) { rate.value = ''; setNote(rate, null); } // cursul altei monede nu rămâne
    }
    const my = ++_seq;
    let j = null;
    try {
        const r = await fetch(`./receiver.php?action=bnr&data=${date}&moneda=${cur}`);
        if (r.ok) j = await r.json();
    } catch { /* fără receiver / fără internet: câmpul rămâne de completat de mână */ }
    // între timp: altă cerere, cursul scris de mână sau câmpul dispărut
    if (my !== _seq || rate.dataset.manual || !rate.isConnected) return;
    if (!j || typeof j.curs !== 'string' || !/^\d+(\.\d+)?$/.test(j.curs) || !/^\d{4}-\d{2}-\d{2}$/.test(j.data || '')) return;
    rate.value = j.curs; // type="number": textul BNR, exact
    setNote(rate, j.data);
    onFilled?.();
}
