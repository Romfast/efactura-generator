# Plan: Import și export XML în ZIP (Facturi › Emise / Primite)

Decis cu Marius pe 18.12.2026. Macheta: https://claude.ai/artifact/NBjdUYh68ETSQ5bR6eGi6m (1 Emise cu Importă… / Export ZIP, 2 Primite, 3 fereastra după import, 4 telefon 412 cu ⋯).
Implementarea se face într-o sesiune nouă, după „Cum se lucrează la o etapă” din `plan-aplicatie-portabila.md`. Reia **E2b** (`plan-e2b-arhiva-spv.md`, amânat pe 17.12) pentru partea de facturi primite, cu deciziile de acolo, și partea de export din **E6** (fără rapoarte).

## Decizii (18.12.2026)

| # | Întrebare | Decis | Respins |
|---|---|---|---|
| 1 | Ce intră la import | **Emise din alte programe** (ROA, SmartBill…) **și primite de la furnizori** (inclusiv zip-urile SPV) | doar restaurarea din backup |
| 2 | De unde pornește exportul | **Din lista Facturi**, pe filtrul curent (perioadă, client/furnizor, stare, căutare) | ☰ cu alegerea perioadei; ambele |
| 3 | Ce conține ZIP-ul | **XML-uri în foldere pe luni + `facturi.csv`** | doar XML-uri; XML + PDF + CSV |
| 4 | Unde stau butoanele | **A: în Facturi**, lângă filele Emise / Primite: „Importă…” și „Export ZIP” (secundare); pe telefon în ⋯ | B: în ☰ |
| 5 | „Alege Fișier XML / ZIP” din antet | **Rămâne cum e**: deschide în editor, nu salvează | să facă import |
| 6 | Factură în care firma nu e nici furnizor, nici client | **Intră la Emise** (contabili cu mai multe firme) | se sare |

## Ce vede utilizatorul

1. **Facturi** are două file: **Emise** (lista de azi) și **Primite** (Număr · Data · Scadența · Furnizor · Valoare · TVA). Aceeași căutare, perioadă și filtru (client ↔ furnizor). Fără cipuri noi pe rând.
2. **Importă…**: alegi unul sau mai multe XML / ZIP (și zip cu zip-uri, ca exportul SPV); pe calculator și prin tragere peste listă. Nimic nu se deschide în editor.
3. **Fereastra după import** (o stare, 2 butoane): „3 fișiere ZIP · 15 facturi”, apoi rândurile cu număr: *Emise, adăugate* · *Primite, adăugate* · *Erau deja în listă* (gri) · *Nu s-au putut citi* (doar dacă > 0, cu numele fișierelor în ⋯/detalii). Butoane: Închide · „Vezi Primite” (sau „Vezi Emise”, după ce s-a adăugat mai mult).
4. **Export ZIP**: descarcă direct, fără fereastră, ce arată lista (fila curentă + filtrele). Toast: „4 facturi exportate · `facturi-RO12345674-2026-T4.zip`”. Listă goală → butonul inactiv.
5. **Factură primită** la clic: fișa doar citire din E2b (decizia 2 de acolo): date, articole, totaluri, atașamente, Tipărește / PDF, Descarcă XML (zip-ul SPV original, dacă există).

## Reguli de import

- **Emise / Primite** după CUI-ul din profil: furnizorul = firma → Emise; clientul = firma → Primite; niciunul → **Emise** (decizia 6). Fără CUI în profil: întrebarea din E2b („care e firma ta?”, propus CUI-ul cel mai des întâlnit ca furnizor).
- **Dubluri**: aceeași factură = același CUI furnizor + număr + dată (+ tip: factură / notă de credit). Dublura nu se suprascrie; se numără la „Erau deja în listă”. La o emisă existentă, un zip SPV adaugă doar „Trimisă ANAF ✓” și indexul (decizia 3 din E2b).
- **Emisele importate** nu ating contorul seriei (Numerotare) și nu pornesc recurențe; `origin: 'import'`.
- **Zip SPV** (`<index>.xml` + `semnatura_<index>.xml`): se păstrează zip-ul original (decizia 1 din E2b), pentru Descarcă XML și backup. Zip cu erori ANAF: se pune eroarea pe factura ei, dacă există.
- Fișiere care nu sunt facturi UBL/CII (alt XML, PDF) → „Nu s-au putut citi”. XML cu cod în texte: escapare ca azi (S1).
- Limită: fără limită artificială; import în tranzacții de câte 50, cu progres în buton („Import… 120/400”) peste 50 de facturi.

## Export

- `facturi-<CUI profil>-<perioadă>.zip`, perioada după filtru: `2026-12`, `2026-T4`, `2026`, sau `2026-10-01_2026-12-18`.
- În ZIP: `Emise/2026-10/<număr>.xml`… (sau `Primite/…` din fila Primite), cu XML-ul salvat (cel din memorie, identic byte cu byte). Nume de fișier curățat de `/ \ : * ? " < > |`; număr dublat → sufix `-2`.
- `facturi.csv`: separator `;`, zecimale cu virgulă, UTF-8 cu BOM. Coloane: număr, dată, scadență, client/furnizor, CUI, bază, TVA, total, monedă, încasat, rest, ANAF (la Primite fără încasat/rest/ANAF). Storno cu minus. Sume din `Big`, nu `Number`.
- Ciornele (nesalvate) nu intră.

## Date

- **Schema v3** (migrare cu test din `fixtures/db/v2.json`): sertar `received` și sertar `spvZips`, ca în E2b; `invoices` primește doar `origin: 'import'` (câmp existent).
- Backup / Sincronizare: includ `received` și `spvZips` (format v2, restaurarea acceptă v1). Îmbinarea la sincronizare: primitele ca ciornele (cea mai nouă), fără „Conflict”.

## În afara planului

Rapoartele E6 (carduri, pe luni, top clienți), PDF în ZIP, formate Saga/WinMentor, descărcarea automată din SPV, verificarea semnăturii MF, scadențe / „Plătită” la primite.

## Teste (`tests/app-import-export.spec.ts`, fixturi anonimizate, CUI 12345674 / RO76543210)

- Import: un XML, mai multe, un ZIP, zip cu zip-uri, zip SPV; Emise / Primite / altă firmă → Emise; dubluri o singură dată; fișier stricat numărat; fereastra cu numerele corecte; contorul seriei neschimbat.
- Emisă existentă + zip SPV → „Trimisă ANAF ✓”, fără dublură.
- Export: conținutul ZIP citit cu JSZip în test (foldere pe luni, XML identic, nume curățate, sufix la dublură); CSV parsat (`;`, virgulă, BOM, storno negativ, sume exacte); filtrul curent respectat; Primite separat.
- Migrare v2 → v3; backup + restaurare + sincronizare cu primitele.
- Securitate: XML cu cod (ca `securitate-xss.spec.ts`).
- Așezare la 1280 / 390 / 412: Emise cu butoanele, Primite, fereastra după import, ⋯ pe telefon, fișa primitei.
- Fiecare test nou dovedit că pică pe codul de dinainte.
