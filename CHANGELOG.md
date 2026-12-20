# Changelog

## 0.9-beta-97 - 20.12.2026

### Added
- Articole: câmpurile numerice (Cantitate, Preț, Discount, cote) selectează tot textul la focus, ca o valoare nouă să-l înlocuiască direct.
- Articole: Cantitate, Preț și Discount au săgeți ▲▼ în câmp și tastele ↑↓ (pas 1, Shift = 10). Prețul și discountul nu scad sub 0; cantitatea da (storno).

### Changed
- Telefon, articol deschis: Preț și TVA pe același rând (ca Cantitate și UM); Discount și Cod motiv reducere vin după ele.

### Fixed
- Coduri de identificare la articol (telefon): ✕ nu mai acoperă marginea câmpului.

## 0.9-beta-96 - 20.12.2026

### Changed
- Totaluri: restrânsă, defalcarea TVA arată doar „Total TVA” (fără titlu și fără rezumatul cotelor). Clic pe „Total TVA ▼” deschide defalcarea (cote, Adaugă Cotă TVA, Recalculează); „▲” o închide.

## 0.9-beta-95 - 20.12.2026

### Changed
- „Tip Factură” stă după „Mai multe” în Detalii Factură (aproape toate facturile sunt 380). Un alt tip (381 notă de credit, 384, 389) rămâne la vedere.
- Telefon, pasul Verificare: secțiunile opționale goale (Text adițional, Livrare, Reduceri) sunt cipuri mici pe un rând, ca pe desktop; totalul încape pe ecran.

### Fixed
- Client din altă țară UE (livrare intracomunitară): codul TVA cu prefix străin (DE…, FR…) nu mai e „CIF invalid” și nu mai dă BR-RO-002; se verifică doar forma (prefix + 2–12 caractere). „Caută” spune că ANAF caută doar firme din România.
- Validarea ANAF la client străin: ERRIdentif („nu a fost identificat cui cumparator”) e explicată: validarea ANAF nu are opțiunea extern; factura se trimite în SPV cu extern=DA.

## 0.9-beta-94 - 20.12.2026

### Fixed
- Categoria E (scutit) fără motivul scutirii: apare acum ca eroare în panou și în bara de jos (BR-E-10, ca la ANAF). Înainte Generează XML oprea factura fără să spună de ce, iar Validare ANAF o respingea.

### Changed
- Lista Țară arată numele țării și codul, ordonate după nume („Germania (DE)”, „România (RO)”), ca la județe. În XML rămâne codul.
- Validare ANAF și PDF ANAF: erorile ANAF apar câte una pe rând, lizibile: „BR-IC-02: <mesajul aplicației în română>” când aplicația are aceeași regulă, altfel textul ANAF fără „tipAssert / localizareEroare”. Înainte: textul brut, tăiat la 200 de caractere.

### Tests
- Matrice categorii TVA la ANAF real (anaf-categorii): S, Z, E, AE, K, G, O × furnizor cu/fără RO × client cu/fără RO; „fără erori în aplicație” trebuie să însemne „ANAF acceptă”.

## 0.9-beta-93 - 20.12.2026

### Fixed
- Linii cu TVA categoria K (livrare intracomunitară): aplicația cere acum, ca ANAF, cod TVA cu prefixul țării și la furnizor, și la client (BR-IC-02). Înainte arăta „fără erori”, iar ANAF respingea factura. La fel pentru categoria G (export): furnizorul cu cod TVA cu prefix (BR-G-02).

## 0.9-beta-92 - 19.12.2026

### Added
- Salvare automată pentru o factură deja salvată în lista Facturi: la 1 secundă după ultima modificare se rescrie singură, iar butonul arată „Salvată”. Nu se salvează singure: o factură nouă (până la prima Salvează), o factură căreia i-ai schimbat numărul și una marcată „Trimisă ANAF” (acolo rămâne Salvează, cu întrebarea de confirmare).

### Fixed
- „Folosește profil”, „Caută” (ANAF) și alegerea unui produs din catalog nu marcau factura ca modificată: pe o factură salvată butonul rămânea „Salvată” și modificarea nu se salva.
- Breadcrumb: arată mereu numărul din formular (și la XML din fișier, ciornă, Factură Nouă, Duplică, Stornează), actualizat la tastare; „Factură nouă” doar când câmpul e gol. Testele vechi `app-crumb`, `app-adresar` (2) și `app-storno` schimbate cu acordul lui Marius.

### Changed
- Butoanele de profil de la Furnizor (Salvează / Folosește / Șterge profil) au iconiță deasupra textului, ca celelalte unelte; pe telefon, albe pe titlul verde.

## 0.9-beta-91 - 19.12.2026

### Changed
- Telefon: Deschide XML, Factură Nouă și Stornează rămân doar iconițe (numele lor îl citește în continuare cititorul de ecran), iar „Facturi” din breadcrumb nu mai are iconiță în față. Numărul facturii (ex. RFT 20260006) încape întreg pe rând, la 390 și 412.

## 0.9-beta-90 - 19.12.2026

### Changed
- Antet mai scund: rămân doar ☰, logo și „Editor eFactura”. Deschide XML, Factură Nouă și Stornează trec pe rândul cu „Facturi › număr”, în dreapta, ca unelte cu iconiță deasupra și text dedesubt (ca Salvează / XML / PDF). Pe calculator butonul de deschidere se numește acum tot „Deschide XML”. În lista Facturi: Deschide XML și Factură Nouă, lângă „← număr”.
- Subsolul pornește din stânga, aliniat cu formularul.

## 0.9-beta-89 - 19.12.2026

### Changed
- Subsol pe un singur rând, pe desktop și pe telefon: logo Romfast, versiune, „Date și confidențialitate”, „Aplicații online”. Fără linia punctată sub logo. Tabelul „Date și confidențialitate” se deschide dedesubt, ca până acum.

## 0.9-beta-88 - 19.12.2026

### Changed
- Cod (`docs/plan-script-split.md`, pașii 5–7, planul încheiat), fără schimbări de comportament: `state.js` (starea comună `S`: factura, totalurile din XML, fișierul original, „nesalvat”), `form.js` (articole, reduceri, rânduri TVA, plată, totaluri, TVA inclus, curs, Stornează, validare), `xml-read.js` (`parseXML`, `populate*`), `files.js` (un fișier / ZIP / mai multe, bara laterală, drag & drop), `new-invoice.js` (Factură Nouă, numerotare, an nou, profil furnizor), `suggest.js` (sugestii din catalog). Importuri într-o singură direcție: niciun modul nu importă din `script.js`. script.js: 3.595 → 860 linii (5.539 la început).

## 0.9-beta-87 - 19.12.2026

### Changed
- Cod (`docs/plan-script-split.md`, pașii 2–4), fără schimbări de comportament: `js/xml-write.js` (formular → XML: `createEmptyInvoice`, `fillXmlFromForm`, toate `update*`), `js/br-panel.js` (erorile pe câmp CIF/IBAN și panoul BR/CIUS-RO); `dom.js` primește dispecerul `data-click` / `data-change` și `handleError`; `formatter.js` exportă instanța `formatter`. script.js: 4.729 → 3.595 linii.

## 0.9-beta-86 - 19.12.2026

### Changed
- Cod (`docs/plan-script-split.md`, pașii 0 și 1), fără schimbări de comportament: calculul facturii (valorile pe linie și pe reducere, totalurile, defalcarea TVA, verificarea A11) mutat din `js/script.js` în `js/totals.js`, care nu depinde de script.js. Șterse 7 funcții/variabile nefolosite; `_currentXMLString` (Validare / PDF ANAF) folosește acum `fillXmlFromForm` în loc de o copie rând cu rând; totalurile originale nu se mai calculează de două ori la încărcare; importurile din mijlocul fișierului urcate sus. script.js: 5.056 → 4.729 linii.

## 0.9-beta-85 - 19.12.2026

### Changed
- Cod: din `js/script.js` (5.539 → 5.056 linii) mutate în module separate, fără schimbări de comportament: `dates.js` (datele zz.ll.aaaa, calendarul), `locations.js` (țară / județ / sector), `identifications.js` (identificatorii pe articol), `dom.js` (notificările și escapeHtml). Scoase importurile nefolosite și blocul `module.exports` (cod mort într-un modul ES).

## 0.9-beta-84 - 19.12.2026

### Added
- **Diferențe XML** (A15): la o factură încărcată dintr-un fișier XML, **XML ▾ → Diferențe XML** arată, rând cu rând, ce s-a schimbat între fișier și XML-ul pe care l-ar genera aplicația acum (ca un diff de cod): rândurile scoase cu roșu, cele noi cu verde, partea schimbată îngroșată, blocuri cu titlu (Data scadenței, TVA, Totaluri, Articolul 1 · Produs…). Comutator **Unul sub altul / Alături**, **Tot fișierul**, **Descarcă diff**.
- „XML” rămâne un clic (descarcă); săgeata ▾ de lângă el apare doar cu un fișier XML încărcat. Pe telefon: cu un fișier încărcat, XML din bara de jos devine „XML ▾” (Generează XML / Diferențe XML); diferențele doar unul sub altul.
- Cu mai multe fișiere (bara laterală), diferențele sunt față de fișierul activ, așa cum a fost încărcat.

## 0.9-beta-83 - 19.12.2026

