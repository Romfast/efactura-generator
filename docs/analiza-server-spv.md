# Analiză: SPV direct și alte funcții care au nevoie de server

Scris pe 17.12.2026, la cererea lui Marius, în paralel cu E1. Nu e încă decizie: contrazice „SPV rămâne în afara aplicației” (16.12) și B2 din „Scoase din plan”. Marius alege.

## Decizie (Marius, 17.12.2026): datele utilizatorilor nu trec prin Romfast

Romfast nu vrea răspundere GDPR: nicio factură, niciun token SPV și nicio dată a utilizatorului nu trece prin serverele Romfast (romfast.ro, efactura.roa.romfast.ro). În plus, efactura.roa stă în spatele unui proxy, unde `REMOTE_ADDR` e IP-ul proxy-ului, deci limitele pe IP nu merg.

**Ce rezultă:**
- **SPV prin `receiver.php`-ul Romfast: NU.** Secțiunile 2–3 de mai jos rămân valabile doar pentru o **instalare proprie a firmei** (Docker pe serverul ei, cu cheia ei ANAF). Acolo firma își procesează singură datele, iar Romfast nu e persoană împuternicită. Pe adresele Romfast, SPV nu există.
- **Varianta fără server rămâne singura publică:** utilizatorul descarcă zip-urile din SPV (site-ul ANAF sau programul lui) și le trage în aplicație (E2b din TODO.md).
- **Atenție: azi deja trec facturi prin Romfast.** „Validare ANAF” și „PDF ANAF” trimit XML-ul întreg prin `receiver.php` (`js/anaf.js`). Asta contrazice decizia. Verificat cu `curl` pe 17.12.2026, din pagina publică:

| Serviciu ANAF public | Direct din browser? | Detaliu |
|---|---|---|
| PDF (`webservicesp…/transformare/FACT1`, `text/plain`) | **da** | răspunsul PDF are `Access-Control-Allow-Origin: *` |
| Validare (`…/validare/FACT1`) | **nu** | răspunsul nu are antet CORS |
| Validare prin `transformare/FACT1` fără `/DA` | **pe jumătate** | factură validă → PDF cu CORS (deci „ok”); factură invalidă → JSON cu erori **fără** CORS: browserul vede doar „a eșuat”, nu poate deosebi „invalidă” de „ANAF căzut” și nu vede erorile |
| Căutare CIF (`PlatitorTvaRest/v9/tva`, JSON) | **nu** | fără CORS; cu `text/plain` e respinsă de firewall-ul ANAF |

### Soluții fără server Romfast (verificate 17.12.2026 în Chromium, de pe romfast.github.io)

**Decizie (Marius, 17.12.2026): funcțiile rămân; un singur disclaimer în subsol; doar adresa serverului se schimbă singură.** În `footer.app-footer`, link „Date și confidențialitate”, care deschide sub subsol:

| Funcție / buton | Ce face cu datele |
|---|---|
| Facturi, clienți, ciornă | Se salvează doar în acest browser. |
| Încarcă XML, Salvează XML, Backup | Fișierele se citesc și se salvează doar pe calculatorul tău. |
| Caută (CIF) | Trimite CIF-ul la ANAF prin `<url server>`. Nu se rețin date. |
| Validare ANAF, PDF ANAF | Trimit factura (XML) la ANAF prin `<url server>`. Nu se rețin date. |

Rând final: „Altceva nu se trimite nicăieri.”
- `<url server>` = adresa reală a `receiver.php`, calculată din pagina curentă (`new URL('./receiver.php', location.href)`, afișată fără `https://`), ex. `romfast.ro/efactura-generator/receiver.php`. Pe Docker apare adresa instalării.
- Unde `ping` eșuează (GitHub Pages), cele două rânduri devin unul: „Caută (CIF), Validare ANAF, PDF ANAF — Indisponibile aici: pagina nu are `receiver.php` (serverul care le trimite la ANAF).”, iar rândul final: „Nu se trimite nimic nicăieri.”
- „Nu se rețin date” e adevărat azi: `validate`, `pdf`, `cif` din `receiver.php` nu scriu pe disc. Fluxul de integrare `?xml=` (`upload`) ține XML-ul temporar în `temp/`; e folosit doar de programe externe, nu de butoanele de mai sus. Dacă apar loguri cu date, textul se schimbă.
- Lista se ține la zi cu funcțiile noi (E2+): orice buton care trimite date primește un rând.
- Atinge `index.html` și `styles/main.css`, deci după release-ul E1, cu test și stare nouă în `visual.spec.ts`.

