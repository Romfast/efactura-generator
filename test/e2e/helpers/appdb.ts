import { Page, expect } from '@playwright/test';
import * as fs from 'fs';
import { makeZip } from './ui';

// Baza din browser (IndexedDB `efactura`) a aplicatiei (js/app/). Fiecare context Playwright porneste cu baza goala.

export type Dump = Record<string, any[]>;

/** Toate sertarele bazei, citite direct (fara codul aplicatiei). */
export async function dbDump(page: Page): Promise<Dump> {
  return page.evaluate(() => new Promise<Record<string, any[]>>((res, rej) => {
    const r = indexedDB.open('efactura');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const db = r.result;
      const names = [...db.objectStoreNames];
      const out: Record<string, any[]> = { _version: [db.version] as any };
      if (!names.length) { db.close(); return res(out); }
      const t = db.transaction(names, 'readonly');
      names.forEach(n => { const q = t.objectStore(n).getAll(); q.onsuccess = () => { out[n] = q.result; }; });
      t.oncomplete = () => { db.close(); res(out); };
      t.onerror = () => rej(t.error);
    };
  }));
}

export const meta = (d: Dump, k: string) => (d.meta || []).find((m: any) => m.k === k)?.v;

/** Asteapta pana cand baza are `n` facturi; le intoarce. */
export async function waitInvoices(page: Page, n: number) {
  let d: Dump = {};
  await expect.poll(async () => (d = await dbDump(page)).invoices?.length ?? 0, { timeout: 8000 }).toBe(n);
  return d.invoices;
}

/** Asteapta pana cand ciorna exista (sau nu, cu present=false). */
export async function waitDraft(page: Page, present = true) {
  await expect.poll(async () => !!meta(await dbDump(page), 'draft'), { timeout: 8000 }).toBe(present);
}

/** Deschide fereastra Backup din meniul ☰. */
export async function openBackupDialog(page: Page) {
  await page.locator('#btnAppMenu').click();
  await page.locator('#app-menu-backup').click();
  await expect(page.locator('#modal-backup')).toHaveClass(/is-open/);
}

/** Salveaza backup-ul din fereastra; intoarce {name, buffer}. */
export async function downloadBackup(page: Page) {
  const dl = page.waitForEvent('download');
  await page.locator('#btnBackupSave').click();
  const d = await dl;
  return { name: d.suggestedFilename(), buffer: fs.readFileSync((await d.path())!) };
}

/** Alege un .zip in fereastra Backup (deja deschisa) si asteapta previzualizarea sau mesajul de eroare. */
export async function pickBackup(page: Page, buffer: Buffer, name = 'backup.zip') {
  await page.locator('#backup-file').setInputFiles({ name, mimeType: 'application/zip', buffer });
  await expect(page.locator('#backup-restore:not([hidden]), #backup-report:not([hidden])').first()).toBeVisible();
}

/** Restaureaza (mod 'merge' implicit) si intoarce textul raportului. */
export async function restoreBackup(page: Page, buffer: Buffer, mode: 'merge' | 'replace' = 'merge') {
  await pickBackup(page, buffer);
  await page.locator(`[name="backup-mode"][value="${mode}"]`).check();
  await page.locator('#btnRestore').click();
  await expect(page.locator('#backup-report')).toBeVisible();
  return (await page.locator('#backup-report').textContent()) || '';
}

/** Un XML de test cu alt numar (si optional alt total), pornind de la o fixtura. */
export function xmlWithNumber(xml: string, number: string, payable?: string) {
  let x = xml.replace(/<cbc:ID>TST 0001<\/cbc:ID>/, `<cbc:ID>${number}</cbc:ID>`);
  if (payable) x = x.replace(/<cbc:PayableAmount([^>]*)>[^<]*</, `<cbc:PayableAmount$1>${payable}<`);
  return x;
}

/** backup.json minimal + XML-urile; pentru cazurile scrise de mana (format nou, alta firma). */
export async function makeBackupZip(json: any, xmls: Record<string, string>) {
  return makeZip({ 'backup.json': JSON.stringify(json), ...xmls });
}

/**
 * Datele de pornire printr-un backup .zip restaurat ("Adauga la ce am"): testeaza si restaurarea.
 * `invoices`: XML-uri; aplicatia trebuie sa fie deschisa.
 */
export async function seedDb(page: Page, invoices: string[]) {
  const files: Record<string, string> = {};
  invoices.forEach((x, i) => { files[`facturi/${i}.xml`] = x; });
  await openBackupDialog(page);
  await restoreBackup(page, await makeZip(files));
  await page.locator('#btnBackupClose').click();
  return waitInvoices(page, invoices.length);
}

/** O pagina goala pe originea aplicatiei (IndexedDB-ul aplicatiei, fara aplicatie). */
export async function blankSameOrigin(page: Page) {
  await page.route('**/__gol.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>gol</title>' }));
  await page.goto('/__gol.html');
}

/** Creeaza baza exact ca la versiunea N (sertare, indexuri, date) inainte sa se incarce aplicatia. */
export async function seedDbVersion(page: Page, version: number, data: Dump) {
  await blankSameOrigin(page);
  await page.evaluate(({ version, data }) => new Promise<void>((res, rej) => {
    const r = indexedDB.open('efactura', version);
    r.onupgradeneeded = () => {
      const db = r.result;
      // v1: doar catalogul
      const p = db.createObjectStore('products', { keyPath: 'id' });
      p.createIndex('name', 'name'); p.createIndex('sellerItemID', 'sellerItemID'); p.createIndex('cpvCode', 'cpvCode');
      if (version >= 2) {
        const inv = db.createObjectStore('invoices', { keyPath: 'id' });
        inv.createIndex('number', 'number', { unique: true }); inv.createIndex('issueDate', 'issueDate');
        inv.createIndex('customerKey', 'customerKey'); inv.createIndex('savedAt', 'savedAt');
        db.createObjectStore('clients', { keyPath: 'key' }).createIndex('name', 'name');
        db.createObjectStore('payments', { keyPath: 'id' }).createIndex('invoiceId', 'invoiceId');
        db.createObjectStore('meta', { keyPath: 'k' });
      }
      const t = r.transaction!;
      for (const [store, rows] of Object.entries(data)) {
        if (store.startsWith('_')) continue;
        for (const row of rows as any[]) t.objectStore(store).put(row);
      }
    };
    r.onsuccess = () => { r.result.close(); res(); };
    r.onerror = () => rej(r.error);
  }), { version, data });
}
