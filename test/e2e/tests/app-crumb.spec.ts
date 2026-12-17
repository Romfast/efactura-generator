import { test, expect } from '../helpers/test';
import type { Page } from '@playwright/test';
import { localOnly, openWithFixture, setField } from '../helpers/app';
import { waitInvoices } from '../helpers/appdb';

localOnly(test);

// Breadcrumb sub antet (beta-61): „Facturi › TST 0001” în editor, „Facturi ← TST 0001” în listă.
// Decis 17.12.2026: varianta A, „Factură nouă” până la salvare, link înapoi din listă.

const crumb = (page: Page) => page.locator('#app-crumb');

async function expectEditorCrumb(page: Page, invoice: string) {
  await expect(crumb(page)).toBeVisible();
  await expect(crumb(page)).toHaveText(`Facturi›${invoice}`);
  await expect(crumb(page).locator('[aria-current="page"]')).toHaveText(invoice);
}

test.describe('breadcrumb Facturi', () => {
  test('nesalvată = „Factură nouă”; după Salvează = numărul; modificată tot numărul; Factură Nouă din nou „Factură nouă”', async ({ page }) => {
    await openWithFixture(page);
    await expectEditorCrumb(page, 'Factură nouă');
    await page.locator('#btnSave').click();
    await waitInvoices(page, 1);
    await expectEditorCrumb(page, 'TST 0001');
    await setField(page, 'invoiceNote', 'modificat');
    await expectEditorCrumb(page, 'TST 0001');
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#btnGenerateInvoice').click();
    await expectEditorCrumb(page, 'Factură nouă');
  });

  test('„Facturi” deschide lista; în listă „← TST 0001” întoarce la aceeași factură, fără reîncărcare', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('#btnSave').click();
    await waitInvoices(page, 1);
    await setField(page, 'invoiceNote', 'nesalvat inca');
    await crumb(page).getByRole('link', { name: 'Facturi' }).click();
    await expect(page.locator('#app-list')).toBeVisible();
    await expect(page.locator('#invoiceForm')).toBeHidden();
    await expect(crumb(page).locator('[aria-current="page"]')).toHaveText('Facturi');
    await expect(page.locator('#app-menu-list')).toHaveAttribute('aria-current', 'page');
    await crumb(page).getByRole('link', { name: '← TST 0001' }).click();
    await expect(page.locator('#invoiceForm')).toBeVisible();
    await expect(page.locator('[name="invoiceNote"]')).toHaveValue('nesalvat inca');
    await expect(page.locator('#btnSave')).toHaveText('Salvează');
    await expectEditorCrumb(page, 'TST 0001');
  });

  test('deschisă din listă = numărul ei; Duplică = „Factură nouă”', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('#btnSave').click();
    await waitInvoices(page, 1);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#btnGenerateInvoice').click();
    await crumb(page).getByRole('link', { name: 'Facturi' }).click();
    await expect(crumb(page).getByRole('link')).toHaveText('← Factură nouă');
    await page.locator('#list-period').selectOption('all');
    await page.locator('#list-body .list-row', { hasText: 'TST 0001' }).click();
    await expectEditorCrumb(page, 'TST 0001');
    await crumb(page).getByRole('link', { name: 'Facturi' }).click();
    await page.locator('#list-period').selectOption('all');
    await page.locator('#list-body .list-row', { hasText: 'TST 0001' }).locator('.list-more').click();
    await page.locator('#list-menu [data-act="dup"]').click();
    await expectEditorCrumb(page, 'Factură nouă');
  });
});

test.describe('telefon: breadcrumb', () => {
  test.use({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });

  test('bara stă sub antet, „Facturi” are 44px pentru deget', async ({ page }) => {
    await openWithFixture(page);
    const link = crumb(page).getByRole('link', { name: 'Facturi' });
    await expect(link).toBeVisible();
    const lb = (await link.boundingBox())!;
    const hb = (await page.locator('.container > .header').boundingBox())!;
    expect(lb.height).toBeGreaterThanOrEqual(44);
    expect(lb.y).toBeGreaterThanOrEqual(hb.y + hb.height);
    await link.click();
    await expect(page.locator('#app-list')).toBeVisible();
  });
});

test('lista Facturi stă sub breadcrumb (bara rămâne sus, sub antet)', async ({ page }) => {
  await openWithFixture(page);
  await crumb(page).getByRole('link', { name: 'Facturi' }).click();
  await expect(page.locator('#app-list')).toBeVisible();
  const cb = (await crumb(page).boundingBox())!;
  const lb = (await page.locator('#app-list').boundingBox())!;
  expect(cb.y + cb.height).toBeLessThanOrEqual(lb.y);
});

test('pagina Facturi nu arată panoul de erori al facturii din editor', async ({ page }) => {
  await openWithFixture(page);
  await setField(page, 'customerName', '');
  await expect(page.locator('#br-panel')).toBeVisible();
  await crumb(page).getByRole('link', { name: 'Facturi' }).click();
  await expect(page.locator('#app-list')).toBeVisible();
  await expect(page.locator('#br-panel')).toBeHidden();
  await crumb(page).getByRole('link', { name: /^← / }).click();
  await expect(page.locator('#br-panel')).toBeVisible();
});
