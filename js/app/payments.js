// js/app/payments.js — E4: starea SPV și încasările unei facturi (docs/plan-aplicatie-portabila.md § E4).
// Soldul, scadența și „restantă” se calculează la afișare; în memorie se scriu doar `invoices.anaf` și `payments`.
// Sumele doar cu Big; o încasare = { id, invoiceId, date: yyyy-mm-dd, amount: „123.45”, method: '', doc: '' }.

import { tx, req, getAll, uuid, broadcast, tomb } from './db.js?v=0.9-beta-76';
import { esc } from './ui.js?v=0.9-beta-90';
import { Big, format2, parseStrict } from '../numeric.js?v=0.9-beta-70';

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const roIso = (s) => (s ? s.split('-').reverse().join('.') : '');
const big = (v) => { try { return new Big(v || '0'); } catch (_) { return new Big(0); } };
const toast = (...a) => window.showToast?.(...a);

export const isStorno = (i) => i.typeCode === '381' || String(i.totals?.payable || '').startsWith('-');

/** Scadența (yyyy-mm-dd): DueDate din XML; fără ea, data facturii + 30 de zile. */
export function dueOf(inv) {
    if (inv.dueDate) return inv.dueDate;
    if (!inv.issueDate) return '';
    const [y, m, d] = inv.issueDate.split('-').map(Number);
    return isoDate(new Date(y, m - 1, d + 30));
}

/**
 * Starea de plată a fiecărei facturi: Map id → { sold: Big, paid: Big, due, overdue, storno }.
 * Soldul = de plată − încasări + stornările cu referință la ea (sume negative). Storno-urile nu au sold.
 */
export function payStates(invoices, payments, today = isoDate(new Date())) {
    const paid = new Map();
    for (const p of payments) paid.set(p.invoiceId, (paid.get(p.invoiceId) || new Big(0)).plus(big(p.amount)));
    const credit = new Map();
    // nota de credit 381 vine de obicei cu sume pozitive (forma UBL, ca din SPV): scade oricum soldul
    const minus = (v) => (v.gt(0) ? new Big(0).minus(v) : v);
    for (const i of invoices) if (isStorno(i) && i.billingRef) credit.set(i.billingRef, (credit.get(i.billingRef) || new Big(0)).plus(minus(big(i.totals?.payable))));
    const out = new Map();
    for (const i of invoices) {
        const due = dueOf(i);
        if (isStorno(i)) { out.set(i.id, { sold: null, paid: new Big(0), due, overdue: false, storno: true }); continue; }
        const p = paid.get(i.id) || new Big(0);
        let sold = big(i.totals?.payable).minus(p).plus(credit.get(i.number) || 0);
        if (sold.lt(0)) sold = new Big(0); // încasat peste total: soldul nu trece sub zero
        out.set(i.id, { sold, paid: p, due, overdue: sold.gt(0) && !!due && due < today, storno: false });
    }
    return out;
}

/** Starea unei singure facturi (pentru plăcile din editor și fereastră). */
export async function payStateOf(id) {
    const [invoices, payments] = await Promise.all([getAll('invoices'), getAll('payments')]);
    const inv = invoices.find(i => i.id === id);
    return inv ? { inv, ...payStates(invoices, payments).get(id), payments: payments.filter(p => p.invoiceId === id) } : null;
}

/** Comută „Trimisă în SPV”; întoarce noua stare. */
export async function toggleSpv(id) {
    const sent = await tx(['invoices'], 'readwrite', async s => {
        const inv = await req(s.invoices.get(id));
        if (!inv) return null;
        const on = !inv.anaf?.sent;
        await req(s.invoices.put({ ...inv, anaf: { ...(inv.anaf || {}), sent: on, at: on ? new Date().toISOString() : null }, updatedAt: new Date().toISOString() }));
        return on;
    });
    broadcast('invoices');
    return sent;
}

// ---------------------------------------------------------------------------
// Fereastra Încasare: titlu, linia de context, Suma + Data, Anulează / Salvează.
// Sub câmpuri, doar dacă există, încasările de până acum (dată · sumă · ✕).
// ---------------------------------------------------------------------------

let _id = null;
let _onDone = () => {};