**Variante tehnice verificate, păstrate pentru mai târziu:**
- Validare + PDF direct din browser: `transformare/FACT1` (PDF cu CORS când factura e validă), apoi `transformare/FACT1/DA` ca să deosebim „invalidă” de „ANAF căzut”; erorile se pot vedea doar într-o filă ANAF (formular `POST text/plain target=_blank` la `validare/FACT1`).
- Căutare CIF din browser: imposibilă (ANAF v9, `bilant`, Registrul RO e-Factura, VIES — fără CORS sau blocate de firewall).

**Notă:** pagina servită de pe romfast.ro tot lasă IP-ul vizitatorului în logurile serverului web, ca orice site. Zero absolut e doar pe GitHub Pages. Pentru facturi și CUI-uri, varianta de mai sus nu trimite nimic la Romfast.

### Propunerea anterioară (înlocuită de soluțiile de mai sus)
  - **PDF ANAF:** direct din browser. Nu mai trece prin Romfast.
  - **Validare ANAF:** direct, prin `transformare` fără `/DA`. „Valid” se arată sigur. La eșec: „ANAF nu a acceptat factura sau nu răspunde. Verificările din aplicație arată problemele găsite; pentru lista exactă ANAF, încarcă XML-ul la https://www.anaf.ro/uploadxmi/” (link). Verificările locale (`br-ro.js`) rămân primul filtru. **Dezavantaj:** fără lista de erori ANAF în pagină. Altfel: validarea prin `receiver.php` rămâne, dar doar pe instalările proprii, nu pe adresele Romfast.
  - **Căutare CIF:** prin `receiver.php` trece doar CUI-ul unei firme (dată publică din registrul ANAF), nu o factură. Propun să rămână. Ca să nu ajungă IP-ul serverului blocat la ANAF, punem o **limită globală** (de exemplu 60 de căutări pe minut pe server), nu pe IP: așa nu contează că efactura.roa e în spatele proxy-ului. Dacă și CUI-ul e prea mult, butonul „Caută” dispare de pe adresele Romfast.
  - Testele (`anaf-validare-reala.spec.ts`) apelează deja ANAF direct, deci nu sunt atinse.
- §5.2 (token sigilat, limite pe IP) rămâne doar pentru instalările proprii.

## Pe scurt (analiza inițială, înainte de decizia de mai sus)

- **Se poate**, cu `receiver.php` în rol de intermediar fără memorie: serverul nu păstrează nici facturi, nici token-uri. Pagina rămâne HTML+JS. Facturile și token-ul stau în browserul utilizatorului.
- **Unde merge:** doar unde rulează PHP (romfast.ro, Docker). GitHub Pages rămâne fără SPV, ca azi fără Validare ANAF.
- **Ce câștigăm:** descărcarea automată a facturilor primite și trimise (arhiva SPV (E2b din TODO.md) se umple singură), starea fiecărei facturi trimise, apoi trimiterea direct din editor.
- **Precondiție obligatorie:** închiderea unei găuri de securitate care există deja (§5.1). Altfel o factură primită de la oricine poate fura token-ul SPV.
- **Cost:** o înregistrare la ANAF (o dată), ~250–350 de linii PHP 7.3 și un modul JS. Nu e nevoie de bază de date pe server.

## 1. Ce am verificat (17.12.2026)

