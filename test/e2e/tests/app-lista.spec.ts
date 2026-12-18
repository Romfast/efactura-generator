import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Page } from '@playwright/test';
import {
  localOnly, openApp, openWithFixture, saveXml, setField, fx, xmlTexts, trackPageErrors, expectNoErrors, newInvoiceFilled, fillLine, addLine,
} from '../helpers/ui';
import { dbDump, seedDb, waitInvoices, waitDraft } from '../helpers/appdb';

localOnly(test);

// E2: pagina Facturi (☰ → Facturi): căutare, perioadă, client, deschidere, Duplică, Stornează, Descarcă XML, Șterge.

const BASE = fs.readFileSync(fx('factura-baza.xml'), 'utf8');
const NOW = new Date('2026-03-15T10:00:00+02:00');

/** Factura de bază cu alt număr / dată / client. */
function inv(number: string, date: string, client?: { name: string; cui: string }, payable?: string) {
  let x = BASE.replace('<cbc:ID>TST 0001</cbc:ID>', `<cbc:ID>${number}</cbc:ID>`).replace('<cbc:IssueDate>2026-03-10</cbc:IssueDate>', `<cbc:IssueDate>${date}</cbc:IssueDate>`);
  if (client) x = x.replaceAll('CLIENT TEST SRL', client.name).replace('RO12345674', client.cui);
  if (payable) x = x.replace(/<cbc:PayableAmount([^>]*)>[^<]*</, `<cbc:PayableAmount$1>${payable}<`);
  return x;
}
const SET = [
  inv('TST 0001', '2026-03-10'),
  inv('TST 0002', '2026-03-12', { name: 'ȘTEFĂNESCU COM SRL', cui: 'RO11111110' }, '100.00'),
  inv('TST 0003', '2026-02-20', { name: 'GAMA COM SRL', cui: 'RO22222229' }, '-50.00'),
];

const rows = (page: Page) => page.locator('#list-body .list-row');
const nums = (page: Page) => page.locator('#list-body .list-row:not(.is-draft) .list-num').allTextContents();

async function openList(page: Page) {
  await page.locator('#btnAppMenu').click();
  await page.locator('#app-menu-list').click();
  await expect(page.locator('#app-list')).toBeVisible();
}

async function seeded(page: Page) {
  await page.clock.setFixedTime(NOW);
  await openApp(page);
  await seedDb(page, SET);
  await openList(page);
}

async function rowMenu(page: Page, number: string, act: 'open' | 'dup' | 'storno' | 'xml' | 'del') {
  await rows(page).filter({ hasText: number }).locator('.list-more').click();
  await page.locator(`#list-menu [data-act="${act}"]`).click();
}

