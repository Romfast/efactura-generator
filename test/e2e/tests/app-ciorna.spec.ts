import { test, expect } from '../helpers/test';
import type { Page } from '@playwright/test';
import { localOnly, openApp, newInvoiceFilled, addLine, fillLine, setField, readTotals, savedXml, trackPageErrors, expectNoErrors } from '../helpers/ui';
import { dbDump, meta, waitDraft } from '../helpers/appdb';

localOnly(test);

// E1: ciorna automată. Tastarea în formular se scrie în browser (1 s după ultima tastă); la redeschidere
// banda „Ai o factură nesalvată” cu Continuă / Renunță. Salvează XML șterge ciorna.

/** Valorile tuturor câmpurilor din formular (numele lor) + comutatorul TVA inclus. */
const formState = (page: Page) => page.evaluate(() => {
  const o: Record<string, string> = {};
  document.querySelectorAll<HTMLInputElement>('#invoiceForm [name]').forEach(e => {
    if (e.type === 'radio' && !e.checked) return;
    o[e.name] = e.type === 'checkbox' ? String(e.checked) : /^(vatRate|chargeVatRate)\d+$/.test(e.name) ? String(Number(e.value.replace(",", "."))) : e.value;
  });
  o.pricesInclVat = String((document.getElementById('pricesInclVat') as HTMLInputElement).checked);
  return o;
});

/** Factură cu tot ce trebuie să supraviețuiască: TVA inclus, discount pe linie, reducere globală, livrare. */
async function richInvoice(page: Page) {
  await newInvoiceFilled(page);
  await page.locator('#pricesInclVat').check();
  await fillLine(page, 0, { description: 'Cafea', quantity: '0,75', price: '33,33', vatRate: '21', discount: '5,00' });
  await addLine(page, { description: 'Carte', quantity: '3', price: '49,90', vatRate: '11' });
  await page.getByRole('button', { name: 'Adaugă Reducere/Taxă' }).click();
  await page.selectOption('[name="chargeType0"]', 'false');
  await setField(page, 'chargeAmount0', '12,10');
  await setField(page, 'chargeBaseAmount0', '121,00');
  await page.selectOption('[name="chargeVatType0"]', 'S');
  await setField(page, 'chargeVatRate0', '21');
  await page.locator('#btnToggleDelivery').click();
  await setField(page, 'deliveryDate', '12.03.2026');
  await setField(page, 'deliveryAddress', 'Str. Depozit 9');
  await setField(page, 'deliveryCity', 'Brașov');
  await setField(page, 'invoiceNote', 'ciorna cu de toate');
}

test.describe('ciorna automată', () => {
  test('dus-întors: tot formularul revine după reîncărcare (TVA inclus, discount, reducere, livrare)', async ({ page }) => {
    const errs = trackPageErrors(page);
    await richInvoice(page);
    const before = await formState(page);
    const totals = await readTotals(page);
    await waitDraft(page);
    await expect.poll(async () => meta(await dbDump(page), 'draft').xml).toContain('ciorna cu de toate');

    await page.reload();
    const bandEl = page.locator('.app-band[data-band="draft"]');
    await expect(bandEl).toContainText('Ai o factură nesalvată');
    await expect(bandEl).toContainText('Client Test SRL');
    await expect(bandEl).toContainText('azi');
    await page.locator('#btnDraftContinue').click();
    await expect(bandEl).toHaveCount(0);

    expect(await formState(page)).toEqual(before);
    expect(await readTotals(page)).toEqual(totals);
    expectNoErrors(errs);
  });

  test('Salvează XML șterge ciorna; la redeschidere nu mai apare banda', async ({ page }) => {
    await newInvoiceFilled(page);
    await waitDraft(page);
    await savedXml(page);
    await waitDraft(page, false);
    await page.reload();
    await expect(page.locator('#btnAppMenu')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page.locator('.app-band[data-band="draft"]')).toHaveCount(0);
  });

  test('Renunță șterge ciorna; „Anulează” din mesaj o aduce înapoi', async ({ page }) => {
    await newInvoiceFilled(page);
    await setField(page, 'invoiceNote', 'de pastrat');
    // ciorna cu nota (una scrisă mai devreme, în timpul completării, nu ajunge)
    await expect.poll(async () => meta(await dbDump(page), 'draft')?.xml || '').toContain('de pastrat');
    await page.reload();
    await page.locator('#btnDraftDiscard').click();
    await waitDraft(page, false);
    const t = page.locator('.toast', { hasText: 'Ciorna a fost ștearsă.' });
    await t.getByRole('button', { name: 'Anulează' }).click();
    await waitDraft(page);
    await page.locator('#btnDraftContinue').click();
    await expect(page.locator('[name="invoiceNote"]')).toHaveValue('de pastrat');
  });

  test('cât timp e banda, tastarea nu suprascrie ciorna', async ({ page }) => {
    await newInvoiceFilled(page);
    await setField(page, 'invoiceNote', 'originala');
    await expect.poll(async () => meta(await dbDump(page), 'draft')?.xml || '').toContain('originala');
    await page.reload();
    await expect(page.locator('.app-band[data-band="draft"]')).toBeVisible();
    await setField(page, 'invoiceNote', 'alta');
    await page.waitForTimeout(1500);
    expect(meta(await dbDump(page), 'draft').xml).toContain('originala');
  });

  test('două taburi: doar primul scrie ciorna, al doilea vede banda „deschisă și în alt tab”', async ({ page, context }) => {
    await openApp(page);
    await expect(page.locator('#btnAppMenu')).toBeVisible();
    const p2 = await context.newPage();
    await openApp(p2);
    await expect(p2.locator('.app-band[data-band="tab"]')).toContainText('deschisă și în alt tab');
    await setField(p2, 'invoiceNote', 'din tabul doi');
    await p2.waitForTimeout(1500);
    expect(meta(await dbDump(p2), 'draft')).toBeUndefined();
    await setField(page, 'invoiceNote', 'din tabul unu');
    await expect.poll(async () => meta(await dbDump(page), 'draft')?.xml || '').toContain('din tabul unu');
    // primul tab se închide → al doilea preia scrierea
    await page.close();
    await expect(p2.locator('.app-band[data-band="tab"]')).toHaveCount(0);
    await setField(p2, 'invoiceNote', 'acum scrie doi');
    await expect.poll(async () => meta(await dbDump(p2), 'draft')?.xml || '').toContain('acum scrie doi');
  });

  test('ciornă coruptă: ignorată și ștearsă, editorul pornește normal', async ({ page }) => {
    const errs = trackPageErrors(page);
    await openApp(page);
    await page.evaluate(() => new Promise<void>(res => {
      const r = indexedDB.open('efactura');
      r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'); t.objectStore('meta').put({ k: 'draft', v: { xml: 42 } }); t.oncomplete = () => { r.result.close(); res(); }; };
    }));
    await page.reload();
    await expect(page.locator('#btnAppMenu')).toBeVisible();
    await waitDraft(page, false);
    await expect(page.locator('.app-band[data-band="draft"]')).toHaveCount(0);
    expectNoErrors(errs);
  });
});
