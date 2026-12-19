# Plan: Aplicație de facturare portabilă (E1–E7)

Decis cu Marius: principiile pe 16.12.2026 (în `TODO.md`), ecranele pe 17.12.2026. Machete: https://claude.ai/artifact/N5ukVdECWXnvB5Y6yfsB7d (navigare, E1–E7; desktop 1280 și telefon 412).

## Cum se lucrează la o etapă (pentru sesiunea de implementare)

1. Citește integral acest plan, secțiunea „Aplicație de facturare portabilă” din `TODO.md`, planșele etapei din machete și regulile de teste/release din `CLAUDE.md` (romfast-website).
2. Deciziile de mai jos nu se rediscută. Ce nu acoperă planul: alege varianta cea mai simplă care îl respectă și adaug-o la „Am ales eu”, cu data.
3. Implementează doar etapa cerută. Codul nou stă în `js/app/`; codul de azi se atinge doar unde scrie în „Arhitectura comună”.
4. Suita existentă rămâne verde **fără modificarea testelor vechi**. Dacă un test vechi trebuie schimbat, te oprești și întrebi.
5. Testele etapei (secțiunea ei + „Teste de migrare” + „Reguli de test comune”), fiecare dovedit că pică pe codul de dinainte. Sume doar cu `Big` / `numeric.js`, fără `parseFloat` în codul nou.
6. Capturile de așezare (1280, 390×844, 412×915) se privesc înainte de commit.
7. Release (vezi „Ordinea și versiunile beta”): `bash test/run.sh` 100% → skill-ul `deploy-efactura` → `CHANGELOG.md`, `COVERAGE.md`, bifă în `TODO.md` și `/workspace/claude-agent/TODO.md`. Mai multe etape într-o sesiune = câte un release pentru fiecare, în ordine.
8. La final, raport scurt pe etapă: ce s-a schimbat, testele noi, ce ai ales singur, ce a rămas deschis.

## Decizii

Din 16.12.2026 (nu se mai discută): fără backend; memoria în IndexedDB, fără bibliotecă nouă; backup și restaurare dintr-un `.zip`; o singură firmă furnizor per browser; recurente lunare propuse la deschidere; export ZIP cu XML-uri; SPV rămâne în afara aplicației (bifă manuală); editorul de azi rămâne mereu funcțional; fiecare etapă iese ca beta pe romfast.ro. (Bifa „Funcții noi (beta)” din 16.12 s-a scos pe 17.12, vezi decizia 2.)

Din 17.12.2026 (pe machete):

1. **Navigare: meniu ☰** în stânga antetului (varianta C). Se deschide un sertar cu Factură, Facturi, Clienți, Produse, Rapoarte, apoi Backup / Restaurare. Antetul rămâne ca azi. Pe telefon e același sertar, peste pagină.
2. **Fără bifa „Funcții noi (beta)”** (Marius, 17.12.2026): aplicația nu are încă utilizatori, iar „beta” nu le spune nimic. Funcțiile noi apar direct, la fiecare etapă. Editorul de azi se apără prin teste, nu prin bifă (vezi „Cum nu stricăm editorul de azi”).
3. **Ciorna la redeschidere: întreabă.** O bandă „Ai o factură nesalvată · TST 20260043 · CLIENT TEST SRL · 297,50 · ieri 16:42” cu Continuă / Renunță. Formularul pornește gol până alegi. „Renunță” șterge ciorna, cu Anulează câteva secunde.
4. **Amintirea de backup: bandă după 7 zile**, doar dacă au apărut facturi noi de la ultimul backup (sau dacă n-a existat niciun backup). Bandă: „Ultimul backup: acum 9 zile. 12 facturi noi de atunci.” cu Salvează backup / Mai târziu. „Mai târziu” o ascunde 24 de ore.
5. **Restaurarea are implicit „Adaugă la ce am”.** La aceeași factură (același număr) cu alt conținut rămâne cea din browser. La final apare raportul: N adăugate, M identice, K diferite păstrate din browser (lista lor). „Înlocuiește tot” rămâne opțiunea a doua; înainte de ea se descarcă automat un backup al datelor de acum.
6. **Lista de facturi pe telefon: carduri** (client, total, număr, dată, stare).
7. **Starea și încasările se văd în listă și într-o bandă în editor** (varianta B): Ciornă → Emisă → Trimisă ANAF → Încasată, cu „+ Încasare”.
8. **Recurentele se emit una câte una prin editor** (varianta B): „Recurente: 1 din 2 · Sari peste · Salvează XML și următoarea →”.
9. **O singură pagină „Facturi”** (Marius, 17.12.2026): nu există o pagină separată de încasări. E4 adaugă coloanele și filtrele de încasare în lista din E2.

Am ales eu (nu au fost întrebări; se pot schimba la cerere):

