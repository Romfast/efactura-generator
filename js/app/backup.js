// js/app/backup.js — backup (.zip) și restaurare. Formatul: docs/plan-aplicatie-portabila.md, „Backup și restaurare”.
//
// backup.json  { format, version, schema, createdAt, appVersion, supplier, counts,
//                invoices (fără xml, cu "file"), clients, products, payments, settings,
//                v2: device { id, name }, tombstones [{ id, store, at }] }   (sincronizarea, sync.js)
// facturi/<aaaa-ll>/<număr>.xml   exact XML-ul salvat
// din v3 a bazei (import/export, tot formatul 2, câmpuri noi): received (fără xml, cu "file") + primite/<aaaa-ll>/<număr>.xml,
//   spvZips (fără blob, cu "file") + spv/<index>.zip (zip-ul SPV original). O versiune mai veche le trece cu vederea.
// CITESTE.txt
//
// Orice schimbare a formatului = BACKUP_VERSION nou + fixtura test/e2e/fixtures/backup/backup-v<N>.zip.

import JSZip from '../vendor/jszip.mjs';
import { tx, req, dumpAll, getMeta, setMeta, invoiceFromXml, newInvoiceRecord, broadcast, untomb, uuid, dupKey, DB_VERSION, STORES } from './db.js?v=0.9-beta-76';

export const BACKUP_FORMAT = 'efactura-backup';
export const BACKUP_VERSION = 2;
const SETTINGS = { profil: 'efactura.profil.v1', sequence: 'efactura.sequence.v1', branding: 'efactura.branding.v1' };

const readLS = (k) => { try { const v = localStorage.getItem(k); return v === null ? null : JSON.parse(v); } catch (_) { return null; } };
const writeLS = (k, v) => localStorage.setItem(k, JSON.stringify(v));

/** CUI-ul furnizorului din profil, fără „RO” ('' dacă nu există profil). */
export function supplierCui() {
    return String(readLS(SETTINGS.profil)?.supplierVAT || '').trim().replace(/^RO/i, '').trim();
}

const today = () => new Date().toISOString().slice(0, 10);
const safe = (s) => String(s || 'fara-numar').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim();
const fileOf = (inv, dir = 'facturi') => `${dir}/${(inv.issueDate || '').slice(0, 7) || 'fara-data'}/${safe(inv.number)}.xml`;

const README = `Backup Editor eFactura (romfast.ro/efactura-generator)

backup.json   datele din browser: lista facturilor (fără XML), clienți, produse, încasări,
              profilul furnizorului, seria de numerotare, logo-ul și certificările.
facturi/      XML-ul exact al fiecărei facturi, pe luni (aaaa-ll). Se pot deschide și fără
              aplicație (ROA, alte programe de contabilitate, ANAF).

Restaurare: în Editor eFactura, meniul ☰ → Sincronizare → Versiuni → Alt fișier .zip.
Restaurarea îmbină: ce lipsește intră, ce e deja în browser rămâne. „Înlocuiește tot” cere confirmare
și păstrează întâi o versiune a datelor de acum.
`;

/** Dispozitivul acesta: { id, name } (numele îl dă utilizatorul la prima sincronizare). */
export async function device() {
    let [id, name] = await Promise.all([getMeta('deviceId'), getMeta('deviceName')]);
    if (!id) { id = uuid(); await setMeta('deviceId', id); }
    return { id, name: name || '' };
}

/** Backup-ul datelor de acum: { blob, name, counts }. */
export async function buildBackup() {
    const data = await dumpAll();
    const dev = await device();
    const tombstones = data.meta.filter(m => m.k.startsWith('del:')).map(m => ({ id: m.k.slice(4), ...m.v }));
    const zip = new JSZip();
    const used = new Set();
    const put = (dir) => ({ xml, ...rest }) => {
        let file = fileOf(rest, dir);
        for (let i = 2; used.has(file); i++) file = fileOf(rest, dir).replace(/\.xml$/, `_${i}.xml`);
        used.add(file);
        zip.file(file, xml);
        return { ...rest, file };
    };
    const invoices = data.invoices.map(put('facturi'));
    const received = data.received.map(put('primite'));
    const spvZips = data.spvZips.map(({ blob, ...rest }) => {
        const file = `spv/${safe(rest.spvId)}.zip`;
        zip.file(file, blob);
        return { ...rest, file };
    });
    const counts = { invoices: invoices.length, clients: data.clients.length, products: data.products.length, payments: data.payments.length, received: received.length };
    const profil = readLS(SETTINGS.profil);
    const json = {
        format: BACKUP_FORMAT, version: BACKUP_VERSION, schema: DB_VERSION,
        createdAt: new Date().toISOString(),
        appVersion: document.getElementById('app-version')?.textContent.trim() || '',
        supplier: { cui: supplierCui(), name: profil?.supplierName || '' },
        counts,
        invoices, clients: data.clients, products: data.products, payments: data.payments,
        received, spvZips,
        device: dev, tombstones,
        settings: Object.fromEntries(Object.entries(SETTINGS).map(([k, key]) => [k, readLS(key)])),
    };
    zip.file('backup.json', JSON.stringify(json, null, 1));
    zip.file('CITESTE.txt', README);
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const cui = supplierCui();
    return { blob, name: `efactura-backup-${cui ? 'RO' + cui : 'fara-CUI'}-${today()}.zip`, counts };
}

