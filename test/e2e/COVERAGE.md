# Acoperire UI: element / actiune -> test

Fiecare rand e acoperit de un test care foloseste elementul si verifica rezultatul real (DOM, valori, totaluri,
XML salvat, descarcare). Abrevieri de fisiere (in `test/e2e/tests/`): **hdr** = ui-buttons-header, **frm** = ui-buttons-form,
**li** = line-items, **vat** = vat-breakdown, **ac** = allowances-charges, **pay** = payment-iban-cif,
**ni** = new-invoice, **als** = anaf-lookup-sequence, **am** = anaf-mocked, **pp** = print-pdf, **bulk** = bulk-mode,
**cat** = catalog, **sp** = supplier-profile, **cn** = credit-note, **cnx** = credit-note-xml, **empty** = empty-line, **cur** = currency, **br** = br-validation-user-case, **del** = delivery, **anaf-real** = anaf-validare-reala, **dc** = desktop-compact.
Verificare vizuala: `visual/visual.spec.ts` (vezi sectiunea de la sfarsit).

## Antet si butoane globale (index.html)

| # | Element / actiune | Test |
|---|---|---|
| 1 | Logo Romfast (link, tab nou) | hdr: logo-ul si "Aplicatii online" deschid romfast.ro in tab nou |
| 2 | Buton "Alege Fisier XML / ZIP" | hdr: buton "Alege Fisier XML / ZIP"... |
| 3 | Input fisier: XML, XML multiple, ZIP, ZIP gol, XML invalid | hdr: ZIP cu un XML; ZIP fara XML; fisier care nu e XML valid; bulk: doua fisiere... |
| 4 | Drag-and-drop (dragenter/drop, 1 si 2 fisiere) | hdr: drag-and-drop (2 teste) |
| 5 | Buton "Factura Noua": din beta-67 direct factura goala (fara fereastra), intreaba la modificari nesalvate | hdr: buton "Factura Noua"; app-factura-noua: un clic |
| 6 | Buton "Stornează" | hdr: buton "Stornează" pe factura completata; cn: stornare...; storno: storno flips quantities |
| 7 | Buton "Salveaza XML" | hdr: buton "Salveaza XML"...; li: Salveaza XML scrie valoarea editata; li: fara nicio linie |
| 8 | Buton "Tipărește ▾" sub total (deschidere/inchidere: click, in afara, Escape) | pp: meniul Tipareste se deschide/inchide |
| 9 | Tipărește > Standard / Compact | pp: Printeaza Standard / Compact |
| 10 | Descarca PDF (in meniul Tipareste / PDF, sub total) | pp: Descarca PDF |
| 11 | Actiuni > PDF ANAF / Validare ANAF (vizibile doar cu receiver) | am: fara receiver ascunse; Validare ANAF (succes = stare ok, erori, stare nok fara severitate, raspuns fara stare ex. Unauthorized = eroare, HTTP 500); PDF ANAF (pdf, respins) |
| 12 | Ctrl+S | hdr: Ctrl+S; li: scurtaturi Ctrl+N / Ctrl+S |
| 13 | Ctrl+O | hdr: Ctrl+O deschide selectorul |
| 14 | Ctrl+N | li: scurtaturi: Ctrl+N adauga linie |
| 15 | Escape (meniu Tipărește, modal, dropdown catalog) | pp: meniul Actiuni...; ni: Anulare si Escape; cat: Escape inchide dropdown |

## Detalii factura

| # | Element / actiune | Test |
|---|---|---|
| 16 | Numar factura | frm: numar factura si moneda editate |
| 17 | Tip factura (380/381/384/389) | frm: tip factura 380/381/384/389; cn: schimbarea tipului in 384/389 |
| 18 | Data emiterii: tastare, mascare, validare | frm: data tastata; data cu format gresit; implicit azi / +30 zile |
| 19 | Data scadenta | frm: buton calendar dueDate; data tastata |
| 20 | Moneda factura | cur: EUR, minuscule; frm: numar factura si moneda |
| 21 | Moneda TVA + curs valutar | cur: moneda TVA diferita; curs 5 EUR->RON; curs 0 blocheaza |
| 22 | Factura referita (nr.) | frm: calendar data factura referita (BillingReference); cn: round-trip 381; br: salvare fara billingRefDate |
| 23 | Data factura referita | frm: calendar data factura referita |
| 24 | 3 butoane calendar (Pikaday): deschidere, alegere zi, luna +/- | frm: buton calendar issueDate / dueDate; calendar data factura referita; butoanele luna anterioara/urmatoare |
| 25 | Data imposibila (31.02) | frm: **BUG** data imposibila (test.fail) |

## Parti

| # | Element / actiune | Test |
|---|---|---|
| 26 | Furnizor: Nume, CUI, Nr. inreg., Adresa, Oras, Judet, Tara, Telefon, Contact, Email | frm: furnizor si client: fiecare camp ajunge in XML si revine dupa reincarcare |
| 27 | Client: aceleasi 10 campuri | frm: idem (client) |
| 28 | Validare CIF (supplierVAT / customerVAT) | pay: validare CIF in formular (3 teste); frm: Cod TVA/CUI |
| 29 | Buton "Cauta" CIF furnizor / client | als: lookup (furnizor, client, platitor/neplatitor); am: lookupCif negasit |
| 29b | „Caută”: firma inactiva / radiata / TVA la incasare → randul sub Cod TVA (portocaliu / gri), mesaj portocaliu; dispare la alt CIF si la Factura Noua; asezare 1280/390/412 `cif-inactiv-cauta` (pica pe beta-72) | anaf-cif-stare (3 teste), visual „Caută”: client inactiv |
| 29c | receiver.php: peste 10 MB → 413 (validate, pdf, upload), temp/ curatat la upload, plin → 503, nume aleatoare; ?action=log: linie in error_log fara randuri strecurate, 400/405/413, 429 peste limita pe ora (5 din 6 pica pe beta-73) | receiver-limite (php -S pe o copie) |
| 29d | Erorile din pagina → ?action=log: eroare + promisiune respinsa, cu versiunea; aceeasi o data; max 5; extensii ignorate; fara receiver.php nimic | app-erori |
| 30 | Salveaza profil / Foloseste profil / Sterge profil | sp: toate cele 9 teste |
| 31 | Text aditional + contor N/900 + maxlength | frm: text aditional si contor; nota goala |

## Plati, reduceri/taxe, linii