| Fapt | Sursă |
|---|---|
| OAuth: `https://logincert.anaf.ro/anaf-oauth2/v1/authorize` și `/token`, grant „authorization code”, `token_content_type=jwt`, **client_secret obligatoriu** (Basic Auth) | PDF ANAF „Oauth_procedura_inregistrare_aplicatii_portal_ANAF” |
| Utilizatorul se autentifică cu **certificatul calificat** (token USB) și trebuie să aibă drept SPV PJ (reprezentant legal, desemnat sau împuternicit) | același PDF |
| Token-ul identifică certificatul (omul), nu aplicația; acoperă CUI-urile pe care le reprezintă certificatul | același PDF |
| Token de acces: 90 de zile. Token de reînnoire: 365 de zile; reînnoirea dă o pereche nouă (se salvează amândouă) | același PDF; anafpy |
| Codul primit la întoarcere se schimbă pe token în maximum **60 s** | același PDF |
| Limită generală: 1000 de apeluri/minut (429 peste) | același PDF |
| Limite pe zi: lista simplă 1500/zi/CUI; lista paginată 100.000/zi/CUI; descărcare 10/mesaj/zi; stareMesaj 100/mesaj/zi; upload fără limită (RASP 1000/zi) | anafpy (copie a fișierului ANAF de limite, nedatat) — **de reverificat la ANAF** |
| Mesajele se pot lista și descărca doar **60 de zile** | anafpy (eroarea din swagger + test real) |
| `descarcare?id=` întoarce un ZIP: factura (sau erorile) + semnătura MF | anafpy |
| Filtru listă: E = erori, T = trimise, P = primite, R = mesaje de la cumpărător | anafpy |
| URL de întoarcere înregistrat doar cu `https://`, potrivire exactă | anafpy (test real la înregistrare) |
| Browserul nu poate apela direct `api.anaf.ro` cu token: preflight OPTIONS → **405** | verificat cu `curl` |
| Verificarea semnăturii MF (`api.anaf.ro/api/validate/signature`) cere același token Bearer | verificat cu `curl` (401 fără token) |
| Cursul BNR (`curs.bnr.ro/nbrfxrates.xml`) nu are CORS | verificat cu `curl` |
| PKCE (OAuth fără secret) | **neconfirmat**; nu contăm pe el |

## 2. Cum ar arăta (arhitectura recomandată: token în browser, server fără memorie)

```
Browser (index.html)                    receiver.php                 ANAF
 ☰ → Conectează SPV ───────────────► ?action=oauth-start ──302──► logincert (certificat USB)
                                      ?action=oauth-callback ◄── code
                                        schimbă code→token (secretul stă doar aici)
 token salvat în IndexedDB ◄─ pagină mică: postMessage(token) + window.close()
 Sincronizează ─(token în antet)─►  ?action=spv&op=lista|descarcare|stare|upload ──► api.anaf.ro
 zip-urile → arhiva locală ◄──────  răspunsul transmis neschimbat, nimic scris pe disc
 La 80 de zile ────────────────────► ?action=oauth-refresh (refresh token + secret) ──► logincert
```

