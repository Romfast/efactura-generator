# Diff XML (A15) — plan

**Făcut în 0.9-beta-84** (`js/xmldiff.js`, teste `test/e2e/tests/xml-diff.spec.ts`). Pe desktop: **buton împărțit**, „XML” descarcă dintr-un clic (testele vechi cer asta), „▾” de lângă el deschide meniul. Pe telefon (decis cu Marius): cu un fișier încărcat, XML din bara de jos devine „XML ▾” și deschide meniul; testul vechi `mobile.spec` „exact un buton Salvează XML” descarcă acum din meniu.

Decis cu Marius, 19.12.2026. Machetele (capturi peste aplicația reală): `diff-A-unul-sub-altul.png`, `diff-B-alaturi.png`, `diff-telefon.png` (trimise în conversație; se refac cu `test/e2e/visual`).

## Ce face
La o factură **încărcată dintr-un XML** și modificată: diferența, rând cu rând, între fișierul încărcat și XML-ul pe care l-ar genera aplicația acum (ca un diff de cod). Înlocuiește varianta respinsă „tabel de câmpuri” (prea încărcată).

## Decizii
| Întrebare | Decis | Respins |
|---|---|---|
| Afișare | **A: unul sub altul**, cu comutator spre **B: alături** pe desktop; pe telefon doar A | doar A; doar B |
| Intrare | **Butonul XML devine „XML ▾”** (ca PDF ▾): „Generează XML” + „Diferențe față de <fișier>.xml”; a doua doar la factură încărcată din XML. Fără fișier încărcat, XML rămâne un clic | link sub Total; în PDF ▾ |

## Cum
- Originalul se trece prin același `formatXML` ca XML-ul generat, ca diferențele de indentare să nu apară; diferențele reale de scriere (ex. `2` → `2.000`) apar — arată ce rescrie aplicația.
- Diff pe rânduri (LCS, fără bibliotecă nouă), blocuri cu 1 rând de context, titlul blocului din primul element schimbat (Data scadenței, TVA, Totaluri, Articolul N).
- Antet: fișierul → „XML-ul de acum”, − N / + N rânduri. Jos: Unul sub altul / Alături, „Tot fișierul”, Descarcă diff, Închide.
- Originalul încărcat se ține în memorie (al fișierului deschis; la sidebar multi-XML, al fiecăruia).

## Teste
Diff gol la factura neschimbată; scadența schimbată → un bloc cu −/+; articol adăugat; comutatorul; pe telefon doar A; intrarea lipsește fără XML încărcat. Stare nouă în `visual.spec.ts` (1280, 390, 412).
