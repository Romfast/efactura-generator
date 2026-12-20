import { test, expect } from '../helpers/test';
import { localOnly, openWithFixture } from '../helpers/app';

localOnly(test);

// 20.12.2026: „Tip Factură” stă după „Mai multe” (aproape toate sunt 380); alt tip (381, 384, 389) rămâne la vedere.
for (const vp of [{ width: 1280, height: 800 }, { width: 412, height: 915 }]) {
  test(`Tip Factură: 380 ascuns după „Mai multe”, 381 la vedere (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await openWithFixture(page);
    if (vp.width < 721) await page.locator('[data-m-goto="1"]').click();
    const type = page.locator('[name="invoiceTypeCode"]');
    await expect(type).toHaveValue('380');
    await expect(type).toBeHidden();
    await page.locator('[data-m-sec="doc"] [data-m-more]').click();
    await expect(type).toBeVisible();

    await openWithFixture(page, 'nota-credit-381.xml');
    if (vp.width < 721) await page.locator('[data-m-goto="1"]').click();
    await expect(type).toHaveValue('381');
    await expect(page.locator('[name="taxCurrencyCode"]'), '„Mai multe” închis').toBeHidden();
    await expect(type).toBeVisible();
  });
}