test.describe('pagina Facturi', () => {
  test('goală: mesaj, fără tabel; formularul ascuns, ☰ → Factură îl aduce înapoi', async ({ page }) => {
    await openApp(page);
    await openList(page);
    await expect(page.locator('#list-empty')).toHaveText('Nicio factură în memorie încă. Facturile apar aici după „Salvează” sau „Generează XML”.');
    await expect(page.locator('.list-table')).toBeHidden();
    await expect(page.locator('#invoiceForm')).toBeHidden();
    await expect(page.locator('#list-sum')).toHaveText('0 facturi · total 0,00 RON');
    await page.locator('#btnAppMenu').click();
    await expect(page.locator('#app-menu-list')).toHaveAttribute('aria-current', 'page');
    await page.locator('#app-menu-invoice').click();
    await expect(page.locator('#invoiceForm')).toBeVisible();
    await expect(page.locator('#app-list')).toBeHidden();
  });

  test('perioadă (ultimele 3 luni implicit, luna asta, luna trecută, tot, interval), total, cea mai nouă sus', async ({ page }) => {
    await seeded(page);
    await expect(page.locator('#list-period')).toHaveValue('3m');
    await expect(page.locator('#list-period option:checked')).toHaveText('Ultimele 3 luni');
    expect(await nums(page)).toEqual(['TST 0002', 'TST 0001', 'TST 0003']);
    await page.locator('#list-period').selectOption('month');
    await expect(page.locator('#list-period option:checked')).toHaveText('Martie 2026');
    expect(await nums(page)).toEqual(['TST 0002', 'TST 0001']);
    await expect(page.locator('#list-sum')).toHaveText('2 facturi · total 397,50 RON');
    await page.locator('#list-period').selectOption('prev');
    expect(await nums(page)).toEqual(['TST 0003']);
    await expect(rows(page).first().locator('.list-type')).toHaveText('Storno');
    await expect(rows(page).first().locator('.list-total')).toHaveClass(/is-neg/);
    await page.locator('#list-period').selectOption('all');
    expect(await nums(page)).toEqual(['TST 0002', 'TST 0001', 'TST 0003']);
    await expect(page.locator('#list-sum')).toHaveText('3 facturi · total 347,50 RON');
    await page.locator('#list-period').selectOption('range');
    await page.locator('#list-from').fill('2026-03-11');
    await page.locator('#list-to').fill('2026-03-31');
    expect(await nums(page)).toEqual(['TST 0002']);
  });

  test('căutare după număr, client (fără diacritice), CUI; filtru client', async ({ page }) => {
    await seeded(page);
    await page.locator('#list-period').selectOption('all');
    const q = page.locator('#list-q');
    await q.fill('0003');
    expect(await nums(page)).toEqual(['TST 0003']);
    await q.fill('stefanescu');
    expect(await nums(page)).toEqual(['TST 0002']);
    await q.fill('12345674');
    expect(await nums(page)).toEqual(['TST 0001']);
    await q.fill('nimic');
    await expect(page.locator('#list-empty')).toHaveText('Nicio factură în perioada sau căutarea aleasă.');
    await q.fill('');
    await expect(page.locator('#list-client option')).toHaveText(['Toți clienții', 'CLIENT TEST SRL', 'GAMA COM SRL', 'ȘTEFĂNESCU COM SRL']);
    await page.locator('#list-client').selectOption({ label: 'GAMA COM SRL' });
    expect(await nums(page)).toEqual(['TST 0003']);
  });

  test('clic pe rând = deschide în editor; „Salvează XML” din nou dă același XML și aceeași înregistrare', async ({ page }) => {
    const errs = trackPageErrors(page);
    await openWithFixture(page);
    const { xml } = await saveXml(page);
    await waitInvoices(page, 1);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#btnGenerateInvoice').click();
    await openList(page);
    await page.locator('#list-period').selectOption('all');
    await rows(page).filter({ hasText: 'TST 0001' }).click();
    await expect(page.locator('#invoiceForm')).toBeVisible();
    await expect(page.locator('#app-list')).toBeHidden();
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('TST 0001');
    const again = await saveXml(page);
    expect(again.xml).toBe(xml);
    const d = await dbDump(page);
    expect(d.invoices).toHaveLength(1);
    expectNoErrors(errs);
  });

  test('Duplică: număr următor din serie, data de azi, fără referințe; clientul și articolele rămân', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await openApp(page);
    await page.evaluate(() => localStorage.setItem('efactura.sequence.v1', JSON.stringify({ serie: 'TST', an: 2026, contor: 7, includeAn: true, cifre: 4 })));
    const withRef = BASE.replace('<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>',
      '<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>').replace('<cac:AccountingSupplierParty>',
      '<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>VECHE 1</cbc:ID><cbc:IssueDate>2026-01-05</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference>\n    <cac:AccountingSupplierParty>');
    await seedDb(page, [withRef]);
    await openList(page);
    await rowMenu(page, 'TST 0001', 'dup');
    await expect(page.locator('#invoiceForm')).toBeVisible();
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('TST 20260007');
    await expect(page.locator('[name="issueDate"]')).toHaveValue('15.03.2026');
    await expect(page.locator('[name="billingRefId"]')).toHaveValue('');
    await expect(page.locator('[name="customerName"]')).toHaveValue('CLIENT TEST SRL');
    await expect(page.locator('[name="description0"]')).toHaveValue('Produs Alfa');
    await expect(page.locator('[name="description1"]')).toHaveValue('Produs Beta');
    const { xml } = await saveXml(page);
    expect(await xmlTexts(page, xml, 'Invoice > ID')).toEqual(['TST 20260007']);
    expect(await xmlTexts(page, xml, 'BillingReference')).toEqual([]);
    await waitInvoices(page, 2);
  });

  test('Stornează din listă: număr nou din serie, data de azi, cantități negative, referința la cea stornată; originalul rămâne', async ({ page }) => {
    await seeded(page);
    await page.evaluate(() => localStorage.setItem('efactura.sequence.v1', JSON.stringify({ serie: 'TST', an: 2026, contor: 4, includeAn: false, cifre: 4 })));
    await rowMenu(page, 'TST 0001', 'storno');
    await expect(page.locator('#invoiceForm')).toBeVisible();
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('TST 0004');
    await expect(page.locator('[name="issueDate"]')).toHaveValue('15.03.2026');
    await expect(page.locator('[name="quantity0"]')).toHaveValue('-2,00');
    await expect(page.locator('[name="billingRefId"]')).toHaveValue('TST 0001');
    await expect(page.locator('[name="billingRefDate"]')).toHaveValue('10.03.2026');
    await saveXml(page);
    const d = await waitInvoices(page, 4);
    expect(d.find((i: any) => i.number === 'TST 0001').totals.payable).toBe('297.50');
    expect(d.find((i: any) => i.number === 'TST 0004')).toMatchObject({ billingRef: 'TST 0001', totals: { payable: '-297.50' } });
  });

  test('Descarcă XML din ⋯: fișierul e XML-ul din memorie', async ({ page }) => {
    await seeded(page);
    const dl = page.waitForEvent('download');
    await rowMenu(page, 'TST 0002', 'xml');
    const d = await dl;
    expect(d.suggestedFilename()).toBe('factura_TST 0002.xml');
    expect(fs.readFileSync((await d.path())!, 'utf8')).toBe(SET[1]);
    await expect(page.locator('#app-list')).toBeVisible();
  });

  test('Șterge cere confirmare; „Anulează” o pune la loc (cu încasările ei)', async ({ page }) => {
    await seeded(page);
    await page.locator('#list-period').selectOption('month'); // implicit „Ultimele 3 luni” din beta-66
    const id = (await dbDump(page)).invoices.find((i: any) => i.number === 'TST 0002').id;
    await page.evaluate((id) => new Promise<void>(res => {
      const r = indexedDB.open('efactura');
      r.onsuccess = () => { const t = r.result.transaction('payments', 'readwrite'); t.objectStore('payments').put({ id: 'pay-1', invoiceId: id, date: '2026-03-14', amount: '50.00' }); t.oncomplete = () => { r.result.close(); res(); }; };
    }), id);
    const dialogs: string[] = [];
    page.once('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
    await rowMenu(page, 'TST 0002', 'del');
    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0]).toBe('Ștergi factura TST 0002 din memorie? Fișierele XML descărcate rămân.');
    expect((await dbDump(page)).invoices).toHaveLength(3);

    page.once('dialog', d => d.accept());
    await rowMenu(page, 'TST 0002', 'del');
    await expect.poll(async () => (await dbDump(page)).invoices.length).toBe(2);
    expect((await dbDump(page)).payments).toEqual([]);
    expect(await nums(page)).toEqual(['TST 0001']);
    const t = page.locator('.toast', { hasText: 'Factura TST 0002 a fost ștearsă din memorie.' });
    await t.getByRole('button', { name: 'Anulează' }).click();
    await expect.poll(async () => (await dbDump(page)).invoices.length).toBe(3);
    expect((await dbDump(page)).payments.map((p: any) => p.id)).toEqual(['pay-1']);
    expect(await nums(page)).toEqual(['TST 0002', 'TST 0001']);
  });

  test('ciorna e primul rând („Ciornă nesalvată”); clic = ciorna în editor', async ({ page }) => {
    await seeded(page);
    await page.locator('#btnAppMenu').click();
    await page.locator('#app-menu-invoice').click();
    await setField(page, 'invoiceNote', 'ciorna din lista');
    await waitDraft(page);
    await page.reload();
    await page.locator('.app-band[data-band="draft"]').waitFor();
    await openList(page);
    await expect(rows(page).first()).toHaveClass(/is-draft/);
    await expect(rows(page).first().locator('.list-type')).toHaveText('Ciornă nesalvată');
    await rows(page).first().click();
    await expect(page.locator('#invoiceForm')).toBeVisible();
    await expect(page.locator('[name="invoiceNote"]')).toHaveValue('ciorna din lista');
    await expect(page.locator('.app-band[data-band="draft"]')).toHaveCount(0);
  });

  test('editor cu modificări nesalvate: deschiderea alteia cere confirmare; „Nu” = rămâi în listă', async ({ page }) => {
    await seeded(page);
    await page.locator('#btnAppMenu').click();
    await page.locator('#app-menu-invoice').click();
    await setField(page, 'invoiceNote', 'nesalvat');
    await openList(page);
    const dialogs: string[] = [];
    page.once('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
    await rows(page).filter({ hasText: 'TST 0002' }).click();
    await expect.poll(() => dialogs).toEqual(['Factura din editor are modificări nesalvate. Le pierzi și deschizi alta?']);
    await expect(page.locator('#app-list')).toBeVisible();
    page.once('dialog', d => d.accept());
    await rows(page).filter({ hasText: 'TST 0002' }).click();
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('TST 0002');
  });

  test('Factură Nouă sau un fișier XML deschis din listă întorc la editor', async ({ page }) => {
    await seeded(page);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#btnGenerateInvoice').click();
    await expect(page.locator('#invoiceForm')).toBeVisible();
    await expect(page.locator('#app-list')).toBeHidden();
  });

  test('lista se actualizează după „Salvează XML” în alt tab', async ({ page, context }) => {
    await seeded(page);
    const p2 = await context.newPage();
    await openWithFixture(p2);
    await setField(p2, 'invoiceNumber', 'TST 0009');
    await saveXml(p2);
    await expect(rows(page).filter({ hasText: 'TST 0009' })).toHaveCount(1);
  });

  test('factură salvată cu „Prețuri cu TVA inclus”: se deschide cu comutatorul pornit și prețurile tastate', async ({ page }) => {
    await newInvoiceFilled(page);
    await page.locator('#pricesInclVat').check();
    await fillLine(page, 0, { description: 'Cablu', quantity: '2,5', price: '19,99', vatRate: '21' });
    await addLine(page, { description: 'Cafea', quantity: '0,75', price: '33,33', vatRate: '11', discount: '5,00' });
    const prices = async () => [await page.locator('[name="price0"]').inputValue(), await page.locator('[name="price1"]').inputValue()];
    const typed = await prices();
    const { xml } = await saveXml(page);
    const number = await page.locator('[name="invoiceNumber"]').inputValue();
    await waitInvoices(page, 1);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await page.locator('#btnGenerateInvoice').click();
    await page.locator('#pricesInclVat').uncheck();

    await openList(page);
    await page.locator('#list-period').selectOption('all');
    await rows(page).filter({ hasText: number }).click();
    await expect(page.locator('#pricesInclVat')).toBeChecked();
    expect(await prices()).toEqual(typed);
    expect((await saveXml(page)).xml).toBe(xml);

    // înregistrare salvată înainte să se țină prețurile tastate: comutatorul pornește, prețurile se recalculează cu TVA
    await page.evaluate(() => new Promise<void>(res => {
      const r = indexedDB.open('efactura');
      r.onsuccess = () => {
        const t = r.result.transaction('invoices', 'readwrite'); const st = t.objectStore('invoices');
        st.getAll().onsuccess = (e: any) => { for (const x of e.target.result) { delete x.inclRaw; st.put(x); } };
        t.oncomplete = () => { r.result.close(); res(); };
      };
    }));
    await page.locator('#pricesInclVat').uncheck();
    await openList(page);
    page.once('dialog', d => d.accept()); // comutatorul oprit de mână = modificare nesalvată
    await rows(page).filter({ hasText: number }).click();
    await expect(page.locator('#pricesInclVat')).toBeChecked();
    expect(await prices()).toEqual(typed);
  });
});

