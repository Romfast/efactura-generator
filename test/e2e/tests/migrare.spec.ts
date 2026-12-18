import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import { localOnly, openApp, openWithFixture, saveXml, setField, fx } from '../helpers/ui';
import { dbDump, meta, seedDbVersion, blankSameOrigin, seedDb, waitInvoices, xmlWithNumber } from '../helpers/appdb';

localOnly(test);

// E1: baza `efactura` trece de la v1 (doar catalogul, beta-55 și mai vechi) la v2 (facturi, clienți, încasări, meta).
// Regula: fiecare versiune nouă a bazei = fixtura fixtures/db/v<N>.json (generată de aplicație) + caz aici.

const V1 = {
  products: [
    { id: 'p-1', name: 'Servicii consultanta', unit: 'EA', price: '150', vatType: 'S', vatRate: '21', description: '', sellerItemID: 'SC1', cpvCode: '' },
    { id: 'p-2', name: 'Cablu UTP', unit: 'MTR', price: '2.5', vatType: 'S', vatRate: '21', description: '', sellerItemID: '', cpvCode: '' },
  ],
};
const V2 = () => JSON.parse(fs.readFileSync(fx('db/v2.json'), 'utf8'));
const BASE = fs.readFileSync(fx('factura-baza.xml'), 'utf8');

test('genereaza fixtures/db/v2.json', async ({ page }) => {
  test.skip(!process.env.MAKE_FIXTURES, 'doar cu MAKE_FIXTURES=1');
  await openApp(page);
  await seedDb(page, [BASE, xmlWithNumber(BASE, 'TST 0002', '100.00')]);
  await page.evaluate(() => import('/js/catalog.js').then(m => m.catalogAdd({ name: 'Produs catalog', unit: 'EA', price: '10', vatType: 'S', vatRate: '21' })));
  const d = await dbDump(page);
  delete d._version;
  d.meta = d.meta.filter((m: any) => m.k === 'schema');
  fs.mkdirSync(fx('db'), { recursive: true });
  fs.writeFileSync(fx('db/v2.json'), JSON.stringify(d, null, 1));
});

test.describe('migrarea bazei din browser', () => {
  test('v1 (doar catalog) → v2: produsele rămân, sertarele noi apar, catalogul merge', async ({ page }) => {
    await seedDbVersion(page, 1, V1);
    await openApp(page);
    await expect(page.locator('#btnAppMenu')).toBeVisible();
    await expect.poll(async () => (await dbDump(page))._version).toEqual([2]);
    const d = await dbDump(page);
    expect(d.products).toEqual(V1.products);
    expect(d.invoices).toEqual([]);
    expect(meta(d, 'schema')).toBe(2);
    // catalogul (cod vechi, prin openCatalog) vede produsele migrate
    const found = await page.evaluate(() => import('/js/catalog.js').then(m => m.catalogSearch('Serv')));
    expect(found.map((p: any) => p.name)).toEqual(['Servicii consultanta']);
    // și memoria merge pe baza migrată
    await openWithFixture(page);
    await saveXml(page);
    await waitInvoices(page, 1);
  });

  test('v2 (fixtura generată de aplicație) se deschide fără pierderi', async ({ page }) => {
    const v2 = V2();
    await seedDbVersion(page, 2, v2);
    await openApp(page);
    await expect(page.locator('#btnAppMenu')).toBeVisible();
    const d = await dbDump(page);
    for (const s of ['invoices', 'payments']) expect(d[s], s).toEqual(v2[s]);
    // E3: datele vechi rămân neschimbate; adresarul adaugă doar ce vine din facturi
    for (const s of ['products', 'clients']) expect(d[s], s).toEqual(expect.arrayContaining(v2[s]));
    expect(d.products.filter((p: any) => !v2.products.some((o: any) => o.id === p.id)).every((p: any) => p.fromInvoices)).toBe(true);
    const keys = new Set(d.invoices.map((i: any) => i.customerKey));
    expect(d.clients.every((c: any) => keys.has(c.key))).toBe(true);
    // cele 2 facturi sunt citite: ☰ arată că nu sunt încă sincronizate
    await page.locator('#btnAppMenu').click();
    await expect(page.locator('#app-menu-sync .app-menu__hint')).toHaveText('nesincronizat');
  });

  test('baza e de la o versiune mai nouă (v3): bandă, editorul merge, nimic scris', async ({ page }) => {
    await seedDbVersion(page, 3, V1);
    await openApp(page);
    await expect(page.locator('.app-band[data-band="db"]')).toContainText('Aplicația e mai veche decât datele din acest browser.');
    await openWithFixture(page);
    const { xml } = await saveXml(page);
    expect(xml).toContain('TST 0001');
    await expect(page.locator('.toast-error')).toContainText('nu a intrat în memorie');
    const d = await dbDump(page);
    expect(d._version).toEqual([3]);
    expect(d.invoices).toEqual([]);
    expect(d.products).toEqual(V1.products);
  });

  test('alt tab deschide o versiune nouă a bazei: tabul vechi se închide curat, cu bandă „Reîncarcă”', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('#btnAppMenu')).toBeVisible();
    const p2 = await page.context().newPage();
    await blankSameOrigin(p2);
    // tabul nou cere v3: tabul vechi trebuie să închidă baza, altfel cererea rămâne blocată
    const upgraded = await p2.evaluate(() => new Promise<number>((res, rej) => {
      const r = indexedDB.open('efactura', 3);
      r.onsuccess = () => { const v = r.result.version; r.result.close(); res(v); };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('blocat de tabul vechi'));
    }));
    expect(upgraded).toBe(3);
    await expect(page.locator('.app-band[data-band="version"]')).toContainText('Aplicația s-a actualizat în alt tab.');
    await expect(page.locator('#btnReloadVersion')).toBeVisible();
  });
});
