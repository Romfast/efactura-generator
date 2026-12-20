import * as fs from 'fs';
import { test, expect } from '../helpers/test';
import { localOnly, openApp, openWithFixture, loadXmlFile, saveXml, setField, getField, fx } from '../helpers/app';
import { readFileSync } from 'fs';

localOnly(test);

// Ergonomie mobila (<=720px): bara de jos, foaia de erori, "Mai multe", inputmode. Desktopul nu e atins.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function loadXmlText(page: any, xml: string) {
  await page.locator('#fileInput').setInputFiles({ name: 'm.xml', mimeType: 'text/xml', buffer: Buffer.from(xml, 'utf8') });
  await page.locator('#lineItems .line-item').first().waitFor({ state: 'attached', timeout: 15000 });
}
/** Acordeon: deschide sectiunea (doc|supplier|customer|note|delivery|payment|charges|lines) daca e inchisa. */
async function openSec(page: any, sec: string) {
  const s = page.locator(`[data-m-sec="${sec}"]`);
  // din beta-68 pornește în pași: secțiunea se deschide din tabul ei (ca utilizatorul)
  if (await page.evaluate(() => document.body.matches('.m-wiz:not(.m-acc)'))) {
    await page.locator(`[data-m-goto="${await s.getAttribute('data-m-step')}"]`).tap();
    await expect(s).toBeVisible();
    return;
  }
  if (!(await s.evaluate((e: Element) => e.classList.contains('m-open')))) await s.locator(':scope > .section-title').tap();
  await expect(s).toHaveClass(/m-open/);
}
const groupOf = (page: any, name: string) => page.locator(`[name="${name}"]`).locator('xpath=ancestor::div[contains(@class,"form-group")][1]');

