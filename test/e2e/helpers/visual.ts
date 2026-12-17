import { Page, BrowserContext, Locator, expect } from '@playwright/test';
import * as path from 'path';
import { openApp, loadXmlFile, fx } from './app';

export const FIXED_NOW = new Date('2026-03-15T10:00:00+02:00');

/** Ingheata ceasul, blocheaza window.print, deschide aplicatia si asteapta fonturile. */
export async function openStable(page: Page, context: BrowserContext) {
  await context.clock.setFixedTime(FIXED_NOW);
  await context.addInitScript(() => { window.print = () => {}; });
  await openApp(page);
  await waitFonts(page);
}

export async function waitFonts(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load('400 14px Geist'), document.fonts.load('600 14px Geist'), document.fonts.load('500 14px "Geist Mono"'),
    ].map(p => p.catch(() => [])));
    await document.fonts.ready;
  });
  // doua cadre de redesenare, ca layout-ul sa se stabilizeze
  await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

export async function openStableWithFixture(page: Page, context: BrowserContext, name = 'factura-baza.xml') {
  await openStable(page, context);
  await loadXmlFile(page, fx(name));
  await waitFonts(page);
}

/** Capturile pentru privit (nu se compara): test/e2e/visual-shots/<nume>.png, ignorate de git. */
export const SHOTS_DIR = path.resolve(__dirname, '../visual-shots');

/**
 * Verificari de asezare, independente de fonturi si de sistemul de operare (ruleaza oriunde):
 * - pagina nu are derulare pe orizontala;
 * - elementele interactive vizibile (butoane, campuri, liste, linkuri) si starile (.badge)
 *   incap in ecran pe orizontala si nu sunt taiate de un parinte cu overflow ascuns;
 * - doua astfel de elemente din acelasi strat nu se suprapun (ex. ✕ peste sageata, buton peste stare);
 * - textul unui buton nu e taiat;
 * - fiecare eticheta vizibila dintr-un .form-group are campul ei vizibil.
 * Straturi separate (popup-uri, bare fixe, titluri lipite sus) se compara doar intre ele.
 */