- Un nou „Salvează XML” pe o factură care există deja în memorie (același număr) actualizează aceeași înregistrare. Starea și încasările ei rămân. Dacă factura e marcată „Trimisă ANAF”, întâi se cere confirmare.
- (E1, 17.12.2026) Anunțul de la prima factură salvată („Facturile stau în acest browser…”, cu „Am înțeles”) e o **bandă** deasupra formularului, nu o fereastră peste pagină: nu blochează editorul și nu schimbă testele vechi care salvează XML.
- (E1, 17.12.2026) Fără niciun backup, cele 7 zile ale amintirii se numără de la prima factură salvată în memorie. Textul benzii atunci: „Niciun backup până acum. N facturi doar în acest browser.”
- (E1, 17.12.2026) Cât timp e afișată banda „Ai o factură nesalvată”, ciorna nu se rescrie (altfel prima tastare ar înlocui ciorna veche înainte de alegere).
- (E1, 17.12.2026) Al doilea tab vede banda „Aplicația e deschisă și în alt tab; ciorna se salvează acolo.” și preia scrierea ciornei când primul tab se închide.
- (E1, 17.12.2026) `window.efacturaApi` are, pe lângă funcțiile din listă, `currentInvoiceCopy`, `keepInclVatRaw` și `restoreInclVatRaw`, scoase din `generateNewInvoice` (același cod, folosit și de ciornă). `collectFormSummary` nu s-a adăugat: în E1 ciorna își ia numărul, clientul și totalul direct din câmpuri și din XML; se adaugă când îl cere o etapă.
- (E1, 17.12.2026) Raportul restaurării: „Restaurare gata: adăugate N · identice M · diferite, păstrate cele din browser: K” (fără acordul la plural), cu lista numerelor dedesubt.
- (E1, 17.12.2026) Fixturile de format `fixtures/backup/backup-v1.zip` și `fixtures/db/v2.json` se generează din aplicație cu `MAKE_FIXTURES=1` (teste sărite altfel, în `app-backup.spec.ts` și `migrare.spec.ts`).
- (E2, 17.12.2026) Pagina Facturi stă în aceeași pagină cu editorul: ☰ → Facturi pune `body.app-view-list`, care ascunde formularul, pașii și bara de jos de pe telefon, și butonul „Stornează” din antet. „Alege Fișier” și „Factură Nouă” rămân în antet și întorc la editor (orice factură pusă în editor, prin `efactura:invoice-loaded`).
- (E2, 17.12.2026) Stornează din listă pune pe storno **numărul următor din serie și data de azi** (ca „Factură Nouă”), cu referința la factura stornată. Altfel stornoul ar avea numărul facturii stornate, iar „Salvează XML” ar înlocui factura în memorie. Pentru asta, `window.efacturaApi` are `nextInvoiceNumber()` (numărul din serie, fără să consume contorul) și `isUnsaved()`.
- (E2, 17.12.2026) Factura cu modificări nesalvate: confirmarea dinaintea deschiderii alteia din listă e `confirm()` din browser („Factura din editor are modificări nesalvate. Le pierzi și deschizi alta?”), ca la Șterge.
- (E2, 17.12.2026, schimbat la cererea lui Marius în beta-58) O factură salvată cu „Prețuri cu TVA inclus” se deschide din listă cu comutatorul pornit și prețurile exact cum au fost tastate: înregistrarea ține și prețurile cu TVA (`inclRaw`, ca la ciornă). Facturile salvate înainte (doar `inclVat`) pornesc comutatorul cu prețurile recalculate din cele fără TVA.
- (E2, 17.12.2026) Tip „Storno” = tip 381 sau total de plată negativ; cipul arată și numărul facturii stornate, dacă există. Totalul de sus se face pe monede („… RON + … EUR”). Ciorna apare doar fără căutare și fără filtru de client, indiferent de perioadă.
- (E2, 17.12.2026) Ordinea: data, apoi numărul, cea mai nouă sus. Căutarea ignoră diacriticele și literele mari.
- (E3, 17.12.2026) Lista de sugestii a catalogului (`script.js`) a devenit una generală, `_showSuggest`, cu ↑↓ Enter Esc, și servește și clienților (prin `efacturaApi.showSuggest`). Produsele vin din aplicație prin `efacturaApp.suggestProducts`; fără memorie, ca înainte, din catalog.
- (E3, 17.12.2026) La fiecare salvare adresarul se recalculează din toate facturile (număr de facturi, prima/ultima, folosit de N ori). E simplu și corect; se poate face incremental dacă memoria ajunge la mii de facturi.
- (E3, 17.12.2026) Adresarul se completează și după o restaurare (un backup doar cu XML-uri aduce și clienții, și produsele).
- (E3, 17.12.2026) Cheia clientului rămâne cea de la creare, chiar dacă în fișă se schimbă CUI-ul. Județul în fișă e codul (RO-CJ), câmp text. Contul (IBAN) clientului nu se reține: editorul nu are câmp pentru el.
- (E3, 17.12.2026) „Produs nou” e un formular în pagina Produse. Prețul de catalog al unui produs se pune din rândul deschis (sub istoric). Liniile din memorie au și `vatType`.
- (beta-64, 17.12.2026) Fișa produsului arată doar ultimul preț la fiecare client (decis de Marius: tot istoricul nu ajută). „Produs nou” deschide fișa goală, ca la Clienți. Denumirea nu se poate schimba la un produs fără cod care e pe facturi (s-ar rupe legătura cu prețurile lui).
- (beta-64, 17.12.2026) Breadcrumb varianta A: butonul înapoi la factură rămâne „← număr” (nu ✎), ca testele vechi `app-crumb` să rămână neschimbate.
- (beta-65, 17.12.2026) Content-Security-Policy prin `<meta>` (merge și pe GitHub Pages, unde nu putem pune antete). Butoanele cheamă funcțiile prin `data-click="fn(args)"` citit de un singur ascultător, fără eval; `style-src` păstrează `'unsafe-inline'` (stilurile inline sunt multe și nu rulează cod). Editorul își are escaparea lui (nu importă din `js/app/`), ca să meargă și cu modulul blocat.
- (E3, 17.12.2026) Clienți și Produse folosesc aceeași clasă `body.app-view-list` ca pagina Facturi (formularul, pașii și bara de jos ascunse).
- (E4, 18.12.2026) „Ultimele 3 luni” = luna curentă și cele două dinainte, întregi. E prima opțiune și cea implicită (testul vechi din `app-lista.spec.ts` schimbat cu acordul lui Marius).
- (E4, 18.12.2026) Cipurile de excepție (Storno · număr, Cu erori, Fără XML, Ciornă nesalvată) rămân: pe calculator lângă client, pe telefon pe a treia linie, doar la rândurile care le au. Starea de plată și SPV nu au cipuri.
- (E4, 18.12.2026) Storno-ul nu are sold și nici „Încasare” în ⋯; doar starea SPV. Factura stornată total ajunge la sold 0,00 (verde) și iese din Neîncasate; nu are un cip „Stornată”.
- (E4, 18.12.2026) Încasarea peste sold cere confirmare; soldul nu coboară sub 0,00. Data se alege cu câmpul de dată al browserului.
- (E4, 18.12.2026) Lângă „N facturi · total X” apare „· sold Y” (în moneda facturilor), în același loc ca totalul.

## Arhitectura comună

### Cum nu stricăm editorul de azi (fără bifă)

- Codul nou stă separat, în `js/app/` (`db.js`, `draft.js`, `backup.js`, `list.js`, `clients.js`, `payments.js`, `recurring.js`, `reports.js`, `menu.js`). `script.js` îl încarcă cu `import('./app/index.js')`. Dacă modulul nou nu pornește (eroare, IndexedDB lipsă), editorul merge mai departe ca azi.
- Toată suita existentă (~300 de teste funcționale + așezare) trebuie să rămână verde **fără să modificăm testele vechi**. Dacă un test vechi trebuie schimbat, e semn că am atins editorul și se discută.
- Legătura cu editorul trece prin evenimente și un obiect mic, nu prin cod amestecat în `script.js`:
  - `saveXMLCore()` emite `efactura:xml-saved` cu `{ xml, number }`, după `downloadXML`, care va întoarce șirul XML descărcat (azi nu întoarce nimic).
  - `parseXML()` emite `efactura:invoice-loaded`.
  - `window.efacturaApi = { parseXML, fillXmlFromForm, createEmptyInvoice, generateNewInvoice, handleStorno, collectFormSummary }`: funcții care există deja; se expun doar.
