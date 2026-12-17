# Plan E2b: Arhiva SPV (facturi primite și emise, din zip-urile SPV)

Starea planului: **amânat 17.12.2026** (Marius: utilizatorul nu descarcă zip-uri din SPV de mână; ar fi util doar cu descărcare automată, care cere server). Deciziile de mai jos rămân valabile dacă se reia, de ex. cu descărcare automată pe o instalare proprie. Implementarea se face în sesiune nouă, după „Cum se lucrează la o etapă” din `plan-aplicatie-portabila.md`.
Machete: https://claude.ai/artifact/PUF7tpN6pDEv5RkdJGQV1E (1 A/B unde stau primitele, Import + raport, 2 A/B fișa facturii primite, 3 A emisele din SPV).
Precondiție gata: escaparea textului din XML + Content-Security-Policy (beta-65).

## Ce rămâne neschimbat (decis 16–17.12.2026)

- Fără server: utilizatorul descarcă zip-urile din SPV (site-ul ANAF sau programul lui) și le aduce în aplicație. Nimic nu trece prin Romfast (`docs/analiza-server-spv.md`).
- O singură firmă per browser: Emise / Primite se hotărăsc după CUI-ul din profil.
- Zip-ul original se păstrează (cu semnătura MF); același zip importat de două ori = o singură factură.

## Decizii (17.12.2026)

| # | Întrebare | Decis | Respins |
|---|---|---|---|
| 1 | Unde stau facturile primite | **Decis — A: pagina Facturi cu două file, Emise / Primite** (aceeași căutare, aceleași filtre; „o singură pagină Facturi”) | B: pagină separată ☰ „Arhivă SPV” |
| 2 | Ce se deschide la clic pe o factură primită | **Decis — A: fișa facturii, doar citire** (date, articole, totaluri, atașamente, Tipărește/PDF, Descarcă zip SPV) | B: în editor, cu toate câmpurile blocate |
| 3 | Emisele găsite în zip-uri | **Decis — A: completează Facturi**: aceeași factură primește „Trimisă ANAF ✓” și zip-ul; cele care lipseau (din alt program) se adaugă cu „Din SPV”; erorile ANAF se pun pe factura lor | B: se ignoră, se importă doar primitele |
| 4 | Backup-ul | **Decis — cu zip-urile SPV** (backup complet, mai mare: ~15 KB pe factură) | Fără zip-uri (doar datele citite); zip-urile rămân doar în browser |

## Ce vede utilizatorul

1. **Importă SPV** (buton în Facturi + tragere oriunde în pagină): unul sau mai multe zip-uri, un zip cu zip-uri, un folder (doar pe calculator). Raport: primite noi, emise marcate „Trimisă ANAF”, emise adăugate, dubluri, erori ANAF.
2. **Facturi → Primite**: furnizor, număr, dată, scadență, total; cipuri „Notă de credit”, „PDF atașat”. Căutare după număr, furnizor, CUI; filtru perioadă și furnizor.
3. **Fișa facturii primite** (breadcrumb `Primite › FE 884213`): date, articole, totaluri, atașamente (PDF-ul din `AdditionalDocumentReference`), Tipărește / PDF cu șabloanele de azi, Descarcă zip SPV.
4. **Emise**: cip „Trimisă ANAF ✓” (indexul de încărcare din zip), „Din SPV”, „Respinsă ANAF” cu textul erorii.
5. Fără CUI în profil: o întrebare la primul import („care e firma ta?”, propus CUI-ul cel mai des întâlnit).

## Date

- **Schema v3** (migrare cu test din `fixtures/db/v2.json`, cum cere „Teste de migrare”): sertar nou `received` (cheie `id`; indexuri `spvId` unic, `issueDate`, `supplierKey`, `number`) și sertar `spvZips` (cheie `spvId`: `{ spvId, name, blob, kind: 'P'|'T'|'E', importedAt }`), ca lista să nu încarce zip-urile.
- Factura primită: ca factura din memorie (`totals`, `vatByRate`, `lines`, `xml`) + `supplierKey`, `supplierName`, `spvId`, `attachments: [{ name, mime, size }]` (conținutul rămâne în XML/zip).
- Emise: `anaf: { sent: true, index, at }` (câmpul există din E1) + `spvId`; cele adăugate au `origin: 'spv'`.
- Zip SPV: `<id mesaj>.zip` cu `<index încărcare>.xml` + `semnatura_<index>.xml`; erorile au un XML cu `<Error errorMessage=…>`. Citire cu JSZip (`js/vendor/`).
- Backup format v2 (cu `received` și `spvZips`, decizia 4); restaurarea acceptă și backup-v1 (fixtură existentă) + fixtură nouă `backup-v2.zip`.

## Ce rămâne în afara etapei

Descărcarea automată din SPV (cere server, vezi analiza), verificarea semnăturii MF, „Plătită” și scadențele la primite (E4), furnizori în adresar.

## Teste (`tests/app-arhiva-spv.spec.ts`, fixturi anonimizate)

- Import: un zip, mai multe, zip cu zip-uri; dubluri o singură dată; raportul.
- Emise / Primite după CUI-ul din profil; fără profil: întrebarea.
- Emisă găsită → „Trimisă ANAF ✓”, fără dublură; emisă lipsă → adăugată; eroare ANAF pe factura ei.
- Fișa primitei: date, atașament descărcabil, tipărire, zip original identic byte cu byte.
- Migrare v2 → v3 fără pierderi; backup și restaurare cu primitele.
- Securitate: zip cu XML care conține cod (ca `securitate-xss.spec.ts`).
- Așezare la 1280 / 390 / 412: Primite, Import + raport, fișa primitei, Emise cu cipuri.
- Fiecare test nou dovedit că pică pe codul de dinainte.
