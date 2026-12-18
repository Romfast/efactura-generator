import { test, expect } from '../helpers/test';
import { localOnly, openApp, openWithFixture, loadXmlFile, saveXml, xmlQuery, xmlTexts, setField } from '../helpers/app';
import { mockReceiver } from '../helpers/ui';
import * as fs from 'node:fs';

localOnly(test);

// Curs BNR automat (docs/plan-curs-bnr.md, varianta A): receiver.php?action=bnr simulat cu page.route.
// factura-baza.xml are Data Emiterii 10.03.2026 și TVA 47.50.
const RATES: Record<string, Record<string, [string, string]>> = {
  '2026-03-10': { EUR: ['4.9775', '2026-03-09'], USD: ['4.4100', '2026-03-09'] },
  '2026-03-17': { EUR: ['5.0100', '2026-03-16'] },
};

async function mockBnr(page: any, opts: { delayMs?: number } = {}) {
  const calls: string[] = [];
  await page.route(/receiver\.php\?action=bnr/, async (r: any) => {
    const u = new URL(r.request().url());
    const d = u.searchParams.get('data')!, m = u.searchParams.get('moneda')!;
    calls.push(`${d} ${m}`);
    if (opts.delayMs) await new Promise(res => setTimeout(res, opts.delayMs));
    const hit = RATES[d]?.[m] ?? ['5.1234', '2026-12-17']; // altă dată (azi, la Factură Nouă)
    await r.fulfill({ json: { moneda: m, curs: hit[0], data: hit[1] } });
  });
  return calls;
}

const rate = (page: any) => page.locator('[name="exchangeRate"]');
const note = (page: any) => page.locator('#exchangeRateContainer .bnr-note');