- **Baza din browser se deschide dintr-un singur loc, fără migrare** (Marius, 17.12.2026: catalogul de azi n-a fost folosit de utilizatori, doar în teste). `openCatalog()` din `storage.js` și codul nou folosesc aceeași funcție, `openDb()`, care creează toate sertarele (store-urile) deodată. Baza pornește direct cu schema de mai jos; nu se păstrează date din baza veche. `DB_VERSION = 2` doar ca browserele de test, care au deja baza veche cu `products`, să primească sertarele noi.

### Schema IndexedDB (baza `efactura`)

| Store | Cheie | Indexuri | Conținut |
|---|---|---|---|
| `products` | `id` | `name`, `sellerItemID`, `cpvCode` | ca azi + `useCount`, `lastUsed` |
| `invoices` | `id` (UUID) | `number` (unic), `issueDate`, `customerKey`, `savedAt` | vezi mai jos |
| `clients` | `key` | `name` | câmpurile clientului din formular (`CUSTOMER_FIELDS`) + `firstSeen`, `lastInvoice`, `count` |
| `payments` | `id` (UUID) | `invoiceId` | `{ invoiceId, date, amount, method, doc }` |
| `meta` | `k` | — | `{ k: 'schema', v: 2 }`, `lastBackupAt`, `lastBackupInvoiceCount`, `draft`, `recurringSnooze`, `backupSnooze` |

Factura din memorie:

```js
{
  id, number, typeCode,              // 380 / 381; storno = 380 cu total negativ
  issueDate, dueDate,                // ISO yyyy-mm-dd
  customerKey, customerName, customerCui,
  currency, totals: { net, vat, total, payable },   // șiruri zecimale (Big), ca în numeric.js
  vatByRate: [{ rate, type, base, vat }],
  lines: [{ name, qty, unit, price, vatRate, sellerItemID }],  // pentru istoricul de prețuri (E3)
  billingRef,                        // numărul facturii stornate, dacă e cazul
  xml,                               // exact șirul descărcat
  inclVat,                           // starea comutatorului „Prețuri cu TVA inclus”
  anaf: { sent: false, index: '', at: null },       // E4
  recurring: null | { n, unit, day, next },              // E5
  savedAt, updatedAt, origin: 'editor' | 'restore'
}
```

- `customerKey` = CUI fără „RO” (`12345674`). Pentru persoane fizice fără CUI: `pf:` + numele în litere mici.
- Sumele sunt șiruri zecimale și se adună cu `Big`. Fără `parseFloat` în codul nou.
- Câmpurile E3–E5 (`lines`, `anaf`, `recurring`) intră în schemă de la E1, ca să nu fie nevoie de o migrare la fiecare etapă. Ele sunt doar citite mai târziu. Store-urile `clients` și `payments` se creează tot de la început, goale până la E3/E4.
- **Migrări cu teste de la prima versiune** (Marius, 17.12.2026). Baza de pornire e `DB_VERSION = 2`; nu se păstrează date din baza de test v1. De aici încolo, orice schimbare a bazei sau a formatului de backup vine cu migrare și test:
  - `onupgradeneeded` face `switch (oldVersion)` în cascadă: `case 0` creează tot; `case 1` (bazele de test) adaugă sertarele lipsă; fiecare versiune nouă adaugă un `case` care transformă datele existente, fără să șteargă nimic.
  - Pentru fiecare versiune publicată se păstrează o fixtură cu date: `test/e2e/fixtures/db/v<N>.json` (facturi, clienți, produse, încasări, `meta`), scrisă în momentul release-ului.
  - Formatul backup-ului are și el versiune (`backup.json` → `version`). Pentru fiecare format publicat se păstrează un backup real: `test/e2e/fixtures/backup/backup-v<N>.zip`. Restaurarea trebuie să accepte toate formatele vechi.
  - `meta.schema` ține versiunea bazei; un backup mai nou decât aplicația e refuzat cu mesaj.
- **Profilul, seria, logo-ul și certificările rămân în localStorage** (`efactura.profil.v1`, `efactura.sequence.v1`, `efactura.branding.v1`), cum sunt azi. Intră în backup.

### Ce se scrie la „Salvează XML”

1. Editorul face exact ce face azi: validare, `downloadXML`, `_unsaved = false`, contorul seriei. **Memoria nu blochează niciodată descărcarea.**
2. Apoi, la `efactura:xml-saved`, într-o singură tranzacție `readwrite` pe `invoices` + `clients` + `products` + `meta`:
   - `invoices`: înregistrare nouă, sau actualizarea celei cu același număr (cu confirmare dacă e trimisă la ANAF).
   - de la E3: clientul (după `customerKey`), produsele de pe linii (după `sellerItemID`, altfel după denumirea în litere mici; prețul fără TVA cu 6 zecimale, ca la catalog).
   - ciorna se șterge.
3. Toast: „XML descărcat · factura TST 20260043 e în memorie (43 facturi)”. Dacă scrierea eșuează (cotă, mod privat): toast de eroare „XML-ul s-a descărcat, dar factura nu a intrat în memorie”, cu motivul.

### Legătura cu catalogul și profilul de azi

- Catalogul (`products`, `catalog.js`) devine fila Produse. Structura rămâne, căutarea și „Salvează în catalog” rămân. Modul stabil continuă să-l folosească la fel.
- Profilul furnizorului rămâne singura sursă pentru datele firmei. „O firmă per browser”: CUI-ul din profil intră în numele backup-ului și se verifică la restaurare.

### Mai multe tab-uri

- `navigator.locks.request('efactura-editor', { ifAvailable: true })`: doar tab-ul care ține lock-ul scrie ciorna. Celelalte afișează „Aplicația e deschisă și în alt tab; ciorna se salvează acolo.”
- `BroadcastChannel('efactura')`: după fiecare scriere, celelalte tab-uri își reîncarcă lista sau rapoartele.
- `db.onversionchange` → `db.close()` + bandă „Aplicația s-a actualizat în alt tab — Reîncarcă”, ca un tab vechi să nu blocheze trecerea la o versiune nouă.

### Riscuri comune

