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

/** Deschide fereastra Sincronizare din meniul ☰. */
export async function openSync(page: Page) {
  await page.locator('#btnAppMenu').click();
  await page.locator('#app-menu-sync').click();
  await expect(page.locator('#modal-sync')).toHaveClass(/is-open/);
}

/** Sincronizare → Versiuni (de aici se restaurează un .zip). Fostul „Backup / Restaurare”. */
export async function openBackupDialog(page: Page) {
  await openSync(page);
  await page.locator('#btnSyncVersions').click();
  await expect(page.locator('#sync-versions')).toBeVisible();
}

/** Copia datelor de acum (.zip, ca la Trimite / în folder); intoarce {name, buffer}. */
export async function downloadBackup(page: Page) {
  const r = await page.evaluate(async () => {
    const b = await (window as any).efacturaApp.buildBackup();
    const bytes = new Uint8Array(await b.blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { name: b.name, b64: btoa(bin) };
  });
  return { name: r.name, buffer: Buffer.from(r.b64, 'base64') };
}

/** Versiuni → „Alt fișier .zip…” (fereastra deschisă): restaurează (îmbină) și asteapta raportul. */
export async function pickBackup(page: Page, buffer: Buffer, name = 'backup.zip') {
  if (!(await page.locator('#sync-versions').isVisible())) await page.locator('#btnSyncVersions').click();
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#btnSyncFile').click()]);
  await fc.setFiles({ name, mimeType: 'application/zip', buffer });
  await expect(page.locator('#sync-report')).toBeVisible();
}

/** Restaureaza ('merge' = îmbină; 'replace' = apoi „Înlocuiește tot…” confirmat) si intoarce textul raportului. */
export async function restoreBackup(page: Page, buffer: Buffer, mode: 'merge' | 'replace' = 'merge') {
  await pickBackup(page, buffer);
  if (mode === 'replace') {
    page.once('dialog', d => d.accept());
    await page.locator('#btnSyncReplace').click();
    await expect(page.locator('#sync-report')).toContainText('Înlocuit');
  }
  return (await page.locator('#sync-report').textContent()) || '';
}

/** Închide fereastra Sincronizare. */
export const closeSync = (page: Page) => page.locator('#btnSyncClose').click();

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
  await closeSync(page);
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
      if (version >= 3) {
        const rc = db.createObjectStore('received', { keyPath: 'id' });
        rc.createIndex('issueDate', 'issueDate'); rc.createIndex('supplierKey', 'supplierKey');
        rc.createIndex('number', 'number'); rc.createIndex('spvId', 'spvId');
        db.createObjectStore('spvZips', { keyPath: 'spvId' });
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
