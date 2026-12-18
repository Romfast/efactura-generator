import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Page } from '@playwright/test';
import { localOnly, openApp, openWithFixture, saveXml, setField, fx, makeZip } from '../helpers/ui';
import {
  dbDump, meta, waitInvoices, openBackupDialog, downloadBackup, pickBackup, restoreBackup, xmlWithNumber, makeBackupZip, seedDb, closeSync,
} from '../helpers/appdb';

localOnly(test);

// E1: backup .zip (backup.json + facturi/<aaaa-ll>/<număr>.xml) și restaurare („Adaugă la ce am” / „Înlocuiește tot”).

const BASE = fs.readFileSync(fx('factura-baza.xml'), 'utf8');
const PROFILE = { supplierName: 'FURNIZOR TEST SRL', supplierVAT: 'RO76543210' };

const setProfile = (page: Page, p: object | null) =>
  page.evaluate(p => { if (p) localStorage.setItem('efactura.profil.v1', JSON.stringify(p)); else localStorage.removeItem('efactura.profil.v1'); }, p);

async function zipEntries(buf: Buffer) {
  const JSZip = (await import('../../../js/vendor/jszip.mjs' as any)).default;
  const z = await JSZip.loadAsync(buf);
  const files: Record<string, string> = {};
  for (const f of Object.values<any>(z.files)) if (!f.dir) files[f.name] = await f.async('string');
  return files;
}

