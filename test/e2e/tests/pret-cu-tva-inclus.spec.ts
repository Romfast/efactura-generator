import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Page } from '@playwright/test';
import {
  localOnly, newInvoiceFilled, fillLine, addLine, readTotals, savedXml, xmlTexts, getField, openWithFixture,
  openApp, fillParty, setField, setNum, setLineVat, openVat, recalc, trackPageErrors, expectNoErrors,
} from '../helpers/ui';
import { pdfText } from '../helpers/pdf';

localOnly(test);

// „Prețuri cu TVA inclus” (docs/plan-pret-cu-tva-inclus.md): prețul se scrie cu TVA, ca pe bonul fiscal.
// Pe articol: G = round2(cant × preț − discount), TVA = round2(G × cotă / (100 + cotă)), net = G − TVA.
// În XML: TaxExclusiveAmount + TaxAmount = TaxInclusiveAmount = PayableAmount = Σ valori cu TVA, exact.

type Line = { description: string; quantity: string; price: string; vatRate: string; discount?: string };

const EX1: Line[] = [
  { description: 'Abonament', quantity: '1', price: '100,00', vatRate: '21' },
  { description: 'Cablu', quantity: '2,5', price: '19,99', vatRate: '21' },
  { description: 'Cafea', quantity: '0,75', price: '33,33', vatRate: '21', discount: '5,00' },
];
const EX2: Line[] = [
  { description: 'Carte', quantity: '3', price: '49,90', vatRate: '11' },
  { description: 'Branza', quantity: '1,333', price: '12,49', vatRate: '11', discount: '2,00' },
  { description: 'Paine', quantity: '7', price: '3,99', vatRate: '11' },
];
const EX3: Line[] = [
  { description: 'Pizza', quantity: '2', price: '45,50', vatRate: '11' },
  { description: 'Bere', quantity: '3', price: '12,99', vatRate: '21' },
  { description: 'Desert', quantity: '1', price: '17,90', vatRate: '11', discount: '1,79' },
  { description: 'Ambalaj', quantity: '5', price: '0,49', vatRate: '21' },
];

/** Factură nouă completă, comutatorul pornit, articolele date (prețuri cu TVA). */
async function inclInvoice(page: Page, lines: Line[]) {
  await newInvoiceFilled(page);
  await page.locator('#pricesInclVat').check();
  for (const [i, l] of lines.entries()) {
    if (i === 0) await fillLine(page, 0, l); else await addLine(page, l);
  }
}

const num = (s: string) => Number(s);
const sum = (a: string[]) => Math.round(a.reduce((s, x) => s + num(x) * 100, 0)) / 100;

/** Egalitatea din plan: bază + TVA = total cu TVA = de plată = Σ valori cu TVA ale liniilor. */
async function expectExact(page: Page, xml: string, grossLines: string[]) {
  const t = (sel: string) => xmlTexts(page, xml, sel);
  const [excl] = await t('LegalMonetaryTotal > TaxExclusiveAmount');
  const [vat] = await t('Invoice > TaxTotal > TaxAmount');
  const [incl] = await t('LegalMonetaryTotal > TaxInclusiveAmount');
  const [pay] = await t('LegalMonetaryTotal > PayableAmount');
  expect(num(incl)).toBe(sum([excl, vat]));
  expect(pay).toBe(incl);
  expect(num(incl)).toBe(sum(grossLines));
  // BR-CO-10: Σ LineExtensionAmount = LineExtensionAmount total
  expect(sum(await t('InvoiceLine > LineExtensionAmount'))).toBe(num((await t('LegalMonetaryTotal > LineExtensionAmount'))[0]));
}

const lineTotals = (page: Page) => page.locator('.line-total-value').allTextContents();

