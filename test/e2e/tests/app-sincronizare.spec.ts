import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Browser, Page } from '@playwright/test';
import { localOnly, openApp, fx } from '../helpers/ui';
import { dbDump, seedDb, openSync, closeSync, downloadBackup, xmlWithNumber, waitInvoices } from '../helpers/appdb';

localOnly(test);

// Sincronizare (docs/plan-sincronizare.md): folderul ales pe calculator (simulat cu OPFS: „OneDrive”),
// două contexte = două dispozitive, iar „serviciul de sincronizare” = copierea fișierelor dintre ele (copy()).
// Telefon: fără showDirectoryPicker → Backup (Web Share / descărcare) și Restaurează.

const BASE = fs.readFileSync(fx('factura-baza.xml'), 'utf8'); // TST 0001, 297,50 RON
const PROFILE = { supplierName: 'FURNIZOR TEST SRL', supplierVAT: 'RO76543210' };

/** Folderul „OneDrive” din OPFS ține locul folderului ales; permisiunea o comandă sessionStorage.perm. */
function folderScript() {
  (window as any).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive', { create: true });
  const H = (window as any).FileSystemHandle.prototype;
  H.queryPermission = async () => sessionStorage.getItem('perm') || 'granted';
  H.requestPermission = async () => { sessionStorage.setItem('perm', 'granted'); return 'granted'; };
  const persist = navigator.storage.persist.bind(navigator.storage);
  navigator.storage.persist = async () => { (window as any).__persist = true; return persist(); };
}

async function device(browser: Browser, name: string, opts: { phone?: boolean } = {}) {
  const ctx = await browser.newContext(opts.phone ? { viewport: { width: 412, height: 915 } } : {});
  const page = await ctx.newPage();
  if (opts.phone) await page.addInitScript(() => { delete (window as any).showDirectoryPicker; });
  else await page.addInitScript(folderScript);
  page.on('dialog', d => (d.type() === 'prompt' ? d.accept(name) : d.accept()));
  await openApp(page);
  await page.evaluate(p => localStorage.setItem('efactura.profil.v1', JSON.stringify(p)), PROFILE);
  return page;
}

/** Fișierele din „OneDrive”, cu tot cu drum: { 'efactura-sync/RO…/pc-birou-ab12/2026….zip': base64 }. */
const readFolder = (page: Page) => page.evaluate(async () => {
  const out: Record<string, string> = {};
  const walk = async (d: any, pre: string) => {
    for await (const [n, h] of d.entries()) {
      if (h.kind === 'directory') await walk(h, pre + n + '/');
      else {
        // aplicația poate scrie / șterge chiar acum (fișierul temporar dispare): îl sărim
        const f = await h.getFile().catch(() => null);
        if (!f || !n.endsWith('.zip')) continue;
        const b = new Uint8Array(await f.arrayBuffer());
        let s = ''; for (const x of b) s += String.fromCharCode(x);
        out[pre + n] = btoa(s);
      }
    }
  };
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive', { create: true }), '');
  return out;
});

const writeFolder = (page: Page, files: Record<string, string>) => page.evaluate(async (files) => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive', { create: true });
  for (const [path, b64] of Object.entries(files)) {
    const parts = path.split('/');
    let d: any = root;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable();
    await w.write(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
    await w.close();
  }
}, files);

/** „OneDrive” copiază fișierele de pe `from` pe `to`. */
const copy = async (from: Page, to: Page) => writeFolder(to, await readFolder(from));

async function choose(page: Page) {
  await openSync(page);
  await expect(page.locator('#sync-title')).toHaveText('Nesincronizat');
  await page.locator('#btnSyncChoose').click();
  await expect(page.locator('#sync-title')).toHaveText('Sincronizat acum');
  await closeSync(page);
}

async function syncNow(page: Page) {
  await openSync(page);
  await page.locator('#btnSyncNow').click();
  await expect(page.locator('.toast-success', { hasText: 'Sincronizat.' }).last()).toBeVisible();
  await closeSync(page);
}

const invoices = async (page: Page) => (await dbDump(page)).invoices;

async function openList(page: Page) {
  await page.locator('#btnAppMenu').click();
  await page.locator('#app-menu-list').click();
  await page.locator('#list-period').selectOption('all');
}