test.describe('backup și restaurare', () => {
  test('dus-întors: backup → browser gol → restaurare = aceleași date (facturi, xml, setări)', async ({ page, browser }) => {
    await openApp(page);
    await setProfile(page, PROFILE);
    await seedDb(page, [BASE, xmlWithNumber(BASE, 'TST 0002', '100.00')]);
    await page.evaluate(() => import('/js/catalog.js').then(m => m.catalogAdd({ name: 'Produs catalog', unit: 'EA', price: '10', vatType: 'S', vatRate: '21' })));
    const before = await dbDump(page);

    const { name, buffer } = await downloadBackup(page);
    expect(name).toMatch(/^efactura-backup-RO76543210-\d{4}-\d{2}-\d{2}\.zip$/);

    const files = await zipEntries(buffer);
    expect(Object.keys(files).sort()).toEqual(['CITESTE.txt', 'backup.json', 'facturi/2026-03/TST 0001.xml', 'facturi/2026-03/TST 0002.xml']);
    expect(files['facturi/2026-03/TST 0001.xml']).toBe(BASE);
    const j = JSON.parse(files['backup.json']);
    // E3: adresarul ia și clientul și cele 2 produse din facturi; v2: dispozitivul și ștergerile (sincronizare)
    expect(j).toMatchObject({ format: 'efactura-backup', version: 2, schema: 3, supplier: { cui: '76543210' }, counts: { invoices: 2, clients: 1, products: 3 }, tombstones: [] });
    expect(j.device.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(j.invoices[0].xml).toBeUndefined();

    // alt browser (context nou, gol)
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await openApp(p2);
    await openBackupDialog(p2);
    const rep = await restoreBackup(p2, buffer);
    expect(rep).toContain('Restaurare gata: adăugate 2 · identice 0');
    const after = await dbDump(p2);
    const strip = (d: any) => ({ invoices: d.invoices, products: d.products, clients: d.clients, payments: d.payments });
    expect(strip(after)).toEqual(strip(before));
    expect(await p2.evaluate(() => JSON.parse(localStorage.getItem('efactura.profil.v1')!))).toMatchObject(PROFILE);
    await ctx2.close();
  });

  test('Restaurează îmbină: lipsă → adăugate, identice → sărite, același număr diferit → păstrată cea de aici + raport', async ({ page }) => {
    await openApp(page);
    await setProfile(page, PROFILE);
    await seedDb(page, [BASE, xmlWithNumber(BASE, 'TST 0002', '100.00')]);
    const json = {
      format: 'efactura-backup', version: 1, schema: 2, supplier: { cui: '76543210' },
      invoices: [
        { number: 'TST 0001', file: 'facturi/a.xml' },
        { number: 'TST 0002', file: 'facturi/b.xml' },
        { number: 'TST 0003', file: 'facturi/c.xml' },
      ],
    };
    const zip = await makeBackupZip(json, {
      'facturi/a.xml': BASE,
      'facturi/b.xml': xmlWithNumber(BASE, 'TST 0002', '999.00'),
      'facturi/c.xml': xmlWithNumber(BASE, 'TST 0003'),
    });
    await openBackupDialog(page);
    const rep = await restoreBackup(page, zip);
    expect(rep).toContain('adăugate 1 · identice 1 · diferite, păstrate cele de aici: 1');
    await expect(page.locator('#sync-report .app-dialog__list')).toHaveText('TST 0002');
    const d = await dbDump(page);
    expect(d.invoices.map((i: any) => i.number).sort()).toEqual(['TST 0001', 'TST 0002', 'TST 0003']);
    expect(d.invoices.find((i: any) => i.number === 'TST 0002').totals.payable).toBe('100.00');
  });

  test('„Înlocuiește tot” (confirmat): întâi o versiune a datelor de acum în Versiuni, apoi pune copia', async ({ page }) => {
    await openApp(page);
    await seedDb(page, [BASE]);
    const zip = await makeZip({ 'x/one.xml': xmlWithNumber(BASE, 'TST 0009') });
    await openBackupDialog(page);
    // fără confirmare nu se înlocuiește nimic
    await pickBackup(page, zip);
    page.once('dialog', d => d.dismiss());
    await page.locator('#btnSyncReplace').click();
    expect((await dbDump(page)).invoices.map((i: any) => i.number).sort()).toEqual(['TST 0001', 'TST 0009']);
    const rep = await restoreBackup(page, zip, 'replace');
    expect(rep).toContain('Datele de dinainte sunt în Versiuni.');
    expect((await dbDump(page)).invoices.map((i: any) => i.number)).toEqual(['TST 0009']);
    // versiunea de dinainte: în listă, cu factura veche
    await closeSync(page);
    await openBackupDialog(page);
    await expect(page.locator('.sync-ver').first()).toContainText('2 facturi');
    const snaps = (await dbDump(page)).meta.filter((m: any) => m.k.startsWith('snap:'));
    expect(snaps).toHaveLength(1);
  });

  test('copia altei firme: nu se îmbină, doar „Înlocuiește tot”', async ({ page }) => {
    await openApp(page);
    await setProfile(page, PROFILE);
    await seedDb(page, [BASE]);
    const zip = await makeBackupZip(
      { format: 'efactura-backup', version: 1, schema: 2, supplier: { cui: '12345674' }, invoices: [{ number: 'ALT 1', file: 'f.xml' }] },
      { 'f.xml': xmlWithNumber(BASE, 'ALT 1') });
    await openBackupDialog(page);
    await pickBackup(page, zip);
    await expect(page.locator('#sync-report')).toContainText('Copia e a altei firme (CUI 12345674).');
    await expect(page.locator('#btnSyncReplace')).toBeVisible();
    expect((await dbDump(page)).invoices).toHaveLength(1);
  });

  test('backup dintr-o versiune mai nouă / fișier greșit: refuzat cu mesaj, nimic scris', async ({ page }) => {
    await openApp(page);
    await openBackupDialog(page);
    const newer = await makeBackupZip({ format: 'efactura-backup', version: 3, schema: 2, invoices: [] }, {});
    await pickBackup(page, newer);
    await expect(page.locator('#sync-report')).toHaveText('Backup făcut cu o versiune mai nouă a aplicației; actualizați pagina (Ctrl+F5) și încercați din nou.');
    await expect(page.locator('#btnSyncReplace')).toHaveCount(0);
    await pickBackup(page, await makeZip({ 'backup.json': '{"format":"altceva"}' }));
    await expect(page.locator('#sync-report')).toHaveText('Arhiva nu e un backup Editor eFactura.');
    await pickBackup(page, Buffer.from('nu e zip'));
    await expect(page.locator('#sync-report')).toHaveText('Fișierul nu e o arhivă .zip.');
    expect((await dbDump(page)).invoices).toHaveLength(0);
  });

  test('arhivă doar cu XML-uri (fără backup.json): facturile intră, fără stări', async ({ page }) => {
    await openApp(page);
    const invs = await seedDb(page, [BASE, xmlWithNumber(BASE, 'TST 0002')]);
    expect(invs.map((i: any) => i.number).sort()).toEqual(['TST 0001', 'TST 0002']);
    expect(invs[0]).toMatchObject({ origin: 'restore', anaf: { sent: false } });
    expect(invs.find((i: any) => i.number === 'TST 0001').xml).toBe(BASE);
  });

  test('backup-ul v1 din fixturi (format înghețat) se restaurează', async ({ page }) => {
    await openApp(page);
    await openBackupDialog(page);
    const rep = await restoreBackup(page, fs.readFileSync(fx('backup/backup-v1.zip')));
    expect(rep).toContain('Restaurare gata: adăugate 2');
    const d = await dbDump(page);
    expect(d.invoices.map((i: any) => i.number).sort()).toEqual(['TST 0001', 'TST 0002']);
    // E3: catalogul din backup rămâne; produsele din facturi se adaugă separat (fromInvoices)
    expect(d.products.filter((p: any) => !p.fromInvoices).map((p: any) => p.name)).toEqual(['Produs catalog']);
    expect(d.products.filter((p: any) => p.fromInvoices).map((p: any) => p.name).sort()).toEqual(['Produs Alfa', 'Produs Beta']);
  });

  test('backup-ul v2 din fixturi (format înghețat, cu dispozitiv și ștergeri) se restaurează', async ({ page }) => {
    await openApp(page);
    await openBackupDialog(page);
    const rep = await restoreBackup(page, fs.readFileSync(fx('backup/backup-v2.zip')));
    expect(rep).toContain('Restaurare gata: adăugate 2');
    const d = await dbDump(page);
    expect(d.invoices.map((i: any) => i.number).sort()).toEqual(['TST 0001', 'TST 0002']);
    const j = JSON.parse((await zipEntries(fs.readFileSync(fx('backup/backup-v2.zip'))))['backup.json']);
    expect(j).toMatchObject({ version: 2, device: { name: 'PC test' }, tombstones: [{ id: 'sters-1', store: 'invoices' }] });
  });
});

// Fixtura de format: generată de aplicație o singură dată (MAKE_FIXTURES=1), apoi înghețată în git.
// v1 e înghețată din beta-56; aplicația de azi scrie v2.
test('genereaza fixtures/backup/backup-v2.zip', async ({ page }) => {
  test.skip(!process.env.MAKE_FIXTURES, 'doar cu MAKE_FIXTURES=1');
  await openApp(page);
  await setProfile(page, PROFILE);
  await seedDb(page, [BASE, xmlWithNumber(BASE, 'TST 0002', '100.00')]);
  await page.evaluate(() => import('/js/catalog.js').then(m => m.catalogAdd({ name: 'Produs catalog', unit: 'EA', price: '10', vatType: 'S', vatRate: '21' })));
  await page.evaluate(() => import('/js/app/db.js').then(async m => {
    await m.setMeta('deviceName', 'PC test');
    await m.tx(['meta'], 'readwrite', s => m.tomb(s, 'invoices', 'sters-1', '2026-03-20T10:00:00.000Z'));
  }));
  const { buffer } = await downloadBackup(page);
  fs.mkdirSync(fx('backup'), { recursive: true });
  fs.writeFileSync(fx('backup/backup-v2.zip'), buffer);
});

test.describe('amintirea de sincronizare', () => {
  const T0 = new Date('2026-03-15T10:00:00+02:00');
  const DAY = 24 * 3600 * 1000;

  test('apare după 7 zile doar dacă sunt facturi noi; „Mai târziu” o amână o zi; Backup o oprește', async ({ page }) => {
    // fără folder (ca pe telefon): „Sincronizează” din bandă → Backup (descărcare, fără Web Share)
    await page.addInitScript(() => { delete (window as any).showDirectoryPicker; (navigator as any).canShare = undefined; });
    await page.clock.install({ time: T0 });
    await openWithFixture(page);
    await saveXml(page);
    await waitInvoices(page, 1);
    const bandEl = page.locator('.app-band[data-band="backup"]');
    await expect(bandEl).toHaveCount(0);

    await page.clock.setSystemTime(new Date(T0.getTime() + 6 * DAY));
    await page.reload();
    await expect(page.locator('#btnAppMenu')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(bandEl).toHaveCount(0);

    await page.clock.setSystemTime(new Date(T0.getTime() + 8 * DAY));
    await page.reload();
    await expect(bandEl).toContainText('Nesincronizat. 1 factură doar în acest browser.');
    await expect(page.locator('#btnAppMenu')).toHaveClass(/has-dot/);
    await page.locator('#btnBandLater').click();
    await expect(bandEl).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#btnAppMenu')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(bandEl).toHaveCount(0);

    await page.clock.setSystemTime(new Date(T0.getTime() + 9 * DAY + 3600 * 1000));
    await page.reload();
    await expect(bandEl).toBeVisible();
    await page.locator('#btnBandBackup').click();
    page.once('dialog', d => d.accept());
    const dl = page.waitForEvent('download');
    await page.locator('#btnSyncSend').click();
    expect((await dl).suggestedFilename()).toMatch(/^efactura-sync-telefon-\d{8}-\d{6}\.zip$|^efactura-sync-calculator-\d{8}-\d{6}\.zip$/);
    await expect(bandEl).toHaveCount(0);
    await expect(page.locator('#sync-title')).toHaveText(/^Ultima: azi \d\d:\d\d$/);
    await closeSync(page);
    await expect(page.locator('#btnAppMenu')).not.toHaveClass(/has-dot/);

    // 8 zile după backup, fără facturi noi: nimic
    await page.clock.setSystemTime(new Date(T0.getTime() + 18 * DAY));
    await page.reload();
    await expect(page.locator('#btnAppMenu')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(bandEl).toHaveCount(0);

    // o factură nouă → la 7 zile de la backup apare iar, cu „N facturi noi de atunci”
    await openWithFixture(page);
    await setField(page, 'invoiceNumber', 'TST 0002');
    await saveXml(page);
    await waitInvoices(page, 2);
    await page.reload();
    await expect(bandEl).toContainText('Ultima sincronizare: acum 8 zile. 1 factură nouă de atunci.');
    expect(meta(await dbDump(page), 'lastBackupInvoiceCount')).toBe(1);
  });
});