- **Secretul aplicației** (client_id, client_secret) stă în `config.json` / `ANAF_CLIENT_ID`, `ANAF_CLIENT_SECRET`, ca `api_key` azi. Nu intră în repo.
- **Token-ul utilizatorului** stă doar în browserul lui (IndexedDB, sertarul `meta`), **sigilat** (criptat cu o cheie pe care o are doar serverul, vezi §5.2): browserul nu-l poate folosi direct la ANAF. Serverul îl vede doar cât transmite cererea mai departe. Nu-l scrie în loguri și nici pe disc.
- **Fără conturi și fără bază de date pe server.** Totul rămâne în principiul „portabil”, doar că funcțiile SPV merg numai unde există `receiver.php`.
- **Cheie ANAF separată, nu cea a aplicațiilor ROA** (Marius, 17.12.2026): ANAF măsoară limitele de apeluri și pe cheia aplicației (client_id). Dacă efactura-generator folosește cheia ROA, utilizatorii lui consumă din limitele ROA. Deci se înregistrează **o aplicație nouă** în același cont de dezvoltator ANAF (meniul „Gestionare aplicații” permite mai multe), cu client_id/secret proprii, puse doar în `config.json` / variabilele de mediu ale efactura-generator. Token-urile obținute prin ROA nu se refolosesc aici: un token e legat de aplicația care l-a cerut, iar reînnoirea lui cere secretul acelei aplicații.
- **Opțional, „cheia ta”:** în Docker sau la instalările altora, operatorul pune cheia lui (`ANAF_CLIENT_ID`, `ANAF_CLIENT_SECRET`) și nu împarte limitele cu nimeni. Nu cerem asta utilizatorilor obișnuiți: înregistrarea ca dezvoltator la ANAF e prea grea pentru ei.
- **Ce rămâne comun oricum:** limitele pe CUI (lista 1500/zi/CUI, descărcare 10/mesaj/zi) sunt ale firmei, indiferent de aplicație. O firmă care sincronizează și din ROA, și din efactura-generator le consumă din ambele locuri. O sincronizare manuală înseamnă câteva apeluri, deci practic nu contează.
- **Alternativa respinsă:** token-ul păstrat pe server. Ar cere conturi, bază de date și criptare, adică exact backend-ul pe care nu-l vrem.
- **Mai multe adrese:** ANAF cere URL-ul de întoarcere exact. Fie înregistrăm câte o aplicație ANAF per adresă (romfast.ro, efactura.roa), fie SPV merge doar pe romfast.ro. Docker / instalările altora: fiecare operator își înregistrează aplicația lui (variabile de mediu). **Recomandare:** doar romfast.ro la început.

## 3. Funcții SPV, în ordinea utilității

1. **Sincronizare (doar citire).** Butonul „Sincronizează SPV”: lista paginată pe ultimele 60 de zile (T + P + E) → descarcă doar mesajele noi (după `id`) → le pune în arhiva locală (E2b din TODO.md). Facturile emise primesc automat „Trimisă ANAF ✓ index”. Erorile (E) apar pe factura lor cu textul ANAF.
   - Contează mai ales pentru că **ANAF păstrează mesajele doar 60 de zile**: o arhivă locală sincronizată lunar nu mai pierde nimic.
   - Bandă: „Ultima sincronizare: acum 23 de zile. Mesajele mai vechi de 60 de zile nu se mai pot descărca.”
   - Limite: o sincronizare = 1–3 apeluri de listă + câte o descărcare pentru fiecare mesaj nou. Încape larg în limite.
2. **Verificarea semnăturii MF** pentru zip-urile din arhivă, prin ANAF (cu același token). Rezolvă A7 fără bibliotecă de criptografie.
3. **Trimite în SPV din editor.** Butonul „Trimite la ANAF” după Salvează XML: validare → upload (`standard=UBL|CN`, `cif`) → index → verifică starea până la ok/nok → descarcă răspunsul → stare în E4.
   - Este un act cu efect juridic: cere confirmare explicită („Trimiți factura TST 20260043 către ANAF în numele RO76543210?”), interzice retrimiterea aceluiași număr fără avertisment și nu se testează niciodată pe producție (doar mediul `test` ANAF).
   - **Recomandare:** după ce sincronizarea a mers câteva luni. Citirea nu poate strica nimic, trimiterea poate.
4. **Mesaje către furnizor (R / RASP):** nu. Puțini le folosesc.

## 4. Alte funcții care au nevoie de server (fără SPV)