/** Schimbă suma facturii din memorie (ca o editare + Salvează pe acel dispozitiv). */
const editPayable = (page: Page, payable: string) => page.evaluate(async (payable) => {
  const m = await import('/js/app/db.js' as any);
  await m.tx(['invoices'], 'readwrite', async (s: any) => {
    const [i] = await m.req(s.invoices.getAll());
    i.xml = i.xml.replace(/<cbc:PayableAmount([^>]*)>[^<]*</, `<cbc:PayableAmount$1>${payable}<`);
    i.totals = { ...i.totals, payable };
    i.updatedAt = new Date().toISOString();
    await m.req(s.invoices.put(i));
  });
}, payable);

test.describe('sincronizare: calculator, folderul ales', () => {
  test('Alege folderul → versiune în efactura-sync/RO<cui>/<dispozitiv>/; după o salvare încă una; ☰ „✓ acum”; memoria cerută protejată', async ({ browser }) => {
    const A = await device(browser, 'PC birou');
    expect(await A.evaluate(() => (window as any).__persist)).toBe(true);
    await seedDb(A, [BASE]);
    await openSync(A);
    await expect(A.locator('#sync-sub')).toHaveText('Un folder din OneDrive, Google Drive sau Dropbox.');
    // același fel de lucru în orice stare: butonul principal, Backup · Restaurează, legăturile mici
    await expect(A.locator('#sync-main .button')).toHaveText(['Alege folderul…', 'Backup', 'Restaurează']);
    await expect(A.locator('#sync-foot')).toHaveText('Versiuni');
    await closeSync(A);
    await choose(A);
    const files = Object.keys(await readFolder(A));
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^efactura-sync\/RO76543210\/pc-birou-[0-9a-f]{4}\/\d{8}-\d{6}\.zip$/);

    await openSync(A);
    await expect(A.locator('#sync-sub')).toHaveText('OneDrive › efactura-sync · 1 dispozitiv');
    await expect(A.locator('#sync-main .button')).toHaveText(['Sincronizează', 'Backup', 'Restaurează']);
    await expect(A.locator('#sync-foot')).toHaveText('Versiuni · Schimbă folderul · Dispozitiv: PC birou');
    await closeSync(A);
    await A.locator('#btnAppMenu').click();
    await expect(A.locator('#app-menu-sync .app-menu__hint')).toHaveText('✓ acum');
    await A.keyboard.press('Escape');

    // o modificare → versiune nouă scrisă singură, după câteva secunde
    await A.waitForTimeout(1100); // alt nume de fișier (secunda din nume)
    await editPayable(A, '100.00');
    await expect.poll(async () => Object.keys(await readFolder(A)).length, { timeout: 10000 }).toBe(2);
    await A.context().close();
  });

  test('două dispozitive: factura nouă, încasarea și ștergerea ajung pe celălalt, cu anunț', async ({ browser }) => {
    const A = await device(browser, 'PC birou');
    const B = await device(browser, 'Laptop');
    await seedDb(A, [BASE]);
    await choose(A);
    await choose(B);

    await copy(A, B);
    await syncNow(B);
    await expect(B.locator('.toast-success', { hasText: '1 factură adusă de pe PC birou' })).toBeVisible();
    const [ia] = await invoices(A);
    const [ib] = await waitInvoices(B, 1);
    expect(ib.id).toBe(ia.id);
    expect(ib.xml).toBe(ia.xml);

    // încasare pe Laptop → ajunge pe PC
    await B.evaluate(async (id) => {
      const m = await import('/js/app/db.js' as any);
      await m.tx(['payments'], 'readwrite', (s: any) => m.req(s.payments.put({ id: 'p1', invoiceId: id, date: '2026-03-20', amount: '100.00', method: '', doc: '', createdAt: new Date().toISOString() })));
    }, ib.id);
    await syncNow(B);
    await copy(B, A);
    await syncNow(A);
    await expect(A.locator('.toast-success', { hasText: '1 încasare' })).toBeVisible();
    expect((await dbDump(A)).payments.map((p: any) => p.id)).toEqual(['p1']);

    // ștearsă pe PC (din listă) → ștearsă și pe Laptop, cu încasarea ei; nu mai revine
    await openList(A);
    await A.locator('#list-body .list-row .list-more').first().click();
    await A.locator('#list-menu [data-act="del"]').click();
    await expect.poll(async () => (await invoices(A)).length).toBe(0);
    await syncNow(A);
    await copy(A, B);
    await syncNow(B);
    await expect(B.locator('.toast-success', { hasText: '1 ștearsă' })).toBeVisible();
    const db = await dbDump(B);
    expect(db.invoices).toHaveLength(0);
    expect(db.payments).toHaveLength(0);
    await copy(B, A);
    await syncNow(A);
    expect(await invoices(A)).toHaveLength(0);
    await A.context().close();
    await B.context().close();
  });

  test('schimbată pe ambele: cipul „Conflict”, ⋯ arată cele două variante; alegerea ajunge și pe celălalt', async ({ browser }) => {
    const A = await device(browser, 'PC birou');
    const B = await device(browser, 'Laptop');
    await seedDb(A, [BASE]);
    await choose(A);
    await choose(B);
    await copy(A, B);
    await syncNow(B);
    await waitInvoices(B, 1);

    await editPayable(A, '111.00');
    await editPayable(B, '222.00');
    await syncNow(B);
    await copy(B, A);
    await syncNow(A);
    await expect(A.locator('.toast-warning', { hasText: 'Schimbată și pe Laptop: TST 0001' })).toBeVisible();
    // nimic suprascris: varianta de aici rămâne până la alegere
    expect((await invoices(A))[0].totals.payable).toBe('111.00');

    await openList(A);
    const chip = A.locator('#list-body .list-chip.is-conflict');
    await expect(chip).toHaveText('Conflict');
    await chip.click();
    await expect(A.locator('#list-menu [data-act="keep"]')).toHaveText(/Păstrează varianta de aici\s*111,00/);
    await expect(A.locator('#list-menu [data-act="take"]')).toHaveText(/Ia varianta de pe Laptop\s*222,00/);
    await A.locator('#list-menu [data-act="take"]').click();
    await expect(chip).toHaveCount(0);
    const [ia] = await invoices(A);
    expect(ia.totals.payable).toBe('222.00');
    expect(ia.conflict).toBeUndefined();

    // pe Laptop: fără conflict, aceeași variantă; și înapoi pe PC, nimic nou
    await syncNow(A);
    await copy(A, B);
    await syncNow(B);
    await expect(B.locator('.toast-warning')).toHaveCount(0);
    const [ib] = await invoices(B);
    expect(ib.totals.payable).toBe('222.00');
    expect(ib.conflict).toBeUndefined();
    await copy(B, A);
    await syncNow(A);
    expect((await invoices(A))[0].conflict).toBeUndefined();
    await A.context().close();
    await B.context().close();
  });

  test('„Păstrează varianta de aici”: celălalt dispozitiv o primește fără conflict', async ({ browser }) => {
    const A = await device(browser, 'PC birou');
    const B = await device(browser, 'Laptop');
    await seedDb(A, [BASE]);
    await choose(A); await choose(B);
    await copy(A, B); await syncNow(B); await waitInvoices(B, 1);
    await editPayable(A, '111.00');
    await editPayable(B, '222.00');
    await syncNow(B); await copy(B, A); await syncNow(A);
    await openList(A);
    await A.locator('#list-body .list-chip.is-conflict').click();
    await A.locator('#list-menu [data-act="keep"]').click();
    await expect(A.locator('#list-body .list-chip.is-conflict')).toHaveCount(0);
    await syncNow(A); await copy(A, B); await syncNow(B);
    await expect(B.locator('.toast-warning')).toHaveCount(0);
    expect((await invoices(B))[0].totals.payable).toBe('111.00');
    await A.context().close();
    await B.context().close();
  });

  test('același număr, alte facturi pe două dispozitive: avertisment, cea de aici rămâne', async ({ browser }) => {
    const A = await device(browser, 'PC birou');
    const B = await device(browser, 'Laptop');
    await seedDb(A, [BASE]);
    await seedDb(B, [xmlWithNumber(BASE, 'TST 0001', '50.00')]);
    await choose(A); await choose(B);
    await copy(B, A);
    await syncNow(A);
    await expect(A.locator('.toast-warning', { hasText: 'Numărul TST 0001 există de două ori' })).toBeVisible();
    const inv = await invoices(A);
    expect(inv).toHaveLength(1);
    expect(inv[0].totals.payable).toBe('297.50');
    await A.context().close();
    await B.context().close();
  });

  test('și manual pe calculator (ca backup-ul de dinainte): Backup descarcă .zip-ul, Restaurează îl îmbină, cu sau fără folder', async ({ browser }) => {
    const A = await device(browser, 'PC birou');
    await seedDb(A, [BASE]);
    await openSync(A);
    const dl = A.waitForEvent('download');
    await A.locator('#btnSyncSend').click();
    const d = await dl;
    expect(d.suggestedFilename()).toMatch(/^efactura-sync-pc-birou-\d{8}-\d{6}\.zip$/);
    const buffer = fs.readFileSync((await d.path())!);
    await closeSync(A);
    await choose(A);
    await openSync(A);
    await expect(A.locator('#btnSyncSend')).toBeVisible();
    await closeSync(A);

    // alt calculator, cu folder ales: aduce copia din fișier, îmbinată
    const B = await device(browser, 'Laptop');
    await choose(B);
    await openSync(B);
    const [fc] = await Promise.all([B.waitForEvent('filechooser'), B.locator('#btnSyncBring').click()]);
    await fc.setFiles({ name: 'copie.zip', mimeType: 'application/zip', buffer });
    await expect(B.locator('.toast-success', { hasText: '1 factură adusă de pe PC birou' })).toBeVisible();
    expect((await invoices(B))[0].id).toBe((await invoices(A))[0].id);
    await A.context().close();
    await B.context().close();
  });

  test('se păstrează ultimele 30 de versiuni ale dispozitivului', async ({ browser }) => {
    const A = await device(browser, 'PC birou');
    await seedDb(A, [BASE]);
    await choose(A);
    const [own] = Object.keys(await readFolder(A));
    const dir = own.slice(0, own.lastIndexOf('/') + 1);
    const old: Record<string, string> = {};
    for (let i = 10; i < 42; i++) old[`${dir}20200101-0000${i}.zip`] = btoa('vechi');
    await writeFolder(A, old);
    await syncNow(A);
    const names = Object.keys(await readFolder(A)).sort();
    expect(names).toHaveLength(30);
    // cele noi (1 sau 2, după cum au căzut în aceeași secundă) + cele mai noi dintre cele vechi
    const recent = names.filter(n => !n.includes('20200101'));
    expect(recent.length).toBeGreaterThanOrEqual(1);
    expect(names[0]).toBe(`${dir}20200101-0000${42 - (30 - recent.length)}.zip`);
    await A.context().close();
  });

  test('permisiunea pierdută după repornire: „Apasă Sincronizează”, punct pe ☰; un clic o redă', async ({ browser }) => {
    const A = await device(browser, 'PC birou');
    await seedDb(A, [BASE]);
    await choose(A);
    await A.evaluate(() => sessionStorage.setItem('perm', 'prompt'));
    await A.reload();
    await expect(A.locator('#btnAppMenu')).toHaveClass(/has-dot/);
    await openSync(A);
    await expect(A.locator('#sync-title')).toHaveText('Apasă Sincronizează');
    await expect(A.locator('#sync-dot')).toHaveClass(/is-warn/);
    await A.locator('#btnSyncNow').click();
    await expect(A.locator('#sync-title')).toHaveText('Sincronizat acum');
    await expect(A.locator('#btnAppMenu')).not.toHaveClass(/has-dot/);
    await A.context().close();
  });
});

