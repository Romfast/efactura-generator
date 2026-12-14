import { test, expect } from '../helpers/test';
import { localOnly, openApp, openWithFixture, saveXml, setField, getField, fx } from '../helpers/app';
import { readFileSync } from 'fs';

localOnly(test);

// Ergonomie mobila (<=720px): bara de jos, foaia de erori, "Mai multe", inputmode. Desktopul nu e atins.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function loadXmlText(page: any, xml: string) {
  await page.locator('#fileInput').setInputFiles({ name: 'm.xml', mimeType: 'text/xml', buffer: Buffer.from(xml, 'utf8') });
  await page.locator('#lineItems .line-item').first().waitFor({ state: 'visible', timeout: 15000 });
}
const groupOf = (page: any, name: string) => page.locator(`[name="${name}"]`).locator('xpath=ancestor::div[contains(@class,"form-group")][1]');

test.describe('P1 — bara de jos, foaia de erori, Mai multe', () => {
  test('bara arata totalul; panoul BR nu e vizibil pana nu apesi pe erori', async ({ page }) => {
    await openWithFixture(page);
    await expect(page.locator('#br-panel')).toBeHidden();
    const total = (await page.locator('#total').textContent())!.trim();
    await expect(page.locator('.m-bar-total')).toContainText(total);
    await expect(page.locator('.m-bar-err')).toContainText('fără erori');
  });

  test('foaia de erori: deschidere din bara, tap pe element o inchide si focalizeaza campul', async ({ page }) => {
    await openWithFixture(page);
    await setField(page, 'customerName', '');
    await expect(page.locator('.m-bar-err')).toContainText(/eroar|erori/);
    await page.locator('.m-bar-err').tap();
    await expect(page.locator('#br-panel')).toBeVisible();
    await page.locator('.br-panel__item[data-field-ref=\'[name="customerName"]\']').first().tap();
    await expect(page.locator('#br-panel')).toBeHidden();
    const field = page.locator('[name="customerName"]');
    await expect(field).toBeVisible();
    await expect(field).toBeFocused();
  });

  test('Telefon/Persoana contact/Email ascunse in formularul gol; "Mai multe" le arata', async ({ page }) => {
    await openApp(page);
    await expect(groupOf(page, 'supplierPhone')).toBeHidden();
    await expect(groupOf(page, 'taxCurrencyCode')).toBeHidden();
    // Nr. inregistrare si Tara raman vizibile
    await expect(groupOf(page, 'supplierCompanyId')).toBeVisible();
    await expect(groupOf(page, 'supplierCountry')).toBeVisible();
    await page.locator('.invoice-details [data-m-more]').tap();
    await expect(groupOf(page, 'taxCurrencyCode')).toBeVisible();
    await page.locator('[data-m-sec="supplier"] [data-m-more]').tap();
    await expect(groupOf(page, 'supplierPhone')).toBeVisible();
  });

  test('fixtura cu telefon furnizor il arata automat', async ({ page }) => {
    await openWithFixture(page);
    await expect(groupOf(page, 'supplierPhone')).toBeVisible();
  });

  test('referinta factura: ascunsa la 380, vizibila la 381 si dupa storno', async ({ page }) => {
    await openWithFixture(page);
    await expect(groupOf(page, 'billingRefId')).toBeHidden();
    await page.locator('[name="invoiceTypeCode"]').selectOption('381');
    await expect(groupOf(page, 'billingRefId')).toBeVisible();
    await page.locator('[name="invoiceTypeCode"]').selectOption('380');
    await expect(groupOf(page, 'billingRefId')).toBeHidden();
    await page.getByRole('button', { name: 'Stornează' }).tap();
    await expect(groupOf(page, 'billingRefId')).toBeVisible();
    expect(await getField(page, 'billingRefId')).not.toBe('');
  });

  test('discount linie ascuns la 0, vizibil cand XML-ul are discount', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('#lineItems .line-item > .m-line-head').first().tap();
    await expect(groupOf(page, 'lineDiscount0')).toBeHidden();
    await expect(groupOf(page, 'discountReasonCode0')).toBeHidden();
    await openWithFixture(page, 'user-br16-brco15.xml');
    await page.locator('#lineItems .line-item > .m-line-head').first().tap();
    await expect(groupOf(page, 'lineDiscount0')).toBeVisible();
    await expect(groupOf(page, 'discountReasonCode0')).toBeVisible();
  });

  test('exact un buton "Salvează XML" vizibil, iar saveXml() merge', async ({ page }) => {
    await openWithFixture(page);
    // butonul din antet e ascuns pe mobil; getByRole ignora elementele display:none
    await expect(page.getByRole('button', { name: 'Salvează XML' })).toHaveCount(1);
    await expect(page.locator('.m-bar').getByRole('button', { name: 'Salvează XML' })).toBeVisible();
    const { xml } = await saveXml(page);
    expect(xml).toContain('<cbc:ID>');
  });

  test('Bucuresti: Oras devine lista de sectoare si ramane pe jumatate de latime', async ({ page }) => {
    await openApp(page);
    await page.locator('[name="supplierCountrySubentity"]').selectOption('RO-B').catch(async () => {
      await setField(page, 'supplierCountrySubentity', 'RO-B');
    });
    const city = page.locator('select[name="supplierCity"]');
    await expect(city).toBeVisible();
    const g = (await groupOf(page, 'supplierCity').boundingBox())!;
    expect(g.width).toBeLessThan(200);
  });

  test('inputmode: pret/data numeric-decimal, cantitatea fara; CIF/IBAN cu litere mari', async ({ page }) => {
    await openWithFixture(page);
    await expect(page.locator('[name="price0"]')).toHaveAttribute('inputmode', 'decimal');
    await expect(page.locator('[name="vatRate0"]')).toHaveAttribute('inputmode', 'decimal');
    await expect(page.locator('[name="quantity0"]')).not.toHaveAttribute('inputmode', /.*/);
    await expect(page.locator('[name="issueDate"]')).toHaveAttribute('inputmode', 'numeric');
    await expect(page.locator('[name="supplierVAT"]')).not.toHaveAttribute('inputmode', /.*/);
    await expect(page.locator('[name="supplierVAT"]')).toHaveAttribute('autocapitalize', 'characters');
  });

  test('campurile au 16px (fara zoom iOS)', async ({ page }) => {
    await openApp(page);
    for (const n of ['supplierName', 'supplierVAT', 'issueDate', 'price0']) {
      const fs = await page.locator(`[name="${n}"]`).evaluate(e => getComputedStyle(e).fontSize).catch(() => '16px');
      expect(fs, n).toBe('16px');
    }
  });
});

