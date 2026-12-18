// js/app/recurring.js — E5: facturi recurente (docs/plan-aplicatie-portabila.md § E5).
// Regula stă pe factură: invoices.recurring = { n, unit: day|week|month|year, day: 1–31|'last'|null, next: yyyy-mm-dd }.
// day null = ziua facturii (se fixează la salvare). Factura emisă preia regula (lanț), cea veche o pierde.

import { tx, req, getAll, getMeta, setMeta, broadcast } from './db.js?v=0.9-beta-76';
import { band, removeBand, esc } from './ui.js?v=0.9-beta-70';
import { payStates, isStorno, isoDate } from './payments.js?v=0.9-beta-76';
import { Big, format2 } from '../numeric.js?v=0.9-beta-70';

const SNOOZE_MS = 24 * 3600 * 1000;
const UNITS = { day: ['zi', 'zile'], week: ['săptămână', 'săptămâni'], month: ['lună', 'luni'], year: ['an', 'ani'] };
const api = () => window.efacturaApi;
const toast = (...a) => window.showToast?.(...a);
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const ro = (iso) => (iso ? iso.split('-').reverse().join('.') : '');
const big = (v) => { try { return new Big(v || '0'); } catch (_) { return new Big(0); } };
const monthly = (r) => r.unit === 'month' || r.unit === 'year';

// ---------------------------------------------------------------------------
// Datele
// ---------------------------------------------------------------------------

/** Ziua `day` (număr sau 'last') din luna `m` (0 = ianuarie, poate trece de 11); mai scurtă → ultima zi. */
function at(y, m, day) {
    const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
    const last = new Date(yy, mm + 1, 0).getDate();
    return new Date(yy, mm, day === 'last' ? last : Math.min(day, last));
}

/** Prima dată de după `from` (yyyy-mm-dd) care respectă regula. */
export function nextAfter(from, r) {
    const f = parse(from);
    if (!monthly(r)) return isoDate(new Date(f.getFullYear(), f.getMonth(), f.getDate() + r.n * (r.unit === 'week' ? 7 : 1)));
    const step = r.unit === 'year' ? 12 * r.n : r.n;
    const day = r.day ?? f.getDate();
    for (let k = 0; ; k++) {
        const d = at(f.getFullYear(), f.getMonth() + k * step, day);
        if (d > f) return isoDate(d);
    }
}

/** Regula gata de scris pe factura din `issue`: ziua facturii fixată, `next` calculat. */
export function fix(r, issue) {
    const day = monthly(r) ? (r.day ?? parse(issue).getDate()) : null;
    const rule = { n: r.n, unit: r.unit, day };
    return { ...rule, next: nextAfter(issue, rule) };
}

/** „Lunar”, „Trimestrial”, „Anual”, „Săptămânal”, „La 2 luni”… ; fără regulă „Nu”. */
export function repLabel(r) {
    if (!r) return 'Nu';
    if (r.unit === 'month' && r.n === 3) return 'Trimestrial';
    if (r.n === 1) return { day: 'Zilnic', week: 'Săptămânal', month: 'Lunar', year: 'Anual' }[r.unit];
    return `La ${r.n} ${UNITS[r.unit][1]}`;
}

// ---------------------------------------------------------------------------
// Fereastra „Repetă”: La fiecare N unități, În ziua (luni/ani), Următoarea.
// ---------------------------------------------------------------------------

let _rep = null; // { base, onSave }

