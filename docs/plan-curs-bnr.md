# Plan: Curs BNR automat

Decis cu Marius pe 18.12.2026. Macheta: https://claude.ai/artifact/24maupYJxsc49K6SUHRB9L (varianta **A**).
Implementarea: sesiune nouă, după „Cum se lucrează la o etapă” din `docs/plan-aplicatie-portabila.md`.

## Decizii (nu se rediscută)

1. **Automat (A).** Cursul se completează singur din BNR; sub câmp, un rând mic gri „BNR, 09.03.2026” (data cursului folosit). Scris de mână, rămâne al omului și rândul dispare. Fără buton, fără ↻.
2. **Ce curs:** ultimul publicat de BNR **înainte** de data facturii (art. 290 Cod fiscal: „ultimul curs comunicat … anterior datei” exigibilității). Factură din 10.03.2026 → cursul din 09.03.2026; luni → cel de vineri; după o sărbătoare → ultimul de dinainte.
3. **Monedă TVA = RON singură** când Monedă Factură devine alta decât RON (BR-RO-030); câmpul de curs apare și se completează. Înapoi la RON → Monedă TVA se golește dacă era pusă automat, câmpul de curs dispare (ca azi).
4. **Altă dată:** la schimbarea Datei Emiterii se ia cursul noii date, doar dacă cursul e cel din BNR (are rândul „BNR, …”). Unul scris de mână nu se atinge.

## Server: `receiver.php?action=bnr&data=2026-03-10&moneda=EUR`

- Fără autentificare, ca `cif` (date publice), înainte de verificarea IP.
- Sursa: `https://curs.bnr.ro/files/xml/years/nbrfxrates<an>.xml` (anul datei; pentru ianuarie și anul dinainte, ca să existe „ultimul înainte”). Cache pe disc în `temp/bnr/`: anul curent o zi (sau până apare cursul de azi după 13:00), anii trecuți pentru totdeauna.
- Răspuns: `{"moneda":"EUR","curs":"4.9775","data":"2026-03-09"}` (cursul ca text, exact cum e la BNR; `multiplier` aplicat ca text, ex. HUF 100 → `curs` pentru o unitate, calculat cu `Big` în pagină sau cu `bcdiv` în PHP, fără float). Fără curs (monedă necunoscută, dată prea veche): 404 cu `error`. BNR indisponibil: 502.
- Validare intrare: `data` `\d{4}-\d{2}-\d{2}` reală, nu în viitor (azi: tot ultimul înainte de azi), `moneda` `[A-Z]{3}`, altfel 400.
- Limită ca la `log`: nu e nevoie (răspunsul vine din cache), dar un apel la BNR cel mult o dată pe oră per an lipsă.

## Pagină

- Modul nou `js/bnr.js` (nu în `script.js`), importat de `script.js`; câmpul `exchangeRate` rămâne în `addExchangeRateField()`.
- Când se cere cursul: Monedă Factură schimbată (alta decât RON), Data Emiterii schimbată (doar dacă cursul e din BNR), Factură Nouă / profil cu moneda în valută. **Nu** la încărcarea unui XML: cursul din XML rămâne (e considerat scris de mână).
- Valoare completată prin cod → recalcul total (TVA în RON, erori BR): `br-fresh.spec.ts` primește cazul (afișat == recalculare forțată).
- Sumele cu `Big`/`parseStrict`, fără `parseFloat` (`test/reguli.sh`).
- Fără `receiver.php` (GitHub Pages), fără internet sau eroare: câmpul rămâne cum e (de completat de mână), fără rând „BNR”; niciun mesaj în plus.
- Subsolul „Date și confidențialitate” primește rândul **Curs BNR** (trimite data și moneda prin `receiver.php` la `curs.bnr.ro`). Testul `confidentialitate.spec.ts` se schimbă pentru rândul nou: **se întreabă înainte** (regula testelor vechi).

## Teste

- `tests/curs-bnr.spec.ts` (receiver simulat cu `page.route`): EUR → Monedă TVA RON + curs + „BNR, 09.03.2026”; luni → vineri; schimbarea datei ia cursul nou; scris de mână → nu se mai schimbă și rândul dispare; înapoi la RON; XML încărcat cu curs → neatins; fără receiver / eroare → câmp gol, fără rând; XML generat cu TaxCurrencyCode RON și TVA în RON exact (`Big`).
- `receiver-bnr` (`php -S` pe o copie, ca `receiver-limite`): sursa BNR dintr-un fișier de test (variabilă de mediu pentru URL-ul sursei), ultimul înainte de dată, weekend, ianuarie → anul trecut, HUF cu multiplicator, 400/404/502, cache-ul.
- Live doar cu `RUN_ANAF_LIVE=1`.
- Așezare la 1280 / 390 / 412: câmpul cu rândul „BNR, …” (Detalii Factură și pasul Document pe telefon).
- Fiecare test nou dovedit că pică pe codul de dinainte.

## În afara planului

Curs BCE, cursul băncii comerciale (art. 290 alin. 2), încasări în valută, diferențe de curs.

## Am ales eu (implementare, 18.12.2026, beta-77)

- **Cursul din XML** nu e scris în XML (CIUS-RO): la încărcare se calculează din cele două TaxTotal (TVA RON / TVA în valută, 4 zecimale) și e considerat scris de mână. Înainte câmpul nici nu apărea, iar TVA-ul în RON ieșea cu cursul 1.
- **Schimbarea Monedei Factură** cere cursul noii monede și peste unul scris de mână (moneda s-a schimbat, cursul vechi nu mai e bun). Un curs BNR al altei monede se golește cât se așteaptă răspunsul.
- **Câmpul de curs pornește gol** (nu 1), ca fără receiver să rămână „de completat de mână”.
- **Cache**: fișierul anual e „complet” pentru o cerere dacă are deja cursul din ziua dinaintea facturii, sau e un an trecut descărcat după 1 ianuarie următor; altfel se cere din nou, cel mult o dată pe oră pe an (marcaj `temp/bnr/nbrfxrates<an>.try`, și pentru anii lipsă). BNR căzut → ce era în cache.
- **Teste vechi schimbate** (cu acordul lui Marius, 18.12.2026): `currency.spec` (EUR, minuscule) și `ui-buttons-form` (număr + monedă) primesc cursul BNR simulat (`mockBnr` în `helpers/ui.ts`); testul EUR așteaptă și al doilea TaxTotal, în RON. `confidentialitate.spec` nu s-a schimbat: rândul Curs BNR are test nou în `curs-bnr.spec.ts`.
- Fixturile BNR stau ca `fixtures/bnr/*.bnr` (nu `.xml`: round-trip-ul ANAF ia toate `.xml`-urile din fixtures drept facturi).
