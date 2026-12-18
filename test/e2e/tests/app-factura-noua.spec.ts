import { test, expect } from '../helpers/test';
import { localOnly, openApp, fx, loadXmlFile, saveXml, trackPageErrors, expectNoErrors } from '../helpers/ui';
import { dbDump } from '../helpers/appdb';

localOnly(test);

// beta-67: Factură Nouă = un clic, factura goală cu numărul următor (fără fereastră); numerotarea stă la ⚙ lângă număr;
// pe telefon o factură deschisă (XML, listă) are aceiași pași ca factura nouă, pe Verificare.

test.describe('Factură Nouă direct + ⚙ Numerotare', () => {
  test('un clic: factura goală cu numărul următor, fără fereastră; nesalvată → întreabă', async ({ page }) => {
    const errs = trackPageErrors(page);
    await page.clock.setFixedTime(new Date('2026-03-10T10:00:00+02:00'));
    await openApp(page);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await expect(page.locator('#modal-new-invoice.is-open')).toHaveCount(0);
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('RFT 20260001');
    await expect(page.locator('[name="issueDate"]')).toHaveValue('10.03.2026');
    await expect(page.locator('[name="customerName"]')).toHaveValue('');
    await expect(page.locator('#lineItems .line-item')).toHaveCount(1);

    // factura deschisă are modificări nesalvate: Factură Nouă întreabă; „Anulează” o lasă în pace
    await loadXmlFile(page, fx('factura-baza.xml'));
    await page.locator('[name="customerName"]').fill('CLIENT MODIFICAT SRL');
    let asked = '';
    page.once('dialog', d => { asked = d.message(); d.dismiss(); });
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await expect.poll(() => asked).toContain('modificări nesalvate');
    await expect(page.locator('[name="customerName"]')).toHaveValue('CLIENT MODIFICAT SRL');
    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await expect(page.locator('[name="customerName"]')).toHaveValue('');
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('RFT 20260001');
    expectNoErrors(errs);
  });

  test('⚙ Numerotare: seria nouă trece pe factura nouă nesalvată; Salvează XML consumă numărul', async ({ page }) => {
    const errs = trackPageErrors(page);
    await page.clock.setFixedTime(new Date('2026-03-10T10:00:00+02:00'));
    await openApp(page);
    await loadXmlFile(page, fx('factura-baza.xml'));
    // ⚙ pe o factură încărcată: numărul ei nu se schimbă
    await page.locator('#btnNumbering').click();
    await expect(page.locator('#modal-new-invoice')).toHaveClass(/is-open/);
    await expect(page.locator('#modal-new-invoice-title')).toHaveText('Numerotare');
    await expect(page.locator('#seq-keep')).toHaveCount(0);
    await page.locator('#seq-serie').fill('ABC');
    await page.locator('#seq-counter').fill('41');
    await expect(page.locator('#seq-preview')).toHaveText('ABC 20260041');
    await page.locator('#btnSaveNumbering').click();
    await expect(page.locator('#modal-new-invoice')).not.toHaveClass(/is-open/);
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('TST 0001');

    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('ABC 20260041');
    // ⚙ pe factura nouă: numărul ei urmează seria
    await page.locator('#btnNumbering').click();
    await page.locator('#seq-include-an').uncheck();
    await page.locator('#seq-cifre').fill('3');
    await page.locator('#btnSaveNumbering').click();
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('ABC 041');
    // Anulează nu schimbă nimic
    await page.locator('#btnNumbering').click();
    await page.locator('#seq-serie').fill('ZZZ');
    await page.locator('#btnCloseNewInvoice').click();
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('ABC 041');

    page.on('dialog', d => d.accept());
    await loadXmlFile(page, fx('factura-baza.xml'));
    await page.locator('#btnNumbering').click();
    await expect(page.locator('#seq-serie')).toHaveValue('ABC');
    await page.locator('#btnCloseNewInvoice').click();
    expectNoErrors(errs);
  });

  test('Duplică din listă: același client și articole, numărul următor, data de azi', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-03-15T10:00:00+02:00'));
    await openApp(page);
    await loadXmlFile(page, fx('factura-baza.xml'));
    await saveXml(page);
    await page.locator('#btnAppMenu').click();
    await page.locator('#app-menu-list').click();
    await page.locator('#list-period').selectOption('all');
    await page.locator('#list-body .list-row .list-more').first().click();
    await page.locator('#list-menu [data-act="dup"]').click();
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('RFT 20260001');
    await expect(page.locator('[name="issueDate"]')).toHaveValue('15.03.2026');
    await expect(page.locator('[name="customerName"]')).toHaveValue('CLIENT TEST SRL');
    await expect(page.locator('#lineItems .line-item')).toHaveCount(2);
    await saveXml(page);
    expect((await dbDump(page)).invoices.map((i: any) => i.number).sort()).toEqual(['RFT 20260001', 'TST 0001']);
  });
});

