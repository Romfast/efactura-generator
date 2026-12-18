import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Page } from '@playwright/test';
import { localOnly, openApp, fx, loadXmlFile, saveXml, trackPageErrors, expectNoErrors } from '../helpers/ui';
import { dbDump, seedDb, meta } from '../helpers/appdb';

localOnly(test);

// E5 (beta-67): facturi recurente. „Repetă” în Factură Nouă (Lunar / Trimestrial / Anual / Personalizat…) și în ⋯;
// banda „N facturi recurente de emis”, fereastra cu bife, emiterea una câte una (Salvează XML și următoarea / Sari peste),
// lanțul (factura nouă preia regula), data facturii = data programată.

const BASE = fs.readFileSync(fx('factura-baza.xml'), 'utf8'); // TST 0001, 10.03.2026, scadența 09.04.2026, 297,50 RON

function inv(number: string, o: { date?: string; due?: string; client?: string } = {}) {
  let x = BASE.replace('<cbc:ID>TST 0001</cbc:ID>', `<cbc:ID>${number}</cbc:ID>`);
  if (o.date) x = x.replace('<cbc:IssueDate>2026-03-10</cbc:IssueDate>', `<cbc:IssueDate>${o.date}</cbc:IssueDate>`);
  if (o.due) x = x.replace(/<cbc:DueDate>[^<]*</, `<cbc:DueDate>${o.due}<`);
  if (o.client) x = x.replaceAll('CLIENT TEST SRL', o.client);
  return x;
}

const byNum = (d: any, n: string) => d.invoices.find((i: any) => i.number === n);

async function openList(page: Page) {
  await page.locator('#btnAppMenu').click();
  await page.locator('#app-menu-list').click();
  await page.locator('#list-period').selectOption('all');
}

async function menu(page: Page, n: string) {
  await page.locator('#list-body .list-row').filter({ has: page.locator('.list-num', { hasText: new RegExp(`^${n}$`) }) }).locator('.list-more').click();
  await expect(page.locator('#list-menu')).toBeVisible();
  return page.locator('#list-menu');
}

/** Regulile și încasările puse direct în memorie (factura `n` → regula, plătită integral sau nu). */
async function setRules(page: Page, rules: Record<string, { next: string; day?: number | 'last'; n?: number; unit?: string; paid?: boolean }>) {
  await page.evaluate(async (rules) => {
    const db = await import('/js/app/db.js');
    await db.tx(['invoices', 'payments'], 'readwrite', async (s: any) => {
      for (const r of await db.req(s.invoices.getAll())) {
        const o = (rules as any)[r.number];
        if (!o) continue;
        await db.req(s.invoices.put({ ...r, recurring: { n: o.n || 1, unit: o.unit || 'month', day: o.day ?? 2, next: o.next } }));
        if (o.paid) await db.req(s.payments.put({ id: 'p-' + r.id, invoiceId: r.id, date: r.issueDate, amount: r.totals.payable, method: '', doc: '' }));
      }
    });
  }, rules);
}

/** Aplicația deschisă la `now`, cu facturile `set` în memorie, regulile `rules` și seria RFT cu contorul `contor`. */
async function start(page: Page, now: string, set: string[], rules: Parameters<typeof setRules>[1], contor = 7) {
  await page.clock.setFixedTime(new Date(now));
  await openApp(page);
  await seedDb(page, set);
  await setRules(page, rules);
  await page.evaluate((c) => localStorage.setItem('efactura.sequence.v1', JSON.stringify({ serie: 'RFT', an: 2026, contor: c, includeAn: true, cifre: 4 })), contor);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).efacturaApp);
}

async function saveNext(page: Page) {
  const dl = page.waitForEvent('download', { timeout: 8000 });
  await page.locator('#btnRecNext').click();
  await dl;
}