function ensureRepeat() {
    let m = document.getElementById('modal-rep');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'modal-rep';
    m.className = 'modal-overlay app-sheet';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'modal-rep-title');
    m.innerHTML = `
<form class="modal-box app-dialog pay-dialog" id="rep-form" novalidate>
    <h2 class="modal-title" id="modal-rep-title">Repetă</h2>
    <div class="pay-fields">
        <label class="form-group"><span class="form-label">La fiecare</span>
            <input type="text" id="rep-n" class="form-input mono" inputmode="numeric" autocomplete="off"></label>
        <label class="form-group"><span class="form-label">Unitate</span>
            <select id="rep-unit" class="form-input">${Object.entries(UNITS).map(([k, [, p]]) => `<option value="${k}">${p}</option>`).join('')}</select></label>
    </div>
    <div class="rep-day" id="rep-day-row">
        <label class="form-group"><span class="form-label">În ziua</span>
            <select id="rep-day" class="form-input"></select></label>
        <label class="form-group" id="rep-dayn-row" hidden><span class="form-label">Ziua</span>
            <input type="text" id="rep-dayn" class="form-input mono" inputmode="numeric" autocomplete="off"></label>
    </div>
    <p class="pay-ctx" id="rep-next"></p>
    <p class="pay-err" id="rep-err" role="alert" hidden></p>
    <div class="modal-actions pay-actions">
        <button type="button" class="button button-secondary" id="btnRepCancel">Anulează</button>
        <button type="submit" class="button" id="btnRepSave">Salvează</button>
        <button type="button" class="button button-secondary rep-stop" id="btnRepStop" hidden>Nu se mai repetă</button>
    </div>
</form>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => { if (e.target === m) closeRepeat(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('is-open')) closeRepeat(); });
    m.querySelector('#btnRepCancel').onclick = () => closeRepeat();
    m.querySelector('#btnRepStop').onclick = () => { const s = _rep?.onSave; closeRepeat(true); s?.(null); };
    m.querySelector('#rep-form').onsubmit = (e) => {
        e.preventDefault();
        const r = readRepeat();
        if (!r) return;
        const s = _rep?.onSave;
        closeRepeat(true);
        s?.(r);
    };
    m.addEventListener('input', previewRepeat);
    m.addEventListener('change', previewRepeat);
    return m;
}

function closeRepeat(done = false) {
    const m = document.getElementById('modal-rep');
    m?.classList.remove('is-open');
    const c = _rep?.onCancel;
    _rep = null;
    if (!done) c?.();
}

/** Regula din câmpuri (day null = ziua facturii) sau null cu mesaj. */
function readRepeat() {
    const m = document.getElementById('modal-rep');
    const err = m.querySelector('#rep-err');
    const fail = (t) => { err.textContent = t; err.hidden = false; return null; };
    err.hidden = true;
    const n = Number(m.querySelector('#rep-n').value.trim());
    if (!Number.isInteger(n) || n < 1 || n > 999) return fail('Numărul trebuie să fie între 1 și 999.');
    const unit = m.querySelector('#rep-unit').value;
    let day = null;
    if (unit === 'month' || unit === 'year') {
        const v = m.querySelector('#rep-day').value;
        if (v === 'last') day = 'last';
        else if (v === '1') day = 1;
        else if (v === 'other') {
            day = Number(m.querySelector('#rep-dayn').value.trim());
            if (!Number.isInteger(day) || day < 1 || day > 31) return fail('Ziua trebuie să fie între 1 și 31.');
        }
    }
    return { n, unit, day };
}

function previewRepeat() {
    const m = document.getElementById('modal-rep');
    if (!m || !_rep) return;
    const unit = m.querySelector('#rep-unit').value;
    m.querySelector('#rep-day-row').hidden = !(unit === 'month' || unit === 'year');
    m.querySelector('#rep-dayn-row').hidden = m.querySelector('#rep-day').value !== 'other';
    const out = m.querySelector('#rep-next');
    const err = m.querySelector('#rep-err');
    const quiet = err.hidden; // la tastare nu apar erori; o eroare afișată dispare când e corectată
    const r = readRepeat();
    if (quiet) err.hidden = true;
    if (!r) { out.textContent = ''; return; }
    const f = fix(r, _rep.base);
    out.innerHTML = `Următoarea: <b class="mono">${ro(f.next)}</b>, apoi ${ro(nextAfter(f.next, f))}`;
}

/**
 * Deschide fereastra „Repetă” pentru o factură din data `base` (yyyy-mm-dd).
 * `rule` = regula de acum (sau null), `canStop` = arată „Nu se mai repetă”; `onSave(rule|null)`.
 */
export function openRepeat({ base, rule, canStop = false, onSave, onCancel }) {
    const m = ensureRepeat();
    document.body.append(m); // deasupra ferestrei din care a fost deschisă
    _rep = { base, onSave, onCancel };
    const r = rule || { n: 1, unit: 'month', day: null };
    const bday = parse(base).getDate();
    m.querySelector('#rep-n').value = String(r.n);
    m.querySelector('#rep-unit').value = r.unit;
    const sel = m.querySelector('#rep-day');
    sel.innerHTML = `<option value="issue">datei facturii (${bday})</option><option value="1">1 (prima zi a lunii)</option>` +
        '<option value="last">ultima zi a lunii</option><option value="other">alta…</option>';
    sel.value = r.day == null || r.day === bday ? 'issue' : r.day === 'last' ? 'last' : r.day === 1 ? '1' : 'other';
    m.querySelector('#rep-dayn').value = sel.value === 'other' ? String(r.day) : '';
    m.querySelector('#btnRepStop').hidden = !canStop;
    m.querySelector('#rep-err').hidden = true;
    previewRepeat();
    m.classList.add('is-open');
    m.querySelector('#rep-n').focus();
}

/** ⋯ → Repetă: regula unei facturi din memorie. */
export async function openRepeatFor(id, onDone = () => {}) {
    const inv = await tx(['invoices'], 'readonly', s => req(s.invoices.get(id)));
    if (!inv?.issueDate) return;
    openRepeat({
        base: inv.issueDate, rule: inv.recurring, canStop: !!inv.recurring,
        onSave: async (r) => {
            await tx(['invoices'], 'readwrite', async s => {
                const cur = await req(s.invoices.get(id));
                if (cur) await req(s.invoices.put({ ...cur, recurring: r ? fix(r, cur.issueDate) : null, updatedAt: new Date().toISOString() }));
            });
            broadcast('invoices');
            toast(r ? `Factura ${inv.number} se repetă: ${repLabel(r).toLowerCase()}` : `Factura ${inv.number} nu se mai repetă`, 'success');
            onDone();
            checkDue();
        },
    });
}

// ---------------------------------------------------------------------------
// La salvare (din index.js, în tranzacția facturii): lanțul recurentelor.
// ---------------------------------------------------------------------------

let _run = null;   // { items: [{ id, next, name }], i, done, advance, current: id-ul sursei }
let _busy = false; // încărcăm noi factura în editor (nu e „altă factură”)

/** Lanțul: factura emisă din recurente preia regula, factura sursă nu se mai repetă. */
export async function linkOnSave(s, rec) {
    if (_run?.current) {
        const src = await req(s.invoices.get(_run.current));
        if (src?.recurring && src.id !== rec.id) {
            rec.recurring = fix(src.recurring, rec.issueDate);
            await req(s.invoices.put({ ...src, recurring: null, updatedAt: rec.updatedAt }));
        }
        _run.current = null;
    }
}

/** După o salvare reușită: la „Salvează XML și următoarea” trece la următoarea. */
export function afterSave() {
    if (!_run?.advance) return;
    _run.advance = false;
    _run.done++;
    nextItem(_run.i + 1);
}

// ---------------------------------------------------------------------------
// Banda „N facturi recurente de emis”, fereastra cu bife, emiterea una câte una.
// ---------------------------------------------------------------------------

let _openInvoice = null;

async function dueList() {
    const [invoices, payments] = await Promise.all([getAll('invoices'), getAll('payments')]);
    const today = isoDate(new Date());
    const st = payStates(invoices, payments, today);
    return invoices.filter(i => i.recurring?.next && i.recurring.next <= today && !isStorno(i))
        .sort((a, b) => a.recurring.next.localeCompare(b.recurring.next) || (a.number || '').localeCompare(b.number || ''))
        .map(i => ({ inv: i, st: st.get(i.id) }));
}

const facturi = (n) => (n === 1 ? '1 factură recurentă' : `${n} facturi recurente`);

/** Arată banda dacă există recurente ajunse la dată (și nu s-a ales „Mai târziu” în ultimele 24 de ore). */
export async function checkDue() {
    if (_run) return;
    try {
        const list = await dueList();
        const snooze = await getMeta('recurringSnooze');
        if (!list.length || (snooze && Date.now() < snooze)) { removeBand('rec'); return; }
        band('rec', {
            kind: 'info', title: `${facturi(list.length)} de emis`, text: 'azi',
            actions: [
                { label: 'Vezi și emite', primary: true, id: 'btnRecShow', onClick: () => openDue() },
                { label: 'Mai târziu', id: 'btnRecLater', onClick: async () => { removeBand('rec'); await setMeta('recurringSnooze', Date.now() + SNOOZE_MS); } },
            ],
        });
    } catch (e) { console.warn('[recurente]', e); }
}

function ensureDue() {
    let m = document.getElementById('modal-recdue');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'modal-recdue';
    m.className = 'modal-overlay app-sheet';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'modal-recdue-title');
    m.innerHTML = `
