import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Page, BrowserContext } from '@playwright/test';
import { pdfText, pdfHasImage, pdfRuns } from '../helpers/pdf';
import { localOnly, openApp, openWithFixture, loadXmlFile, fx } from '../helpers/app';
import { logoBmp, certBmp } from '../helpers/images';

localOnly(test);

// Logo, certificări și modelul facturii (meniul „Tipărește / PDF”, js/branding.js).

const KEY = 'efactura.branding.v1';
const stored = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), KEY);
/** Dimensiunile unei imagini dataURL, în px. */
const dims = (page: Page, src: string) => page.evaluate(async (s) => {
  const i = new Image(); i.src = s; await i.decode(); return [i.naturalWidth, i.naturalHeight];
}, src);

/** Salvează direct în browser un logo și `n` certificări (PNG desenate pe loc) și modelul. */
async function seedBranding(page: Page, model: string, certs = 2, logo = true) {
  await page.evaluate(({ k, model, certs, logo }) => {
    const png = (w: number, h: number, color: string) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d')!; x.fillStyle = color; x.fillRect(0, 0, w, h); return c.toDataURL('image/png');
    };
    localStorage.setItem(k, JSON.stringify({
      logo: logo ? png(600, 120, '#c0392b') : null,
      certs: Array.from({ length: certs }, (_, i) => png(100, 100, ['#1e3a8a', '#0f766e', '#9d174d', '#555', '#b45309', '#0369a1'][i])),
      model,
    }));
  }, { k: KEY, model, certs, logo });
}

async function downloadPdf(page: Page): Promise<Buffer> {
  const dl = page.waitForEvent('download', { timeout: 45000 });
  await page.locator('#btnPrintMenu').click();
  await page.locator('#btnDownloadPDF').click();
  return fs.readFileSync((await (await dl).path())!);
}

/** Câte imagini desenează fiecare pagină (operatorul `Do` din fluxul paginii). */
function imageDrawsPerPage(buf: Buffer): number[] {
  const s = buf.toString('latin1');
  const obj = (n: string) => s.match(new RegExp(`(?:^|\\n)${n} 0 obj([\\s\\S]*?)endobj`))?.[1] ?? '';
  const pages = [...s.matchAll(/\/Type \/Page\b[\s\S]*?\/Contents (\d+) 0 R/g)].map(m => m[1]);
  return pages.map(n => (obj(n).match(/\/I\d+ Do/g) ?? []).length);
}

async function openPrint(page: Page, context: BrowserContext, template = 'standard') {
  await page.locator('#btnPrintMenu').click();
  const popupP = context.waitForEvent('page', { timeout: 15000 });
  await page.locator(`[data-action="format"][data-format="${template}"]`).click(); await page.locator('[data-action="print"]').click();
  const popup = await popupP;
  await expect(popup.locator('#print-invoice-number')).toHaveText('TST 0001', { timeout: 10000 });
  return popup;
}

