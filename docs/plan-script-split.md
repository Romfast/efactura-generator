# Împărțirea `js/script.js` — plan

Analiză Fable, 19.12.2026, după beta-85 (script.js ≈ 5.056 linii). Nimic din plan nu schimbă comportamentul; fiecare pas e un release separat, cu `bash test/run.sh` 100% verde.

## Cum comunică modulele
- **Importuri într-o singură direcție, pe straturi.** Niciun modul nu importă din `script.js`; `script.js` importă tot. Nodul era `updateTotals` (cheamă `computeInvoice`, `validateMath`, `_updateBRPanel`), care, odată coborâte, lasă toate apelurile în jos.
- **`state.js`**: un singur obiect `S = { invoice, originalTotals, manualVatRows, xmlOrig, unsaved }` + `markDirty()`, `setXmlOrig()` (obiect: un `let` importat nu se poate reatribui). Starea multi-fișier rămâne privată în `files.js`; `_receiverOk` / `_probing` în `script.js`.
- **Spre `js/app/`**: neschimbat — `window.efacturaApi` + evenimentele `efactura:*`.
- **`data-click`**: funcțiile rămân pe `window`; fiecare modul se termină cu un `Object.assign(window, {…})`. Fără registru, fără event bus, fără obiect de context.
- **Ordinea pornirii**: modulele mutate nu pun `DOMContentLoaded`; exportă `initX()`, chemat din `script.js` în ordinea de azi.

## Modulele țintă
| Modul | Ce | ~linii | Importă |
|---|---|---|---|
| `state.js` | `S`, `markDirty`, `setXmlOrig` | 30 | — |
| `totals.js` | `inclVat`, `vatPart`, `netPrice`, `grossPrice`, `lineAmounts`, `chargeAmounts`, `computeInvoice`, `validateMath`, `isVATRegistered`, `isEmptyLineItem` | 255 | — |
| `br-panel.js` | erori pe câmp CIF/IBAN, `collectInvoiceDataForBR`, `_updateBRPanel` | 315 | totals |
| `xml-write.js` | `createEmptyInvoice`, `fillXmlFromForm`, `update*(xmlDoc)` | 795 | totals |
| `form.js` | articole, reduceri, rânduri TVA, plată, totaluri, TVA inclus, monedă, `handleStorno`, `validateForm` | 1.450 | state, totals, br-panel, xml-write |
| `xml-read.js` | `parseXML`, `populate*`, totalurile originale | 415 | state, form, totals, br-panel |
| `files.js` | încărcare fișier(e), bara laterală, drag & drop | 300 | state, xml-read, form |
| `new-invoice.js` | Factură Nouă, numerotare, an nou, profil furnizor | 355 | state, form, xml-read, xml-write, totals |
| `suggest.js` | sugestii (catalog, adresar), salvare în catalog | 190 | form, totals |

Rămâne în `script.js` (~900): pornirea, `initializeUI`, Salvează / Generează XML / Diferențe, butoanele ANAF și PDF, tipărirea, meniurile, `efacturaApi`. `formatter.js` exportă și o instanță `formatter`.

## Ordinea (câte un release)
0. ✅ beta-86. Ștergeri (mai jos) + importurile din mijlocul fișierului urcate sus.
1. ✅ beta-86. `totals.js` — nu depinde de nimic. Risc minim.
2. ✅ beta-87. `dom.js` primește `_runInlineAction` + `handleError`; instanța `formatter`.
3. ✅ beta-87. `br-panel.js` — depinde doar de totals.
4. ✅ beta-87. `xml-write.js` — fără stare; cel mai mare câștig la cel mai mic risc.
5a. ✅ beta-88. `state.js` — redenumiri mecanice (~65) întâi pe loc în `script.js`.
5b. ✅ beta-88. `form.js` — mutare întreagă, nu pe bucăți. Risc mediu.
6. ✅ beta-88. `xml-read.js`. Risc mediu.
7. ✅ beta-88. `files.js`, `new-invoice.js`, `suggest.js` — frunze, câte unul.

Se poate opri după pasul 6: grosul câștigului e deja luat.

## Ce nu se mută
`form.js` nu se sparge mai departe (articole / reduceri / TVA împart `updateTotals` și renumerotarea: ~20 importuri încrucișate). Butoanele ANAF / PDF, meniurile și `initializeUI` rămân în `script.js` (legătura dintre toate).

## Cod mort / dublat (verificat: apar doar la definiție)
- Șterse: `getDisplayValue`, `updateVATDisplay`, `roundNumber`, `getExchangeRate`, aliasul `calculateTotals`, `vatRates`, `_wireIBANValidation`.
- `_currentXMLStringCore` repetă `fillXmlFromForm` rând cu rând → cheamă `fillXmlFromForm` (păstrează serializarea proprie: ce pleacă la ANAF nu trece prin `formatXML`).
- `storeOriginalTotals` / `restoreOriginalTotals` rulează de două ori la încărcare (și în `populateBasicDetails`) → o dată.
- Gărzile `typeof validateMath === 'function'` (4) sunt mereu adevărate.
- De verificat: bucla de la pornire peste `.line-item` (pagina statică nu are articole).
