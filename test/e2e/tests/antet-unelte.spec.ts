import { test, expect } from '../helpers/test';
import type { Page } from '@playwright/test';
import { localOnly, openWithFixture } from '../helpers/app';

localOnly(test);

// Antet (beta-90, varianta B din 19.12.2026): Deschide XML / Factură Nouă / Stornează nu mai stau în antet, ci pe
// rândul cu „Facturi › număr”, ca unelte (iconiță deasupra, text dedesubt). Antetul rămâne ☰ + logo + titlu, mai scund.

const NAMES = ['Deschide XML', 'Factură Nouă', 'Stornează'];
const tools = (page: Page) => NAMES.map(n => page.locator('.page-bar').getByRole('button', { name: n, exact: true }));
const mid = (b: { y: number; height: number }) => b.y + b.height / 2;

for (const vp of [{ width: 1280, height: 800 }, { width: 412, height: 915 }, { width: 390, height: 844 }]) {
  test(`unelte pe rândul breadcrumb, nu în antet (${vp.width}px)`, async ({ page }) => {
    const phone = vp.width < 721;
    await page.setViewportSize(vp);
    await openWithFixture(page);
    await expect(page.locator('.container > .header button', { hasText: /Deschide|Factură Nouă|Stornează/ })).toHaveCount(0);
    const facturi = page.locator('#app-crumb').getByRole('link', { name: 'Facturi' });
    await expect(facturi).toBeVisible();
    const fb = (await facturi.boundingBox())!;
    const cur = (await page.locator('#app-crumb [aria-current="page"]').boundingBox())!;
    let prevRight = cur.x + cur.width;
    for (const t of tools(page)) {
      await expect(t).toBeVisible();
      await expect(t.locator('svg')).toHaveCount(1);
      const b = (await t.boundingBox())!;
      expect(Math.abs(mid(b) - mid(fb)), 'alt rând decât „Facturi”').toBeLessThan(8);
      expect(b.x, 'peste breadcrumb sau peste unealta de dinainte').toBeGreaterThanOrEqual(prevRight - 0.5);
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
      expect(b.height, 'țintă de deget').toBeGreaterThanOrEqual(vp.width < 721 ? 44 : 32);
      if (phone) {
        // telefon (19.12.2026): doar iconița; textul rămâne numele butonului, dar nu se vede
        expect(b.width, 'țintă de deget').toBeGreaterThanOrEqual(44);
        expect(((await t.locator('span').boundingBox())?.width ?? 0), 'text vizibil pe telefon').toBeLessThanOrEqual(1);
      } else {
        // iconița deasupra textului
        const ic = (await t.locator('svg').boundingBox())!;
        const tx = (await t.locator('span').boundingBox())!;
        expect(ic.y + ic.height).toBeLessThanOrEqual(tx.y + 1);
      }
      prevRight = b.x + b.width;
    }
    if (phone) {
      // numărul unei facturi salvate încape întreg, fără iconița din stânga lui „Facturi”
      await page.locator('[name="invoiceNumber"]').evaluate((e: HTMLInputElement) => { e.value = 'RFT 20260006'; e.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.locator('.m-bar-store').click();
      const cur = page.locator('#app-crumb [aria-current="page"]');
      await expect(cur).toHaveText('RFT 20260006');
      expect(await cur.evaluate(e => e.scrollWidth - e.clientWidth), 'număr tăiat cu „…”').toBeLessThanOrEqual(1);
      await expect(page.locator('#app-crumb svg')).toBeHidden();
    }
    const hb = (await page.locator('.container > .header').boundingBox())!;
    expect(hb.height, 'antet scund').toBeLessThanOrEqual(vp.width < 721 ? 60 : 64);
  });
}

test('lista Facturi: Deschide XML și Factură Nouă pe rândul breadcrumb, fără Stornează', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await openWithFixture(page);
  await page.locator('#app-crumb').getByRole('link', { name: 'Facturi' }).click();
  await expect(page.locator('#app-list')).toBeVisible();
  const [open, nou, storno] = tools(page);
  await expect(open).toBeVisible();
  await expect(nou).toBeVisible();
  await expect(storno).toBeHidden();
  const back = (await page.locator('#app-crumb .app-crumb-back').boundingBox())!;
  const ob = (await open.boundingBox())!;
  expect(Math.abs(mid(ob) - mid(back))).toBeLessThan(8);
  expect(ob.x).toBeGreaterThanOrEqual(back.x + back.width - 0.5);
});