| # | Element / actiune | Test |
|---|---|---|
| 32 | "+ Adauga" modalitate de plata | pay: adauga al doilea rand |
| 33 | Cod modalitate (select) | frm: alegerea codului modalitatii de plata; pay: fixture cod 42 |
| 34 | IBAN (validare + XML) | pay: IBAN invalid/valid; rand fara IBAN |
| 35 | ✕ plata | pay: stergerea tuturor randurilor |
| 36 | "Adauga Reducere/Taxa" | ac: reducere 25; taxa 10; valori implicite |
| 37 | Tip (Taxa/Reducere), Cod motiv | ac: schimbarea tipului schimba codurile de motiv; reducere 25 / taxa 10 |
| 38 | Motiv, Valoare, Baza, Tip TVA, Cota TVA | frm: reduceri/taxe: campuri; ac: totalurile se actualizeaza dupa Tab |
| 39 | ✕ reducere/taxa | ac: stergerea unei reduceri; round-trip |
| 40 | "Adauga Articol" | li: adauga articol; frm/hdr (addLine in helper) |
| 41 | Denumire (+ dropdown catalog) | cat: autocomplete (3 teste), unitate din catalog |
| 42 | Cantitate, Pret, Discount | li: adauga articol; discount pe linie; pret negativ; totaluri dupa Tab |
| 43 | UM (select) | li: unitate de masura aleasa ajunge in unitCode |
| 44 | Cod motiv reducere (linie) | li: discount pe linie: cod motiv activat |
| 45 | Tip TVA linie + Cota TVA | vat: linie trecuta pe Z / AE; li: furnizor fara RO |
| 46 | "Detalii Suplimentare" (toggle) + Descriere | li: toggleOptionalDetails |
| 47 | "Salveaza in catalog" (si cu Detaliile Suplimentare inchise, beta-50) | cat: Salveaza in catalog (4 teste); visual: articol-catalog-detalii-inchise, mobil/mobil412-articol-catalog |
| 48 | Coduri identificare: butoane + (6 tipuri), select schema, valoare, ✕ | li: buton + Cod Furnizor; addIdentification; frm: coduri de identificare: toate tipurile |
| 49 | ✕ linie | li: stergerea unei linii; dupa stergerea primei linii; linie din mijloc |
| 50 | Badge total linie | li: validateMath si totaluri (4 teste) |

## Totaluri si defalcare TVA

| # | Element / actiune | Test |
|---|---|---|
| 51 | 6 totaluri editabile prin click (subtotal, reduceri, taxe, net, TVA, total) | frm: click pe total il face editabil; toate cele 6 totaluri |
| 52 | "Recalculeaza Totaluri" | frm: Recalculeaza dupa schimbarea pretului; li: dupa Tab, click pe Recalculeaza |
| 53 | Badge total (total-badge) | li: factura incarcata consistenta: badge-uri ok |
| 54 | "Adauga Cota TVA" | vat: Adauga Cota TVA lasa un rand; frm: rand adaugat |
| 55 | Rand TVA: tip, cota, baza, valoare | vat: schimbarea tipului; TVA editat manual; frm: rand adaugat: tip, cota, baza si valoare in XML |
| 56 | Cod scutire (select) + motiv | vat: coduri de scutire (5 teste) |
| 57 | ✕ rand TVA | vat: stergerea unui rand TVA |

## Elemente generate (JS)

