import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Page } from '@playwright/test';
import { localOnly, openApp, openWithFixture, loadXmlFile, saveXml, setField, fx, addLine } from '../helpers/ui';
import { dbDump, seedDb, waitInvoices, openBackupDialog, downloadBackup } from '../helpers/appdb';

localOnly(test);

// E3: adresarul de clienți și produse (docs/plan-e3-adresar.md, decis 17.12.2026).

const BASE = fs.readFileSync(fx('factura-baza.xml'), 'utf8');

/** Factura de bază cu alt număr / dată / client / preț pentru Produs Alfa. */
function inv(number: string, date: string, o: { name?: string; cui?: string; city?: string; alfa?: string } = {}) {
  let x = BASE.replace('<cbc:ID>TST 0001</cbc:ID>', `<cbc:ID>${number}</cbc:ID>`).replace('<cbc:IssueDate>2026-03-10</cbc:IssueDate>', `<cbc:IssueDate>${date}</cbc:IssueDate>`);
  if (o.name) x = x.replaceAll('CLIENT TEST SRL', o.name);
  if (o.cui) x = x.replace('RO12345674', o.cui);
  if (o.city) x = x.replace('<cbc:CityName>Cluj-Napoca</cbc:CityName>', `<cbc:CityName>${o.city}</cbc:CityName>`);
  if (o.alfa) x = x.replace('<cbc:PriceAmount currencyID="RON">100.00</cbc:PriceAmount>', `<cbc:PriceAmount currencyID="RON">${o.alfa}</cbc:PriceAmount>`);
  return x;
}
const GAMA = { name: 'GAMA COM SRL', cui: 'RO22222229', city: 'București' };

const clients = async (page: Page) => (await dbDump(page)).clients || [];
const products = async (page: Page) => (await dbDump(page)).products || [];
const crumb = (page: Page) => page.locator('#app-crumb');
const dropdown = (page: Page) => page.locator('.catalog-dropdown');
const items = (page: Page) => page.locator('.catalog-dropdown .catalog-dropdown-item');

async function menu(page: Page, id: 'clients' | 'products' | 'list') {
  await page.locator('#btnAppMenu').click();
  await page.locator(`#app-menu-${id}`).click();
}

async function newInvoice(page: Page) {
  await page.getByRole('button', { name: 'Factură Nouă' }).click();
  await expect(page.locator('[name="customerName"]')).toHaveValue('');
}

