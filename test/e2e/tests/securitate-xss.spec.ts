import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Page } from '@playwright/test';
import { localOnly, openApp, fx } from '../helpers/app';
import { waitInvoices } from '../helpers/appdb';

localOnly(test);

// beta-65: textul din XML (de la oricine: facturi primite, SPV) ajunge în pagină escapat, nu ca HTML,
// iar Content-Security-Policy oprește orice cod inline scăpat totuși.

const CODE = '"><img src=x onerror="window.__xss=(window.__xss||0)+1">';
const X = CODE.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function xmlWithCode() {
  let x = fs.readFileSync(fx('factura-baza.xml'), 'utf8');
  x = x.replace('<cbc:DocumentCurrencyCode>', `<cbc:Note>Nota ${X}</cbc:Note>\n    <cbc:DocumentCurrencyCode>`);
  x = x.replaceAll('CLIENT TEST SRL', `CLIENT ${X}`);
  x = x.replace('Str. Client 2', `Str. ${X}`);
  x = x.replace('<cbc:Name>Produs Alfa</cbc:Name>', `<cbc:Description>Detalii ${X}</cbc:Description><cbc:Name>Alfa ${X}</cbc:Name>`);
  x = x.replace('<cbc:ID>ALFA-01</cbc:ID>', `<cbc:ID>ALFA${X}</cbc:ID>`);
  x = x.replace('RO08TEST0000000000000001', `RO08${X}`);
  x = x.replace('unitCode="H87"', `unitCode="H${X}"`);
  x = x.replace('    <cac:TaxTotal>', `    <cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:AllowanceChargeReason>Reducere ${X}</cbc:AllowanceChargeReason><cbc:Amount currencyID="RON">0.00</cbc:Amount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>21.00</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:AllowanceCharge>\n    <cac:TaxTotal>`);
  return x;
}

/** Codul n-a rulat: imaginile `src=x` au avut timp să dea eroare. */
async function noCodeRan(p: Page) {
  await p.waitForTimeout(400);
  expect(await p.evaluate(() => (window as any).__xss)).toBeUndefined();
}

async function menu(page: Page, id: 'clients' | 'products' | 'list') {
  await page.locator('#btnAppMenu').click();
  await page.locator(`#app-menu-${id}`).click();
}

test.describe('securitate: XML cu cod', () => {
  test('textul din XML apare ca text în editor, tipărire, Facturi, Clienți, Produse; CSP oprește codul inline', async ({ page, context }) => {
    await context.addInitScript(() => {
      window.print = () => {};
      (window as any).__csp = [];
      document.addEventListener('securitypolicyviolation', e => (window as any).__csp.push(`${e.violatedDirective} ${e.blockedURI} ${e.sample}`));
    });
    await openApp(page);
    await page.locator('#fileInput').setInputFiles({ name: 'cod.xml', mimeType: 'text/xml', buffer: Buffer.from(xmlWithCode()) });
    await page.locator('#lineItems .line-item').first().waitFor({ state: 'attached' });

    // editor: valorile sunt exact textul din XML
    await expect(page.locator('[name="customerName"]')).toHaveValue(`CLIENT ${CODE}`);
    await expect(page.locator('[name="description0"]')).toHaveValue(`Alfa ${CODE}`);
    await expect(page.locator('[name="itemDescription0"]')).toHaveValue(`Detalii ${CODE}`);
    await expect(page.locator('[name="chargeReason0"]')).toHaveValue(`Reducere ${CODE}`);
    await expect(page.locator('#identifications0 input[name^="value_"]').first()).toHaveValue(`ALFA${CODE}`);
    await expect(page.locator('[name="unit0"]')).toHaveValue(`H${CODE}`);
    await expect(page.locator('.payment-means-row input').first()).toHaveValue(`RO08${CODE}`);
    await noCodeRan(page);

    // tipărirea (fereastră nouă, completată din editor)
    await page.locator('#btnPrintMenu').click();
    const popupP = context.waitForEvent('page');
    await page.locator('[data-action="format"][data-format="standard"]').click(); await page.locator('[data-action="print"]').click();
    const popup = await popupP;
    await expect(popup.locator('#print-items')).toContainText(`Alfa ${CODE}`);
    await expect(popup.locator('#print-customer-details img, #print-items img')).toHaveCount(0);
    await noCodeRan(popup);
    expect(await popup.evaluate(() => (window as any).__csp)).toEqual([]);
    await popup.close();

    // memoria: Facturi, Clienți (fișa), Produse (fișa)
    await page.locator('#btnSave').click();
    await waitInvoices(page, 1);
    await menu(page, 'list');
    await page.locator('#list-period').selectOption('all');
    await expect(page.locator('#list-body .list-row', { hasText: 'TST 0001' })).toContainText(`CLIENT ${CODE}`);
    await menu(page, 'clients');
    await page.locator('.cli-row').first().click();
    await expect(page.locator('#cli-card-title')).toHaveText(`CLIENT ${CODE}`);
    await menu(page, 'products');
    await expect(page.locator('.prod-row').first()).toContainText(`Alfa ${CODE}`);
    await page.locator('.prod-row', { hasText: 'Alfa' }).click();
    await expect(page.locator('#prod-card-title')).toHaveText(`Alfa ${CODE}`);
    await expect(page.locator('main img[src="x"], body img[src="x"]')).toHaveCount(0);
    await noCodeRan(page);

    // nimic din aplicație nu calcă politica; cod inline strecurat totuși nu rulează
    expect(await page.evaluate(() => (window as any).__csp)).toEqual([]);
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<img src="x" onerror="window.__inline=1">'));
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as any).__inline)).toBeUndefined();
    expect((await page.evaluate(() => (window as any).__csp)).join('\n')).toContain('script-src');
  });
});
