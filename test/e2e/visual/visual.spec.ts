import { test, expect } from '../helpers/test';
import { openApp, fx, loadXmlFile, setField } from '../helpers/app';
import { addLine, fillParty, fillHeader, newInvoiceFilled, mockReceiver } from '../helpers/ui';
import { openStable, openStableWithFixture, shot, waitFonts } from '../helpers/visual';
import { logoBmp, certBmp } from '../helpers/images';
import { makeZip } from '../helpers/ui';
import { seedDb, waitDraft, xmlWithNumber, waitInvoices } from '../helpers/appdb';
import * as fs from 'fs';
import { ubl, quarterData, addPayment } from '../helpers/rapoarte';

/** Logo + certificări încărcate prin fereastra din meniul „Tipărește / PDF”; fereastra rămâne deschisă. */
async function openPrintMenu(page: any) {
  const icon = page.locator('.m-bar-tools button', { hasText: 'PDF' });
  if (await icon.isVisible()) await icon.click(); else await page.locator('#btnPrintMenu').click();
}

async function uploadBranding(page: any, certs = 4) {
  await openPrintMenu(page);
  await page.locator('#btnBranding').click();
  await page.locator('#branding-file-logo').setInputFiles(logoBmp());
  await expect(page.locator('#branding-logo img')).toBeVisible();
  if (certs) await page.locator('#branding-file-cert').setInputFiles([...Array(certs).keys()].map(certBmp));
  await expect(page.locator('#branding-certs img')).toHaveCount(certs);
  await page.locator('.toast').evaluateAll((els: Element[]) => els.forEach(e => e.remove()));
}


/** Comutatorul „Prețuri cu TVA inclus” are aceeași înălțime și linie ca „Adaugă Articol”; fără textul explicativ dedesubt. */
async function expectToggleLikeButton(page: any) {
  const t = await page.locator('#inclVatToggle').boundingBox();
  const b = await page.locator('#lineItems .section-title').getByRole('button', { name: 'Adaugă Articol' }).boundingBox();
  expect(Math.abs(t.height - b.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(t.y - b.y)).toBeLessThanOrEqual(1);
  await expect(page.getByText('ca pe bonul fiscal')).toHaveCount(0);
}

/** receiver.php?action=bnr simulat (Curs BNR automat, docs/plan-curs-bnr.md). */
const mockBnr = (page: any) => page.route(/receiver\.php\?action=bnr/, (r: any) =>
  r.fulfill({ json: { moneda: 'EUR', curs: '4.9775', data: '2026-03-09' } }));

/** Factură în EUR: Monedă TVA RON și cursul BNR cu rândul „BNR, 09.03.2026”. */
async function eurWithBnr(page: any) {
  await setField(page, 'documentCurrencyCode', 'EUR');
  await expect(page.locator('#exchangeRateContainer .bnr-note')).toHaveText('BNR, 09.03.2026');
  await page.locator('h1').first().click();
}

// Asezare in pagina, fara capturi de referinta: fiecare shot() verifica suprapuneri, iesiri din ecran,
// butoane taiate si etichete fara camp (helpers/visual.ts) si salveaza captura in visual-shots/ pentru privit.
// Ruleaza la fel pe orice calculator (Windows/Linux). Ceas inghetat (15.03.2026), viewport 1280x900.

test.describe('formular', () => {
  test('antet scund, unelte pe randul breadcrumb (beta-90)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await shot(page, 'antet-unelte');
  });
  test('lista Facturi: unelte langa breadcrumb (beta-90)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('#app-crumb').getByRole('link', { name: 'Facturi' }).click();
    await page.locator('#app-list').waitFor();
    await shot(page, 'antet-unelte-lista');
  });
  test('subsol la stanga (beta-90)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('.app-footer').scrollIntoViewIfNeeded();
    await shot(page.locator('.app-footer'), 'subsol');
  });

  test('formular gol', async ({ page, context }) => {
    await openStable(page, context);
    await shot(page, 'formular-gol', { fullPage: true });
  });

  test('factura incarcata', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await shot(page, 'factura-incarcata', { fullPage: true });
  });

  test('factura noua completata de la zero (modal inchis, totaluri)', async ({ page, context }) => {
    await openStable(page, context);
    await newInvoiceFilled(page);
    await waitFonts(page);
    await shot(page, 'factura-noua-completata', { fullPage: true });
  });

  test('calendar deschis pe data emiterii', async ({ page, context }) => {
    await openStable(page, context);
    await page.locator('[name="issueDate"]').locator('xpath=..').locator('.calendar-button').click();
    await expect(page.locator('.pika-single:not(.is-hidden)')).toBeVisible();
    await shot(page, 'calendar-deschis');
  });

  test('detalii suplimentare si coduri de identificare deschise', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    const line = page.locator('#lineItems .line-item').first();
    await line.getByRole('button', { name: /Detalii Suplimentare/ }).click();
    await line.locator('.identification-buttons button').first().click();
    await shot(line, 'linie-detalii-identificari');
  });

  test('reducere + taxa globala adaugate', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.getByRole('button', { name: 'Adaugă Reducere/Taxă' }).click();
    await setField(page, 'chargeAmount0', '10');
    await shot(page.locator('#allowanceCharges'), 'reduceri-taxe');
  });

  test('eroare IBAN sub camp', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    const iban = page.locator('[name="paymentMeansIBAN0"]');
    await iban.fill('RO00INVALID');
    await iban.blur();
    await expect(page.locator('#paymentMeansIBAN0-error')).toBeVisible();
    await shot(page.locator('#paymentMeansSection'), 'plata-iban-invalid');
  });

  test('sectiunea Livrare completata (K, adresa DE)', async ({ page, context }) => {
    await openStableWithFixture(page, context, 'factura-k-livrare.xml');
    await shot(page.locator('#deliverySection'), 'livrare-completata');
  });
});

test.describe('defalcare TVA', () => {
  test('defalcare restransa: doar Total TVA', async ({ page, context }) => {
    await openStableWithFixture(page, context, 'factura-scutiri.xml');
    await shot(page.locator('.totals'), 'defalcare-tva-restransa');
  });

  test('defalcare cu scutiri (S, Z, E, AE)', async ({ page, context }) => {
    await openStableWithFixture(page, context, 'factura-scutiri.xml');
    await page.locator('#vatBreakdown .vat-toggle').click(); // beta-96: se deschide din „Total TVA”
    await shot(page.locator('.totals'), 'defalcare-tva-scutiri');
  });

  test('defalcare K/G (livrare intracomunitara / export)', async ({ page, context }) => {
    await openStableWithFixture(page, context, 'factura-k-g.xml');
    await page.locator('#vatBreakdown .vat-toggle').click(); // beta-96: se deschide din „Total TVA”
    await shot(page.locator('.totals'), 'defalcare-tva-k-g');
  });
});