test.describe('clientul și produsele intră în adresar la salvare', () => {
  test('Salvează (și cu erori), Generează XML; re-salvarea nu dublează numărul de facturi', async ({ page }) => {
    await openWithFixture(page);
    await setField(page, 'supplierName', ''); // o eroare: Salvează merge oricum
    await page.locator('#btnSave').click();
    await waitInvoices(page, 1);
    await expect.poll(async () => (await clients(page)).length).toBe(1);
    const [c] = await clients(page);
    expect(c).toMatchObject({
      key: '12345674', name: 'CLIENT TEST SRL', vat: 'RO12345674', companyId: 'J12/2/2021', address: 'Str. Client 2',
      city: 'Cluj-Napoca', countrySubentity: 'RO-CJ', country: 'RO', phone: '0700000002', count: 1, firstSeen: '2026-03-10', lastInvoice: 'TST 0001',
    });
    const p = await products(page);
    expect(p.map(x => [x.name, x.sellerItemID, x.price, x.useCount, x.fromInvoices]).sort()).toEqual([
      ['Produs Alfa', 'ALFA-01', '', 1, true],
      ['Produs Beta', '', '', 1, true],
    ]);

    // a doua salvare a aceleiași facturi: tot 1
    await setField(page, 'supplierName', 'Furnizor Test SRL');
    await setField(page, 'invoiceNote', 'a doua oara');
    await saveXml(page);
    await expect.poll(async () => (await dbDump(page)).invoices[0].xmlGenerated).toBe(true);
    expect((await clients(page))[0].count).toBe(1);
    expect((await products(page)).map(x => x.useCount)).toEqual([1, 1]);

    // altă factură către același client: 2; numele se actualizează la ultima salvare
    await page.evaluate(() => (window as any).generateNewInvoice({ keep: true })); // Duplică / recurente
    await setField(page, 'customerName', 'CLIENT TEST SRL NOU');
    await saveXml(page);
    await waitInvoices(page, 2);
    await expect.poll(async () => (await clients(page))[0]?.count).toBe(2);
    expect((await clients(page))[0].name).toBe('CLIENT TEST SRL NOU');
    expect((await products(page)).map(x => x.useCount)).toEqual([2, 2]);
  });

  test('facturile de dinainte de E3 intră în adresar o singură dată, la prima pornire', async ({ page }) => {
    await openApp(page);
    // factură scrisă direct în memorie, fără adresar, ca înainte de E3
    await page.evaluate(async (xml) => {
      const db = await import('/js/app/db.js');
      const rec = db.newInvoiceRecord(db.invoiceFromXml(xml), 'editor');
      await db.tx(['invoices', 'meta'], 'readwrite', async (s: any) => { await db.req(s.invoices.put(rec)); await db.req(s.meta.delete('e3Backfill')); });
    }, inv('TST 0007', '2026-03-01', GAMA));
    expect(await clients(page)).toEqual([]);
    await page.reload();
    await expect.poll(async () => (await clients(page)).map(c => [c.key, c.name, c.count])).toEqual([['22222229', 'GAMA COM SRL', 1]]);
    expect((await products(page)).length).toBe(2);
    // o singură dată: clientul șters nu reapare la următoarea pornire
    await page.evaluate(async () => {
      const db = await import('/js/app/db.js');
      await db.tx(['clients'], 'readwrite', (s: any) => db.req(s.clients.clear()));
    });
    await page.reload();
    await page.waitForTimeout(500);
    expect(await clients(page)).toEqual([]);
  });

  test('backup-ul are clienții și produsele; restaurarea „Înlocuiește tot” le aduce înapoi', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('#btnSave').click();
    await expect.poll(async () => (await clients(page)).length).toBe(1);
    await openBackupDialog(page);
    const { buffer } = await downloadBackup(page);
    const JSZip = (await import('../../../js/vendor/jszip.mjs' as any)).default;
    const j = JSON.parse(await (await JSZip.loadAsync(buffer)).file('backup.json').async('string'));
    expect(j.clients.map((c: any) => c.name)).toEqual(['CLIENT TEST SRL']);
    expect(j.products.map((p: any) => p.name).sort()).toEqual(['Produs Alfa', 'Produs Beta']);
  });
});