| Risc | Ce facem |
|---|---|
| Browserul șterge datele (curățare, Safari șterge după 7 zile fără vizită la site-urile neinstalate) | `navigator.storage.persist()` la prima salvare în memorie; amintirea de backup (decizia 4); E7 (instalată = nu se mai aplică regula Safari). Fereastra de pornire spune clar: „Facturile stau în acest browser. Faceți backup.” |
| Cotă de stocare | Un XML are 10–40 KB, deci ~1.000 facturi ≈ 30 MB, sub cotele obișnuite. `navigator.storage.estimate()` se afișează în fereastra Backup; peste 80% apare avertisment. `QuotaExceededError` → toast, XML-ul e deja descărcat. |
| Mod privat / IndexedDB lipsă | Bandă „Mod privat: facturile nu se păstrează după închidere”; editorul merge ca azi. |
| Ciornă coruptă sau dintr-o versiune mai veche | Se citește cu `try`; la eroare e ignorată și ștearsă, fără să blocheze pornirea. |

## E0 — Fără CDN (Pikaday, fonturi, QR local)

Azi pagina ia trei lucruri de pe alte servere (CDN): calendarul Pikaday (`cdnjs`, `index.html`), fonturile Geist (`fonts.bunny.net`, `index.html`) și biblioteca de cod QR din șabloanele de tipărire (`cdnjs`, `templates/print.html`, `templates/print-compact.html`). Dacă unul cade sau lipsește internetul: fără calendar, alt font, factura tipărită fără QR. E0 le aduce în `js/vendor/` (și `styles/fonts/`), ca restul bibliotecilor (big.js, JSZip, jsPDF).

**Ce vede utilizatorul:** nimic nou; pagina arată și merge la fel.

**Ce se face:**
- Pikaday 1.8.0: `pikaday.min.js` + `pikaday.min.css` (licență MIT, fișierul de licență alături, ca la jsPDF). `script.js` îl folosește deja fără moment.js (formatarea zz.ll.aaaa e în cod), deci nu se schimbă nimic în el.
- Geist și Geist Mono: fișierele `.woff2` (latin + latin-ext, greutățile folosite) + `@font-face` în `styles/main.css`. Licență OFL.
- qrcodejs 1.0.0 în `js/vendor/`, referit relativ din ambele șabloane de tipărire.
- `test/e2e/helpers/test.ts`: cache-ul CDN (`installCdnCache`) nu mai e necesar pentru aplicație; rămâne doar dacă alt test îl cere. `CLAUDE.md` din romfast-website: rândul „Suita are nevoie de internet (Pikaday de pe CDN…)” se actualizează (internetul rămâne necesar doar pentru ANAF real).
- Bugetul `js/vendor/` din „Calitate” crește cu ~25 KB gzip (Pikaday + QR); fonturile ~100 KB, separat.

**Teste:** `tests/fara-cdn.spec.ts`: toate cererile către alte domenii decât al paginii sunt blocate (`context.route` → abort), apoi: calendarul se deschide și scrie data corect (05.11 rămâne 05.11), fontul calculat e Geist, tipărirea standard și compactă au QR-ul desenat. Pe codul vechi pică (calendarul nu există). Suita de așezare trebuie să rămână fără diferențe vizibile (capturile privite).

## E1 — Memorie + backup

**Ce vede utilizatorul**
- La prima factură salvată în memorie: fereastra „Facturile stau în acest browser… Faceți backup.” cu „Am înțeles”.
- Antet: butonul ☰. Meniul are deocamdată Factură și Backup / Restaurare. Facturi, Clienți, Produse și Rapoarte apar în etapele lor.
- Banda de ciornă (decizia 3) și banda de backup (decizia 4), deasupra formularului; pe telefon cu butoanele pe un rând, sub text.
- Toast-ul de la „Salvează XML”.
- Fereastra Backup și restaurare (macheta E1, secțiunea 3); pe telefon se deschide de jos.

**Date:** scrie `invoices`, `meta.draft`, `meta.lastBackupAt`. Citește tot (pentru backup).

**Ciorna:** la `input`/`change` în `#invoiceForm`, după 1 s fără tastare, formularul se scrie într-un XML (`fillXmlFromForm` pe o copie a `currentInvoice`, ca la Factură Nouă cu „Păstrează”), plus valorile tastate cu TVA, dacă e cazul. Se salvează în `meta.draft = { xml, inclRaw, number, customerName, total, at }`. La pornire, dacă există ciornă → banda. „Continuă” = `parseXML(draft.xml)` + valorile cu TVA puse la loc + recalculare (regula din `br-fresh`). Modul multi-fișier (bulk) nu are ciornă.

**În afara etapei:** lista facturilor (E2), adresarul (E3), stările (E4).

**Teste**
- `tests/app-memorie.spec.ts`:
  - modulul nou blocat (rută Playwright care refuză `js/app/`) → editorul merge, Salvează XML descarcă fișierul;
  - Salvează XML → înregistrarea există, `xml` = fișierul descărcat (byte cu byte);
  - a doua salvare cu același număr = actualizare, nu dublură;
  - eroare IndexedDB simulată → XML descărcat + toast.
- `tests/app-ciorna.spec.ts`: tastare → reîncărcare → bandă → Continuă reface formularul (inclusiv prețuri cu TVA inclus, reduceri, livrare); Renunță + Anulează; două tab-uri (al doilea nu scrie ciorna).
- `tests/app-backup.spec.ts`:
  - drum dus-întors: backup → bază goală → restaurare → aceleași facturi, XML identic;
  - unire cu conflicte (decizia 5) și raportul;
  - Înlocuiește tot descarcă întâi backup-ul de acum;
  - backup de la alt CUI → refuz la unire;
  - `backup.json` cu `format` mai nou → refuz cu mesaj;
  - zip doar cu XML-uri (fără `backup.json`) → se încarcă facturile;
  - banda de backup apare după 7 zile (ceas mutat cu `page.clock`) și doar cu facturi noi.
- `br-fresh.spec.ts`: „Continuă” din ciornă.
- `migrare.spec.ts` (vezi „Teste de migrare”): baza de test v1 → v2, fixtura `v2.json`, `backup-v1.zip`, două tab-uri, versiune mai nouă refuzată.
- Așezare (`visual.spec.ts`), la 1280, 390×844 și 412×915: meniul ☰ deschis, banda de ciornă, banda de backup, fereastra Backup (cu raportul de restaurare).
- ANAF real: nu e nevoie (XML-ul nu se schimbă; testul byte cu byte acoperă).

## E2 — Lista facturilor

**Ce vede:** ☰ → Facturi. Desktop: tabel Număr / Data / Client / CUI / Total / Tip (macheta E2). Telefon: carduri (decizia 6). Căutare (număr, client, CUI), perioadă (luna asta implicit, luna trecută, trimestrul, anul, tot, interval), client. Sus: „N facturi · total X RON”. Ciorna, dacă există, e primul rând („Ciornă nesalvată”). Clic pe rând = se deschide în editor. Meniul ⋯ (pe telefon de jos): Deschide, Duplică, Stornează, Descarcă XML, Șterge.

