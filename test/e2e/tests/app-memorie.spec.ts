import { test, expect } from '../helpers/test';
import { localOnly, openApp, openWithFixture, saveXml, setField, trackPageErrors, expectNoErrors } from '../helpers/app';
import { dbDump, waitInvoices, meta } from '../helpers/appdb';

localOnly(test);

// E1: la „Salvează XML” factura intră în memoria din browser (IndexedDB). Memoria nu blochează niciodată descărcarea.

test.describe('memorie: Salvează XML → factura în browser', () => {
  test('modulul nou blocat (js/app/ refuzat): editorul merge, Salvează XML descarcă fișierul', async ({ page }) => {
    const errs = trackPageErrors(page);
    await page.route(/\/js\/app\//, r => r.abort());
    await openWithFixture(page);
    const { xml } = await saveXml(page);
    expect(xml).toContain('<cbc:ID>TST 0001</cbc:ID>');
    await expect(page.locator('#btnAppMenu')).toHaveCount(0);
    expectNoErrors(errs);
  });

  test('Salvează XML → înregistrarea există, xml = fișierul descărcat (byte cu byte)', async ({ page }) => {
    await openWithFixture(page);
    const { xml } = await saveXml(page);
    const [inv] = await waitInvoices(page, 1);
    expect(inv.xml).toBe(xml);
    expect(inv).toMatchObject({
      number: 'TST 0001', typeCode: '380', issueDate: '2026-03-10', customerKey: '12345674', customerName: 'CLIENT TEST SRL',
      currency: 'RON', totals: { net: '250.00', vat: '47.50', total: '297.50', payable: '297.50' }, origin: 'editor',
      anaf: { sent: false, index: '', at: null }, recurring: null, inclVat: false,
    });
    expect(inv.vatByRate).toEqual([
      { rate: '21.00', type: 'S', base: '200.00', vat: '42.00' },
      { rate: '11.00', type: 'S', base: '50.00', vat: '5.50' },
    ]);
    expect(inv.lines.map((l: any) => l.name)).toEqual(['Produs Alfa', 'Produs Beta']);
    await expect(page.locator('.toast-success', { hasText: 'în memorie' })).toContainText('XML descărcat · factura TST 0001 e în memorie (1 factură)');
  });

  test('a doua salvare cu același număr = actualizare, nu dublură', async ({ page }) => {
    await openWithFixture(page);
    await saveXml(page);
    const [first] = await waitInvoices(page, 1);
    await setField(page, 'invoiceNote', 'nota schimbata');
    const { xml } = await saveXml(page);
    await expect.poll(async () => (await dbDump(page)).invoices[0].xml).toBe(xml);
    const d = await dbDump(page);
    expect(d.invoices).toHaveLength(1);
    expect(d.invoices[0].id).toBe(first.id);
    expect(d.invoices[0].savedAt).toBe(first.savedAt);
    expect(d.invoices[0].updatedAt >= first.updatedAt).toBe(true);
    // alt număr = factură nouă
    await setField(page, 'invoiceNumber', 'TST 0002');
    await saveXml(page);
    await waitInvoices(page, 2);
    await expect(page.locator('.toast-success', { hasText: 'TST 0002' })).toContainText('(2 facturi)');
  });

  test('eroare IndexedDB simulată (cotă plină) → XML descărcat + toast de eroare', async ({ page }) => {
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: any[]) {
        if (this.name === 'invoices') throw new DOMException('cota depasita', 'QuotaExceededError');
        return (put as any).apply(this, a);
      };
    });
    await openWithFixture(page);
    const { xml } = await saveXml(page);
    expect(xml).toContain('TST 0001');
    const t = page.locator('.toast-error');
    await expect(t).toContainText('XML-ul s-a descărcat, dar factura nu a intrat în memorie');
    await expect(t).toContainText('spațiul de stocare al browserului e plin');
    expect((await dbDump(page)).invoices).toHaveLength(0);
  });

  test('prima factură în memorie: banda „Facturile stau în acest browser” până la „Am înțeles”', async ({ page }) => {
    await openWithFixture(page);
    const notice = page.locator('.app-band[data-band="notice"]');
    await expect(notice).toHaveCount(0);
    await saveXml(page);
    await expect(notice).toContainText('Facturile stau în acest browser.');
    await page.locator('#btnNoticeOk').click();
    await expect(notice).toHaveCount(0);
    await expect.poll(async () => meta(await dbDump(page), 'noticeSeen')).toBe(true);
    await setField(page, 'invoiceNumber', 'TST 0002');
    await saveXml(page);
    await waitInvoices(page, 2);
    await expect(notice).toHaveCount(0);
  });

  test('baza pornește cu schema v3: toate sertarele, meta.schema = 3', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('#btnAppMenu')).toBeVisible();
    await expect.poll(async () => Object.keys(await dbDump(page)).sort()).toEqual(['_version', 'clients', 'invoices', 'meta', 'payments', 'products', 'received', 'spvZips']);
    const d = await dbDump(page);
    expect(d._version).toEqual([3]);
    expect(meta(d, 'schema')).toBe(3);
  });
});

test.describe('meniul ☰', () => {
  test('se deschide cu Factură și Sincronizare; se închide la Esc, clic în afară și la alegere', async ({ page }) => {
    await openApp(page);
    const btn = page.locator('#btnAppMenu');
    const menu = page.locator('#app-menu');
    await expect(menu).toBeHidden();
    await btn.click();
    await expect(menu).toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    // :visible — din beta-71 „Instalează aplicația” e în meniu, ascunsă până când browserul permite instalarea
    await expect(menu.locator('.app-menu__item:visible')).toHaveText(['Factură', 'Facturi', 'Clienți', 'Produse', 'Rapoarte', /Sincronizare/]);
    await expect(menu.locator('[aria-current="page"]')).toHaveText('Factură');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await btn.click();
    await page.locator('h1').click();
    await expect(menu).toBeHidden();
    await btn.click();
    await page.locator('#app-menu-sync').click();
    await expect(menu).toBeHidden();
    await expect(page.locator('#modal-sync')).toHaveClass(/is-open/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#modal-sync')).not.toHaveClass(/is-open/);
  });
});