test.describe('sincronizare: reguli de îmbinare', () => {
  test('ștearsă pe celălalt, dar schimbată aici după → rămâne; clientul mai nou câștigă; produsul cu același nume nu se dublează', async ({ browser }) => {
    const A = await device(browser, 'PC birou');
    const [inv] = await seedDb(A, [BASE]);
    const d = await dbDump(A);
    const client = d.clients[0];
    const prod = d.products[0];
    const base = { device: { id: 'x', name: 'Laptop' }, supplier: { cui: '76543210' }, invoices: [], payments: [], settings: null };
    const merge = (b: any) => A.evaluate(b => (window as any).efacturaSync.mergeSync(b), { ...base, clients: [], products: [], tombstones: [], ...b });

    let r = await merge({ tombstones: [{ id: inv.id, store: 'invoices', at: '2000-01-01T00:00:00.000Z' }] });
    expect(r).toMatchObject({ kept: 1, deleted: 0 });
    expect(await invoices(A)).toHaveLength(1);
    r = await merge({ tombstones: [{ id: inv.id, store: 'invoices', at: '2999-01-01T00:00:00.000Z' }] });
    expect(r).toMatchObject({ deleted: 1 });
    expect(await invoices(A)).toHaveLength(0);
    // ștearsă: aceeași variantă venită iar nu revine
    r = await merge({ invoices: [inv] });
    expect(r.invoices).toBe(0);
    expect(await invoices(A)).toHaveLength(0);

    r = await merge({
      clients: [{ ...client, name: 'CLIENT NOU SRL', updatedAt: '2999-01-01T00:00:00.000Z' }],
      products: [{ ...prod, id: 'alt-id', updatedAt: '2999-01-01T00:00:00.000Z' }],
    });
    const after = await dbDump(A);
    expect(after.clients.find((c: any) => c.key === client.key).name).toBe('CLIENT NOU SRL');
    expect(after.products.filter((p: any) => p.name === prod.name)).toHaveLength(1);
    // copia altei firme nu se îmbină
    await expect(merge({ supplier: { cui: '12345674' } })).rejects.toThrow(/altei firme/);
    await A.context().close();
  });
});

