import { test, expect } from '../helpers/test';
import type { Page } from '@playwright/test';
import { localOnly, openApp, fx, loadXmlFile } from '../helpers/ui';
import { waitInvoices } from '../helpers/appdb';

localOnly(test);

// beta-83: Stornează din antet, pe factura deschisă = storno nou (ca ⋯ Stornează din listă), nu negarea facturii pe loc.
// Numărul: următorul din ⚙ Numerotare când factura e din seria aplicației; altfel același număr + „S”.
// Înainte: același număr, Salvează rămânea „Salvată” (inactiv), iar salvarea ar fi înlocuit originalul.

const series = (page: Page, serie: string, contor: number) =>
  page.evaluate(([s, c]) => localStorage.setItem('efactura.sequence.v1', JSON.stringify({ serie: s, an: 2026, contor: c, includeAn: false, cifre: 4 })), [serie, contor] as const);
const field = (page: Page, n: string) => page.locator(`[name="${n}"]`);

async function savedFixture(page: Page) {
  await page.clock.setFixedTime(new Date('2026-12-19T10:00:00+02:00'));
  await openApp(page);
  await loadXmlFile(page, fx('factura-baza.xml'));
  await page.locator('#btnSave').click();
  await expect(page.locator('#btnSave')).toHaveClass(/is-saved/);
}

test('factura salvată din seria aplicației: Stornează → număr următor, data de azi, nesalvată; salvarea păstrează originalul', async ({ page }) => {
  await savedFixture(page);
  await series(page, 'TST', 2);
  await page.getByRole('button', { name: 'Stornează' }).click();
  await expect(field(page, 'invoiceNumber')).toHaveValue('TST 0002');
  await expect(field(page, 'issueDate')).toHaveValue('19.12.2026');
  await expect(field(page, 'billingRefId')).toHaveValue('TST 0001');
  await expect(field(page, 'billingRefDate')).toHaveValue('10.03.2026');
  await expect(field(page, 'quantity0')).toHaveValue('-2,00');
  await expect(page.locator('#btnSave')).toBeEnabled();
  await expect(page.locator('#btnSave')).toHaveText('Salvează');
  await expect(page.locator('#app-crumb')).toContainText('TST 0002'); // beta-92: numărul din formular, nu „Factură nouă”
  await expect(page.locator('.app-band[data-band="storno"]')).toContainText('Storno pentru TST 0001 din 10.03.2026');
  await page.locator('#btnSave').click();
  const d = await waitInvoices(page, 2);
  expect(d.find((i: any) => i.number === 'TST 0001').totals.payable).toBe('297.50');
  expect(d.find((i: any) => i.number === 'TST 0002')).toMatchObject({ billingRef: 'TST 0001', totals: { payable: '-297.50' } });
  await expect(page.locator('.app-band[data-band="storno"]')).toHaveCount(0);
});

test('XML din alt program (altă serie): același număr + S; din bandă se trece pe numărul următor și înapoi', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T10:00:00+02:00'));
  await openApp(page);
  await series(page, 'RFT', 7);
  await loadXmlFile(page, fx('factura-baza.xml'));
  await page.getByRole('button', { name: 'Stornează' }).click();
  await expect(field(page, 'invoiceNumber')).toHaveValue('TST 0001S');
  await expect(page.locator('#btnSave')).toBeEnabled();
  const bandEl = page.locator('.app-band[data-band="storno"]');
  await bandEl.getByRole('button', { name: 'Număr nou: RFT 0007' }).click();
  await expect(field(page, 'invoiceNumber')).toHaveValue('RFT 0007');
  await bandEl.getByRole('button', { name: 'TST 0001S' }).click();
  await expect(field(page, 'invoiceNumber')).toHaveValue('TST 0001S');
});

test('Renunță: revine factura stornată, neschimbată și salvată', async ({ page }) => {
  await savedFixture(page);
  await page.getByRole('button', { name: 'Stornează' }).click();
  await expect(field(page, 'quantity0')).toHaveValue('-2,00');
  await page.locator('.app-band[data-band="storno"]').getByRole('button', { name: 'Renunță' }).click();
  await expect(field(page, 'invoiceNumber')).toHaveValue('TST 0001');
  await expect(field(page, 'issueDate')).toHaveValue('10.03.2026');
  await expect(field(page, 'quantity0')).toHaveValue('2,00');
  await expect(field(page, 'billingRefId')).toHaveValue('');
  await expect(page.locator('#btnSave')).toHaveClass(/is-saved/);
  await expect(page.locator('.app-band[data-band="storno"]')).toHaveCount(0);
});
