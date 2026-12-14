import { test, expect } from '../helpers/test';
import { localOnly, openApp, saveXml, xmlTexts, fx } from '../helpers/app';
import { readFileSync } from 'fs';

localOnly(test);

// București: CityName trebuie să fie SECTOR1..SECTOR6 (BR-RO-100), indiferent cum vine scris.
test('XML cu oraș "Bucuresti Sectorul 2" în RO-B: Oraș devine SECTOR2 și se salvează așa', async ({ page }) => {
  const xml = readFileSync(fx('factura-baza.xml'), 'utf8')
    .replace('<cbc:CityName>SECTOR1</cbc:CityName>', '<cbc:CityName>Bucuresti Sectorul 2</cbc:CityName>');
  await openApp(page);
  await page.locator('#fileInput').setInputFiles({ name: 'b.xml', mimeType: 'text/xml', buffer: Buffer.from(xml, 'utf8') });
  await page.locator('#lineItems .line-item').first().waitFor({ state: 'visible', timeout: 15000 });

  await expect(page.locator('select[name="supplierCity"]')).toHaveValue('SECTOR2');
  const { xml: out } = await saveXml(page);
  const cities = await xmlTexts(page, out, 'AccountingSupplierParty PostalAddress > CityName');
  expect(cities[0]).toBe('SECTOR2');
});

// Județ înaintea orașului: întâi alegi județul (București → Oraș devine lista de sectoare).
test('Județ apare înaintea câmpului Oraș la furnizor, client și livrare', async ({ page }) => {
  await openApp(page);
  for (const party of ['supplier', 'customer', 'delivery']) {
    const countyFirst = await page.evaluate((p) => {
      const county = document.querySelector(`[name="${p}CountrySubentity"]`)!;
      const city = document.querySelector(`[name="${p}City"]`)!;
      return !!(county.compareDocumentPosition(city) & Node.DOCUMENT_POSITION_FOLLOWING);
    }, party);
    expect(countyFirst, party).toBe(true);
  }
});
