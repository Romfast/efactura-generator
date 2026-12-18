import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Page } from '@playwright/test';
import { localOnly, openApp, fx, setField, makeZip, trackPageErrors, expectNoErrors } from '../helpers/ui';
import { dbDump, seedDb, openBackupDialog, downloadBackup, restoreBackup } from '../helpers/appdb';

localOnly(test);

// E4 (beta-66): scadența, soldul și ✓ SPV în lista Facturi; filtrele de stare; în ⋯ „Încasare” și „SPV”;
// plăcile SPV / Sold din editor; fereastra Încasare (sumă + dată, parțial, ștergere); storno față de sold; backup.

const BASE = fs.readFileSync(fx('factura-baza.xml'), 'utf8'); // TST 0001, 10.03.2026, scadența 09.04.2026, 297,50 RON
const NOW = new Date('2026-04-20T10:00:00+03:00');

function inv(number: string, o: { date?: string; due?: string | null; payable?: string; client?: string; ref?: string } = {}) {
  let x = BASE.replace('<cbc:ID>TST 0001</cbc:ID>', `<cbc:ID>${number}</cbc:ID>`);
  if (o.date) x = x.replace('<cbc:IssueDate>2026-03-10</cbc:IssueDate>', `<cbc:IssueDate>${o.date}</cbc:IssueDate>`);
  if (o.due === null) x = x.replace(/<cbc:DueDate>[^<]*<\/cbc:DueDate>\s*/, '');
  else if (o.due) x = x.replace(/<cbc:DueDate>[^<]*</, `<cbc:DueDate>${o.due}<`);
  if (o.payable) x = x.replace(/<cbc:PayableAmount([^>]*)>[^<]*</, `<cbc:PayableAmount$1>${o.payable}<`);
  if (o.client) x = x.replaceAll('CLIENT TEST SRL', o.client);
  if (o.ref) x = x.replace('<cac:AccountingSupplierParty>', `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${o.ref}</cbc:ID></cac:InvoiceDocumentReference></cac:BillingReference><cac:AccountingSupplierParty>`);
  return x;
}

const rows = (page: Page) => page.locator('#list-body .list-row');
const row = (page: Page, n: string) => rows(page).filter({ has: page.locator('.list-num', { hasText: new RegExp(`^${n}$`) }) });
const nums = (page: Page) => page.locator('#list-body .list-row:not(.is-draft) .list-num').allTextContents();

async function start(page: Page, set: string[]) {
  await page.clock.setFixedTime(NOW);
  await openApp(page);
  await seedDb(page, set);
  await page.locator('#btnAppMenu').click();
  await page.locator('#app-menu-list').click();
  await page.locator('#list-period').selectOption('all');
}

async function menu(page: Page, n: string) {
  await row(page, n).locator('.list-more').click();
  await expect(page.locator('#list-menu')).toBeVisible();
  return page.locator('#list-menu');
}

/** ⋯ → Încasare → sumă (și dată) → Salvează. */
async function pay(page: Page, n: string, amount?: string, date?: string) {
  await (await menu(page, n)).locator('[data-act="pay"]').click();
  await expect(page.locator('#modal-pay')).toHaveClass(/is-open/);
  if (amount !== undefined) await page.locator('#pay-amount').fill(amount);
  if (date) await page.locator('#pay-date').fill(date);
  await page.locator('#btnPaySave').click();
  await expect(page.locator('#modal-pay')).not.toHaveClass(/is-open/);
}