| Funcție | Utilitate | Cost | Recomandare |
|---|---|---|---|
| **Curs BNR automat** (pentru facturi în valută: curs la data facturii, BT-6/TVA în lei) | mare la cine facturează în EUR | mic: `?action=bnr&data=` cu cache de o zi pe disc | **da**, scoate A3 din „amânate” |
| Erorile JavaScript ale utilizatorilor → `error_log` | ajută la depanare | mic, deja în TODO | da (e în TODO) |
| Verificare în Registrul RO e-Factura / TVA la încasare / inactiv la căutarea CIF | medie: avertisment „clientul e inactiv” | foarte mic, câmpurile vin deja în răspunsul v9 (`statusInactivi`, `statusTvaIncasare`) | da, ca extensie la „Caută” |
| Trimite factura pe e-mail (PDF + XML) | medie | **mare**: SMTP, risc de abuz și spam, reputația domeniului | nu; un buton `mailto:` + descărcare acoperă 90% |
| Sincronizare între dispozitive / conturi | medie | **mare**: conturi, bază de date, GDPR | nu; backup-ul `.zip` rămâne calea |
| Link public de plată / portal client | mică | mare | nu |
| e-Transport | în afara scopului | — | nu |

## 5. Riscuri

### 5.1 Securitate — de rezolvat ÎNAINTE de orice token în browser
- **Gaură existentă:** `js/print.js` (`createPartyHTML`, liniile de articole, defalcarea TVA) pune textul din XML în `innerHTML` fără escapare. Un XML cu `<cbc:RegistrationName>&lt;img src=x onerror=…&gt;</cbc:RegistrationName>` rulează cod la tipărire, iar fereastra de tipărire e pe același domeniu. Azi efectul e mic. Cu un token SPV în browser și facturi primite de la oricine, ar însemna **furtul accesului SPV al firmei** (citire a tuturor facturilor și trimitere în numele ei timp de 90 de zile).
- **De făcut:** escapare peste tot unde datele din XML ajung în HTML (print.js, panoul de verificări, listele din `js/app/`), plus un antet **Content-Security-Policy** (`script-src 'self'`; aplicația nu mai ia nimic de pe CDN din beta-55, deci e posibil) și un test care încarcă un XML cu cod în câmpuri.
- **Trebuie făcut oricum**, cu sau fără SPV: arhiva SPV (E2b din TODO.md) încarcă tocmai facturi primite de la alții. Merită o corectură separată după release-ul E1.
- Token-ul nu se pune în `localStorage`, în URL sau în loguri. „Deconectează SPV” îl șterge. Revocarea la ANAF nu se poate face automat (anafpy): textul îi spune utilizatorului s-o ceară la ANAF dacă și-a pierdut calculatorul.
- `receiver.php` transmite doar operațiile din listă (lista, descărcare, stare, upload, semnătură) și doar către `api.anaf.ro`. Așa nu devine un intermediar deschis pentru orice adresă.

### 5.2 Folosire publică, fără limite: ce se poate întâmpla
Azi (verificat 17.12.2026) `receiver.php` nu are nicio limită de rată sau de mărime. `?action=cif` e deschis înaintea verificării IP-ului, iar `validate`/`pdf` merg fără cheie când `allowed_ips` e gol. Nu trimite antete CORS, deci alte site-uri nu-l pot folosi din browser. Un script de pe un server îl poate folosi însă fără nicio oprire.

| Pericol | Ce se întâmplă | Cât de grav |
|---|---|---|
| **Cineva ia un token prin aplicația noastră și îl folosește direct la ANAF** | În varianta „token în browser”, oricine trece prin „Conectează SPV” primește un token valabil 90 de zile pe cheia efactura-generator. Cu el apelează `api.anaf.ro` direct din scripturile lui, ocolind orice limită pusă de noi. Tot traficul lui se numără pe cheia noastră. | **mare** — nu se poate opri dacă token-ul ajunge în clar în browser |
| Cheia aplicației depășește limita (1000/min) sau e blocată de ANAF | Toți utilizatorii pierd SPV (429 sau blocare). ANAF scrie că depășirile repetate pot duce la blocarea accesului. | mare |
| **Blocarea atinge și ROA** | Nu știm dacă ANAF blochează doar aplicația sau tot contul de dezvoltator. Dacă e contul, ROA e lovit de traficul altora. | **mare, neconfirmat** |
| IP-ul serverului romfast.ro blocat de ANAF | Căutarea CIF, validarea și PDF-ul pleacă toate de pe IP-ul găzduirii. Cineva care trimite mii de cereri prin `receiver.php` poate face ca ANAF să blocheze IP-ul. Cad funcțiile ANAF pentru toți, și pentru alte site-uri Romfast de pe același server. **Riscul există azi**, fără SPV. | mediu-mare |
| Găzduirea partajată suspendată | Descărcările și PDF-urile trecute prin server consumă CPU și trafic. Furnizorul poate limita sau suspenda contul (tot site-ul romfast.ro). | mediu |
| GDPR / răspundere | Facturile trec prin serverul Romfast: Romfast devine persoană împuternicită pentru datele din ele. E nevoie de un text de confidențialitate și de termeni. La „Trimite la ANAF”, o eroare a aplicației înseamnă o factură emisă greșit în numele clientului. | mediu (juridic) |
| Token-uri compromise | La o scurgere, ANAF cere ca token-urile să-i fie raportate pentru blocare. Fără o listă pe server, nici nu știm ale cui erau. | mediu |