export function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Descarcă backup-ul și ține minte momentul (pentru amintire). */
export async function saveBackup() {
    const b = await buildBackup();
    download(b.blob, b.name);
    await tx(['meta'], 'readwrite', s => {
        s.meta.put({ k: 'lastBackupAt', v: new Date().toISOString() });
        s.meta.put({ k: 'lastBackupInvoiceCount', v: b.counts.invoices });
    });
    broadcast('backup');
    return b;
}

/**
 * Citește un .zip de backup. Întoarce { createdAt, supplier, invoices (cu xml), clients, products, payments, settings, xmlOnly }.
 * Aruncă Error cu mesajul pentru utilizator.
 */
export async function readBackup(file) {
    let zip;
    try { zip = await JSZip.loadAsync(file); } catch (_) { throw new Error('Fișierul nu e o arhivă .zip.'); }
    const jf = zip.file('backup.json');
    if (!jf) {
        // doar XML-uri: se încarcă facturile, fără stări
        const xmls = zip.file(/\.xml$/i).filter(f => !f.dir);
        if (!xmls.length) throw new Error('Arhiva nu conține backup.json și nici facturi XML.');
        const invoices = [];
        for (const f of xmls) {
            const xml = await f.async('string');
            try { invoices.push({ ...invoiceFromXml(xml), xml }); } catch (_) { /* XML stricat: sărit */ }
        }
        if (!invoices.length) throw new Error('Niciun XML de factură valid în arhivă.');
        return { xmlOnly: true, createdAt: null, supplier: null, invoices, clients: [], products: [], payments: [], received: [], spvZips: [], settings: null, device: null, tombstones: [] };
    }
    let j;
    try { j = JSON.parse(await jf.async('string')); } catch (_) { throw new Error('backup.json nu se poate citi.'); }
    if (j?.format !== BACKUP_FORMAT) throw new Error('Arhiva nu e un backup Editor eFactura.');
    if (!(j.version <= BACKUP_VERSION) || (j.schema && j.schema > DB_VERSION)) {
        throw new Error('Backup făcut cu o versiune mai nouă a aplicației; actualizați pagina (Ctrl+F5) și încercați din nou.');
    }
    const invoices = [];
    for (const inv of j.invoices || []) {
        const f = inv.file && zip.file(inv.file);
        if (!f) throw new Error(`Lipsește din arhivă XML-ul facturii ${inv.number}.`);
        const { file: _f, ...rest } = inv;
        invoices.push({ ...rest, xml: await f.async('string') });
    }
    const received = [];
    for (const r of j.received || []) {
        const f = r.file && zip.file(r.file);
        if (!f) throw new Error(`Lipsește din arhivă XML-ul facturii primite ${r.number}.`);
        const { file: _f, ...rest } = r;
        received.push({ ...rest, xml: await f.async('string') });
    }
    const spvZips = [];
    for (const z of j.spvZips || []) {
        const f = z.file && zip.file(z.file);
        if (!f) throw new Error(`Lipsește din arhivă zip-ul SPV ${z.spvId}.`);
        const { file: _f, ...rest } = z;
        spvZips.push({ ...rest, blob: await f.async('blob') });
    }
    return {
        received, spvZips,
        xmlOnly: false, createdAt: j.createdAt, supplier: j.supplier || null, invoices,
        device: j.device || null, tombstones: j.tombstones || [],
        clients: j.clients || [], products: j.products || [], payments: j.payments || [], settings: j.settings || null,
    };
}

