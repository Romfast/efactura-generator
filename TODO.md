# TODO

Regula: aplicația rămâne HTML + JavaScript în browser (fără build, fără server obligatoriu).
Istoricul a ce s-a făcut e în `CHANGELOG.md`; aici stă doar ce urmează.

## Acum — v0.9-beta-49 (cerute 16.12.2026)

- [x] **Numerotare fără găuri:** contorul seriei crește la „Salvează XML”, nu la „Generează Factură” (azi un număr generat și abandonat rămâne gaură în serie).
- [x] **Avertisment la ieșire** (`beforeunload`) când factura are modificări nesalvate. Ciorna automată trece în E1 (memorie).
- [x] **Factură nouă din factura deschisă:** bifă „Păstrează clientul și articolele” în fereastra Factură Nouă (facturi lunare recurente).
- [x] **Anulare la ștergerea unui articol:** toast „Articol șters · Anulează” câteva secunde.
- [x] **Cache `index.html`** pe romfast.ro: `Cache-Control: no-cache` pentru `.html` în `.htaccess` (utilizatorii văd versiunea veche după deploy).

## Următoarele

- [x] **Logo furnizor + certificări** (v0.9-beta-51) — decis cu Marius pe 16.12.2026, machete: https://claude.ai/artifact/FV2PPHfUi5fXtv7TXu8fsZ
  - Un singur meniu **„Tipărește / PDF ▾”**: Tipărește standard, Tipărește compact, Descarcă PDF (dispare butonul separat), apoi **Model**: Clasic (implicit) / Antet lat / Centrat, apoi „Logo și certificări…” (fereastră: 1 logo + max. 6 certificări, ✕ pe fiecare, „+ Adaugă”). Pe telefon meniul se deschide de jos. Cardul Furnizor rămâne neschimbat.
  - Clasic: logo stânga sus, titlul dedesubt, certificările în subsol. Antet lat: logo stânga, titlul dreapta, certificările sub antet lângă QR. Centrat: logo centrat deasupra titlului, certificările centrate în subsol.
  - Același model în PDF (`js/pdf.js`) și la tipărire (standard și compact). Logo doar pe pagina 1, certificările pe fiecare pagină. Certificări 15 mm înălțime; logo max. 18×60 mm.
  - Salvare imediată în browser (localStorage, chei `efactura.*`), separat de profil; „Șterge profil” nu le atinge. Formate: PNG, JPG, BMP, WebP, SVG → micșorate prin canvas, margini albe tăiate automat (exemplele reale au margini mari), salvate PNG. XML-ul nu se schimbă.
  - Exemple reale de logo (Argenta, Romfast, stemă, Rompetrol, IQNet, ISO 9001/14001, OHSAS) în macheta de mai sus — de folosit ca fixturi anonimizate/generice în teste.
- [x] **Preț cu TVA inclus** (B2C) — gata în v0.9-beta-54 (17.12.2026) — decis cu Marius pe 17.12.2026, plan: `docs/plan-pret-cu-tva-inclus.md`, machete: https://claude.ai/artifact/EVM6MPuLv8W1y2viyydTAx
  - Comutator pe toată factura (implicit din profil), calcul ca la bonul fiscal (TVA pe articol), reducerile pe factură tot cu TVA, coloana „Preț cu TVA” la tipărire/PDF.