test.describe('telefon: factura deschisă are pașii, pe Verificare', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });

  test('prima deschidere pe telefon: pașii, pe Document', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '1');
    await expect(page.locator('body')).toHaveClass(/m-wiz/);
    await expect(page.locator('[data-m-goto="1"]')).toBeVisible();
    await expect(page.locator('[data-m-goto="5"]')).toBeVisible();
  });

  test('din XML și din listă: filele pașilor, Verificare aleasă; fila Articole → Articole', async ({ page }) => {
    await openApp(page);
    await loadXmlFile(page, fx('factura-baza.xml'));
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '5');
    await expect(page.locator('[data-m-goto="5"]')).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('[data-m-goto="1"]')).toBeVisible();
    await page.locator('.m-bar-store').click();
    await expect(page.locator('#btnSave')).toHaveClass(/is-saved/);
    await page.locator('[data-m-goto="2"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '2');
    await page.locator('#btnAppMenu').click();
    await page.locator('#app-menu-list').click();
    await page.locator('#list-period').selectOption('all');
    await page.locator('#list-body .list-row').first().click();
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '5');
    // din beta-69 pe Verificare nu mai e Înapoi (macheta M2): se merge din file
    await expect(page.locator('.m-bar-back')).toBeHidden();
    await page.locator('[data-m-goto="4"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '4');
    await expect(page.locator('.m-bar-back')).toBeVisible();
  });
});

test.describe('telefon: bara de jos rămâne după o bifă', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  test('„Prețuri cu TVA inclus” bifat pe Articole: „Continuă” se vede', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Factură Nouă' }).tap();
    await page.locator('[data-m-goto="4"]').tap();
    await expect(page.locator('.m-bar-next')).toBeVisible();
    await page.getByText('Prețuri cu TVA inclus').tap();
    await expect(page.locator('#pricesInclVat')).toBeChecked();
    await expect(page.locator('.m-bar-next')).toBeVisible();
  });
});

test.describe('telefon: Tipărește · PDF · Validare · PDF ANAF în bara de jos, pe Verificare (M2)', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  const tool = (page: any, n: string) => page.locator('.m-bar-tools button', { hasText: n });

  test('pe Verificare iconițele fac ce făceau butoanele din card; pe Articole nu apar', async ({ page }) => {
    await page.route(/https?:\/\/[^/]*anaf\.ro\//, r => r.abort());
    await page.route(/receiver\.php\?action=ping/, r => r.fulfill({ json: { pong: true } }));
    let sent = '';
    await page.route(/receiver\.php\?action=validate/, async r => { sent = r.request().postData() || ''; await r.fulfill({ json: { stare: 'ok', trace_id: 't' } }); });
    await openApp(page);
    await loadXmlFile(page, fx('factura-baza.xml'));
    await expect(page.locator('body')).toHaveAttribute('data-m-step', '5');
    for (const n of ['Tipărește', 'PDF', 'Validare', 'PDF ANAF']) await expect(tool(page, n).first()).toBeVisible();
    // în card nu mai sunt butoane, iar bara rămâne în ecran
    await expect(page.locator('#btnPrintMenu')).toBeHidden();
    await expect(page.locator('#btnValidateAnaf')).toBeHidden();
    await expect(page.locator('.m-bar-save')).toBeVisible();
    // Tipărește: același meniu, deschis deasupra barei, în ecran
    await tool(page, 'Tipărește').tap();
    const menu = page.locator('#printMenu');
    await expect(menu).toBeVisible();
    const mb = (await menu.boundingBox())!, bar = (await page.locator('.m-bar').boundingBox())!;
    expect(mb.x).toBeGreaterThanOrEqual(0);
    expect(mb.x + mb.width).toBeLessThanOrEqual(412);
    expect(mb.y + mb.height).toBeLessThanOrEqual(bar.y);
    await page.locator('.totals').tap({ position: { x: 20, y: 20 } });
    await expect(menu).toBeHidden();
    // PDF descarcă
    const dl = page.waitForEvent('download');
    await tool(page, 'PDF').first().tap();
    expect((await dl).suggestedFilename()).toMatch(/\.pdf$/);
    // Validare trimite XML-ul curent
    await tool(page, 'Validare').tap();
    await expect(page.locator('.toast-success').last()).toContainText('Factură validă ANAF');
    expect(sent).toContain('<cbc:ID>TST 0001</cbc:ID>');
    // pe Articole: nu
    await page.locator('[data-m-goto="4"]').tap();
    await expect(page.locator('.m-bar-tools')).toBeHidden();
  });
});
