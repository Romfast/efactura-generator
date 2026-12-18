import { test, expect } from '../helpers/test';
import { localOnly, openWithFixture, setField, recalc } from '../helpers/app';

localOnly(test);

// Baza fixturii: TVA 47.50 EUR.
async function openPrint(page: any, context: any, format = 'standard') {
  await page.locator('#btnPrintMenu').click();
  const popupP = context.waitForEvent('page', { timeout: 15000 });
  await page.locator(`[data-action="format"][data-format="${format}"]`).click();
  await page.locator('[data-action="print"]').click();
  const popup = await popupP;
  await expect(popup.locator('#print-total')).not.toBeEmpty({ timeout: 10000 });
  return popup;
}

test.describe('sume la tiparire', () => {
  test.beforeEach(async ({ context }) => { await context.addInitScript(() => { window.print = () => {}; }); });

  test('TVA in RON la curs 4.0100 rotunjit exact: 190,48 (nu 190,47)', async ({ page, context }) => {
    await openWithFixture(page);
    await setField(page, 'documentCurrencyCode', 'EUR');
    await setField(page, 'taxCurrencyCode', 'RON');
    await setField(page, 'exchangeRate', '4.0100');
    const popup = await openPrint(page, context);
    await expect(popup.locator('#print-vat-secondary-amount')).toHaveText('190,48');
  });

  test('compact: reducerea de 0,50 apare (nu e citita ca 0)', async ({ page, context }) => {
    await openWithFixture(page);
    await page.getByRole('button', { name: 'Adaugă Reducere/Taxă' }).click();
    await page.selectOption('[name="chargeType0"]', 'false');
    await setField(page, 'chargeAmount0', '0.50');
    await page.selectOption('[name="chargeVatType0"]', 'S');
    await setField(page, 'chargeVatRate0', '21');
    await recalc(page);
    const popup = await openPrint(page, context, 'compact');
    await expect(popup.locator('#print-allowances')).toHaveText('0,50');
    await expect(popup.locator('#print-allowances-row')).toBeVisible();
  });
});