function ensureDialog() {
    let m = document.getElementById('modal-pay');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'modal-pay';
    m.className = 'modal-overlay app-sheet';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'modal-pay-title');
    m.innerHTML = `
<form class="modal-box app-dialog pay-dialog" id="pay-form" novalidate>
    <div>
        <h2 class="modal-title" id="modal-pay-title">Încasare</h2>
        <p class="pay-ctx" id="pay-ctx"></p>
    </div>
    <div class="pay-fields">
        <label class="form-group"><span class="form-label">Suma</span>
            <input type="text" id="pay-amount" class="form-input mono" inputmode="decimal" autocomplete="off"></label>
        <label class="form-group"><span class="form-label">Data</span>
            <input type="date" id="pay-date" class="form-input mono"></label>
    </div>
    <p class="pay-err" id="pay-err" role="alert" hidden></p>
    <ul class="pay-list" id="pay-list" hidden></ul>
    <div class="modal-actions pay-actions">
        <button type="button" class="button button-secondary" id="btnPayCancel">Anulează</button>
        <button type="submit" class="button" id="btnPaySave">Salvează</button>
    </div>
</form>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => { if (e.target === m) closePay(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('is-open')) closePay(); });
    m.querySelector('#btnPayCancel').onclick = closePay;
    m.querySelector('#pay-form').onsubmit = (e) => { e.preventDefault(); savePay(); };
    m.querySelector('#pay-list').addEventListener('click', e => {
        const b = e.target.closest('[data-pay-del]');
        if (b) delPay(b.dataset.payDel);
    });
    return m;
}

export function closePay() {
    document.getElementById('modal-pay')?.classList.remove('is-open');
    _id = null;
}

async function fill(propose) {
    const st = await payStateOf(_id);
    if (!st) { closePay(); return null; }
    const m = document.getElementById('modal-pay');
    const cur = st.inv.currency && st.inv.currency !== 'RON' ? ' ' + st.inv.currency : '';
    m.querySelector('#modal-pay-title').textContent = `Încasare · ${st.inv.number}`;
    m.querySelector('#pay-ctx').textContent = `scadența ${roIso(st.due)} · achitat ${format2(st.paid)} / ${format2(big(st.inv.totals?.payable))}${cur}`;
    if (propose) {
        m.querySelector('#pay-amount').value = format2(st.sold || 0);
        m.querySelector('#pay-date').value = isoDate(new Date());
    }
    const list = m.querySelector('#pay-list');
    const pays = st.payments.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    list.hidden = !pays.length;
    list.innerHTML = pays.map(p => `<li class="pay-item"><span class="mono">${esc(roIso(p.date))}</span><span class="mono">${format2(big(p.amount))}</span>` +
        `<button type="button" class="app-dialog__x" data-pay-del="${esc(p.id)}" aria-label="Șterge încasarea din ${esc(roIso(p.date))}">✕</button></li>`).join('');
    return st;
}

/** Deschide fereastra pentru factura `id`; `onDone` după orice schimbare (salvare, ștergere). */
export async function openPay(id, onDone = () => {}) {
    const m = ensureDialog();
    _id = id;
    _onDone = onDone;
    m.querySelector('#pay-err').hidden = true;
    if (!(await fill(true))) return;
    m.classList.add('is-open');
    const a = m.querySelector('#pay-amount');
    a.focus();
    a.select();
}

async function savePay() {
    const m = document.getElementById('modal-pay');
    const err = m.querySelector('#pay-err');
    const amount = parseStrict(m.querySelector('#pay-amount').value);
    const date = m.querySelector('#pay-date').value;
    const fail = (t) => { err.textContent = t; err.hidden = false; };
    if (!amount || amount.lte(0)) return fail('Suma trebuie să fie mai mare ca zero.');
    if (!date) return fail('Alegeți data încasării.');
    const id = _id;
    const st = await payStateOf(id);
    if (!st) return closePay();
    // peste sold: avertisment, nu blocare (plan E4, Riscuri)
    if (amount.gt(st.sold || 0) && !window.confirm(`Suma ${format2(amount)} e mai mare decât soldul ${format2(st.sold || 0)}. Salvezi totuși?`)) return;
    await tx(['payments'], 'readwrite', s => req(s.payments.put({ id: uuid(), invoiceId: id, date, amount: amount.toFixed(2), method: '', doc: '', createdAt: new Date().toISOString() })));
    broadcast('invoices');
    closePay();
    toast(`Încasare ${format2(amount)} la factura ${st.inv.number}`, 'success');
    _onDone();
}

async function delPay(payId) {
    await tx(['payments', 'meta'], 'readwrite', async s => { await req(s.payments.delete(payId)); await tomb(s, 'payments', payId); });
    broadcast('invoices');
    await fill(false);
    _onDone();
}