test.describe('modale, meniuri, panouri', () => {
  test('Numerotare (⚙ lângă Număr Factură)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('#btnNumbering').click();
    await expect(page.locator('#modal-new-invoice')).toHaveClass(/is-open/);
    await waitFonts(page);
    await shot(page, 'modal-numerotare');
  });

  test('meniul Tipareste deschis (sub total)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('#btnPrintMenu').click();
    await expect(page.locator('#printMenu')).toBeVisible();
    await shot(page, 'meniu-tipareste');
  });

  test('meniul Tipareste cu pagina derulata la capat (se deschide deasupra, incape tot)', async ({ page, context }) => {
    await page.setViewportSize({ width: 1366, height: 650 });
    await openStableWithFixture(page, context);
    await page.getByRole('button', { name: 'Adaugă Reducere/Taxă' }).click();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.locator('#btnPrintMenu').click();
    const box = await page.locator('#printMenu').boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(650);
    await shot(page, 'meniu-tipareste-deasupra');
  });

  test('curs BNR automat: factura in EUR, Detalii Factura', async ({ page, context }) => {
    await mockBnr(page);
    await openStableWithFixture(page, context);
    await eurWithBnr(page);
    await shot(page.locator('.invoice-details'), 'curs-bnr-detalii');
  });

  test('Date si confidentialitate deschis in subsol', async ({ page, context }) => {
    await mockReceiver(page);
    await openStable(page, context);
    await page.getByRole('button', { name: 'Date și confidențialitate' }).click();
    await page.locator('#privacyPanel').scrollIntoViewIfNeeded();
    await shot(page.locator('.app-footer'), 'subsol-confidentialitate');
  });

  test('fereastra Logo si certificari (logo + 6 certificari)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await uploadBranding(page, 6);
    await shot(page, 'dialog-logo-certificari');
  });

  test('meniul Tipareste / PDF cu model Antet lat si numarul de imagini', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await uploadBranding(page, 2);
    await page.getByRole('button', { name: 'Gata' }).click();
    await page.locator('#btnPrintMenu').click();
    await page.getByRole('menuitemradio', { name: 'Antet lat' }).click();
    await shot(page.locator('.totals'), 'meniu-tipareste-model');
  });

  test('articol extins cu discount (randul 2: discount sub Pret, motiv sub TVA)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.getByRole('button', { name: /Detalii Suplimentare/ }).first().click();
    await page.locator('[name="lineDiscount0"]').fill('20');
    await page.locator('h1').click();
    await shot(page.locator('.line-items'), 'articol-extins-discount');
  });

  test('Preturi cu TVA inclus: comutator pornit, etichete „cu TVA”, total linie cu TVA', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('#pricesInclVat').check();
    await page.getByRole('button', { name: /Detalii Suplimentare/ }).first().click();
    await page.locator('[name="lineDiscount0"]').fill('5');
    await page.locator('h1').click();
    await expectToggleLikeButton(page);
    await shot(page.locator('.line-items'), 'pret-cu-tva-articole');
    await shot(page.locator('.totals'), 'pret-cu-tva-totaluri');
  });

  test('articol cu detaliile inchise: Salveaza in catalog langa Detalii Suplimentare', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await shot(page.locator('.line-item').first(), 'articol-catalog-detalii-inchise');
  });

  test('banner an nou (secventa din anul trecut)', async ({ page, context }) => {
    await context.addInitScript(() => {
      localStorage.setItem('efactura.sequence.v1', JSON.stringify({ serie: 'RFT', an: 2025, contor: 12, includeAn: true, cifre: 4 }));
    });
    await openStable(page, context);
    await expect(page.locator('#year-rollover-banner')).toBeVisible();
    await shot(page.locator('#year-rollover-banner'), 'banner-an-nou');
  });

  test('Factura Noua: direct factura goala, ⚙ langa numar', async ({ page, context }) => {
    await openStable(page, context);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await expect(page.locator('#btnNumbering')).toBeVisible();
    await waitFonts(page);
    await shot(page, 'factura-noua-directa');
  });

  test('toast „Articol sters” cu Anuleaza', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('.line-item').first().locator('.remove-line-item').click();
    const toast = page.locator('.toast', { hasText: 'Articol șters' });
    await expect(toast).toBeVisible();
    await shot(toast, 'toast-articol-sters');
  });

  test('toast de succes', async ({ page, context }) => {
    await openStable(page, context);
    await page.evaluate(() => (window as any).showToast('Profil furnizor salvat', 'success', 'Se refoloseste la factura noua.'));
    const toast = page.locator('.toast').first();
    await page.addStyleTag({ content: '.toast-container{visibility:visible !important}' });
    await expect(toast).toBeVisible();
    await shot(toast, 'toast-succes');
  });

  test('panou de validare BR extins (factura cu erori)', async ({ page, context }) => {
    await openStable(page, context);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await addLine(page, { description: 'Articol fara date furnizor', quantity: '1', price: '10' });
    await page.keyboard.press('Escape');
    await page.locator('#vatBreakdown').click({ position: { x: 5, y: 5 } });
    await page.locator('#br-panel-header').click();
    await expect(page.locator('#br-panel')).toHaveClass(/is-expanded/);
    await waitFonts(page);
    await shot(page, 'panou-validare-br');
  });

  test('mod multi-fisier: sidebar cu doua facturi', async ({ page, context }) => {
    await openStable(page, context);
    await page.locator('#fileInput').setInputFiles([fx('factura-baza.xml'), fx('factura-baza-b.xml')]);
    await expect(page.locator('#xml-sidebar .xml-sidebar-item')).toHaveCount(2);
    await page.locator('#lineItems .line-item').first().waitFor();
    await setField(page, 'customerName', 'Client modificat SRL');
    await waitFonts(page);
    await shot(page, 'sidebar-multi-fisier', { fullPage: true });
  });
});

test.describe('previzualizare tiparire', () => {
  for (const [label, name] of [['standard', 'print-standard'], ['compact', 'print-compact']] as const) {
    test(`print ${label}`, async ({ page, context }) => {
      await openStableWithFixture(page, context);
      await page.locator('#btnPrintMenu').click();
      const popupP = context.waitForEvent('page');
      await page.locator(`[data-action="format"][data-format="${label}"]`).click(); await page.locator('[data-action="print"]').click();
      const popup = await popupP;
      await popup.waitForLoadState('load');
      await expect(popup.locator('body')).toContainText('TST 0001');
      await waitFonts(popup);
      await shot(popup, name, { fullPage: true });
    });
  }

  for (const [label, model] of [['standard', 'clasic'], ['standard', 'antet'], ['standard', 'centrat'], ['compact', 'clasic']] as const) {
    test(`print ${label} cu logo si certificari, model ${model}`, async ({ page, context }) => {
      await openStableWithFixture(page, context);
      await uploadBranding(page, 4);
      await page.getByRole('button', { name: 'Gata' }).click();
      await page.locator('#btnPrintMenu').click();
      await page.locator(`[data-model="${model}"]`).click();
      const popupP = context.waitForEvent('page');
      await page.locator(`[data-action="format"][data-format="${label}"]`).click(); await page.locator('[data-action="print"]').click();
      const popup = await popupP;
      await popup.waitForLoadState('load');
      await expect(popup.locator('.print-logo')).toBeVisible();
      await waitFonts(popup);
      await shot(popup, `print-${label}-logo-${model}`, { fullPage: true });
    });
  }

  for (const label of ['standard', 'compact']) {
    test(`print ${label} cu preturi cu TVA inclus (coloana Pret cu TVA)`, async ({ page, context }) => {
      await openStableWithFixture(page, context);
      await page.locator('#pricesInclVat').check();
      await page.getByRole('button', { name: /Detalii Suplimentare/ }).first().click();
      await page.locator('[name="lineDiscount0"]').fill('5');
      await page.locator('h1').click();
      await page.locator('#btnPrintMenu').click();
      const popupP = context.waitForEvent('page');
      await page.locator(`[data-action="format"][data-format="${label}"]`).click(); await page.locator('[data-action="print"]').click();
      const popup = await popupP;
      await popup.waitForLoadState('load');
      await expect(popup.locator('.items-table thead')).toContainText('Preț cu TVA');
      await waitFonts(popup);
      await shot(popup, `print-${label}-pret-cu-tva`, { fullPage: true });
    });

    test(`print ${label} cu livrare`, async ({ page, context }) => {
      await openStableWithFixture(page, context, 'factura-k-livrare.xml');
      await page.locator('#btnPrintMenu').click();
      const popupP = context.waitForEvent('page');
      await page.locator(`[data-action="format"][data-format="${label}"]`).click(); await page.locator('[data-action="print"]').click();
      const popup = await popupP;
      await popup.waitForLoadState('load');
      await expect(popup.locator('#print-delivery')).toBeVisible();
      await waitFonts(popup);
      await shot(popup, `print-${label}-cu-livrare`, { fullPage: true });
    });
  }
});