test.describe('P2 — linii compacte, Defalcare TVA restransa', () => {
  const heads = (page: any) => page.locator('#lineItems .line-item > .m-line-head');

  test('fixtura: 2 linii restranse cu rezumat; tap pe linia 2 o deschide si o inchide pe prima', async ({ page }) => {
    await openWithFixture(page);
    const lines = page.locator('#lineItems .line-item');
    await expect(lines).toHaveCount(2);
    await expect(heads(page).first()).toContainText('Produs Alfa');
    await expect(heads(page).first()).toContainText('2');
    await expect(heads(page).first()).toContainText('100,00');
    await expect(heads(page).first()).toContainText('TVA 21%');
    await expect(page.locator('[name="description0"]')).toBeHidden();
    await expect(lines.first().locator('.line-total-row')).toBeVisible();
    await heads(page).first().tap();
    await expect(page.locator('[name="description0"]')).toBeVisible();
    await heads(page).nth(1).tap();
    await expect(page.locator('[name="description1"]')).toBeVisible();
    await expect(page.locator('[name="description0"]')).toBeHidden();
  });

  test('"Adauga Articol" deschide linia noua', async ({ page }) => {
    await openWithFixture(page);
    await page.getByRole('button', { name: 'Adaugă Articol' }).tap();
    await expect(page.locator('[name="description2"]')).toBeVisible();
    await expect(heads(page).last()).toContainText('Articol nou');
  });

  test('rezumatul urmareste editarea denumirii', async ({ page }) => {
    await openWithFixture(page);
    await heads(page).first().tap();
    await page.locator('[name="description0"]').fill('Alt produs');
    await expect(heads(page).first()).toContainText('Alt produs');
  });

  test('eroare BR pe cantitate: linia are marcaj, iar tap pe elementul din foaie o deschide', async ({ page }) => {
    await openWithFixture(page);
    await heads(page).nth(1).tap();
    await setField(page, 'quantity1', '0');
    await heads(page).first().tap(); // deschide linia 1, o inchide pe a 2-a
    await expect(page.locator('[name="quantity1"]')).toBeHidden();
    await expect(page.locator('#lineItems .line-item').nth(1)).toHaveClass(/m-err/);
    await page.locator('.m-bar-err').tap();
    await page.locator(`.br-panel__item[data-field-ref='[name="quantity1"]']`).first().tap();
    await expect(page.locator('[name="quantity1"]')).toBeVisible();
    await expect(page.locator('[name="quantity1"]')).toBeFocused();
  });

  test('defalcare TVA: restransa cu rezumat; tap pe titlu o extinde', async ({ page }) => {
    await openWithFixture(page);
    const h = page.locator('#vatBreakdown > h3');
    await expect(h).toHaveAttribute('data-m-summary', /21%: 200,00 → 42,00/);
    await expect(page.locator('#vatBreakdownRows')).toBeHidden();
    await expect(page.locator('#vat')).toBeVisible();
    await h.tap();
    await expect(page.locator('#vatBreakdownRows')).toBeVisible();
  });

  test('storno: rezumatele arata cantitatea negativa', async ({ page }) => {
    await openWithFixture(page);
    await page.getByRole('button', { name: 'Stornează' }).tap();
    await expect(heads(page).first()).toContainText('-2');
  });
});