**Date:** citește `invoices`. Ștergerea scoate factura și încasările ei, cu confirmare și Anulează.
- Duplică = `parseXML(xml)` + drumul „Factură Nouă cu Păstrează” (număr nou, data de azi).
- Stornează = deschide + `handleStorno()`.
- Lista citește tot cu `getAll()` și filtrează în memorie: sub ~5.000 de facturi e instant (ponytail: pentru mai multe, cursor pe indexul `issueDate`).

**În afara etapei:** stările și încasările (E4), exportul (E6), sortarea pe coloane (doar implicit, cea mai nouă sus).

**Riscuri:** factura deschisă din listă și modificată fără salvare → banda „modificări nesalvate” existentă (`_unsaved`) cere confirmare înainte de a deschide alta.

**Teste:** `tests/app-lista.spec.ts`: căutare, filtre, deschidere (formular == XML), Duplică (număr următor, data de azi, fără referințe), Stornează din listă, Șterge + Anulează, rândul de ciornă. ANAF real (`anaf-validare-reala.spec.ts`): o factură duplicată din listă. Așezare: lista plină, lista goală, meniul ⋯, la toate cele 3 lățimi.

## E3 — Adresar clienți + produse

> Plan detaliat și decizii (17.12.2026): `docs/plan-e3-adresar.md`.

**Ce vede:**
- La tastare în Nume și Cod TVA client: sugestii din adresar (nume, CUI, localitate, număr de facturi). Alegerea completează tot clientul și reface validările.
- La Denumire articol: sugestiile catalogului, plus produsele reținute din facturi, cu prețul propus (ultimul preț la acest client, altfel ultimul preț).
- ☰ → Clienți: tabel / carduri. Clic pe client = fișa: date editabile, facturile lui, „Factură nouă pentru client”.
- ☰ → Produse: catalogul + numărul de folosiri + istoricul prețului (din `invoices.lines`, fără store separat).

**Date:** la Salvează XML scrie `clients` și `products` (tranzacția comună). Citește `invoices.lines` pentru istoric.
- Dropdown-ul catalogului de azi (`_showCatalogDropdown`) se reutilizează pentru clienți, nu se scrie unul nou.

**În afara etapei:** import de clienți din CSV (idee amânată A21), unirea a doi clienți dubluri.

**Riscuri:** același client cu nume scrise diferit → cheia e CUI-ul, numele se actualizează la ultima factură. Persoane fizice → cheie după nume (pot apărea dubluri; acceptat).

**Teste:** `tests/app-adresar.spec.ts`: client reținut după emitere, sugestie după nume și după CUI, completare + validări proaspete, preț propus din ultima factură către client, istoric preț, fișa clientului. `br-fresh.spec.ts`: alegerea clientului și a produsului din adresar. Așezare: sugestii client (desktop + telefon cu tastatura), filele Clienți și Produse, fișa clientului.

## E4 — Stare + încasări (în pagina Facturi)