test.describe('mobil 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('antet scund, unelte pe randul breadcrumb (beta-90)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await shot(page, 'mobil-antet-unelte');
  });
  test('lista Facturi: unelte langa breadcrumb (beta-90)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('#app-crumb').getByRole('link', { name: 'Facturi' }).click();
    await page.locator('#app-list').waitFor();
    await shot(page, 'mobil-antet-unelte-lista');
  });
  test('subsol la stanga (beta-90)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('.app-footer').scrollIntoViewIfNeeded();
    await shot(page.locator('.app-footer'), 'mobil-subsol');
  });


  test('curs BNR automat: pasul Document in EUR (mobil 390)', async ({ page, context }) => {
    await mockBnr(page);
    await openStable(page, context);
    await page.getByRole('button', { name: 'Factură Nouă' }).tap();
    await eurWithBnr(page);
    await page.locator('.toast').evaluateAll((els: Element[]) => els.forEach(e => e.remove()));
    await shot(page.locator('[data-m-sec="doc"]'), 'mobil-curs-bnr');
  });

  test('Date si confidentialitate deschis in subsol (mobil 390)', async ({ page, context }) => {
    await mockReceiver(page);
    await openStable(page, context);
    await page.getByRole('button', { name: 'Date și confidențialitate' }).click();
    await page.locator('#privacyPanel').scrollIntoViewIfNeeded();
    await shot(page.locator('.app-footer'), 'mobil-subsol-confidentialitate');
  });

  test('articol sters: toast cu Anuleaza (mobil 390)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-sec="lines"] > .section-title').tap();
    await page.locator('.line-item').nth(1).locator('.remove-line-item').tap();
    await expect(page.locator('.toast', { hasText: 'Articol șters' })).toBeVisible();
    await shot(page, 'mobil-articol-sters');
  });

  test('articol deschis, detalii inchise: Salveaza in catalog (mobil 390)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-sec="lines"] > .section-title').tap();
    await page.locator('#lineItems .m-line-head').first().tap();
    await expect(page.locator('.line-item').first().getByRole('button', { name: 'Salvează în catalog' })).toBeVisible();
    await page.locator('.line-item').first().evaluate(el => el.scrollIntoView({ block: 'center' }));
    await shot(page.locator('.line-item').first(), 'mobil-articol-catalog');
  });

  test('Preturi cu TVA inclus: comutator si articol deschis (mobil 390)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-sec="lines"] > .section-title').tap();
    await page.locator('#inclVatToggle').tap();
    await expect(page.locator('#pricesInclVat')).toBeChecked();
    await page.locator('#lineItems .m-line-head').first().tap();
    await expectToggleLikeButton(page);
    await shot(page.locator('[data-m-sec="lines"]'), 'mobil-pret-cu-tva');
  });

  test('fereastra Logo si certificari (mobil 390)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await uploadBranding(page, 6);
    await shot(page, 'mobil-dialog-logo-certificari');
  });

  test('formular gol (mobil)', async ({ page, context }) => {
    await openStable(page, context);
    await shot(page, 'mobil-formular-gol', { fullPage: true });
  });

  test('factura incarcata (mobil)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await shot(page, 'mobil-factura-incarcata', { fullPage: true });
  });

  test('totaluri + meniul Tipareste (mobil)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await openPrintMenu(page);
    await expect(page.locator('#printMenu')).toBeVisible();
    await shot(page, 'mobil-totaluri-tipareste');
  });

  test('acordeon: Furnizor deschis, restul pliate (mobil)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-sec="supplier"] > .section-title').tap();
    await expect(page.locator('[data-m-sec="supplier"]')).toHaveClass(/m-open/);
    await shot(page, 'mobil-acordeon', { fullPage: true });
  });

  test('Factura Noua, pasul Furnizor (mobil)', async ({ page, context }) => {
    await openStable(page, context);
    await page.getByRole('button', { name: 'Factură Nouă' }).tap();
    await page.locator('.m-bar-next').tap();
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '2');
    await shot(page, 'mobil-pas-furnizor');
  });
});

