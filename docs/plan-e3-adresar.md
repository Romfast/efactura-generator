# Plan E3: Adresar clienți și produse

Starea planului: **decis 17.12.2026** (răspunsurile lui Marius mai jos). De implementat ca etapă proprie, după „Cum se lucrează la o etapă” din `plan-aplicatie-portabila.md`.
Machete: https://claude.ai/artifact/4CK1enB4WcLiyeyZ8cZEAp (1 sugestii client, 2 sugestii produs, 3 Clienți, 4 fișa clientului, 5 Produse, 6 telefon 412).

## Decizii (17.12.2026)

| # | Întrebare | Decis |
|---|---|---|
| 1 | Când intră clientul / produsele în adresar | **La orice salvare**: Salvează sau Generează XML, și cu erori. Același moment în care factura intră în lista Facturi. |
| 2 | Facturile salvate înainte de E3 | **Se citesc o dată, automat**, la prima pornire după actualizare: adresarul se construiește din facturile din memorie. Marcaj `meta.e3Backfill`. |
| 3 | Prețul propus la alegerea unui produs | **Ultimul preț facturat acestui client**, altfel **prețul din catalog**, altfel **ultimul preț folosit** (la oricine). |
| 4 | Meniul ☰ | **Două elemente**: Factură, Facturi, **Clienți**, **Produse**, Backup. **Breadcrumb-ul se potrivește fiecărei pagini** (mai jos). |

## Breadcrumb pe pagini (decizia 4)

Bara de sub antet (beta-61) arată unde ești și duce înapoi la factura din editor:

| Pagina | Breadcrumb |
|---|---|
| Editor | `Facturi › TST 0001` (sau `Factură nouă`) |
| Facturi | `Facturi` · `← TST 0001` |
| Clienți | `Clienți` · `← TST 0001` |
| Fișa clientului | `Clienți › CLIENT TEST SRL` · `← TST 0001` |
| Produse | `Produse` · `← TST 0001` |

- `← TST 0001` = înapoi la factura din editor, așa cum era (ca în pagina Facturi).
- În fișă, „Clienți” duce la lista de clienți.
- Factura deschisă din fișa clientului („Factură nouă pentru client”, clic pe o factură) intră în editor și breadcrumb-ul redevine `Facturi › …`.

## Ce vede utilizatorul

1. **Sugestii client** la tastare în Nume client (de la 2 litere) și în Cod TVA (după cifre, fără „RO”): nume, CUI, localitate, număr de facturi. Săgeți ↑↓ + Enter, clic, Esc închide. Alegerea completează tot clientul (CUI, Reg. Com., adresă, județ, oraș, țară, telefon, e-mail, cont) și reface validările (`br-fresh`).
2. **Sugestii produs** la Denumire: o singură listă (catalog + produse din facturi), cu prețul propus după decizia 3 și sursa lui sub preț („ultimul la CLIENT TEST SRL”, „catalog”, „ultimul preț”). Alegerea completează UM, TVA, preț, cod articol, ca azi la catalog.
3. **☰ → Clienți**: tabel (Client, CUI, Localitate, Facturi, Total facturat, Ultima factură), căutare după nume, CUI sau oraș; pe telefon carduri. „Client nou” deschide fișa goală.
4. **Fișa clientului**: date editabile + „Salvează”, facturile lui (clic = deschide), total, „Factură nouă pentru client” (Factură Nouă cu clientul completat). Schimbările merg pe facturile viitoare; cele emise rămân neschimbate.
5. **☰ → Produse**: catalogul de azi + produsele din facturi într-o singură listă: UM, TVA, preț catalog (gol până îl setați), ultimul preț, de câte ori a fost folosit; rândul se desface în istoricul prețului (dată, client, preț, factură), din `invoices.lines`. „Produs nou” = același formular ca „Salvează în catalog”.

## Date

- Sertarele `clients` și `products` există din E1 (schema v2): **nu e nevoie de migrare**.
- `clients[key]`: câmpurile clientului din formular (`CUSTOMER_FIELDS`) + `firstSeen`, `lastInvoice`, `count`. Cheia = CUI fără „RO”; persoane fizice: `pf:` + numele în litere mici (dubluri posibile, acceptat).
- La salvare, în aceeași tranzacție cu factura (`remember()` din `js/app/index.js`): clientul se scrie (numele și adresa se actualizează la ultima factură; `count` = numărul de facturi cu acel `customerKey`, recalculat, ca să nu crească la re-salvarea aceleiași facturi).
- Produse: cheie `sellerItemID`, altfel denumirea în litere mici. Câmpuri noi fără index: `useCount`, `lastUsed`, `fromInvoices: true`. `price` rămâne prețul de catalog (gol dacă produsul vine doar din facturi).
- Prețul propus și istoricul se calculează din `invoices.lines` (fără sertar separat). Factura trebuie să aibă `lines` completat: se verifică în `invoiceFromXml` (din E1).
- Backup / restaurare: `clients` și `products` intră deja în backup (E1); de verificat cu un test.

## Ce rămâne în afara etapei

Import clienți din CSV (A21), unirea a doi clienți dubluri, ștergerea unui client care are facturi.

## Teste (`tests/app-adresar.spec.ts`)

- Client reținut după Salvează (și cu erori) și după Generează XML; re-salvarea aceleiași facturi nu dublează `count`.
- Backfill o singură dată din facturile vechi (fixtură cu facturi fără adresar).
- Sugestie după nume și după CUI; alegerea completează tot clientul; tastatură ↑↓ Enter Esc.
- Preț propus: ultimul la client > catalog > ultimul folosit (trei cazuri).
- Clienți: căutare, fișă, editare, „Factură nouă pentru client”, facturile clientului.
- Produse: catalog + din facturi, istoric preț, „Preț catalog” gol pentru cele din facturi.
- Breadcrumb pe fiecare pagină (tabelul de mai sus), `← TST 0001` întoarce la factura din editor.
- `br-fresh.spec.ts`: alegerea clientului și a produsului din adresar (afișat == recalculare forțată).
- Așezare (`visual.spec.ts`, 1280 / 390 / 412): sugestii client (și cu tastatura pe telefon), sugestii produs, Clienți, fișa, Produse cu istoric.
- Fiecare test nou dovedit că pică pe codul de dinainte.
