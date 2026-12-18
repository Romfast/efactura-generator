import { test, expect } from '../helpers/test';
import type { BrowserContext, Page } from '@playwright/test';
import { localOnly, openApp, loadXmlFile, fx } from '../helpers/app';

localOnly(test);

// E0: pagina nu mai ia nimic de pe alte servere (Pikaday, fonturile Geist, QR-ul din tiparire sunt locale).
// Orice cerere catre alt domeniu decat al paginii e blocata; aplicatia trebuie sa mearga la fel.

async function blockForeign(context: BrowserContext, baseURL: string) {
  const origin = new URL(baseURL).origin;
  const blocked: string[] = [];
  await context.route(url => url.origin !== origin && /^https?:$/.test(url.protocol), route => {
    blocked.push(route.request().url());
    return route.abort();
  });
  return blocked;
}

test.describe('fara CDN: toate cererile catre alte domenii blocate', () => {
  test('calendarul se deschide si pastreaza 05.11 (zi.luna)', async ({ page, context, baseURL }) => {
    const blocked = await blockForeign(context, baseURL!);
    await openApp(page);
    const input = page.locator('[name="issueDate"]');
    await input.fill('05.11.2026');
    await input.locator('xpath=..').locator('.calendar-button').click();
    const pika = page.locator('.pika-single:not(.is-hidden)');
    await expect(pika).toBeVisible();
    await expect(pika.locator('.pika-label').first()).toContainText('Noiembrie');
    await expect(pika.locator('td.is-selected .pika-day')).toHaveAttribute('data-pika-day', '5');
    await pika.locator('.pika-button.pika-day:not(.is-outside-current-month)[data-pika-day="20"]').click();
    await expect(input).toHaveValue('20.11.2026');
    expect(blocked).toEqual([]);
  });

  test('fontul calculat e Geist (incarcat local)', async ({ page, context, baseURL }) => {
    await blockForeign(context, baseURL!);
    await openApp(page);
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(['400', '600'].map(w => document.fonts.load(`${w} 16px Geist`)));
      await document.fonts.load('400 16px "Geist Mono"');
      return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, ''));
    });
    expect(loaded).toContain('Geist');
    expect(loaded).toContain('Geist Mono');
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^"?Geist"?,/);
  });

  for (const tpl of ['standard', 'compact'] as const) {
    test(`tiparirea ${tpl} deseneaza codul QR`, async ({ page, context, baseURL }) => {
      await blockForeign(context, baseURL!);
      await context.addInitScript(() => { window.print = () => {}; });
      await openApp(page);
      await loadXmlFile(page, fx('factura-baza.xml'));
      await page.locator('#btnPrintMenu').click();
      const popupPromise = context.waitForEvent('page', { timeout: 15000 });
      await page.locator(`[data-action="format"][data-format="${tpl}"]`).click(); await page.locator('[data-action="print"]').click();
      const popup: Page = await popupPromise;
      await expect(popup.locator('body')).toContainText('TST 0001', { timeout: 10000 });
      await expect(popup.locator('#qrcode canvas, #qrcode img').first()).toBeAttached();
      expect(await popup.evaluate(() => typeof (window as any).QRCode)).toBe('function');
    });
  }
});