test.describe('E5: facturi recurente', () => {
  test('datele: ziua 31 în luni scurte, ultima zi, la 2 săptămâni, anual din 29.02, ziua 1, eticheta', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(async () => {
      const { _test: t } = await import('/js/app/recurring.js');
      const m = (n: number, day: any) => ({ n, unit: 'month', day });
      return {
        feb: t.nextAfter('2026-01-31', m(1, 31)),
        mar: t.nextAfter('2026-02-28', m(1, 31)),
        last: t.nextAfter('2026-03-15', m(1, 'last')),
        last2: t.nextAfter('2026-03-31', m(2, 'last')),
        weeks: t.nextAfter('2026-03-15', { n: 2, unit: 'week', day: null }),
        days: t.nextAfter('2026-12-30', { n: 10, unit: 'day', day: null }),
        leap: t.nextAfter('2024-02-29', { n: 1, unit: 'year', day: 29 }),
        first: t.nextAfter('2026-03-10', m(3, 1)),
        fixed: t.fix(m(1, null), '2026-03-10'),
        labels: [m(1, 1), m(3, 1), { n: 1, unit: 'year' }, { n: 2, unit: 'week' }, { n: 1, unit: 'week' }, null].map(t.repLabel),
      };
    });
    expect(r).toEqual({
      feb: '2026-02-28', mar: '2026-03-31', last: '2026-03-31', last2: '2026-05-31', weeks: '2026-03-29', days: '2027-01-09',
      leap: '2025-02-28', first: '2026-06-01', // trimestrial: lunile martie + 3k, ziua 1 de după 10.03
      fixed: { n: 1, unit: 'month', day: 10, next: '2026-04-10' },
      labels: ['Lunar', 'Trimestrial', 'Anual', 'La 2 săptămâni', 'Săptămânal', 'Nu'],
    });
  });

  test('Repetă: placa din editor → Lunar; ⋯ → la 2 luni, ultima zi; la 2 săptămâni; Nu se mai repetă', async ({ page }) => {
    const errs = trackPageErrors(page);
    await page.clock.setFixedTime(new Date('2026-03-10T10:00:00+02:00'));
    await openApp(page);
    await loadXmlFile(page, fx('factura-baza.xml'));
    const tile = page.locator('.app-tile[data-tile="rep"]');
    await expect(tile).toHaveCount(0); // nesalvată: fără plăci
    await page.locator('#btnSave').click();
    await expect(tile).toContainText('Nu');
    await tile.click();
    await expect(page.locator('#modal-rep')).toHaveClass(/is-open/);
    await expect(page.locator('#btnRepStop')).toBeHidden(); // nu se repetă încă
    await expect(page.locator('#rep-next')).toHaveText('Următoarea: 10.04.2026, apoi 10.05.2026');
    await page.locator('#btnRepSave').click();
    await expect(tile).toContainText('Lunar');
    await expect.poll(async () => byNum(await dbDump(page), 'TST 0001')?.recurring)
      .toEqual({ n: 1, unit: 'month', day: 10, next: '2026-04-10' });

    await openList(page);
    let m = await menu(page, 'TST 0001');
    await expect(m.locator('[data-act="rep"]')).toHaveText('RepetăLunar ›');
    await m.locator('[data-act="rep"]').click();
    await expect(page.locator('#modal-rep')).toHaveClass(/is-open/);
    await expect(page.locator('#btnRepStop')).toBeVisible();
    await page.locator('#rep-n').fill('2');
    await page.locator('#rep-day').selectOption('last');
    await expect(page.locator('#rep-next')).toHaveText('Următoarea: 31.03.2026, apoi 31.05.2026');
    await page.locator('#rep-n').fill('0');
    await page.locator('#btnRepSave').click();
    await expect(page.locator('#rep-err')).toHaveText('Numărul trebuie să fie între 1 și 999.');
    await page.locator('#rep-n').fill('2');
    await page.locator('#btnRepSave').click();
    await expect(page.locator('#modal-rep')).not.toHaveClass(/is-open/);
    await expect.poll(async () => byNum(await dbDump(page), 'TST 0001')?.recurring)
      .toEqual({ n: 2, unit: 'month', day: 'last', next: '2026-03-31' });
    m = await menu(page, 'TST 0001');
    await expect(m.locator('[data-act="rep"]')).toHaveText('RepetăLa 2 luni ›');
    await m.locator('[data-act="rep"]').click();
    await page.locator('#rep-unit').selectOption('week');
    await expect(page.locator('#rep-day-row')).toBeHidden();
    await expect(page.locator('#rep-next')).toHaveText('Următoarea: 24.03.2026, apoi 07.04.2026');
    await page.locator('#btnRepCancel').click(); // Anulează: regula rămâne
    m = await menu(page, 'TST 0001');
    await expect(m.locator('[data-act="rep"]')).toHaveText('RepetăLa 2 luni ›');
    await m.locator('[data-act="rep"]').click();
    await page.locator('#btnRepStop').click();
    await expect.poll(async () => byNum(await dbDump(page), 'TST 0001')?.recurring).toBeNull();
    m = await menu(page, 'TST 0001');
    await expect(m.locator('[data-act="rep"]')).toHaveText('RepetăNu ›');
    await m.locator('[data-act="open"]').click();
    await expect(tile).toContainText('Nu');
    // la 2 săptămâni din placă
    await tile.click();
    await page.locator('#rep-n').fill('2');
    await page.locator('#rep-unit').selectOption('week');
    await page.locator('#btnRepSave').click();
    await expect(tile).toContainText('La 2 săptămâni');
    expect(byNum(await dbDump(page), 'TST 0001').recurring).toEqual({ n: 2, unit: 'week', day: null, next: '2026-03-24' });
    expectNoErrors(errs);
  });

  test('banda în ziua programată, neîncasata nebifată; 1 din 2 + Sari peste; lanțul, numerele consecutive, data programată', async ({ page }) => {
    const errs = trackPageErrors(page);
    await start(page, '2026-04-05T10:00:00+03:00', [
      inv('TST 0001', { date: '2026-03-02', due: '2026-03-17', client: 'MIMOZA SRL' }),
      inv('TST 0002', { date: '2026-03-02', due: '2026-03-17', client: 'GAMA COM SRL' }),
      inv('TST 0003', { date: '2026-03-02', due: '2026-03-17', client: 'BETA SERV SRL' }),
      inv('TST 0004', { date: '2026-03-02', client: 'DELTA SRL' }),
    ], {
      'TST 0001': { next: '2026-04-02', paid: true },
      'TST 0002': { next: '2026-04-02' },
      'TST 0003': { next: '2026-04-02', paid: true },
      'TST 0004': { next: '2026-04-06', paid: true }, // mâine: nu e încă de emis
    });
    const bandRec = page.locator('[data-band="rec"]');
    await expect(bandRec).toContainText('3 facturi recurente de emis');
    await page.locator('#btnRecShow').click();
    const dlg = page.locator('#modal-recdue');
    await expect(dlg).toHaveClass(/is-open/);
    const items = dlg.locator('.rec-item');
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toContainText('MIMOZA SRL');
    await expect(items.nth(0)).toContainText('TST 0001 · lunar');
    await expect(items.nth(0).locator('input')).toBeChecked();
    await expect(items.nth(1)).toContainText('GAMA COM SRL');
    await expect(items.nth(1).locator('input')).not.toBeChecked();
    await expect(items.nth(1).locator('.rec-sold')).toHaveClass(/is-over/);
    await expect(items.nth(1).locator('.rec-sold')).toHaveText('297,50');
    await expect(page.locator('#btnRecEmit')).toHaveText('Emite 2');
    await page.locator('#btnRecEmit').click();

    const run = page.locator('[data-band="rec-run"]');
    await expect(run).toContainText('Recurente: 1 din 2');
    await expect(run).toContainText('MIMOZA SRL');
    await expect(bandRec).toHaveCount(0);
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('RFT 20260007');
    await expect(page.locator('[name="issueDate"]')).toHaveValue('02.04.2026');
    await expect(page.locator('[name="dueDate"]')).toHaveValue('17.04.2026');
    await expect(page.locator('[name="customerName"]')).toHaveValue('MIMOZA SRL');
    await expect(page.locator('#btnRecNext')).toHaveText('Salvează XML și următoarea →');
    await saveNext(page);

    await expect(run).toContainText('Recurente: 2 din 2');
    await expect(run).toContainText('BETA SERV SRL');
    await expect(page.locator('#btnRecNext')).toHaveText('Salvează XML');
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('RFT 20260008');
    await page.locator('#btnRecSkip').click();
    await expect(run).toHaveCount(0);
    // lanțul: TST 0001 nu se mai repetă, RFT 20260007 preia regula cu data următoare
    let d = await dbDump(page);
    expect(byNum(d, 'TST 0001').recurring).toBeNull();
    expect(byNum(d, 'RFT 20260007')).toMatchObject({ issueDate: '2026-04-02', dueDate: '2026-04-17', customerName: 'MIMOZA SRL',
      recurring: { n: 1, unit: 'month', day: 2, next: '2026-05-02' } });
    expect(byNum(d, 'TST 0003').recurring.next).toBe('2026-04-02'); // sărită: rămâne de emis
    expect(byNum(d, 'RFT 20260008')).toBeUndefined();

    // rămân GAMA (neîncasată) și BETA (sărită)
    await expect(bandRec).toContainText('2 facturi recurente de emis');
    await page.locator('#btnRecShow').click();
    await expect(items).toHaveCount(2);
    await expect(items.filter({ hasText: 'MIMOZA' })).toHaveCount(0);
    await expect(page.locator('#btnRecEmit')).toHaveText('Emite 1');
    await page.locator('#btnRecEmit').click();
    await expect(run).toContainText('Recurente: 1 din 1');
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('RFT 20260008');
    await saveNext(page);
    await expect(run).toHaveCount(0);
    await expect(bandRec).toContainText('1 factură recurentă de emis');
    d = await dbDump(page);
    expect(byNum(d, 'TST 0003').recurring).toBeNull();
    expect(byNum(d, 'RFT 20260008').recurring.next).toBe('2026-05-02');
    const rft = d.invoices.map((i: any) => i.number).filter((n: string) => n.startsWith('RFT')).sort();
    expect(rft).toEqual(['RFT 20260007', 'RFT 20260008']);
    expect(await page.evaluate(() => (window as any).efacturaApi.nextInvoiceNumber())).toBe('RFT 20260009');
    expectNoErrors(errs);
  });

  test('„Mai târziu” ascunde banda 24 de ore; altă factură deschisă oprește emiterea', async ({ page }) => {
    await start(page, '2026-04-05T10:00:00+03:00', [inv('TST 0001', { date: '2026-03-02', client: 'MIMOZA SRL' })],
      { 'TST 0001': { next: '2026-04-02', paid: true } });
    const bandRec = page.locator('[data-band="rec"]');
    await expect(bandRec).toContainText('1 factură recurentă de emis');
    await page.locator('#btnRecLater').click();
    await expect(bandRec).toHaveCount(0);
    expect(meta(await dbDump(page), 'recurringSnooze')).toBe(Date.parse('2026-04-06T10:00:00+03:00'));
    await page.reload();
    await page.waitForFunction(() => !!(window as any).efacturaApp);
    await expect(page.locator('#app-crumb')).toBeVisible();
    await expect(bandRec).toHaveCount(0);
    await page.clock.setFixedTime(new Date('2026-04-06T10:30:00+03:00'));
    await page.reload();
    await expect(bandRec).toContainText('1 factură recurentă de emis');

    await page.locator('#btnRecShow').click();
    await page.locator('#btnRecEmit').click();
    const run = page.locator('[data-band="rec-run"]');
    await expect(run).toContainText('Recurente: 1 din 1');
    page.once('dialog', dlg => dlg.accept()); // modificări nesalvate
    await loadXmlFile(page, fx('factura-baza.xml'));
    await expect(run).toHaveCount(0);
    expect(byNum(await dbDump(page), 'TST 0001').recurring.next).toBe('2026-04-02');
  });

  test('storno-ul nu are „Repetă” în ⋯', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-04-05T10:00:00+03:00'));
    await openApp(page);
    await seedDb(page, [inv('TST 0001'), inv('TST 0002').replace(/<cbc:PayableAmount([^>]*)>[^<]*</, '<cbc:PayableAmount$1>-297.50<')]);
    await openList(page);
    await expect((await menu(page, 'TST 0001')).locator('[data-act="rep"]')).toHaveCount(1);
    await page.locator('#list-menu-backdrop').click();
    await expect((await menu(page, 'TST 0002')).locator('[data-act="rep"]')).toHaveCount(0);
  });
});
