// js/app/menu.js — butonul ☰ din antet și sertarul cu secțiunile aplicației.
// E1: Factură și Backup / Restaurare; E2: Facturi. Facturi, Clienți, Produse, Rapoarte apar în etapele lor.
// Se închide la alegere, la ✕ / ☰, la Esc și la clic în afara lui.

let _btn, _nav, _backdrop;

function setOpen(open) {
    _nav.hidden = !open;
    _backdrop.hidden = !open;
    _btn.setAttribute('aria-expanded', String(open));
    _btn.setAttribute('aria-label', open ? 'Închide meniul' : 'Meniu');
    _btn.classList.toggle('is-open', open);
    if (open) _nav.querySelector('[aria-current="page"]')?.focus();
}
const isOpen = () => !_nav.hidden;

/**
 * @param {Array<{id:string,label:string,current?:boolean,sep?:boolean,onClick:Function}>} items
 */
export function initMenu(items) {
    const header = document.querySelector('.container > .header');
    const brand = header?.querySelector('.header-brand');
    if (!brand) return;
    header.classList.add('has-app-menu');

    _btn = document.createElement('button');
    _btn.type = 'button';
    _btn.id = 'btnAppMenu';
    _btn.className = 'app-menu-btn';
    _btn.setAttribute('aria-haspopup', 'true');
    _btn.setAttribute('aria-controls', 'app-menu');
    _btn.innerHTML = '<span class="app-menu-icon" aria-hidden="true"></span>';
    brand.prepend(_btn);

    _backdrop = document.createElement('div');
    _backdrop.className = 'app-menu-backdrop';
    _backdrop.hidden = true;

    _nav = document.createElement('nav');
    _nav.id = 'app-menu';
    _nav.className = 'app-menu';
    _nav.setAttribute('aria-label', 'Meniu');
    _nav.hidden = true;
    for (const it of items) {
        if (it.sep) _nav.append(Object.assign(document.createElement('hr'), { className: 'app-menu__sep' }));
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'app-menu__item';
        b.id = `app-menu-${it.id}`;
        if (it.current) b.setAttribute('aria-current', 'page');
        b.append(Object.assign(document.createElement('span'), { textContent: it.label }));
        b.append(Object.assign(document.createElement('small'), { className: 'app-menu__hint' }));
        b.onclick = () => { setOpen(false); it.onClick(); };
        _nav.append(b);
    }
    header.append(_backdrop, _nav);
    setOpen(false);

    _btn.onclick = (e) => { e.stopPropagation(); setOpen(!isOpen()); };
    _backdrop.onclick = () => setOpen(false);
    document.addEventListener('click', (e) => { if (isOpen() && !_nav.contains(e.target) && e.target !== _btn) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { setOpen(false); _btn.focus(); } });
}

/** Textul mic din dreapta unei intrări (ex. „acum 9 zile”), cu accent opțional. */
export function setHint(id, text, warn = false) {
    const h = document.querySelector(`#app-menu-${id} .app-menu__hint`);
    if (!h) return;
    h.textContent = text || '';
    h.classList.toggle('is-warn', warn);
}

/** Punctul de pe ☰: ceva cere atenție (backup vechi), vizibil și cu meniul închis. */
export function setDot(on) {
    _btn?.classList.toggle('has-dot', !!on);
}

/** Secțiunea afișată acum (aria-current). */
export function setCurrent(id) {
    _nav?.querySelectorAll('.app-menu__item').forEach(b => {
        if (b.id === `app-menu-${id}`) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
}