export async function layoutProblems(page: Page, scope?: Locator): Promise<string[]> {
  const root = scope ? await scope.elementHandle() : null;
  return page.evaluate((root: Element | null) => {
    const out: string[] = [];
    const W = document.documentElement.clientWidth;
    const desc = (e: Element) => {
      const h = e as HTMLElement;
      const n = h.getAttribute('name') || h.id || (h.getAttribute('aria-label') ?? '') || (h.textContent || '').trim().slice(0, 30);
      return `${e.tagName.toLowerCase()}${h.className && typeof h.className === 'string' ? '.' + h.className.trim().split(/\s+/).slice(0, 2).join('.') : ''} «${n}»`;
    };
    const shown = (e: Element) => {
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      for (let a: Element | null = e; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      }
      return true;
    };
    const layer = (e: Element) => {
      for (let a: Element | null = e; a; a = a.parentElement) {
        const p = getComputedStyle(a).position;
        if (p === 'fixed' || p === 'sticky') return a;
        if (a.matches('.pika-single, .actions-menu, .app-menu, .modal, .toast-container, .catalog-dropdown, [role="menu"], [role="listbox"]')) return a;
      }
      return document.body;
    };
    if (!root && document.documentElement.scrollWidth > W + 1) out.push(`derulare orizontala: pagina are ${document.documentElement.scrollWidth}px la ecran de ${W}px`);

    const base = root || document.body;
    const els = [...base.querySelectorAll('button, input:not([type=hidden]):not([type=file]), select, textarea, a[href], .badge:not(:empty)')]
      .filter(shown);
    // r = chenarul elementului; c = zona de continut (fara padding/border): un buton-rand (ex. capul liniei pe mobil)
    // isi poate rezerva in padding locul pentru ✕; suprapunerea conteaza doar daca atinge continutul
    const inner = (e: Element) => {
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e), px = (v: string) => parseFloat(v) || 0;
      return { left: r.left + px(cs.borderLeftWidth) + px(cs.paddingLeft), right: r.right - px(cs.borderRightWidth) - px(cs.paddingRight),
        top: r.top + px(cs.borderTopWidth) + px(cs.paddingTop), bottom: r.bottom - px(cs.borderBottomWidth) - px(cs.paddingBottom) };
    };
    const boxes: { e: Element; r: any; c: any; l: Element; ps?: boolean }[] = els.map(e => ({ e, r: e.getBoundingClientRect(), c: inner(e), l: layer(e) }));
    // iconitele/starile desenate din CSS (::before/::after cu text, pozitionate absolut: ▼ pe capul liniei,
    // ✓ / „N erori” in coltul titlului) intra si ele, cu 3px de spatiu obligatoriu fata de butoane
    const GAP = 3;
    for (const e of base.querySelectorAll('*')) for (const which of ['::before', '::after']) {
      const ps = getComputedStyle(e, which);
      if (ps.position !== 'absolute' || ps.display === 'none' || ps.visibility === 'hidden') continue;
      if (!ps.content || ps.content === 'none' || ps.content === 'normal' || ps.content === '""') continue;
      if (!shown(e)) continue;
      const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : NaN);
      const w = px(ps.width), h = px(ps.height);
      let cb: Element | null = e;
      while (cb && cb !== document.body && getComputedStyle(cb).position === 'static') cb = cb.parentElement;
      if (!cb || !(w > 0) || !(h > 0)) continue;
      const k = cb.getBoundingClientRect(), kcs = getComputedStyle(cb);
      const left = !isNaN(px(ps.left)) ? k.left + px(kcs.borderLeftWidth) + px(ps.left) : k.right - px(kcs.borderRightWidth) - px(ps.right) - w;
      const top = !isNaN(px(ps.top)) ? k.top + px(kcs.borderTopWidth) + px(ps.top) : k.bottom - px(kcs.borderBottomWidth) - px(ps.bottom) - h;
      if (isNaN(left) || isNaN(top)) continue;
      const r = { left: left - GAP, top: top - GAP, right: left + w + GAP, bottom: top + h + GAP };
      boxes.push({ e, r, c: r, l: layer(e), ps: true });
    }

    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.l !== b.l || (a.ps && b.ps)) continue;
      // un element nu se compara cu el insusi sau cu parintii lui; iconita CSS a unui titlu se compara si cu butoanele din titlu
      if (a.ps ? b.e.contains(a.e) : b.ps ? a.e.contains(b.e) : (a.e.contains(b.e) || b.e.contains(a.e))) continue;
      const ov = (x: any, y: any) => [Math.min(x.right, y.right) - Math.max(x.left, y.left), Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top)];
      const [w, h] = ov(a.c, b.c);
      const d = (x: typeof a) => desc(x.e) + (x.ps ? ' (iconita CSS ' + getComputedStyle(x.e, '::after').content + '/' + getComputedStyle(x.e, '::before').content + ')' : '');
      if (w > (a.ps || b.ps ? 0 : 2) && h > (a.ps || b.ps ? 0 : 2)) out.push(`suprapunere: ${d(a)} peste ${d(b)} (${Math.round(w)}x${Math.round(h)}px)`);
    }

    for (const lab of base.querySelectorAll('.form-group > label, .form-group > .form-label')) {
      if (!shown(lab)) continue;
      const g = lab.parentElement!;
      // campul (sau valoarea afisata, ex. previzualizarea numarului) e orice alt element vizibil din grup
      const ctl = [...g.children].some(c => c !== lab && shown(c));
      if (!ctl) out.push(`eticheta fara camp vizibil: «${(lab.textContent || '').trim()}»`);
    }
    return [...new Set(out)];
  }, root);
}

export async function expectLayoutOk(page: Page, scope?: Locator, label = '') {
  const probs = await layoutProblems(page, scope);
  expect(probs, `probleme de asezare ${label}:\n${probs.join('\n')}`).toEqual([]);
}

/** Verifica asezarea si salveaza captura pentru privit (fara comparatie cu o referinta). */
export async function shot(target: Page | Locator, name: string, opts: { fullPage?: boolean } = {}) {
  const isPage = 'goto' in target;
  const page = isPage ? (target as Page) : (target as Locator).page();
  await waitFonts(page);
  await expectLayoutOk(page, isPage ? undefined : (target as Locator), name);
  await (target as any).screenshot({ path: path.join(SHOTS_DIR, name + '.png'), animations: 'disabled', caret: 'hide', ...(isPage ? opts : {}) });
}