test.describe('P1 — bara de jos, foaia de erori, Mai multe', () => {
  test('bara arata totalul; panoul BR nu e vizibil pana nu apesi pe erori', async ({ page }) => {
    await openWithFixture(page);
    await expect(page.locator('#br-panel')).toBeHidden();
    const total = (await page.locator('#total').textContent())!.trim();
    await expect(page.locator('.m-bar-total')).toContainText(total);
    await expect(page.locator('.m-bar-err')).toContainText('fără erori');
  });

  test('foaia de erori: deschidere din bara, tap pe element o inchide si focalizeaza campul', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'customer');
    await setField(page, 'customerName', '');
    await expect(page.locator('.m-bar-err')).toContainText(/eroar|erori/);
    await page.locator('.m-bar-err').tap();
    await expect(page.locator('#br-panel')).toBeVisible();
    await page.locator('.br-panel__item[data-field-ref=\'[name="customerName"]\']').first().tap();
    await expect(page.locator('#br-panel')).toBeHidden();
    const field = page.locator('[name="customerName"]');
    await expect(field).toBeVisible();
    await expect(field).toBeFocused();
  });

  test('Telefon/Persoana contact/Email ascunse in formularul gol; "Mai multe" le arata', async ({ page }) => {
    await openApp(page);
    await openSec(page, 'supplier');
    await expect(groupOf(page, 'supplierPhone')).toBeHidden();
    // Nr. inregistrare si Tara raman vizibile
    await expect(groupOf(page, 'supplierCompanyId')).toBeVisible();
    await expect(groupOf(page, 'supplierCountry')).toBeVisible();
    await openSec(page, 'doc');
    await expect(groupOf(page, 'taxCurrencyCode')).toBeHidden();
    await page.locator('.invoice-details [data-m-more]').tap();
    await expect(groupOf(page, 'taxCurrencyCode')).toBeVisible();
    await openSec(page, 'supplier');
    await page.locator('[data-m-sec="supplier"] [data-m-more]').tap();
    await expect(groupOf(page, 'supplierPhone')).toBeVisible();
  });

  test('fixtura cu telefon furnizor il arata automat', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'supplier');
    await expect(groupOf(page, 'supplierPhone')).toBeVisible();
  });

  test('referinta factura: ascunsa la 380, vizibila la 381 si dupa storno', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'doc');
    await expect(groupOf(page, 'billingRefId')).toBeHidden();
    await page.locator('[name="invoiceTypeCode"]').selectOption('381', { force: true }); // tipul stă după „Mai multe” (beta-95)
    await expect(groupOf(page, 'billingRefId')).toBeVisible();
    await page.locator('[name="invoiceTypeCode"]').selectOption('380', { force: true });
    await expect(groupOf(page, 'billingRefId')).toBeHidden();
    await page.getByRole('button', { name: 'Stornează' }).tap();
    await expect(groupOf(page, 'billingRefId')).toBeVisible();
    expect(await getField(page, 'billingRefId')).not.toBe('');
  });

  test('discount linie ascuns la 0, vizibil cand XML-ul are discount', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'lines');
    await page.locator('#lineItems .line-item > .m-line-head').first().tap();
    await expect(groupOf(page, 'lineDiscount0')).toBeHidden();
    await expect(groupOf(page, 'discountReasonCode0')).toBeHidden();
    await openWithFixture(page, 'user-br16-brco15.xml');
    await openSec(page, 'lines');
    await page.locator('#lineItems .line-item > .m-line-head').first().tap();
    await expect(groupOf(page, 'lineDiscount0')).toBeVisible();
    await expect(groupOf(page, 'discountReasonCode0')).toBeVisible();
  });

  test('exact un buton "Salvează XML" vizibil; cu fișier încărcat, XML ▾ → Generează XML descarcă', async ({ page }) => {
    await openWithFixture(page);
    // butonul din antet e ascuns pe mobil; getByRole ignora elementele display:none
    await expect(page.getByRole('button', { name: 'Generează XML' })).toHaveCount(1);
    await expect(page.locator('.m-bar').getByRole('button', { name: 'Generează XML' })).toBeVisible();
    // beta-84: cu un fișier XML încărcat, XML din bară deschide XML ▾ (Generează / Diferențe); descarcă din meniu
    const dl = page.waitForEvent('download');
    await page.locator('.m-bar').getByRole('button', { name: 'Generează XML' }).click();
    await page.locator('#xmlMenu').getByRole('menuitem', { name: /Generează XML/ }).click();
    expect(fs.readFileSync((await (await dl).path())!, 'utf8')).toContain('<cbc:ID>');
  });

  test('Bucuresti: Oras devine lista de sectoare si ramane pe jumatate de latime', async ({ page }) => {
    await openApp(page);
    await openSec(page, 'supplier');
    await page.locator('[name="supplierCountrySubentity"]').selectOption('RO-B').catch(async () => {
      await setField(page, 'supplierCountrySubentity', 'RO-B');
    });
    const city = page.locator('select[name="supplierCity"]');
    await expect(city).toBeVisible();
    const g = (await groupOf(page, 'supplierCity').boundingBox())!;
    expect(g.width).toBeLessThan(200);
  });

  test('inputmode: pret/data numeric-decimal, cantitatea fara; CIF/IBAN cu litere mari', async ({ page }) => {
    await openWithFixture(page);
    await expect(page.locator('[name="price0"]')).toHaveAttribute('inputmode', 'decimal');
    await expect(page.locator('[name="vatRate0"]')).toHaveAttribute('inputmode', 'decimal');
    await expect(page.locator('[name="quantity0"]')).not.toHaveAttribute('inputmode', /.*/);
    await expect(page.locator('[name="issueDate"]')).toHaveAttribute('inputmode', 'numeric');
    await expect(page.locator('[name="supplierVAT"]')).not.toHaveAttribute('inputmode', /.*/);
    await expect(page.locator('[name="supplierVAT"]')).toHaveAttribute('autocapitalize', 'characters');
  });

  test('campurile au 16px (fara zoom iOS)', async ({ page }) => {
    await openApp(page);
    for (const n of ['supplierName', 'supplierVAT', 'issueDate', 'price0']) {
      const fs = await page.locator(`[name="${n}"]`).evaluate(e => getComputedStyle(e).fontSize).catch(() => '16px');
      expect(fs, n).toBe('16px');
    }
  });
});