test.describe('meniul Tipareste / PDF', () => {
  test('are tiparirea, Descarca PDF, modelul (Clasic implicit) si Logo si certificari', async ({ page }) => {
    await openApp(page);
    await page.locator('#btnPrintMenu').click();
    const menu = page.locator('#printMenu');
    // din beta-70: Tipărește o singură dată; Standard / Compact e „Format la tipărire”, ca modelul
    for (const n of [/^Tipărește/, /^Descarcă PDF/, /Logo și certificări/])
      await expect(menu.getByRole('menuitem', { name: n })).toBeVisible();
    await expect(menu.getByRole('menuitemradio', { name: 'Standard' })).toHaveAttribute('aria-checked', 'true');
    await expect(menu.getByRole('menuitemradio', { name: 'Compact' })).toHaveAttribute('aria-checked', 'false');
    await expect(menu.getByRole('menuitemradio', { name: 'Clasic' })).toHaveAttribute('aria-checked', 'true');
    await expect(menu.getByRole('menuitemradio', { name: 'Antet lat' })).toHaveAttribute('aria-checked', 'false');
    await expect(menu.getByRole('menuitemradio', { name: 'Centrat' })).toHaveAttribute('aria-checked', 'false');
  });

  test('alegerea modelului ramane bifata, meniul ramane deschis si se pastreaza dupa reincarcare', async ({ page }) => {
    await openApp(page);
    await page.locator('#btnPrintMenu').click();
    const antet = page.getByRole('menuitemradio', { name: 'Antet lat' });
    await antet.click();
    await expect(page.locator('#printMenu')).toBeVisible();
    await expect(antet).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('menuitemradio', { name: 'Clasic' })).toHaveAttribute('aria-checked', 'false');
    expect((await stored(page)).model).toBe('antet');
    await page.reload();
    await page.waitForFunction(() => typeof (window as any).saveXML === 'function');
    await page.locator('#btnPrintMenu').click();
    await expect(page.getByRole('menuitemradio', { name: 'Antet lat' })).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('fereastra Logo si certificari', () => {
  async function openDialog(page: Page) {
    await page.locator('#btnPrintMenu').click();
    await page.getByRole('menuitem', { name: /Logo și certificări/ }).click();
    const dlg = page.getByRole('dialog', { name: 'Logo și certificări' });
    await expect(dlg).toBeVisible();
    return dlg;
  }

  test('logo BMP: salvat PNG, fara marginile albe, ramane dupa reincarcare; ✕ il sterge', async ({ page }) => {
    await openApp(page);
    const dlg = await openDialog(page);
    await page.locator('#branding-file-logo').setInputFiles(logoBmp());
    await expect(dlg.getByRole('img', { name: 'logo' })).toBeVisible();
    await expect(page.locator('.toast-success')).toContainText('Logo salvat');
    const b = await stored(page);
    expect(b.logo).toMatch(/^data:image\/png;base64,/);
    expect(await dims(page, b.logo)).toEqual([300, 60]);   // 400×200 cu dreptunghi 300×60: marginile tăiate
    await dlg.getByRole('button', { name: 'Gata' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.locator('#brandingCount')).toHaveText('1 + 0');

    await page.reload();
    await page.waitForFunction(() => typeof (window as any).saveXML === 'function');
    const dlg2 = await openDialog(page);
    await expect(dlg2.getByRole('img', { name: 'logo' })).toBeVisible();
    await dlg2.getByRole('button', { name: 'Șterge logo' }).click();
    await expect(dlg2.getByRole('img', { name: 'logo' })).toHaveCount(0);
    expect((await stored(page)).logo).toBeNull();
  });

  test('fisier care nu e imagine: mesaj de eroare, nimic salvat', async ({ page }) => {
    await openApp(page);
    await openDialog(page);
    await page.locator('#branding-file-logo').setInputFiles({ name: 'factura.xml', mimeType: 'image/png', buffer: Buffer.from('<Invoice/>') });
    await expect(page.locator('.toast-error')).toContainText('nu este o imagine');
    expect((await stored(page))?.logo ?? null).toBeNull();
  });

  test('certificari: cel mult 6 (a 7-a refuzata cu mesaj), „+ Adauga” inactiv la 6, ✕ sterge una', async ({ page }) => {
    await openApp(page);
    const dlg = await openDialog(page);
    await page.locator('#branding-file-cert').setInputFiles([0, 1, 2, 3, 4, 5, 6].map(certBmp));
    await expect(page.locator('.toast-warning')).toContainText('Cel mult 6');
    await expect(dlg.getByRole('img', { name: /certificarea/ })).toHaveCount(6);
    await expect(dlg.getByRole('button', { name: '+ Adaugă' })).toBeDisabled();
    await expect(dlg).toContainText('6 din 6');
    expect((await stored(page)).certs).toHaveLength(6);
    expect(await dims(page, (await stored(page)).certs[0])).toEqual([100, 100]);
    await dlg.getByRole('button', { name: 'Șterge certificarea 2' }).click();
    await expect(dlg.getByRole('img', { name: /certificarea/ })).toHaveCount(5);
    await expect(dlg.getByRole('button', { name: '+ Adaugă' })).toBeEnabled();
    expect((await stored(page)).certs).toHaveLength(5);
  });

  test('„Sterge profil” nu sterge logo-ul si certificarile', async ({ page }) => {
    await openApp(page);
    await seedBranding(page, 'centrat', 2);
    await page.locator('[name="supplierName"]').fill('FIRMA TEST SRL');
    await page.locator('#btnSaveProfile').click();
    await page.locator('#btnDeleteProfile').click();
    const b = await stored(page);
    expect(b.logo).toBeTruthy();
    expect(b.certs).toHaveLength(2);
    expect(b.model).toBe('centrat');
  });
});

test.describe('logo si certificari in PDF', () => {
  test('fara logo si certificari: PDF-ul nu are imagini (ca inainte)', async ({ page }) => {
    test.setTimeout(60000);
    await openWithFixture(page);
    expect(pdfHasImage(await downloadPdf(page))).toBe(false);
  });

  for (const [model, check] of [
    ['clasic', (x: number) => x < 20],
    ['antet', (x: number) => x > 140],
    ['centrat', (x: number) => x > 80 && x < 110],
  ] as const) {
    test(`model ${model}: logo pe pagina 1, titlul la locul lui`, async ({ page }) => {
      test.setTimeout(60000);
      await openWithFixture(page);
      await seedBranding(page, model, 0);
      const buf = await downloadPdf(page);
      expect(pdfHasImage(buf)).toBe(true);
      expect(imageDrawsPerPage(buf)).toEqual([1]);
      const title = pdfRuns(buf).find(r => r.text === 'FACTURĂ')!;
      expect(check(title.x), `x titlu ${title.x}`).toBe(true);
      // clasic și centrat: titlul sub logo (logo 60×12 mm de la y=15)
      if (model !== 'antet') expect(title.y).toBeGreaterThan(27);
      for (const t of ['Nr. TST 0001', 'Produs Alfa', '297,50']) expect(pdfText(buf)).toContain(t);
    });
  }

  test('45 de articole, model clasic: logo doar pe pagina 1, certificarile pe fiecare pagina, sub tabel', async ({ page }) => {
    test.setTimeout(90000);
    await openWithFixture(page);
    await seedBranding(page, 'clasic', 3);
    await page.evaluate(() => {
      for (let i = 0; i < 43; i++) (window as any).addLineItem();
      document.querySelectorAll('.line-item').forEach((el, i) => {
        const idx = (el as HTMLElement).dataset.index;
        if (i < 2) return;
        (document.querySelector(`[name="description${idx}"]`) as HTMLInputElement).value = `Articol ${i + 1} cu o denumire destul de lunga ca sa treaca pe doua randuri in tabelul din PDF`;
        const p = document.querySelector(`[name="price${idx}"]`) as HTMLInputElement;
        p.value = '10'; p.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    const buf = await downloadPdf(page);
    const per = imageDrawsPerPage(buf);
    expect(per.length).toBeGreaterThan(1);
    expect(per).toEqual([4, ...Array(per.length - 1).fill(3)]);
    // niciun rând de tabel în zona certificărilor (de la 274 mm)
    const low = pdfRuns(buf).filter(r => r.y > 270 && !r.text.startsWith('Factura '));
    expect(low, JSON.stringify(low)).toEqual([]);
    expect(pdfText(buf)).toContain('Articol 45 cu o denumire');
  });

  test('model antet: certificarile in antet, deasupra liniei, nu in subsol', async ({ page }) => {
    test.setTimeout(60000);
    await openWithFixture(page);
    await seedBranding(page, 'antet', 2);
    const buf = await downloadPdf(page);
    expect(imageDrawsPerPage(buf)).toEqual([3]);
    const furnizor = pdfRuns(buf).find(r => r.text === 'FURNIZOR')!;
    expect(furnizor.y).toBeGreaterThan(45);      // antetul a crescut cu rândul de certificări
  });
});

test.describe('logo si certificari la tiparire', () => {
  for (const template of ['standard', 'compact']) {
    test(`${template}, clasic: logo deasupra titlului, certificarile in subsolul fix`, async ({ page, context }) => {
      await context.addInitScript(() => { window.print = () => {}; });
      await openWithFixture(page);
      await seedBranding(page, 'clasic', 2);
      const popup = await openPrint(page, context, template);
      await expect(popup.locator('body')).toHaveClass(/model-clasic/);
      const logo = popup.locator('.invoice-header .print-logo');
      await expect(logo).toBeVisible();
      const title = popup.locator('.invoice-title');
      expect((await logo.boundingBox())!.y).toBeLessThan((await title.boundingBox())!.y);
      await expect(popup.locator('.print-certs-footer img')).toHaveCount(2);
      // loc rezervat pe fiecare pagină tipărită (tfoot se repetă), ca tabelul să nu intre sub certificări
      await expect(popup.locator('table.print-wrap > tfoot .print-foot-space')).toHaveCount(1);
      await expect(popup.locator('table.print-wrap .invoice-container .print-certs-footer')).toHaveCount(1);
    });
  }

  for (const template of ['standard', 'compact']) {
    test(`${template}, antet lat cu logo lat: titlul, numarul si datele nu intra sub codul QR`, async ({ page, context }) => {
      await context.addInitScript(() => { window.print = () => {}; });
      await openWithFixture(page);
      await seedBranding(page, 'antet', 2);
      const popup = await openPrint(page, context, template);
      await expect(popup.locator('#qrcode img, #qrcode canvas').first()).toBeAttached();
      const qr = (await popup.locator('.qr-section').boundingBox())!;
      for (const sel of ['.invoice-title', '.invoice-number', '.invoice-dates']) {
        const t = popup.locator(sel).first();
        // lățimea textului, nu a blocului (blocul se întinde pe toată coloana)
        const right = await t.evaluate(el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; });
        expect(right, `${sel} se termina la ${right}, QR incepe la ${qr.x}`).toBeLessThanOrEqual(qr.x);
      }
    });
  }

  test('antet: logo in stanga, certificarile in antet deasupra liniei albastre; centrat: logo centrat', async ({ page, context }) => {
    await context.addInitScript(() => { window.print = () => {}; });
    await openWithFixture(page);
    await seedBranding(page, 'antet', 2);
    let popup = await openPrint(page, context);
    await expect(popup.locator('.invoice-header > .print-logo')).toBeVisible();
    // certificările stau în antet, deasupra liniei albastre (marginea de jos a antetului)
    await expect(popup.locator('.invoice-header > .print-certs img')).toHaveCount(2);
    const hdr = (await popup.locator('.invoice-header').boundingBox())!;
    const cb = (await popup.locator('.print-certs').boundingBox())!;
    expect(cb.y + cb.height, 'certificarile se termina deasupra liniei').toBeLessThanOrEqual(hdr.y + hdr.height);
    await expect(popup.locator('.print-certs-footer')).toHaveCount(0);
    await popup.close();

    await seedBranding(page, 'centrat', 1);
    popup = await openPrint(page, context);
    const box = (await popup.locator('.print-logo').boundingBox())!;
    const page_w = await popup.evaluate(() => document.querySelector('.invoice-container')!.getBoundingClientRect());
    const center = box.x + box.width / 2, pageCenter = page_w.x + page_w.width / 2;
    expect(Math.abs(center - pageCenter), `centru logo ${center} / pagina ${pageCenter}`).toBeLessThan(30);
  });

  test('fara logo si certificari: fereastra de tiparire ca inainte', async ({ page, context }) => {
    await context.addInitScript(() => { window.print = () => {}; });
    await openWithFixture(page);
    const popup = await openPrint(page, context);
    await expect(popup.locator('.print-logo, .print-certs')).toHaveCount(0);
  });
});