- [x] **Pikaday local** (făcut în E0, beta-55) → mutat în planul aplicației portabile ca **E0 Fără CDN** (Pikaday + fonturi + QR).
- [x] **Erorile JavaScript ale utilizatorilor** → `receiver.php?action=log` → `error_log` (0.9-beta-74; 5 pe deschidere, 60 pe oră).
- [x] **Limite upload în `receiver.php`:** 10 MB, `temp/` max. 200 și curățat la upload, nume aleatoare (0.9-beta-74).
- [x] **Subsol „Date și confidențialitate”** (beta-75; + rândurile Sincronizare și Erori din pagină) (decis 17.12.2026, `docs/analiza-server-spv.md`): ce rămâne în browser, ce trimite fiecare buton (Caută CIF, Validare/PDF ANAF) și erorile din pagină (din beta-74, în `error_log`), prin ce adresă `receiver.php` și că nu se rețin date; pe GitHub Pages: indisponibile, pagina nu are `receiver.php`.
- [x] **Import și export XML în ZIP** (gata în beta-76) (decis 18.12.2026, plan `docs/plan-import-export-zip.md`, macheta https://claude.ai/artifact/NBjdUYh68ETSQ5bR6eGi6m; sesiune nouă): Facturi cu file Emise / Primite, „Importă…” (emise din alte programe, primite, zip-uri SPV; altă firmă → Emise) și „Export ZIP” pe filtrul curent (XML pe luni + `facturi.csv`). Reia E2b și exportul din E6.
- [x] **Curs BNR automat** (gata în beta-77) (decis 18.12.2026, plan `docs/plan-curs-bnr.md`, macheta https://claude.ai/artifact/24maupYJxsc49K6SUHRB9L varianta A; sesiune nouă): automat la valută, Monedă TVA = RON singură, ultimul curs BNR înainte de data facturii, rândul „BNR, 09.03.2026” sub câmp; `receiver.php?action=bnr` cu cache.
- [x] **La „Caută” (CIF):** avertisment client inactiv / radiat / TVA la încasare (0.9-beta-73, rândul sub Cod TVA).

## Aplicație de facturare portabilă

### Decizii (Marius, 16.12.2026)
- **Portabilă** = fără backend (fără PHP/Python/MySQL): fișiere statice pe orice server web. HTML + JavaScript în browser.
- **Memoria** stă în browser (IndexedDB, nativ, fără bibliotecă nouă). **Backup** = un fișier `.zip` (facturile XML + clienți/produse/încasări în JSON); **Restaurare** din același fișier. Aplicația amintește singură de backup („ultimul backup acum N zile”).
- **O firmă furnizor per browser** la început (a doua firmă = alt browser/profil). Mai multe firme, eventual mai târziu.
- **Recurente:** factura se marchează „lunară”; la deschiderea aplicației în luna nouă apare „N facturi recurente de emis” → verifici și emiți cu un clic.
- **Export contabilitate:** ZIP cu XML-urile e-Factura pe o perioadă (Saga/alte formate, doar la cerere).
- **SPV ANAF:** trimiterea rămâne în afara aplicației; „trimisă la ANAF” = bifă manuală (opțional indexul de încărcare).
- **Lansare:** în aceeași pagină, cu o bifă „Funcții noi (beta)” ↔ „Versiunea stabilă”; editorul de azi rămâne mereu funcțional. Fiecare etapă iese ca versiune beta pe romfast.ro. *(17.12.2026: bifa s-a scos, vezi planul, decizia 2.)*

### Ecrane (Marius, 17.12.2026)
Plan: `docs/plan-aplicatie-portabila.md`, machete: https://claude.ai/artifact/N5ukVdECWXnvB5Y6yfsB7d
- Meniu ☰ în antet; **fără bifa beta** (nu sunt încă utilizatori; editorul de azi se apără prin teste); ciorna întreabă (Continuă/Renunță); bandă de backup după 7 zile cu facturi noi; restaurare implicit „Adaugă”, la conflict rămâne cea din browser; listă pe telefon cu carduri; stare + încasări în listă și bandă în editor; recurente una câte una prin editor; **o singură pagină Facturi** (încasările nu au pagină separată).

### Etape
- [x] **E0 Fără CDN:** gata în v0.9-beta-55 (17.12.2026) — Pikaday, fonturile Geist și biblioteca QR din tipărire aduse local (`js/vendor/`).
- [x] **E1 Memorie + backup:** gata în v0.9-beta-56 (17.12.2026) — ciornă automată restaurată la redeschidere; la „Salvează XML” factura intră în memorie; Salvează backup (.zip) / Restaurează; amintire backup.
- [x] **E2 Listă facturi** (0.9-beta-57, 17.12.2026; stările vin în E4): căutare, filtru perioadă/client/stare, redeschidere, duplicare, storno din listă.
- [x] **Salvează + Generează XML** (beta-60; decis 17.12.2026, `docs/plan-salveaza-genereaza-xml.md`, macheta https://claude.ai/artifact/Ump7kFatxVVffLFt7U4g4g): varianta A, salvare și cu erori (cip „Cu erori”), contorul la prima salvare, cip „Fără XML” în listă.
- [x] **E3 Adresar clienți + produse** (0.9-beta-63, 17.12.2026; decis 17.12.2026, `docs/plan-e3-adresar.md`, macheta https://claude.ai/artifact/4CK1enB4WcLiyeyZ8cZEAp): reținute la orice salvare, facturile vechi citite o dată; sugestii la tastare; preț propus: ultimul la client > catalog > ultimul; ☰ Clienți și Produse, cu breadcrumb potrivit. Ajustat în 0.9-beta-64 (breadcrumb la fel peste tot, fișa produsului, Țară/Județ liste, ⋯ pe telefon).
- [x] **Memorie sigură + sincronizare între dispozitive** (0.9-beta-72, 18.12.2026; `docs/plan-sincronizare.md`, macheta v3 https://claude.ai/artifact/YPGPZhMgRxSZQhyRhZWQ3B): „Sincronizare” în locul Backup / Restaurare; folder pe calculator, Backup · Restaurează peste tot, Versiuni, cip „Conflict”. De verificat pe telefoane reale: `canShare` pentru .zip (Android) și `showDirectoryPicker` pe Android.
  - `navigator.storage.persist()` + stare în meniu („Memorie protejată”, „Ultima sincronizare: acum 2 min”).
  - **Calculator (Chrome/Edge/Opera):** folder ales o dată (`showDirectoryPicker`), în alt loc pe fiecare dispozitiv, legat de OneDrive/Drive/Dropbox/Syncthing; automat: scrie `efactura-sync/<CUI>/<dispozitiv>/<dată-oră>.zip` la câteva secunde după o modificare (ultimele 30 pe dispozitiv), citește la deschidere, la revenirea în fereastră și la câteva minute. Permisiunea poate cere un clic după repornirea browserului.
  - **Telefon (manual):** „Adu din sincronizare” = alegi `.zip`-ul din OneDrive/Drive/iCloud; „Trimite” = butonul Partajează (Web Share) spre Drive/OneDrive/Fișiere; dacă browserul refuză `.zip` (posibil Chrome Android, de verificat cu `canShare`) → descărcare + „Salvează în”. Firefox/Safari pe calculator: tot manual.
  - **Îmbinare** pe înregistrare (id + data modificării): nou → se adaugă; schimbat pe un singur dispozitiv → se ia; încasările se adună; șters vs. schimbat → rămâne cel schimbat; schimbat pe ambele → ciorne/clienți/produse: cea mai nouă (cealaltă în versiuni), **facturi emise: ambele păstrate, cip „Conflict”, alege utilizatorul**. Anunț „3 facturi aduse de pe PC birou”. De verificat: id stabil + data modificării în baza de azi (altfel migrare + fixtură).
  - **Versiuni:** meniu „Versiuni” → previzualizare → restaurare doar la cerere.
  - **Serii (decis 17.12.2026):** fiecare dispozitiv / utilizator emite pe seria lui (`TST-L`, `TST-P`, `TST-ANA`); ceilalți îi văd facturile, dar nu emit pe ea; număr dublat la îmbinare → avertisment.
  - **Mai mulți utilizatori ai firmei:** folder partajat în serviciul lor de cloud; accesul îl dă firma.
  - Nu: WebRTC (cere server de semnalizare), login Google/Microsoft în aplicație. Opțional mai târziu: parolă de criptare a backup-urilor.
- [x] **E4 Stare factură + încasări** (0.9-beta-66, 18.12.2026; decis 18.12.2026, macheta https://claude.ai/artifact/N7jjvcSWPVM4kznGGwVT6Y, deciziile în `docs/plan-aplicatie-portabila.md` § E4; de implementat în sesiune nouă, = v0.9-beta-66): trimisă SPV (comutare) + încasări parțiale (sumă + dată), scadență și sold în listă, filtre Neîncasate / Restante / Netrimise SPV; scadențe și „Plătită” și la facturile primite (după E2b).
- [x] **E5 Recurente** (0.9-beta-67, 18.12.2026; decis 18.12.2026, macheta https://claude.ai/artifact/KRW3vgtfJ2xRswECM4pHwt; tot în beta-67: Factură Nouă direct + ⚙ Numerotare, pașii la editare pe telefon, macheta https://claude.ai/artifact/6UjWf63yFUqtJFmEuAKMeV): Repetă lunar / trimestrial / anual / la N zile-săptămâni-luni-ani, în ziua facturii / 1 / ultima / alta; propunere la deschidere, emitere una câte una.
- [x] **E6 Rapoarte** (0.9-beta-78, 19.12.2026; decis 18.12.2026, macheta https://claude.ai/artifact/MATYzaQ8PQmGCKTaY35MjX, deciziile în `docs/plan-aplicatie-portabila.md` § E6; de implementat în sesiune nouă, = v0.9-beta-78): perioadă; carduri Facturat · TVA colectată · TVA deductibilă (Primite) · TVA de plată; pe luni; top clienți; valuta în RON la cursul din factură; „Tipărește / PDF” (A4). Exportul ZIP rămâne în Facturi (beta-76).
- [x] **E7 Instalabilă, merge fără internet (PWA)** (0.9-beta-71, 18.12.2026; decis 18.12.2026, macheta https://claude.ai/artifact/QnekEoMFxxEHLJAFVkA4Wz: fără internet = eticheta în antet + ANAF estompat; versiune nouă = notificare jos; Instalează doar în ☰): pictogramă pe desktop/telefon, se deschide și emite facturi fără internet (nu merg doar funcțiile ANAF).

## Idei amânate (fără cerere reală)

- [x] **Diff XML** (A15, beta-84, `docs/plan-diff-xml.md`): fișierul încărcat față de XML-ul de acum, unul sub altul / alături, din „XML ▾” (pe telefon „Diferențe” în bara de jos).
- [ ] Verificare semnătură XML, doar citire (A7)

## Calitate

- [x] **Escapare** (0.9-beta-65, 17.12.2026) în `js/print.js` (părți, articole, defalcare TVA) și peste tot unde textul din XML ajunge în HTML + Content-Security-Policy + test cu XML care conține cod. Înainte de E2b (facturi primite de la alții).
- [x] **`parseFloat` → `numeric.js`/`Big`** peste tot în `js/` (beta-75): TVA în moneda TVA rotunjit greșit (47.50 × 4.0100 → 190.47), reducerea sub 1 leu ascunsă la tipărirea compactă; `test/reguli.sh` (în `run.sh` și CI) pică dacă `parseFloat(` reapare.
- [x] **Buget `js/vendor/`** (beta-75): `test/reguli.sh` pică peste 256 KB gzip (azi 181 KB; fonturile nu intră).
- [x] Antet scund, butoanele pe rândul breadcrumb (beta-90): varianta B (unelte, iconiță deasupra, text dedesubt), aleasă de Marius 19.12.2026; machete: https://claude.ai/artifact/Vnor9RsLbAh6nuGN5nmtpc . Subsol pe un rând, la stânga (beta-89/90).
- [ ] `js/script.js` (860 linii după beta-88, planul încheiat; mutate `codes.js`, `xml.js`, `numbering.js`, `dates.js`, `locations.js`, `identifications.js`, `dom.js`, `totals.js`, `br-panel.js`, `xml-write.js`, `state.js`, `form.js`, `xml-read.js`, `files.js`, `new-invoice.js`, `suggest.js`; funcțiile ANAF din editor rămân, depind de formular): la fiecare atingere a unei zone, mutare într-un modul separat (ca `anaf.js`, `mobile.js`, `pdf.js`). Fără rescriere mare. Plan pe pași: `docs/plan-script-split.md`.
- [~] Verificare pe telefon real: bara de jos se ascunde cu tastatura deschisă — Android verificat de Marius; iOS **neverificat** (nu avem iPhone, 19.12.2026). Din beta-79 bara se ascunde după `visualViewport`, care există și în Safari.

## Scoase din plan

- Trimitere în SPV / OAuth cu token USB (B2): necesită backend; aplicația e editor.
- Completare din PDF prin OCR/LLM (A22): refuzat explicit.
- Link partajat cu XML în URL (A18): fără nevoie reală.
- Undo/redo complet și „state central” (A16, E5): reluat doar dacă memoria o cere.
- `trusted_proxies` în receiver: inutil, căutarea CIF e publică din beta-47.