test.describe('Curs BNR automat', () => {
  test('EUR: Monedă TVA RON, cursul din ziua dinainte și rândul „BNR, 09.03.2026”; XML cu TVA în RON exact', async ({ page }) => {
    const calls = await mockBnr(page);
    await openWithFixture(page);
    await setField(page, 'documentCurrencyCode', 'EUR');
    await expect(page.locator('[name="taxCurrencyCode"]')).toHaveValue('RON');
    await expect(rate(page)).toHaveValue('4.9775');
    await expect(note(page)).toHaveText('BNR, 09.03.2026');
    expect(calls).toEqual(['2026-03-10 EUR']);
    const { xml, alerts } = await saveXml(page);
    expect(alerts).toEqual([]);
    expect(await xmlTexts(page, xml, 'Invoice > TaxCurrencyCode')).toEqual(['RON']);
    const tax = await xmlQuery(page, xml, 'Invoice > TaxTotal > TaxAmount');
    // 47.50 × 4.9775 = 236.43125 → 236.43
    expect(tax.map(n => [n.attrs.currencyID, n.text])).toEqual([['EUR', '47.50'], ['RON', '236.43']]);
  });

  test('altă Dată a Emiterii: cursul noii date; scris de mână: rândul dispare și nu se mai schimbă', async ({ page }) => {
    const calls = await mockBnr(page);
    await openWithFixture(page);
    await setField(page, 'documentCurrencyCode', 'EUR');
    await expect(rate(page)).toHaveValue('4.9775');
    await setField(page, 'issueDate', '17.03.2026');
    await expect(rate(page)).toHaveValue('5.0100');
    await expect(note(page)).toHaveText('BNR, 16.03.2026');
    await setField(page, 'exchangeRate', '4.9');
    await expect(note(page)).toHaveCount(0);
    await setField(page, 'issueDate', '10.03.2026');
    await page.waitForTimeout(300);
    await expect(rate(page)).toHaveValue('4.9');
    expect(calls).toEqual(['2026-03-10 EUR', '2026-03-17 EUR']);
    // altă monedă: cursul ei, peste cel scris de mână
    await setField(page, 'documentCurrencyCode', 'USD');
    await expect(rate(page)).toHaveValue('4.4100');
    await expect(note(page)).toHaveText('BNR, 09.03.2026');
  });

  test('cursul scris de mână cât se așteaptă BNR nu e înlocuit', async ({ page }) => {
    await mockBnr(page, { delayMs: 800 });
    await openWithFixture(page);
    await setField(page, 'documentCurrencyCode', 'EUR');
    await setField(page, 'exchangeRate', '5');
    await page.waitForTimeout(1200);
    await expect(rate(page)).toHaveValue('5');
    await expect(note(page)).toHaveCount(0);
  });

  test('înapoi la RON: Monedă TVA pusă automat se golește, câmpul de curs dispare', async ({ page }) => {
    await mockBnr(page);
    await openWithFixture(page);
    await setField(page, 'documentCurrencyCode', 'EUR');
    await expect(page.locator('[name="taxCurrencyCode"]')).toHaveValue('RON');
    await expect(note(page)).toBeVisible();
    await setField(page, 'documentCurrencyCode', 'RON');
    await expect(page.locator('[name="taxCurrencyCode"]')).toHaveValue('');
    await expect(page.locator('#exchangeRateContainer')).toHaveCount(0);
  });

  test('fără receiver.php sau cu eroare: câmpul rămâne gol, fără rând BNR, fără mesaj', async ({ page }) => {
    for (const status of [404, 502]) {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await page.route(/receiver\.php/, (r: any) => r.fulfill({ status, body: '' }));
      await openWithFixture(page);
      await setField(page, 'documentCurrencyCode', 'EUR');
      await expect(page.locator('[name="taxCurrencyCode"]')).toHaveValue('RON');
      await page.waitForTimeout(300);
      await expect(rate(page), `HTTP ${status}`).toHaveValue('');
      await expect(note(page)).toHaveCount(0);
      await expect(page.locator('.toast')).toHaveCount(0);
    }
  });

  test('XML încărcat cu curs: cursul din XML rămâne, fără cerere la BNR nici la altă dată', async ({ page }, ti) => {
    const calls = await mockBnr(page);
    await openWithFixture(page);
    await setField(page, 'documentCurrencyCode', 'EUR');
    await setField(page, 'exchangeRate', '4.0100');
    const { xml } = await saveXml(page);
    const file = ti.outputPath('eur-ron.xml');
    fs.writeFileSync(file, xml);
    calls.length = 0;
    await openApp(page);
    await loadXmlFile(page, file);
    await expect(page.locator('[name="taxCurrencyCode"]')).toHaveValue('RON');
    await expect(rate(page)).toHaveValue('4.0101'); // 190.48 / 47.50, 4 zecimale: dă același TVA în RON
    await expect(note(page)).toHaveCount(0);
    await setField(page, 'issueDate', '17.03.2026');
    await page.waitForTimeout(300);
    await expect(rate(page)).toHaveValue('4.0101');
    expect(calls).toEqual([]);
    const again = await saveXml(page);
    expect((await xmlQuery(page, again.xml, 'Invoice > TaxTotal > TaxAmount')).map(n => n.text)).toEqual(['47.50', '190.48']);
  });

  test('Factură Nouă păstrând o factură în EUR: cursul pentru data de azi', async ({ page }) => {
    const calls = await mockBnr(page);
    await openWithFixture(page);
    await setField(page, 'documentCurrencyCode', 'EUR');
    await expect(rate(page)).toHaveValue('4.9775');
    await page.evaluate(() => (window as any).generateNewInvoice({ keep: true }));
    await expect(rate(page)).toHaveValue('5.1234');
    await expect(note(page)).toHaveText('BNR, 17.12.2026');
    const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    expect(calls.at(-1)).toBe(`${today} EUR`);
  });

  test('subsol „Date și confidențialitate”: rândul Curs BNR, prin receiver.php', async ({ page }) => {
    await mockReceiver(page);
    await openApp(page);
    await page.getByRole('button', { name: 'Date și confidențialitate' }).click();
    const host = new URL(page.url()).host;
    await expect(page.locator('#privacyPanel').getByRole('row', { name: /Curs BNR/ })).toContainText(`${host}/receiver.php`);
  });
});