test.describe('sugestii client', () => {
  async function seeded(page: Page) {
    await openApp(page);
    await seedDb(page, [inv('TST 0001', '2026-03-10'), inv('TST 0002', '2026-03-11'), inv('TST 0003', '2026-03-12', GAMA)]);
    await expect.poll(async () => (await clients(page)).length).toBe(2);
    await newInvoice(page);
  }

  test('după nume: nume, CUI, localitate, număr de facturi; ↓ + Enter completează tot clientul', async ({ page }) => {
    await seeded(page);
    const name = page.locator('[name="customerName"]');
    await name.pressSequentially('cl');
    await expect(items(page)).toHaveCount(1);
    await expect(items(page).first()).toContainText('CLIENT TEST SRL');
    await expect(items(page).first().locator('.catalog-item-meta')).toHaveText('RO12345674 · Cluj-Napoca');
    await expect(items(page).first().locator('.catalog-item-price')).toHaveText('2 facturi');
    await page.keyboard.press('ArrowDown');
    await expect(items(page).first()).toHaveClass(/is-highlighted/);
    await page.keyboard.press('Enter');
    await expect(dropdown(page)).toHaveCount(0);
    for (const [f, v] of Object.entries({ Name: 'CLIENT TEST SRL', VAT: 'RO12345674', CompanyId: 'J12/2/2021', Address: 'Str. Client 2', CountrySubentity: 'RO-CJ', City: 'Cluj-Napoca', Country: 'RO', Phone: '0700000002' })) {
      await expect(page.locator(`[name="customer${f}"]`), f).toHaveValue(v);
    }
    // Esc închide fără să aleagă
    await setField(page, 'customerName', '');
    await name.pressSequentially('ga');
    await expect(items(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(dropdown(page)).toHaveCount(0);
    await expect(page.locator('[name="customerVAT"]')).toHaveValue('RO12345674');
  });

  test('după CUI (cifrele, fără „RO”); clic completează', async ({ page }) => {
    await seeded(page);
    await page.locator('[name="customerVAT"]').pressSequentially('2222');
    await expect(items(page)).toHaveCount(1);
    await expect(items(page).first().locator('.catalog-item-name')).toHaveText('GAMA COM SRL');
    await items(page).first().dispatchEvent('mousedown');
    await expect(page.locator('[name="customerName"]')).toHaveValue('GAMA COM SRL');
    await expect(page.locator('[name="customerVAT"]')).toHaveValue('RO22222229');
    // „RO12” găsește tot după cifre
    await setField(page, 'customerVAT', '');
    await page.locator('[name="customerVAT"]').pressSequentially('RO12');
    await expect(items(page).first().locator('.catalog-item-name')).toHaveText('CLIENT TEST SRL');
  });
});

test.describe('produse: prețul propus', () => {
  // Alfa: 90 la CLIENT TEST (10.03), 95 la GAMA (12.03). Beta: 50 (fără preț de catalog).
  async function seeded(page: Page) {
    await openApp(page);
    await seedDb(page, [inv('TST 0001', '2026-03-10', { alfa: '90.00' }), inv('TST 0002', '2026-03-12', { ...GAMA, alfa: '95.00' })]);
    await expect.poll(async () => (await products(page)).length).toBe(2);
    await newInvoice(page);
  }
  async function suggest(page: Page, text: string) {
    const d = page.locator('[name="description0"]');
    await d.click();
    await d.pressSequentially(text);
    await expect(items(page)).toHaveCount(1);
    return items(page).first();
  }

  test('ultimul preț la acest client', async ({ page }) => {
    await seeded(page);
    await setField(page, 'customerVAT', 'RO12345674');
    const it = await suggest(page, 'Produs A');
    await expect(it.locator('.catalog-item-price')).toHaveText('90,00ultimul la CLIENT TEST SRL');
    await expect(it.locator('.catalog-item-meta')).toHaveText('Bucată · TVA 21% · folosit de 2 ori');
    await it.dispatchEvent('mousedown');
    await expect(page.locator('[name="price0"]')).toHaveValue('90,00');
    await expect(page.locator('[name="description0"]')).toHaveValue('Produs Alfa');
  });

  test('altfel prețul din catalog', async ({ page }) => {
    await seeded(page);
    await page.evaluate(async () => {
      const db = await import('/js/app/db.js');
      await db.tx(['products'], 'readwrite', async (s: any) => {
        const all = await db.req(s.products.getAll());
        const a = all.find((p: any) => p.name === 'Produs Alfa');
        await db.req(s.products.put({ ...a, price: '80' }));
      });
    });
    await setField(page, 'customerName', 'CLIENT NOU SRL');
    const it = await suggest(page, 'Produs A');
    await expect(it.locator('.catalog-item-price')).toHaveText('80,00catalog');
    await it.dispatchEvent('mousedown');
    await expect(page.locator('[name="price0"]')).toHaveValue('80,00');
  });

  test('altfel ultimul preț folosit (la oricine)', async ({ page }) => {
    await seeded(page);
    await setField(page, 'customerName', 'CLIENT NOU SRL');
    const it = await suggest(page, 'Produs A');
    await expect(it.locator('.catalog-item-price')).toHaveText('95,00ultimul preț');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.locator('[name="price0"]')).toHaveValue('95,00');
  });
});

test.describe('pagina Clienți și fișa clientului', () => {
  async function seeded(page: Page) {
    await openApp(page);
    await seedDb(page, [inv('TST 0002', '2026-03-11', { alfa: '110.00' }), inv('TST 0003', '2026-03-12', GAMA)]);
    await loadXmlFile(page, fx('factura-baza.xml'));
    await page.locator('#btnSave').click(); // editorul: TST 0001 salvată
    await waitInvoices(page, 3);
    await expect.poll(async () => (await clients(page)).length).toBe(2);
  }

  test('tabel, căutare, fișa cu facturile, editare, „Factură nouă pentru client”, deschiderea unei facturi', async ({ page }) => {
    await seeded(page);
    await menu(page, 'clients');
    await expect(page.locator('#app-clients')).toBeVisible();
    await expect(page.locator('#invoiceForm')).toBeHidden();
    await expect(page.locator('#cli-sum')).toHaveText('2 clienți');
    const row = page.locator('.cli-row', { hasText: 'CLIENT TEST SRL' });
    await expect(row.locator('td')).toHaveText(['CLIENT TEST SRL', 'RO12345674', 'Cluj-Napoca', '2 facturi', '595,00', 'TST 0002 · 11.03.2026']);
    await page.locator('#cli-q').fill('bucur');
    await expect(page.locator('.cli-row')).toHaveCount(1);
    await expect(page.locator('.cli-row .cli-name')).toHaveText('GAMA COM SRL');
    await page.locator('#cli-q').fill('1234');
    await expect(page.locator('.cli-row .cli-name')).toHaveText('CLIENT TEST SRL');

    await page.locator('.cli-row').click();
    await expect(page.locator('#app-client')).toBeVisible();
    await expect(page.locator('#cli-card-title')).toHaveText('CLIENT TEST SRL');
    await expect(page.locator('#cli-card-since')).toHaveText('din 10.03.2026');
    await expect(page.locator('#cli-inv-sum')).toContainText('2 facturi · total 595,00 RON');
    await expect(page.locator('#cli-inv-body .list-num')).toHaveText(['TST 0002', 'TST 0001']);

    // editare: doar adresarul se schimbă, factura emisă rămâne
    await page.locator('#cli-f-Address').fill('Str. Noua 9');
    await page.locator('#btnClientSave').click();
    await expect.poll(async () => (await clients(page)).find(c => c.key === '12345674')?.address).toBe('Str. Noua 9');
    expect((await dbDump(page)).invoices.find((i: any) => i.number === 'TST 0001').xml).toContain('Str. Client 2');

    // Factură nouă pentru client: editor, clientul completat (cu adresa nouă), număr nou
    await page.locator('#btnClientInvoice').click();
    await expect(page.locator('#invoiceForm')).toBeVisible();
    await expect(page.locator('[name="customerName"]')).toHaveValue('CLIENT TEST SRL');
    await expect(page.locator('[name="customerAddress"]')).toHaveValue('Str. Noua 9');
    await expect(page.locator('[name="customerVAT"]')).toHaveValue('RO12345674');
    await expect(page.locator('[name="invoiceNumber"]')).not.toHaveValue('TST 0001');
    // calea din editor pornește din pagina de unde s-a venit (fișa clientului)
    await expect(crumb(page)).toHaveText(`Clienți›CLIENT TEST SRL›${await page.locator('[name="invoiceNumber"]').inputValue()}`); // beta-92: numărul din formular

    // clic pe o factură din fișă o deschide în editor
    page.once('dialog', d => d.accept()); // factura nouă are modificări nesalvate
    await menu(page, 'clients');
    await page.locator('.cli-row', { hasText: 'CLIENT TEST SRL' }).click();
    await page.locator('#cli-inv-body .cli-inv-row', { hasText: 'TST 0002' }).click();
    await expect(page.locator('#invoiceForm')).toBeVisible();
    await expect(page.locator('[name="invoiceNumber"]')).toHaveValue('TST 0002');
    await expect(crumb(page)).toHaveText('Clienți›CLIENT TEST SRL›TST 0002');
    // linkul cu numele clientului redeschide fișa
    await crumb(page).getByRole('link', { name: 'CLIENT TEST SRL' }).click();
    await expect(page.locator('#cli-card-title')).toHaveText('CLIENT TEST SRL');
  });

  test('fișa: Țară și Județ sunt liste ca în editor; Județ doar pentru România', async ({ page }) => {
    await seeded(page);
    await menu(page, 'clients');
    await page.locator('.cli-row', { hasText: 'CLIENT TEST SRL' }).click();
    const county = page.locator('#cli-f-CountrySubentity');
    await expect(county).toHaveJSProperty('tagName', 'SELECT');
    await expect(county).toHaveValue('RO-CJ');
    await expect(county.locator('option:checked')).toHaveText('Cluj (CJ)');
    await county.selectOption('RO-SB');
    await page.locator('#btnClientSave').click();
    await expect.poll(async () => (await clients(page)).find(c => c.key === '12345674')?.countrySubentity).toBe('RO-SB');
    // țară străină: Județ dispare și nu se salvează
    const country = page.locator('#cli-f-Country');
    await expect(country).toHaveJSProperty('tagName', 'SELECT');
    await country.selectOption('DE');
    await expect(county).toBeHidden();
    await page.locator('#btnClientSave').click();
    await expect.poll(async () => (await clients(page)).find(c => c.key === '12345674')?.country).toBe('DE');
    expect((await clients(page)).find(c => c.key === '12345674').countrySubentity).toBe('');
  });

  test('„Client nou” deschide fișa goală; Salvează îl pune în listă', async ({ page }) => {
    await openApp(page);
    await menu(page, 'clients');
    await expect(page.locator('#cli-empty')).toBeVisible();
    await page.locator('#btnClientNew').click();
    await expect(page.locator('#cli-card-title')).toHaveText('Client nou');
    await expect(page.locator('#cli-f-Name')).toHaveValue('');
    await expect(page.locator('#btnClientInvoice')).toBeHidden();
    await page.locator('#cli-f-Name').fill('Clinica Vet Ana PFA');
    await page.locator('#cli-f-City').fill('Sibiu');
    await page.locator('#btnClientSave').click();
    await expect(page.locator('#cli-card-title')).toHaveText('Clinica Vet Ana PFA');
    expect((await clients(page)).map(c => [c.key, c.count])).toEqual([['pf:clinica vet ana pfa', 0]]);
    await crumb(page).getByRole('link', { name: 'Clienți' }).click();
    await expect(page.locator('.cli-row .cli-name')).toHaveText(['Clinica Vet Ana PFA']);
  });
});

test.describe('pagina Produse', () => {
  test('lista: catalog + din facturi; fișa: date, ultimul preț la fiecare client, prețul de catalog', async ({ page }) => {
    await openApp(page);
    await page.evaluate(async () => {
      const m = await import('/js/catalog.js');
      await m.catalogAdd({ name: 'Abonament lunar', unit: 'MON', price: '250', vatType: 'S', vatRate: '21' });
    });
    // Alfa: 90 și apoi 80 la CLIENT TEST, 95 la GAMA → la fiecare client doar ultimul
    await seedDb(page, [inv('TST 0001', '2026-03-10', { alfa: '90.00' }), inv('TST 0002', '2026-03-12', { ...GAMA, alfa: '95.00' }), inv('TST 0003', '2026-03-14', { alfa: '80.00' })]);
    await menu(page, 'products');
    await expect(page.locator('#app-products')).toBeVisible();
    await expect(page.locator('#prod-sum')).toHaveText('3 produse');
    const alfa = page.locator('.prod-row', { hasText: 'Produs Alfa' });
    const shown = (r: any) => r.locator('td').evaluateAll((tds: HTMLElement[]) => tds.map(t => t.innerText.trim()));
    await expect.poll(() => shown(alfa)).toEqual(['Produs Alfa', 'Bucată', '21%', '—', '80,00', '3']);
    expect(await shown(page.locator('.prod-row', { hasText: 'Abonament lunar' }))).toEqual(['Abonament lunar', 'Lună', '21%', '250,00', '—', '0']);
    await page.locator('#prod-q').fill('abon');
    await expect(page.locator('.prod-row')).toHaveCount(1);
    await page.locator('#prod-q').fill('');

    await alfa.click();
    await expect(page.locator('#app-product')).toBeVisible();
    await expect(page.locator('#app-products')).toBeHidden();
    await expect(crumb(page)).toHaveText(`Produse›Produs Alfa← ${await page.locator('[name="invoiceNumber"]').inputValue()}`); // beta-92: numărul din formular
    await expect(page.locator('#prod-card-title')).toHaveText('Produs Alfa');
    await expect(page.locator('#prod-f-unit')).toHaveValue('H87');
    await expect(page.locator('#prod-f-vat')).toHaveValue('21');
    await expect(page.locator('#prod-f-price')).toHaveValue('');
    await expect(page.locator('#prod-prices-sum')).toHaveText('Ultimul preț la fiecare client');
    await expect(page.locator('#prod-prices-body tr')).toHaveText(['CLIENT TEST SRL 80,00 14.03.2026 · TST 0003', 'GAMA COM SRL 95,00 12.03.2026 · TST 0002']);
    // denumirea leagă produsul fără cod de facturi: nu se schimbă
    await expect(page.locator('#prod-f-name')).toHaveJSProperty('readOnly', false); // Alfa are cod (ALFA-01)
    await page.locator('#prod-f-price').fill('99,5');
    await page.locator('#btnProductSave').click();
    await expect.poll(async () => (await products(page)).find(p => p.name === 'Produs Alfa')?.price).toBe('99.5');
    await expect(page.locator('#prod-f-price')).toHaveValue('99,50');
    await crumb(page).getByRole('link', { name: 'Produse' }).click();
    await expect(alfa.locator('.prod-cat')).toContainText('99,50');
    await page.locator('.prod-row', { hasText: 'Produs Beta' }).click();
    await expect(page.locator('#prod-f-name')).toHaveJSProperty('readOnly', true);
  });

  test('„Produs nou” deschide fișa goală și salvează în catalog (aceeași structură ca „Salvează în catalog”)', async ({ page }) => {
    await openApp(page);
    await menu(page, 'products');
    await page.locator('#btnProductNew').click();
    await expect(page.locator('#prod-card-title')).toHaveText('Produs nou');
    await expect(page.locator('#prod-prices')).toBeHidden();
    await page.locator('#prod-f-name').fill('Consultanta');
    await page.locator('#prod-f-unit').selectOption('KGM');
    await page.locator('#prod-f-price').fill('150');
    await page.locator('#btnProductSave').click();
    await expect(page.locator('#prod-card-title')).toHaveText('Consultanta');
    const [p] = await products(page);
    expect(p).toMatchObject({ name: 'Consultanta', unit: 'KGM', price: '150', vatType: 'S', vatRate: '21' });
    // apare la Denumire, cu prețul din catalog
    await page.locator('#btnAppMenu').click();
    await page.locator('#app-menu-invoice').click();
    await addLine(page);
    const d = page.locator('.line-item').last().locator('[name^="description"]');
    await d.pressSequentially('Cons');
    await expect(items(page).first().locator('.catalog-item-price')).toHaveText('150,00catalog');
  });
});

test.describe('breadcrumb pe fiecare pagină', () => {
  test('Clienți, fișa, Produse: iconița paginii, „›”, și butonul „← TST 0001” în dreapta, înapoi la factura din editor', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('#btnSave').click();
    await expect.poll(async () => (await clients(page)).length).toBe(1);
    await setField(page, 'invoiceNote', 'nesalvat');

    await menu(page, 'clients');
    await expect(crumb(page)).toHaveText('Clienți← TST 0001');
    await expect(crumb(page).locator('[aria-current="page"]')).toHaveText('Clienți');
    await expect(page.locator('#app-menu-clients')).toHaveAttribute('aria-current', 'page');
    await page.locator('.cli-row').click();
    await expect(crumb(page)).toHaveText('Clienți›CLIENT TEST SRL← TST 0001');
    await expect(crumb(page).locator('[aria-current="page"]')).toHaveText('CLIENT TEST SRL');
    await crumb(page).getByRole('link', { name: 'Clienți' }).click();
    await expect(page.locator('#app-clients')).toBeVisible();
    await expect(page.locator('#app-client')).toBeHidden();

    await menu(page, 'products');
    await expect(crumb(page)).toHaveText('Produse← TST 0001');
    // fiecare pagină are iconița ei; înapoi la factură e la capătul din dreapta al barei
    await expect(crumb(page).locator('[aria-current="page"] svg')).toHaveCount(1);
    const bar = (await crumb(page).boundingBox())!;
    const back = (await crumb(page).getByRole('link', { name: '← TST 0001' }).boundingBox())!;
    expect(bar.x + bar.width - (back.x + back.width)).toBeLessThan(12);
    await expect(page.locator('#app-clients')).toBeHidden();
    await crumb(page).getByRole('link', { name: '← TST 0001' }).click();
    await expect(page.locator('#invoiceForm')).toBeVisible();
    await expect(page.locator('#app-products')).toBeHidden();
    await expect(page.locator('[name="invoiceNote"]')).toHaveValue('nesalvat');
    // calea din editor pornește din pagina de unde s-a venit
    await expect(crumb(page)).toHaveText('Produse›TST 0001');
  });
});

