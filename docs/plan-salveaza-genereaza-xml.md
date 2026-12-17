# Plan: „Salvează” și „Generează XML” (separate)

Cerut de Marius, 17.12.2026. Machetă: https://claude.ai/artifact/Ump7kFatxVVffLFt7U4g4g (desktop: variantele A/B/C × 3 stări; telefon 412).
Starea planului: **decis 17.12.2026**, **implementat în 0.9-beta-60** (17.12.2026).

## Ce se schimbă

Azi există un singur buton, „Salvează XML”. El verifică factura, descarcă XML-ul și o pune în memorie (E1). Acesta se împarte în două:

| Buton | Ce face | Validare |
|---|---|---|
| **Salvează** | pune factura în memoria browserului (lista Facturi), fără fișier | doar număr de factură (cheia din memorie) — vezi întrebarea 1 |
| **Generează XML** | verifică (ca azi), descarcă XML-ul **și salvează automat** | ca azi: cu erori nu generează și nu salvează |

**Butonul Salvează își arată starea:**

| Stare | Când | Cum arată (varianta A) |
|---|---|---|
| nesalvată | factură nouă / din fișier, încă nesalvată | contur albastru, punct portocaliu, „Salvează” |
| salvată | imediat după Salvează / Generează XML, sau deschisă din listă și neatinsă | verde, „✓ Salvată”, inactiv |
| modificată | orice tastare după salvare | ca „nesalvată” |

Starea vine din `_unsaved` (există) plus „e în memorie?” (`number` găsit în `invoices`). Deschiderea din listă = salvată.

## Variante (macheta)

- **A (recomandat):** două butoane alăturate în coloana totalurilor: „Salvează” (stare) + „Generează XML” (principal). Pe telefon la fel în bara de jos, cu totalul în stânga.
- **B:** ca A, plus un rând de stare deasupra („Salvată azi la 10:42 · XML generat”).
- **C:** „Salvează” în antet, lângă „Factură Nouă” (mereu la vedere); în coloana totalurilor doar „Generează XML”.

## Decizii (Marius, 17.12.2026)

- Varianta **A**.
- Salvează **merge și cu erori**; în listă apare cipul „Cu erori”. Generează XML rămâne blocat de erori.
- Contorul seriei crește **la prima salvare**.
- Lista arată cipul **„Fără XML”** (salvată, dar XML negenerat sau modificată după generare).

## Întrebările puse

1. **Salvează cu erori?** (recomandat: da, se salvează și factura incompletă, cu un cip „Cu erori” în listă; „Generează XML” rămâne blocat de erori) / nu, ca la XML.
2. **Contorul seriei** crește la prima Salvare (recomandat, numărul e „luat”) / abia la Generează XML (ca azi).
3. **Varianta**: A / B / C.
4. **Lista Facturi arată dacă XML-ul a fost generat?** (recomandat: cip „Fără XML” pentru cele salvate dar negenerate sau modificate după generare) / nu.

Am ales eu (fără întrebare): Ctrl+S rămâne „Generează XML”, ca până acum (două teste vechi o cer); ciorna automată rămâne pentru ce nu e salvat; banda de backup numără facturile salvate, ca azi.

## Cod (după răspunsuri)

- `index.html`: `doc-save` → două butoane (`#btnSave`, `#btnGenerateXml`); `m-bar-save` → la fel. `saveXML()` rămâne numele pentru Generează XML (testele vechi îl apelează prin text: **testele vechi caută „Salvează XML”** → la implementare trebuie schimbat helper-ul `saveXml` din `test/e2e/helpers` — test vechi atins, se cere acord).
- `js/app/index.js`: `remember()` primește și calea fără XML descărcat; înregistrarea capătă `xmlAt` (data ultimei generări) dacă întrebarea 4 = da.
- `js/script.js`: un eveniment `efactura:state` (salvată / nesalvată) din `_unsaved`; Salvează = `fillXmlFromForm` fără `validateForm` (dacă 1 = da) + `efactura:xml-saved` fără descărcare.

## Teste

- Salvează: factura apare în listă, nu se descarcă nimic; starea butonului: nesalvată → salvată → (tastare) modificată → salvată.
- Generează XML: descarcă + apare în listă cu același XML; cu erori: nimic descărcat, nimic salvat.
- Deschidere din listă = „✓ Salvată”; Factură Nouă = nesalvată.
- Așezare: cele 3 stări la 1280 / 390 / 412.