// Telefon real (412x915, ca Android-ul folosit la test): stările în care au apărut probleme pe 14.12.2026
// (✕ peste săgeată, erori nevăzute, TVA rămas Neplătitor după „Caută”, titlu fix la derulare).
test.describe('mobil 412x915', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  test('articol deschis: ▲▼ in Cantitate / Pret / Discount, Pret si TVA pe un rand (beta-97)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-goto="4"]').tap();
    const line = page.locator('#lineItems .line-item').first();
    await line.locator('> .m-line-head').tap();
    await line.getByRole('button', { name: /Detalii Suplimentare/ }).tap();
    await line.evaluate(el => el.scrollIntoView({ block: 'start' }));
    await shot(line, 'mobil412-articol-pas');
  });

  test('antet scund, unelte pe randul breadcrumb (beta-90)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await shot(page, 'mobil412-antet-unelte');
  });
  test('lista Facturi: unelte langa breadcrumb (beta-90)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('#app-crumb').getByRole('link', { name: 'Facturi' }).click();
    await page.locator('#app-list').waitFor();
    await shot(page, 'mobil412-antet-unelte-lista');
  });
  test('subsol la stanga (beta-90)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('.app-footer').scrollIntoViewIfNeeded();
    await shot(page.locator('.app-footer'), 'mobil412-subsol');
  });

  const CIF = { found: true, cui: 1879855, denumire: 'ROMFAST SRL', nrRegCom: 'J13/626/1991', tvaActiv: true,
    strada: 'Bld. Mamaia 17', adresa: 'BLD. MAMAIA 17, CONSTANTA', oras: 'CONSTANTA', judetCod: 'RO-CT', codPostal: '900000' };

  test('curs BNR automat: pasul Document in EUR (mobil 412)', async ({ page, context }) => {
    await mockBnr(page);
    await openStable(page, context);
    await page.getByRole('button', { name: 'Factură Nouă' }).tap();
    await eurWithBnr(page);
    await page.locator('.toast').evaluateAll((els: Element[]) => els.forEach(e => e.remove()));
    await shot(page.locator('[data-m-sec="doc"]'), 'mobil412-curs-bnr');
  });

  test('Factura Noua: pasul Document cu ⚙ langa numar; Numerotare (mobil 412)', async ({ page, context }) => {
    await openStable(page, context);
    await page.getByRole('button', { name: 'Factură Nouă' }).tap();
    await expect(page.locator('#btnNumbering')).toBeVisible();
    await waitFonts(page);
    await shot(page, 'mobil412-factura-noua-numar');
    await page.locator('#btnNumbering').tap();
    await expect(page.locator('#modal-new-invoice')).toHaveClass(/is-open/);
    await shot(page, 'mobil412-numerotare');
  });

  test('factura deschisa pe telefon: pasii, pe Verificare, placile SPV · Sold · Repeta (mobil 412)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('.m-bar-store').tap();
    await expect(page.locator('.app-tile')).toHaveCount(3);
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitFonts(page);
    await shot(page, 'mobil412-editare-verificare');
  });

  test('Date si confidentialitate deschis in subsol (mobil 412)', async ({ page, context }) => {
    await mockReceiver(page);
    await openStable(page, context);
    await page.getByRole('button', { name: 'Date și confidențialitate' }).click();
    await page.locator('#privacyPanel').scrollIntoViewIfNeeded();
    await shot(page.locator('.app-footer'), 'mobil412-subsol-confidentialitate');
    // capătul panoului nu rămâne sub bara de jos
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await shot(page, 'mobil412-subsol-confidentialitate-capat');
  });

  test('articol sters: toast cu Anuleaza deasupra barei de jos (mobil 412)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-sec="lines"] > .section-title').tap();
    await page.locator('.line-item').nth(1).locator('.remove-line-item').tap();
    await expect(page.locator('.toast', { hasText: 'Articol șters' })).toBeVisible();
    await shot(page, 'mobil412-articol-sters');
  });

  test('articol deschis, detalii inchise: Salveaza in catalog (mobil 412)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-sec="lines"] > .section-title').tap();
    await page.locator('#lineItems .m-line-head').first().tap();
    await expect(page.locator('.line-item').first().getByRole('button', { name: 'Salvează în catalog' })).toBeVisible();
    await page.locator('.line-item').first().evaluate(el => el.scrollIntoView({ block: 'center' }));
    await shot(page.locator('.line-item').first(), 'mobil412-articol-catalog');
  });

  test('meniul Tipareste / PDF se deschide de jos (mobil 412)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await openPrintMenu(page);
    await expect(page.locator('#printMenu')).toBeVisible();
    await shot(page, 'mobil412-meniu-tipareste');
  });

  test('fereastra Logo si certificari (mobil 412)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await uploadBranding(page, 6);
    await shot(page, 'mobil412-dialog-logo-certificari');
  });

  test('antet pe un rand si totaluri compacte', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await shot(page.locator('.header'), 'mobil412-antet');
    await page.locator('.totals').scrollIntoViewIfNeeded();
    await shot(page.locator('.totals'), 'mobil412-totaluri');
  });

  test('Preturi cu TVA inclus: comutator in capul Articole, prima linie deschisa, a doua pliata (mobil 412)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-sec="lines"] > .section-title').tap();
    await page.locator('#inclVatToggle').tap();
    await expect(page.locator('#pricesInclVat')).toBeChecked();
    await page.locator('#lineItems .m-line-head').first().tap();
    await expect(page.locator('#lineItems .m-line-head').nth(1)).toContainText('cu TVA');
    await expectToggleLikeButton(page);
    await shot(page.locator('[data-m-sec="lines"]'), 'mobil412-pret-cu-tva');
  });

  test('articole: prima linie deschisa, a doua pliata (✕ langa sageata)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-sec="lines"] > .section-title').tap();
    await page.locator('#lineItems .m-line-head').first().tap();
    await expect(page.locator('[name="description0"]')).toBeVisible();
    await shot(page.locator('[data-m-sec="lines"]'), 'mobil412-articole');
  });

  test('profil furnizor: 3 unelte cu iconita pe titlul verde (beta-92)', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.evaluate(() => { localStorage.setItem('efactura.profil.v1', JSON.stringify({ supplierName: 'X' })); });
    await page.locator('#btnSaveProfile').evaluate((b: HTMLElement) => b.click());
    await page.locator('[data-m-goto="2"]').tap();
    await expect(page.locator('#btnUseProfile')).toBeVisible();
    await shot(page.locator('[data-m-sec="supplier"]'), 'mobil412-profil-furnizor');
    // Verificare: titlul verde, uneltele albe
    await page.locator('[data-m-goto="5"]').tap();
    await page.locator('[data-m-sec="supplier"] > .section-title').tap();
    await expect(page.locator('[data-m-sec="supplier"].m-open #btnUseProfile')).toBeVisible();
    await shot(page.locator('[data-m-sec="supplier"]'), 'mobil412-profil-furnizor-verificare');
  });

  test('erori listate in sectiunea Furnizor (pornire, furnizor gol)', async ({ page, context }) => {
    await openStable(page, context);
    await page.locator('[data-m-goto="2"]').tap();
    await expect(page.locator('[data-m-sec="supplier"] .m-sec-err').first()).toBeVisible();
    await shot(page.locator('[data-m-sec="supplier"]'), 'mobil412-erori-furnizor');
  });

  test('titlul sectiunii deschise ramane sus la derulare', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-sec="supplier"] > .section-title').tap();
    await page.evaluate(() => { const s = document.querySelector('[name="supplierCity"]')!; window.scrollTo(0, s.getBoundingClientRect().top + scrollY - 250); });
    await shot(page, 'mobil412-titlu-fix');
  });

  test('pornire + Cauta ANAF pe furnizor: date completate, fara erori, articol cota standard', async ({ page, context }) => {
    await mockReceiver(page, { cif: CIF });
    await openStable(page, context);
    await page.locator('[data-m-goto="2"]').tap();
    await page.locator('[name="supplierVAT"]').fill('1879855');
    await page.locator('#btnLookupSupplierCif').tap();
    await expect(page.locator('[name="supplierName"]')).toHaveValue('ROMFAST SRL');
    await page.locator('[name="supplierVAT"]').blur();
    await shot(page.locator('[data-m-sec="supplier"]'), 'mobil412-dupa-cauta-furnizor');
    await page.locator('[data-m-goto="4"]').tap();
    await expect(page.locator('#lineItems .m-line-head').first()).toContainText('TVA 21%');
    await shot(page.locator('[data-m-sec="lines"]'), 'mobil412-dupa-cauta-articol');
  });

  test('Livrare deschisa fara tara: fara eticheta Județ singura, Orasul pe tot randul', async ({ page, context }) => {
    await openStable(page, context);
    await page.locator('[data-m-goto="5"]').tap(); // pornește în pași; Livrare e în Verificare
    await page.locator('[data-m-sec="delivery"] > .section-title').tap();
    await expect(page.locator('[name="deliveryCity"]')).toBeVisible();
    await shot(page.locator('[data-m-sec="delivery"]'), 'mobil412-livrare-fara-tara');
  });

  test('Reduceri/Taxe deschisa fara randuri: mesaj + totaluri 0,00', async ({ page, context }) => {
    await openStableWithFixture(page, context);
    await page.locator('[data-m-sec="charges"] > .section-title').tap();
    await page.locator('#allowanceCharges').scrollIntoViewIfNeeded();
    await shot(page, 'mobil412-reduceri-goale');
  });

  test('Factura Noua, pasul 5 Verificare cu Furnizor deschis', async ({ page, context }) => {
    await openStable(page, context);
    await page.getByRole('button', { name: 'Factură Nouă' }).tap();
    await page.locator('[data-m-goto="5"]').tap();
    await page.locator('[data-m-sec="supplier"] > .section-title').tap();
    await page.evaluate(() => { const s = document.querySelector('[name="supplierCity"]')!; window.scrollTo(0, s.getBoundingClientRect().top + scrollY - 250); });
    await shot(page, 'mobil412-verificare-derulat');
  });
});