test.describe('Preturi cu TVA inclus: calcul ca la bonul fiscal', () => {
  test('Ex1 21%: valori pe articol, totaluri si XML exact', async ({ page }) => {
    const errs = trackPageErrors(page);
    await inclInvoice(page, EX1);
    await expect(page.locator('.line-item').first().getByText('Preț cu TVA', { exact: true })).toBeVisible();
    expect(await lineTotals(page)).toEqual(['100,00', '49,98', '20,00']);
    expect(await readTotals(page)).toEqual({ subtotal: 140.48, allowances: 0, charges: 0, net: 140.48, vat: 29.5, total: 169.98 });

    const xml = await savedXml(page);
    const t = (sel: string) => xmlTexts(page, xml, sel);
    expect(await t('InvoiceLine > LineExtensionAmount')).toEqual(['82.64', '41.31', '16.53']);
    expect(await t('InvoiceLine > Price > PriceAmount')).toEqual(['82.644628', '16.520661', '27.545455']);
    expect(await t('InvoiceLine > AllowanceCharge > Amount')).toEqual(['4.13']);
    expect(await t('TaxSubtotal > TaxableAmount')).toEqual(['140.48']);
    expect(await t('TaxSubtotal > TaxAmount')).toEqual(['29.50']);
    expect(await t('LegalMonetaryTotal > PayableAmount')).toEqual(['169.98']);
    await expectExact(page, xml, ['100.00', '49.98', '20.00']);
    expectNoErrors(errs);
  });

  test('Ex2 11%: baza 173,22, TVA 19,06, total 192,28', async ({ page }) => {
    await inclInvoice(page, EX2);
    expect(await readTotals(page)).toMatchObject({ net: 173.22, vat: 19.06, total: 192.28 });
    const xml = await savedXml(page);
    expect(await xmlTexts(page, xml, 'TaxSubtotal > TaxableAmount')).toEqual(['173.22']);
    expect(await xmlTexts(page, xml, 'TaxSubtotal > TaxAmount')).toEqual(['19.06']);
    await expectExact(page, xml, ['149.70', '14.65', '27.93']);
  });

  test('Ex3 11% + 21%: TVA pe fiecare cota = suma TVA articolelor', async ({ page }) => {
    await inclInvoice(page, EX3);
    expect(await readTotals(page)).toMatchObject({ net: 130.72, vat: 17.81, total: 148.53 });
    const xml = await savedXml(page);
    expect(await xmlTexts(page, xml, 'TaxSubtotal > TaxableAmount')).toEqual(['96.49', '34.23']);
    expect(await xmlTexts(page, xml, 'TaxSubtotal > TaxAmount')).toEqual(['10.62', '7.19']);
    await expectExact(page, xml, ['91.00', '38.97', '16.11', '2.45']);
  });

  test('schimbarea cotei: pretul cu TVA ramane, se recalculeaza pretul fara TVA', async ({ page }) => {
    await inclInvoice(page, [EX1[0]]);
    await setLineVat(page, 0, 'S', '11');
    await recalc(page);
    expect(await getField(page, 'price0')).toBe('100,00');
    expect(await readTotals(page)).toMatchObject({ net: 90.09, vat: 9.91, total: 100 });
    const xml = await savedXml(page);
    expect(await xmlTexts(page, xml, 'InvoiceLine > Price > PriceAmount')).toEqual(['90.09009']);
  });

  test('cote 0 si scutit: pretul fara TVA = pretul cu TVA, TVA 0', async ({ page }) => {
    await inclInvoice(page, [
      { description: 'Export', quantity: '1', price: '50,00', vatRate: '0' },
      { description: 'Scutit', quantity: '2', price: '10,00', vatRate: '0' },
    ]);
    await setLineVat(page, 0, 'Z');
    await setLineVat(page, 1, 'E');
    await recalc(page);
    expect(await readTotals(page)).toMatchObject({ net: 70, vat: 0, total: 70 });
    expect(await getField(page, 'price0')).toBe('50,00');
    await openVat(page);
    await page.locator('.vat-row .vat-exemption-code:visible').first().selectOption('VATEX-EU-F');
    const xml = await savedXml(page);
    expect(await xmlTexts(page, xml, 'InvoiceLine > Price > PriceAmount')).toEqual(['50.00', '10.00']);
    expect(await xmlTexts(page, xml, 'Invoice > TaxTotal > TaxAmount')).toEqual(['0.00']);
  });

  test('reduceri si taxe pe factura se scriu cu TVA', async ({ page }) => {
    await inclInvoice(page, [EX1[0]]);
    await page.getByRole('button', { name: 'Adaugă Reducere/Taxă' }).click();
    await page.locator('[name="chargeType0"]').selectOption('false');
    await expect(page.locator('.allowance-charge label', { hasText: 'Valoare cu TVA' })).toBeVisible();
    await setNum(page, 'chargeAmount0', '10');
    expect(await readTotals(page)).toEqual({ subtotal: 82.64, allowances: 8.26, charges: 0, net: 74.38, vat: 15.62, total: 90 });
    const xml = await savedXml(page);
    expect(await xmlTexts(page, xml, 'Invoice > AllowanceCharge > Amount')).toEqual(['8.26']);
    expect(await xmlTexts(page, xml, 'LegalMonetaryTotal > PayableAmount')).toEqual(['90.00']);
  });
});

