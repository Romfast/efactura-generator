import { test, expect } from '../helpers/test';
import * as path from 'path';
import { localOnly, openApp, openWithFixture, loadXmlFile, saveXml, xmlTexts, setField, setLineVat, DOCS_DIR } from '../helpers/app';

localOnly(test);

// Desktop compact: actiunile sub total, panou lateral, TVA combinat pe articol, optionale ca cipuri,
// campuri rare dupa „Mai multe”, totaluri fara randuri 0. Niciun camp nu e sters, doar pliat.
test.use({ viewport: { width: 1280, height: 900 } });

const opts = (page: any, idx = 0) =>
  page.locator(`[data-vat-combo="${idx}"] option`).evaluateAll((o: HTMLOptionElement[]) => o.map(x => x.value));

test.describe('actiuni sub total', () => {
  // beta-96 (cerut de Marius, 20.12.2026): fără rezumatul cotelor și fără titlu cât e restrânsă; se deschide din „Total TVA”
  test('Defalcare TVA restransa ca pe mobil: doar Total TVA, clic / Enter pe el deschide si inchide', async ({ page }) => {
    await openWithFixture(page);
    const vb = page.locator('#vatBreakdown'), h = vb.locator('.vat-toggle');
    await expect(vb.locator('.vat-row').first()).toBeHidden();
    await expect(vb.locator('> h3')).toBeHidden();
    await expect(vb.getByRole('button', { name: 'Adaugă Cotă TVA' })).toBeHidden();
    await expect(page.locator('#vat')).toBeVisible();
    await expect(h).toHaveAttribute('aria-expanded', 'false');
    const arrow = () => h.evaluate(e => getComputedStyle(e, '::after').content);
    expect(await arrow()).toBe('" ▼"');
    await h.click();
    expect(await arrow()).toBe('" ▲"');
    await expect(vb.locator('.vat-row').first()).toBeVisible();
    await expect(h).toHaveAttribute('aria-expanded', 'true');
    await h.focus(); await page.keyboard.press('Enter');
    await expect(vb.locator('.vat-row').first()).toBeHidden();
  });

  test('Salveaza XML si meniul Tipareste / PDF sunt la vedere sub total; antetul are doar fisier / noua / storno', async ({ page }) => {
    await openWithFixture(page);
    const box = page.locator('.totals .doc-actions');
    await expect(box.getByRole('button', { name: 'Generează XML' })).toBeVisible();
    await expect(box.getByRole('button', { name: /Tipărește \/ PDF/ })).toBeVisible();
    // Descarcă PDF e în același meniu cu tipărirea (beta-51)
    await expect(box.getByRole('menuitem', { name: 'Descarcă PDF' })).toBeHidden();
    await box.getByRole('button', { name: /Tipărește \/ PDF/ }).click();
    await expect(box.getByRole('menuitem', { name: 'Descarcă PDF' })).toBeVisible();
    await page.keyboard.press('Escape');
    // beta-90: uneltele stau pe rândul breadcrumb, nu în antet (schimbat cu acordul lui Marius, 19.12.2026)
    const head = page.locator('.page-tools .page-tool');
    await expect(head).toHaveCount(3);
    for (const [i, n] of ['Deschide XML', 'Factură Nouă', 'Stornează'].entries()) await expect(head.nth(i)).toHaveAccessibleName(n);
    // Recalculeaza sta la defalcarea TVA, nu printre actiuni
    await page.locator('#vatBreakdown .vat-toggle').click(); // beta-96: se deschide din „Total TVA”
    await expect(page.locator('#vatBreakdown').getByRole('button', { name: 'Recalculează Totaluri' })).toBeVisible();
    // panoul cu totalul e in dreapta formularului
    const t = (await page.locator('.totals').boundingBox())!;
    const lines = (await page.locator('.line-items').boundingBox())!;
    expect(t.x).toBeGreaterThan(lines.x + lines.width);
  });

  test('Salveaza XML de sub total descarca XML-ul', async ({ page }) => {
    await openWithFixture(page);
    const dl = page.waitForEvent('download');
    await page.locator('.doc-actions').getByRole('button', { name: 'Generează XML' }).click();
    expect((await dl).suggestedFilename()).toMatch(/\.xml$/);
  });
});