// E1: meniul ☰, benzile (ciornă, backup) și fereastra Backup, la desktop și pe telefon.
for (const [label, vp, pre] of [
  ['desktop 1280', null, ''], ['mobil 390x844', { width: 390, height: 844 }, 'mobil-'], ['mobil 412x915', { width: 412, height: 915 }, 'mobil412-'],
] as const) {
  test.describe(`aplicatia (E1): ${label}`, () => {
    if (vp) test.use({ viewport: vp, hasTouch: true, isMobile: true });

    test('meniul ☰ deschis, banda ciornei', async ({ page, context }) => {
      await openStable(page, context);
      await page.locator('#btnAppMenu').click();
      await expect(page.locator('#app-menu')).toBeVisible();
      await shot(page, `${pre}meniu-aplicatie`);
      await page.keyboard.press('Escape');
      await setField(page, 'invoiceNumber', 'TST 0099');
      await waitDraft(page);
      await page.reload();
      await expect(page.locator('.app-band[data-band="draft"]')).toBeVisible();
      await shot(page, `${pre}banda-ciorna`);
    });

    test('Salvează / Generează XML: nesalvată, salvată, lista cu „Cu erori” și „Fără XML”', async ({ page, context }) => {
      await openStableWithFixture(page, context);
      const scrollTotals = async () => {
        if (pre) await page.locator('.m-bar').scrollIntoViewIfNeeded();
        else await page.locator('.doc-actions').scrollIntoViewIfNeeded();
      };
      await scrollTotals();
      await shot(page, `${pre}salvare-nesalvata`);
      if (pre) await page.locator('.m-bar-store').click(); else await page.locator('#btnSave').click();
      await expect(pre ? page.locator('.m-bar-store') : page.locator('#btnSave')).toHaveClass(/is-saved/);
      await page.locator('.toast').first().waitFor();
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
      await scrollTotals();
      await shot(page, `${pre}salvare-salvata`);
      // a doua factură, cu erori, doar salvată
      await page.evaluate(() => {
        (document.querySelector('[name="invoiceNumber"]') as HTMLInputElement).value = 'TST 0002';
        (document.querySelector('[name="customerName"]') as HTMLInputElement).value = '';
        (window as any).saveInvoice();
      });
      await waitInvoices(page, 2);
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
      await page.locator('#btnAppMenu').click();
      await page.locator('#app-menu-list').click();
      await page.locator('#list-period').selectOption('all');
      await expect(page.locator('#list-body .list-chip.is-err')).toBeVisible();
      await shot(page, `${pre}facturi-cipuri-salvare`);
    });

    test('CIF greșit lângă Caută: câmpul rămâne lat, mesajul sub el', async ({ page, context }) => {
      await page.route('**/receiver.php?action=ping', r => r.fulfill({ json: { pong: true } }));
      await openStableWithFixture(page, context);
      const sec = page.locator('[data-m-sec="customer"]');
      if (pre) { await sec.locator('> .section-title').click(); await expect(sec).toHaveClass(/m-open/); }
      await expect(page.locator('#btnLookupCustomerCif')).toBeVisible();
      await page.locator('[name="customerVAT"]').fill('RO12345675');
      await page.locator('#btnLookupCustomerCif').click();
      await expect(page.locator('#customerVAT-error')).toBeVisible();
      await page.locator('[name="customerVAT"]').scrollIntoViewIfNeeded();
      await shot(page, `${pre}cif-gresit-cauta`);
    });

    test('„Caută”: client inactiv cu TVA la încasare, rândul sub Cod TVA', async ({ page, context }) => {
      await page.route('**/receiver.php?action=ping', r => r.fulfill({ json: { pong: true } }));
      await page.route(/receiver\.php\?action=cif/, r => r.fulfill({ json: {
        found: true, cui: 76543210, denumire: 'CLIENT TEST SRL', nrRegCom: 'J12/1/2015', tvaActiv: true, strada: 'Str. Exemplu 1',
        oras: 'CLUJ-NAPOCA', judetCod: 'RO-CJ', codPostal: '400000', telefon: '', statusEFactura: true,
        inactiv: true, dataInactivare: '2024-02-01', dataRadiere: '', tvaIncasare: true } }));
      await openStableWithFixture(page, context);
      const sec = page.locator('[data-m-sec="customer"]');
      if (pre) { await sec.locator('> .section-title').click(); await expect(sec).toHaveClass(/m-open/); }
      await expect(page.locator('#btnLookupCustomerCif')).toBeVisible();
      await page.locator('[name="customerVAT"]').fill('RO76543210');
      await page.locator('#btnLookupCustomerCif').click();
      await expect(page.locator('#customerVAT-anaf')).toBeVisible();
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
      await page.locator('#customerVAT-anaf').scrollIntoViewIfNeeded();
      await shot(page, `${pre}cif-inactiv-cauta`);
    });

    test('pagina Facturi: goală, plină (ciornă, storno), meniul ⋯', async ({ page, context }) => {
      const base = fs.readFileSync(fx('factura-baza.xml'), 'utf8');
      await openStable(page, context);
      await page.evaluate(() => localStorage.setItem('efactura.profil.v1', JSON.stringify({ supplierVAT: 'RO76543210' })));
      const go = async () => { await page.locator('#btnAppMenu').click(); await page.locator('#app-menu-list').click(); await expect(page.locator('#app-list')).toBeVisible(); };
      await go();
      await shot(page, `${pre}facturi-goala`);
      const named = (n: string, name: string, cui: string, pay?: string) =>
        xmlWithNumber(base, n, pay).replaceAll('CLIENT TEST SRL', name).replace('RO12345674', cui);
      await seedDb(page, [
        base,
        named('TST 0002', 'ȘTEFĂNESCU SERVICE SRL CU UN NUME FOARTE LUNG DE FIRMĂ', 'RO11111110', '1785.00'),
        named('TST 0003', 'GAMA COM SRL', 'RO22222229', '-119.00'),
        named('TST 0004', 'Persoană fizică test', '', '632.80'),
      ]);
      await page.locator('#btnAppMenu').click();
      await page.locator('#app-menu-invoice').click();
      await setField(page, 'invoiceNumber', 'TST 0005');
      await waitDraft(page);
      await go();
      await expect(page.locator('#list-body .list-row.is-draft')).toBeVisible();
      await shot(page, `${pre}facturi-plina`);
      await page.locator('#list-body .list-row:not(.is-draft) .list-more').first().click();
      await expect(page.locator('#list-menu')).toBeVisible();
      await shot(page, `${pre}facturi-meniu-rand`);
    });

    test('Facturi: Importă… / Export ZIP, fereastra după import, fila Primite, fișa primitei', async ({ page, context }) => {
      const base = fs.readFileSync(fx('factura-baza.xml'), 'utf8');
      const swap = (x: string) => x.replaceAll('RO76543210', '@C').replaceAll('RO12345674', 'RO76543210').replaceAll('@C', 'RO12345674')
        .replaceAll('FURNIZOR TEST SRL', '@N').replaceAll('CLIENT TEST SRL', 'FURNIZOR TEST SRL').replaceAll('@N', 'CLIENT TEST SRL');
      await openStable(page, context);
      await page.evaluate(() => localStorage.setItem('efactura.profil.v1', JSON.stringify({ supplierName: 'FURNIZOR TEST SRL', supplierVAT: 'RO76543210' })));
      await seedDb(page, [base, xmlWithNumber(base, 'TST 0002', '100.00')]);
      await page.locator('#btnAppMenu').click(); await page.locator('#app-menu-list').click();
      await page.locator('#list-period').selectOption('all');
      await expect(page.locator('#list-body .list-row')).toHaveCount(2);
      if (pre) {
        await page.locator('#btnListMore').click();
        await expect(page.locator('#list-menu')).toBeVisible();
        await shot(page, `${pre}facturi-import-meniu`);
        await page.keyboard.press('Escape');
      } else await shot(page, `${pre}facturi-emise-butoane`);
      const pdf = Buffer.from('%PDF-1.4').toString('base64');
      const recv = (n: string, name: string) => swap(xmlWithNumber(base, n)).replaceAll('CLIENT TEST SRL', name);
      const withAtt = recv('FE 884213', 'ALFA DISTRIBUȚIE SRL').replace('<cac:AccountingSupplierParty>',
        `<cac:AdditionalDocumentReference><cbc:ID>Anexa</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="application/pdf" filename="FE884213.pdf">${pdf}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>\n    <cac:AccountingSupplierParty>`);
      const spv = await makeZip({ '5001.xml': withAtt, 'semnatura_5001.xml': '<Signature/>' });
      const many = await makeZip({ 'a.xml': recv('BV 1042', 'BETA UTILITĂȚI SA CU UN NUME FOARTE LUNG DE FIRMĂ'), 'b.xml': recv('GM 77', 'GAMA COM SRL') });
      await page.locator('#importInput').setInputFiles([
        { name: '5001.zip', mimeType: 'application/zip', buffer: spv },
        { name: 'primite.zip', mimeType: 'application/zip', buffer: many },
        { name: 'TST 0001.xml', mimeType: 'text/xml', buffer: Buffer.from(base) },
        { name: 'scan factura.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') },
      ]);
      await expect(page.locator('#modal-import')).toHaveClass(/is-open/);
      await page.locator('#imp-bad summary').click();
      await shot(page, `${pre}facturi-import-fereastra`);
      await page.locator('#btnImpGo').click();
      await expect(page.locator('#list-body .list-row')).toHaveCount(3);
      await shot(page, `${pre}facturi-primite`);
      await page.locator('#list-body .list-row').filter({ hasText: 'FE 884213' }).click();
      await expect(page.locator('#app-recv')).toBeVisible();
      await shot(page, `${pre}facturi-primita-fisa`);
    });

    test('Sincronizare: banda, nesincronizat, sincronizat, Versiuni cu raportul, cipul „Conflict”', async ({ page, context }) => {
      const base = fs.readFileSync(fx('factura-baza.xml'), 'utf8');
      // calculator: folderul ales = „OneDrive” din OPFS; telefon: fără folder (Trimite / Adu)
      if (pre) await page.addInitScript(() => { delete (window as any).showDirectoryPicker; (navigator as any).canShare = () => false; });
      else await page.addInitScript(() => { (window as any).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive', { create: true }); });
      page.on('dialog', d => (d.type() === 'prompt' ? d.accept(pre ? 'Telefon' : 'PC birou') : d.accept()));
      await openStable(page, context);
      await page.evaluate(() => localStorage.setItem('efactura.profil.v1', JSON.stringify({ supplierName: 'FURNIZOR TEST SRL', supplierVAT: 'RO76543210' })));
      await seedDb(page, [base, xmlWithNumber(base, 'TST 0002', '100.00')]);
      await page.evaluate(() => new Promise<void>(res => {
        const r = indexedDB.open('efactura');
        r.onsuccess = () => {
          const t = r.result.transaction('meta', 'readwrite');
          t.objectStore('meta').put({ k: 'lastBackupAt', v: new Date(Date.now() - 12 * 86400000).toISOString() });
          t.objectStore('meta').put({ k: 'noticeSeen', v: true });
          t.oncomplete = () => { r.result.close(); res(); };
        };
      }));
      await page.reload();
      await expect(page.locator('.app-band[data-band="backup"]')).toBeVisible();
      await shot(page, `${pre}banda-sincronizare`);
      await page.locator('#btnAppMenu').click();
      await shot(page, `${pre}meniu-sincronizare`);
      await page.locator('#app-menu-sync').click();
      await expect(page.locator('#modal-sync')).toHaveClass(/is-open/);
      await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
      await shot(page, `${pre}sync-inceput`);
      if (pre) {
        const dl = page.waitForEvent('download');
        await page.locator('#btnSyncSend').click();
        await dl;
      } else {
        await page.locator('#btnSyncChoose').click();
      }
      await expect(page.locator('#sync-title')).toHaveText(/^(Sincronizat acum|Ultima: azi)/);
      await page.waitForTimeout(400); // toast-urile pleacă din fața ferestrei
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
      await shot(page, `${pre}sync-pornit`);
      await page.locator('#btnSyncVersions').click();
      await expect(page.locator('.sync-ver').first()).toBeVisible();
      await shot(page, `${pre}sync-versiuni`);
      await page.locator('.sync-ver button').first().click();
      await expect(page.locator('#sync-report')).toBeVisible();
      await shot(page, `${pre}sync-versiuni-raport`);
      await page.locator('#btnSyncClose').click();

      // conflict: aceeași factură schimbată și pe Laptop
      await page.evaluate(async () => {
        const m = await import('/js/app/db.js' as any);
        const [i] = (await m.getAll('invoices')).filter((x: any) => x.number === 'TST 0001');
        const r = { ...i, xml: i.xml.replace(/<cbc:PayableAmount([^>]*)>[^<]*</, '<cbc:PayableAmount$1>222.00<'), totals: { ...i.totals, payable: '222.00' }, updatedAt: '2999-01-01T00:00:00.000Z' };
        await (window as any).efacturaSync.mergeSync({ device: { name: 'Laptop' }, supplier: null, invoices: [r], clients: [], products: [], payments: [], tombstones: [], settings: null });
      });
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
      await page.locator('#btnAppMenu').click();
      await page.locator('#app-menu-list').click();
      await page.locator('#list-period').selectOption('all');
      await expect(page.locator('#list-body .list-chip.is-conflict')).toBeVisible();
      await shot(page, `${pre}facturi-conflict`);
      await page.locator('#list-body .list-chip.is-conflict').click();
      await expect(page.locator('#list-menu [data-act="take"]')).toBeVisible();
      await shot(page, `${pre}facturi-conflict-meniu`);
    });
  });
}

// E3: adresar — sugestii client (și cu tastatura pe telefon), sugestii produs, Clienți, fișa, Produse cu istoric.
for (const [label, vp, pre] of [
  ['desktop 1280', null, ''], ['mobil 390x844', { width: 390, height: 844 }, 'mobil-'], ['mobil 412x915', { width: 412, height: 915 }, 'mobil412-'],
] as const) {
  test.describe(`adresar (E3): ${label}`, () => {
    if (vp) test.use({ viewport: vp, hasTouch: true, isMobile: true });

    const base = fs.readFileSync(fx('factura-baza.xml'), 'utf8');
    const named = (n: string, date: string, name: string, cui: string, city: string, alfa: string) =>
      xmlWithNumber(base, n).replace('<cbc:IssueDate>2026-03-10</cbc:IssueDate>', `<cbc:IssueDate>${date}</cbc:IssueDate>`)
        .replaceAll('CLIENT TEST SRL', name).replace('RO12345674', cui).replace('<cbc:CityName>Cluj-Napoca</cbc:CityName>', `<cbc:CityName>${city}</cbc:CityName>`)
        .replace('<cbc:PriceAmount currencyID="RON">100.00</cbc:PriceAmount>', `<cbc:PriceAmount currencyID="RON">${alfa}</cbc:PriceAmount>`);
    const SET = [
      xmlWithNumber(base, 'TST 0001'),
      named('TST 0002', '2026-03-02', 'CLIENTUL NOU SRL', 'RO98765432', 'Brașov', '95.00'),
      named('TST 0003', '2026-02-10', 'GAMA COM SRL CU UN NUME FOARTE LUNG DE FIRMĂ PENTRU TEST', 'RO22222229', 'București', '90.00'),
      named('TST 0004', '2026-03-12', 'Clinica Vet Ana PFA', '', 'Sibiu', '100.00'),
    ];
    const go = async (page: any, id: string) => { await page.locator('#btnAppMenu').click(); await page.locator(`#app-menu-${id}`).click(); };
    const quiet = (page: any) => page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));

    test('sugestii client și produs în editor', async ({ page, context }) => {
      await openStable(page, context);
      await seedDb(page, SET);
      await page.getByRole('button', { name: 'Factură Nouă' }).click();
        await quiet(page);
      // pe telefon Factură Nouă merge pe pași: 3 = Client, 4 = Articole
      if (pre) await page.locator('.m-steps button').nth(2).tap();
      await page.locator('[name="customerName"]').pressSequentially('cl');
      await expect(page.locator('.catalog-dropdown-item')).toHaveCount(3);
      await page.keyboard.press('ArrowDown');
      await page.locator('.catalog-dropdown').scrollIntoViewIfNeeded();
      await shot(page, `${pre}sugestii-client`);
      if (pre) {
        // tastatura telefonului ia ~40% din ecran: lista trebuie să încapă deasupra ei
        await page.setViewportSize({ width: vp!.width, height: Math.round(vp!.height * 0.6) });
        await page.locator('[name="customerName"]').evaluate((e: HTMLElement) => e.scrollIntoView({ block: 'center' }));
        await shot(page, `${pre}sugestii-client-tastatura`);
        await page.setViewportSize(vp!);
      }
      await page.keyboard.press('Enter');
      await expect(page.locator('[name="customerVAT"]')).not.toHaveValue('');
      if (pre) await page.locator('.m-steps button').nth(3).tap();
      const d = page.locator('[name="description0"]');
      await d.scrollIntoViewIfNeeded();
      await d.pressSequentially('Produs');
      await expect(page.locator('.catalog-dropdown-item')).toHaveCount(2);
      await page.locator('.catalog-dropdown').scrollIntoViewIfNeeded();
      await shot(page, `${pre}sugestii-produs`);
    });

    test('Clienți, fișa clientului, Produse, fișa produsului, Facturi cu storno lung', async ({ page, context }) => {
      await openStable(page, context);
      await seedDb(page, SET);
      await go(page, 'clients');
      await expect(page.locator('.cli-row')).toHaveCount(4);
      await shot(page, `${pre}clienti`);
      await page.locator('.cli-row', { hasText: 'CLIENT TEST SRL' }).click();
      await expect(page.locator('#cli-card-title')).toHaveText('CLIENT TEST SRL');
      await shot(page, `${pre}fisa-client`, { fullPage: true });
      await go(page, 'products');
      await expect(page.locator('.prod-row')).toHaveCount(2);
      await shot(page, `${pre}produse`);
      await page.locator('.prod-row', { hasText: 'Produs Alfa' }).click();
      await expect(page.locator('#prod-prices-body tr')).toHaveCount(4);
      await shot(page, `${pre}fisa-produs`, { fullPage: true });
      // storno cu referință lungă, cu erori și fără XML: ⋯ rămâne în card
      await page.evaluate(async () => {
        const db = await import('/js/app/db.js');
        await db.tx(['invoices'], 'readwrite', async (s: any) => {
          for (const r of await db.req(s.invoices.getAll())) {
            if (r.number === 'TST 0002') await db.req(s.invoices.put({ ...r, typeCode: '381', billingRef: 'RFT 20260001', errors: 2, xmlGenerated: false }));
          }
        });
      });
      await go(page, 'list');
      await page.locator('#list-period').selectOption('all');
      await expect(page.locator('#list-body .list-chip.is-storno')).toHaveText('Storno · RFT 20260001');
      await shot(page, `${pre}facturi-storno-lung`);
    });
  });
}