test.describe('E4: încasări și SPV', () => {
  test('lista: scadența din XML sau data + 30 de zile, soldul (roșu restant), ✓ / — SPV, soldul total', async ({ page }) => {
    await start(page, [
      inv('TST 0001'),                                             // scadența 09.04 < 20.04: restantă
      inv('TST 0002', { date: '2026-04-10', due: null, payable: '100.00' }), // fără DueDate: 10.05.2026
    ]);
    await expect(row(page, 'TST 0001').locator('.list-due')).toHaveText('09.04.2026');
    await expect(row(page, 'TST 0002').locator('.list-due')).toHaveText('10.05.2026');
    await expect(row(page, 'TST 0001').locator('.list-sold')).toHaveText('297,50');
    await expect(row(page, 'TST 0001').locator('.list-sold')).toHaveClass(/is-over/);
    await expect(row(page, 'TST 0002').locator('.list-sold')).not.toHaveClass(/is-over/);
    await expect(row(page, 'TST 0001').locator('.list-spv')).toHaveText('—');
    await expect(page.locator('#list-sum')).toHaveText('2 facturi · total 397,50 RON');
    await expect(page.locator('#list-sold')).toHaveText(' · sold 397,50 RON');
    await page.locator('.list-pill[data-state="overdue"]').click();
    expect(await nums(page)).toEqual(['TST 0001']);
    await page.locator('.list-pill[data-state="unpaid"]').click();
    expect(await nums(page)).toEqual(['TST 0002', 'TST 0001']);
  });

  test('încasare parțială, apoi totală: 3 × 33,33 pe 99,99 dă sold 0,00 (verde), fără erori de rotunjire', async ({ page }) => {
    const errs = trackPageErrors(page);
    await start(page, [inv('TST 0001', { payable: '99.99' })]);
    await (await menu(page, 'TST 0001')).locator('[data-act="pay"]').click();
    await expect(page.locator('#pay-amount')).toHaveValue('99,99');     // propusă = soldul
    await expect(page.locator('#pay-date')).toHaveValue('2026-04-20');   // azi
    await expect(page.locator('#modal-pay-title')).toHaveText('Încasare · TST 0001');
    await expect(page.locator('#pay-ctx')).toHaveText('scadența 09.04.2026 · achitat 0,00 / 99,99');
    await expect(page.locator('#pay-list')).toBeHidden();
    await page.locator('#btnPayCancel').click();
    await pay(page, 'TST 0001', '33,33');
    await expect(row(page, 'TST 0001').locator('.list-sold')).toHaveText('66,66');
    await pay(page, 'TST 0001', '33,33');
    await pay(page, 'TST 0001'); // propusă: 33,33
    await expect(row(page, 'TST 0001').locator('.list-sold')).toHaveText('0,00');
    await expect(row(page, 'TST 0001').locator('.list-sold')).toHaveClass(/is-zero/);
    const d = await dbDump(page);
    expect(d.payments.map((p: any) => p.amount)).toEqual(['33.33', '33.33', '33.33']);
    await page.locator('.list-pill[data-state="unpaid"]').click();
    expect(await nums(page)).toEqual([]);
    await page.locator('.list-pill[data-state="overdue"]').click();
    expect(await nums(page)).toEqual([]);
    expectNoErrors(errs);
  });

  test('sumă greșită oprită; peste sold cere confirmare; o încasare se șterge din fereastră', async ({ page }) => {
    await start(page, [inv('TST 0001', { payable: '100.00' })]);
    await (await menu(page, 'TST 0001')).locator('[data-act="pay"]').click();
    await page.locator('#pay-amount').fill('abc');
    await page.locator('#btnPaySave').click();
    await expect(page.locator('#pay-err')).toHaveText('Suma trebuie să fie mai mare ca zero.');
    const dialogs: string[] = [];
    page.once('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
    await page.locator('#pay-amount').fill('150,00');
    await page.locator('#btnPaySave').click();
    await expect.poll(() => dialogs).toEqual(['Suma 150,00 e mai mare decât soldul 100,00. Salvezi totuși?']);
    await expect(page.locator('#modal-pay')).toHaveClass(/is-open/);
    await page.locator('#pay-amount').fill('40,00');
    await page.locator('#pay-date').fill('2026-04-15');
    await page.locator('#btnPaySave').click();
    await expect(row(page, 'TST 0001').locator('.list-sold')).toHaveText('60,00');

    await (await menu(page, 'TST 0001')).locator('[data-act="pay"]').click();
    await expect(page.locator('#pay-ctx')).toContainText('achitat 40,00 / 100,00');
    await expect(page.locator('#pay-list .pay-item')).toHaveText(['15.04.202640,00✕']);
    await page.locator('#pay-list [data-pay-del]').click();
    await expect(page.locator('#pay-list')).toBeHidden();
    await expect(page.locator('#pay-ctx')).toContainText('achitat 0,00 / 100,00');
    await expect(row(page, 'TST 0001').locator('.list-sold')).toHaveText('100,00');
    expect((await dbDump(page)).payments).toEqual([]);
  });

  test('SPV din ⋯: „Netrimisă” → atingere → „Trimisă”, ✓ în listă, filtrul Netrimise SPV', async ({ page }) => {
    await start(page, [inv('TST 0001'), inv('TST 0002', { date: '2026-04-01' })]);
    const m = await menu(page, 'TST 0001');
    await expect(m.locator('[data-act="spv"]')).toHaveText('SPVNetrimisă');
    await expect(m.locator('[data-act="pay"]')).toHaveText('Încasare297,50 ›');
    await m.locator('[data-act="spv"]').click();
    await expect(m.locator('[data-act="spv"] .list-menu__val')).toHaveText('Trimisă');
    await expect(m.locator('[data-act="spv"] .list-menu__val')).toHaveClass(/is-on/);
    await expect(row(page, 'TST 0001').locator('.list-spv')).toHaveText('✓');
    const d = await dbDump(page);
    expect(d.invoices.find((i: any) => i.number === 'TST 0001').anaf.sent).toBe(true);
    await page.keyboard.press('Escape');
    await page.locator('.list-pill[data-state="nospv"]').click();
    expect(await nums(page)).toEqual(['TST 0002']);
    await (await menu(page, 'TST 0002')).locator('[data-act="spv"]').click();
    await page.keyboard.press('Escape');
    await expect.poll(() => nums(page)).toEqual([]);
  });

  test('storno față de sold: parțial scade din sold, total îl aduce la 0; storno-ul n-are sold și nici „Încasare”', async ({ page }) => {
    await start(page, [
      inv('TST 0001', { payable: '100.00' }),
      inv('TST 0002', { date: '2026-03-12', payable: '-40.00', ref: 'TST 0001' }),
    ]);
    await expect(row(page, 'TST 0001').locator('.list-sold')).toHaveText('60,00');
    await expect(row(page, 'TST 0002').locator('.list-sold')).toHaveText('');
    await expect(page.locator('#list-sold')).toHaveText(' · sold 60,00 RON');
    const m = await menu(page, 'TST 0002');
    await expect(m.locator('[data-act="pay"]')).toHaveCount(0);
    await expect(m.locator('[data-act="spv"]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await openBackupDialog(page);
    await restoreBackup(page, await makeZip({ 'facturi/3.xml': inv('TST 0003', { date: '2026-03-13', payable: '-60.00', ref: 'TST 0001' }) }));
    await page.locator('#btnBackupClose').click();
    await page.locator('#btnAppMenu').click();
    await page.locator('#app-menu-list').click();
    await page.locator('#list-period').selectOption('all');
    await expect(row(page, 'TST 0001').locator('.list-sold')).toHaveText('0,00');
    await page.locator('.list-pill[data-state="unpaid"]').click();
    expect(await nums(page)).toEqual([]);
  });

  test('editor: plăcile SPV și Sold; atingerea comută SPV, „Încasare ›” încasează; facturile noi nu au plăci', async ({ page }) => {
    await start(page, [inv('TST 0001')]);
    await expect(page.locator('#app-state')).toBeHidden();
    await row(page, 'TST 0001').click();
    const tiles = page.locator('#app-state');
    await expect(tiles).toBeVisible();
    await expect(tiles.locator('[data-tile="spv"] .app-tile__val')).toHaveText('Netrimisă');
    await expect(tiles.locator('[data-tile="pay"] .app-tile__val')).toHaveText('297,50');
    await expect(tiles.locator('[data-tile="pay"] .app-tile__val')).toHaveClass(/is-over/);
    await tiles.locator('[data-tile="spv"]').click();
    await expect(tiles.locator('[data-tile="spv"] .app-tile__val')).toHaveText('Trimisă');
    await tiles.locator('[data-tile="pay"]').click();
    await page.locator('#pay-amount').fill('97,50');
    await page.locator('#btnPaySave').click();
    await expect(tiles.locator('[data-tile="pay"] .app-tile__val')).toHaveText('200,00');
    // factura trimisă, salvată din nou: întâi confirmare (deja din E1), starea și încasările rămân
    const asked: string[] = [];
    page.once('dialog', d => { asked.push(d.message()); d.accept(); });
    await setField(page, 'invoiceNote', 'modificată');
    await page.locator('#btnSave').click();
    await expect.poll(() => asked).toEqual(['Factura TST 0001 e marcată „Trimisă ANAF”. Înlocuiești în memorie factura trimisă cu XML-ul nou?']);
    await expect.poll(async () => (await dbDump(page)).invoices[0].xml.includes('modificată')).toBe(true);
    const d = await dbDump(page);
    expect(d.invoices[0].anaf.sent).toBe(true);
    expect(d.payments).toHaveLength(1);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#btnGenerateInvoice').click();
    await expect(tiles).toBeHidden();
  });

  test('încasările și starea SPV intră în backup și se restaurează legate de factură', async ({ page, browser }) => {
    await start(page, [inv('TST 0001', { payable: '100.00' })]);
    await pay(page, 'TST 0001', '25,00');
    await (await menu(page, 'TST 0001')).locator('[data-act="spv"]').click();
    await page.keyboard.press('Escape');
    await openBackupDialog(page);
    const { buffer } = await downloadBackup(page);

    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await p2.clock.setFixedTime(NOW);
    await openApp(p2);
    await openBackupDialog(p2);
    await restoreBackup(p2, buffer);
    await p2.locator('#btnBackupClose').click();
    await p2.locator('#btnAppMenu').click();
    await p2.locator('#app-menu-list').click();
    await p2.locator('#list-period').selectOption('all');
    await expect(row(p2, 'TST 0001').locator('.list-sold')).toHaveText('75,00');
    await expect(row(p2, 'TST 0001').locator('.list-spv')).toHaveText('✓');
    const d = await dbDump(p2);
    expect(d.payments[0].invoiceId).toBe(d.invoices[0].id);
    await ctx.close();
  });
});