test.describe('telefon 412: sugestia de produs încape în ecran', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });

  test('client cu nume lung: lista nu iese din ecran, denumirea și nota se văd', async ({ page }) => {
    const LUNG = 'ASOCIATIA ORGANIZATIA NATIONALA CERCETASII ROMANIEI - FILIALA TEST';
    await openApp(page);
    await seedDb(page, [inv('TST 0001', '2026-03-10', { name: LUNG, alfa: '90.00' })]);
    await expect.poll(async () => (await products(page)).length).toBe(2);
    await newInvoice(page);
    await page.locator('[data-m-goto="3"]').tap();
    await setField(page, 'customerVAT', 'RO12345674');
    await page.locator('[data-m-goto="4"]').tap();
    const d = page.locator('[name="description0"]');
    await d.click();
    await d.pressSequentially('Produs A');
    const it = items(page).first();
    await expect(it).toBeVisible();
    const vw = 412;
    const box = (await dropdown(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
    // denumirea întreagă (nu tăiată) și prețul în listă
    const name = it.locator('.catalog-item-name');
    await expect(name).toHaveText('Produs Alfa');
    expect(await name.evaluate((e: HTMLElement) => e.scrollWidth <= e.clientWidth && e.clientWidth > 60)).toBe(true);
    const pr = (await it.locator('.catalog-item-price').boundingBox())!;
    expect(pr.x + pr.width).toBeLessThanOrEqual(box.x + box.width);
  });
});