**Ce reduce riscurile, fără să facem backend**
1. **Token sigilat** (rezolvă primele trei rânduri): la întoarcerea de la ANAF, `receiver.php` nu dă browserului token-ul, ci un bloc criptat (`openssl_encrypt` AES-256-GCM cu o cheie din `config.json`; merge în PHP 7.3). Browserul îl păstrează și îl trimite la fiecare cerere, dar doar `receiver.php` îl poate folosi. Tot traficul trece prin noi, deci limitele noastre chiar se aplică. Serverul tot nu ține nimic minte. Schimbarea cheii de sigilare deconectează pe toată lumea dintr-odată (buton de urgență). Bonus: un cod rău care fură blocul din browser nu-l poate folosi direct la ANAF.
2. **Limită de rată în `receiver.php`**, pe IP și pe CUI: un fișier-contor în `temp/` cu `flock`, de exemplu 1 sincronizare la 5 minute pentru un CUI, 60 de cereri pe minut de la un IP și un plafon global de ~600/min (sub cele 1000 de la ANAF). Se aplică și la `cif`, `validate` și `pdf` (asta e deja în TODO: „Limite upload în receiver.php”).
3. **Doar operații din listă**, mărime maximă pentru XML, verificarea `Origin` / `Referer` (nu oprește un script, dar oprește copiile pe alte site-uri).
4. **Întrerupător:** `spv_enabled: false` în config oprește SPV fără deploy.
5. **Izolare de ROA:** aplicația efactura-generator înregistrată pe **alt cont de dezvoltator ANAF** decât ROA (altă persoană sau alt e-mail din firmă), cât timp nu știm dacă ANAF blochează pe aplicație sau pe cont.
6. **Text de confidențialitate și termeni** înainte de „Conectează SPV”, iar „Trimite la ANAF” abia după S1.

**Concluzie:** public și fără limite nu. Cu token sigilat, limită de rată, întrerupător și cont ANAF separat de ROA, riscul ajunge mic, iar serverul tot nu păstrează nimic. Limita de rată pentru `cif`/`validate`/`pdf` merită făcută **oricum**, și fără SPV.

### 5.3 Altele
- **PHP 7.3** pe romfast.ro: fără `fn()`, fără `??=`. cURL e deja folosit.
- **Contract cu ANAF:** aplicația înregistrată pe numele Romfast. ANAF poate schimba limitele sau poate bloca aplicația la abuz.
- **Testare:** mediul `test` al ANAF (`/test/FCTEL/rest/…`) cere tot un certificat real. În suita noastră, ANAF se simulează cu `page.route` (ca azi pentru butoanele ANAF). Un singur test real, manual, cu certificatul lui Marius, înainte de release.
- **Confidențialitate:** facturile trec prin serverul Romfast, fără să fie păstrate. Se scrie în pagină și în CITESTE.

## 6. Propunere de ordine (după E1, independent de E2–E7)