| # | Element / actiune | Test |
|---|---|---|
| 58 | Numerotare (⚙ langa Numar Factura, beta-67; inainte fereastra Factura Noua): serie, an, contor, cifre, include an, previzualizare | ni: modalul; previzualizarea urmareste...; fara an si cu 5 cifre; als: checkbox includeAn |
| 59 | Modal: Anulare, Escape, click pe fundal, Genereaza | ni: Anulare si Escape; hdr: click pe fundal; hdr: modal seria cu majuscule |
| 60 | Banner an nou: Continua / Reseteaza la 1 | ni: banner de an nou (3 teste) |
| 61 | Toast + buton × | frm: toast: buton × il inchide; variante |
| 62 | Panou BR: antet (click, Enter, Space), elemente (click -> evidentiere), dispare la corectare | frm: panou validare BR (4 teste) |
| 63 | Sidebar multi-fisier: afisare, click pe fisier, marcaj modificat, salvare, adaugare | bulk: toate cele 8 teste |
| 64 | Linkuri subsol (Aplicatii online, logo) | hdr: logo-ul si "Aplicatii online" |
| 65 | Pagini de test din browser (regression/numeric/fixes) | browser-pages: 3 teste |
| 66 | Sectiunea "Livrare (optional)": restransa implicit, buton Afiseaza/Ascunde | del: sectiunea e restransa implicit; incarcare XML cu Delivery o deschide |
| 67 | Data livrarii (calendar, mascare, validare) | del: calendarul alege data; data imposibila marcata invalida; doar data livrarii |
| 68 | Destinatar, adresa, oras, cod postal, judet/subdiviziune, tara (livrare) | del: completare in formular (RO, Bucuresti); incarcare XML cu Delivery (DE, subdiviziune text) |
| 69 | cac:Delivery in XML: pozitie UBL, fara date = fara element, round-trip | del: round-trip identic in pozitia corecta; fara date nu scrie Delivery |
| 70 | Factura Noua goleste livrarea | del: Factura Noua goleste campurile |
| 71 | Reguli BR-IC-11, BR-IC-12, BR-57, BR-RO-180/201/211 + clic deschide sectiunea | del: linie K fara/cu livrare; linie K adaugata in formular; adresa fara tara; click pe eroare |
| 72 | XML salvat de aplicatie = valid la serviciul ANAF real (FACT1), 17 scenarii: S, CUI fara RO + storno, stornare 380, rand gol la final, mai multe cote, E+AE, K cu livrare, K+G, export G, reducere+taxa+discount linie, EUR cu TVA in RON, categoria O, factura noua | anaf-real: validare XML la ANAF real |
| 73 | Control negativ: K fara livrare = nok cu BR-IC-11 (dovada ca apelul ajunge la ANAF) | anaf-real: control negativ |
| 74 | Round-trip al fiecarui XML din docs/ si test/**/fixtures (incarcare -> salvare -> ANAF); fixture-uri intentionat invalide: factura-k-g (BR-IC-11), user-brco15-3rows (BR-S-08) | anaf-real: round-trip fixture -> aplicatie -> ANAF real |
| 75 | 381 (ales manual) se scrie ca `CreditNote` (CreditNoteTypeCode, CreditNoteLine, CreditedQuantity, fara DueDate la radacina) si trece la ANAF FCN; Invoice ramane la FACT1 (standardul se alege dupa radacina) | anaf-real: nota 381, stornare, round-trip 381 |
| 76 | Nota de credit CreditNote: radacina, linii, cantitati, ordine UBL, scadenta in PaymentMeans; 380/384/389 raman Invoice; incarcare CreditNote; round-trip identic; Invoice vechi cu 381 | cnx: toate cele 6 teste |
| 77 | Stornare = Invoice 380 cu cantitati negative, preturi pozitive si BillingReference (nu CreditNote); la ANAF FACT1 ok | cnx: stornare 380; cn: stornare; hdr: buton Stornează; anaf-real: stornare 380 |
| 78 | Factura noua (si pornirea aplicatiei) are exact un rand gol: S/21% cu furnizor RO, O/0% fara; incarcarea unui XML nu adauga rand gol | empty: primele 4 teste |
| 79 | Rand complet gol ignorat la salvare (1 InvoiceLine, totaluri, toast, randul ramane in formular, indexare); linie partial completata se pastreaza; toate goale = BR-16-L; ANAF real ok cu rand gol la final | empty: ultimele 5 teste; anaf-real: factura noua cu rand gol |
| 80 | Nota 381 cu scadenta si fara modalitate de plata: avertisment BR-CN-DUE in panou (apare/dispare cu plata sau cu alt tip), toast la salvare, fara PaymentDueDate in XML | cnx: scadenta fara modalitate de plata |
| 81 | Tiparire Standard/Compact: blocul Livrare (data, destinatar, adresa pe un rand) apare doar cu date de livrare; PDF direct acelasi bloc | pp: blocul Livrare apare/lipseste (x2 sabloane) |
| 95 | Discountul de pe articol apare in Descarca PDF si in Tiparire Standard/Compact: coloana Reducere (doar cand exista discount), Total linie = cant x pret - discount; PDF fara randuri Reduceri/Taxe cand sunt 0. Pica pe beta-36 | pp: 3 teste |
| 96 | Desktop compact (desktop-compact.spec.ts): Salveaza XML / Tipareste / Descarca PDF sub total in panoul din dreapta, antet doar fisier/noua/storno, Recalculeaza la defalcarea TVA; TVA pe articol intr-o lista (21%, 11%, cotele din XML, Z/AE/K/G/E/O, „Alta cota…” → S cu cota noua in XML); Text aditional/Livrare/Reduceri goale = cipuri („Completeaza”); campuri rare goale pliate dupa „Mai multe”; fara reduceri/taxe pe document doar Valoarea neta; telefon 412: antetul pe un rand. Pica pe beta-36 | dc: 10 teste |
| 97 | Descarca PDF cu pagina derulata pana jos: PDF-ul nu e alb (html2canvas scrollX/Y 0); verificat pe pixelii imaginii din PDF | pp: 1 test (pica pe beta-37) |
| 98 | Format ro-RO in campurile numerice (format-ro.spec.ts): pret, cantitate, discount, reduceri/taxe, Defalcare TVA afisate 1.234,56; tastat „1.234,5” → 1234.50 in XML, fara deriva la reeditare; „Bază (pentru %)” dupa „Mai multe” | fr: 3 teste (pica pe beta-37) |
| 99 | Descarca PDF cu text real (jsPDF + DejaVu Sans): fara imagini, diacritice, date, articole, Defalcare TVA, IBAN, totaluri; 45 de articole pe mai multe pagini cu capul tabelului repetat; textul citit din PDF de helpers/pdf.ts (fara programe externe) | pp: 4 teste (pica pe beta-38, unde PDF-ul era o imagine) |
| 100 | Fereastra Tipareste (Standard, Compact) → Descarca PDF: acelasi PDF cu text real ca in editor (apeleaza downloadPDF din fereastra editorului); html2pdf scos din proiect | pp: 2 teste (pica pe beta-39) |
| 101 | Eroarea CIF/IBAN de sub camp nu ramane veche dupa completari prin cod (profil, XML, Factura Noua, Storneaza, Cauta): CIF gresit tastat + Foloseste profil (valid sau fara CIF) → fara eroare. Pica pe beta-43 | sp: 2 teste |
| 102 | Desktop: Defalcare TVA restransa implicit ca pe mobil (rezumat cote pe titlu, Total TVA vizibil; sageata ▼/▲; clic / Enter pe titlu deschide si inchide randurile si butoanele). Pica pe beta-44; vizual: defalcare-tva-restransa | dc: 1 test; vizual: 1 |
| 82 | Mobil 390px (mobile.spec.ts, `P1`): bara jos cu total + nr. erori, foaia de erori (deschide din bara, tap pe eroare o inchide si focalizeaza campul), „Mai multe” (Telefon, Persoana contact, Email, Moneda TVA, Discount, referinta factura 381/384/storno), un singur buton Salvează XML vizibil, Judet/Oras pe jumatate de latime, inputmode, campuri 16px | mob: P1 (10 teste) |
| 83 | Mobil 390px (mobile.spec.ts, `P2`): linii compacte cu rezumat (denumire, cant. × pret, TVA), o singura linie deschisa, Adauga Articol deschide linia noua, rezumat live la editare, eroare BR deschide linia, Defalcare TVA restransa cu rezumat, storno (cantitate negativa in rezumat), TVA editat de mana in defalcare actualizeaza bara de jos si rezumatul | mob: P2 (7 teste) |
| 86 | Mobil 390px: articolul restrans se sterge direct (× vizibil in antet); distanta egala intre cardurile restranse din grila si celelalte; vizual: acordeon cu Furnizor deschis, pasul Furnizor din Factura Noua | mob: 2 teste; vizual: mobil-acordeon, mobil-pas-furnizor |
| 94 | Eticheta Județ nu ramane singura (delivery.spec.ts): Livrare fara tara = grup ascuns, RO = lista, DE = subdiviziune text; Furnizor strain = grup ascuns, RO = reapare; XML cu livrare DE = vizibil; mobil: fara Județ Orasul pe tot randul | delivery: 4 teste |
| 93 | Mobil 390/412px, cu si fara profil: butoanele din titlul colorat (Furnizor, Articole, Reduceri) pe randul doi si cu text netaiat (pica pe CSS-ul anterior, fara profil); vizual 412x915: mobil412-articole, -erori-furnizor, -titlu-fix, -dupa-cauta-furnizor, -dupa-cauta-articol, -verificare-derulat | br-fresh: 4 teste; vizual: 6 |
| 92 | Mobil 390/412px: ✕ al articolului nu acopera sageata de restrangere (linie pliata si deschisa; pica pe CSS beta-34) | br-fresh: 2 teste |
| 91 | TVA-ul articolului urmeaza furnizorul platitor (br-fresh.spec.ts): articolul creat cu furnizor gol (O) trece pe S 21% la tastarea Codului TVA RO, la Foloseste profil si la Cauta ANAF platitor, inclusiv primul articol din Factura Noua (mobil, pasul Furnizor); ramane O la Cauta neplatitor. Pica pe beta-34 (profil, Cauta) | br-fresh: 6 teste |
| 90 | Erorile BR nu raman vechi (br-fresh.spec.ts): dupa deschidere, Factura Noua (cu/fara profil), Foloseste profil, Cauta ANAF furnizor/client, incarcare XML (si al doilea peste), Storneaza, articol adaugat/din catalog/sters, judet, tip 381, livrare, reducere: afisat == recalculare fortata; formular golit fara mesaje duble; mobil: fiecare pas, profil + Cauta pe pasul Furnizor, fiecare eroare cu camp apare in lista sectiunii. Verificat ca pica pe codul beta-32 (5 scenarii) | br-fresh: 14 teste |
| 89 | La deschiderea paginii erorile nu sunt vechi (numarul precompletat nu apare lipsa, recalculare fortata = acelasi numar); numar gol = un singur mesaj (fara BR-RO-003) | mob: 2 teste |
| 88 | Mobil 390px: lista erorilor in sectiunea deschisa (Obligatoriu + mesaj, tap → focus pe camp); numarul de erori scade imediat la completarea Furnizorului; „Folosește profil” si „Caută” ANAF recalculeaza erorile | mob: 4 teste |
| 87 | Mobil 390px: culori pe sectiuni (dunga diferita Furnizor/Client), titlul sectiunii deschise colorat si fix sus la derulare; la pasul 5 din Factura Noua fix sub bara de pasi | mob: 2 teste |
| 84 | Mobil 390px (mobile.spec.ts, `P3`): acordeon: dupa incarcare se deschide prima sectiune cu erori critice (restul arata N erori), rezumate si bife pe titluri, tap deschide/inchide exclusiv, eroare din foaie deschide sectiunea si focalizeaza, rezumat Furnizor urmareste sectorul, Livrare fara buton Afiseaza, bulk reseteaza acordeonul, desktop neschimbat (fara role pe titluri), Reduceri/Taxe deschisa fara randuri arata mesaj + Subtotal/Total Reduceri/Total Taxe | mob: P3 (9 teste) |
| 85 | Mobil 390px (mobile.spec.ts, `P4`): Factura Noua porneste pasii (doar pasul 1 vizibil, bara „Continuă: Furnizor”), parcurgere fara campuri duplicate, salt direct pe pas, numar erori pe pas, eroare din foaie duce la pasul ei, fara scroll orizontal, pasul 5 acordeon + salvare XML cu datele introduse, incarcarea unui XML ramane in pasi, pe Verificare (din beta-67; inainte iesea din pasi), desktop 1280px fara pasi | mob: P4 (6 teste) |
| 103 | Client persoana fizica (B2C): fara CUI/CNP se scrie `PartyLegalEntity/CompanyID` = 0000000000000 (ANAF ERRIdentif altfel); CNP de 13 cifre acceptat in campul CIF client, fara eroare, ajunge in XML | pay: client persoana fizica (3 teste) |
| 104 | receiver.php in spatele unui reverse proxy (IP-ul clientului nu e in `allowed_ips`): `?action=cif` trece (date publice ANAF), upload-ul XML ramane blocat cu 403 | receiver: cif trece si cand IP-ul nu e in allowed_ips |
| 105 | Descarca PDF: spatiu de ~1 cm deasupra si sub tabelul de articole; TVA pe cote in coloana de totaluri (`TVA 21% din <baza>`), fara „Standard” si fara bloc separat Defalcare TVA; nota/plata in stanga, la inaltimea totalurilor, IBAN pe rand propriu | print-pdf: spatiu in jurul tabelului, TVA pe cote in totaluri |
| 106 | receiver.php fara api_key sau cu cheia exemplu publica `1234567890.`: ping si cautarea CIF merg, upload-ul XML e refuzat cu 503 | receiver: fara api_key / cu cheia publica (2 teste) |
| 107 | Numerotare fara gauri: „Genereaza” nu consuma numarul; contorul creste o singura data, la Salveaza XML; numarul nesalvat se refoloseste | new-invoice: fara gauri; genereaza (contorul NU creste inca) |
| 108 | Factura noua cu clientul si articolele facturii deschise (din beta-67 doar prin Duplica si recurente, `generateNewInvoice({ keep: true })`): client, linii, plata raman; numar/emitere noi, scadenta cu aceleasi zile, fara referinta veche; erorile BR proaspete | new-invoice: Pastreaza (2 teste); br-fresh: Factura Noua cu Pastreaza |
| 109 | Stergerea unui articol se poate anula din toast: revine pe pozitie cu valori, totaluri si XML identice | line-items: stergerea se poate anula |
| 110 | Confirmare la inchiderea paginii doar cu modificari nesalvate (nu dupa deschidere, nu dupa Salveaza XML) | unsaved-changes (3 teste) |
| 111 | Logo si certificari (branding.spec.ts): meniul Tipareste / PDF (tiparire, Descarca PDF, model Clasic implicit, alegerea se pastreaza); fereastra: logo BMP taiat la continut si salvat PNG, fisier care nu e imagine = eroare, max. 6 certificari (a 7-a refuzata, + Adauga inactiv), ✕ sterge, Sterge profil nu le atinge; PDF: fara imagini cand lipsesc, titlul la locul lui pe fiecare model, logo doar pe pagina 1, certificarile pe fiecare pagina fara text dedesubt (45 articole), Antet lat cu certificarile sub antet; tiparire Standard/Compact: logo deasupra titlului, subsol cu loc rezervat (tfoot), Antet lat si Centrat; Antet lat: certificarile in antet, deasupra liniei albastre (pica pe beta-51); titlul/numarul/datele nu intra sub QR (Standard, Compact; Compact pica pe beta-51). 13 din 16 pica pe beta-50 (cele 3 care trec verifica ca fara logo nu se schimba nimic) | branding (18 teste) |
| 112 | Preturi cu TVA inclus (docs/plan-pret-cu-tva-inclus.md): cele 3 exemple din plan (valori pe articol, totaluri, PriceAmount cu 6 zecimale, discount fara TVA, TaxExclusive + TVA = TaxInclusive = Payable = suma valorilor cu TVA, BR-CO-10); schimbarea cotei pastreaza pretul cu TVA; cote Z/E; reduceri pe factura cu TVA; comutator ascuns la neplatitor; pornit/oprit converteste preturile; incarcare XML = oprit, pornit = 121,00/55,50 cu acelasi total; Factura Noua cu Pastreaza (preturi exacte) si fara (din profil); catalog: salveaza fara TVA 6 zecimale, aplica cu TVA; BR-CO-17 (TVA scris de mana, diferenta de cel putin 1 leu); tiparire standard/compact si PDF cu coloana Pret cu TVA, fara ea cand e oprit; ANAF real accepta Ex3; erori BR proaspete; asezare la 1280, 390, 412 (comutatorul la aceeasi inaltime cu Adauga Articol, fara text explicativ; pica pe beta-53). 16 din 17 pica pe beta-52 (cel care trece: tiparirea fara coloana) | pret-cu-tva-inclus (17 teste); br-fresh: Preturi cu TVA inclus; anaf-validare-reala: Ex3; visual: 5 stari |
| 113 | Sume exacte cu Big (fara parseFloat): TVA in moneda TVA = 47.50 x 4.0100 = 190.48 in XML si la tiparire (cu Number ieșea 190.47); compact: reducerea de 0,50 apare (era citita 0 si randul se ascundea); meniul PDF ▾ cu pagina derulata la capat se deschide deasupra, intreg pe ecran 1366x650 (jumatatea de jos era inaccesibila). Toate 3 pica pe beta-74 | cur: curs 4.0100; tiparire-sume (2 teste); visual: meniu-tipareste-deasupra |
| 114 | Sugestii (catalog la Denumire, adresar la client): rezultatul cautarii venit dupa iesirea din camp nu mai deschide lista (ramanea deschisa peste Detalii Suplimentare; cautare intarziata 300 ms in test, pica pe beta-74) | cat: scrii si iesi repede din Denumire |
| 115 | Subsol „Date si confidentialitate” (buton, aria-expanded, tabel sub subsol): cu receiver.php adresa reala (host/receiver.php) pe Caută, Validare/PDF ANAF, Erori din pagina + „Altceva nu se trimite nicaieri”; fara receiver.php un rand „Indisponibile aici” + „Nu se trimite nimic nicaieri”. Ambele pica pe beta-74 | confidentialitate (2 teste); visual: subsol-confidentialitate, mobil 390, mobil 412 (+ capatul paginii) |
| 116 | Curs BNR automat (beta-77, docs/plan-curs-bnr.md): EUR → Monedă TVA RON + cursul din ziua dinainte + rândul „BNR, 09.03.2026”, XML cu TVA RON exact (Big); altă dată → cursul nou; scris de mână → rândul dispare, nu se mai schimbă (nici la răspunsul întârziat); înapoi la RON; fără receiver / eroare → gol, fără rând; XML încărcat → cursul din XML (TVA RON / TVA), fără cerere; Factură Nouă păstrând EUR → cursul de azi; rândul Curs BNR în subsol; erori BR actuale după completare. receiver.php?action=bnr: ultimul curs înainte de dată, luni → vineri, ianuarie → anul dinainte, HUF ×100 pe unitate, 400/404/502, cache și o cerere pe oră pentru un an lipsă. Toate 15 pică pe beta-76 | curs-bnr (8), receiver-bnr (3, php -S pe o copie, sursa din fixtures/bnr/*.bnr), br-fresh (Curs BNR); visual: curs-bnr-detalii, mobil 390, mobil 412; currency + ui-buttons-form cu BNR simulat |
| 117 | Rapoarte (E6, beta-78, docs/plan-aplicatie-portabila.md § E6): ☰ → Rapoarte, perioadă (luna, luna trecută, trimestrul, trimestrul trecut, anul, anul trecut, interval cu granițele incluse); carduri Facturat (încasat, sold) · TVA colectată pe cote · TVA deductibilă din Primite · TVA de plată cu termenul 25 (negativă = roșu); storno 381 cu minus, EUR la cursul din factură (TVA RON / TVA), EUR fără curs în afara totalurilor și numărat; pe luni cu Total; top clienți 4 + „Alți N” cu bare; perioadă goală; „Tipărește / PDF” A4 (aceleași cifre, TVA pe cote emise și primite); pe telefon în ⋯; breadcrumb. Sume exacte (Big). Toate 7 pică pe beta-77 | app-rapoarte (7, helpers/rapoarte.ts); visual: rapoarte-goala, rapoarte-plina, rapoarte-tiparit, mobil 390 / 412 (+ rapoarte-meniu); app-memorie: meniul ☰ are și Rapoarte (schimbat cu acordul lui Marius) |
| 118 | Bara de jos pe telefon (beta-79): tastatura închisă (visualViewport la înălțimea întreagă) cu câmpul încă în focus → bara revine; tastatura redeschisă → se ascunde. Pică pe beta-78 | app-factura-noua (telefon: bara de jos rămâne după o bifă) |
| 119 | ANAF după fără internet (beta-80): pornită fără receiver → internetul revine (eveniment online) → „Caută” și Validare apar fără reîncărcare; ping picat la pornire fără eveniment → reîncercare după 5 s; pornită din copie (sw.js) fără internet → internetul revine → „Caută” apare. Toate pică pe beta-79 | app-pwa (3) |
| 120 | Stornează din antet (beta-83): factură salvată din seria aplicației → număr următor, data de azi, referința, cantități negative, Salvează activ, „Factură nouă”, banda; salvarea păstrează originalul. XML din altă serie → TST 0001S; banda comută numărul. Renunță → factura stornată la loc, „Salvată”. Toate 3 pică pe beta-82 | app-storno (3); visual: storno-banda, mobil 390 / 412 |
| 121 | Diferențe XML (beta-84): fără fișier încărcat nu e ▾; cu fișier: XML ▾ cu Generează / Diferențe, XML încă descarcă dintr-un clic; scadența + cantitatea schimbate → blocuri −/+ cu partea îngroșată, Alături, Tot fișierul, Descarcă diff; Factură Nouă ascunde ▾; bara laterală: față de fișierul activ, cum a venit; telefon: XML ▾ din bară (Generează / Diferențe), fără Alături; `mobile.spec` „exact un buton” descarcă din meniu (schimbat cu acordul lui Marius). 5 din 6 pică pe beta-83 (primul e de neregresie) | xml-diff (6); visual: xml-meniu, xml-diff, xml-diff-alaturi, mobil xml-meniu / xml-diff (390, 412) |
| 122 | Subsol pe un rând (beta-89, la stânga din beta-90): logo Romfast, versiune, „Date și confidențialitate”, „Aplicații online”, în ordinea asta, pornind din stânga (aliniat cu formularul), fără să iasă din ecran și fără text rupt, la 1280, 412 și 390 (pe telefon se scurtează „Date și confidențialitate” cu … dacă nu încape). Pică pe beta-88 (toate 3) și pe beta-89 (1280, centrat) | subsol (3); visual: subsol, mobil 390 / 412 |
| 123 | Antet scund + unelte pe rândul breadcrumb (beta-90, varianta B): Deschide XML / Factură Nouă / Stornează nu mai sunt în antet; stau pe rândul cu „Facturi › număr”, după breadcrumb, cu iconiță deasupra textului, în ecran, ≥44px pe telefon; antetul ≤64px (calculator) / ≤60px (telefon); în lista Facturi: Deschide XML + Factură Nouă după „← număr”, fără Stornează. `desktop-compact` (2) și `ui-buttons-header` (eticheta „Deschide XML”) schimbate cu acordul lui Marius. Toate 4 pică pe beta-89. Din beta-91 pe telefon doar iconițe (text ascuns, ≥44px lățime), fără iconiță în breadcrumb, iar numărul unei facturi salvate (RFT 20260006) nu e tăiat cu …; 412 și 390 pică pe beta-90 | antet-unelte (4); visual: antet-unelte, antet-unelte-lista, mobil 390 / 412 |
| 124 | Salvare automată (beta-92): factura salvată se rescrie singură la 1 s după tastare și după „Folosește profil” (înainte rămânea „Salvată” și nesalvată); număr schimbat = nu; „Trimisă ANAF” = nu, fără întrebare; breadcrumb = numărul din formular și la XML nesalvat; butoanele de profil cu iconiță deasupra textului (1280, 412). 5 din 6 pică pe beta-91 (Trimisă ANAF e gardă: pe beta-91 nu exista salvare automată) | salvare-automata (6) |
| 125 | BR-IC-02 / BR-G-02 (beta-93): linie K = furnizor și client cu cod TVA cu prefix de țară; linie G = furnizor cu prefix (fără prefix BT-31/BT-48 nu ajung în XML și ANAF respinge). Pică pe beta-92 | delivery (1) |
| 126 | Matrice categorii TVA la ANAF real (beta-94): 7 categorii × furnizor cu/fără RO × client cu/fără RO = 28; aplicația fără erori ⇔ ANAF ok. A găsit BR-E-10 (E fără motiv). Pică pe beta-93 (4 cazuri E) | anaf-categorii (28) |
| 127 | Țară: „România (RO)”, „Germania (DE)”, ordonate după nume, pe furnizor / client / livrare; XML-ul păstrează codul. Pică pe beta-93 | tari (1) |
| 128 | Validare ANAF: mesajul real (tipAssert…codEroare…textEroare) devine „cod: mesajul aplicației” sau textul curat, câte unul pe rând. Pică pe beta-93 | anaf-mocked (1) |
| 129 | Tip Factură după „Mai multe” (beta-95): 380 ascuns, apare la „Mai multe”; 381 la vedere cu „Mai multe” închis; 1280 și 412. Pică pe beta-94 | tip-factura (2) |
| 130 | Client străin (DE…): cod TVA valid, fără BR-RO-002, „Caută” fără cerere ANAF, ERRIdentif explicat (beta-95). Pică pe beta-94 | anaf-mocked (1) |
| 131 | Matricea TVA la ANAF real cu client din UE (DE123456788, Germania): 42 combinații; aplicația == ANAF fără ERRIdentif, fără erori la câmpuri | anaf-categorii (42) |
| 132 | Telefon 412, Verificare: opționalele goale = cipuri pe un rând (<60px), clic deschide secțiunea întreagă. Pică pe beta-94 | verificare-cipuri (1) |
| 133 | Defalcare TVA restrânsă = doar „Total TVA” (fără titlu/cote); clic pe „Total TVA” extinde și restrânge, aria-expanded; 1280 și 412 (beta-96). Pică pe beta-95 | tva-restransa (2) |
| 134 | Articole: selectare la focus; ▲▼ pe Cantitate (totalul urmează), ↑ / Shift+↓ pe Preț, Discount nu scade sub 0; 1280 și 412 (beta-97). Pică pe beta-96 | articole-pas (2) |
| 135 | Telefon 412 și 390: Preț și TVA pe același rând, fără suprapunere, și cu Discount deschis (beta-97). Pică pe beta-96. Captură mobil412-articol-pas (cu Detalii Suplimentare: ✕ la cod identificare nu mai acoperă câmpul) | articole-pas (2), visual |

## Fara CDN (E0, `fara-cdn.spec.ts`, toate cererile catre alte domenii blocate)

| # | Element / actiune | Test |
|---|---|---|
| C1 | Calendar Pikaday local, 05.11 ramane 05.11 | fara-cdn: calendarul se deschide si pastreaza 05.11 |
| C2 | Fonturile Geist / Geist Mono locale | fara-cdn: fontul calculat e Geist |
| C3 | QR in tiparirea standard si compacta (qrcodejs local) | fara-cdn: tiparirea standard / compact deseneaza codul QR |

## Memorie, ciorna, backup (E1, `app-*.spec.ts`, `migrare.spec.ts`)

| # | Element / actiune | Test |
|---|---|---|
| M1 | Modulul `js/app/` blocat: editorul merge, XML descarcat | app-memorie: modulul nou blocat |
| M2 | Salvează XML → factura in IndexedDB, xml = fisierul descarcat | app-memorie: inregistrarea exista, byte cu byte |
| M3 | Acelasi numar salvat din nou = actualizare | app-memorie: a doua salvare |
| M4 | Eroare IndexedDB (cota plina) → XML descarcat + toast | app-memorie: eroare IndexedDB simulata |
| M5 | Banda de la prima factura + „Am înțeles” | app-memorie: prima factura in memorie |
| M6 | Meniul ☰ (Esc, clic in afara, alegere) | app-memorie: meniul ☰ |
| M7 | Ciorna: dus-intors cu TVA inclus, discount, reducere, livrare | app-ciorna: dus-intors |
| M8 | Ciorna: Salvează XML o sterge; Renunță + Anulează; banda o opreste; ciorna corupta | app-ciorna |
| M9 | Doua taburi: doar primul scrie ciorna, al doilea preia la inchidere | app-ciorna: doua taburi |
| M10 | Backup dus-intors (alt browser), continut zip v2 (device, tombstones) | app-backup: dus-intors |
| M11 | Restaurează îmbină: adaugate / identice / diferite + raport | app-backup |
| M12 | „Înlocuiește tot”: confirmare, versiunea de acum in Versiuni | app-backup |
| M13 | Alta firma, versiune mai noua, fisier gresit, zip doar cu XML | app-backup |
| M14 | Fixturile `backup-v1.zip` si `backup-v2.zip` (formate inghetate) | app-backup |
| M15 | Amintirea de sincronizare: 7 zile, doar cu facturi noi, „Mai târziu” 24h, Backup o opreste | app-backup: amintirea de sincronizare (page.clock) |
| M16 | Sincronizare in folder: fisierul in efactura-sync/RO<cui>/<dispozitiv>/, scriere dupa modificare, ultimele 30, persist() | app-sincronizare |
| M17 | Doua dispozitive: factura noua, incasare, stergere ajung pe celalalt | app-sincronizare |
| M18 | Conflict (schimbata pe ambele): cip, ⋯ cu variantele, alegerea ajunge si pe celalalt | app-sincronizare |
| M19 | Numar dublat, stearsa vs schimbata, clientul mai nou, produs fara dublura, alta firma | app-sincronizare |
| M20 | Permisiunea pierduta: „Apasă Sincronizează”, punct pe ☰ | app-sincronizare |
| M21 | Backup / Restaurează manual: calculator (descarcare) si telefon (Web Share / descarcare), Versiuni locale | app-sincronizare |
| M16 | Migrare v1 → v2, fixtura `v2.json`, baza mai noua (v3), versionchange din alt tab | migrare.spec |
| M17 | Erori BR actuale dupa „Continuă” ciorna | br-fresh: dupa Continuă |
| M18 | Reducere noua: Baza goala, nu „undefined” | allowances-charges: campul Baza |

## Pagina Facturi (E2, `app-lista.spec.ts`)

| # | Ce | Unde |
|---|----|------|
| L1 | Lista goala: mesaj, formularul ascuns, ☰ → Factură il aduce inapoi | app-lista: goală |
| L2 | Perioada (ultimele 3 luni implicit din beta-66, luna asta, luna trecuta, tot, interval), total cu Big, ordinea, storno cu total negativ | app-lista: perioadă |
| L3 | Cautare numar / client fara diacritice / CUI, filtru client | app-lista: căutare |
| L4 | Clic pe rand = deschide; „Salvează XML” din nou = acelasi XML, aceeasi inregistrare | app-lista: clic pe rând |
| L5 | Duplică: numarul urmator, data de azi, fara referinte; XML trece la ANAF real | app-lista: Duplică; anaf-validare-reala: duplicata din lista |
| L6 | Stornează din lista: numar nou, data de azi, cantitati negative, referinta; originalul ramane | app-lista: Stornează |
| L7 | Descarcă XML = XML-ul din memorie | app-lista: Descarcă XML |
| L8 | Șterge: confirmare, incasarile sterse, „Anulează” le pune la loc | app-lista: Șterge |
| L9 | Ciorna primul rand, clic = ciorna in editor | app-lista: ciorna |
| L10 | Modificari nesalvate: confirmare inainte de a deschide alta | app-lista: editor cu modificări |
| L11 | Factură Nouă intoarce la editor; lista se actualizeaza dupa salvare in alt tab | app-lista |
| L12 | Erori BR actuale dupa Deschide / Duplică / Stornează din lista | br-fresh: pagina Facturi (E2) |
| L14 | Factura cu „Prețuri cu TVA inclus” se deschide cu bifa si preturile tastate (si inregistrari vechi fara `inclRaw`) | app-lista: TVA inclus |
| L13 | Asezare: lista goala, plina (ciorna, storno), meniul ⋯, la 1280 / 390 / 412 | visual: pagina Facturi |

## CIF gresit langa „Caută” (beta-59, `payment-iban-cif.spec.ts`)

| # | Ce | Unde |
|---|----|------|
| C1 | Campul Cod TVA isi pastreaza latimea, mesajul sta sub el; Caută cu CIF gresit nu intreaba ANAF, cursorul ramane in camp | payment-iban-cif: CIF gresit langa Caută; visual: cif-gresit-cauta |

## Salvează / Generează XML (beta-60, `app-salvare.spec.ts`)

| # | Ce | Unde |
|---|---|---|
| S1 | Salvează: in memorie fara descarcare, `xmlGenerated: false`; butonul „Salvează” → „✓ Salvată” → la modificare „Salvează”; aceeasi factura se actualizeaza | app-salvare: Salvează |
| S2 | Generează XML descarca si salveaza; XML-ul din memorie = fisierul; schimbat dupa generare + Salvează = „Fără XML” | app-salvare: Generează XML |
| S3 | Cu erori: Salvează merge (cipuri „Cu erori”, „Fără XML”), Generează XML nu descarca si nu schimba memoria | app-salvare: cu erori |
| S4 | Fara numar: Salvează cere numarul, nu salveaza | app-salvare: fără număr |
| S5 | Contorul seriei creste la prima salvare | app-salvare: contorul |
| S6 | Deschisa din lista = „✓ Salvată”; Duplică / Factură Nouă = „Salvează” | app-salvare: deschisă din listă |
| S8 | Memoria indisponibila: Salvează anunta, butonul ramane „Salvează”, avertismentul la iesire ramane | app-salvare: memoria indisponibilă |
| S7 | Telefon: ambele butoane in bara de jos, starea se schimba | app-salvare: telefon; visual: salvare-nesalvata, salvare-salvata, facturi-cipuri-salvare |

## Breadcrumb Facturi (beta-61, `app-crumb.spec.ts`)

| # | Ce | Unde |
|---|---|---|
| B1 | „Facturi › Factură nouă” pana la salvare, apoi numarul; modificata tot numarul; Factură Nouă = „Factură nouă” | app-crumb: nesalvată |
| B2 | „Facturi” deschide lista (meniul ☰ marcat); „← TST 0001” intoarce la aceeasi factura, cu modificarile nesalvate | app-crumb: Facturi deschide lista |
| B3 | Deschisa din lista = numarul ei; Duplică = „Factură nouă” | app-crumb: deschisă din listă |
| B5 | Pagina Facturi ascunde panoul de erori BR; revine in editor | app-crumb: panoul de erori |
| B4 | Telefon: bara sub antet, link 44px; lista sta sub breadcrumb | app-crumb: telefon, lista stă sub; visual: salvare-*, facturi-* |

## Adresar clienti si produse (E3, beta-63, `app-adresar.spec.ts`)

| # | Ce | Unde |
|---|---|---|
| A1 | Salvează (si cu erori) si Generează XML retin clientul (toate campurile) si produsele; re-salvarea nu dubleaza; alta factura = count 2, numele din ultima | app-adresar: Salvează (și cu erori) |
| A2 | Facturile de dinainte de E3 intra in adresar o singura data (clientul sters nu reapare) | app-adresar: o singură dată |
| A3 | Backup-ul are clientii si produsele | app-adresar: backup-ul are |
| A4 | Sugestii client dupa nume si dupa CUI (fara RO); ↓ Enter, clic, Esc; completeaza toate campurile | app-adresar: sugestii client |
| A5 | Pret propus: ultimul la client > catalog > ultimul folosit, cu sursa afisata | app-adresar: prețul propus (3 teste) |
| A6 | Clienți: tabel, cautare, fisa, editare (factura emisa neschimbata), Factură nouă pentru client, factura din fisa; Client nou | app-adresar: pagina Clienți (2 teste) |
| A7 | Produse: catalog + din facturi („—” la Preț catalog), istoric, pret setat; Produs nou apare la Denumire | app-adresar: pagina Produse (2 teste) |
| A8 | Breadcrumb pe Clienți, fisa, Produse; „← TST 0001” intoarce cu modificarile nesalvate | app-adresar: breadcrumb |
| A9 | Erorile BR la zi dupa alegerea clientului si a produsului din adresar | br-fresh: adresar (E3) |
| A10 | Asezare la 1280/390/412: sugestii client (si cu tastatura telefonului), sugestii produs, Clienți, fisa, Produse, fisa produsului, Facturi cu storno lung | visual: adresar (E3) |
| A11 | Fisa clientului: Țară si Județ liste ca in editor, Județ ascuns si gol in afara Romaniei (beta-64) | app-adresar: Țară și Județ |
| A12 | Fisa produsului: UM/TVA liste, pret catalog, ultimul pret la fiecare client, denumirea blocata cand leaga produsul de facturi (beta-64) | app-adresar: pagina Produse |
| A13 | Breadcrumb: iconita, calea din editor porneste de unde ai venit (Clienți › client › factura), „← factura” buton in dreapta (beta-64) | app-adresar: breadcrumb, fișa cu facturile |
| A14 | Telefon 412: ⋯ ramane in card la storno cu numar lung + Cu erori + Fără XML (beta-64) | app-lista: telefon 412 |

## Încasări și SPV (E4, beta-66, `app-incasari.spec.ts`)

| ID | Ce | Test |
|----|----|------|
| I1 | Lista: scadența (DueDate sau data + 30 de zile), soldul (roșu restant), ✓ / — SPV, soldul total; filtrele Restante / Neîncasate | app-incasari: lista |
| I2 | Încasare parțială, apoi totală, cu Big: 3 × 33,33 pe 99,99 → sold 0,00 verde; suma propusă = soldul, data = azi | app-incasari: parțială, apoi totală |
| I3 | Sumă greșită oprită, peste sold cere confirmare, o încasare se șterge din fereastră | app-incasari: sumă greșită |
| I4 | SPV din ⋯: Netrimisă → Trimisă, ✓ în listă, filtrul Netrimise SPV | app-incasari: SPV din ⋯ |
| I5 | Storno față de sold: parțial scade, total aduce la 0; storno-ul n-are sold și nici „Încasare” | app-incasari: storno |
| I6 | Editor: plăcile SPV și Sold, comutare și încasare din plăci; resalvarea facturii trimise cere confirmare, starea și încasările rămân | app-incasari: editor |
| I7 | Încasările și starea SPV în backup, restaurate legate de factură | app-incasari: backup |
| I8 | Așezare: lista cu stările, ⋯, fereastra Încasare, plăcile din editor (1280, 390, 412) | visual: incasari (E4) |

## Recurente (E5, beta-67, `app-recurente.spec.ts`)

| ID | Ce | Test |
|----|----|------|
| R1 | Datele: ziua 31 in luni scurte, ultima zi, la 2 saptamani, la 10 zile peste an, anual din 29.02, trimestrial ziua 1, etichetele | app-recurente: datele |
| R2 | Placa „Repetă” din editor si randul din ⋯: Lunar, la 2 luni ultima zi („Următoarea”), la 2 saptamani, numar gresit oprit, Anulează, Nu se mai repetă | app-recurente: Repetă |
| R3 | Banda „N facturi recurente de emis” in ziua programata; neincasata nebifata (rosie daca e restanta); 1 din 2 + Sari peste; lantul; numere consecutive; data = data programata, scadenta cu aceleasi zile | app-recurente: banda |
| R4 | „Mai târziu” ascunde banda 24 h; alta factura deschisa opreste emiterea | app-recurente: Mai târziu |
| R5 | Storno-ul nu are „Repetă” | app-recurente: storno |
| R6 | ANAF real: factura recurenta emisa din banda | anaf-validare-reala: recurente (E5) |
| R7 | Asezare: ⋯ cu Repetă, fereastra Repetă, placa Repetă, banda, fereastra de emis, banda „1 din 2” (1280, 390, 412) | visual: recurente (E5) |

## Factură Nouă direct + pașii la editare pe telefon (beta-67, `app-factura-noua.spec.ts`)

| ID | Ce | Test |
|----|----|------|
| F1 | Factură Nouă = un clic, factura goala cu numarul urmator, fara fereastra; cu modificari nesalvate intreaba, Anulează o lasa | app-factura-noua: un clic |
| F2 | ⚙ Numerotare: seria noua trece pe factura noua nesalvata, nu pe cea incarcata; Anulează nu schimba | app-factura-noua: ⚙ Numerotare |
| F3 | Duplică din lista: acelasi client si articole, numarul urmator, data de azi (garda pentru refactorizare; trece si pe codul vechi) | app-factura-noua: Duplică |
| F4 | Telefon: factura deschisa din XML si din lista are pasii, pe Verificare; Înapoi → Articole | app-factura-noua: telefon |
| F5 | Asezare: Factura Noua directa cu ⚙, Numerotare, editare pe telefon pe Verificare cu 3 placi | visual: modale; mobil 412 |
| F6 | Telefon: prima deschidere pornește în pași, pe Document (beta-68) | `app-factura-noua.spec.ts` „prima deschidere pe telefon” |
| F7 | Telefon 412: sugestia de produs cu client lung încape în ecran, denumirea întreagă (beta-68) | `app-adresar.spec.ts` „telefon 412: sugestia de produs” |
| F8 | Telefon: bifa „Prețuri cu TVA inclus” pe Articole nu ascunde bara cu „Continuă” (beta-68) | `app-factura-noua.spec.ts` „bara de jos rămâne după o bifă” |
| F9 | G4 (beta-70): desktop un rând de 4 sub Total, meniul PDF ▾ (Tipărește, Descarcă PDF, PDF ANAF, Format ținut minte, Compact → print-compact); telefon pe Verificare: Salvează · XML · Validare · PDF ▾ pe un rând, erori doar când există, meniul în ecran deasupra barei, Validare/PDF trimit și descarcă, iconița revine după încărcare + așezare 390/412 `bara-verificare` | `app-factura-noua.spec.ts` „G4”, `anaf-mocked.spec.ts`, `visual.spec.ts` „bara de jos pe Verificare” |
| F10 | E7 (beta-71): manifest (nume, start_url, standalone, iconițe 192/512 reale); fără internet după o deschidere: se deschide, încarcă XML, Generează XML, Descarcă PDF, Tipărește compact; internetul cade cu pagina deschisă: eticheta în antet, ANAF estompat, mesaj, nicio cerere; Versiune nouă · Reîncarcă (rămâne, reîncarcă) și niciun anunț pe aceeași versiune; Instalează doar după `beforeinstallprompt`, pe iPhone pașii din Safari + așezare 1280/390/412 `fara-internet`, `meniu-instaleaza`, `versiune-noua`; live: manifest, sw.js, iconițe 200, sw.js activ | `app-pwa.spec.ts`, `visual.spec.ts` „E7”, `live/smoke-live.spec.ts` „E7” |

## Import și export XML în ZIP (beta-76, `app-import-export.spec.ts`)

| ID | Ce | Test |
|----|----|------|
| Z1 | Import XML, ZIP, zip cu zip-uri, zip SPV, PDF și XML stricat: Emise / Primite / altă firmă → Emise, fereastra (antet, rânduri, numele celor necitite), contorul seriei neatins, „Vezi Primite”, a doua oară = „Erau deja” | import: XML, ZIP… |
| Z2 | Emisă existentă + zip SPV → Trimisă ANAF ✓ + index, fără dublură; eroare ANAF → „Respinsă ANAF” pe factura ei, index necunoscut → necitit | import: emisă existentă |
| Z3 | Fără CUI în profil: întrebarea propune CUI-ul cel mai des întâlnit, răspunsul ținut în `meta.importCui` | import: fără CUI |
| Z4 | 120 de facturi: loturi de 50, „Import… 50/120” în buton | import: peste 50 |
| Z5 | Tras peste listă = import, nu editor | import: tragerea |
| Z6 | Securitate: cod în XML și în numele fișierului nu rulează (listă, fișă, fereastră); CSV fără formule; nume de fișier curățat | import: securitate |
| Z7 | Fișa primitei: date, articole, totaluri, atașament identic, Descarcă XML = zip-ul SPV byte cu byte, Tipărește într-o fereastră, înapoi pe Primite | fișa facturii primite |
| Z8 | Export Emise: filtrul de perioadă, nume `facturi-RO…-<de la>_<până la>.zip`, foldere pe luni, XML identic, nume curățate, sufix `-2`, CSV (BOM, `;`, virgulă, sumă de 16 cifre exactă, storno negativ, sold 0 după nota de credit 381 cu sume pozitive) | export: Emise |
| Z9 | Export Primite separat, lista goală → inactiv, telefon 412: în ⋯ cu explicațiile | export: Primite |
| Z10 | Backup cu `primite/` și `spv/<index>.zip` identic, restaurare într-un browser gol, a doua restaurare fără dubluri; sincronizarea ia primita mai nouă, fără „Conflict” | backup, restaurare, sincronizare |
| Z11 | Migrare v2 → v3 din `fixtures/db/v2.json`: datele rămân, sertarele noi goale | migrare v2 → v3; `migrare.spec.ts`, `app-memorie` (schema 3) |
| Z12 | Așezare 1280 / 390 / 412: Emise cu Importă… / Export ZIP, ⋯ pe telefon, fereastra după import, Primite, fișa primitei | visual: Facturi: Importă… / Export ZIP |

Toate 11 pică pe beta-75; Z8 pică și doar cu `payments.js` din beta-75.

## Verificare de asezare (visual/visual.spec.ts)

Fara capturi de referinta (ruleaza pe orice calculator). In fiecare stare, `shot()` verifica: fara derulare orizontala;
butoane/campuri/stari in ecran si netaiate de parinte; fara suprapuneri (inclusiv iconitele CSS ▼, ✓, „N erori”, cu 3px spatiu);
text netaiat in butoane; fiecare eticheta are campul ei vizibil. Captura se salveaza in `visual-shots/` doar pentru privit.
Dovedit pe bug-urile vechi: ✕ lipit de sageata (cf01479), „Salvează profil” peste starea din colt (c5f0883), eticheta Județ fara camp (740ef66).

Stari: formular gol; factura incarcata; factura noua completata; calendar; detalii+identificari; reduceri/taxe; eroare IBAN;
defalcare cu scutiri; defalcare K/G; sectiune livrare completata; modal Factura Noua; meniul Tipareste; articol extins cu discount;
banner an nou; toast; panou BR extins; sidebar multi-fisier; print standard/compact (si cu livrare, si cu pret cu TVA); preturi cu TVA inclus (articole + totaluri);
mobil 390x844 (preturi cu TVA inclus, formular gol, factura incarcata, totaluri + Tipareste, acordeon, pasul Furnizor);
E1 la 1280/390/412 (meniul ☰, banda ciornei, banda de backup, fereastra Backup: deschisa, restaurare, raport);
E3 la 1280/390/412 (sugestii client si produs, cu tastatura telefonului, Clienți, fisa clientului, Produse, fisa produsului, Facturi cu storno lung);
mobil 412x915 (preturi cu TVA inclus, antet + totaluri, articole, erori Furnizor, titlu fix, dupa Cauta ANAF, Livrare fara tara, pasul 5 derulat).

## Neacoperit

- Butoanele ANAF din aplicatie (Validare ANAF, Cauta CIF, PDF ANAF; cer receiver.php si cont) se simuleaza cu `page.route`; live cu `RUN_ANAF_LIVE=1`. Validarea XML la ANAF e reala (vezi randurile 72-76).
- Dialogul nativ de tiparire al browserului (`window.print` e inlocuit; se verifica doar sablonul si datele).
- Continutul vizual al PDF-ului generat (se verifica doar tipul/dimensiunea fisierului).

## Securitate (beta-65, `securitate-xss.spec.ts`)

| # | Ce | Test |
|---|----|------|
| S1 | XML cu cod in nume, adresa, denumire, descriere, cod articol, IBAN, UM, motiv reducere: valorile apar ca text in editor, tiparire, Facturi, Clienți, Produse; codul nu ruleaza | securitate-xss |
| S2 | Content-Security-Policy activa: nicio incalcare in aplicatie si la tiparire; cod inline strecurat nu ruleaza | securitate-xss |