<div class="modal-box app-dialog pay-dialog">
    <h2 class="modal-title" id="modal-recdue-title">Facturi recurente de emis</h2>
    <div class="rec-list" id="rec-list"></div>
    <div class="modal-actions pay-actions">
        <button type="button" class="button button-secondary" id="btnRecCancel">Anulează</button>
        <button type="button" class="button" id="btnRecEmit">Emite</button>
    </div>
</div>`;
    document.body.appendChild(m);
    const close = () => m.classList.remove('is-open');
    m.addEventListener('click', e => { if (e.target === m) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('is-open')) close(); });
    m.querySelector('#btnRecCancel').onclick = close;
    m.querySelector('#rec-list').addEventListener('change', countDue);
    m.querySelector('#btnRecEmit').onclick = () => {
        const items = [...m.querySelectorAll('#rec-list input:checked')].map(c => ({ id: c.value, next: c.dataset.next, name: c.dataset.name }));
        if (!items.length) return;
        close();
        startRun(items);
    };
    return m;
}

function countDue() {
    const m = document.getElementById('modal-recdue');
    const n = m.querySelectorAll('#rec-list input:checked').length;
    const b = m.querySelector('#btnRecEmit');
    b.textContent = n ? `Emite ${n}` : 'Emite';
    b.disabled = !n;
}

export async function openDue() {
    const list = await dueList();
    if (!list.length) { removeBand('rec'); return; }
    const m = ensureDue();
    m.querySelector('#rec-list').innerHTML = list.map(({ inv, st }) => {
        const sold = st?.sold || new Big(0);
        const cls = st?.overdue ? ' is-over' : sold.eq(0) ? ' is-zero' : '';
        return `<label class="rec-item"><input type="checkbox" value="${esc(inv.id)}" data-next="${esc(inv.recurring.next)}" data-name="${esc(inv.customerName || '')}"${sold.gt(0) ? '' : ' checked'}>` +
            `<span class="rec-client">${esc(inv.customerName || '—')}</span><span class="mono rec-total">${format2(big(inv.totals?.payable))}</span>` +
            `<span class="mono rec-num">${esc(inv.number)} · ${esc(repLabel(inv.recurring).toLowerCase())}</span><span class="mono rec-sold${cls}">${format2(sold)}</span></label>`;
    }).join('');
    countDue();
    m.classList.add('is-open');
    m.querySelector('#btnRecEmit').focus();
}

function startRun(items) {
    removeBand('rec');
    _run = { items, i: 0, done: 0, advance: false, current: null };
    nextItem(0);
}

function endRun() {
    const done = _run?.done || 0;
    _run = null;
    removeBand('rec-run');
    if (done) toast(`Recurente: ${done === 1 ? '1 factură emisă' : `${done} facturi emise`}`, 'success');
    checkDue();
}

/** Pune în editor factura `i` din listă: factură nouă cu clientul și articolele ei, data programată, scadența cu aceleași zile. */
async function nextItem(i) {
    if (!_run) return;
    if (i >= _run.items.length) { endRun(); return; }
    _run.i = i;
    const it = _run.items[i];
    _busy = true;
    let inv = null;
    try {
        // force: factura sărită din banda de mai înainte nu cere confirmare
        inv = await _openInvoice(it.id, false, true);
        if (inv) {
            window.generateNewInvoice({ keep: true });
            const set = (n, v) => { const el = document.querySelector(`[name="${n}"]`); if (el) el.value = v; };
            set('issueDate', ro(it.next));
            if (inv.issueDate && inv.dueDate) {
                const days = Math.round((parse(inv.dueDate) - parse(inv.issueDate)) / 86400000);
                const d = parse(it.next);
                set('dueDate', ro(isoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days))));
            }
            api().refreshAfterFill();
        }
    } finally { _busy = false; }
    if (!inv) { _run = null; removeBand('rec-run'); return; }
    _run.current = it.id;
    const last = i === _run.items.length - 1;
    band('rec-run', {
        kind: 'info', title: `Recurente: ${i + 1} din ${_run.items.length}`, text: it.name,
        actions: [
            { label: last ? 'Salvează XML' : 'Salvează XML și următoarea →', primary: true, id: 'btnRecNext',
                onClick: () => { if (!_run) return; _run.advance = true; window.saveXML(); } },
            { label: 'Sari peste', id: 'btnRecSkip', onClick: () => { if (_run) { _run.current = null; nextItem(_run.i + 1); } } },
        ],
    });
    window.scrollTo(0, 0);
}

export function initRecurring({ openInvoice }) {
    _openInvoice = openInvoice;
    // altă factură pusă în editor (fișier, listă, Factură Nouă de mână): emiterea se oprește
    document.addEventListener('efactura:invoice-loaded', () => {
        if (_busy) return;
        if (_run) { _run = null; removeBand('rec-run'); }
    });
}

// pentru teste (calculul datelor)
export const _test = { nextAfter, fix, repLabel };
