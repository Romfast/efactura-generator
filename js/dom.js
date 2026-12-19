// Notificări (showToast) și escapeHtml: folosite din tot editorul. Mutate din script.js (beta-85).

/**
 * PR-A11: minimal toast helper. Compatibil cu DESIGN.md spec D14 (border-left
 * 3px semantic, slide-in 150ms, auto-dismiss success 4s / info 6s / warning 6s
 * / error persistent). NU bloca save — doar avertizează.
 */
export function showToast(message, variant = 'info', subtext = '', action = null, duration = null) {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'toast-container';
        container.setAttribute('aria-live', 'polite');
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast toast-${variant}`;
    toast.setAttribute('role', (variant === 'warning' || variant === 'error') ? 'alert' : 'status');

    const msgEl = document.createElement('div');
    msgEl.className = 'toast-message';
    msgEl.textContent = message;
    if (subtext) {
        const subEl = document.createElement('span');
        subEl.className = 'toast-sub';
        subEl.textContent = subtext;
        msgEl.appendChild(subEl);
    }
    toast.appendChild(msgEl);

    if (action) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'toast-action';
        btn.textContent = action.label;
        btn.onclick = () => { toast.remove(); action.onClick(); };
        toast.appendChild(btn);
    }

    const dismiss = document.createElement('button');
    dismiss.className = 'toast-dismiss';
    dismiss.type = 'button';
    dismiss.setAttribute('aria-label', 'Închide');
    dismiss.textContent = '×';
    dismiss.onclick = () => toast.remove();
    toast.appendChild(dismiss);

    container.appendChild(toast);

    const timeouts = { success: 4000, info: 6000, warning: 6000, error: 0 };
    const ms = duration ?? timeouts[variant] ?? 6000; // 0 = rămâne până la ✕ / acțiune
    if (ms > 0) {
        setTimeout(() => { if (toast.isConnected) toast.remove(); }, ms);
    }
}

export function _escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function handleError(error, message) {
    console.error(message, error);
    alert(`${message}\nVă rugăm să verificați consola pentru detalii.`);
}

// Content-Security-Policy (index.html) oprește codul inline: butoanele scriu data-click="fn(1, 'x')"
// și data-change="…"; aici se cheamă window.fn cu argumentele (numere sau texte între ''), fără eval.
function _runInlineAction(spec, el) {
    const m = /^\s*(?:window\.)?([\w$]+)\((.*)\)\s*$/.exec(spec || '');
    const fn = m && window[m[1]];
    if (typeof fn !== 'function') { console.warn('[acțiune] necunoscută:', spec, el); return; }
    const args = m[2].trim() ? m[2].split(',').map(a => {
        a = a.trim();
        return /^'.*'$/.test(a) ? a.slice(1, -1) : Number(a);
    }) : [];
    return fn(...args);
}
for (const [type, attr] of [['click', 'data-click'], ['change', 'data-change']]) {
    document.addEventListener(type, (e) => {
        const el = e.target.closest?.(`[${attr}]`);
        if (el && !el.disabled) _runInlineAction(el.getAttribute(attr), el);
    });
}