test.describe('Preturi cu TVA inclus: comutatorul', () => {
  test('ascuns la furnizorul neplatitor de TVA (si oprit)', async ({ page }) => {
    await newInvoiceFilled(page);
    const toggle = page.locator('#inclVatToggle');
    await expect(toggle).toBeVisible();
    await page.locator('#pricesInclVat').check();
    await setField(page, 'supplierVAT', '12345674');
    await expect(toggle).toBeHidden();
    await expect(page.locator('#pricesInclVat')).not.toBeChecked();
    await setField(page, 'supplierVAT', 'RO12345674');
    await expect(toggle).toBeVisible();
  });

  test('pornit/oprit converteste preturile; oprit: pretul fara TVA cu 6 zecimale, totalul acelasi', async ({ page }) => {
    await newInvoiceFilled(page); // 2 × 100 fără TVA, 21%
    await page.locator('#pricesInclVat').check();
    expect(await getField(page, 'price0')).toBe('121,00');
    expect(await readTotals(page)).toMatchObject({ net: 200, vat: 42, total: 242 });
    await fillLine(page, 0, { description: 'Serviciu test', quantity: '1', price: '19,99', vatRate: '21' });
    await page.locator('#pricesInclVat').uncheck();
    expect(await getField(page, 'price0')).toBe('16,520661');
    expect(await readTotals(page)).toMatchObject({ total: 19.99 });
  });

  test('incarcare XML: comutatorul porneste oprit; pornit manual, preturile se reafiseaza cu TVA', async ({ page }) => {
    await newInvoiceFilled(page);
    await page.locator('#pricesInclVat').check();
    await openWithFixture(page);
    await expect(page.locator('#pricesInclVat')).not.toBeChecked();
    const before = await readTotals(page);
    await page.locator('#pricesInclVat').check();
    expect(await getField(page, 'price0')).toBe('121,00');
    expect(await getField(page, 'price1')).toBe('55,50');
    expect(await readTotals(page)).toEqual(before);
  });

  test('Factura Noua cu „Pastreaza”: comutatorul si preturile cu TVA raman exact', async ({ page }) => {
    await inclInvoice(page, EX1);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#seq-keep').check();
    await page.locator('#btnGenerateInvoice').click();
    await expect(page.locator('#pricesInclVat')).toBeChecked();
    expect([await getField(page, 'price0'), await getField(page, 'price1'), await getField(page, 'price2')]).toEqual(['100,00', '19,99', '33,33']);
    expect(await getField(page, 'lineDiscount2')).toBe('5,00');
    expect(await readTotals(page)).toMatchObject({ net: 140.48, vat: 29.5, total: 169.98 });
  });

  test('starea implicita vine din profilul furnizorului', async ({ page }) => {
    await newInvoiceFilled(page);
    await page.locator('#pricesInclVat').check();
    await page.locator('#btnSaveProfile').click();
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#btnGenerateInvoice').click();
    await expect(page.locator('#pricesInclVat')).toBeChecked();
    await expect(page.locator('.line-item').first().getByText('Preț cu TVA', { exact: true })).toBeVisible();
    await page.locator('#pricesInclVat').uncheck();
    await page.locator('#btnSaveProfile').click();
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#btnGenerateInvoice').click();
    await expect(page.locator('#pricesInclVat')).not.toBeChecked();
  });

  test('catalog: salveaza pretul fara TVA (6 zecimale), la aplicare reface pretul cu TVA', async ({ page }) => {
    await inclInvoice(page, [{ description: 'Cablu UTP', quantity: '1', price: '19,99', vatRate: '21' }]);
    await page.locator('.line-item').first().getByRole('button', { name: 'Salvează în catalog' }).click();
    await expect(page.locator('.toast-success', { hasText: 'salvat în catalog' })).toBeVisible();
    const items = await page.evaluate(async () => (await import('/js/catalog.js')).catalogList());
    expect(items[0]).toMatchObject({ name: 'Cablu UTP', price: '16.520661' });
    await page.getByRole('button', { name: 'Adaugă Articol' }).click();
    await page.locator('[name="description1"]').pressSequentially('Cablu');
    await page.locator('.catalog-dropdown-item').first().dispatchEvent('mousedown');
    expect(await getField(page, 'price1')).toBe('19,99');
  });

  test('BR-CO-17: TVA scris de mana care difera cu cel putin 1 leu de baza × cota e eroare', async ({ page }) => {
    await inclInvoice(page, [EX1[0]]);
    await openVat(page);
    const amount = page.locator('.vat-row .vat-amount').first();
    await amount.fill('18,30');
    await amount.dispatchEvent('change');
    await amount.blur();
    const codes = () => page.locator('#br-panel-body .br-panel__item-code').allTextContents();
    await expect.poll(codes).not.toContain('BR-CO-17');
    await amount.fill('18,40');
    await amount.dispatchEvent('change');
    await amount.blur();
    await expect.poll(codes).toContain('BR-CO-17');
  });
});

