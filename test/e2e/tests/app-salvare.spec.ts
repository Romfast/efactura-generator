import { test, expect } from '../helpers/test';
import type { Page } from '@playwright/test';
import { localOnly, openApp, openWithFixture, saveXml, setField } from '../helpers/app';
import { dbDump, waitInvoices } from '../helpers/appdb';

localOnly(test);

// „Salvează” (în memorie, fără fișier, merge și cu erori) și „Generează XML” (verifică, descarcă, salvează).
// docs/plan-salveaza-genereaza-xml.md, varianta A.

const btnSave = (page: Page) => page.locator('#btnSave');
const inv = async (page: Page, number = 'TST 0001') => (await dbDump(page)).invoices.find((i: any) => i.number === number);

/** Numără descărcările cât rulează fn. */
async function downloads(page: Page, fn: () => Promise<void>) {
  let n = 0;
  const on = () => { n++; };
  page.on('download', on);
  try { await fn(); await page.waitForTimeout(300); } finally { page.off('download', on); }
  return n;
}

async function expectSaved(page: Page, saved: boolean) {
  await expect(btnSave(page)).toHaveText(saved ? '✓ Salvată' : 'Salvează');
  if (saved) await expect(btnSave(page)).toBeDisabled(); else await expect(btnSave(page)).toBeEnabled();
}

async function openList(page: Page) {
  await page.locator('#btnAppMenu').click();
  await page.locator('#app-menu-list').click();
  await page.locator('#list-period').selectOption('all');
}

test.describe('Salvează și Generează XML', () => {
  test('Salvează: în memorie, fără fișier; butonul arată starea (salvată / modificată)', async ({ page }) => {
    await openWithFixture(page);
    await expectSaved(page, false);
    expect(await downloads(page, () => btnSave(page).click())).toBe(0);
    await waitInvoices(page, 1);
    await expectSaved(page, true);
    await expect(page.locator('.toast', { hasText: 'Factura TST 0001 a fost salvată (1 factură)' })).toBeVisible();
    expect(await inv(page)).toMatchObject({ xmlGenerated: false, errors: 0 });

    await setField(page, 'invoiceNote', 'modificat');
    await expectSaved(page, false);
    await btnSave(page).click();
    await expectSaved(page, true);
    await expect.poll(async () => (await inv(page)).xml).toContain('modificat');
    expect((await dbDump(page)).invoices).toHaveLength(1);
  });

  test('Generează XML: descarcă, salvează automat, butonul devine „✓ Salvată”; XML-ul din memorie = fișierul', async ({ page }) => {
    await openWithFixture(page);
    const { xml } = await saveXml(page);
    await waitInvoices(page, 1);
    await expectSaved(page, true);
    expect(await inv(page)).toMatchObject({ xml, xmlGenerated: true, errors: 0 });
    // Salvează fără schimbări după generare: tot „cu XML”
    await setField(page, 'invoiceNote', 'altceva');
    await setField(page, 'invoiceNote', '');
    await btnSave(page).click();
    await expectSaved(page, true);
    await expect.poll(async () => (await inv(page)).updatedAt).not.toBe(undefined);
    expect((await inv(page)).xmlGenerated).toBe(true);
    // modificată după generare și salvată: „Fără XML”
    await setField(page, 'invoiceNote', 'dupa generare');
    await btnSave(page).click();
    await expect.poll(async () => (await inv(page)).xmlGenerated).toBe(false);
  });

  test('cu erori: Salvează merge (cip „Cu erori”, „Fără XML”); Generează XML nu descarcă și nu schimbă memoria', async ({ page }) => {
    await openWithFixture(page);
    await setField(page, 'customerName', '');
    await btnSave(page).click();
    await waitInvoices(page, 1);
    await expectSaved(page, true);
    const saved = await inv(page);
    expect(saved.errors).toBeGreaterThan(0);
    expect(saved.xmlGenerated).toBe(false);
    await expect(page.locator('.toast', { hasText: 'a fost salvată' }).locator('.toast-sub')).toContainText('XML-ul se generează după corectare.');

    page.on('dialog', d => d.dismiss());
    expect(await downloads(page, () => page.getByRole('button', { name: 'Generează XML' }).click())).toBe(0);
    expect((await inv(page)).updatedAt).toBe(saved.updatedAt);

    await openList(page);
    const row = page.locator('#list-body .list-row', { hasText: 'TST 0001' });
    await expect(row.locator('.list-chip.is-err')).toHaveText('Cu erori');
    await expect(row.locator('.list-chip.is-noxml')).toHaveText('Fără XML');
  });

  test('fără număr: Salvează cere numărul, nu salvează nimic', async ({ page }) => {
    await openWithFixture(page);
    await setField(page, 'invoiceNumber', '');
    await btnSave(page).click();
    await expect(page.locator('.toast', { hasText: 'Completați numărul facturii înainte de salvare.' })).toBeVisible();
    await expect(page.locator('[name="invoiceNumber"]')).toBeFocused();
    await page.waitForTimeout(300);
    expect((await dbDump(page)).invoices).toEqual([]);
  });

  test('contorul seriei crește la prima salvare', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-03-15T10:00:00+02:00'));
    await openWithFixture(page);
    await page.evaluate(() => localStorage.setItem('efactura.sequence.v1', JSON.stringify({ serie: 'TST', an: 2026, contor: 7, includeAn: true, cifre: 4 })));
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#seq-keep').check();
    await page.locator('#btnGenerateInvoice').click();
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('TST 20260007');
    await expectSaved(page, false);
    await btnSave(page).click();
    await waitInvoices(page, 1);
    const seq = await page.evaluate(() => JSON.parse(localStorage.getItem('efactura.sequence.v1')!));
    expect(seq.contor).toBe(8);
  });

  test('deschisă din listă = „✓ Salvată”; Duplică și Factură Nouă = „Salvează”', async ({ page }) => {
    await openWithFixture(page);
    await btnSave(page).click();
    await waitInvoices(page, 1);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#btnGenerateInvoice').click();
    await expectSaved(page, false);
    await openList(page);
    await page.locator('#list-body .list-row', { hasText: 'TST 0001' }).click();
    await expectSaved(page, true);
    await openList(page);
    await page.locator('#list-body .list-row', { hasText: 'TST 0001' }).locator('.list-more').click();
    await page.locator('#list-menu [data-act="dup"]').click();
    await expectSaved(page, false);
  });
});