1. **S0 Escapare + CSP** (corectură, fără SPV) — test cu XML care conține cod.
2. **Arhiva locală** (E2b din TODO.md): import manual de zip-uri SPV. Merge peste tot, inclusiv pe GitHub Pages.
3. **S1 Conectare SPV + Sincronizare (doar citire)** + verificarea semnăturii.
4. **Curs BNR** (independent, mic).
5. **S2 Trimite din editor**, după ce S1 a mers în practică.

## Ce trebuie să decidă Marius
1. Renunțăm la „SPV rămâne în afara aplicației” pentru varianta „token în browser, server fără memorie”?
2. Aplicația nouă la ANAF (separată de cheia ROA, vezi §2): pentru ce adrese de întoarcere — doar romfast.ro, sau și efactura.roa?
3. Doar citire (S1) întâi, trimiterea (S2) mai târziu?

## Sincronizare și backup între dispozitive, cu versiuni, fără server (Marius, 17.12.2026)

În TODO.md: „Memorie sigură + sincronizare între dispozitive”, înainte de E4.

**De ce:** încasările și scadențele (E4) au sens doar dacă datele sunt sigure. Azi ele stau într-un singur browser: se pot pierde (curățare, alt profil) și nu există în alt browser sau pe alt calculator. Ideea: **sincronizare prin fișiere, descentralizat**. Romfast nu vede nimic.

**Cum (propunere):**
- **Folderul de sincronizare îl alege utilizatorul** (`showDirectoryPicker`): un folder deja sincronizat de el (OneDrive, Google Drive, Dropbox, Syncthing, un disc din rețea, un stick). Aplicația doar scrie și citește fișiere acolo. Sincronizarea între calculatoare o face serviciul utilizatorului.
- **Versiuni:** la fiecare salvare, aplicația scrie un fișier în formatul de backup de azi: `efactura-sync/<CUI>/<dispozitiv>/<AAAALLZZ-HHMMSS>.zip`. Păstrează ultimele N versiuni (ex. 30) pe dispozitiv. Restaurarea unei versiuni vechi se face din aceeași listă.
- **Îmbinare la deschidere:** citește versiunile noi ale celorlalte dispozitive și le adaugă pe înregistrare (id + data modificării). Ștergerile rămân marcate, ca să nu reapară. Conflict (aceeași factură schimbată pe două dispozitive): rămâne cea mai nouă, iar cealaltă se vede în versiuni. Anunț scurt: „3 facturi aduse de pe Laptop”.
- **Unde nu merge `showDirectoryPicker`** (Firefox, Safari, telefoane): rămâne backup / restaurare manuală (E1), cu aceeași îmbinare.
- **Mic și de făcut oricum:** `navigator.storage.persist()`, ca browserul să nu șteargă singur memoria, plus starea în meniu („Memorie protejată” / „Ultima sincronizare: acum 2 min”).
- **De verificat în plan:** fiecare înregistrare are id stabil și data modificării? Dacă nu, e o migrare (regula din plan: migrare + fixtură).
- **Accesul la folder:** doar Chrome, Edge și Opera pe calculator (File System Access API). Pagina vede numai folderul ales explicit de utilizator, nimic altceva de pe disc. Permisiunea se poate cere din nou după repornirea browserului (un clic; Chrome 122+ are „Permite la fiecare vizită”).
- **Folderul poate fi în alt loc pe fiecare dispozitiv** (ex. `D:\OneDrive\efactura` pe PC, `~/Dropbox/efactura` pe Mac). Fiecare browser își ține minte propriul folder; contează doar ca programul de sincronizare să le lege în același folder din cloud.
- **Telefoane:**
  - **Android:** după caniuse, Chrome pentru Android ar avea `showDirectoryPicker` din versiunea 155. Nu e confirmat dintr-o sursă oficială Chrome: de verificat pe un telefon real. Chiar dacă merge, Google Drive și OneDrive pe Android nu sincronizează un folder local; e nevoie de Syncthing, FolderSync sau ceva asemănător. Altfel: manual.
  - **iPhone / iPad:** nu (toate browserele de pe iOS folosesc WebKit, fără `showDirectoryPicker`). Manual: „Salvează backup” → Fișiere / iCloud Drive; „Restaurează” din Fișiere, cu aceeași îmbinare automată.
  - **Cum merge concret pe telefon (manual, două atingeri în fiecare sens):** *Adu*: meniu → „Adu din sincronizare” → se deschide alegerea de fișiere a telefonului, care arată și OneDrive / Google Drive / iCloud (aplicațiile lor apar acolo, fără folder local) → alegi cel mai nou `.zip` din `efactura-sync` → aplicația îmbină. *Trimite*: meniu → „Trimite în sincronizare” → aplicația face `.zip`-ul și deschide „Salvează în” / partajare → alegi același folder. Calculatoarele îl preiau singure la următoarea deschidere.
  - **„Trimite” = butonul Partajează al telefonului** (Web Share API, `navigator.share({ files: [zip] })`): se deschide meniul de partajare, de unde alegi „Salvează în Drive”, OneDrive sau „Salvează în Fișiere” (iCloud). Pe iPhone (Safari) partajarea de fișiere merge. **Pe Android (Chrome), `.zip`-urile par să fie refuzate:** Chrome permite la partajare doar anumite tipuri (imagini, PDF, text, audio, video), iar din memorie lista nu conține `.zip`. Nu am găsit o sursă oficială care s-o confirme, deci trebuie verificat pe un telefon real cu `navigator.canShare`. Dacă e refuzat: descărcare + „Salvează în”, ca mai sus. Aplicația alege singură, după `canShare`.
