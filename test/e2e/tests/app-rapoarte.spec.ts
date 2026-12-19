import { test, expect } from '../helpers/test';
import type { Page } from '@playwright/test';
import { localOnly, openApp } from '../helpers/ui';
import { ubl, quarterData, EXPECT, addPayment, type Inv } from '../helpers/rapoarte';

localOnly(test);

// E6 Rapoarte (docs/plan-aplicatie-portabila.md § E6): carduri Facturat · TVA colectată · TVA deductibilă · TVA de plată,
// pe luni, top clienți, valuta în RON la cursul din factură, „Tipărește / PDF”. Azi = 19.12.2026 → trimestrul 4.

const NOW = new Date('2026-12-19T10:00:00+02:00');
const PROFILE = { supplierName: 'FURNIZOR TEST SRL', supplierVAT: 'RO76543210' };

async function setup(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => { window.print = () => {}; });
  await openApp(page);
  await expect(page.locator('#btnAppMenu')).toBeVisible();
  await page.evaluate(p => localStorage.setItem('efactura.profil.v1', JSON.stringify(p)), PROFILE);
}

/** Importă facturile prin „Importă…” din Facturi (calea reală: emise / primite după CUI). */
async function importInvoices(page: Page, list: Inv[]) {
  await page.locator('#btnAppMenu').click();
  await page.locator('#app-menu-list').click();
  await page.locator('#importInput').setInputFiles(list.map(i => ({ name: `${i.number}.xml`, mimeType: 'application/xml', buffer: Buffer.from(ubl(i)) })));
  const dlg = page.locator('#modal-import');
  await expect(dlg).toHaveClass(/is-open/);
  await dlg.locator('#btnImpClose').click();
}

async function goReports(page: Page) {
  await page.locator('#btnAppMenu').click();
  await page.locator('#app-menu-reports').click();
  await expect(page.locator('#app-reports')).toBeVisible();
}

const val = (page: Page, id: string) => page.locator(`#${id} .rep-val`);
const sub = (page: Page, id: string) => page.locator(`#${id} .rep-sub`);

async function seedQuarter(page: Page) {
  const q = quarterData(2026, 10);
  await importInvoices(page, [...q.emise, ...q.primite]);
  for (const p of q.payments) await addPayment(page, p.number, p.amount, p.date);
}

test('trimestrul: Facturat, TVA colectată pe cote, TVA deductibilă din Primite, TVA de plată; storno cu minus, EUR la curs, EUR fără curs separat, sume exacte', async ({ page }) => {
  await setup(page);
  await seedQuarter(page);
  await goReports(page);
  await expect(page.locator('#rep-period')).toHaveValue('quarter');
  await expect(page.locator('#rep-period option:checked')).toHaveText('Trimestrul 4 · 2026');

  await expect(val(page, 'rep-billed')).toHaveText(EXPECT.total);
  await expect(sub(page, 'rep-billed')).toHaveText(`încasat ${EXPECT.paid} · sold ${EXPECT.sold}`);
  await expect(val(page, 'rep-vat-out')).toHaveText(EXPECT.vat);
  await expect(sub(page, 'rep-vat-out')).toHaveText(`21% ${EXPECT.vat21} · 11% ${EXPECT.vat11}`);
  await expect(val(page, 'rep-vat-in')).toHaveText(EXPECT.inVat);
  await expect(sub(page, 'rep-vat-in')).toHaveText(`${EXPECT.inN} facturi primite`);
  await expect(val(page, 'rep-vat-pay')).toHaveText(EXPECT.payable);
  await expect(sub(page, 'rep-vat-pay')).toHaveText('până la 25.01.2027');
  await expect(page.locator('#rep-norate')).toHaveText('1 factură în valută fără curs, în afara totalurilor: TST 1004');

  // pe luni: Octombrie, Noiembrie, Decembrie + Total
  const rows = page.locator('#rep-months tbody tr');
  await expect(rows).toHaveCount(4);
  const cells = await rows.evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll('td')].slice(2).map(td => td.textContent!.trim())));
  expect(cells.slice(0, 3)).toEqual(EXPECT.months);
  expect(cells[3]).toEqual([EXPECT.net, EXPECT.vat, EXPECT.total]);
  await expect(rows.first().locator('td').first()).toContainText('Octombrie');

  // top clienți: în RON, nota de credit scade din client
  const top = await page.locator('#rep-top-list .rep-top-row').evaluateAll(lis => lis.map(li => [li.children[0].textContent, li.children[1].textContent]));
  expect(top).toEqual(EXPECT.top);
});

