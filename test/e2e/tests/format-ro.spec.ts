import { test, expect } from '../helpers/test';
import { localOnly, openWithFixture, saveXml, xmlTexts, setField } from '../helpers/app';

localOnly(test);

// Sumele din câmpuri se afișează ca în restul paginii (1.234,56) și se recitesc corect:
// afișat → număr → afișat nu schimbă valoarea, iar XML-ul primește forma canonică (punct).
test.use({ viewport: { width: 1280, height: 900 } });
const RO2 = /^-?\d{1,3}(\.\d{3})*,\d{2}$/;

test.describe('format ro-RO in campurile numerice', () => {
  test('factura incarcata: pret, cantitate, Defalcare TVA (baza, TVA), Total TVA si Total cu virgula si separator de mii', async ({ page }) => {
    await openWithFixture(page);
    await expect(page.locator('[name="price0"]')).toHaveValue(RO2);
    await expect(page.locator('[name="quantity0"]')).toHaveValue(/,\d{2,3}$/);
    for (const v of await page.locator('.vat-row .vat-base, .vat-row .vat-amount').evaluateAll(els => els.map(e => (e as HTMLInputElement).value)))
      expect(v).toMatch(RO2);
    // totalurile din panou: tot 1.234,56 (Total TVA si Total erau 297.50)
    await expect(page.locator('#vat')).toHaveText(RO2);
    await expect(page.locator('#total')).toHaveText(RO2);
  });

  test('tastat in format ro: pret 1.234,5 / cantitate 2 / discount 10,5 → afisat formatat, stabil la reeditare, XML corect', async ({ page }) => {
    await openWithFixture(page);
    await setField(page, 'price0', '1.234,5');
    await setField(page, 'quantity0', '2');
    await setField(page, 'lineDiscount0', '10,5');
    await page.locator('h1').click();
    await expect(page.locator('[name="price0"]')).toHaveValue('1.234,50');
    await expect(page.locator('[name="quantity0"]')).toHaveValue('2,00');
    await expect(page.locator('[name="lineDiscount0"]')).toHaveValue('10,50');
    // reeditare fara schimbare: valoarea nu deriva (1.234,50 nu devine 1,2345)
    for (const n of ['price0', 'quantity0', 'lineDiscount0']) {
      await page.locator(`[name="${n}"]`).focus();
      await page.locator(`[name="${n}"]`).dispatchEvent('change');
      await page.locator('h1').click();
    }
    await expect(page.locator('[name="price0"]')).toHaveValue('1.234,50');
    await expect(page.locator('[name="quantity0"]')).toHaveValue('2,00');
    const { xml } = await saveXml(page);
    expect((await xmlTexts(page, xml, 'InvoiceLine > Price > PriceAmount'))[0]).toBe('1234.50');
    expect((await xmlTexts(page, xml, 'InvoiceLine > InvoicedQuantity'))[0]).toBe('2.000');
    expect((await xmlTexts(page, xml, 'InvoiceLine > LineExtensionAmount'))[0]).toBe('2458.50');
  });

  test('reducere/taxa: valoarea 250 → 250,00; „Bază (pentru %)” ascunsa cand e goala, vizibila dupa „Mai multe”', async ({ page }) => {
    await openWithFixture(page);
    await page.getByRole('button', { name: 'Adaugă Reducere/Taxă' }).click();
    await setField(page, 'chargeAmount0', '250');
    await page.locator('h1').click();
    await expect(page.locator('[name="chargeAmount0"]')).toHaveValue('250,00');
    const base = page.locator('[name="chargeBaseAmount0"]');
    await expect(base).toBeHidden();
    await page.locator('.allowance-charge [data-m-more]').first().click();
    await expect(base).toBeVisible();
    await expect(page.locator('label', { hasText: 'Bază (pentru %)' })).toBeVisible();
    const { xml } = await saveXml(page);
    expect(await xmlTexts(page, xml, 'Invoice > AllowanceCharge > Amount')).toEqual(['250.00']);
  });
});