- **Reguli de îmbinare** (fiecare înregistrare: id, data modificării, dispozitivul):
  - nouă pe un singur dispozitiv → se adaugă;
  - schimbată pe un singur dispozitiv → se ia varianta schimbată;
  - încasările se adună (fiecare are id propriu), deci nu intră în conflict;
  - ștearsă pe unul și schimbată pe celălalt → rămâne cea schimbată, cu anunț;
  - **schimbată pe ambele:** ciorne, clienți, produse → câștigă cea mai nouă, cealaltă rămâne în versiuni; **facturi emise** → nu se suprascrie nimic: se păstrează ambele, factura apare în listă cu cip „Conflict”, iar utilizatorul alege.
- **Numerotarea — decis (Marius, 17.12.2026): fiecare dispozitiv / utilizator emite pe seria lui** (ex. `TST-L` laptop, `TST-P` PC, `TST-ANA` pentru alt coleg). Seria și contorul ei se aleg pe dispozitiv și nu se sincronizează ca setare: doar dispozitivul care deține seria emite pe ea. Ceilalți îi văd facturile (listă, rapoarte, încasări), dar nu pot emite pe seria lui. Așa nu pot apărea două facturi cu același număr. Dacă totuși apare un număr dublat (ex. aceeași serie aleasă din greșeală pe două dispozitive), la îmbinare: avertisment „Numărul TST-L 101 există de două ori”.
- **Mai mulți utilizatori ai aceleiași firme:** un folder partajat (OneDrive / Google Drive / Dropbox partajat între colegi). Fiecare are seria lui; toți văd toate facturile. Oricine are acces la folder vede datele: accesul îl dă firma, nu aplicația.
- **Nu:** sincronizare peer-to-peer (WebRTC), pentru că are nevoie de un server de semnalizare. Nici cont Google/Microsoft prin OAuth în aplicație: ar cere chei de aplicație, iar fișierele trec oricum prin serviciul lor.

## Surse
- PDF ANAF OAuth: https://static.anaf.ro/static/10/Anaf/Informatii_R/API/Oauth_procedura_inregistrare_aplicatii_portal_ANAF.pdf
- Adresele e-Factura ANAF: https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/url_eFactura.html
- Referință neoficială (limite, filtre, 60 de zile): https://anafpy.readthedocs.io/en/latest/anaf-reference/efactura/api/
- Pagina tehnică MF (nu a răspuns din container): https://mfinante.gov.ro/ro/web/efactura/informatii-tehnice