test.describe('Salvează fără memorie', () => {
  test('memoria indisponibilă: Salvează nu reușește, factura rămâne nesalvată (avertismentul la ieșire rămâne)', async ({ page }) => {
    await page.addInitScript(() => { (IDBFactory.prototype as any).open = () => { throw new DOMException('blocat', 'InvalidStateError'); }; });
    await openWithFixture(page);
    await setField(page, 'invoiceNote', 'ceva');
    expect(await page.evaluate(() => (window as any).efacturaApi.isUnsaved())).toBe(true);
    await btnSave(page).click();
    await expect(page.locator('.toast', { hasText: 'Factura nu a putut fi salvată' })).toBeVisible();
    await expectSaved(page, false);
    expect(await page.evaluate(() => (window as any).efacturaApi.isUnsaved())).toBe(true);
  });
});

test.describe('telefon: Salvează în bara de jos', () => {
  test.use({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });

  test('„Salvează” și „Generează XML” în bara de jos; starea se schimbă la salvare', async ({ page }) => {
    await openWithFixture(page);
    const store = page.locator('.m-bar .m-bar-store');
    await expect(store).toBeVisible();
    await expect(store).toHaveAccessibleName('Salvează');
    await expect(page.locator('.m-bar').getByRole('button', { name: 'Generează XML' })).toBeVisible();
    await expect(page.locator('#btnSave')).toBeHidden();
    await store.click();
    await waitInvoices(page, 1);
    await expect(store).toHaveAccessibleName('Salvată');
    await expect(store).toHaveClass(/is-saved/);
  });
});
