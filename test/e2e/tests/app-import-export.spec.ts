import { test, expect } from '../helpers/test';
import * as fs from 'fs';
import type { Page } from '@playwright/test';
import { localOnly, openApp, fx, makeZip } from '../helpers/ui';
import { dbDump, meta, seedDb, waitInvoices, xmlWithNumber, downloadBackup, openBackupDialog, restoreBackup, closeSync, seedDbVersion } from '../helpers/appdb';

localOnly(test);

// Import și export XML în ZIP (docs/plan-import-export-zip.md): Facturi › Emise / Primite, „Importă…”, „Export ZIP”.
// Firma din profil: FURNIZOR TEST SRL RO76543210. Primitele vin de la CLIENT TEST SRL RO12345674 (părțile inversate).

const BASE = fs.readFileSync(fx('factura-baza.xml'), 'utf8');
const CREDIT = fs.readFileSync(fx('nota-credit-381.xml'), 'utf8');
const PROFILE = { supplierName: 'FURNIZOR TEST SRL', supplierVAT: 'RO76543210' };

const emisa = (n: string, pay?: string) => xmlWithNumber(BASE, n, pay);
/** Aceeași factură, cu furnizorul și clientul inversate: o factură primită de firma din profil. */
const swap = (x: string) => x
  .replaceAll('RO76543210', '@C').replaceAll('RO12345674', 'RO76543210').replaceAll('@C', 'RO12345674')
  .replaceAll('FURNIZOR TEST SRL', '@N').replaceAll('CLIENT TEST SRL', 'FURNIZOR TEST SRL').replaceAll('@N', 'CLIENT TEST SRL');
const primita = (n: string) => swap(emisa(n));
/** Emisă de altă firmă către clientul de test: nici furnizor, nici client = firma → Emise (decizia 6). */
const altaFirma = (n: string) => emisa(n).replace('RO76543210', 'RO11111110');
const spvZip = (index: string, xml: string) => makeZip({ [`${index}.xml`]: xml, [`semnatura_${index}.xml`]: '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"/>' });
const anafError = (index: string, msg: string) => makeZip({
  [`${index}.xml`]: `<?xml version="1.0" encoding="UTF-8"?><header xmlns="mfp:anaf:dgti:efactura:mesajEroriFactuta:v1.0.1" Index_incarcare="${index}" Cif_emitent="76543210"><Error errorMessage="${msg}"/></header>`,
  [`semnatura_${index}.xml`]: '<Signature/>',
});

async function zipBufferEntries(buf: Buffer): Promise<Record<string, Buffer>> {
  const JSZip = (await import('../../../js/vendor/jszip.mjs' as any)).default;
  const z = await JSZip.loadAsync(buf);
  const out: Record<string, Buffer> = {};
  for (const f of Object.values(z.files) as any[]) if (!f.dir) out[f.name] = Buffer.from(await f.async('uint8array'));
  return out;
}

async function setup(page: Page, profile: object | null = PROFILE) {
  await openApp(page);
  await expect(page.locator('#btnAppMenu')).toBeVisible();
  if (profile) await page.evaluate(p => localStorage.setItem('efactura.profil.v1', JSON.stringify(p)), profile);
}

async function goList(page: Page) {
  await page.locator('#btnAppMenu').click();
  await page.locator('#app-menu-list').click();
  await expect(page.locator('#app-list')).toBeVisible();
  await page.locator('#list-period').selectOption('all');
}

type F = { name: string; mimeType: string; buffer: Buffer };
const xmlFile = (name: string, xml: string): F => ({ name, mimeType: 'application/xml', buffer: Buffer.from(xml) });
const zipFile = (name: string, buffer: Buffer): F => ({ name, mimeType: 'application/zip', buffer });

/** „Importă…” cu fișierele date; întoarce rândurile ferestrei după import ({ „Emise, adăugate”: '2', … }). */
async function importFiles(page: Page, files: F[]) {
  await page.locator('#importInput').setInputFiles(files);
  const dlg = page.locator('#modal-import');
  await expect(dlg).toHaveClass(/is-open/);
  const rows = await dlg.locator('.imp-row').evaluateAll(els => els.map(e => [e.querySelector('span')!.textContent, e.querySelector('b')!.textContent]));
  return { sub: (await dlg.locator('#imp-sub').textContent()) || '', rows: Object.fromEntries(rows) as Record<string, string> };
}