test.describe('sincronizare: telefon (manual)', () => {
  test('Backup prin Web Share; Restaurează îmbină copia de pe calculator; Versiuni arată copiile locale', async ({ browser }) => {
    const P = await device(browser, 'Telefon', { phone: true });
    await P.evaluate(() => {
      (navigator as any).canShare = (d: any) => d.files?.[0]?.name.endsWith('.zip');
      (navigator as any).share = async (d: any) => { (window as any).__shared = d.files.map((f: any) => f.name); };
    });
    await seedDb(P, [BASE]);
    await openSync(P);
    await expect(P.locator('#sync-title')).toHaveText('Nesincronizat');
    await expect(P.locator('#sync-sub')).toHaveText('Pe telefon se face manual, din folderul efactura-sync.');
    await P.locator('#btnSyncSend').click();
    await expect(P.locator('#sync-title')).toHaveText(/^Ultima: azi \d\d:\d\d$/);
    expect(await P.evaluate(() => (window as any).__shared)).toEqual([expect.stringMatching(/^efactura-sync-telefon-\d{8}-\d{6}\.zip$/)]);
    await expect(P.locator('#sync-main .button')).toHaveText(['Backup', 'Restaurează']);
    await expect(P.locator('#sync-foot')).toHaveText('Versiuni · Dispozitiv: Telefon');

    // copia de pe calculator, cu încă o factură
    const A = await device(browser, 'PC birou');
    await A.evaluate(() => import('/js/app/db.js' as any).then(m => m.setMeta('deviceName', 'PC birou')));
    await seedDb(A, [xmlWithNumber(BASE, 'TST 0002', '50.00')]);
    const { buffer } = await downloadBackup(A);
    const [fc] = await Promise.all([P.waitForEvent('filechooser'), P.locator('#btnSyncBring').click()]);
    await fc.setFiles({ name: 'efactura-sync-pc-birou.zip', mimeType: 'application/zip', buffer });
    await expect(P.locator('.toast-success', { hasText: '1 factură adusă de pe PC birou' })).toBeVisible();
    expect((await invoices(P)).map((i: any) => i.number).sort()).toEqual(['TST 0001', 'TST 0002']);

    await P.locator('#btnSyncVersions').click();
    await expect(P.locator('#modal-sync-title')).toHaveText('Versiuni');
    await expect(P.locator('.sync-ver')).toHaveCount(2); // la Backup și înainte de Restaurează
    await expect(P.locator('.sync-ver').first()).toContainText('Telefon · 1 factură');
    await expect(P.locator('#sync-versions .sync-foot')).toContainText('Restaurează îmbină; nimic nu se șterge fără întrebare.');
    await P.context().close();
    await A.context().close();
  });

  test('fără Web Share pentru .zip: Backup descarcă fișierul', async ({ browser }) => {
    const P = await device(browser, 'Telefon', { phone: true });
    await P.evaluate(() => { (navigator as any).canShare = () => false; });
    await seedDb(P, [BASE]);
    await openSync(P);
    const dl = P.waitForEvent('download');
    await P.locator('#btnSyncSend').click();
    expect((await dl).suggestedFilename()).toMatch(/^efactura-sync-telefon-\d{8}-\d{6}\.zip$/);
    await expect(P.locator('.toast-success', { hasText: 'Backup descărcat' })).toBeVisible();
    await P.context().close();
  });
});