// E4: lista cu scadență / sold / SPV în toate stările, meniul ⋯ cu „Încasare” și „SPV”, fereastra Încasare, plăcile din editor.
for (const [label, vp, pre] of [
  ['desktop 1280', null, ''], ['mobil 390x844', { width: 390, height: 844 }, 'mobil-'], ['mobil 412x915', { width: 412, height: 915 }, 'mobil412-'],
] as const) {
  test.describe(`incasari (E4): ${label}`, () => {
    if (vp) test.use({ viewport: vp, hasTouch: true, isMobile: true });

    test('lista cu stările, ⋯, fereastra Încasare, plăcile din editor', async ({ page, context }) => {
      const base = fs.readFileSync(fx('factura-baza.xml'), 'utf8'); // 10.03.2026, scadența 09.04.2026, 297,50
      const one = (n: string, date: string, due: string | null, name: string, pay: string) => {
        let x = xmlWithNumber(base, n, pay).replace('<cbc:IssueDate>2026-03-10</cbc:IssueDate>', `<cbc:IssueDate>${date}</cbc:IssueDate>`).replaceAll('CLIENT TEST SRL', name);
        return due ? x.replace(/<cbc:DueDate>[^<]*</, `<cbc:DueDate>${due}<`) : x.replace(/<cbc:DueDate>[^<]*<\/cbc:DueDate>\s*/, '');
      };
      await openStable(page, context);
      await seedDb(page, [
        one('RFT 20260004', '2026-02-01', '2026-03-01', 'MIMOZA SRL', '1190.00'),
        one('RFT 20260007', '2026-03-02', null, 'CLIENT TEST SRL CU UN NUME FOARTE LUNG DE FIRMĂ', '2400.00'),
        one('RFT 20260008', '2026-03-07', '2026-04-06', 'GAMA COM SRL', '595.00'),
        one('RFT 20260003', '2026-01-15', '2026-02-14', 'BETA SERV SRL', '12450.00'),
      ]);
      await page.evaluate(async () => {
        const db = await import('/js/app/db.js');
        await db.tx(['invoices', 'payments'], 'readwrite', async (s: any) => {
          for (const r of await db.req(s.invoices.getAll())) {
            if (r.number !== 'RFT 20260008') await db.req(s.invoices.put({ ...r, anaf: { sent: true, index: '', at: null } }));
            if (r.number === 'RFT 20260007') await db.req(s.payments.put({ id: 'p1', invoiceId: r.id, date: '2026-03-10', amount: '1500.00', method: '', doc: '' }));
            if (r.number === 'RFT 20260003') await db.req(s.payments.put({ id: 'p2', invoiceId: r.id, date: '2026-02-10', amount: '12450.00', method: '', doc: '' }));
          }
        });
      });
      await page.locator('#btnAppMenu').click();
      await page.locator('#app-menu-list').click();
      await expect(page.locator('#list-body .list-row')).toHaveCount(4);
      await expect(page.locator('#list-body .list-sold.is-over')).toHaveCount(1);
      await shot(page, `${pre}facturi-incasari`);
      await page.locator('#list-body .list-row', { hasText: 'RFT 20260007' }).locator('.list-more').click();
      await expect(page.locator('#list-menu [data-act="pay"]')).toHaveText('Încasare900,00 ›');
      await shot(page, `${pre}facturi-meniu-incasare`);
      await page.locator('#list-menu [data-act="pay"]').click();
      await expect(page.locator('#modal-pay')).toHaveClass(/is-open/);
      await expect(page.locator('#pay-list .pay-item')).toHaveCount(1);
      await shot(page, `${pre}incasare`);
      await page.locator('#btnPayCancel').click();
      await page.locator('#list-body .list-row', { hasText: 'RFT 20260007' }).click();
      await expect(page.locator('#app-state [data-tile="pay"] .app-tile__val')).toHaveText('900,00');
      await shot(page, `${pre}editor-placi`);
    });
  });
}