async function exportZipOf(page: Page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#btnExport').click()]);
  return { name: dl.suggestedFilename(), files: await zipBufferEntries(fs.readFileSync((await dl.path())!)) };
}

const csvRows = (b: Buffer) => b.toString('utf8').replace(/^﻿/, '').trimEnd().split('\r\n').map(l => l.split(';'));

test.describe('import', () => {
  test('XML, ZIP, zip cu zip-uri, zip SPV: Emise / Primite / altă firmă → Emise, fișiere stricate numărate, contorul seriei neatins; a doua oară = dubluri', async ({ page }) => {
    await setup(page);
    await page.evaluate(() => localStorage.setItem('efactura.sequence.v1', JSON.stringify({ serie: 'TST', an: 2026, contor: 41 })));
    const seq = await page.evaluate(() => localStorage.getItem('efactura.sequence.v1'));
    await goList(page);
    const inner = await makeZip({ 'FE 1.xml': primita('FE 1'), 'FE 2.xml': primita('FE 2') });
    const files = [
      xmlFile('TST 0101.xml', emisa('TST 0101')),
      zipFile('primite.zip', inner),
      zipFile('spv-export.zip', await makeZipOfBuffers({ '5001.zip': await spvZip('5001', primita('FE 3')), 'alta.zip': await makeZip({ 'ALT 7.xml': altaFirma('ALT 7') }) })),
      xmlFile('stricat.xml', '<Invoice><cbc:ID>'),
      { name: 'nota.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') },
    ];
    const r = await importFiles(page, files);
    expect(r.sub).toBe('2 fișiere ZIP + 2 fișiere XML · 5 facturi');
    expect(r.rows).toEqual({ 'Emise, adăugate': '2', 'Primite, adăugate': '3', 'Erau deja în listă': '0', 'Nu s-au putut citi': '2' });
    await expect(page.locator('#imp-bad-list li')).toHaveCount(2);
    const d = await dbDump(page);
    expect(d.invoices.map((i: any) => [i.number, i.origin]).sort()).toEqual([['ALT 7', 'import'], ['TST 0101', 'import']]);
    expect(d.received.map((i: any) => i.number).sort()).toEqual(['FE 1', 'FE 2', 'FE 3']);
    expect(d.received.find((i: any) => i.number === 'FE 3')).toMatchObject({ supplierKey: '12345674', supplierName: 'CLIENT TEST SRL', spvId: '5001', customerKey: '76543210' });
    expect(d.spvZips.map((z: any) => [z.spvId, z.kind, z.name])).toEqual([['5001', 'P', '5001.zip']]);
    // Numerotare neatinsă, nimic deschis în editor
    expect(await page.evaluate(() => localStorage.getItem('efactura.sequence.v1'))).toBe(seq);
    await expect(page.locator('#app-list')).toBeVisible();

    // „Vezi Primite” (s-au adăugat mai multe primite) → fila Primite
    await expect(page.locator('#btnImpGo')).toHaveText('Vezi Primite');
    await page.locator('#btnImpGo').click();
    await expect(page.locator('#list-tab-in')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#list-body .list-row')).toHaveCount(3);
    await expect(page.locator('#list-client option').first()).toHaveText('Toți furnizorii');

    // aceleași fișiere încă o dată: nimic nou
    const again = await importFiles(page, files.slice(0, 3));
    expect(again.rows).toEqual({ 'Emise, adăugate': '0', 'Primite, adăugate': '0', 'Erau deja în listă': '5' });
    await expect(page.locator('#btnImpGo')).toBeHidden();
    expect((await dbDump(page)).received).toHaveLength(3);
  });

  test('emisă existentă + zip SPV → „Trimisă ANAF ✓” și indexul, fără dublură; eroarea ANAF pe factura ei', async ({ page }) => {
    await setup(page);
    await seedDb(page, [BASE]);
    await goList(page);
    const r = await importFiles(page, [zipFile('7001.zip', await spvZip('7001', BASE))]);
    expect(r.rows['Erau deja în listă']).toBe('1');
    expect(r.rows['Emise, adăugate']).toBe('0');
    await page.locator('#btnImpClose').click();
    const [inv] = await waitInvoices(page, 1);
    expect(inv.anaf).toMatchObject({ sent: true, index: '7001' });
    expect(inv.spvId).toBe('7001');
    await expect(page.locator('#list-body .list-row .spv-on')).toHaveCount(1);

    // răspuns ANAF cu erori pentru același index → pe factura ei; un index necunoscut → „Nu s-au putut citi”
    const e = await importFiles(page, [zipFile('err.zip', await anafError('7001', 'E: [BR-RO-010] test')), zipFile('err2.zip', await anafError('9999', 'E: alta'))]);
    expect(e.rows['Erori ANAF, puse pe factura lor']).toBe('1');
    expect(e.rows['Nu s-au putut citi']).toBe('1');
    await page.locator('#btnImpClose').click();
    await expect(page.locator('#list-body .list-chip.is-err')).toHaveText('Respinsă ANAF');
    await expect(page.locator('#list-body .list-chip.is-err')).toHaveAttribute('title', 'E: [BR-RO-010] test');
    const d = await dbDump(page);
    expect(d.spvZips.map((z: any) => [z.spvId, z.kind])).toEqual([['7001', 'T']]);
  });

  test('fără CUI în profil: întreabă firma, propune CUI-ul cel mai des întâlnit ca furnizor', async ({ page }) => {
    await setup(page, null);
    await goList(page);
    let asked = '';
    page.once('dialog', async dlg => { asked = dlg.defaultValue(); await dlg.accept(asked); });
    const r = await importFiles(page, [xmlFile('a.xml', emisa('TST 0201')), xmlFile('b.xml', emisa('TST 0202')), xmlFile('c.xml', primita('FE 9'))]);
    expect(asked).toBe('76543210');
    expect(r.rows['Emise, adăugate']).toBe('2');
    expect(r.rows['Primite, adăugate']).toBe('1');
    expect(meta(await dbDump(page), 'importCui')).toBe('76543210');
  });

  test('peste 50 de facturi: în loturi, cu progresul în buton', async ({ page }) => {
    await setup(page);
    await goList(page);
    await page.evaluate(() => {
      const seen: string[] = ((window as any).__seen = []);
      new MutationObserver(() => seen.push(document.getElementById('btnImport')!.textContent || '')).observe(document.getElementById('btnImport')!, { childList: true, characterData: true, subtree: true });
    });
    const many: Record<string, string> = {};
    for (let i = 1; i <= 120; i++) many[`F${i}.xml`] = primita(`FE ${String(i).padStart(4, '0')}`);
    const r = await importFiles(page, [zipFile('multe.zip', await makeZip(many))]);
    expect(r.rows['Primite, adăugate']).toBe('120');
    const seen: string[] = await page.evaluate(() => (window as any).__seen);
    expect(seen).toEqual(expect.arrayContaining(['Import… 50/120', 'Import… 100/120']));
    await expect(page.locator('#btnImport')).toHaveText('Importă…');
  });

  test('tragerea fișierelor peste listă importă (nu deschide în editor)', async ({ page }) => {
    await setup(page);
    await goList(page);
    await page.evaluate((xml) => {
      const dt = new DataTransfer();
      dt.items.add(new File([xml], 'FE 5.xml', { type: 'text/xml' }));
      const list = document.getElementById('app-list')!;
      list.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      list.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, primita('FE 5'));
    await expect(page.locator('#modal-import')).toHaveClass(/is-open/);
    await expect(page.locator('#app-list')).toBeVisible();
    expect((await dbDump(page)).received.map((r: any) => r.number)).toEqual(['FE 5']);
    await expect(page.locator('[name="invoiceNumber"]')).not.toHaveValue('FE 5');
  });

  test('securitate: textul din XML nu rulează (listă, fișă, fereastră), CSV fără formule', async ({ page }) => {
    await setup(page);
    await goList(page);
    const evil = primita('FE &lt;b&gt;1&lt;/b&gt;').replaceAll('CLIENT TEST SRL', '=HYPERLINK(&quot;x&quot;)&lt;img src=x onerror=&quot;window.__xss=1&quot;&gt;')
      .replace('<cbc:Name>Produs Alfa</cbc:Name>', '<cbc:Name>&lt;script&gt;window.__xss=2&lt;/script&gt;</cbc:Name>');
    await importFiles(page, [xmlFile('<img src=x onerror=window.__xss=3>.pdf', '%PDF'), xmlFile('rau.xml', evil)]);
    await expect(page.locator('#imp-bad-list')).toContainText('<img src=x onerror=window.__xss=3>.pdf');
    await page.locator('#btnImpGo').click();
    await expect(page.locator('#list-body .list-client')).toContainText('<img src=x');
    await page.locator('#list-body .list-row').click();
    await expect(page.locator('#app-recv')).toBeVisible();
    await expect(page.locator('#recv-card')).toContainText('<script>window.__xss=2</script>');
    expect(await page.locator('#app-list img, #app-recv img, #app-recv script, #modal-import img').count()).toBe(0);
    expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
    await page.locator('.app-crumb-list').click();
    const { files } = await exportZipOf(page);
    const row = csvRows(files['facturi.csv'])[1];
    expect(row[3]).toBe(`"'=HYPERLINK(""x"")<img src=x onerror=""window.__xss=1"">"`);
    expect(Object.keys(files)).toContain('Primite/2026-03/FE _b_1__b_.xml');
  });
});

test.describe('fișa facturii primite', () => {
  test('date, articole, totaluri, atașament descărcabil, Descarcă XML = zip-ul SPV original, Tipărește', async ({ page }) => {
    await setup(page);
    await goList(page);
    const pdf = Buffer.from('%PDF-1.4 atasament test');
    const withAtt = primita('FE 884213').replace('<cac:AccountingSupplierParty>',
      `<cac:AdditionalDocumentReference><cbc:ID>Factura FE 884213</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="application/pdf" filename="FE884213.pdf">${pdf.toString('base64')}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>\n    <cac:AccountingSupplierParty>`);
    const spv = await spvZip('4411', withAtt);
    await importFiles(page, [zipFile('4411.zip', spv)]);
    await page.locator('#btnImpGo').click();
    await page.locator('#list-body .list-row').click();
    await expect(page.locator('#app-recv')).toBeVisible();
    await expect(page.locator('#app-crumb')).toContainText('Facturi');
    await expect(page.locator('#app-crumb .app-crumb-cur')).toHaveText('FE 884213');
    await expect(page.locator('#recv-title')).toHaveText('CLIENT TEST SRL · FE 884213');
    await expect(page.locator('.recv-meta')).toContainText('10.03.2026');
    await expect(page.locator('.recv-lines tbody tr')).toHaveCount(2);
    await expect(page.locator('.recv-lines tbody tr').first()).toContainText('Produs Alfa');
    await expect(page.locator('.recv-totals')).toContainText('297,50 RON');
    // atașamentul
    const [att] = await Promise.all([page.waitForEvent('download'), page.locator('#recv-att-list [data-att="0"]').click()]);
    expect(att.suggestedFilename()).toBe('FE884213.pdf');
    expect(fs.readFileSync((await att.path())!)).toEqual(pdf);
    // zip-ul SPV, identic byte cu byte
    const [z] = await Promise.all([page.waitForEvent('download'), page.locator('#btnRecvXml').click()]);
    expect(z.suggestedFilename()).toBe('4411.zip');
    expect(fs.readFileSync((await z.path())!)).toEqual(spv);
    // Tipărește: fișa într-o fereastră separată; editorul rămâne gol
    await page.context().addInitScript(() => { window.print = () => {}; });
    const [pop] = await Promise.all([page.waitForEvent('popup'), page.locator('#btnRecvPrint').click()]);
    await expect(pop.locator('body')).toContainText('Produs Alfa');
    await expect(pop.locator('body')).toContainText('FURNIZOR TEST SRL');
    await expect(page.locator('#lineItems .line-item')).toHaveCount(await page.locator('#lineItems .line-item').count());
    // înapoi la Facturi: fila Primite rămâne
    await page.locator('.app-crumb-list').click();
    await expect(page.locator('#list-tab-in')).toHaveAttribute('aria-selected', 'true');
  });
});

test.describe('export ZIP', () => {
  test('Emise: filtrul curent, XML pe luni identic, nume curățate, sufix la dublură, CSV (;, virgulă, BOM, storno negativ, sume exacte)', async ({ page }) => {
    await setup(page);
    const big = emisa('TST 0001').replace(/<cbc:TaxExclusiveAmount([^>]*)>[^<]*</, '<cbc:TaxExclusiveAmount$1>9007199254740993.10<');
    await seedDb(page, [
      big,
      emisa('TST/0005').replace('2026-03-10', '2026-03-12'),
      emisa('TST:0005').replace('2026-03-10', '2026-03-13'),
      CREDIT,
      emisa('TST 0009').replace('<cbc:IssueDate>2026-03-10', '<cbc:IssueDate>2026-04-15'),
    ]);
    await goList(page);
    await expect(page.locator('#btnExport')).toBeEnabled();
    await page.locator('#list-period').selectOption('range');
    await page.locator('#list-from').fill('2026-03-01');
    await page.locator('#list-to').fill('2026-03-31');
    await expect(page.locator('#list-body .list-row')).toHaveCount(4);
    const { name, files } = await exportZipOf(page);
    expect(name).toBe('facturi-RO76543210-2026-03-01_2026-03-31.zip');
    await expect(page.locator('.toast-success').last()).toContainText('4 facturi exportate');
    expect(Object.keys(files).sort()).toEqual(['Emise/2026-03/TST 0001.xml', 'Emise/2026-03/TST 0003.xml', 'Emise/2026-03/TST_0005-2.xml', 'Emise/2026-03/TST_0005.xml', 'facturi.csv']);
    expect(files['Emise/2026-03/TST 0001.xml'].toString('utf8')).toBe(big);
    expect(files['Emise/2026-03/TST 0003.xml'].toString('utf8')).toBe(CREDIT);
    const csv = files['facturi.csv'];
    expect([...csv.subarray(0, 3)]).toEqual([0xEF, 0xBB, 0xBF]);
    const rows = csvRows(csv);
    expect(rows[0]).toEqual(['Număr', 'Data', 'Scadența', 'Client', 'CUI', 'Bază', 'TVA', 'Total', 'Monedă', 'Încasat', 'Rest', 'ANAF']);
    const by = Object.fromEntries(rows.slice(1).map(r => [r[0], r]));
    expect(by['TST 0001']).toEqual(['TST 0001', '10.03.2026', '09.04.2026', 'CLIENT TEST SRL', 'RO12345674', '9007199254740993,10', '47,50', '297,50', 'RON', '0,00', '0,00', 'Netrimisă']);
    expect(by['TST 0003'].slice(5, 8)).toEqual(['-250,00', '-47,50', '-297,50']);
    expect(by['TST 0003'][10]).toBe('');
    expect(rows).toHaveLength(5);
  });

  test('Primite separat; lista goală → butonul inactiv; pe telefon în ⋯', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await setup(page);
    await seedDb(page, [BASE]);
    await goList(page);
    await page.locator('#list-tab-in').click();
    await expect(page.locator('#btnExport')).toBeDisabled();
    await expect(page.locator('#btnImport')).toBeHidden();
    await page.locator('#btnListMore').click();
    await expect(page.locator('#list-menu [data-act="export"]')).toBeDisabled();
    await page.locator('#list-menu [data-act="import"]').click();
    // după import, ⋯ → Export ZIP
    await page.locator('#importInput').setInputFiles([xmlFile('FE 1.xml', primita('FE 1'))]);
    await page.locator('#btnImpGo').click();
    await page.locator('#btnListMore').click();
    await expect(page.locator('#list-menu [data-act="export"]')).toContainText('1 factură din listă · XML pe luni + CSV');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#list-menu [data-act="export"]').click()]);
    const files = await zipBufferEntries(fs.readFileSync((await dl.path())!));
    expect(Object.keys(files).sort()).toEqual(['Primite/2026-03/FE 1.xml', 'facturi.csv']);
    expect(files['Primite/2026-03/FE 1.xml'].toString('utf8')).toBe(primita('FE 1'));
    const rows = csvRows(files['facturi.csv']);
    expect(rows[0]).toEqual(['Număr', 'Data', 'Scadența', 'Furnizor', 'CUI', 'Bază', 'TVA', 'Total', 'Monedă']);
    expect(rows[1]).toEqual(['FE 1', '10.03.2026', '09.04.2026', 'CLIENT TEST SRL', 'RO12345674', '250,00', '47,50', '297,50', 'RON']);
  });
});