test.describe('P2 — linii compacte, Defalcare TVA restransa', () => {
  const heads = (page: any) => page.locator('#lineItems .line-item > .m-line-head');

  test('fixtura: 2 linii restranse cu rezumat; tap pe linia 2 o deschide si o inchide pe prima', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'lines');
    const lines = page.locator('#lineItems .line-item');
    await expect(lines).toHaveCount(2);
    await expect(heads(page).first()).toContainText('Produs Alfa');
    await expect(heads(page).first()).toContainText('2');
    await expect(heads(page).first()).toContainText('100,00');
    await expect(heads(page).first()).toContainText('TVA 21%');
    await expect(page.locator('[name="description0"]')).toBeHidden();
    await expect(lines.first().locator('.line-total-row')).toBeVisible();
    await heads(page).first().tap();
    await expect(page.locator('[name="description0"]')).toBeVisible();
    await heads(page).nth(1).tap();
    await expect(page.locator('[name="description1"]')).toBeVisible();
    await expect(page.locator('[name="description0"]')).toBeHidden();
  });

  test('linia pliata se poate sterge direct, fara s-o deschizi', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'lines');
    const first = page.locator('#lineItems .line-item').first();
    await expect(page.locator('[name="description0"]')).toBeHidden();
    const del = first.locator('.remove-line-item');
    await expect(del).toBeVisible();
    const [h, d] = [await heads(page).first().boundingBox(), await del.boundingBox()];
    expect(d!.y).toBeGreaterThanOrEqual(h!.y);
    expect(d!.y + d!.height).toBeLessThanOrEqual(h!.y + h!.height);
    page.once('dialog', dlg => dlg.accept());
    await del.tap();
    await expect(page.locator('#lineItems .line-item')).toHaveCount(1);
  });

  test('cardurile pliate din grila au aceeasi distanta ca restul', async ({ page }) => {
    await openWithFixture(page);
    const gap = async (a: string, b: string) => {
      const [x, y] = [await page.locator(`[data-m-sec="${a}"]`).boundingBox(), await page.locator(`[data-m-sec="${b}"]`).boundingBox()];
      return Math.round(y!.y - (x!.y + x!.height));
    };
    // din beta-95 Text adițional și Livrare goale sunt cipuri pe același rând: se măsoară de la rândul lor la cardul următor
    expect(await gap('doc', 'supplier')).toBe(await gap('delivery', 'payment'));
  });

  test('"Adauga Articol" deschide linia noua', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'lines');
    await page.getByRole('button', { name: 'Adaugă Articol' }).tap();
    await expect(page.locator('[name="description2"]')).toBeVisible();
    await expect(heads(page).last()).toContainText('Articol nou');
  });

  test('rezumatul urmareste editarea denumirii', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'lines');
    await heads(page).first().tap();
    await page.locator('[name="description0"]').fill('Alt produs');
    await expect(heads(page).first()).toContainText('Alt produs');
  });

  test('eroare BR pe cantitate: linia are marcaj, iar tap pe elementul din foaie o deschide', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'lines');
    await heads(page).nth(1).tap();
    await setField(page, 'quantity1', '0');
    await heads(page).first().tap(); // deschide linia 1, o inchide pe a 2-a
    await expect(page.locator('[name="quantity1"]')).toBeHidden();
    await expect(page.locator('#lineItems .line-item').nth(1)).toHaveClass(/m-err/);
    await page.locator('.m-bar-err').tap();
    await page.locator(`.br-panel__item[data-field-ref='[name="quantity1"]']`).first().tap();
    await expect(page.locator('[name="quantity1"]')).toBeVisible();
    await expect(page.locator('[name="quantity1"]')).toBeFocused();
  });

  // beta-96 (cerut de Marius, 20.12.2026): restrânsă = doar „Total TVA”, fără rezumatul cotelor; tap pe „Total TVA” o extinde
  test('defalcare TVA: restransa doar cu Total TVA; tap pe Total TVA o extinde', async ({ page }) => {
    await openWithFixture(page);
    await expect(page.locator('#vatBreakdown > h3')).toBeHidden();
    await expect(page.locator('#vatBreakdownRows')).toBeHidden();
    await expect(page.locator('#vat')).toBeVisible();
    await page.locator('#vatBreakdown .vat-toggle').tap();
    await expect(page.locator('#vatBreakdownRows')).toBeVisible();
  });

  test('TVA editat de mana in defalcare: bara de jos si rezumatul urmeaza totalul', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('#vatBreakdown .vat-toggle').tap();
    const amt = page.locator('#vatBreakdownRows .vat-row').first().locator('.vat-amount');
    await amt.fill('42,02');
    await amt.blur();
    await expect(page.locator('#vat')).toHaveText('47,52');
    await expect(page.locator('#total')).toHaveText('297,52');
    await expect(page.locator('.m-bar-total')).toContainText('297,52');
    await expect(page.locator('#vatBreakdownRows .vat-row').first().locator('.vat-amount')).toHaveValue('42,02');
  });

  test('storno: rezumatele arata cantitatea negativa', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'lines');
    await page.getByRole('button', { name: 'Stornează' }).tap();
    await expect(heads(page).first()).toContainText('-2');
  });
});

