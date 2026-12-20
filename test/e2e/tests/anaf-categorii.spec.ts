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

// 20.12.2026: matricea tipurilor de TVA. Pentru fiecare categorie × furnizor cu/fără RO × client cu/fără RO / din UE:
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
  // clientul: român cu / fără RO și firmă din altă țară UE (cod TVA DE…, țara Germania) — cazul real la K (20.12.2026)
  const CUSTOMERS = [
    { vat: 'RO12345674' },
    { vat: '12345674' },
    { vat: 'DE123456788', country: 'DE', city: 'Hamburg' },
  ];
  for (const cat of ['S', 'Z', 'E', 'AE', 'K', 'G', 'O']) {
    for (const sup of ['RO76543210', '76543210']) {
      for (const cus of CUSTOMERS) {
        test(`${cat} · furnizor ${sup} · client ${cus.vat}`, async ({ page, request }) => {
          await openWithFixture(page);
          await setAllLines(page, cat);
          if (cat === 'K') await fillDelivery(page);
          await setField(page, 'supplierVAT', sup);
          if (cus.country) {
            await page.locator('[name="customerCountry"]').selectOption(cus.country);
            await setField(page, 'customerCity', cus.city!);
          }
          await setField(page, 'customerVAT', cus.vat);
          await recalc(page);
          const local = await blocking(page);
          // și câmpurile: nicio eroare la câmp (ex. „CIF invalid” sub Cod TVA) când ANAF acceptă
          const fieldErrs = await page.locator('#invoiceForm .invalid[name]').evaluateAll(els => els.map(e => (e as HTMLInputElement).name));
          const r = await anafValidate(request, await formXml(page));
          const msg = `aplicația: [${local.join(', ')}] câmpuri: [${fieldErrs.join(', ')}] · ANAF ${r.stare}:\n${fmt(r)}`;
          // clientul străin: validarea ANAF caută CUI-ul în registrul român (ERRIdentif), la trimitere ROA pune extern=DA;
          // restul regulilor trebuie să fie aceleași în aplicație și la ANAF
          const anafErrs = r.errors.filter(e => !(cus.country && e.cod === 'ERRIdentif'));
          if (cus.country && anafErrs.length === 0) expect(r.errors.map(e => e.cod), msg).toEqual(['ERRIdentif']);
          expect(local.length === 0, msg).toBe(anafErrs.length === 0);
          if (anafErrs.length === 0) expect(fieldErrs, msg).toEqual([]);
        });
      }
    }
  }
});