### Fixed
- **Stornează** (antet) pe o factură deschisă: nega sumele pe aceeași factură, cu același număr; Salvează rămânea „Salvată” (inactiv), iar o salvare ar fi înlocuit originalul în memorie. Acum face o factură nouă de storno, ca ⋯ Stornează din listă: referință la factura stornată, data de azi, sume negative, nesalvată (Salvează activ, „Factură nouă”).
- Numărul storno-ului: următorul din ⚙ Numerotare dacă factura e din seria aplicației; altfel (XML din alt program, ex. ROA) **același număr + „S”** (TST 0001 → TST 0001S).
- Banda „Storno pentru TST 0001 din 10.03.2026”: buton care comută între numărul următor și numărul cu S; **Renunță** pune la loc factura stornată, cum era (și „Salvată”, dacă era).

## 0.9-beta-82 - 19.12.2026

### Changed
- Teste: `openApp` așteaptă și pornirea modulului `js/app/` (`window.efacturaApp.ready`). Trei teste picau uneori sub încărcarea suitei pentru că lucrau înainte ca aplicația să termine pornirea: app-pwa „după o deschidere” (copia fără internet neîncepută → `main.css` lipsă), app-adresar „de dinainte de E3” (completarea adresarului rula peste factura scrisă de test), app-sincronizare (`persist` încă necerut). Verificate: offline 60/60 cu 10 rulări în paralel, adresar + sincronizare 208/208. Fără schimbări vizibile.

## 0.9-beta-81 - 19.12.2026

### Changed
- Cod: numerotarea (serie + an + contor în localStorage) mutată din `js/script.js` în `js/numbering.js`; previzualizarea din ⚙ Numerotare folosește aceeași funcție de formatare (nu o copie). `script.js`: 5.525 → 5.488 linii. Fără schimbări vizibile.

## 0.9-beta-80 - 19.12.2026

### Fixed
- Fără internet → cu internet: „Caută” (ANAF) și butoanele Validare / PDF ANAF nu mai apăreau dacă aplicația pornise fără rețea (sau cu rețeaua telefonului încă în reconectare), uneori nici după reîncărcare. Verificarea `receiver.php` se făcea o singură dată, la pornire; acum se reia la revenirea internetului, la revenirea în aplicație și după 5 / 15 / 45 s, până răspunde.

### Changed
- Cod: listele de coduri UBL / ANAF mutate din `js/script.js` în `js/codes.js`, funcțiile XML (citire, scriere, formatare, Invoice ↔ CreditNote) în `js/xml.js`; scos `resolver` (nefolosit). `script.js`: 5.818 → ~5.525 linii. Fără schimbări vizibile.

## 0.9-beta-79 - 19.12.2026

### Fixed
- Telefon (Android): după scris într-un câmp, închiderea tastaturii cu ⌄ lăsa câmpul în focus și bara de jos (Salvează, XML, Continuă) rămânea ascunsă până la o nouă deschidere și închidere a tastaturii. Acum bara se ascunde doar cât e deschisă tastatura (`visualViewport` mai scund cu peste 150px), nu cât timp câmpul e în focus.

## 0.9-beta-78 - 19.12.2026