// E5: „Repetă” în Factură Nouă, fereastra Repetă, ⋯ cu „Repetă”, banda „de emis”, fereastra cu bife, banda „1 din 2”.
for (const [label, vp, pre] of [
  ['desktop 1280', null, ''], ['mobil 390x844', { width: 390, height: 844 }, 'mobil-'], ['mobil 412x915', { width: 412, height: 915 }, 'mobil412-'],
] as const) {
  test.describe(`recurente (E5): ${label}`, () => {
    if (vp) test.use({ viewport: vp, hasTouch: true, isMobile: true });

    test('Repetă, banda, fereastra de emis, emiterea 1 din 2', async ({ page, context }) => {
      const base = fs.readFileSync(fx('factura-baza.xml'), 'utf8');
      const one = (n: string, name: string) =>
        xmlWithNumber(base, n).replace('<cbc:IssueDate>2026-03-10</cbc:IssueDate>', '<cbc:IssueDate>2026-02-02</cbc:IssueDate>')
          .replace(/<cbc:DueDate>[^<]*</, '<cbc:DueDate>2026-02-17<').replaceAll('CLIENT TEST SRL', name);
      await openStable(page, context);
      await seedDb(page, [one('RFT 20260004', 'MIMOZA SRL'), one('RFT 20260005', 'GAMA COM SRL'), one('RFT 20260006', 'BETA SERV SRL CU UN NUME FOARTE LUNG DE FIRMĂ')]);
      await page.evaluate(async () => {
        const db = await import('/js/app/db.js');
        await db.tx(['invoices', 'payments'], 'readwrite', async (s: any) => {
          for (const r of await db.req(s.invoices.getAll())) {
            const rule = r.number === 'RFT 20260006' ? { n: 2, unit: 'month', day: 'last', next: '2026-02-28' } : { n: 1, unit: 'month', day: 2, next: '2026-03-02' };
            await db.req(s.invoices.put({ ...r, recurring: rule }));
            if (r.number !== 'RFT 20260005') await db.req(s.payments.put({ id: 'p' + r.id, invoiceId: r.id, date: '2026-02-20', amount: r.totals.payable, method: '', doc: '' }));
          }
        });
      });
      // ⋯ cu „Repetă”, apoi fereastra Repetă
      await page.locator('#btnAppMenu').click();
      await page.locator('#app-menu-list').click();
      await page.locator('#list-body .list-row', { hasText: 'RFT 20260006' }).locator('.list-more').click();
      await expect(page.locator('#list-menu [data-act="rep"]')).toHaveText('RepetăLa 2 luni ›');
      await shot(page, `${pre}facturi-meniu-repeta`);
      await page.locator('#list-menu [data-act="rep"]').click();
      await expect(page.locator('#modal-rep')).toHaveClass(/is-open/);
      await expect(page.locator('#rep-next')).toHaveText('Următoarea: 28.02.2026, apoi 30.04.2026');
      await shot(page, `${pre}repeta`);
      await page.locator('#btnRepCancel').click();
      // placa „Repetă” în editor
      await page.locator('#list-body .list-row', { hasText: 'RFT 20260004' }).click();
      await expect(page.locator('.app-tile[data-tile="rep"]')).toContainText('Lunar');
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, `${pre}placa-repeta`);
      // banda, fereastra de emis, emiterea
      await page.evaluate(() => (window as any).efacturaApp.checkDue());
      await expect(page.locator('[data-band="rec"]')).toContainText('3 facturi recurente de emis');
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, `${pre}banda-recurente`);
      await page.locator('#btnRecShow').click();
      await expect(page.locator('#modal-recdue .rec-item')).toHaveCount(3);
      await shot(page, `${pre}recurente-de-emis`);
      await page.locator('#btnRecEmit').click();
      await expect(page.locator('[data-band="rec-run"]')).toContainText('Recurente: 1 din 2');
      await page.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll('.toast').forEach(e => e.remove()); });
      await shot(page, `${pre}recurente-1-din-2`);
    });
  });
}

