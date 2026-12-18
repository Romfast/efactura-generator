import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Page } from '@playwright/test';
import { pdfText, pdfHasImage, pdfRuns } from '../helpers/pdf';
import { localOnly, openApp, openWithFixture, loadXmlFile, fx, setNum } from '../helpers/app';

localOnly(test);

/** Descarca PDF-ul (meniul „Tipărește / PDF” de sub total) si intoarce continutul. */
export async function downloadPdf(page: Page): Promise<Buffer> {
  const dl = page.waitForEvent('download', { timeout: 45000 });
  await page.locator('#btnPrintMenu').click();
  await page.locator('#btnDownloadPDF').click();
  return fs.readFileSync((await (await dl).path())!);
}

test.describe('actiunile de sub total: tiparire si PDF', () => {
  test('meniul Tipareste se deschide/inchide (click, click in afara, Escape)', async ({ page }) => {
    await openApp(page);
    const menu = page.locator('#printMenu');
    await expect(menu).toBeHidden();
    await page.locator('#btnPrintMenu').click();
    await expect(menu).toBeVisible();
    await expect(page.locator('#btnPrintMenu')).toHaveAttribute('aria-expanded', 'true');
    await page.locator('h1').click();
    await expect(menu).toBeHidden();
    await page.locator('#btnPrintMenu').click();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  });

  test('Descarca PDF: fisier .pdf valid cu numarul facturii in nume', async ({ page }) => {
    test.setTimeout(60000);
    await openWithFixture(page);
    const dl = page.waitForEvent('download', { timeout: 45000 });
    await page.locator('#btnPrintMenu').click();
    await page.locator('#btnDownloadPDF').click();
    const download = await dl;
    expect(download.suggestedFilename()).toBe('factura_TST_0001.pdf');
    const buf = fs.readFileSync((await download.path())!);
    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(2000);
    await expect(page.locator('.toast-success')).toContainText('PDF generat');
    await expect(page.locator('#pdf-render-container')).toHaveCount(0);
  });

  for (const [label, tpl] of [['Standard', 'print.html'], ['Compact', 'print-compact.html']] as const) {
    test(`Printeaza ${label}: se deschide fereastra cu sablonul si datele facturii`, async ({ page, context }) => {
      await openWithFixture(page);
      await context.addInitScript(() => { window.print = () => {}; });
      await page.reload();
      await page.waitForFunction(() => typeof (window as any).saveXML === 'function');
      await loadXmlFile(page, fx('factura-baza.xml'));
      await page.locator('#btnPrintMenu').click();
      const popupPromise = context.waitForEvent('page', { timeout: 15000 });
      await page.locator(`[data-action="format"][data-format="${label.toLowerCase()}"]`).click(); await page.locator('[data-action="print"]').click();
      const popup = await popupPromise;
      await popup.waitForLoadState('domcontentloaded');
      expect(popup.url()).toContain(tpl);
      await expect(popup.locator('body')).toContainText('TST 0001', { timeout: 10000 });
      await expect(popup.locator('body')).toContainText('FURNIZOR TEST SRL');
      await expect(popup.locator('body')).toContainText('CLIENT TEST SRL');
      await expect(popup.locator('body')).toContainText('Produs Alfa');
      await expect(popup.locator('body')).toContainText('297');
    });
  }

  for (const [label, tpl] of [['Standard', 'print.html'], ['Compact', 'print-compact.html']] as const) {
    for (const withDelivery of [true, false]) {
      test(`Printeaza ${label}: blocul Livrare ${withDelivery ? 'apare' : 'lipseste'}`, async ({ page, context }) => {
        await openWithFixture(page);
        await context.addInitScript(() => { window.print = () => {}; });
        await page.reload();
        await page.waitForFunction(() => typeof (window as any).saveXML === 'function');
        await loadXmlFile(page, fx(withDelivery ? 'factura-k-livrare.xml' : 'factura-baza.xml'));
        await page.locator('#btnPrintMenu').click();
        const popupPromise = context.waitForEvent('page', { timeout: 15000 });
        await page.locator(`[data-action="format"][data-format="${label.toLowerCase()}"]`).click(); await page.locator('[data-action="print"]').click();
        const popup = await popupPromise;
        await popup.waitForLoadState('domcontentloaded');
        expect(popup.url()).toContain(tpl);
        await expect(popup.locator('#print-supplier-details')).toContainText('FURNIZOR', { timeout: 10000 });
        if (withDelivery) {
          await expect(popup.locator('#print-delivery')).toBeVisible();
          await expect(popup.locator('#print-delivery')).toContainText('Livrare');
          await expect(popup.locator('#print-delivery')).toContainText('Depozit Test');
          await expect(popup.locator('#print-delivery')).toContainText('12.03.2026');
          await expect(popup.locator('#print-delivery')).toContainText('Lagerstrasse 5, Hamburg, DE-HH, 20095, DE');
        } else {
          await expect(popup.locator('#print-delivery')).toBeHidden();
        }
      });
    }
  }
  // Bug: discountul de pe linie nu aparea in PDF/print, iar „Total net” era cant x pret.
  test('Descarca PDF: discountul pe linie apare (coloana Reducere, total linie net), fara Reduceri/Taxe 0', async ({ page }) => {
    test.setTimeout(60000);
    await openWithFixture(page);
    await setNum(page, 'lineDiscount0', '20');
    const text = pdfText(await downloadPdf(page));
    expect(text).toContain('REDUCERE');
    expect(text).toContain('-20,00');
    expect(text).toContain('180,00');
    expect(text).not.toContain('Reduceri:');
    expect(text).not.toContain('Taxe:');
  });

  for (const label of ['Standard', 'Compact'] as const) {
    test(`Printeaza ${label}: discountul pe linie apare si totalul liniei e net`, async ({ page, context }) => {
      await openWithFixture(page);
      await context.addInitScript(() => { window.print = () => {}; });
      await page.reload();
      await page.waitForFunction(() => typeof (window as any).saveXML === 'function');
      await loadXmlFile(page, fx('factura-baza.xml'));
      await setNum(page, 'lineDiscount0', '20');
      await page.locator('#btnPrintMenu').click();
      const popupPromise = context.waitForEvent('page', { timeout: 15000 });
      await page.locator(`[data-action="format"][data-format="${label.toLowerCase()}"]`).click(); await page.locator('[data-action="print"]').click();
      const popup = await popupPromise;
      await expect(popup.locator('#print-items tr').first()).toContainText('Produs Alfa', { timeout: 10000 });
      await expect(popup.locator('.items-table thead')).toContainText('Reducere');
      await expect(popup.locator('#print-items tr').first()).toContainText('-20,00');
      await expect(popup.locator('#print-items tr').first()).toContainText('180,00');
      await expect(popup.locator('#print-items tr').nth(1)).toContainText('50,00');
    });
  }

  test('Descarca PDF cu pagina derulata pana jos: PDF-ul are continutul facturii', async ({ page }) => {
    test.setTimeout(60000);
    await openWithFixture(page);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    const text = pdfText(await downloadPdf(page));
    expect(text).toContain('Produs Alfa');
    expect(text).toContain('297,50');
  });

  // Bug: PDF-ul era o captura de ecran (o imagine JPEG): textul nu se putea selecta, cauta sau copia.
  test('Descarca PDF: text real (fara imagini), cu diacritice, date, articole, Defalcare TVA si totaluri', async ({ page }) => {
    test.setTimeout(60000);
    await openWithFixture(page);
    const buf = await downloadPdf(page);
    expect(pdfHasImage(buf)).toBe(false);
    expect(buf.length).toBeLessThan(200_000);
    const text = pdfText(buf);
    for (const t of ['FACTURĂ', 'Nr. TST 0001', 'Scadență: 09.04.2026', 'FURNIZOR TEST SRL', 'CUI: RO76543210', 'CLIENT TEST SRL',
      'PREȚ UNIT.', 'Produs Alfa', 'Produs Beta', '42,00', '5,50', 'Valoare netă:', '250,00', '297,50',
      'IBAN RO08TEST0000000000000001', 'pagina 1/1'])
      expect(text, t).toContain(t);
  });

  // Cerere Marius: tabelul era lipit de Furnizor/Client si de nota; „Standard” in defalcare era inutil;
  // defalcarea TVA sta in totaluri (un rand pe cota), nota si plata in stanga, langa totaluri.
  test('Descarca PDF: spatiu in jurul tabelului, TVA pe cote in totaluri, fara „Standard”', async ({ page }) => {
    test.setTimeout(60000);
    await openWithFixture(page);
    const buf = await downloadPdf(page);
    const text = pdfText(buf);
    expect(text).not.toContain('Standard');
    expect(text).not.toContain('DEFALCARE TVA');
    const runs = pdfRuns(buf);
    const at = (t: string) => runs.find(r => r.text.startsWith(t))!;
    const head = at('DENUMIRE'), beta = at('Produs Beta'), net = at('Valoare netă:'), plata = at('Plată:');
    const above = Math.max(...runs.filter(r => r.y < head.y - 1).map(r => r.y));
    const below = Math.min(...runs.filter(r => r.y > beta.y + 1).map(r => r.y));
    expect(head.y - above, 'spatiu deasupra tabelului').toBeGreaterThan(10.5);
    expect(below - beta.y, 'spatiu sub tabel').toBeGreaterThan(10.5);
    const vat = runs.filter(r => /^TVA \d+(,\d+)?% din /.test(r.text));
    expect(vat.length, 'un rand TVA pe cota').toBeGreaterThanOrEqual(2);
    for (const r of vat) expect(r.x, r.text).toBeGreaterThan(105);
    expect(at('TVA total:').x).toBeGreaterThan(105);
    expect(plata.x, 'plata in stanga').toBeLessThan(30);
    expect(Math.abs(plata.y - net.y), 'plata la inaltimea totalurilor').toBeLessThan(15);
  });

  test('Descarca PDF cu 45 de articole: mai multe pagini, capul tabelului repetat, toate articolele si totalul', async ({ page }) => {
    test.setTimeout(90000);
    await openWithFixture(page);
    await page.evaluate(() => {
      for (let i = 0; i < 43; i++) (window as any).addLineItem();
      document.querySelectorAll('.line-item').forEach((el, i) => {
        const idx = (el as HTMLElement).dataset.index;
        if (i < 2) return;
        const d = document.querySelector(`[name="description${idx}"]`) as HTMLInputElement;
        d.value = `Articol ${i + 1} cu o denumire destul de lunga ca sa treaca pe doua randuri in tabelul din PDF`;
        const p = document.querySelector(`[name="price${idx}"]`) as HTMLInputElement;
        p.value = '10'; p.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    const text = pdfText(await downloadPdf(page));
    const pages = Number(text.match(/pagina 1\/(\d+)/)?.[1]);
    expect(pages).toBeGreaterThan(1);
    expect(text.match(/^DENUMIRE$/gm)?.length).toBe(pages);
    expect(text).toContain('Articol 45 cu o denumire');
    expect(text).toContain(`pagina ${pages}/${pages}`);
    expect(text).toContain('TOTAL RON:');
  });


  // Bug: „Descarcă PDF” din fereastra Tipareste facea tot o captura de ecran (html2pdf), nu text.
  for (const label of ['Standard', 'Compact'] as const) {
    test(`Tipareste ${label} → Descarca PDF: PDF cu text real, ca in editor`, async ({ page, context }) => {
      test.setTimeout(60000);
      await openWithFixture(page);
      await context.addInitScript(() => { window.print = () => {}; });
      await page.reload();
      await page.waitForFunction(() => typeof (window as any).saveXML === 'function');
      await loadXmlFile(page, fx('factura-baza.xml'));
      await page.locator('#btnPrintMenu').click();
      const popupPromise = context.waitForEvent('page', { timeout: 15000 });
      await page.locator(`[data-action="format"][data-format="${label.toLowerCase()}"]`).click(); await page.locator('[data-action="print"]').click();
      const popup = await popupPromise;
      await expect(popup.locator('#print-invoice-number')).toHaveText('TST 0001', { timeout: 10000 });
      const dl = page.waitForEvent('download', { timeout: 45000 });
      await popup.locator('#btnSavePdf').click();
      const buf = fs.readFileSync((await (await dl).path())!);
      expect(pdfHasImage(buf)).toBe(false);
      const text = pdfText(buf);
      for (const t of ['FACTURĂ', 'Nr. TST 0001', 'Produs Alfa', '297,50']) expect(text, t).toContain(t);
    });
  }
});