test.describe('Preturi cu TVA inclus: tiparire si PDF', () => {
  for (const tpl of ['standard', 'compact'] as const) {
    test(`Printeaza ${tpl}: coloana Pret cu TVA, pretul fara TVA cu 4 zecimale`, async ({ page, context }) => {
      await context.addInitScript(() => { window.print = () => {}; });
      await inclInvoice(page, EX1);
      await page.locator('#btnPrintMenu').click();
      const popupPromise = context.waitForEvent('page', { timeout: 15000 });
      await page.locator(`[data-action="print"][data-template="${tpl}"]`).click();
      const popup = await popupPromise;
      const row = popup.locator('#print-items tr').first();
      await expect(row).toContainText('Abonament', { timeout: 10000 });
      await expect(popup.locator('.items-table thead')).toContainText('Preț cu TVA');
      await expect(popup.locator('.items-table thead')).toContainText('Preț fără TVA');
      await expect(row).toContainText('82,6446');
      await expect(row).toContainText('100,00');
      await expect(row).toContainText('82,64');
      await expect(popup.locator('#print-items tr').nth(2)).toContainText('-4,13');
    });
  }

  test('Descarca PDF: coloana Pret cu TVA', async ({ page }) => {
    test.setTimeout(60000);
    await inclInvoice(page, EX1);
    const dl = page.waitForEvent('download', { timeout: 45000 });
    await page.locator('#btnPrintMenu').click();
    await page.locator('#btnDownloadPDF').click();
    const text = pdfText(fs.readFileSync((await (await dl).path())!));
    expect(text).toContain('PREȚ CU TVA');
    expect(text).toContain('82,6446');
    expect(text).toContain('169,98');
  });

  test('fara comutator: tiparirea nu are coloana Pret cu TVA', async ({ page, context }) => {
    await context.addInitScript(() => { window.print = () => {}; });
    await newInvoiceFilled(page);
    await page.locator('#btnPrintMenu').click();
    const popupPromise = context.waitForEvent('page', { timeout: 15000 });
    await page.locator('[data-action="print"][data-template="standard"]').click();
    const popup = await popupPromise;
    await expect(popup.locator('#print-items tr').first()).toContainText('Serviciu test', { timeout: 10000 });
    await expect(popup.locator('.items-table thead')).not.toContainText('cu TVA');
  });
});