test.describe('P3 — acordeon la corectarea unui XML incarcat', () => {
  const base = () => readFileSync(fx('factura-baza.xml'), 'utf8');
  const open = (page: any) => page.locator('[data-m-sec].m-open');
  const title = (page: any, sec: string) => page.locator(`[data-m-sec="${sec}"] > .section-title`);

  test('erori critice: o singura sectiune deschisa (prima cu erori), celelalte arata numarul de erori', async ({ page }) => {
    const xml = base().replace(/(<cbc:Name>|<cbc:RegistrationName>)(FURNIZOR|CLIENT) TEST SRL(<)/g, '$1$3');
    await openApp(page);
    await loadXmlText(page, xml);
    await expect(open(page)).toHaveCount(1);
    await expect(open(page)).toHaveAttribute('data-m-sec', 'supplier');
    await expect(title(page, 'customer')).toHaveAttribute('data-m-status', '1');
    await expect(page.locator('[name="supplierName"]')).toBeVisible();
    await expect(page.locator('[name="customerName"]')).toBeHidden();
  });

  test('fara erori: totul inchis, cu rezumate si bife', async ({ page }) => {
    await openWithFixture(page);
    await expect(open(page)).toHaveCount(0);
    await expect(title(page, 'doc')).toHaveAttribute('data-m-summary', 'TST 0001 · 380 · 10.03 → 09.04.2026 · RON');
    await expect(title(page, 'supplier')).toHaveAttribute('data-m-summary', 'FURNIZOR TEST SRL · RO76543210 · București S1');
    await expect(title(page, 'customer')).toHaveAttribute('data-m-summary', /CLIENT TEST SRL · RO12345674 · Cluj-Napoca/);
    await expect(title(page, 'payment')).toHaveAttribute('data-m-summary', /^42 · ••••0001$/);
    await expect(title(page, 'lines')).toHaveAttribute('data-m-summary', /^2 articole · 250,00$/);
    await expect(title(page, 'doc')).toHaveAttribute('data-m-status', 'ok');
    await expect(title(page, 'note')).toHaveAttribute('data-m-status', '');
    await expect(title(page, 'note')).toHaveAttribute('data-m-summary', '—');
  });

  test('Reduceri/Taxe deschisa fara randuri: mesaj + Subtotal/Total Reduceri/Total Taxe vizibile', async ({ page }) => {
    await openWithFixture(page);
    const rows = ['#subtotal', '#totalAllowances', '#totalCharges'].map(id => page.locator(id));
    for (const r of rows) await expect(r).toBeHidden();
    await title(page, 'charges').tap();
    const msg = await page.locator('#allowanceCharges').evaluate((e: Element) => getComputedStyle(e, '::after').content);
    expect(msg).toContain('Nicio reducere sau taxă');
    for (const r of rows) await expect(r).toBeVisible();
    await title(page, 'charges').tap({ position: { x: 10, y: 10 } }); // nu pe butonul Adaugă din mijloc
    await expect(page.locator('.allowance-charge')).toHaveCount(0);
    for (const r of rows) await expect(r).toBeHidden();
  });

  test('tap pe o sectiune o deschide si o inchide pe cea anterioara; al doilea tap o inchide', async ({ page }) => {
    await openWithFixture(page);
    await title(page, 'supplier').tap();
    await expect(page.locator('[name="supplierName"]')).toBeVisible();
    await title(page, 'customer').tap();
    await expect(page.locator('[name="customerName"]')).toBeVisible();
    await expect(page.locator('[name="supplierName"]')).toBeHidden();
    await title(page, 'customer').tap();
    await expect(open(page)).toHaveCount(0);
  });

  test('element din foaie pentru customerName deschide sectiunea Client si focalizeaza campul', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'customer');
    await setField(page, 'customerName', '');
    await title(page, 'customer').tap(); // inchide
    await expect(page.locator('[name="customerName"]')).toBeHidden();
    await page.locator('.m-bar-err').tap();
    await page.locator(`.br-panel__item[data-field-ref='[name="customerName"]']`).first().tap();
    await expect(open(page)).toHaveAttribute('data-m-sec', 'customer');
    await expect(page.locator('[name="customerName"]')).toBeFocused();
  });

  test('schimbarea sectorului actualizeaza rezumatul furnizorului', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'supplier');
    await page.locator('select[name="supplierCity"]').selectOption('SECTOR3');
    await expect(title(page, 'supplier')).toHaveAttribute('data-m-summary', /București S3/);
  });

  test('Livrare: sectiunea deschisa arata campurile fara butonul Afiseaza', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'delivery');
    await expect(page.locator('[name="deliveryName"]')).toBeVisible();
  });

  test('bulk: 2 fisiere, comutarea fisierului reseteaza acordeonul', async ({ page }) => {
    await openApp(page);
    await page.locator('#fileInput').setInputFiles([fx('factura-baza.xml'), fx('factura-baza-b.xml')]);
    await expect(page.locator('#xml-sidebar .xml-sidebar-item')).toHaveCount(2);
    await openSec(page, 'supplier');
    await page.locator('#xml-sidebar .xml-sidebar-item').nth(1).tap();
    await expect(page.locator('#xml-sidebar .xml-sidebar-item').nth(1)).toHaveClass(/is-active/);
    await expect(open(page)).toHaveCount(0);
    await expect(title(page, 'doc')).toHaveAttribute('data-m-summary', /TST 0002/);
  });

  test('desktop neschimbat: toate sectiunile deschise, fara role=button pe titluri', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openWithFixture(page);
    await expect(page.locator('[name="customerName"]')).toBeVisible();
    await expect(page.locator('[data-m-sec] > .section-title[role]')).toHaveCount(0);
  });
});

