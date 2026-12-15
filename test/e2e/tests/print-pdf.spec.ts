import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import { localOnly, openApp, openWithFixture, loadXmlFile, fx, setNum } from '../helpers/app';

localOnly(test);

/** Proportia de pixeli inchisi din prima imagine JPEG a PDF-ului (html2pdf pune pagina ca JPEG). 0 = pagina alba. */
async function pdfInk(page, buf: Buffer): Promise<number> {
  const s = buf.toString('latin1');
  const b64 = buf.subarray(s.indexOf('\xff\xd8'), s.lastIndexOf('\xff\xd9') + 2).toString('base64');
  return page.evaluate(async (b64: string) => {
    const img = new Image(); img.src = 'data:image/jpeg;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d')!; x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let k = 0; k < d.length; k += 4) if (d[k] < 200) n++;
    return n / (d.length / 4);
  }, b64);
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
      await page.locator(`[data-action="print"][data-template="${label.toLowerCase()}"]`).click();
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
        await page.locator(`[data-action="print"][data-template="${label.toLowerCase()}"]`).click();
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
    await page.evaluate(() => {
      new MutationObserver(() => {
        const c = document.getElementById('pdf-render-container');
        if (c) (window as any).__pdfHtml = c.innerHTML;
      }).observe(document.body, { childList: true });
    });
    const dl = page.waitForEvent('download', { timeout: 45000 });
    await page.locator('#btnDownloadPDF').click();
    await dl;
    const rows = await page.evaluate(() => {
      const d = document.createElement('div');
      d.innerHTML = (window as any).__pdfHtml;
      return {
        head: [...d.querySelectorAll('th')].map(t => t.textContent!.trim()),
        r0: [...d.querySelectorAll('tbody tr')][0].textContent!.replace(/\s+/g, ' '),
        totals: d.querySelector('.pdf-totals')!.textContent!.replace(/\s+/g, ' '),
      };
    });
    expect(rows.head).toContain('Reducere');
    expect(rows.r0).toContain('-20,00');
    expect(rows.r0).toContain('180,00');
    expect(rows.totals).not.toContain('Reduceri');
    expect(rows.totals).not.toContain('Taxe');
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
      await page.locator(`[data-action="print"][data-template="${label.toLowerCase()}"]`).click();
      const popup = await popupPromise;
      await expect(popup.locator('#print-items tr').first()).toContainText('Produs Alfa', { timeout: 10000 });
      await expect(popup.locator('.items-table thead')).toContainText('Reducere');
      await expect(popup.locator('#print-items tr').first()).toContainText('-20,00');
      await expect(popup.locator('#print-items tr').first()).toContainText('180,00');
      await expect(popup.locator('#print-items tr').nth(1)).toContainText('50,00');
    });
  }

  test('Descarca PDF cu pagina derulata pana jos: PDF-ul nu e alb', async ({ page }) => {
    test.setTimeout(60000);
    await openWithFixture(page);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    const dl = page.waitForEvent('download', { timeout: 45000 });
    await page.locator('#btnDownloadPDF').click();
    const buf = fs.readFileSync((await (await dl).path())!);
    expect(await pdfInk(page, buf)).toBeGreaterThan(0.005);
  });
});