test.describe('TVA pe articol: lista combinata', () => {
  test('are 21%, 11% si toate tipurile (Z, AE, K, G, E, O) plus „Alta cota…”', async ({ page }) => {
    await openWithFixture(page);
    expect(await opts(page)).toEqual(['S:21', 'S:11', 'Z', 'AE', 'K', 'G', 'E', 'O', 'custom']);
    await expect(page.locator('[data-vat-combo="0"]')).toHaveValue('S:21');
    await expect(page.locator('[data-vat-combo="1"]')).toHaveValue('S:11');
    // tipul si cota raman in formular (sursa XML-ului), doar ascunse
    await expect(page.locator('[name="vatType0"]')).toBeHidden();
    await expect(page.locator('[name="vatRate0"]')).toBeHidden();
  });

  test('cotele din XML-ul incarcat apar in lista (19%, 9%)', async ({ page }) => {
    await openApp(page);
    await loadXmlFile(page, path.join(DOCS_DIR, 'efactura_mai_multe_cote_TVA_si_cod_bare.xml'));
    const o = await opts(page);
    expect(o).toContain('S:19');
    expect(o).toContain('S:9');
    expect(o).toContain('S:21');
  });

  test('„Alta cota…” 5%: linia trece pe S 5%, cota apare in lista tuturor liniilor, ajunge in XML', async ({ page }) => {
    await openWithFixture(page);
    await setLineVat(page, 1, 'S', '5');
    await expect(page.locator('[data-vat-combo="1"]')).toHaveValue('S:5');
    expect(await page.locator('[name="vatRate1"]').inputValue()).toBe('5');
    expect(await opts(page, 0)).toContain('S:5');
    const { xml } = await saveXml(page);
    expect(await xmlTexts(page, xml, 'InvoiceLine > Item > ClassifiedTaxCategory > Percent')).toEqual(['21.00', '5.00']);
  });

  test('alegerea K din lista: tip K, cota 0, cod VATEX-EU-IC in defalcare', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('[data-vat-combo="1"]').selectOption('K');
    expect(await page.locator('[name="vatType1"]').inputValue()).toBe('K');
    expect(await page.locator('[name="vatRate1"]').inputValue()).toBe('0.00');
    await expect(page.locator('.vat-row .vat-exemption-code').last()).toHaveValue('VATEX-EU-IC');
  });
});

test.describe('sectiuni optionale si campuri rare', () => {
  test('Text aditional / Livrare / Reduceri goale sunt cipuri; „Completeaza” deschide nota', async ({ page }) => {
    await openWithFixture(page);
    for (const s of ['note', 'delivery', 'charges']) await expect(page.locator(`[data-m-sec="${s}"]`), s).toHaveClass(/d-chip/);
    await expect(page.locator('[data-m-sec="payment"]')).not.toHaveClass(/d-chip/);
    await expect(page.locator('[name="invoiceNote"]')).toBeHidden();
    await page.locator('[data-m-sec="note"]').getByRole('button', { name: 'Completează' }).click();
    await expect(page.locator('[name="invoiceNote"]')).toBeVisible();
    await expect(page.locator('[name="invoiceNote"]')).toBeFocused();
    await page.locator('[name="invoiceNote"]').fill('Nota test');
    await page.locator('h1').click();
    await expect(page.locator('[data-m-sec="note"]')).not.toHaveClass(/d-chip/);
  });

  test('campurile rare goale sunt pliate; „Mai multe” le arata; cele completate raman la vedere', async ({ page }) => {
    await openWithFixture(page);
    const group = (n: string) => page.locator(`[name="${n}"]`).locator('xpath=ancestor::div[contains(@class,"form-group")][1]');
    await expect(group('taxCurrencyCode')).toBeHidden();
    await expect(group('supplierPhone')).toBeVisible(); // are valoare in XML
    await page.locator('[data-m-sec="doc"] [data-m-more]').click();
    await expect(group('taxCurrencyCode')).toBeVisible();
    await expect(group('billingRefId')).toBeVisible();
    await setField(page, 'customerEmail', 'client@example.test');
    await expect(group('customerEmail')).toBeVisible();
  });

  test('totaluri: fara reduceri/taxe pe document se vede doar Valoarea neta; cu o reducere apar toate', async ({ page }) => {
    await openWithFixture(page);
    for (const id of ['subtotal', 'totalAllowances', 'totalCharges']) await expect(page.locator('#' + id), id).toBeHidden();
    await expect(page.locator('#netAmount')).toBeVisible();
    await page.getByRole('button', { name: 'Adaugă Reducere/Taxă' }).click();
    for (const id of ['subtotal', 'totalAllowances', 'totalCharges']) await expect(page.locator('#' + id), id).toBeVisible();
  });
});

test.describe('antet pe telefon', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  test('cele trei butoane stau pe un rand si incap in ecran', async ({ page }) => {
    await openApp(page);
    const boxes = await page.locator('.page-tools .page-tool').evaluateAll(b => b.map(e => e.getBoundingClientRect().toJSON()));
    expect(boxes).toHaveLength(3);
    expect(new Set(boxes.map((b: DOMRect) => Math.round(b.top))).size).toBe(1);
    for (const b of boxes) expect(b.right).toBeLessThanOrEqual(412);
    await expect(page.locator('.page-tools .page-tool').first()).toHaveAccessibleName('Deschide XML');
  });
});
