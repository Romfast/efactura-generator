# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Browser-based editor for Romanian eFactura UBL 2.1 invoice XML files. Loads XML, lets the user edit invoice/supplier/customer/line/VAT/allowance data in a form, and writes a new compliant XML back. Also generates a printable HTML view from the same form state.

### Scope and design intent

The application is intentionally **static**. The primary use cases are:
- **Minor corrections** to an existing eFactura XML (fix a typo, address, line item, VAT row).
- **Generating a storno (credit note) XML** from an existing invoice via the "Stornează" button.

It is **not** a full invoicing system — it edits a single XML at a time and writes a single XML back.

Keeping the app static is a deliberate constraint so it can be hosted as plain files (the canonical deploy is GitHub Pages: https://romfast.github.io/efactura-generator/). When editing, prefer solutions that stay static (no server-side state, no build step). The PHP `receiver.php` is the one optional escape hatch — it exists only for integrations where another system POSTs an XML in and then redirects the user to `index.html?xml=<filename>` to edit it. Static hosts (GitHub Pages) work without it; the receiver flow is only available where PHP is actually running.

UI text and most domain code (variable names, comments, validation messages) are in Romanian. Keep new UI strings in Romanian to match.

## Deployment

Trei targeturi de deploy:

1. **GitHub Pages** — `https://romfast.github.io/efactura-generator/`. Deploy automat la push în branch-ul publicat. Static, fără PHP, deci `receiver.php` și fluxul `?xml=<filename>` nu funcționează acolo.
2. **romfast.ro/efactura-generator/** — găzduit pe romarg.ro (cPanel shared hosting, fără SSH; pe a2hosting era PHP 7.3.33). NU se face deploy direct din acest repo (`--deploy` din `sync-to-website.sh` e dezactivat); sub-app-ul e oglindit în repo-ul `romfast-website` și ajunge pe server prin `./deploy.sh` de acolo (rclone pe FTPS). Pentru a publica modificări:
   ```bash
   ./sync-to-website.sh           # propagă în /workspace/romfast-website/efactura-generator/
   cd /workspace/romfast-website
   git add -A && git commit -m "sync efactura-generator vX.Y"
   # apoi ./deploy.sh — vezi CLAUDE.md din romfast-website
   ```
   Scriptul `sync-to-website.sh` exclude `config.json`, Dockerfile, web.config, CLAUDE.md, DESIGN.md, TODO.md, docs interne, logs, temp, test. `config.json` cu `api_key` real e gestionat manual pe server (`public_html/efactura-generator/config.json`; blocat public prin `.htaccess`).
   **Atenție la PHP 7.3** — evită sintaxă PHP 7.4+ (arrow functions `fn() =>`, null coalescing assignment `??=`, etc.) în `receiver.php` și `test-config.php`.
3. **Docker / Dokploy** — folosește `Dockerfile` și `start.sh`, configurat prin env vars (`ANAF_API_KEY`, `ANAF_ALLOWED_IPS`, `ANAF_TOKEN`, `ANAF_TEMP_LIFETIME`).

## Run / serve

No build, no package manager. Browser tests: `test/regression.html`, `test/numeric.html` and `test/fixes.html` (corectiile ANAF: BT-32, BR-27, cote implicite, data, ZIP; ruleaza-l inainte de orice release) (open via the local server). Three ways to serve:

```bash
# Local dev: tiny Node static server on :3000 (no deps)
node js/server.js

# Or just open the static files via any web server (Apache/nginx/etc.)
# Production hosts use the .htaccess.template at the repo root.

# PHP receiver (only if integrating with an external system that POSTs XML):
php -S localhost:8000        # then POST XML to /receiver.php, GET /index.html?xml=<filename>
```

`receiver.php` accepts a POSTed XML file (auth via `X-Api-Key` from `config.json` and IP allowlist), saves it to `temp/xml_<id>.xml`, and returns the filename. The frontend then loads `?xml=<filename>` and fetches it from `temp/`. `test-config.php` is a diagnostics page for that flow.

## Architecture

### Entry points and module graph

- `index.html` — single-page form. Loads `styles/main.css`, Pikaday from a CDN, and `js/script.js` as an ES module. Buttons call globals (`saveXML`, `handleStorno`, `addLineItem`, etc.) that `script.js` attaches to `window` inside `initializeUI()`.
- `js/script.js` (~3200 lines) — the entire app: XML parse, form rendering, event wiring, totals, validation, XML serialization. Uses ES module imports.
- `js/formatter.js` — `InvoiceFormatter` class. Locale-aware number/currency/quantity formatting and parsing helpers used by both the editor and the print view.
- `js/print.js` — `InvoicePrintHandler`. Collects current form state, loads a template from `templates/`, fills it, opens a print window. Two templates: `print.html` (standard) and `print-compact.html`.
- `js/server.js` — bare `http` static server, no dependencies. Only needed for local dev without Apache/nginx.
- `receiver.php` — XML upload endpoint + temp-file cleanup. Validates UBL namespaces, enforces IP allowlist + API key, auto-deletes files older than `temp_file_lifetime` hours.

### Data model (UBL 2.1)

The XML is UBL Invoice with three namespaces, defined once at the top of `script.js`:

```
ubl = urn:oasis:names:specification:ubl:schema:xsd:Invoice-2
cbc = urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2
cac = urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2
```

A namespace `resolver` object near the top (`script.js:145`) is used with `evaluate()` for XPath against parsed XML.

Domain enums also live at the top of `script.js` and are the source of truth for dropdowns and XML serialization:
- `VAT_TYPES` — UBL category codes (`S`, `AE`, `O`, `Z`, `E`).
- `VAT_EXEMPTION_CODES` — exemption code/reason pairs per VAT type, including the multi-option `E` (Neimpozabil) list.
- `UNIT_CODES` — UN/ECE Rec 20 unit codes (`EA`, `KGM`, `MTR`, ...).
- `ISO_3166_1_CODES`, `ROMANIAN_COUNTY_CODES` — country/judet validation sets.
- `CHARGE_REASON_CODES`, `ALLOWANCE_REASON_CODES` — UBL reason codes for invoice-level charges/discounts.
- `IDENTIFICATION_TYPES` — per-line item identifier kinds (seller, buyer, barcode, CPV, NC8, vamal).

When adding a new VAT type, exemption code, unit, or reason code, update the relevant constant — the form options, validation, and XML output all derive from it.

### Lifecycle of an invoice

1. **Load**: `handleFileSelect` (file input) or auto-load from `?xml=<filename>` URL param (used by the PHP receiver flow). Both call `parseXML(xmlContent)` (`script.js:401`).
2. **Populate form**: `parseXML` calls `populateBasicDetails`, `populatePartyDetails`, `populateLineItems`, `parseAllowanceCharges` → `displayAllowanceCharges`, plus VAT-breakdown and totals reconstruction. Original total values are stashed via `storeOriginalTotals` so they can be restored if recomputation drifts.
3. **Edit**: form inputs and inline-editable totals (`setupInlineEditing`) trigger `updateTotals` / `refreshTotals`. Line items, allowances/charges, and VAT-breakdown rows are dynamically created from `createLineItemHTML`, `createAllowanceChargeHTML`, `addVATBreakdownRow`.
4. **Storno**: `handleStorno` (`script.js:1737`) flips quantities/totals to negative for credit-note generation.
5. **Save**: `saveXML` (`script.js:2280`) rebuilds a fresh UBL DOM from form state and triggers a download.
6. **Print**: `InvoicePrintHandler.collectInvoiceData()` snapshots form state into a plain object, then renders into one of the `templates/print*.html` files.

### Known structural quirks

- `index.html` has a duplicate `</head>` tag (line 11) — preserve formatting when editing nearby unless intentionally fixing it.
- Globals on `window` are how inline `onclick=` handlers in generated HTML reach module-scope functions. When adding a new dynamically-rendered button, attach its handler to `window` inside `initializeUI()` (see `script.js:1099-1107` for the pattern).
- `formatter.js` uses `navigator.language` for locale, so number formatting depends on the browser. The XML always uses dot decimals; the form/UI uses locale display, and `parseCurrency`/`parseQuantity`/`parseNumber` normalize back.
- `config.json` ships with a placeholder `api_key` (`"1234567890."`). It's only consulted by `receiver.php`; replace it before exposing the PHP endpoint.

## Changelog (obligatoriu)

**Orice modificare la cod trebuie să fie însoțită de o intrare în `CHANGELOG.md`.** Fără excepții — bugfix, feature nou, refactor, ajustare UI, schimbare de șablon, totul ajunge în changelog. Adăugați intrarea sub o secțiune de versiune (vezi convenția existentă: `## 0.9-beta-X - DD.MM.YYYY`) cu sub-titluri `### Bugfixes`, `### New Features`, `### Modifications` după caz. Textul rămâne în română pentru consistență cu istoricul.

## Versioning

Bumping a release means three coordinated edits:
- `index.html` — the `<span id="app-version">` in the footer.
- `CHANGELOG.md` — new section at the top (vezi regula de mai sus — changelog-ul se actualizează la fiecare modificare, nu doar la bump).
- `TODO.md` — move completed items.

There's no automated version source.

## Design System

Citește `DESIGN.md` înainte de orice decizie vizuală sau UI. Toate alegerile de font, paletă, spațiere, radius, butoane, badges, alerts și layout sunt definite acolo. Nu te abate fără aprobare explicită din partea utilizatorului. La code review (sau în mod QA), semnalează orice cod care nu se aliniază cu DESIGN.md (ex: `parseFloat` display fără `.mono`, gradient/blob/decor adăugat, font default OS în loc de Geist, border-radius uniform, header alb în loc de slate-900).

Înainte să introduci o componentă vizuală nouă (badge, modal, sidebar item, tabel sumar, etc.), verifică secțiunea **Components** și **Dogfood checklist** din DESIGN.md.

## Workspace rules (from /workspace/CLAUDE.md)

When invoked non-interactively (`claude -p` / `claudep.sh`), put new scratch files under `/workspace/.claude-work/<timestamp>_<task>/` rather than this repo. Modifications to existing files in this repo stay in place.

## Teste obligatorii inainte de publicare

**Inainte de orice push pe main destinat publicarii si inainte de orice deploy (romfast.ro, Docker), ruleaza TOATA suita si publica doar daca trece 100%:**

```bash
bash test/run.sh            # sau: powershell -File test/run.ps1 ; instaleaza singur la prima rulare
```

- Ruleaza tot: paginile `test/*.html`, testele functionale si cele de asezare (`visual/`: suprapuneri, iesiri din ecran, butoane taiate, etichete fara camp; fara capturi de referinta, ruleaza pe orice calculator; capturile de privit in `test/e2e/visual-shots.html`). Ghid: `test/README.md`, acoperire: `test/e2e/COVERAGE.md`.
- Dupa deploy: `cd test/e2e && LIVE_URL=https://romfast.ro/efactura-generator/ npm run smoke:live` (doar citire).
- Nu porni doua rulari in paralel (folderul `test-results/` e comun).

- Suita are nevoie de internet (Pikaday vine de pe CDN). Mock-ul ANAF (`page.route`) e doar pentru butoanele din aplicatie (Validare ANAF, Cauta CIF, PDF ANAF); apelurile live ale acelor butoane doar cu `RUN_ANAF_LIVE=1`.
- Validarea XML se face cu serviciul ANAF real la fiecare rulare (`anaf-validare-reala.spec.ts`); ANAF indisponibil (`ANAF indisponibil:`) = nu se publica.
- Testele `test.fail()` marcate `BUG:` sunt bug-uri cunoscute: cand repari unul, scoate `test.fail()`.
- Functionalitate noua sau corectie = test nou in `test/e2e/tests/` (fixturi anonimizate, CUI de test 12345674 / RO76543210).
- Nu rula proiectele `prod-*` fara cerere explicita.

## Capcane si verificare

- **Release = cache-busting**: la fiecare versiune schimba `?v=` in `index.html` (css + `script.js`) si in TOATE importurile relative din `js/` + caile `templates/` din `js/print.js` (`grep -rn "from ../" js`; aceeasi versiune peste tot, altfel un modul se incarca de doua ori); altfel browserele raman pe codul vechi. Versiunea vizibila e `#app-version` + `CHANGELOG.md`.
- **Campuri numerice**: valoarea canonica e in `dataset.raw` (`js/numeric.js`). Seteaza doar cu `setRaw(el, val, zecimale)`, niciodata `el.value = ...`. In handler-ul `change`, `dataset.raw` nu e inca actualizat (se face la blur): citeste `parseStrict(el.value) ?? getRaw(el)`.
- **CUI fara RO + linii cu TVA (S)**: valid in CIUS-RO; CUI-ul furnizorului se scrie ca BT-32 = `PartyTaxScheme/CompanyID` cu `<cac:TaxScheme/>` gol. Categoria O nu se amesteca cu alte categorii (BR-O-11). Pret negativ interzis (BR-27): storno = cantitate negativa.
- **Validare ANAF**: API `POST text/plain` la `https://webservicesp.anaf.ro/prod/FCTEL/rest/validare/FACT1` (raspuns `"stare":"ok"`). Pentru utilizatori: `https://www.anaf.ro/uploadxmi/` = doar validare; `https://www.anaf.ro/uploadxml/` = validare + PDF.
- **Test headless cu fisier**: incarca XML/ZIP prin `DataTransfer` pe `#fileInput` + `dispatchEvent(new Event('change'))`, apoi verifica `.line-item` si `#total`.