// beta-69: Tipărește · PDF · Validare · PDF ANAF ca iconițe în bara de jos, pe Verificare (macheta M2)
for (const [label, vp, pre] of [
  ['mobil 390x844', { width: 390, height: 844 }, 'mobil-'],
  ['mobil 412x915', { width: 412, height: 915 }, 'mobil412-'],
] as const) {
  test.describe(`bara de jos pe Verificare: ${label}`, () => {
    test.use({ viewport: vp, hasTouch: true, isMobile: true });
    test('iconițele, apoi meniul Tipărește deschis deasupra barei', async ({ page, context }) => {
      await mockReceiver(page);
      await openStableWithFixture(page, context);
      await page.locator('.m-bar-store').tap();
      await expect(page.locator('.m-bar-tools .m-tool-anaf').first()).toBeVisible();
      await page.evaluate(() => { document.querySelectorAll('.toast').forEach(t => t.remove()); window.scrollTo(0, document.body.scrollHeight); });
      await waitFonts(page);
      await shot(page, `${pre}bara-verificare`);
      await page.locator('.m-bar-tools button', { hasText: 'PDF' }).tap();
      await expect(page.locator('#printMenu')).toBeVisible();
      await shot(page, `${pre}bara-verificare-tiparire`);
    });
  });
}

// E7 (beta-71): „Fără internet” în antet, „Instalează aplicația” în ☰, „Versiune nouă · Reîncarcă” jos
for (const [label, vp, pre] of [['desktop 1280', { width: 1280, height: 800 }, ''], ['mobil 390x844', { width: 390, height: 844 }, 'mobil-'], ['mobil 412x915', { width: 412, height: 915 }, 'mobil412-']] as const) {
  test.describe(`E7 fără internet / instalare / versiune nouă: ${label}`, () => {
    const mob = vp.width < 720;
    test.use({ viewport: vp, hasTouch: mob, isMobile: mob });
    test('eticheta Fără internet, meniul cu Instalează, anunțul Versiune nouă', async ({ page, context }) => {
      await mockReceiver(page);
      await openStableWithFixture(page, context);
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
      await context.setOffline(true);
      await expect(page.locator('.offline-chip')).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, `${pre}fara-internet`);
      await context.setOffline(false);
      await page.evaluate(() => {
        const e: any = new Event('beforeinstallprompt', { cancelable: true });
        e.prompt = () => Promise.resolve(); e.userChoice = Promise.resolve({ outcome: 'dismissed' });
        dispatchEvent(e);
      });
      await page.locator('#btnAppMenu').click();
      await expect(page.locator('#app-menu-install')).toBeVisible();
      await shot(page, `${pre}meniu-instaleaza`);
      await page.keyboard.press('Escape');
      await page.evaluate(() => (window as any).showToast('Versiune nouă', 'info', 'Facturile rămân salvate.', { label: 'Reîncarcă', onClick: () => {} }, 0));
      await shot(page, `${pre}versiune-noua`);
    });
  });
}


// E6 (beta-78): Rapoarte plină și goală, ⋯ pe telefon, pagina tipărită A4 (doar la desktop: e aceeași pagină)
for (const [label, vp, pre] of [['desktop 1280', { width: 1280, height: 800 }, ''], ['mobil 390x844', { width: 390, height: 844 }, 'mobil-'], ['mobil 412x915', { width: 412, height: 915 }, 'mobil412-']] as const) {
  test.describe(`E6 Rapoarte: ${label}`, () => {
    const mob = vp.width < 720;
    test.use({ viewport: vp, hasTouch: mob, isMobile: mob });
    test('Rapoarte goală, plină, ⋯ / pagina tipărită', async ({ page, context }) => {
      await openStable(page, context);
      await page.evaluate(() => localStorage.setItem('efactura.profil.v1', JSON.stringify({ supplierName: 'FURNIZOR TEST SRL', supplierVAT: 'RO76543210' })));
      const go = async () => { await page.locator('#btnAppMenu').click(); await page.locator('#app-menu-reports').click(); await expect(page.locator('#app-reports')).toBeVisible(); };
      await go();
      await shot(page, `${pre}rapoarte-goala`);
      const q = quarterData(2026, 1);
      await page.locator('#btnAppMenu').click(); await page.locator('#app-menu-list').click();
      await page.locator('#importInput').setInputFiles([...q.emise, ...q.primite].map(i => ({ name: `${i.number}.xml`, mimeType: 'application/xml', buffer: Buffer.from(ubl(i)) })));
      await expect(page.locator('#modal-import')).toHaveClass(/is-open/);
      await page.locator('#btnImpClose').click();
      for (const p of q.payments) await addPayment(page, p.number, p.amount, p.date);
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
      await go();
      await expect(page.locator('#rep-billed .rep-val')).toHaveText('1.873,13');
      await shot(page, `${pre}rapoarte-plina`);
      if (mob) {
        await page.locator('#btnRepMore').click();
        await expect(page.locator('#rep-menu')).toBeVisible();
        await shot(page, `${pre}rapoarte-meniu`);
      } else {
        const [pop] = await Promise.all([page.waitForEvent('popup'), page.locator('#btnRepPrint').click()]);
        await pop.setViewportSize({ width: 794, height: 1123 });
        await expect(pop.locator('body')).toContainText('Raport facturare');
        await shot(pop, 'rapoarte-tiparit');
      }
    });
  });
}

// beta-83: Stornează din antet = storno nou, cu banda „Storno pentru …” (comută numărul, Renunță)
for (const [label, vp, pre] of [['desktop 1280', { width: 1280, height: 800 }, ''], ['mobil 390x844', { width: 390, height: 844 }, 'mobil-'], ['mobil 412x915', { width: 412, height: 915 }, 'mobil412-']] as const) {
  test.describe(`Storno din antet: ${label}`, () => {
    const mob = vp.width < 720;
    test.use({ viewport: vp, hasTouch: mob, isMobile: mob });
    test('banda Storno pentru …', async ({ page, context }) => {
      await openStable(page, context);
      await loadXmlFile(page, fx('factura-baza.xml'));
      await page.getByRole('button', { name: 'Stornează' }).click();
      await expect(page.locator('.app-band[data-band="storno"]')).toBeVisible();
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, `${pre}storno-banda`);
    });
  });
}

// beta-84 (A15): XML ▾ deschis, Diferențe XML unul sub altul / alături (desktop), pe telefon foaia de jos
for (const [label, vp, pre] of [['desktop 1280', { width: 1280, height: 800 }, ''], ['mobil 390x844', { width: 390, height: 844 }, 'mobil-'], ['mobil 412x915', { width: 412, height: 915 }, 'mobil412-']] as const) {
  test.describe(`Diferențe XML: ${label}`, () => {
    const mob = vp.width < 720;
    test.use({ viewport: vp, hasTouch: mob, isMobile: mob });
    test('XML ▾ și fereastra Diferențe', async ({ page, context }) => {
      await openStable(page, context);
      await loadXmlFile(page, fx('factura-baza.xml'));
      await page.evaluate(() => {
        const set = (n: string, v: string) => { const el = document.querySelector(`[name="${n}"]`) as HTMLInputElement; el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
        set('dueDate', '30.04.2026'); set('quantity0', '3');
        document.querySelectorAll('.toast').forEach(t => t.remove());
      });
      await page.keyboard.press('Escape');
      await page.locator('body').click({ position: { x: 5, y: 400 } });
      if (mob) {
        await page.locator('.m-bar-save').click();
        await expect(page.locator('#xmlMenu')).toBeVisible();
        await shot(page, `${pre}xml-meniu`);
        await page.locator('#xmlMenu').getByRole('menuitem', { name: /Diferențe XML/ }).click();
      } else {
        await page.locator('#btnXml').click();
        await expect(page.locator('#xmlMenu')).toBeVisible();
        await shot(page, `${pre}xml-meniu`);
        await page.locator('#xmlMenu').getByRole('menuitem', { name: /Diferențe XML/ }).click();
      }
      await expect(page.locator('#modal-xmldiff')).toBeVisible();
      await shot(page, `${pre}xml-diff`);
      if (!mob) {
        await page.locator('#modal-xmldiff').getByRole('button', { name: 'Alături' }).click();
        await shot(page, `${pre}xml-diff-alaturi`);
        await page.locator('#modal-xmldiff').getByRole('button', { name: 'Unul sub altul' }).click();
      }
    });
  });
}