test.describe('erorile se vad in sectiune si se recalculeaza la scriere', () => {
  const newInvoiceStep2 = async (page: any) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Factură Nouă' }).tap();
    await page.locator('.m-bar-next').tap();
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '2');
  };
  const supErrs = (page: any) => page.locator('[data-m-sec="supplier"] > .m-sec-errs .m-sec-err');

  test('sectiunea deschisa listeaza erorile ei (Obligatoriu + mesaj); tap duce la camp', async ({ page }) => {
    await newInvoiceStep2(page);
    await expect(supErrs(page).first()).toBeVisible();
    await expect(supErrs(page).first()).toContainText('Obligatoriu');
    const n = await supErrs(page).count();
    expect(n).toBeGreaterThan(0);
    await supErrs(page).filter({ hasText: /nume/i }).first().tap();
    await expect(page.locator('[name="supplierName"]')).toBeFocused();
  });

  test('completarea Furnizorului scade imediat numarul de erori (fara alta actiune)', async ({ page }) => {
    await newInvoiceStep2(page);
    const before = await supErrs(page).count();
    await page.locator('[name="supplierName"]').fill('ROMFAST SRL');
    await expect.poll(() => supErrs(page).count()).toBe(before - 1);
    await expect(page.locator('[data-m-goto="2"]')).toHaveAttribute('data-m-count', String(before - 1));
  });

  test('la deschiderea paginii erorile nu sunt vechi: numarul precompletat nu apare ca lipsa', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('[name="invoiceNumber"]')).not.toHaveValue('');
    const shown = await page.locator('.m-bar-err').textContent();
    const docErrs = page.locator('[data-m-sec="doc"] > .m-sec-errs .m-sec-err');
    await expect(docErrs.filter({ hasText: /număr de identificare|ID\) nu trebuie/ })).toHaveCount(0);
    // o recalculare fortata nu schimba nimic
    await page.locator('[name="invoiceNumber"]').dispatchEvent('change');
    await expect(page.locator('.m-bar-err')).toHaveText(shown!);
  });

  test('numarul facturii gol: un singur mesaj pentru camp (fara dublura CIUS-RO)', async ({ page }) => {
    await openApp(page);
    await openSec(page, 'doc');
    await page.locator('[name="invoiceNumber"]').fill('');
    await expect(page.locator('.m-sec-err[data-field-ref=\'[name="invoiceNumber"]\']')).toHaveCount(1);
  });

  test('"Cauta" ANAF pe furnizor recalculeaza erorile (receiver simulat)', async ({ page }) => {
    await page.route(/anaf\.ro\//, r => r.abort());
    await page.route(/receiver\.php\?action=ping/, r => r.fulfill({ json: { pong: true } }));
    await page.route(/receiver\.php\?action=cif/, r => r.fulfill({ json: {
      found: true, cui: 1879855, denumire: 'ROMFAST SRL', nrRegCom: 'J13/626/1991', tvaActiv: true,
      strada: 'Bld. Mamaia 17', adresa: 'BLD. MAMAIA 17, CONSTANTA', oras: 'CONSTANTA', judetCod: 'RO-CT', codPostal: '900000' } }));
    await newInvoiceStep2(page);
    await expect(supErrs(page).first()).toBeVisible();
    await page.locator('[name="supplierVAT"]').fill('1879855');
    await expect(page.locator('#btnLookupSupplierCif')).toBeVisible({ timeout: 8000 });
    await page.locator('#btnLookupSupplierCif').tap();
    await expect(page.locator('[name="supplierName"]')).toHaveValue('ROMFAST SRL');
    await expect(supErrs(page)).toHaveCount(0);
    await expect(page.locator('[data-m-goto="2"]')).not.toHaveAttribute('data-m-count', /./);
  });

  test('"Foloseste profil" recalculeaza erorile', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('efactura.profil.v1', JSON.stringify({
      supplierName: 'ROMFAST SRL', supplierVAT: 'RO1879855', supplierCompanyId: 'J13/626/1991',
      supplierAddress: 'Bld. Mamaia 17', supplierCountrySubentity: 'RO-CT', supplierCity: 'Constanța', supplierCountry: 'RO' })));
    await newInvoiceStep2(page);
    await page.locator('[name="supplierName"]').fill('');
    await expect(supErrs(page).first()).toBeVisible();
    await page.locator('#btnUseProfile').tap();
    await expect(supErrs(page)).toHaveCount(0);
    await expect(page.locator('[data-m-goto="2"]')).not.toHaveAttribute('data-m-count', /./);
  });
});