// beta-64: pe telefon, cipul „Storno · RFT 20260001” împingea ⋯ în afara cardului (captura lui Marius, 17.12.2026)
test.describe('telefon 412: lista Facturi', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });

  test('⋯ rămâne în card și la rândul cu „Storno · număr lung”, „Cu erori”, „Fără XML”', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await openApp(page);
    await seedDb(page, [inv('RFT 20260001', '2026-03-10'), inv('RFT 20260002', '2026-03-11', undefined, '-24.82')]);
    await page.evaluate(async () => {
      const db = await import('/js/app/db.js');
      await db.tx(['invoices'], 'readwrite', async (s: any) => {
        for (const r of await db.req(s.invoices.getAll())) {
          if (r.number === 'RFT 20260002') await db.req(s.invoices.put({ ...r, billingRef: 'RFT 20260001', errors: 2, xmlGenerated: false }));
        }
      });
    });
    await openList(page);
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).filter({ hasText: 'RFT 20260002' }).locator('.list-chip.is-storno')).toHaveText('Storno · RFT 20260001');
    for (const r of await rows(page).all()) {
      const row = (await r.boundingBox())!;
      const more = (await r.locator('.list-more').boundingBox())!;
      expect(more.x + more.width, await r.innerText()).toBeLessThanOrEqual(row.x + row.width);
      expect(more.x).toBeGreaterThanOrEqual(row.x);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(412);
  });
});
