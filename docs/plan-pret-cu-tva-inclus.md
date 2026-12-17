# Plan: Preț cu TVA inclus (B2C)

Decis cu Marius pe 17.12.2026. Machete: https://claude.ai/artifact/EVM6MPuLv8W1y2viyydTAx (desktop 1280, telefon 412 și 390, calcul, tipărire).

## Decizii

1. **Comutator „Prețuri cu TVA inclus” pe toată factura**, în capul cardului „Articole”.
   - Starea implicită se salvează în profilul furnizorului.
   - La încărcarea unui XML pornește oprit.
   - Ascuns la furnizorul neplătitor de TVA (`isVATRegistered()`).
   - Pornit: etichetele devin „Preț cu TVA” și „Discount cu TVA”; „Total linie” = valoarea cu TVA.
   - **Fără** etichete cu prețul fără TVA pe articole.
   - Pe mobil, capul articolului pliat: `1 Bucată × 100,00 cu TVA · 21%`.
2. **Calcul ca la bonul fiscal** (`Big`, HALF_UP), pe fiecare articol:
   - `G = round2(cant × preț cu TVA − discount cu TVA)`
   - `TVA articol = round2(G × cotă / (100 + cotă))`
   - `N` (LineExtensionAmount) `= G − TVA articol`
   - preț fără TVA (PriceAmount) `= preț cu TVA / (1 + cotă)`, 6 zecimale (`DP_PRICE` are deja max. 6)
   - discount fără TVA `= discount cu TVA − round2(discount cu TVA × cotă / (100 + cotă))`
   - Pe cotă: TVA = Σ TVA articole; bază = Σ N. Total = Σ G exact (BR-CO-10/13/15 exacte).
   - Prețul cu TVA acceptă 2–4 zecimale. Cu 6 zecimale la prețul fără TVA, drumul înapoi e exact (82,644628 × 1,21 → 100,00).
   - În XML: TaxExclusiveAmount + TaxAmount = TaxInclusiveAmount = PayableAmount = Σ valori cu TVA (rotunjite pe articol, ca pe bon). Excepție: TVA scris de mână în defalcare.
3. **Reducerile și taxele pe factură** (cardul „Reduceri și taxe”) se scriu și ele cu TVA când comutatorul e pornit, cu aceeași regulă, pe cota rândului.
4. **Tipărire standard, compact și PDF** (`js/print.js`, `templates/print*.html`, `js/pdf.js`): coloana „Preț cu TVA” în plus, doar pe facturile făcute cu comutatorul pornit. Prețul fără TVA rămâne (obligatoriu, Codul fiscal art. 319), cu 4 zecimale la tipărire.
5. **Catalogul:** structura neschimbată. Salvează prețul fără TVA cu 6 zecimale și cota; cu comutatorul pornit, prețul cu TVA se reface la aplicare.
6. **Încărcare XML:** comutator oprit. Pornit manual → prețurile se reafișează cu TVA (`round2(net × (1 + cotă))`). La XML-uri din alte programe valoarea liniei poate varia cu 1 ban (acceptat).
7. **„Factură Nouă” cu „Păstrează clientul și articolele”** (trece prin `fillXmlFromForm` → `parseXML`): păstrează starea comutatorului și reface exact prețurile cu TVA. Fără bifă: starea din profil.
8. **Cote 0 / scutit** (Z, E, AE, K, O): preț fără TVA = preț cu TVA, TVA 0. Schimbarea cotei cu comutatorul pornit: prețul cu TVA rămâne, se recalculează prețul fără TVA.

## Verificat la ANAF

Validatorul public `webservicesp.anaf.ro/prod/FCTEL/rest/validare/FACT1`, 16–17.12.2026:

- **BR-CO-17** (TVA pe cotă vs bază × cotă): toleranță sub 1 leu (+0,99 trece, +1,50 pică). Simulare 200 facturi × 300 linii: diferență maximă 0,17.
- ANAF **nu** verifică cant × PriceAmount vs LineExtensionAmount (trece și la 1 leu diferență). Cu metoda bonului, la ~1 linie din 4 diferă cu 1 ban.

## Unde se schimbă

- `js/script.js`: azi cant × preț − discount e calculat separat în `calculateLineItemTotals`, `calculateTotals`, `calculateVATBreakdown`, `updateLineItems` (XML), `validateMath` și `collectInvoiceDataForBR`. **O singură funcție** pentru valoarea fără TVA + TVA-ul unei linii, folosită peste tot; la fel pentru reducerile/taxele de pe factură (`calculateChargeTotals`, `updateAllowanceCharges`).
- Indicatorul A11 de lângă „Total linie” (`validateMath`) folosește regula nouă (altfel marchează greșit diferența de 1 ban).
- Codul care completează prețul (catalog `_applyCatalogItem`, comutatorul, Factură Nouă) convertește când comutatorul e pornit.
- `js/mobile.js`: capul articolului pliat.
- Profilul furnizorului: câmp nou pentru starea implicită.
- `js/validation/br-ro.js`: regula **BR-CO-17** (eroare la ≥ 1 leu pe cotă), ca să prindă cazul extrem înaintea ANAF.

## Exemple (rezultat așteptat în XML)

| | Articole (cant × preț cu TVA, discount cu TVA) | Rezultat |
|---|---|---|
| Ex1 21% | Abonament 1 × 100,00; Cablu 2,5 × 19,99; Cafea 0,75 × 33,33, discount 5,00 | N 82,64 / 41,31 / 16,53; TVA 17,36 / 8,67 / 3,47; bază 140,48, TVA 29,50, total 169,98 |
| Ex2 11% | Carte 3 × 49,90; Brânză 1,333 × 12,49, discount 2,00; Pâine 7 × 3,99 | bază 173,22, TVA 19,06, total 192,28 |
| Ex3 11% + 21% | Pizza 2 × 45,50 (11%); Bere 3 × 12,99 (21%); Desert 1 × 17,90, discount 1,79 (11%); Ambalaj 5 × 0,49 (21%) | 11%: bază 96,49, TVA 10,62; 21%: bază 34,23, TVA 7,19; total 148,53 |

## Teste (obligatorii)

- Test nou în `test/e2e/tests/` (fixturi anonimizate, CUI 12345674 / RO76543210): cele 3 exemple + egalitatea bază + TVA = total = Σ cu TVA în XML, schimbarea cotei, cote 0/scutit, încărcare XML + comutator, Factură Nouă cu „Păstrează”, catalog, reduceri pe factură, coloana la tipărire/PDF. Dovedit că pică pe codul vechi (`git show HEAD:<fișier>`, apoi restaurare). Rând în `test/e2e/COVERAGE.md`.
- `anaf-validare-reala.spec.ts`: cel puțin Ex3 validat real la ANAF.
- `br-fresh.spec.ts`: comutatorul, catalogul și Factură Nouă.
- `visual/visual.spec.ts`: stări noi la 1280, 390×844 și 412×915; capturile privite înainte de commit.
- `bash test/run.sh` 100% verde → release cu skill-ul deploy-efactura → CHANGELOG.md, COVERAGE.md, bifă în TODO.md și `/workspace/claude-agent/TODO.md`.
