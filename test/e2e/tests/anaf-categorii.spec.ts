import { test, expect } from '../helpers/test';
import type { Page } from '@playwright/test';
import { localOnly, openWithFixture, setField, setLineVat, recalc } from '../helpers/ui';
import { anafValidate, fmt } from '../helpers/anaf';

localOnly(test);
test.setTimeout(120_000);

async function setAllLines(page: Page, vatType: string) {
  const n = await page.locator('#lineItems .line-item').count();
  for (let i = 0; i < n; i++) await setLineVat(page, i, vatType);
  await recalc(page);
}

async function fillDelivery(page: Page) {
  await page.locator('#btnToggleDelivery').click();
  await setField(page, 'deliveryDate', '12.03.2026');
  await page.locator('[name="deliveryCountry"]').selectOption('DE');
  await setField(page, 'deliveryAddress', 'Lagerstrasse 5');
  await setField(page, 'deliveryCity', 'Hamburg');
  await setField(page, 'deliverySubdivision', 'DE-HH');
}

// 20.12.2026: matricea tipurilor de TVA. Pentru fiecare categorie × furnizor cu/fără RO × client cu/fără RO:
// „fără erori în aplicație” trebuie să însemne „ANAF acceptă”, iar o respingere ANAF trebuie să apară și în aplicație
// (așa a scăpat BR-IC-02: K cu client fără prefix arăta „fără erori”, ANAF respingea).
const blocking = (page: Page) =>
  page.locator('#br-panel-body :is(.br-panel__item--fatal, .br-panel__item--error) .br-panel__item-code').allTextContents();

/** XML-ul formularului, ca la „Generează XML”, dar fără blocarea de la validare (vrem și cazurile cu erori). */
const formXml = (page: Page) => page.evaluate(() => {
  const api = (window as any).efacturaApi;
  const doc = api.currentInvoiceCopy();
  api.fillXmlFromForm(doc);
  return new XMLSerializer().serializeToString(doc);
});

test.describe('matrice categorii TVA: aplicația și ANAF spun același lucru', () => {
  for (const cat of ['S', 'Z', 'E', 'AE', 'K', 'G', 'O']) {
    for (const sup of ['RO76543210', '76543210']) {
      for (const cus of ['RO12345674', '12345674']) {
        test(`${cat} · furnizor ${sup} · client ${cus}`, async ({ page, request }) => {
          await openWithFixture(page);
          await setAllLines(page, cat);
          if (cat === 'K') await fillDelivery(page);
          await setField(page, 'supplierVAT', sup);
          await setField(page, 'customerVAT', cus);
          await recalc(page);
          const local = await blocking(page);
          const r = await anafValidate(request, await formXml(page));
          expect(local.length === 0, `aplicația: [${local.join(', ')}] · ANAF ${r.stare}:\n${fmt(r)}`).toBe(r.stare === 'ok');
        });
      }
    }
  }
});