/** Previzualizare: ce ar face „Adaugă la ce am”. */
export async function previewRestore(b) {
    const here = await dumpAll();
    const byNum = new Map(here.invoices.map(i => [i.number, i]));
    let identical = 0, different = 0;
    for (const inv of b.invoices) {
        const h = byNum.get(inv.number);
        if (h) h.xml === inv.xml ? identical++ : different++;
    }
    const cui = supplierCui();
    const otherFirm = !!(b.supplier?.cui && cui && b.supplier.cui !== cui && here.invoices.length);
    return { invoices: b.invoices.length, identical, different, clients: b.clients.length, products: b.products.length, payments: b.payments.length, otherFirm, hereCount: here.invoices.length };
}

const prodKey = (p) => (p.name || '').trim().toLowerCase();

export function mergeSettings(s, replace) {
    if (!s) return;
    for (const [k, key] of Object.entries(SETTINGS)) {
        const v = s[k];
        if (v == null) { if (replace) localStorage.removeItem(key); continue; }
        const cur = readLS(key);
        if (replace || cur == null) { writeLS(key, v); continue; }
        // seria: contorul ia maximul dintre cele două, dacă e aceeași serie și același an
        if (k === 'sequence' && cur.serie === v.serie && cur.an === v.an && (v.contor || 0) > (cur.contor || 0)) writeLS(key, { ...cur, contor: v.contor });
    }
}

/**
 * Restaurează. mode 'merge' (implicit: ce lipsește intră, ce există rămâne) sau 'replace' („Înlocuiește tot”,
 * după `keepNow()`, care păstrează o versiune a datelor de acum). Totul într-o singură tranzacție.
 * Ce intră își pierde semnul de ștergere (o factură ștearsă revine din versiunea veche și rămâne).
 * Întoarce raportul { added, identical, differentKept: [numere], clients, products, payments }.
 */
export async function restore(b, mode = 'merge', keepNow = saveBackup) {
    if (mode === 'merge') {
        const p = await previewRestore(b);
        if (p.otherFirm) throw new Error(`Backup-ul e al altei firme (CUI ${b.supplier.cui}). Se poate doar „Înlocuiește tot”.`);
    } else {
        await keepNow();
    }
    const now = new Date().toISOString();
    const rep = { added: 0, identical: 0, differentKept: [], clients: 0, products: 0, payments: 0, received: 0 };
    await tx(STORES, 'readwrite', async s => {
        if (mode === 'replace') for (const n of STORES) if (n !== 'meta') await req(s[n].clear());
        const byNum = new Map((await req(s.invoices.getAll())).map(i => [i.number, i]));
        const addedIds = new Set();
        for (const inv of b.invoices) {
            const h = byNum.get(inv.number);
            if (h) { if (h.xml === inv.xml) rep.identical++; else rep.differentKept.push(inv.number); continue; }
            const rec = b.xmlOnly ? newInvoiceRecord(inv, 'restore', now) : { ...newInvoiceRecord({}, 'restore', now), ...inv };
            await req(s.invoices.put(rec));
            await untomb(s, rec.id);
            byNum.set(rec.number, rec);
            addedIds.add(rec.id);
            rep.added++;
        }
        for (const c of b.clients) {
            if (await req(s.clients.get(c.key))) continue;
            await req(s.clients.put(c)); await untomb(s, c.key); rep.clients++;
        }
        const names = new Set((await req(s.products.getAll())).map(prodKey));
        for (const p of b.products) {
            if (names.has(prodKey(p)) || await req(s.products.get(p.id))) continue;
            await req(s.products.put(p)); await untomb(s, p.id); names.add(prodKey(p)); rep.products++;
        }
        for (const pay of b.payments) {
            if (!addedIds.has(pay.invoiceId) || await req(s.payments.get(pay.id))) continue;
            await req(s.payments.put(pay)); await untomb(s, pay.id); rep.payments++;
        }
        // facturile primite: după id și după furnizor + număr + dată; zip-urile SPV după index
        const recv = await req(s.received.getAll());
        const ids = new Set(recv.map(r => r.id)), keys = new Set(recv.map(dupKey));
        for (const r of b.received || []) {
            if (ids.has(r.id) || keys.has(dupKey(r))) continue;
            await req(s.received.put(r)); await untomb(s, r.id); ids.add(r.id); keys.add(dupKey(r)); rep.received++;
        }
        for (const z of b.spvZips || []) if (!(await req(s.spvZips.get(z.spvId)))) await req(s.spvZips.put(z));
    });
    mergeSettings(b.settings, mode === 'replace');
    broadcast('restore');
    return rep;
}

/** Spațiul folosit de site (octeți) și cota, dacă browserul le spune. */
export async function storageInfo() {
    try { return await navigator.storage.estimate(); } catch (_) { return null; }
}

export { getMeta, setMeta };