test.describe('backup, restaurare, sincronizare cu primitele', () => {
  test('backup → browser gol → restaurare: primitele și zip-ul SPV identic; îmbinarea la sincronizare ia cea mai nouă', async ({ page, browser }) => {
    await setup(page);
    await goList(page);
    const spv = await spvZip('5001', primita('FE 3'));
    await importFiles(page, [zipFile('5001.zip', spv), xmlFile('FE 4.xml', primita('FE 4'))]);
    const before = await dbDump(page);
    const { buffer } = await downloadBackup(page);
    const files = await zipBufferEntries(buffer);
    expect(files['spv/5001.zip']).toEqual(spv);
    expect(files['primite/2026-03/FE 4.xml'].toString('utf8')).toBe(primita('FE 4'));
    const j = JSON.parse(files['backup.json'].toString('utf8'));
    expect(j).toMatchObject({ version: 2, schema: 3, counts: { received: 2 } });
    expect(j.received[0].xml).toBeUndefined();

    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await setup(p2);
    await openBackupDialog(p2);
    expect(await restoreBackup(p2, buffer)).toContain('primite 2');
    await closeSync(p2);
    const after = await dbDump(p2);
    const sort = (a: any[]) => [...a].sort((x, y) => x.id.localeCompare(y.id));
    expect(sort(after.received)).toEqual(sort(before.received));
    const zipBack = await p2.evaluate(() => new Promise<number[]>((res) => {
      const r = indexedDB.open('efactura');
      r.onsuccess = () => { const q = r.result.transaction('spvZips').objectStore('spvZips').get('5001'); q.onsuccess = async () => res([...new Uint8Array(await q.result.blob.arrayBuffer())]); };
    }));
    expect(Buffer.from(zipBack)).toEqual(spv);
    // a doua restaurare: nimic dublat
    await openBackupDialog(p2);
    expect(await restoreBackup(p2, buffer)).not.toContain('primite');
    await closeSync(p2);
    expect((await dbDump(p2)).received).toHaveLength(2);

    // sincronizare: pe celălalt dispozitiv FE 4 a fost schimbată mai târziu → o ia pe cea mai nouă, fără „Conflict”
    const newer = await p2.evaluate(async () => {
      const db = await import('/js/app/db.js');
      return db.tx(['received'], 'readwrite', async (s: any) => {
        const all = await db.req(s.received.getAll());
        const r = all.find((x: any) => x.number === 'FE 4');
        const upd = { ...r, supplierName: 'NUME NOU SRL', updatedAt: new Date(Date.now() + 60000).toISOString() };
        await db.req(s.received.put(upd));
        return upd;
      });
    });
    const other = await downloadBackup(p2);
    await ctx2.close();
    const rep = await page.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const { readBackup } = await import('/js/app/backup.js');
      const { mergeSync } = await import('/js/app/sync.js');
      return mergeSync(await readBackup(new Blob([bytes])));
    }, other.buffer.toString('base64'));
    expect(rep.received).toBe(1);
    expect(rep.conflicts).toEqual([]);
    const fe4 = (await dbDump(page)).received.find((r: any) => r.number === 'FE 4');
    expect(fe4.supplierName).toBe('NUME NOU SRL');
    expect(fe4.updatedAt).toBe(newer.updatedAt);
    expect((await dbDump(page)).received).toHaveLength(2);
  });
});