test('perioada: luna, trimestrul trecut, anul, intervalul (granițele de zi incluse)', async ({ page }) => {
  await setup(page);
  await seedQuarter(page);
  await goReports(page);
  await page.locator('#rep-period').selectOption('month');
  await expect(page.locator('#rep-period option:checked')).toHaveText('Decembrie 2026');
  await expect(val(page, 'rep-billed')).toHaveText('-60,50');
  await expect(val(page, 'rep-vat-in')).toHaveText('0,06');
  await expect(sub(page, 'rep-vat-pay')).toHaveText('până la 25.01.2027');
  await page.locator('#rep-period').selectOption('prevq');
  await expect(page.locator('#rep-period option:checked')).toHaveText('Trimestrul 3 · 2026');
  await expect(val(page, 'rep-billed')).toHaveText('605,00');
  await expect(val(page, 'rep-vat-pay')).toHaveText('-105,00');
  await expect(val(page, 'rep-vat-pay')).toHaveClass(/is-neg/);
  await expect(sub(page, 'rep-vat-pay')).toHaveText('până la 25.10.2026');
  await page.locator('#rep-period').selectOption('year');
  await expect(val(page, 'rep-billed')).toHaveText('2.478,13');
  await expect(sub(page, 'rep-vat-pay')).toHaveText('Anul 2026');
  // interval: exact zilele facturilor TST 1002 și TST 1003 (12–20 a lunii a doua)
  await page.locator('#rep-period').selectOption('range');
  await page.locator('#rep-from').fill('2026-11-12');
  await page.locator('#rep-to').fill('2026-11-20');
  await expect(val(page, 'rep-billed')).toHaveText('1.812,29');
  await page.locator('#rep-to').fill('2026-11-19');
  await expect(val(page, 'rep-billed')).toHaveText('1.210,00');
});

test('perioadă fără facturi: zero peste tot, „Nicio factură în perioadă”', async ({ page }) => {
  await setup(page);
  await goReports(page);
  for (const id of ['rep-billed', 'rep-vat-out', 'rep-vat-in', 'rep-vat-pay']) await expect(val(page, id)).toHaveText('0,00');
  await expect(page.locator('#rep-months tbody')).toHaveText('Nicio factură în perioadă');
  await expect(page.locator('#rep-top-list')).toHaveText('Nicio factură în perioadă');
  await expect(page.locator('#rep-norate')).toBeHidden();
});

test('top clienți: primii 4 + „Alți N clienți”, cu barele proporționale', async ({ page }) => {
  await setup(page);
  const names = ['A', 'B', 'C', 'D', 'E', 'F'];
  await importInvoices(page, names.map((n, k) => ({
    number: `TST 20${k}`, date: '2026-12-01', customer: `CLIENT ${n} SRL`, cui: `RO1000000${k}`, lines: [['21.00', `${(6 - k) * 100}.00`, `${(6 - k) * 21}.00`]] as [string, string, string][],
  })));
  await goReports(page);
  const top = await page.locator('#rep-top-list .rep-top-row').evaluateAll(lis => lis.map(li => [li.children[0].textContent, li.children[1].textContent, (li.querySelector('.rep-meter > span') as HTMLElement).style.width]));
  expect(top).toEqual([
    ['CLIENT A SRL', '726,00', '100%'], ['CLIENT B SRL', '605,00', '83%'], ['CLIENT C SRL', '484,00', '67%'], ['CLIENT D SRL', '363,00', '50%'],
    ['Alți 2 clienți', '363,00', '50%'],
  ]);
});

test('„Tipărește / PDF”: pagina A4 cu aceleași cifre, firma, perioada, TVA pe cote emise și primite, pe luni, top clienți', async ({ page }) => {
  await setup(page);
  await seedQuarter(page);
  await goReports(page);
  await expect(val(page, 'rep-billed')).toHaveText(EXPECT.total);
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.locator('#btnRepPrint').click()]);
  const body = pop.locator('body');
  await expect(body).toContainText('FURNIZOR TEST SRL');
  await expect(body).toContainText('RO76543210');
  await expect(body).toContainText('Trimestrul 4 · 2026 · 01.10.2026–31.12.2026');
  const sum = await pop.locator('.rep-sum tr').evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent!.trim())));
  expect(sum).toEqual([
    ['Facturat (4 facturi emise)', EXPECT.total], ['Bază impozabilă', EXPECT.net], ['TVA colectată', EXPECT.vat],
    ['TVA deductibilă (2 facturi primite)', EXPECT.inVat], ['TVA de plată, până la 25.01.2027', EXPECT.payable],
    ['Încasat', EXPECT.paid], ['Sold de încasat', EXPECT.sold],
  ]);
  const rates = await pop.locator('h2:has-text("TVA pe cote") + table tbody tr').evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent!.trim())));
  expect(rates).toEqual([
    ['21%', EXPECT.base21, EXPECT.vat21, EXPECT.inBase21, EXPECT.inVat21],
    ['11%', EXPECT.base11, EXPECT.vat11, EXPECT.inBase11, EXPECT.inVat11],
  ]);
  await expect(pop.locator('.rep-months tbody tr')).toHaveCount(4);
  await expect(body).toContainText('TST 1004');
  await expect(body).toContainText('BETA SERV SRL');
  await expect(body).toContainText('Sume în RON; facturile în valută la cursul din factură.');
});

test('telefon: „Tipărește / PDF” e în ⋯', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await setup(page);
  await goReports(page);
  await expect(page.locator('#btnRepPrint')).toBeHidden();
  await page.locator('#btnRepMore').click();
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.locator('#rep-menu-print').click()]);
  await expect(pop.locator('body')).toContainText('Raport facturare');
});

test('breadcrumb și ☰: Rapoarte marcat, „← Factură nouă” întoarce la editor', async ({ page }) => {
  await setup(page);
  await goReports(page);
  await expect(page.locator('#app-crumb .app-crumb-cur')).toHaveText('Rapoarte');
  await expect(page.locator('#app-menu-reports')).toHaveAttribute('aria-current', 'page');
  await page.locator('#app-crumb .app-crumb-back').click();
  await expect(page.locator('#app-reports')).toBeHidden();
  await expect(page.locator('#invoiceForm')).toBeVisible();
});
