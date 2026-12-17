// js/app/ui.js — benzile de deasupra formularului și mărunțișuri de afișare.

/** Containerul benzilor: sub antet (și sub banda de an nou), deasupra formularului. */
function host() {
    let h = document.getElementById('app-bands');
    if (!h) {
        h = document.createElement('div');
        h.id = 'app-bands';
        h.className = 'app-bands';
        const header = document.getElementById('app-crumb') || document.querySelector('.container > .header');
        header ? header.after(h) : document.querySelector('.container')?.prepend(h);
    }
    return h;
}

/**
 * Afișează (sau înlocuiește) banda `id`.
 * @param {{kind:'info'|'warn', title:string, text?:string, actions?:Array<{label,onClick,primary?,id?}>}} o
 */
export function band(id, o) {
    removeBand(id);
    const el = document.createElement('div');
    el.className = `app-band app-band--${o.kind || 'info'}`;
    el.dataset.band = id;
    el.setAttribute('role', o.kind === 'warn' ? 'alert' : 'status');
    const msg = document.createElement('p');
    msg.className = 'app-band__msg';
    const b = document.createElement('strong');
    b.textContent = o.title;
    msg.append(b);
    if (o.text) msg.append(' ', Object.assign(document.createElement('span'), { textContent: o.text }));
    el.append(msg);
    if (o.actions?.length) {
        const acts = document.createElement('div');
        acts.className = 'app-band__actions';
        for (const a of o.actions) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'button button-small' + (a.primary ? '' : ' button-secondary');
            btn.textContent = a.label;
            if (a.id) btn.id = a.id;
            btn.onclick = a.onClick;
            acts.append(btn);
        }
        el.append(acts);
    }
    host().append(el);
    return el;
}

export function removeBand(id) {
    document.querySelector(`.app-band[data-band="${id}"]`)?.remove();
}

const pad = (n) => String(n).padStart(2, '0');
export const roDate = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;

/** „azi 16:42”, „ieri 16:42” sau „05.12.2026 16:42”. */
export function whenText(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(new Date()) - day(d)) / 86400000);
    return diff === 0 ? `azi ${hm}` : diff === 1 ? `ieri ${hm}` : `${roDate(d)} ${hm}`;
}

/** Zile întregi trecute de la `iso` până acum. */
export const daysSince = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