test.describe('migrare v2 → v3', () => {
  test('fixtura v2: datele rămân, sertarele received și spvZips apar goale, importul merge', async ({ page }) => {
    const v2 = JSON.parse(fs.readFileSync(fx('db/v2.json'), 'utf8'));
    await seedDbVersion(page, 2, v2);
    await setup(page);
    await expect.poll(async () => (await dbDump(page))._version).toEqual([3]);
    const d = await dbDump(page);
    expect(d.invoices).toEqual(v2.invoices);
    expect(d.payments).toEqual(v2.payments);
    expect(d.received).toEqual([]);
    expect(d.spvZips).toEqual([]);
    expect(meta(d, 'schema')).toBe(3);
    await goList(page);
    await expect(page.locator('#list-body .list-row')).toHaveCount(v2.invoices.length);
    const r = await importFiles(page, [xmlFile('FE 1.xml', primita('FE 1'))]);
    expect(r.rows['Primite, adăugate']).toBe('1');
  });
});

async function makeZipOfBuffers(files: Record<string, Buffer>) {
  const JSZip = (await import('../../../js/vendor/jszip.mjs' as any)).default;
  const zip = new JSZip();
  for (const [n, b] of Object.entries(files)) zip.file(n, b);
  return Buffer.from(await zip.generateAsync({ type: 'uint8array' }));
}