### Added
- **Rapoarte** (E6, `docs/plan-aplicatie-portabila.md` § E6, macheta https://claude.ai/artifact/MATYzaQ8PQmGCKTaY35MjX, varianta B): ☰ → Rapoarte. Perioadă: luna, luna trecută, trimestrul, trimestrul trecut, anul, anul trecut, interval. Patru carduri: **Facturat** (cu încasat și sold), **TVA colectată** (pe cote), **TVA deductibilă** (din facturile primite), **TVA de plată** = colectată − deductibilă, „până la 25” ale lunii de după perioadă. Dedesubt: tabelul pe luni (Facturi, Bază, TVA, Total, rând de total) și top clienți cu bare (primii 4 + „Alți N clienți”).
- Facturile în valută intră în RON, la cursul din factură (TVA în RON / TVA în monedă); cele fără TVA în RON rămân în afara totalurilor și apar numărate, cu numerele lor. Notele de credit / storno scad.
- **„Tipărește / PDF”**: raportul pe o pagină A4 (firma, perioada, totalurile, TVA pe cote emise și primite, pe luni cu încasat, top clienți cu CUI), într-o fereastră separată. Pe telefon în ⋯. Exportul ZIP rămâne în Facturi.

## 0.9-beta-77 - 18.12.2026

### Added
- **Curs BNR automat** (`docs/plan-curs-bnr.md`, macheta https://claude.ai/artifact/24maupYJxsc49K6SUHRB9L, varianta A). Monedă Factură în valută → Monedă TVA devine RON singură (BR-RO-030) și cursul se completează cu ultimul curs BNR publicat **înainte** de Data Emiterii (art. 290 Cod fiscal: factură din 10.03 → cursul din 09.03, luni → cel de vineri). Sub câmp, rândul mic „BNR, 09.03.2026”. Scris de mână, cursul rămâne al omului și rândul dispare. Altă Dată a Emiterii → cursul noii date (doar dacă era din BNR). Înapoi la RON → Monedă TVA se golește dacă fusese pusă automat. Factură Nouă păstrând o factură în valută → cursul de azi.
- `receiver.php?action=bnr&data=AAAA-LL-ZZ&moneda=EUR` (fără autentificare, ca `cif`): fișierul anual BNR păstrat în `temp/bnr/`, cerut din nou cel mult o dată pe oră; HUF/JPY (multiplicator 100) → cursul pentru o unitate, fără float. 400 / 404 / 502. `ANAF_BNR_URL` schimbă sursa (teste).
- Subsolul „Date și confidențialitate”: rândul **Curs BNR** (data facturii și moneda, prin `receiver.php`, la BNR).

### Fixed
- XML încărcat cu Monedă TVA diferită: câmpul Curs Valutar nu apărea, iar la salvare TVA-ul în RON ieșea egal cu cel în valută (curs 1). Acum câmpul apare cu cursul din XML (TVA RON / TVA, 4 zecimale), fără cerere la BNR.

### Modifications
- Câmpul Curs Valutar pornește gol (nu 1); fără `receiver.php` (GitHub Pages) sau la eroare rămâne de completat de mână, fără mesaj.

## 0.9-beta-76 - 18.12.2026

### Added
- **Import și export XML în ZIP** (`docs/plan-import-export-zip.md`, macheta https://claude.ai/artifact/NBjdUYh68ETSQ5bR6eGi6m). Pagina Facturi are file **Emise / Primite** (Primite: Număr · Data · Scadența · Furnizor · Valoare · TVA, aceeași căutare, perioadă și filtru pe furnizor).
- **„Importă…”**: unul sau mai multe XML-uri sau ZIP-uri (și zip cu zip-uri, zip-urile din SPV), sau trase peste listă. Furnizorul = firma → Emise, clientul = firma → Primite, altfel Emise; fără CUI în profil întreabă firma (propune CUI-ul cel mai des întâlnit). Dublurile (CUI furnizor + număr + dată + tip) nu se suprascriu; o emisă existentă + zip-ul ei din SPV primește doar „Trimisă ANAF ✓” și indexul; răspunsul ANAF cu erori pune „Respinsă ANAF” pe factura lui. Nimic nu se deschide în editor, numerotarea nu se schimbă. Fereastra după import: câte emise, primite, erau deja, nu s-au putut citi (cu numele). Peste 50 de facturi, progresul în buton.
- **„Export ZIP”** pe fila și filtrul curent: `facturi-RO<CUI>-<perioadă>.zip` cu `Emise/2026-10/<număr>.xml` (XML-ul salvat, identic) și `facturi.csv` (`;`, virgulă, UTF-8 cu BOM, storno cu minus, sume din `Big`).
- **Fișa facturii primite** (clic pe rând): date, articole, totaluri, atașamente descărcabile, „Tipărește / PDF”, „Descarcă XML” (zip-ul original din SPV, dacă există).
- Pe telefon, Importă / Export ZIP în ⋯ de lângă file.
- Baza trece la schema 3 (sertarele `received` și `spvZips`); Backup, Restaurează și Sincronizarea le iau și pe ele (formatul backup rămâne 2).

### Fixed
- Nota de credit 381 cu sume pozitive (cum vine din SPV) mărea soldul facturii stornate în loc să-l scadă.

## 0.9-beta-75 - 18.12.2026

### Added
- Subsolul **„Date și confidențialitate”** (decis 17.12.2026, `docs/analiza-server-spv.md`): un clic deschide sub subsol ce rămâne în browser (facturi, clienți, produse, ciornă; fișierele, Backup, Sincronizare) și ce trimite fiecare buton (Caută CIF, Validare/PDF ANAF, erorile din pagină), cu adresa reală a `receiver.php`. Pe GitHub Pages: „Indisponibile aici” și „Nu se trimite nimic nicăieri”.

### Fixed
- TVA în moneda TVA (XML și tipărire) rotunjit exact cu `Big`: 47.50 × 4.0100 = 190.48 (era 190.47 cu `Number`).
- Tipărirea compactă: reducerea / taxa sub 1 leu (ex. 0,50) nu mai e ascunsă.
- Meniul PDF ▾ cu pagina derulată la capăt (laptop): se deschide deasupra, întreg pe ecran; jumătatea de jos (Standard / Compact, Model) nu se putea alege.
- Sugestiile (catalog la Denumire, adresar la client) nu se mai deschid după ieșirea din câmp: pe un calculator încărcat lista rămânea peste „Detalii Suplimentare”.

### Changed
- Fără `parseFloat` în `js/`: totul prin `numeric.js` (`parseStrict` / `Big`). `test/reguli.sh` (în `test/run.sh` și pe GitHub) pică dacă reapare `parseFloat(` sau dacă `js/vendor/` trece de 256 KB gzip (azi 181 KB).

## 0.9-beta-74 - 18.12.2026

### Added
- Erorile JavaScript din pagină ajung în `error_log`-ul serverului (`receiver.php?action=log`): mesajul, fișierul și rândul, primele rânduri din stivă, versiunea și browserul. Doar erorile paginii (nu ale extensiilor), fiecare o dată, cel mult 5 pe deschidere și 60 pe oră pentru tot site-ul (`ANAF_LOG_PER_HOUR`); textul e scurtat și fără rânduri noi, ca să nu poată falsifica alte linii din log. Pe GitHub Pages (fără `receiver.php`) nu se trimite nimic.

### Security
- `receiver.php` primește cel mult 10 MB (validare ANAF, PDF ANAF, upload): peste, răspunde 413 fără să trimită ceva la ANAF.
- Upload: XML-urile vechi din `temp/` se șterg la fiecare upload (înainte doar la un GET); cu `temp/` plin (200, `ANAF_TEMP_MAX_FILES`) răspunde 503. Numele fișierelor sunt aleatoare (`random_bytes`), nu din ceas (`uniqid`, se putea ghici).

## 0.9-beta-73 - 18.12.2026

### Added
- „Caută” (CIF) spune și starea firmei de la ANAF, într-un rând sub Cod TVA (macheta B, https://claude.ai/artifact/8h2ETpugMBzKJVyUDUN4MP): **„Inactivă fiscal din 01.02.2024 (ANAF)”** sau **„Radiată din …”** (portocaliu) și **„TVA la încasare”** (gri). Rândul rămâne cât timp CIF-ul e același și dispare la alt CIF sau la Factură Nouă; mesajul de după „Caută” e portocaliu pentru o firmă inactivă sau radiată. Doar avertisment: nu blochează nimic și nu intră în XML. La Furnizor și la Client.
- `receiver.php` întoarce în plus `inactiv`, `dataInactivare`, `dataRadiere`, `tvaIncasare` (din `stare_inactiv` și `inregistrare_RTVAI` ale ANAF v9).

## 0.9-beta-72 - 18.12.2026

### Added
- **Sincronizare** în meniul ☰, în locul ferestrei „Backup / Restaurare” (`docs/plan-sincronizare.md`, macheta v3 https://claude.ai/artifact/YPGPZhMgRxSZQhyRhZWQ3B). O singură fereastră, la fel peste tot:
  - Calculator (Chrome, Edge, Opera): **Alege folderul…** (un folder din OneDrive, Google Drive sau Dropbox), apoi **Sincronizează**. Aplicația scrie singură `efactura-sync/RO<CUI>/<dispozitiv>/<dată-oră>.zip` la câteva secunde după o modificare (ultimele 30) și aduce ce e nou de pe celelalte dispozitive la deschidere, la revenire și la câteva minute. După repornirea browserului poate cere un clic („Apasă Sincronizează”).
  - **Backup · Restaurează** în orice stare: Backup = fișierul .zip (pe calculator se descarcă, pe telefon se deschide Partajare); Restaurează = alegi un .zip și se îmbină cu ce e aici.
  - **Versiuni**: copiile din folder (sau, fără folder, ultimele 10 copii păstrate în browser); Restaurează îmbină, „Înlocuiește tot” cere confirmare și păstrează întâi o versiune a datelor de acum.
  - Îmbinarea pe înregistrare: nou → se adaugă; schimbat pe un singur dispozitiv → se ia; încasările se adună; ștergerile ajung și pe celelalte dispozitive (ștearsă acolo, dar schimbată aici după → rămâne). Factura schimbată pe două dispozitive: nimic suprascris, cip **„Conflict”** în Facturi, iar ⋯ arată cele două variante cu totalul. Număr de factură dublat → avertisment. Anunț: „1 factură adusă de pe Laptop”.
  - Numele dispozitivului se cere la prima sincronizare (propus „Calculator” / „Telefon”), se schimbă din fereastră. Memoria se cere protejată (`navigator.storage.persist()`) la pornire, fără text.
  - Formatul backup v2 (`device`, `tombstones`); backup-urile v1 se restaurează în continuare.

### Changed
- ☰: „Sincronizare” cu starea în dreapta („✓ acum 2 min”); banda după 7 zile: „Ultima sincronizare: acum N zile” → Sincronizează.

## 0.9-beta-71 - 18.12.2026

### Added
- **E7: aplicația se instalează și merge fără internet** (macheta https://claude.ai/artifact/QnekEoMFxxEHLJAFVkA4Wz):
  - „Instalează aplicația” în meniul ☰, doar unde browserul permite (Chrome, Edge, Android); pe iPhone arată pașii din Safari (Partajare → Adaugă pe ecranul principal). Aplicația primește pictogramă și se deschide în fereastra ei.
  - După o deschidere cu internet, aplicația se deschide și fără internet: facturi, Generează XML, Descarcă PDF, Tipărește, backup. Fără internet, în antet apare „Fără internet”; „Caută” ANAF, Validare și PDF ANAF sunt estompate și, la apăsare, spun că revin când apare conexiunea.
  - Când pe server e o versiune nouă, jos apare „Versiune nouă · Reîncarcă” (rămâne până o apeși).
  - Fișiere noi: `manifest.webmanifest`, `sw.js`, `js/app/pwa.js`, iconițele din `assets/`.

### Changed
- La un release, versiunea (`?v=`) se schimbă doar în fișierele modificate și în cele care le încarcă (`bump-version.mjs`): beta-71 a urcat 7 fișiere în loc de ~21. `test/run.sh` verifică întâi că fiecare fișier are peste tot același `?v=`.

## 0.9-beta-70 - 18.12.2026

### Changed
- Butoanele facturii (macheta G4, https://claude.ai/artifact/D95wAWQsiR9nyhBHbzVyoc), la fel pe desktop (sub Total) și pe telefon (bara de jos, pe Verificare): un rând cu iconiță + nume, **Salvează** (principal, plin; după salvare „Salvată” verde, cu bifă) · **XML** (Generează XML) · **Validare** (ANAF; merge și pe un XML doar încărcat) · **PDF ▾**. Pe telefon „N erori” apare primul doar când există erori.
- Meniul PDF ▾: sus acțiunile cu iconiță, cu o explicație scurtă (Tipărește: cu previzualizare, la imprimantă; Descarcă PDF: fișierul direct; PDF ANAF: PDF-ul oficial făcut de ANAF din XML). Standard / Compact nu mai sunt două feluri de „Tipărește”, ci opțiunea „Format la tipărire”, lângă Model, ținută minte ca modelul. Logo și certificări are iconiță.

### Fixed
- Un buton cu iconiță care arată „se încarcă” (Validare, Descarcă PDF, PDF ANAF) își pune la loc iconița după.

## 0.9-beta-69 - 18.12.2026

### Changed
- Telefon, pasul Verificare: Tipărește, PDF, Validare ANAF și PDF ANAF sunt iconițe cu nume în bara de jos, deasupra lui Salvează · Generează XML (macheta M2, https://claude.ai/artifact/D95wAWQsiR9nyhBHbzVyoc). Cardul cu totalul rămâne doar cu cifrele; meniul Tipărește se deschide deasupra barei. Pe ceilalți pași bara e ca înainte; pe Verificare nu mai e „Înapoi” (se merge din file).

## 0.9-beta-68 - 18.12.2026

### Fixed
- Telefon: la prima deschidere aplicația pornește în pași (Document … Verificare), nu în acordeon.
- Telefon: după bifa „Prețuri cu TVA inclus” (sau alegerea dintr-o listă) bara de jos cu „Continuă” nu mai dispare; se ascunde doar cât e deschisă tastatura.
- Telefon: sugestiile de produs nu mai ies din ecran când nota prețului are un nume lung de client („ultimul la …”); denumirea se vede întreagă.

## 0.9-beta-67 - 18.12.2026

### Added
- E5 Facturi recurente (decis 18.12.2026, macheta https://claude.ai/artifact/KRW3vgtfJ2xRswECM4pHwt, `docs/plan-aplicatie-portabila.md` § E5):
  - Placa „Repetă” în editor (lângă SPV și Sold) și rândul „Repetă” din ⋯: la fiecare N zile / săptămâni / luni / ani, în ziua facturii / 1 / ultima zi / altă zi, cu „Următoarea: …, apoi …”. „Nu se mai repetă”.
  - La deschidere: banda „N facturi recurente de emis azi” (Vezi și emite / Mai târziu, 24 de ore).
  - „Vezi și emite”: lista cu bife (cele neîncasate pornesc nebifate), apoi emiterea una câte una în editor: „Recurente: 1 din 2”, „Salvează XML și următoarea →”, „Sari peste”. Factura nouă are data programată, aceleași articole și numărul următor; ea preia repetarea.

### Changed
- Factură Nouă (decis 18.12.2026, macheta https://claude.ai/artifact/6UjWf63yFUqtJFmEuAKMeV, varianta A): un clic deschide direct factura goală cu numărul următor; dacă factura din editor are modificări nesalvate, întreabă întâi. Seria și numărul următor se schimbă din ⚙ de lângă „Număr Factură” (Numerotare). „Păstrează clientul și articolele” rămâne prin Duplică (⋯ în Facturi).
- Pe telefon, o factură deschisă (XML, listă) are aceiași pași ca factura nouă și pornește pe Verificare.

## 0.9-beta-66 - 18.12.2026

### Added
- E4 Stare SPV și încasări în pagina Facturi (decis 18.12.2026, macheta https://claude.ai/artifact/N7jjvcSWPVM4kznGGwVT6Y, `docs/plan-aplicatie-portabila.md` § E4):
  - Lista arată scadența (din XML; fără ea, data facturii + 30 de zile), soldul și ✓ / — pentru „trimisă în SPV”. Soldul e roșu când scadența a trecut și verde la 0,00. Sus: „· sold” lângă total.
  - Filtre de stare: Toate, Neîncasate, Restante, Netrimise SPV. Perioada pornește pe „Ultimele 3 luni”.
  - Pe telefon fiecare factură are 2 linii în 3 coloane: client · data · valoare, apoi număr ✓ · scadența · sold, sub un cap de tabel.
  - În ⋯: „Încasare” (cu soldul) și „SPV” (Trimisă / Netrimisă; o atingere comută).
  - Fereastra Încasare: suma (propusă = soldul) și data; încasări parțiale; încasările de până acum se pot șterge.
  - În editor, pentru o factură din memorie: plăcile SPV și Sold („Încasare ›”) sub breadcrumb.
  - Un storno cu referință scade din soldul facturii stornate.

## 0.9-beta-65 - 17.12.2026

### Security
- Textul din XML (nume, adrese, denumiri, coduri, IBAN, motive, UM) ajunge în pagină doar ca text: escapat în editor, în tipărire (`js/print.js`), în Facturi / Clienți / Produse. Înainte, un XML cu cod (de ex. `"><img onerror=…>`) îl rula în pagină și în fereastra de tipărire. Pregătire pentru E2b (facturi primite de la alții).
- Content-Security-Policy în `index.html` și în paginile de tipărire: doar scripturi din fișierele aplicației, fără cod inline. Butoanele au `data-click` / `data-change` în loc de `onclick` / `onchange`. Scriptul paginilor de tipărire e în `js/print-page.js`.

## 0.9-beta-64 - 17.12.2026

### Changed (după primele observații pe telefon la E3, macheta https://claude.ai/artifact/GFGBiy6yYXeTDLTJu6ccGN)
- Breadcrumb la fel pe toate paginile: iconița paginii, calea cu „›” (în editor pornește de unde ai venit: Facturi, Clienți › client, Produse) și „← factura” ca buton în dreapta.
- Produse: lista e un tabel (pe telefon carduri: nume și ultimul preț, dedesubt „UM · TVA · N facturi” și catalogul). Clic deschide fișa produsului: denumire, UM, TVA, preț catalog, și ultimul preț la fiecare client (nu tot istoricul). „Produs nou” deschide fișa goală.
- Fișa clientului: Țară și Județ sunt liste ca în editor; Județ apare doar pentru România.

### Fixes
- Lista Facturi pe telefon: la storno cu număr lung (+ „Cu erori”, „Fără XML”) butonul ⋯ ieșea din card.

## 0.9-beta-63 - 17.12.2026

### Added
- E3 Adresar clienți și produse (decis 17.12.2026, `docs/plan-e3-adresar.md`, macheta https://claude.ai/artifact/4CK1enB4WcLiyeyZ8cZEAp):
  - La orice Salvează / Generează XML (și cu erori) clientul și produsele facturii intră în adresar. Facturile salvate înainte sunt citite o singură dată, la prima pornire.
  - Sugestii la tastare: la Nume și la Cod TVA clientului („Din adresar”, cu CUI, localitate, număr de facturi), la Denumire produsele din adresar. Merg cu ↑↓ Enter Esc. Alegerea completează tot clientul, respectiv produsul.
  - Prețul propus: ultimul preț la acest client, altfel prețul din catalog, altfel ultimul preț folosit. Sursa scrie lângă preț.
  - ☰ Clienți: căutare, tabel (pe telefon carduri), fișa clientului cu date editabile, facturile lui și „Factură nouă pentru client”; „Client nou”.
  - ☰ Produse: catalogul și produsele din facturi (cu „Preț catalog” gol), istoricul prețului pe rând, prețul de catalog setat din rând, „Produs nou”.
  - Breadcrumb pe fiecare pagină („Clienți · ← TST 0001”, „Clienți › CLIENT · ← TST 0001”, „Produse · ← TST 0001”).
  - Backup-ul și restaurarea au clienții și produsele.

### Fixes
- Testul „Renunță… Anulează” din `app-ciorna.spec.ts` nu mai pică uneori în CI (aștepta o ciornă scrisă înainte de notă).

## 0.9-beta-62 - 17.12.2026

### Fixes
- Pagina Facturi nu mai arată panoul de erori al facturii din editor (în dreapta jos, de ex. „5 critice”). Revine la întoarcerea în editor.

## 0.9-beta-61 - 17.12.2026

### Added
- Breadcrumb sub antet (decis 17.12.2026, macheta https://claude.ai/artifact/A8MCRBMY4cSEP5umWXUemr, varianta A): în editor „Facturi › TST 0001”, unde „Facturi” deschide lista dintr-un clic. Până la prima salvare scrie „Facturi › Factură nouă”. În listă: „Facturi  ← TST 0001”, care întoarce la factura din editor așa cum era, cu tot cu modificările nesalvate.
- Pe telefon „Facturi” are 44px înălțime, pentru deget.

### Fixes
- Lista Facturi stă acum sub benzile de sus (anunțul „Facturile stau în acest browser”), nu deasupra lor.

## 0.9-beta-60 - 17.12.2026

### Changed
- „Salvează XML” e împărțit în două butoane alăturate (pe telefon, în bara de jos):
  - **Salvează** pune factura în lista Facturi, fără fișier. Merge și cu erori; cere doar numărul facturii.
  - **Generează XML** verifică factura, descarcă XML-ul și o salvează automat, ca până acum.
- Butonul Salvează își arată starea: „Salvează” (contur albastru, punct portocaliu) cât timp factura are modificări nesalvate, „✓ Salvată” (verde, inactiv) după salvare sau la deschiderea din listă. Prima modificare îl întoarce pe „Salvează”.
- Contorul seriei crește la prima salvare (Salvează sau Generează XML).
- Lista Facturi are cipurile „Cu erori” (salvată cu erori) și „Fără XML” (salvată, dar XML-ul n-a fost generat sau factura s-a schimbat după generare). Facturile de dinainte apar fără cipuri.
- Ctrl+S rămâne „Generează XML”.

## 0.9-beta-59 - 17.12.2026

### Fixes
- Cod TVA greșit lângă butonul „Caută”: mesajul de eroare stătea lângă câmp și îl îngusta până nu se mai vedea codul. Acum mesajul stă sub câmp, iar câmpul își păstrează lățimea.
- „Caută” cu un CIF greșit nu mai întreabă ANAF: arată eroarea la câmp și pune cursorul în el, pentru corectare. (Fără „Caută”, codul se verifică în continuare la ieșirea din câmp și în lista de erori.)

## 0.9-beta-58 - 17.12.2026

### Fixes
- Pagina Facturi: o factură salvată cu „Prețuri cu TVA inclus” se deschidea fără bifă, cu prețurile fără TVA. Acum se deschide cu bifa și cu prețurile tastate (la fel Duplică și Stornează). Facturile salvate înainte de această versiune pornesc bifa cu prețurile recalculate cu TVA.

## 0.9-beta-57 - 17.12.2026

### Added
- Pagina Facturi (etapa E2 din `docs/plan-aplicatie-portabila.md`): ☰ → Facturi arată facturile din memoria browserului. Pe desktop e un tabel (Număr, Data, Client, CUI, Total, Tip), pe telefon carduri. Are căutare după număr, client sau CUI (fără diacritice), perioadă (luna asta implicit, luna trecută, trimestrul, anul, tot, interval) și client. Sus apare „N facturi · total X RON”.
- Ciorna nesalvată e primul rând; clic pe ea o pune în editor.
- Clic pe o factură o deschide în editor. Meniul ⋯ (pe telefon se deschide de jos) are Deschide, Duplică (numărul următor din serie, data de azi, fără referințe), Stornează (număr nou, data de azi, referința la factura stornată), Descarcă XML și Șterge (cu confirmare și „Anulează”; se șterg și încasările ei).
- Dacă factura din editor are modificări nesalvate, deschiderea alteia din listă cere confirmare.

## 0.9-beta-56 - 17.12.2026

### Changes
- Memoria din browser (etapa E1 din `docs/plan-aplicatie-portabila.md`, cod nou în `js/app/`): la „Salvează XML” factura intră și în memoria browserului (IndexedDB), cu XML-ul exact descărcat. Același număr salvat din nou = aceeași factură, actualizată. Dacă memoria nu merge, XML-ul se descarcă oricum și apare un mesaj.
- Ciornă automată: ce se tastează în formular se păstrează în browser; la redeschidere apare „Ai o factură nesalvată” cu Continuă / Renunță (Renunță are Anulează).
- Meniul ☰ din antet, deocamdată cu Factură și Backup / Restaurare. Backup-ul e un `.zip` cu `backup.json` și XML-urile pe luni; restaurarea are „Adaugă la ce am” (implicit) și „Înlocuiește tot” (descarcă întâi un backup al datelor de acum). Amintire de backup după 7 zile, doar dacă sunt facturi noi.
- Catalogul de produse folosește aceeași bază (`efactura`, versiunea 2), deschisă din `js/app/db.js`.

### Fixes
- „Adaugă Reducere/Taxă” lăsa textul „undefined” în câmpul „Bază (pentru %)”.

## 0.9-beta-55 - 17.12.2026

### Changes
- Pagina nu mai ia nimic de pe alte servere (CDN): calendarul Pikaday 1.8.0, fonturile Geist și Geist Mono (latin + latin-ext) și biblioteca de cod QR din tipărire (qrcodejs 1.0.0) sunt acum locale, în `js/vendor/` și `styles/fonts/`, cu licențele lor. Fără internet calendarul, fontul și QR-ul de pe factura tipărită merg la fel.

## 0.9-beta-54 - 17.12.2026

### Changes
- „Prețuri cu TVA inclus”: fără textul explicativ sub titlul Articole; comutatorul are aceeași înălțime ca „Adaugă Articol” (și pe telefon).

## 0.9-beta-53 - 17.12.2026

### Added
- „Prețuri cu TVA inclus” (B2C): comutator în capul secțiunii Articole, pentru toată factura; starea implicită se salvează în profilul furnizorului. Prețul, discountul și reducerile/taxele pe factură se scriu cu TVA, ca pe bonul fiscal. TVA-ul se calculează pe fiecare articol (TVA = valoare × cotă / (100 + cotă), rotunjit la ban); totalul facturii este exact suma valorilor cu TVA. Prețul fără TVA intră în XML cu 6 zecimale.
- Comutatorul e ascuns la furnizorul neplătitor de TVA. La încărcarea unui XML pornește oprit; pornit, prețurile se reafișează cu TVA. Factură Nouă cu „Păstrează” păstrează comutatorul și prețurile exacte. Catalogul salvează în continuare prețul fără TVA.
- Tipărire (standard, compactă) și PDF: coloana „Preț cu TVA”, doar când comutatorul e pornit; prețul fără TVA rămâne, cu 4 zecimale.
- Regula BR-CO-17: TVA-ul unei cote, scris de mână, care diferă cu cel puțin 1 leu de bază × cotă e eroare (ANAF tolerează sub 1 leu).

### Changes
- Valoarea fiecărui articol se rotunjește la ban înainte de însumare (și fără comutator), ca suma liniilor din XML să fie egală cu totalul.

## 0.9-beta-52 - 16.12.2026

### Fixed
- Tipărire (standard și compactă), model Antet lat: certificările stau în antet, deasupra liniei albastre (ca în PDF), lângă codul QR.
- Tipărire compactă, model Antet lat: titlul, numărul și datele nu mai intră sub codul QR (găsit cu logo-urile reale Rompetrol/Argenta).

## 0.9-beta-51 - 16.12.2026

### Added
- Logo și certificări pe factură (PDF și tipărire standard/compact): meniul „Tipărește / PDF ▾” → „Logo și certificări…” (1 logo + cel mult 6 certificări, ✕ pe fiecare). Imaginile (PNG, JPG, BMP, WebP, SVG) se salvează în browser ca PNG, cu marginile albe tăiate, separat de profilul furnizorului („Șterge profil” nu le atinge). XML-ul nu se schimbă.
- Modelul facturii, ales din același meniu: Clasic (implicit; logo sus stânga, certificările în subsol), Antet lat (logo stânga, titlul dreapta, certificările sub antet), Centrat. Logo-ul apare doar pe pagina 1, certificările pe fiecare pagină.

### Changes
- „Descarcă PDF” a intrat în meniul „Tipărește / PDF”, alături de tipărirea standard și compactă. Pe telefon meniul se deschide de jos.

## 0.9-beta-50 - 16.12.2026

### Changes
- „Salvează în catalog” stă pe rândul cu „Detalii Suplimentare”: se vede și cu detaliile închise (înainte era doar în interiorul lor).

## 0.9-beta-49 - 16.12.2026

### Changes
- Numerotare fără găuri: contorul seriei crește la „Salvează XML”, nu la „Generează Factură”. Un număr generat și nesalvat se refolosește; a doua salvare a aceleiași facturi nu mai consumă un număr.
- Factură Nouă → „Păstrează clientul și articolele facturii deschise” (facturi recurente): numărul și data emiterii noi, scadența cu același număr de zile, fără referința facturii vechi.
- La ștergerea unui articol apare „Articol șters · Anulează”: articolul revine pe poziția lui, cu valorile și totalurile.
- Închiderea sau reîncărcarea paginii cu modificări nesalvate cere confirmare.
- `index.html` cu `Cache-Control: no-cache`: după o versiune nouă nu mai rămâne pagina veche în cache.

## 0.9-beta-48 - 16.12.2026

### Security
- `config.json` nu mai e în repo (cheia `1234567890.` era publică); modelul e `config.example.json`. Cheia exemplu e refuzată la upload.
- Fără `api_key` (nici `config.json`, nici `ANAF_API_KEY`), `receiver.php` refuză doar upload-ul XML (503); ping, Caută CIF, Validare și PDF ANAF merg. Înainte, fără cheie, tot `receiver.php` răspundea 500.

## 0.9-beta-47 - 16.12.2026

### Changes
- „Descarcă PDF”: spațiu de aproximativ 1 cm deasupra și dedesubtul tabelului de articole. Blocul „Defalcare TVA” a dispărut: cotele apar în coloana de totaluri („TVA 21% din 2.400,00 … 504,00”, apoi „TVA total”), cu o singură cotă doar „TVA 21%”. „Standard” nu se mai scrie; celelalte categorii apar scurt (ex. „TVA 0% scutit”). Nota și plata stau în stânga, la înălțimea totalurilor, cu IBAN-ul pe rând propriu.
- `receiver.php`: căutarea după CIF merge și în spatele unui reverse proxy.

## 0.9-beta-46 - 16.12.2026

### Bugfixes
- Fixed: factura B2C (client persoană fizică fără CUI) dădea la ANAF `ERRIdentif` „nu a fost identificat cui cumparator”, pentru că `PartyLegalEntity/CompanyID` al clientului rămânea gol. Acum, cu CIF client gol, în XML se scrie `0000000000000` (13 zerouri, cum cere CIUS-RO). Câmpul CIF client acceptă și un CNP de 13 cifre fără mesaj de eroare.

## 0.9-beta-45 - 16.12.2026

### Changes
- Pe desktop, Defalcarea TVA e restrânsă implicit, ca pe telefon: titlul arată rezumatul pe cote (cotă: bază → TVA) și o săgeată, iar „Total TVA” rămâne la vedere. Clic sau Enter pe titlu deschide rândurile împreună cu „Adaugă Cotă TVA” și „Recalculează Totaluri”. Săgeata ▼/▲ apare și pe telefon.

## 0.9-beta-44 - 16.12.2026

### Bugfixes
- Fixed: eroarea de sub Cod TVA rămânea veche după completări prin cod. Exemplu: tastai „1”, apăsai „Folosește profil”, iar „CIF invalid: lungimea…” rămânea afișat deși câmpul avea valoarea din profil. Acum CIF-urile și IBAN-urile se reverifică după profil, XML, Factură Nouă, Stornează și „Caută”.

## 0.9-beta-43 - 16.12.2026

### Bugfixes
- Fixed: „Validare ANAF” spunea „Factură validă” pentru orice factură. Fără `anaf_token` în config, receiver.php trimitea la api.anaf.ro, care răspundea „Unauthorized”, iar aplicația lua răspunsul drept validare reușită. Acum validarea fără token merge pe ruta publică ANAF (ca „PDF ANAF”), iar „validă” apare doar când ANAF răspunde `stare: ok`; orice alt răspuns apare ca eroare.

## 0.9-beta-42 - 16.12.2026

### Bugfixes
- Fixed: după modificarea manuală a TVA-ului în Defalcare TVA, totalul din bara de jos (mobil), rezumatul Defalcării și verificarea erorilor rămâneau la valorile vechi.

## 0.9-beta-41 - 15.12.2026

### Changes
- Pe telefon, secțiunea „Reduceri și Taxe Suplimentare” deschisă fără rânduri nu mai e goală: scrie „Nicio reducere sau taxă pe document.”, iar la totaluri apar Subtotal, Total Reduceri și Total Taxe (0,00) cât timp secțiunea e deschisă.

## 0.9-beta-40 - 15.12.2026

### Changes
- „Descarcă PDF” din fereastra Tipărește (Standard și Compact) face același PDF cu text real ca butonul din editor. Biblioteca html2pdf (captură de ecran, ~900 KB) a fost scoasă din proiect.

## 0.9-beta-39 - 15.12.2026

### Changes
- „Descarcă PDF” face un PDF cu text real, nu o captură de ecran: textul se poate selecta, căuta și copia, fișierul e mic (~30 KB) și clar la orice zoom. Conține diacriticele (font DejaVu Sans inclus), Defalcarea TVA, IBAN-ul și numerotarea paginilor; facturile lungi trec pe mai multe pagini, cu capul tabelului repetat. Nota de credit (381) are titlul „NOTĂ DE CREDIT”.

## 0.9-beta-38 - 15.12.2026

### Bugfixes
- Fixed: „Descarcă PDF” dădea un PDF alb când pagina era derulată în jos (de exemplu după ce adăugai discounturi sau reduceri).
- Fixed: sumele din câmpuri erau în formate diferite (100.00000, 4950, 1039.5). Acum preț, cantitate, discount, reduceri/taxe și Defalcare TVA se afișează ca totalurile (1.234,56), se pot tasta cu virgulă sau punct, iar XML-ul primește aceleași valori ca înainte (cu punct). Defalcarea TVA apare formatată și la tipărire.

### Changes
- Reduceri și taxe: „Bază de calcul” devine „Bază (pentru %)”, cu explicație la trecerea mouse-ului, și stă după „Mai multe” (apare singură dacă are valoare). E opțională și nu schimbă totalul.

## 0.9-beta-37 - 15.12.2026

### New Features
- Desktop compact, în stilul de pe mobil: totalul și acțiunile într-un panou în dreapta (≥1100px), fix la derulare; dungă colorată pe fiecare secțiune.
- Acțiuni la vedere sub total: Salvează XML, Tipărește ▾ (Standard / Compact), Descarcă PDF; Validare ANAF și PDF ANAF doar când există receiver.php. Antetul păstrează doar Alege fișier / Factură nouă / Stornează (pe telefon pe un rând, „Deschide XML”). „Recalculează Totaluri” stă la Defalcare TVA.
- TVA pe articol într-o singură listă (tip + cotă): 21%, 11%, cotele din XML-ul încărcat, Cotă 0%, Taxare inversă, Livrare intracomunitară, Export, Neimpozabil / scutit, Neplătitor TVA și „Altă cotă…”.
- Articolul pe un rând; discountul și motivul sub Preț / TVA.
- Text adițional, Livrare și Reduceri goale apar ca etichete mici pe un rând; câmpurile rare (telefon, email, monedă TVA, factură referită, discount) stau după „Mai multe” și pe desktop. Niciun câmp nu a fost scos.
- Fără reduceri/taxe pe document se afișează doar Valoarea netă (și pe mobil).

### Bugfixes
- Fixed: discountul de pe articol nu apărea în PDF și la tipărire, iar totalul liniei ignora discountul. Acum apare coloana Reducere (doar când există discount) și totalul liniei e net.

### Tests
- Nou `desktop-compact.spec.ts` (10 teste); testele vizuale devin teste de așezare (suprapuneri, ieșiri din ecran, butoane tăiate, etichete fără câmp), fără capturi de referință: rulează pe orice calculator.

## 0.9-beta-36 - 14.12.2026

### Bugfixes
- Fixed: eticheta „Județ” rămânea singură, fără câmp, la Livrare fără țară aleasă și la Furnizor/Client cu țară străină. Acum tot grupul se ascunde, iar pe mobil Orașul ia rândul întreg.

## 0.9-beta-35 - 14.12.2026

### Bugfixes
- Fixed: articolul creat cât furnizorul era gol rămânea „Neplătitor TVA” (0%) după ce furnizorul plătitor (RO…) venea din „Folosește profil” sau din „Caută” ANAF. Doar tastarea Codului TVA îl trecea pe cota standard. Acum toate trei căile fac la fel (inclusiv pentru articolul facturii deschise la pornire).
- Fixed: pe mobil, butonul de ștergere (✕) al articolului acoperea parțial săgeata de restrângere. Săgeata stă acum în marginea din dreapta a cardului, cu ✕ imediat la stânga ei.
- Fixed: pe mobil, fără profil salvat, butonul „Salvează profil” din titlul colorat al Furnizorului rămânea pe primul rând, cu textul tăiat, peste starea din colț (✓ / N erori). Butoanele titlului stau acum mereu pe rândul al doilea.

### Tests
- Vizuale noi la 412×915 (lățimea telefonului de test): articole (✕ lângă săgeată), erori listate în Furnizor, titlu fix la derulare, după „Caută” ANAF (furnizor + articol 21%), pasul 5 derulat.

## 0.9-beta-34 - 14.12.2026

### Bugfixes
- Fixed: la deschiderea paginii, numărul facturii precompletat apărea totuși ca eroare („Factura trebuie să aibă un număr de identificare”). Erorile se calculau înainte de precompletarea numărului.
- Fixed: numărul facturii gol dădea două mesaje pentru același lucru (BR-01 și BR-RO-003). BR-RO-003 era mereu dublura lui BR-01 și a fost scoasă.

### Tests
- Nou `br-fresh.spec.ts` (14 teste): după fiecare acțiune care completează câmpuri (deschidere, Factură Nouă, profil, Caută ANAF, XML, Stornează, catalog, articole, județ, tip, livrare, reducere) erorile afișate trebuie să fie egale cu o recalculare; fără mesaje duble pe același câmp; pe mobil fiecare eroare apare în lista secțiunii ei.

## 0.9-beta-33 - 14.12.2026

### New Features
- Mobil (≤720px): secțiunea deschisă arată sub titlu lista problemelor ei, fiecare cu mesajul și eticheta „Obligatoriu” (ANAF respinge factura fără) sau „Recomandat”. Atingerea unei probleme duce la câmp.

### Modifications
- Mobil: butoanele din titlul colorat (profil furnizor, Adaugă…) sunt compacte, pe un rând sub titlu; starea (✓ / N erori) stă în colțul din dreapta.

### Bugfixes
- Fixed: numărul de erori (panoul BR, bara de jos, pașii, titlurile) nu se actualiza la completarea Furnizorului/Clientului și nici după „Folosește profil” sau „Caută” (ANAF). Rămânea vechi până la altă acțiune (ex. modificarea totalurilor). Acum regulile se reevaluează la orice câmp.

## 0.9-beta-32 - 14.12.2026

### Modifications
- Mobil (≤720px): fiecare secțiune are culoarea ei (dungă în stânga). Secțiunea deschisă are fundal nuanțat, iar titlul ei, colorat, rămâne fix sus când derulezi, ca să știi mereu în ce secțiune ești.

## 0.9-beta-31 - 14.12.2026

### Modifications
- Mobil (≤720px): butonul de ștergere (×) apare și pe articolul restrâns, în dreapta rezumatului, ca să nu mai trebuiască deschis întâi.

### Bugfixes
- Fixed: pe mobil, cardurile restrânse Detalii Factură / Furnizor / Client aveau distanță dublă între ele.

## 0.9-beta-30 - 14.12.2026

### New Features
- Mobil (≤720px): „Factură Nouă” pornește un flux în 5 pași: Document, Furnizor (cu Plată), Client, Articole (cu Reduceri/Taxe), Verificare. Sus apare progresul (pașii se pot atinge direct; pe fiecare pas apare numărul de erori critice), iar bara de jos are „Înapoi” și „Continuă: <pasul următor>”. Nu se blochează trecerea mai departe. Pasul 5 este acordeonul cu rezumate și butonul „Salvează XML”. O eroare aleasă din listă te duce la pasul ei. Încărcarea unui XML iese din fluxul în pași. Pe desktop nimic nu se schimbă.

### Bugfixes
- Fixed: pe mobil, rezumatele lungi de pe titlurile secțiunilor puteau lărgi pagina (scroll orizontal).

## 0.9-beta-29 - 14.12.2026

### Modifications
- Mobil (≤720px): formularul este un acordeon. Fiecare secțiune (Detalii Factură, Furnizor, Client, Text, Livrare, Plată, Reduceri/Taxe, Articole) arată pe titlu un rezumat (număr · tip · date · monedă; nume · CIF · oraș, cu sectoarele ca „București S1”; cod · ultimele 4 cifre IBAN; număr articole · subtotal) și starea: ✓ sau numărul de erori. Atingerea titlului deschide secțiunea și o închide pe cea deschisă. La încărcarea unui XML se deschide prima secțiune cu erori critice (altfel totul rămâne închis); o eroare aleasă din listă deschide secțiunea ei. Secțiunea Livrare nu mai are nevoie de butonul „Afișează”.
- Teste: încărcarea unui XML nu mai cere ca prima linie să fie vizibilă (pe mobil secțiunea Articole poate fi închisă).

## 0.9-beta-28 - 14.12.2026

### Modifications
- Mobil (≤720px): articolele sunt afișate compact (denumire, cantitate × preț, cota TVA și totalul liniei); atingerea unei linii o deschide pentru editare și o închide pe cea deschisă anterior. „Adaugă Articol” deschide direct linia nouă, iar o eroare din lista de verificări deschide linia cu pricina (liniile cu erori au bară roșie în stânga). Defalcarea TVA este restrânsă, cu un rezumat pe titlu (cotă: bază → TVA); Total TVA rămâne vizibil.

### Bugfixes
- Fixed: pe mobil, bara de jos dispărea după ce atingeai un buton din formular (se ascunde acum doar cât se scrie într-un câmp).

## 0.9-beta-27 - 14.12.2026

### Modifications
- Mobil (≤720px): bară fixă jos cu totalul facturii, numărul de erori și butonul „Salvează XML”. Atingerea numărului de erori deschide lista ca o foaie de jos; alegerea unei erori o închide și duce direct la câmp (deschizând și câmpurile ascunse). Butonul „Salvează XML” din antet se ascunde pe mobil. Bara se ascunde cât timp se scrie într-un câmp.
- Mobil: câmpurile rare (Monedă TVA, Telefon, Persoană contact, Email, Discount și Cod motiv reducere pe linie, referința facturii) sunt ascunse în spatele butonului „Mai multe”; apar automat când au valoare sau eroare (referința facturii și la tipurile 381/384). Județ/Oraș și Cantitate/UM stau pe două coloane.
- Mobil: câmpurile au 16px (fără zoom automat pe iOS la fiecare atingere); tastatură numerică pentru date, preț, cote TVA; IBAN și Cod TVA fără corecție automată și cu litere mari.

### Bugfixes
- Fixed: pe mobil, rândul „Modalități de plată” era mai lat decât ecranul și lărgea toată pagina.

## 0.9-beta-26 - 14.12.2026

### Modifications
- Furnizor, Client și Livrare: câmpul Județ apare acum înaintea câmpului Oraș, ca să se aleagă întâi județul (de exemplu București, după care Oraș devine lista de sectoare).

## 0.9-beta-25 - 14.12.2026

### Bugfixes
- Fixed: la „Caută CIF” (ANAF) pentru o firmă din București, câmpul Oraș primea textul întors de ANAF (ex. „BUCURESTI SECTORUL 1”) în loc de sector. Acum se completează SECTOR1..SECTOR6 (din localitatea/adresa ANAF sau, dacă lipsește, din codul poștal); dacă sectorul nu se poate deduce, apare un mesaj să-l alegeți. Lista de sectoare apare imediat după căutare.
- Fixed: la încărcarea unui XML cu județul RO-B și orașul scris altfel („Bucuresti Sectorul 2”, „Sector 2”, „Sec. 2”), sectorul se recunoaște și se salvează ca SECTOR2 (înainte câmpul rămânea gol).

## 0.9-beta-24 - 19.11.2026

### Bugfixes
- Nota de credit (381): dacă există dată scadentă dar nicio modalitate de plată, apare un avertisment în panoul de verificări, iar la salvare un mesaj că scadența nu a fost scrisă în XML (se scrie doar împreună cu o modalitate de plată).

### New Features
- Tipărire și PDF: blocul „Livrare” (data, destinatar, adresă) apare pe șablonul Standard, Compact și în PDF, doar când datele de livrare sunt completate.

## 0.9-beta-23 - 19.11.2026

### Bugfixes
- Fixed: nota de credit (tip 381 ales manual) se salvează acum ca document CreditNote și este acceptată de ANAF (înainte era respinsă: BR-CL-01, BR-RO-020). Un XML CreditNote se încarcă și se salvează fără pierderi; scadența, dacă există, se scrie în plata (PaymentMeans). Validarea ANAF din aplicație alege automat standardul potrivit.

### Modifications
- „Stornează” produce acum o factură normală de tip 380 (document Invoice) cu cantități negative și prețuri pozitive, păstrând referința la factura stornată (număr și dată). Tipul 381 rămâne disponibil doar dacă îl alegeți manual.
- Factura nouă (și aplicația la pornire, fără factură încărcată) începe cu un rând de articol gol, gata de completat (21% / S la furnizor cu RO, altfel Neplătitor TVA / 0%). Încărcarea unui XML înlocuiește rândurile ca până acum.
- Un rând complet gol (fără denumire și cu preț 0) este ignorat la salvare, la validarea ANAF și la PDF: nu intră în XML, în totaluri sau în verificări; rămâne în formular și apare un mesaj. Dacă toate rândurile sunt goale, apare eroarea BR-16-L (cel puțin o linie). Panoul de verificări nu mai ține cont de rândul gol.

## 0.9-beta-22 - 19.11.2026

### New Features
- Secțiune nouă „Livrare (opțional)”: data livrării, destinatarul și adresa de livrare (stradă, oraș, cod poștal, județ/subdiviziune, țară). Se scrie în XML (cac:Delivery) și se citește la încărcarea unui XML. Fără ea, facturile cu TVA categoria K (livrare intracomunitară) erau respinse de ANAF (BR-IC-11, BR-IC-12, BR-RO-211).
- Verificări noi în panoul de probleme: BR-IC-11 (data livrării pentru categoria K), BR-IC-12 (țara de livrare pentru categoria K) și cerințele ANAF pentru adresa de livrare (BR-RO-180, BR-RO-201, BR-RO-211, BR-57). Clic pe eroare deschide secțiunea Livrare.

### Bugfixes
- Fixed: categoriile TVA K și G erau semnalate greșit ca invalide în panoul de verificare (BR-45).

## 0.9-beta-21 - 19.11.2026

### Bugfixes
- Fixed: o dată imposibilă scrisă de mână (ex. 31.02.2026) era înlocuită pe tăcute cu altă dată (03.03.2026). Acum rămâne cum a fost scrisă și câmpul e marcat cu roșu.

## 0.9-beta-20 - 19.11.2026

### Bugfixes
- Fixed: după modificarea unei sume (preț, cantitate, reducere/taxă) și trecerea la câmpul următor cu Tab, totalurile rămâneau cu o modificare în urmă. Acum se recalculează imediat.
- Fixed: la recalcularea totalurilor se pierdeau codul și motivul de scutire din defalcarea TVA (E, AE etc.), iar salvarea era apoi blocată. Acum se păstrează.
- Fixed: butoanele „Adaugă Cotă TVA”, ✕ și schimbarea tipului pe un rând din defalcarea TVA nu aveau efect. Rândul adăugat manual rămâne în defalcare.
- Fixed: categoriile TVA K (livrare intracomunitară) și G (export) erau transformate la încărcare în S cu 0% și își pierdeau codul de scutire. Acum se păstrează și pot fi alese pe linii.
- Fixed: după ștergerea primei linii (sau a primei reduceri/taxe), butonul ✕ al liniei rămase nu mai funcționa.
- Fixed: la o linie cu reducere, baza de calcul (BaseAmount) se scria după reducere (ex. 180) în loc de înainte de reducere (200).
- Fixed: unitatea de măsură a unui articol din catalog care nu era în listă (ex. HUR) lăsa câmpul gol. Acum unitatea se păstrează.

### Modifications
- O reducere/taxă nouă primește implicit cota 21% (nu 19%); la furnizorul fără RO pornește ca „Neplătitor TVA” (0%).

## 0.9-beta-19 - 19.11.2026

### Bugfixes
- Fixed: o dată scrisă de mână cu ziua până în 12 (ex. 05.11.2026) era inversată la ieșirea din câmp în 11.05.2026, deci factura pleca cu altă dată. Acum data rămâne exact cum a fost scrisă.

## 0.9-beta-18 - 19.11.2026

### Bugfixes
- Fixed: liniile cu preț unitar negativ (ex. stornarea unei garanții) erau respinse de ANAF (eroarea BR-27). Acum prețul nu mai poate fi negativ: la introducerea unui preț negativ, sau la încărcarea unui XML care îl conține, minusul trece automat pe cantitate, iar totalul liniei rămâne același.
- Fixed: furnizorul cu cod fiscal fără prefixul RO (ex. cod de TVA anulat, dar cu obligația de a factura cu TVA) poate emite acum facturi cu TVA (21%, 11% etc.). Înainte, toate liniile erau trecute forțat pe „Neplătitor TVA”, inclusiv la încărcarea unui XML, iar ANAF respingea factura (BR-S-02, BR-O-11, BR-O-12, BR-RO-065). Codul fiscal fără RO se scrie acum în XML ca identificator fiscal al vânzătorului (BT-32), iar panoul de verificări semnalează combinarea categoriei „Neplătitor TVA” cu alte categorii.
- Fixed: liniile fără TVA (O, Z, E, AE) care aveau completată o cotă (ex. 21%) produceau o defalcare TVA greșită, respinsă de ANAF (BR-CO-17, BR-O-08). Acum intră în defalcare cu cota 0, pe un singur rând.

### Modifications
- Liniile noi primesc implicit cota standard 21% (nu 19%) când furnizorul are prefixul RO; la furnizorul fără RO pornesc ca „Neplătitor TVA” (0%), dar categoria și cota se pot schimba. Tot 21% este implicit și la rândurile noi din defalcarea TVA și la produsele din catalog fără cotă salvată.
- Fișierele aplicației se încarcă acum cu marcaj de versiune, astfel încât după o actualizare browserul folosește imediat versiunea nouă, fără Ctrl+F5.

## 0.9-beta-17 - 26.06.2026

### Modifications
- Sigla Romfast are acum o dimensiune fixă și unitară: 99×60 px în antet și 58×35 px în subsol. Astfel sigla arată la fel în toate aplicațiile online Romfast, indiferent de browser sau de găzduire.

## 0.9-beta-16 - 26.06.2026

### New Features
- Adăugat siglă Romfast în antetul aplicației, cu legătură către romfast.ro. Astfel se vede clar că editorul face parte din suita de aplicații Romfast.
- Adăugat siglă Romfast și în subsol, alături de o legătură nouă „Aplicații online" care duce la pagina cu toate aplicațiile online Romfast.

### Bugfixes
- Fixed: pe unele găzduiri sigla apărea uriașă pentru că browserul folosea o versiune veche, din cache, a fișierului de stiluri. Acum stilurile sunt încărcate cu marcaj de versiune, așa că noile reguli de afișare a siglei se aplică imediat, fără să fie nevoie de golirea cache-ului.

## 0.9-beta-15 - 05.05.2026

### New Features
- Buton nou „PDF ANAF" în meniul Acțiuni: descarcă PDF-ul oficial al facturii generat direct de ANAF din XML-ul curent. Înainte de generare, ANAF validează factura — dacă apar erori, sunt afișate în loc să descarce un PDF cu informații greșite. Disponibil când serverul are configurat suport pentru API-ul ANAF.

### Modifications
- Reorganizat header-ul aplicației: butoanele secundare (Printează, Descarcă PDF, PDF ANAF, Validare ANAF) sunt grupate într-un meniu „Acțiuni ▾" pentru reducerea aglomerării. În header rămân vizibile permanent doar acțiunile principale: Alege Fișier, Factură Nouă, Stornează, Salvează XML.
- Eliminat selectorul Standard/Compact și butonul „Printează" injectate dinamic în header — opțiunile sunt acum directe în meniul Acțiuni („Printează — Standard" și „Printează — Compact"), un singur click pentru orice variantă.
- Pe mobil meniul Acțiuni se deschide pe toată lățimea ecranului sub header.

### Bugfixes
- Fixed: butonul „Validare ANAF" (existent în versiuni anterioare) și endpoint-ul folosit pentru transformarea XML → PDF foloseau ruta cu autentificare OAuth (`api.anaf.ro`) chiar și fără un token configurat — acum, în lipsa token-ului, se folosește ruta publică ANAF (`webservicesp.anaf.ro`) care nu necesită autentificare. Astfel funcționalitățile ANAF merg și pe servere fără token.
- Fixed: apelul anterior pentru transformarea în PDF folosea forma „skip validare" — în versiuni viitoare, când ar fi fost cablată, ar fi descărcat un PDF chiar și pentru XML-uri cu probleme. Acum validarea e implicită și erorile blochează descărcarea.

## 0.9-beta-14 - 05.05.2026

### Bugfixes
- Fixed: pe găzduirea cu PHP 7.3, `receiver.php` returna 500 Internal Server Error la upload XML din cauza unei sintaxe noi (arrow function `fn() =>`) introduse în beta-13. Înlocuită cu funcție anonimă clasică, compatibilă cu PHP 7.3+.

### Modifications
- Adăugat `sync-to-website.sh` — script pentru propagarea modificărilor către sub-directorul `efactura-generator/` din repo-ul `romfast-website` (de unde se face deploy către `https://romfast.ro/efactura-generator/`). Scriptul exclude automat fișierele care nu au ce căuta pe shared hosting (Dockerfile, web.config, docs interne) și `config.json` cu `api_key` (gestionat doar pe server).
- `sync-to-website.sh` poate face și deploy direct pe găzduirea de producție: `--deploy` (mirror local + deploy pe server) și `--deploy-only` (sare peste mirror, deploy direct canonic → server). Funcționează cu `--dry-run` pentru previzualizare și verifică SSH înainte să încerce rsync-ul.
- Documentate cele trei ținte de deploy în `CLAUDE.md` (GitHub Pages, romfast.ro via romfast-website, Docker/Dokploy) și avertizare PHP 7.3 pentru găzduirea partajată.

## 0.9-beta-13 - 04.05.2026

### Bugfixes
- Fixed: la încărcarea unui XML cu furnizor sau client neplătitor de TVA, codul fiscal apărea în câmpul „Nr. înregistrare" iar „Cod TVA" rămânea gol. Acum, dacă firma nu e plătitoare TVA, CIF-ul se completează în „Cod TVA" și numărul de la Registrul Comerțului în „Nr. înregistrare" (simetric cu modul în care se salvează XML-ul).
- Fixed: deploy în Docker/Dokploy returna „Acces interzis" la căutare CIF și validare ANAF, deoarece request-urile veneau prin reverse proxy și apăreau ca venind dintr-un IP intern, nu de la utilizator. Lista de IP-uri permise se poate dezactiva acum (gol sau `*`).

### Modifications
- Configurare receiver prin variabile de mediu (`ANAF_API_KEY`, `ANAF_ALLOWED_IPS`, `ANAF_TOKEN`, `ANAF_TEMP_LIFETIME`) — suprascriu valorile din `config.json`. Util pentru deploy în container fără rebuild la schimbare configurație.
- Dockerfile: setează implicit `ANAF_ALLOWED_IPS=*` (verificare IP dezactivată), potrivit pentru deploy behind reverse proxy unde same-origin asigură deja protecția.

## 0.9-beta-12 - 04.05.2026

### Bugfixes
- Fixed: eroare BR-CO-15 falsă după click pe „Recalculează Totaluri" — defalcarea TVA părea să nu corespundă cu Total TVA, deși matematica era corectă.
- Fixed: eroare BR-16 falsă pe linii cu cantitate fracționară (ex. 1,000 buc) — totalul liniei era marcat greșit ca incorect.
- Fixed: la salvare apărea „completați toate câmpurile obligatorii" chiar când nu se referențiază altă factură. Câmpul „Data factură referită" e opțional și nu mai blochează salvarea când e gol.
- Fixed: „Factură Nouă" — eroare XML declaration duplicată la parsare (`XMLSerializer` include deja `<?xml?>`, codul o prefixa din nou). Strip declaration înainte de concatenare.

### Modifications
- ANAF lookup CIF: completare automată oraș, județ, telefon și prefix `RO` la CIF-ul plătitorilor TVA. Toast indică acum statusul `Plătitor/Neplătitor TVA · Înregistrat eFactura`. Câmpurile `CountrySubentity` (SELECT RO-XX) și `Country` se populează automat.
- Număr factură: pre-populare din secvența localStorage la deschiderea aplicației (fără incrementare contor).
- Număr factură: format configurabil — serie + spațiu + an opțional + contor cu N cifre (1–8). Exemple: `RFT 20260001` (cu an) sau `RFT 0001` (fără an). Modal „Factură Nouă" extins cu checkbox „Include an în număr" și input „Cifre contor".

## 0.9-beta-11 - 04.05.2026

### Bugfixes
- Fixed: Lookup CIF ANAF nu mai funcționa — migrat la API v9 (PlatitorTvaRest) care a înlocuit v8-ul async.

### Modifications
- Added: Documentație rulare locală și Docker în README.
- Added: Script `start.sh` pentru pornire dev (Node :3000 + PHP :8000) cu auto-stop al proceselor existente pe aceste porturi. Banner-ul indică explicit `:8000` pentru testare cu ANAF/receiver, `:3000` pentru testare statică.

## 0.9-beta-10 - 30.04.2026

### New Features
- Added: Import bulk — se pot încărca mai multe fișiere XML (sau ZIP) simultan. Un sidebar afișează lista fișierelor deschise; fișierele modificate sunt marcate vizual. Limită 50 fișiere.

## 0.9-beta-9 - 30.04.2026

### New Features
- Added: Catalog produse local — articolele pot fi salvate în catalogul browserului și refolosite prin autocomplete la câmpul „Denumire" pe orice linie factură.

## 0.9-beta-8 - 30.04.2026

### New Features
- Added: Numerotare automată facturi — buton „Factură Nouă" generează numărul următor din serie configurată (ex. `RFT2026-0042`). La trecerea anului, aplicația întreabă dacă se continuă seria sau se resetează contorul la 1.

## 0.9-beta-7 - 30.04.2026

### New Features
- Added: Descărcare PDF direct din browser, fără server — buton „Descarcă PDF" în header și în paginile de printare.

## 0.9-beta-6 - 30.04.2026

### New Features
- Added: Validare XML la ANAF — buton „Validare ANAF" trimite factura la serverul ANAF și afișează erorile returnate (disponibil doar când receiver.php este activ).
- Added: Lookup CIF ANAF — buton „Caută CIF" lângă câmpurile cod TVA completează automat numele, adresa și numărul de înregistrare al firmei.

## 0.9-beta-5 - 30.04.2026

### New Features
- Added: Încărcare ZIP — fișierele ZIP cu XML eFactura pot fi încărcate direct (prin buton sau drag-and-drop); primul XML din arhivă este extras automat.
- Added: Redesign vizual complet — font Geist, paletă warm-paper cu header slate, spațiere și contrast îmbunătățite.
- Added: Profil furnizor — datele furnizorului pot fi salvate în browser și refolosite la facturi noi cu un singur click.
- Added: Tip factură — câmp nou pentru tipul documentului: factură comercială, notă de credit, factură corectată sau autofactură.
- Added: Modalități de plată — secțiune nouă cu unul sau mai multe rânduri cod plată + IBAN.
- Added: Referință factură originală — câmpuri pentru numărul și data facturii la care se referă storno-ul; completate automat la apăsarea „Stornează".
- Added: Validare matematică inline — badge verde/roșu pe fiecare linie și la total, arată dacă valorile sunt consistente. La salvare apare un avertisment dacă există diferențe.
- Added: Validare CIF/CUI pe blur — eroare inline dacă cifra de control nu este corectă.
- Added: Validare IBAN pe blur — eroare inline dacă IBAN-ul are lungime sau check digits incorecte.
- Added: Panel reguli CIUS-RO — panou flotant cu lista erorilor de conformitate față de standardul eFactura, actualizat în timp real. Click pe o eroare navighează la câmpul problematic.

### Bugfixes
- Fixed: Funcția „Stornează" lăsa valorile interne inconsistente față de ce era afișat în formular.

## 0.9-beta-4 - 07.02.2025

### Bugfixes
- Fixed: Al doilea tag TaxTotal se generează doar când valuta documentului diferă de valuta TVA.

## 0.9-beta-3 - 14.01.2025

### Bugfixes
- Fixed: Discounturile de pe articole nu se mai cumulează în discount global pe factură.

### New Features
- Added: Se completează valoare reducere și cod reducere pe fiecare articol.

## 0.9-beta-2 - 07.01.2025

### Bugfixes
- Fixed: Selecția judet București și afișare oraș.

### New Features
- Added: Se completează codul și motivul scutirii în secțiunea "Defalcare TVA" pentru articole cu Tip TVA "E" Neimpozabil.
- Added: S-a tratat cazul în care furnizorul nu este plătitor de TVA (codul fiscal nu are atributul fiscal "RO").
- Added: Citire din xml coduri identificare articole (vânzător, cumpărător, cod de bare, CPV, NC8, vamal).
- Added: Editare, adăugare, ștergere coduri identificare articole.

### Modifications
- Modified: Afișare responsive pentru ecrane de diferite dimensiuni.

### TODO
- Implement: citire și editare referință factura originală pentru factura storno.
- Implement: citire și editare modalități de plată.

## 0.9-beta-1 - 06.01.2025
- Initial beta release.