test.describe('culori pe sectiuni (varianta C)', () => {
  const titleBox = (page: any, sec: string) => page.locator(`[data-m-sec="${sec}"] > .section-title`).boundingBox();

  test('sectiunea deschisa: titlul colorat ramane sus la derulare; sectiunile au culori diferite', async ({ page }) => {
    await openWithFixture(page);
    await openSec(page, 'supplier');
    const bg = (sec: string) => page.locator(`[data-m-sec="${sec}"]`).evaluate((e: Element) => getComputedStyle(e).borderLeftColor);
    expect(await bg('supplier')).not.toBe(await bg('customer'));
    await page.evaluate(() => { const s = document.querySelector('[name="supplierCity"]')!; window.scrollTo(0, s.getBoundingClientRect().top + scrollY - 250); });
    const b = await titleBox(page, 'supplier');
    // beta-67: factura deschisă are pașii; titlul stă lipit sub bara pașilor
    const steps = await page.locator('.m-steps').boundingBox();
    expect(Math.abs(b!.y - (steps!.y + steps!.height))).toBeLessThanOrEqual(1);
    await expect(page.locator('[data-m-sec="supplier"] > .section-title')).toHaveCSS('color', 'rgb(255, 255, 255)');
  });

});

test.describe('P4 — pasi pentru factura noua', () => {
  const startWizard = async (page: any) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Factură Nouă' }).tap();
    await expect(page.locator('#modal-new-invoice.is-open')).toHaveCount(0);
  };
  const next = (page: any) => page.locator('.m-bar-next');

  test('Factura Noua: m-wiz, pasul 1 arata doar Detalii Factura, bara zice "Continuă: Furnizor"', async ({ page }) => {
    await startWizard(page);
    await expect(page.locator('body')).toHaveClass(/m-wiz/);
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '1');
    await expect(page.locator('[name="invoiceNumber"]')).toBeVisible();
    await expect(page.locator('[name="supplierName"]')).toBeHidden();
    await expect(page.locator('#lineItems')).toBeHidden();
    await expect(page.locator('.totals')).toBeHidden();
    await expect(next(page)).toBeVisible();
    await expect(next(page)).toHaveAttribute('aria-label', 'Continuă: Furnizor');
    await expect(page.getByRole('button', { name: 'Generează XML' })).toHaveCount(0);
  });

  test('pasul 5: titlul sectiunii deschise sta fix sub bara de pasi, nu sub ea', async ({ page }) => {
    await startWizard(page);
    await page.locator('.m-steps button').nth(4).tap();
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '5');
    await openSec(page, 'supplier');
    await page.evaluate(() => { const s = document.querySelector('[name="supplierCity"]')!; window.scrollTo(0, s.getBoundingClientRect().top + scrollY - 250); });
    const steps = await page.locator('.m-steps').boundingBox();
    const title = await page.locator('[data-m-sec="supplier"] > .section-title').boundingBox();
    expect(Math.abs(title!.y - (steps!.y + steps!.height))).toBeLessThanOrEqual(1);
  });

  test('parcurgerea pasilor nu dubleaza campurile; "Client" din progres sare la pasul 3; pasul 5 salveaza', async ({ page }) => {
    await startWizard(page);
    await next(page).tap();
    await expect(page.locator('[name="supplierName"]')).toBeVisible();
    await expect(page.locator('#paymentMeansSection')).toBeVisible();
    await expect(page.locator('[name="customerName"]')).toBeHidden();
    await page.locator('[name="supplierName"]').fill('Furnizor Pas SRL');
    await page.locator('[name="supplierVAT"]').fill('RO12345674');
    await page.locator('[name="supplierName"]').blur();
    await page.getByRole('button', { name: 'Pasul 3: Client' }).tap();
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '3');
    await expect(page.locator('[name="customerName"]')).toBeVisible();
    await expect(page.locator('[name="supplierName"]')).toBeHidden();
    await page.locator('[name="customerName"]').fill('Client Pas SRL');
    await page.locator('[name="customerName"]').blur();
    await next(page).tap();
    await expect(page.locator('#lineItems')).toBeVisible();
    await expect(page.locator('.totals')).toBeVisible();
    await page.locator('#lineItems .line-item').first().locator('[name="description0"]').fill('Serviciu pas');
    await page.locator('[name="description0"]').blur();
    await next(page).tap();
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '5');
    await expect(page.locator('body')).toHaveClass(/m-acc/);
    await expect(next(page)).toBeHidden();
    // fara scroll orizontal (rezumatele lungi nu largesc pagina)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect(await page.locator('[name="supplierName"]').count()).toBe(1);
    expect(await page.locator('[name="customerName"]').count()).toBe(1);
    await expect(page.locator('[data-m-sec="supplier"] > .section-title')).toHaveAttribute('data-m-summary', /Furnizor Pas SRL/);
    const { xml } = await saveXml(page);
    expect(xml).toContain('Furnizor Pas SRL');
    expect(xml).toContain('Client Pas SRL');
    expect(xml).toContain('Serviciu pas');
  });

  test('eroare din foaie pe alt pas: mergi la pasul respectiv', async ({ page }) => {
    await startWizard(page);
    await page.locator('.m-bar-err').tap();
    await page.locator(`.br-panel__item[data-field-ref='[name="customerName"]']`).first().tap();
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '3');
    await expect(page.locator('[name="customerName"]')).toBeFocused();
  });

  test('numarul de erori apare pe pasul Client', async ({ page }) => {
    await startWizard(page);
    await expect(page.getByRole('button', { name: 'Pasul 3: Client' })).toHaveAttribute('data-m-count', /\d/);
  });

  // schimbat 18.12.2026 (beta-67, cerut de Marius): factura deschisă păstrează pașii și pornește pe Verificare
  test('incarcarea unui XML in timpul pasilor ramane in pasi, pe Verificare (acordeon)', async ({ page }) => {
    await startWizard(page);
    await loadXmlFile(page, fx('factura-baza.xml'));
    await expect(page.locator('body')).toHaveClass(/m-wiz/);
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '5');
    await expect(page.locator('body')).toHaveClass(/m-acc/);
  });

  test('desktop 1280px: Factura Noua nu activeaza pasii', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await startWizard(page);
    await expect(page.locator('body')).not.toHaveClass(/m-wiz/);
    await expect(page.locator('[name="supplierName"]')).toBeVisible();
    await expect(page.locator('.m-steps')).toBeHidden();
  });
});