**Decis 17.12.2026, varianta finală din 18.12.2026** (macheta https://claude.ai/artifact/N7jjvcSWPVM4kznGGwVT6Y, desenată după „Densitate în ecranele aplicației” din `DESIGN.md`; decizia 9: aceeași pagină Facturi, nu una nouă).

**Ce vede:**
- **Filtre, ca azi:** căutare, perioadă (implicit ultimele 3 luni), client. Sub ele pastilele de stare Toate / Neîncasate / Restante / Netrimise SPV. Fără carduri de totaluri; sub listă un singur rând „N facturi · sold total X RON”.
- **Lista pe telefon:** 2 linii pe factură, în 3 coloane, totul la 14px, sub un cap de tabel (Client / Număr · SPV | Data / Scadența | Valoare / Sold):
  - linia 1: client · data facturii · valoare;
  - linia 2: număr + ✓ (trimisă SPV) sau — · scadența · sold;
  - soldul e roșu la restanță, verde la 0;
  - ⋯ în dreapta. Fără cipuri, fără butoane pe rând, fără cuvinte în plus.
- **Lista pe calculator:** Număr · Data · Scadența · Client · Valoare · Sold · SPV · ⋯, aceleași culori la Sold.
- **Meniul ⋯:**
  - întâi „Încasare” cu soldul în dreapta, care deschide fereastra;
  - apoi „SPV” cu starea în dreapta (Trimisă verde / Netrimisă); o atingere o comută, fără bifă;
  - apoi acțiunile de azi.
- **În editor**, pentru o factură din memorie, sub breadcrumb, două plăci egale:
  - SPV (starea; atingere = comută);
  - Sold (suma; „Încasare ›” deschide fereastra).

  Banda din decizia 7 se reduce la aceste două plăci.
- **Fereastra Încasare** (de jos pe telefon, `.app-sheet`):
  - titlu, apoi linia de context: număr · scadența · achitat X / total;
  - câmpurile Suma (propusă = soldul) și Data (azi);
  - butoanele Anulează și Salvează.

  Încasarea parțială e permisă. Nu există modalitate de plată, document sau index ANAF. Ca să poată fi corectată o încasare greșită, sub câmpuri apar încasările de până acum (dată · sumă · ✕), doar dacă există.
- **Scadența:** din DueDate; dacă lipsește, data facturii + 30 de zile.

**Date:** scrie `invoices.anaf`, `payments`. „Restantă” și „rest” se calculează, nu se scriu.
- Un storno cu `billingRef` scade din restul facturii stornate.
- Stornarea totală → factura apare „Stornată” și iese din „De încasat”.

**În afara etapei:** citirea stării din SPV, compensări, încasări în valută cu curs.

**Riscuri:** factură trimisă la ANAF modificată local → confirmare (decizia „am ales eu” 2). Suma încasată peste total → avertisment, nu blocare.

**Teste:** `tests/app-incasari.spec.ts`:
- comutarea SPV din ⋯ și din placa din editor;
- încasare parțială, apoi totală (Big, fără erori de rotunjire: 3 × 33,33 pe 99,99);
- restanță cu `page.clock`;
- storno parțial/total față de rest;
- filtrele de stare și perioada, soldul total;
- scadența lipsă = data + 30 de zile;
- încasările intră în backup și se restaurează legate de factură.

Așezare: lista cu toate stările (cap de tabel aliniat cu coloanele, număr lung la 390), meniul ⋯, fereastra Încasare, plăcile din editor (1280, 390, 412).

## E5 — Recurente

**Decis 17.12.2026; varianta finală pe 18.12.2026** (Marius: „recurența poate să nu fie doar lunară”; macheta https://claude.ai/artifact/KRW3vgtfJ2xRswECM4pHwt, aprobată 18.12.2026).

**Ce vede:**
- ~~În fereastra Factură Nouă: lista Repetă~~ — schimbat 18.12.2026 (vezi „Factură Nouă direct” mai jos): **placa „Repetă · Lunar ›”** în editor, lângă SPV și Sold, la o factură salvată.
- Placa deschide fereastra „Repetă”: „La fiecare [N] [zile / săptămâni / luni / ani]”, „În ziua” (doar la luni și ani): datei facturii / 1 (prima zi a lunii) / ultima zi a lunii / alta… (1–31), apoi „Următoarea: 31.03.2026, apoi 30.04.2026”. Anulează / Salvează; la o factură care se repetă deja și „Nu se mai repetă”.
- În meniul ⋯ din listă, sub SPV: rândul **Repetă · Lunar ›** (sau „Nu ›”), care deschide aceeași fereastră. Lista nu are alt semn pentru recurente. Storno-ul nu are rândul.
- La deschidere, când există recurente ajunse la dată: banda **„N facturi recurente de emis azi”** cu Vezi și emite / Mai târziu.
- **Vezi și emite** = fereastra „Facturi recurente de emis”: câte un rând pe 2 linii (client · total, apoi număr · repetarea · sold). Cele cu sold neîncasat pornesc nebifate, soldul roșu dacă e restant. Butonul „Emite N”.
- Emiterea e una câte una prin editor (decizia 8): banda **„Recurente: 1 din 2 · client”** cu „Salvează XML și următoarea →” (la ultima: „Salvează XML”) și „Sari peste”.

**Date:** `invoices.recurring = null | { n, unit: 'day'|'week'|'month'|'year', day: 1–31|'last'|null, next: 'yyyy-mm-dd' }` (câmpul există din E1, era mereu `null`: fără migrare, fără format nou de backup). Lunar = `{n:1, unit:'month', day: ziua facturii}`, trimestrial = 3 luni, anual = 1 an. `next` = prima dată de după data facturii care respectă regula; la luni și ani se caută în lunile `luna facturii + k·n`, iar ziua trece la ultima zi a lunii când luna e mai scurtă (31 → 28.02 → 31.03). Factura emisă preia regula cu `next` următor, iar cea veche o pierde (lanț), ca o recurentă să nu fie propusă de două ori. „Mai târziu” → `meta.recurringSnooze` 24 de ore (ca la backup).

**Drum:** fiecare factură trece prin `generateNewInvoice` cu „Păstrează” (aceleași articole și prețuri, număr din serie, prețuri cu TVA inclus păstrate exact). **Data facturii = data programată** (`next`), iar scadența are același număr de zile ca la factura veche; amândouă se pot schimba în editor înainte de salvare.

**În afara etapei:** emitere fără verificare, zi lucrătoare, sfârșit de recurență (după N facturi / la o dată).

**Teste:** `tests/app-recurente.spec.ts`:
- calculul datelor (lunar din 31, ultima zi, la 2 săptămâni, anual din 29.02);
- Repetă: placa din editor → Lunar; ⋯ arată „Lunar ›”; la 2 luni, ultima zi, cu „Următoarea”; la 2 săptămâni;
- banda în ziua programată (`page.clock`), nebifată cea neîncasată;
- emitere 1 din 2 + Sari peste; numerele consecutive; data = data programată, scadența cu aceleași zile;
- lanțul (nu mai apare după emitere, noua are `next` următor);
- „Mai târziu”; „Nu se mai repetă” din ⋯.

ANAF real: o factură recurentă emisă. Așezare: placa Repetă, fereastra Repetă, ⋯ cu Repetă, banda, fereastra de emis, banda „1 din 2” (3 lățimi).

**Am ales eu (E5, 18.12.2026):** data facturii = data programată (întrebare fără răspuns → recomandarea); recurența apare doar în ⋯ și pe placă, nu în listă; „Sari peste” lasă factura de emis; neîncasata (sold > 0) pornește nebifată, roșie doar dacă e restantă; banda spune „azi”.

### Factură Nouă direct + pașii la editare pe telefon (decis 18.12.2026, beta-67)

Marius: „butonul de factură nouă care face să apară formularul cu numărul următor încurcă foarte tare… ar trebui să apară separat, poate cu o rotiță setări” și „pe mobil vreau ca și editarea de factură să păstreze wizardul de la factura nouă și să se poziționeze pe pagina Verificare”. Macheta: https://claude.ai/artifact/6UjWf63yFUqtJFmEuAKMeV, ales **A**.
- **Factură Nouă** (antet) = un clic: factura goală cu numărul următor din serie (pe telefon: pașii, la Document). Dacă factura din editor are modificări nesalvate, întreabă întâi.
- **⚙ lângă „Număr Factură”** deschide „Numerotare” (serie, an, nr. următor, cifre, include an; Anulează / Salvează). O factură nouă încă nesalvată cu numărul vechi din serie primește numărul nou.
- „Păstrează clientul și articolele” dispare din fereastră: rămâne **Duplică** din ⋯ (și emiterea recurentelor), prin `generateNewInvoice({ keep: true })`.
- **Repetă** = a treia placă (SPV · Sold · Repetă).
- **Pe telefon**, o factură deschisă (XML, listă, ciornă) are aceiași pași ca factura nouă, deschisă pe **Verificare**.
- Teste: `tests/app-factura-noua.spec.ts`; testele vechi care treceau prin fereastra Factură Nouă trec acum prin clic direct / ⚙ / `generateNewInvoice({ keep: true })`.

## E6 — Rapoarte (decis 18.12.2026, = v0.9-beta-78)

Macheta: https://claude.ai/artifact/MATYzaQ8PQmGCKTaY35MjX. S-a ales **B** (cu Primite, TVA de plată), telefon 412 și pagina A4. Exportul ZIP pe perioadă s-a făcut deja în beta-76 (lista Facturi, `docs/plan-import-export-zip.md`) și **rămâne doar acolo**.

Decizii (Marius, 18.12.2026):
1. **Cardurile includ facturile primite:** Facturat (cu încasat și sold), TVA colectată (pe cote), TVA deductibilă (din Primite, cu numărul lor), TVA de plată = colectată − deductibilă, „până la 25.<luna următoare perioadei>”.
2. **Valuta se convertește în RON cu cursul din factură** (TaxTotal în RON, cel pus de beta-77 sau venit în XML). Facturile în valută fără TVA în RON nu intră în totaluri și apar într-un rând separat: „2 facturi în valută fără curs” (clic → lista Facturi pe ele).
3. **Acțiunea din Rapoarte: „Tipărește / PDF”** (fereastra de tipărire a browserului, Salvează ca PDF). Pagina A4: firma + CUI, perioada, totalurile, TVA pe cote (emise și primite), pe luni (emise, cu încasat), top clienți (cu CUI și număr de facturi), subsolul „Sume în RON; facturile în valută la cursul din factură.” + data și versiunea. Fără export ZIP în Rapoarte.

**Ce vede:** ☰ → Rapoarte.
- Perioadă: o listă (luna curentă, luna trecută, trimestrul curent, trimestrul trecut, anul curent, anul trecut, interval…), cum e la Facturi.
- Pe calculator: 4 carduri pe un rând; dedesubt tabelul pe luni (Luna, Facturi, Bază, TVA, Total, rând de total) și Top clienți cu bare (primii 4 + „Alți N clienți”). „Tipărește / PDF” e buton secundar la dreapta perioadei.
- Pe telefon: cardurile ca rânduri într-un singur card (etichetă + detaliu în stânga, suma în dreapta), tabelul pe luni în 3 coloane (Luna · nr., TVA, Total), Top clienți; „Tipărește / PDF” în ⋯.
- Perioadă fără facturi: cardurile cu 0,00 și tabelele goale cu „Nicio factură în perioadă”.

**Date:** doar citire din `invoices`, `received`, `payments` (fără schimbare de schemă). Sume doar cu `Big`.
- Storno / notă de credit (381 sau total negativ) cu minus.
- Facturile emise intră după `issueDate`; primitele la fel.
- Valuta: cursul se ia din XML-ul salvat (cele două TaxTotal), la calcul; în RON: TVA = TaxTotal RON, baza = baza × curs, rotunjită la 2 zecimale pe factură.

**În afara etapei:** formatele Saga/WinMentor, D300/D394 completate, grafice, export ZIP din Rapoarte, `linii.csv`.

**Teste:** `tests/app-rapoarte.spec.ts`: sume pe exemple cunoscute (2 cote, storno, factură EUR cu curs, factură EUR fără curs, primite), Big exact (fără erori de 0,01); TVA de plată negativă; perioadele (lună/trimestru/an/interval, granițele de zi); încasat/sold; top clienți și „Alți N”; „Tipărește” deschide pagina de tipărire cu aceleași cifre (`page.emulateMedia({ media: 'print' })`). Așezare: Rapoarte plină și goală, la 1280 / 390 / 412, și pagina tipărită.

**Am ales eu (E6, 19.12.2026):** perioada implicită = trimestrul curent; „Încasat” și „Sold” = ale facturilor emise în perioadă (nu încasările cu data în perioadă), încasările în valută la cursul facturii; cursul pe fiecare cotă, rotunjit la 2 zecimale pe factură, iar TVA colectată = suma cotelor; top clienți: cel mult 5 rânduri (4 + „Alți N” când sunt peste 5); rândul „facturi în valută fără curs” arată numerele, fără clic spre Facturi; TVA de plată negativă rămâne negativă, în roșu; pe interval și pe an nu apare termenul, ci numele perioadei; pagina tipărită folosește fontul sistemului (ca fișa primitei).

## E7 — Instalabilă, merge fără internet (PWA)

**Ce înseamnă:** azi aplicația e o pagină web: fără internet nu se deschide deloc. După E7:
- **Instalabilă:** Chrome/Edge (pe PC) și telefonul Android oferă „Instalează”. Aplicația primește o pictogramă pe desktop sau pe ecranul telefonului și se deschide în fereastra ei, fără bara de adrese, ca un program obișnuit. Nu e nevoie de magazin de aplicații sau de kit de instalare: e aceeași pagină, ținută de browser.
- **Merge fără internet:** la prima deschidere browserul păstrează o copie a fișierelor aplicației. Fără internet (pe drum, conexiune căzută) poți deschide aplicația, face, tipări și salva facturi. Nu merg doar funcțiile care vorbesc cu ANAF: „Caută” CUI, Validare ANAF, PDF ANAF.
- **Bonus:** pe iPhone (Safari), o pagină neinstalată își pierde datele după 7 zile fără vizită; instalată, nu.

**Precondiție:** E0 (fără CDN).

**Ce vede:**
- „Instalează aplicația” în meniul ☰ (doar unde browserul oferă `beforeinstallprompt`: Chrome, Edge, Android). Pe iPhone: textul „Partajare → Adaugă pe ecranul principal”.
- Fără internet: bandă „Fără internet. Facturile, tipărirea, PDF-ul și backup-ul merg. „Caută” ANAF, Validare ANAF și PDF ANAF revin când apare conexiunea.”
- Versiune nouă: „Versiune nouă — Reîncarcă”.

**Fișiere noi:** `manifest.webmanifest`, `sw.js`, iconițe. Cache cu numele = versiunea aplicației. Fișierele aplicației se iau întâi din cache; `receiver.php` și apelurile ANAF merg mereu prin rețea.
- `sync-to-website.sh`: verificat că noile fișiere nu sunt în lista de excluderi.
- Trebuie să meargă pe toate trei adresele: `romfast.ro/efactura-generator/`, `efactura.roa.romfast.ro`, GitHub Pages. Scope-ul se ia relativ.

**În afara etapei:** sincronizare între dispozitive, notificări.

**Riscuri:** un service worker vechi servește o versiune veche după deploy → cache pe versiune + banda „Reîncarcă” + `no-cache` pe `sw.js` în `.htaccess`.

**Teste:** `tests/app-pwa.spec.ts`:
- manifest valid;
- SW înregistrat;
- `context.setOffline(true)` → pagina se încarcă, se emite și se descarcă o factură, iar butoanele ANAF arată mesajul;
- versiune nouă → banda Reîncarcă.

`smoke:live` după deploy: `manifest.webmanifest` și `sw.js` răspund 200. Așezare: banda offline, „Instalează” în meniu.

## Backup și restaurare (detaliu)

**Fișierul:** `efactura-backup-<CUI furnizor>-<aaaa-ll-zz>.zip`, făcut cu JSZip (există deja în `js/vendor/`):

```
backup.json        { format: "efactura-backup", version: 1, schema: 2, createdAt, appVersion,
                     supplier: { cui, name }, counts: {...},
                     invoices: [ ...fără xml, cu "file": "facturi/2026-12/TST 20260043.xml" ],
                     clients: [...], products: [...], payments: [...],
                     settings: { profil, sequence, branding } }
facturi/<aaaa-ll>/<număr>.xml   exact XML-ul salvat
CITESTE.txt        ce e fiecare fișier și cum se restaurează
```

**Restaurarea** (decizia 5):
1. Se citește `backup.json`:
   - `format` greșit → refuz;
   - `version` mai mare decât știe aplicația → „backup făcut cu o versiune mai nouă; actualizați pagina”;
   - lipsește → se încarcă doar XML-urile, ca facturi `origin: 'restore'` (fără stări).
2. Previzualizare: „Backup din 01.12.2026 · 38 facturi (5 sunt deja aici, identice) · 16 clienți · 22 produse”.
3. Dacă CUI-ul din backup ≠ CUI-ul din profil și există facturi: unirea e refuzată („backup-ul e al altei firme”); se poate doar „Înlocuiește tot”.
4. **Adaugă la ce am** (implicit):
   - facturi după `number`: lipsă → adăugate; identice (`xml` egal) → sărite; diferite → rămâne cea din browser și intră în raport;
   - clienți după `key` și produse după `id`/denumire: se adaugă doar cele lipsă;
   - încasări după `id`: doar pentru facturile adăugate;
   - setările (profil, serie, logo) nu se ating dacă există; contorul seriei ia maximul dintre cele două.
5. **Înlocuiește tot:** întâi se descarcă automat backup-ul de acum, apoi într-o singură tranzacție se golesc store-urile și se scrie backup-ul, inclusiv setările.
6. Totul într-o tranzacție: la eroare nu rămâne o restaurare pe jumătate.

**Amintirea** (decizia 4): `meta.lastBackupAt` și numărul facturilor la acel moment. Banda apare la pornire și după fiecare Salvează XML, dacă au trecut ≥ 7 zile și există facturi salvate după ultimul backup. Fereastra Backup arată „Ultimul backup: …” și spațiul folosit.

## Ordinea și versiunile beta pe romfast.ro

Fiecare etapă = un release normal (`bash test/run.sh` 100%, capturi privite, skill-ul `deploy-efactura`), cu numărul următor de beta (azi v0.9-beta-54). Funcțiile noi apar direct (fără bifă); editorul de azi se verifică de fiecare dată cu toată suita existentă, nemodificată.

| Ordine | Etapă | Ce apare | Notă |
|---|---|---|---|
| 0 | E0 | nimic vizibil; pagina nu mai depinde de CDN-uri | testele nu mai au nevoie de cache CDN |
| 1 | E1 | memorie, ciornă, backup, meniul ☰ | `openCatalog` folosește `openDb` (singura schimbare a codului de azi); prima fixtură `v2.json` și `backup-v1.zip` + `migrare.spec.ts` |
| 2 | E2 | pagina Facturi | |
| 3 | E3 | adresar + produse | |
| 4 | E4 | stări + încasări în pagina Facturi | |
| 5 | E5 | recurente | are nevoie de E2 (lista) și e mai util după E4 (neîncasate) |
| 6 | E6 | rapoarte + export | |
| 7 | E7 | instalabilă, merge fără internet | după E0 |

La fiecare release:
- `CHANGELOG.md` și `COVERAGE.md` (rânduri noi);
- dacă s-a schimbat `DB_VERSION` sau formatul backup-ului: fixtura nouă (`v<N>.json` / `backup-v<N>.zip`) și testul ei în `migrare.spec.ts`;
- bifă în `TODO.md` și în `/workspace/claude-agent/TODO.md`;
- verificarea `#app-version` pe romfast.ro și efactura.roa.romfast.ro.

## Teste de migrare (din E1, apoi la fiecare schimbare de schemă)

`tests/migrare.spec.ts`, cu un helper `seedDbVersion(page, N, fixture)` care creează baza exact ca la versiunea N (store-uri, indexuri, date) înainte să se încarce aplicația:

- **Pentru fiecare fixtură `v<N>.json` mai veche decât versiunea curentă:** seed la v N → deschide aplicația → baza e la versiunea curentă și:
  - numărul de facturi, clienți, produse, încasări e același;
  - fiecare factură are `xml` identic și se deschide în editor;
  - sumele (`totals`, `vatByRate`) și starea (ANAF, încasări, recurent) au rămas;
  - câmpurile noi au valoarea implicită din migrare;
  - indexurile noi răspund (căutare după client, filtru pe perioadă).
- **Migrare în trepte:** v2 → curentă trece prin toate `case`-urile.
- **Baza de test v1** (doar `products`): după deschidere apar toate sertarele noi și aplicația pornește fără erori.
- **Pentru fiecare `backup-v<N>.zip`:** restaurare peste bază goală și peste bază cu date („Adaugă”), cu același rezultat ca la bază.
- **Ce nu se poate:** backup cu versiune mai mare decât aplicația → refuz cu mesaj; baza cu versiune mai mare (deschisă după un downgrade) → bandă „Aplicația e mai veche decât datele; reîncărcați”, fără să scrie nimic.
- **Două tab-uri:** tabul vechi deschis + tabul nou cu versiune mai mare → cel vechi primește `versionchange`, se închide și afișează banda „Reîncarcă”; migrarea nu rămâne blocată.
- **Pică pe codul vechi:** fiecare test nou de migrare se rulează întâi fără `case`-ul nou (fixtura nu se mai deschide sau datele lipsesc), apoi cu el.

Regula de release: **o versiune care schimbă `DB_VERSION` sau `backup.json.version` nu se publică fără fixtura nouă și testul ei.** Fixtura se generează din aplicația de dinainte de schimbare (un buton ascuns pentru teste sau `page.evaluate` care citește toate store-urile), nu se scrie de mână.

## Reguli de test comune

- Fixturi anonimizate: furnizor `FURNIZOR TEST SRL` RO76543210, client `CLIENT TEST SRL` RO12345674, serie `TST`.
- Fiecare context Playwright pornește cu IndexedDB gol. Datele de pornire se pun cu un helper `seedDb(page, {...})` în `test/e2e/helpers/`, printr-un backup `.zip` restaurat (testează și restaurarea).
- Test nou = dovedit că pică pe codul de dinainte (`git show HEAD:<fișier>`, apoi restaurare). La funcții noi pică trivial.
- ANAF real doar unde apare un XML pe un drum nou: Duplică (E2) și recurente (E5). Restul nu schimbă XML-ul; testele byte cu byte acoperă.
- Nu se rulează două suite în paralel; capturile din `test/e2e/visual-shots/` se privesc înainte de commit.
