# Design System — Editor eFactura

Sistem de design pentru `efactura-generator`, editorul Romfast de facturi UBL 2.1 / CIUS-RO.

## Product Context

- **What this is:** Editor browser-based, single-page, pentru corectarea facturilor eFactura existente (XML UBL 2.1) și generarea de stornări (credit notes). NU este un sistem de facturare complet.
- **Who it's for:** Contabili, antreprenori și PFA români care primesc/emit facturi prin SPV (sistemul ANAF) și au nevoie să corecteze erori sau să emită stornări fără să deschidă editorul XML brut.
- **Space/industry:** Software fiscal RO. Peers (marketing): SmartBill, Oblio, Saga, FGO. Peers (UBL viewer): B2BRouter, e-invoice.be, invoice-grabber.com, ublinvoiceviewer.com.
- **Project type:** Utility web app static, single-purpose. NU dashboard SaaS, NU marketing site. Posture mai apropiat de Stripe Dashboard / Linear data table / Excel decât de SmartBill/Oblio.
- **Memorable thing:** "Profesional, respectă timpul contabilului." Funcțional, clar, zero fluff. Tipografic strict, paletă calmă, niciun decor inutil. Încredere prin sobrietate.

## Aesthetic Direction

- **Direction:** Industrial / utilitarian, cu disciplină editorială.
- **Decoration level:** Minimal. Tipografia face toată treaba. Niciun gradient, niciun blob, niciun icon decorativ, niciun pattern de fundal.
- **Mood:** Hârtie + cerneală. Materie warm-paper, energie calmă. Aplicația trebuie să arate ca un instrument profesional, nu ca o pagină comercială.
- **Posture diferențiator:** ZERO SaaS chrome — niciun footer marketing, niciun login, niciun pricing CTA, niciun cookie banner intruziv. Header minim (siglă Romfast cu link `romfast.ro` + titlu; din beta-90 butoanele Deschide XML / Factură Nouă / Stornează stau pe rândul breadcrumb, ca unelte cu iconiță deasupra; înainte: + butoane operaționale) + workspace + footer minim cu versiune, siglă Romfast și două linkuri discrete (`romfast.ro` și „Aplicații online"). Branding-ul Romfast (siglă în header/footer) e permis — face parte din identitatea suitei de aplicații; nu se confundă cu „footer marketing" (fără pricing CTA, fără login, fără cookie banner).
- **Reference sites studiate (research 2026-04-30):** B2BRouter, e-invoice.be (closest in spirit — institutional, dark sidebar, professional), SmartBill, Oblio (counterexamples — full SaaS marketing chrome).

## Typography

Single font family: **Geist** (sans + mono). OSS Vercel, free, neutral, tabular-nums excellent.

- **Display / titluri pagină:** Geist 600 / -0.02em letter-spacing, 22px.
- **Titluri secțiuni / carduri:** Geist 600 / -0.005em, 14px.
- **Eyebrow / section labels:** Geist 500, 11px, `text-transform: uppercase`, `letter-spacing: 0.08em`, color `--text-muted`.
- **Form labels:** Geist 500, 12px, color `--text-muted`.
- **Body / valori formular:** Geist 400, 14px, color `--text`.
- **Numere editabile (Price, Quantity, Amount, Total, CIF, IBAN, dates):** Geist Mono 500, 14px, `font-variant-numeric: tabular-nums`. Aplicat prin clasa `.mono` sau `.num`. Niciodată `parseFloat` display nu folosește font-ul UI sans.
- **Total final / valoare prominentă:** Geist Mono 700, 18px.
- **Meta values (sidebar items, hex codes, version):** Geist Mono 500, 11px, color `--text-muted`.
- **Loading:** local, `@font-face` la începutul `styles/main.css`, fișiere `.woff2` în `styles/fonts/` (Geist 400–700, Geist Mono 400–600, latin + latin-ext; licență OFL alături). Fără CDN (din v0.9-beta-55). Fallback: `system-ui, -apple-system, sans-serif`.
- **Scale modular (px):** 11 / 12 / 13 / 14 / 16 / 18 / 22.

## Color

Approach: **restrained**. O singură culoare primary, neutrals warm, semantic colors rare.

| Token | Hex | Rol |
|---|---|---|
| `--bg` | `#fafaf9` | background pagină (stone-50, hârtie caldă) |
| `--surface` | `#ffffff` | card, modal, input |
| `--surface-muted` | `#f5f5f4` | section-head, hover row, totals box |
| `--border` | `#e7e5e4` | card border, table row separator |
| `--border-strong` | `#d6d3d1` | input border, table heading |
| `--text` | `#1c1917` | corp text, valori input (stone-900, near-black) |
| `--text-muted` | `#57534e` | labels, helper text (stone-600) |
| `--text-faint` | `#a8a29e` | placeholder, disabled, contoare (stone-400) |
| `--header-bg` | `#0f172a` | header aplicație (slate-900) |
| `--header-text` | `#f8fafc` | text pe header |
| `--header-sub` | `#94a3b8` | subtitlu pe header |
| `--primary` | `#1e40af` | CTA salvare, focus ring, link, sidebar item activ (blue-700) |
| `--primary-hover` | `#1e3a8a` | hover pe primary |
| `--primary-soft` | `#dbeafe` | sidebar item active background, alert info bg |
| `--success` | `#15803d` | badge ✓, validare ANAF ok (green-700) |
| `--success-soft` | `#dcfce7` | badge-ok background |
| `--warning` | `#d97706` | badge ±, BR atenționare (amber-600) |
| `--warning-soft` | `#fef3c7` | badge-warn background, alert warn bg |
| `--danger` | `#b91c1c` | stornare, eroare BR/CIF (red-700) |
| `--danger-soft` | `#fee2e2` | badge-error background, alert error bg |

**Semantic mapping:**
- `success` = match exact, validare trecută, profil salvat.
- `warning` = math diff în toleranță, BR atenționare neblocantă, quota apropiat de plin.
- `danger` = stornare, BR critic, CIF/IBAN invalid, quota plin.
- `primary` = NU se folosește pentru status. Doar pentru navigație/acțiune principală.

**Dark mode:** redesign surfaces, nu inversiune cu invert. Vezi tokens dark în preview.

## Spacing

- **Base unit:** 4px.
- **Density:** comfortable (nici compact, nici spacious — contabilul are nevoie de scan rapid și loc de citit).
- **Scale:** `--space-1: 4px`, `2: 8px`, `3: 12px`, `4: 16px`, `5: 20px`, `6: 24px`, `8: 32px`, `12: 48px`, `16: 64px`.
- **Card padding:** 18px–20px (md) / 24px (lg).
- **Form-grid gap:** 14px row × 16px col.
- **Workspace gap între carduri:** 14–16px.
- **Header padding:** 14px vertical × 24px horizontal.

## Layout

- **Approach:** grid-disciplined pentru formular + asymmetric (left-rail sidebar) doar când A14 bulk activ.
- **Max content width:** 1200px, centrat.
- **Form grid:** 3 coloane desktop (≥720px), 1 coloană mobil. 2 coloane pentru carduri side-by-side (Furnizor + Client).
- **Sidebar (A14):** 240px stânga + workspace dreapta. Collapsing pe mobil (≤720px → vertical stack).
- **Border radius hierarchy:** `--radius-sm: 4px` (input, button, badge), `--radius-md: 6px` (card, totals-box), `--radius-lg: 8px` (modal). NICIODATĂ uniform peste tot.
- **Box shadow:** subtil. `--shadow-card: 0 1px 2px rgba(0,0,0,0.03)`. Border face treaba principală; shadow rezident e doar lift suttle.

## Motion

- **Approach:** minimal-functional. Animațiile aid comprehension, nu decor.
- **Easing:** entrare `ease-out`, ieșire `ease-in`, mișcare `ease-in-out`. Default tot ease-out.
- **Duration:** micro 100ms (button hover), short 150ms (default tranzitii), medium 250ms (modal open/close), long evitat.
- **NO entrance animations on form load.** Pagina apare instant. Animările sunt rezervate pentru state changes (badge apar, modal open, alert toast slide-in).

## Components — reguli de bază

### Butoane

| Variantă | Background | Border | Text | Folosire |
|---|---|---|---|---|
| `.btn-primary` | `--primary` | none | `#fff` | CTA principal (Salvează XML, Înlocuiește cu ANAF) |
| `.btn-secondary` | `--surface` | 1px `--border-strong` | `--text` | Acțiune secundară (Folosește profil, Caută CIF) |
| `.btn-danger` | transparent | 1px `--danger` | `--danger` | Stornare, ștergere |
| `.btn-add` | transparent | 1px dashed `--border-strong` | `--text-muted` | Adaugă articol/rând |
| `.btn-ghost` (header) | transparent | 1px `rgba(255,255,255,0.18)` | `#f1f5f9` | Pe slate-900 background |
| `.button-success` | transparent | 1px `--success` | `--success` | Validare ANAF, acțiune pozitivă (form) |
| `.button-success` (header) | transparent | 1px `rgba(134,239,172,0.35)` | `#86efac` | Validare ANAF pe header (ghost verde) |
| `.btn-danger-ghost` (header) | transparent | 1px `rgba(252,165,165,0.35)` | `#fca5a5` | Stornare pe header |

Sizes: default `padding: 7px 14px; font-size: 13px;`. Small: `padding: 5px 10px; font-size: 12px;`.

**Input cu acțiune inline:** `.input-with-action` = `display: flex; gap: 6px; align-items: center;` cu `.form-input { flex: 1 }`. Folosit pentru câmpul CIF + buton "Caută" (D8 ANAF lookup).

### Inputs

- Default: 1px `--border-strong`, padding 7px 10px, font-size 14px, radius `--radius-sm`.
- Focus: border `--primary`, box-shadow `0 0 0 2px rgba(30,64,175,0.15)`.
- Invalid: border `--danger`, background `--danger-soft`, helper text below `font-size: 11px; color: --danger`.
- Numeric: clasa `.num` sau `.mono` → `font-family: 'Geist Mono'`, `text-align: right`, `tabular-nums`.

### Badges (validare matematică A11)

- `.badge-ok`: `--success-soft` bg, dark green text. Conținut: `✓` sau `✓ exact`.
- `.badge-warn`: `--warning-soft` bg, dark amber text. Conținut: `±0.01 RON` sau `+5.00`.
- `.badge-error`: `--danger-soft` bg, dark red text. Conținut: `-12.45 diferență`.
- Format: `padding: 1px 6px; border-radius: 3px; font-size: 11px; font-family: Geist Mono`.

### Alerts (validare BR / sistem)

Border-left 3px solid (color = severitate), background semantic-soft, padding 12px 16px, radius `--radius-sm`, font-size 13px. Format: `<strong>BR-CO-15:</strong> mesaj. <em>context.</em>`.

### Cards

`background: --surface; border: 1px solid --border; border-radius: --radius-md; padding: 18px 20px; box-shadow: --shadow-card;`. Card-head conține eyebrow + card-title pe stânga, card-actions (buttons-sm) pe dreapta.

### Profile Actions (A12 — D6)

Pe `card-head` Furnizor (sau orice card cu profil persistent localStorage), `<span class="card-actions">` cu butoane `.button-secondary.button-small` aliniate la dreapta titlului (datorită `display: flex; justify-content: space-between` pe `.section-title`).

Butoane: `Salvează profil` / `Folosește profil` / `Șterge profil`. Empty state (no profil saved): doar `Salvează profil` vizibil; celelalte au `display: none` until `_updateProfileButtons()` le afișează după primul save.

Cheie localStorage: `efactura.{tip}.v1` (ex. `efactura.profil.v1` pentru profil furnizor). Setterii din `js/storage.js` enforțează prefixul `efactura.` și tratează `QuotaExceededError` cu toast `warning` "spațiu local plin" (NU aruncă, NU corupe state-ul existent).

Atunci când e folosit pe `.section-title`, span-ul `.card-actions` NU primește `border-top` / `padding-top` / `margin-top` (override în CSS) — rămâne inline cu titlul.

### Catalog produse autocomplete (D15 — A13)

Dropdown custom poziționat via `.description-wrapper { position: relative }` + `.catalog-dropdown { position: absolute }` sub câmpul "Denumire" din liniile de factură.

- `.catalog-dropdown`: `background: --surface; border: 1px solid --border-strong; border-radius: --radius-sm; box-shadow: --shadow-card; z-index: 500; max-height: 240px; overflow-y: auto;`
- `.catalog-dropdown-item`: `padding: 8px 12px; cursor: pointer; border-bottom: 1px solid --border;` Hover: `background: --surface-muted`.
- `.catalog-item-name`: 13px / 500 / `--text`. `.catalog-item-meta`: 11px Geist Mono / `--text-muted` — `{unit} · {price} RON · TVA {type} {rate}%`.

Comportament: debounce 200ms pe `input`, prefix search IDB (min 2 caractere). Click pe item populează: Denumire, UM, Preț (cu `dataset.raw`), Tip TVA, Cotă TVA, Descriere. Blur → close cu delay 200ms (permite click). Esc = close. Erorile IDB (private browsing) sunt ignorate silențios.

Buton "Salvează în catalog" (`.button-secondary.button-small`) în Detalii Suplimentare per linie. Salvează `{name, unit, price, vatType, vatRate, description}` în IDB store `products` (UUID keyPath). Confirmare toast `success`.

### Tables

Headings: `text-transform: uppercase; letter-spacing: 0.05em; font-size: 11px; color: --text-muted; font-weight: 500;`. Rows: `padding: 10px; border-bottom: 1px solid --border;`. Hover row: `background: --surface-muted`. Coloanele numerice: `text-align: right; font-family: Geist Mono; tabular-nums`.

### Modals

`background: --surface; border-radius: --radius-lg; padding: 24px; max-width: 480px; box-shadow: 0 8px 24px rgba(0,0,0,0.08);`. Title 16px / 600. Sub 13px / `--text-muted`. Actions justify-end, gap 8px.

Overlay: `position: fixed; inset: 0; background: rgba(15,23,42,0.45); z-index: 950`. Deschis cu clasa `.is-open` (display: flex). Animație `modal-in 150ms ease-out` (opacity 0→1 + translateY 8px→0). Esc + click pe backdrop = close.

Previzualizare număr factură (`.modal-preview`): `font-family: Geist Mono; font-size: 16px; font-weight: 600; background: --surface-muted; border: 1px solid --border; border-radius: --radius-sm; padding: 12px 16px; text-align: center;`

### Bannere inline (D24 — an nou / avertismente sistem)

`.year-rollover-banner`: `background: --warning-soft; border-left: 3px solid --warning; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; padding: 12px 16px; font-size: 13px;`. Banner injectat dinamic sub header. Text stânga + `div.banner-actions` cu butoane dreapta. Dispare după acțiunea utilizatorului (remove din DOM).

### Aplicația din jurul editorului (E1, `js/app/`)

- **Meniul ☰** (`.app-menu-btn` în stânga `.header-brand`, desenat din trei linii, ✕ când e deschis; punct `--warning` = backup restant). Panoul `.app-menu` cade sub antet (280px pe desktop; pe telefon pe toată lățimea, cu fundal întunecat `.app-menu-backdrop`). Articol curent: `--primary-soft`. Se închide la alegere, Esc, clic în afară.
- **Benzi** `.app-band` în `#app-bands`, între antet și formular: ca bannerul de an nou (border-left 3px, 13px). `--info` = `--primary-soft`, `--warn` = `--warning-soft`. Pe telefon butoanele stau pe un rând sub text, fiecare jumătate de lățime, 44px.
- **Fereastra Backup** pe `.modal-overlay` / `.modal-box` (`.app-dialog`, 560px); pe telefon (`.app-sheet`) se deschide de jos, colțuri rotunjite doar sus. Opțiunile de restaurare sunt carduri `.app-opt` cu radio; raportul `.app-dialog__report` verde, eroarea roșie.
- **Breadcrumb** (beta-61, `#app-crumb`): rând sub antet, 14px (15px pe telefon). „Facturi” = link `--primary` 600 cu iconița de listă; separator „›” `--text-muted`; factura curentă 600, numărul în Geist Mono („Factură nouă” în fontul normal). În listă: „Facturi” (curent) + „← TST 0001” (link, 500). Pe telefon linkurile au 44px.
- **Salvează / Generează XML** (beta-60): `.doc-save-row` = două coloane egale sub totaluri. `#btnSave` nesalvat: contur și text `--primary`, punct `--warning` 8px; salvat (`.is-saved`): `--success` pe `--success-soft`, „✓ Salvată”, inactiv. „Generează XML” = butonul principal. Pe telefon `.m-bar-store` + `.m-bar-save` în bara de jos (textul din CSS), gap 8px. Cipuri în listă: „Cu erori” `--warning-soft`, „Fără XML” gri cu contur.
- **Pagina Facturi** (E2, `js/app/list.js`, `#app-list`): `body.app-view-list` ascunde formularul. Bara `.list-bar`: căutare 340px, perioadă, client, rezumatul „N facturi · total” în dreapta. Tabelul `.list-table` (14px, cap `--surface-muted` 12px), sume mono aliniate la dreapta, storno `--danger`, cipuri `.list-chip` (ciornă gri, storno `--danger-soft`), rândul de ciornă `--primary-soft`. Meniul ⋯ `.list-menu` (220px) sub buton. Pe telefon (≤720px) rândurile devin carduri: client + total sus, număr · dată + tip jos, ⋯ 44px în dreapta; CUI și capul tabelului ascunse; meniul ⋯ se deschide de jos, cu fundal întunecat.

### Densitate în ecranele aplicației (liste, fișe, ferestre) — regulă din 17.12.2026

Cerută de Marius după machetele E2b/E4 („date multe, înghesuite, stiluri prea multe”). Se aplică la orice ecran nou și la orice machetă, înainte de a o arăta.

- **Același aspect ca ecranele existente.** Machetele se desenează cu tokenii, fonturile și componentele de mai sus (antet slate, Geist, cardul de listă `.list-row`, `.app-band`, `.app-sheet`, `.list-chip`), pornind de la capturile din `test/e2e/visual-shots/`. Nicio culoare, umbră sau formă nouă fără motiv scris aici.
- **Lista e simplă, fără casete în casete și fără cuvinte pe rând:** totul la 14px, nimic mărunt. Pe telefon un cap de tabel în 3 coloane (Client / Număr · SPV | Data / Scadența | Valoare / Sold) și câte un rând de 2 linii: client · data · valoare, apoi număr ✓/— · scadența · sold (roșu = restant, verde = 0). Pe calculator: Număr · Data · Scadența · Client · Valoare · Sold · SPV · ⋯. Fără cipuri, fără butoane pe rând, fără grupe.
- **Lista nu arată tot:** sub căutare, perioada (lună / ultimele 3 luni / an) și clientul, ca azi.
- **Starea se alege din filtre** (pastile deasupra listei: Toate / Neîncasate / Restante / Netrimise SPV), iar pe rând se vede doar prin culoarea sumei (roșu = restantă, gri = încasată).
- **Acțiunile stau în ⋯.** Fără bife: în ⋯ rândul „SPV” arată starea în dreapta (Trimisă verde / Netrimisă) și se comută la atingere; „Încasare” arată soldul și deschide o fereastră mică doar cu Suma (propusă = soldul) și Data. În editor, sub breadcrumb, două plăci egale: SPV (starea, atingere = comută) și Sold (suma, „Încasare ›”).
- **Data facturii se vede mereu** în listă, lângă număr.
- **Fără text explicativ în ecran.** Explicațiile stau în plan sau în răspuns, nu în machete.
- **Cel mult o acțiune principală pe ecran**; restul în ⋯ sau butoane secundare.
- **Ferestre:** titlu, o linie de context, câmpurile (2 pe rând pe telefon doar pentru perechi scurte), Anulează + acțiunea. Pe telefon se deschid de jos (`.app-sheet`).

### Sidebar (A14 bulk only)

`background: --surface-muted; border-right: 1px solid --border; padding: 16px 14px; width: 240px;`. Items: 8px 10px padding, `--radius-sm`, hover `--bg`, active `--primary-soft` (text `--primary`).

### Toast (notificări sistem)

Container fixed bottom-right (`bottom: 16px; right: 16px`), stack vertical cu `gap: 8px`, `z-index: 1000`.

Toast individual:
- `background: --surface; border: 1px solid --border; border-left: 3px solid <semantic>;`
- `border-radius: --radius-sm; padding: 12px 16px; max-width: 360px;`
- `box-shadow: --shadow-card; font-size: 13px; color: --text;`
- Optional sub-text: 11px `--text-muted` pe linia 2.
- Buton dismiss `[×]` ghost mic la dreapta (`--text-muted` → `--text` la hover).

Variante (border-left color):
- `.toast-success` → `--success`
- `.toast-info` → `--primary`
- `.toast-warning` → `--warning`
- `.toast-error` → `--danger`

Auto-dismiss: success 4s, info 6s, warning 6s, error persistent (manual dismiss).

Animation: `slide-in 150ms ease-out` (translateX 16px → 0). NO icon, NO emoji.

ARIA: container `aria-live="polite"`. Toast = `role="status"` (info/success), `role="alert"` (warning/error).

### BR Validation Panel (floating, D5)

Container fix `bottom: 16px; right: 16px`, lățime 360px, z-index 900. Colaps implicit — header vizibil permanent, body toggle la click.

Header:
- `background: --surface-muted; padding: 10px 14px; cursor: pointer;`
- Text summary: `font-weight: 500; 13px` — "X critice / Y erori / Z warnings" cu culoare semantică (danger / warning / success).
- Label toggle `▲ extinde` / `▼ restrânge` dreapta.

Body (expand):
- `max-height: 360px; overflow-y: auto;`
- Per item: `padding: 8px 14px; border-bottom: 1px solid --border; cursor: pointer;`
  - Coloana stânga: cod (`Geist Mono 11px --text-muted`), minim 70px.
  - Coloana dreapta: mesaj (`12px --text`).
  - Click pe item → scroll la câmpul cu eroare + highlight 2s `--warning-soft` (animation `br-field-flash`).
- Severity `fatal/error`: cod + mesaj roșu `--danger`.
- Severity `warning`: cod galben `--warning`.
- Footer când 0 erori: "Toate verificările trecute." verde.

Comportament:
- Panel ascuns când 0 violări.
- Update live pe orice `updateTotals()` / `refreshTotals()` și după `parseXML()`.
- `role="region"` + `aria-label="Probleme de validare"` + `aria-live="polite"`.

Mobile ≤720px (D20, înlocuit în v0.9-beta-27): panoul plutitor nu mai există ca bară; devine **foaie de jos** (vezi „Bara de jos mobilă”).

### Bara de jos mobilă (≤720px, `js/mobile.js`)

Bară fixă `bottom: 0`, `z-index: 800`, `--surface`, `border-top: 1px solid --border-strong`, înălțime `--m-bar-h` (56px), ținte de 44px. Conține: totalul (Geist Mono 700, 16px, `.m-bar-total`), numărul de erori critice (`.m-bar-err`, text colorat `--danger` / `--warning` / `--success`, fără emoji în afară de „✓” existent) și singurul buton „Salvează XML” vizibil pe mobil (cel din antet se ascunde). Se ascunde cât timp un câmp are focus (`body:has(#invoiceForm :focus)`), ca tastatura să nu o ridice peste câmp. Toast-urile se mută deasupra ei.

Foaia de erori: panoul BR extins devine `bottom: 0; max-height: 70vh; z-index: 900`, colțuri sus `--radius-md`, antet cu aceleași culori de severitate; închis, e `display: none` (se deschide doar din bară). Alegerea unei erori închide foaia și duce la câmp (`revealField`).

„Mai multe”: câmpurile rare (`.m-rare`, `.m-ref`) sunt ascunse până la butonul „Mai multe” (chenar punctat, 44px, `--text-muted`) sau până au valoare/eroare (`.m-has`). Grile pe 2 coloane pentru perechi scurte (`.m-half`: Județ/Oraș, Cantitate/UM).

### Cap de acordeon mobil (≤720px, `body.m-acc`)

Titlul secțiunii (`.section-title`, 44px minim) devine controlul de deschidere. Închis: numele secțiunii (Geist 600 14px) + pe dreapta starea (`✓` în `--success`, sau „N erori” în `--danger`, Geist Mono 12px; secțiune opțională goală = fără stare) + dedesubt rezumatul pe o linie (Geist Mono 12px `--text-muted`, ellipsis; „—” dacă e gol); butoanele proprii ale titlului (Salvează profil, Adaugă…) sunt ascunse. Deschis: formularul complet, fără rezumat; o singură secțiune deschisă. La încărcarea unui XML se deschide prima secțiune cu erori critice. Eroarea nu e doar culoare: există numărul în text. Totalurile rămân mereu vizibile.

Culori pe secțiuni (v0.9-beta-32, varianta C): fiecare card are o dungă stânga de 4px în culoarea secțiunii (`--sc`: Document #2563eb, Furnizor #16a34a, Client #d97706, Text #64748b, Livrare #0d9488, Plată #7c3aed, Reduceri #e11d48, Articole #4f46e5). Închis: fundal alb. Deschis: fundal nuanțat (`--st`, tonul 50 al aceleiași culori), câmpuri albe, titlul devine bandă plină `--sc` cu text alb, lipită sus la derulare (`position: sticky`; la pasul 5 din Factură Nouă sub bara de pași, `top: 45px`); butoanele din titlu sunt albe cu text `--sc`. Culorile identifică secțiunea, nu o stare: erorile rămân în text. Deschis, butoanele titlului sunt compacte (28px, 12px) pe rândul al doilea; starea stă în colțul dreapta sus.

Lista problemelor secțiunii (`.m-sec-errs`, v0.9-beta-33): sub titlul secțiunii deschise, câte un buton (44px) pe problemă: eticheta Geist Mono 11px majuscule („Obligatoriu” `--danger` pe `--danger-soft` pentru fatal/error, „Recomandat” `--warning` pe `--warning-soft` pentru warning) + mesajul regulii (13px). Critice primele. Tap → câmpul (dezvăluit, centrat, evidențiat, focus).

### Progres pe pași mobil (≤720px, `body.m-wiz`)

Doar la „Factură Nouă” pe mobil. `nav.m-steps` lipit sub antet (`position: sticky; top: 0; z-index: 700; --bg`, `border-bottom: 1px solid --border`): 5 etichete egale (Geist 500 12px, 44px înălțime, `--text-muted`); pasul curent `--primary` cu linie jos de 2px; numărul de erori critice al pasului în Geist Mono 11px `--danger` după etichetă (nu blochează navigarea). Bara de jos în pași: „Înapoi” (secundar), numărul de erori, „Continuă: <pasul următor>” (primar, 44px); totalul se ascunde; „Salvează XML” apare doar la pasul 5 (acordeon). Fără animații de tranziție între pași.

### Linie compactă mobilă (≤720px)

Articolul restrâns = capul `.m-line-head` (titlu Geist 600 14px, o linie cu ellipsis; sub el `cantitate UM × preț · TVA` în Geist Mono 12px `--text-muted`; chevron ▼/▲ 11px la dreapta; 44px înălțime) + rândul „Total linie” (rămâne vizibil). Deschisă = formularul complet; o singură linie deschisă. Linie cu erori: `border-left: 3px solid --danger` (nu doar culoare: eroarea e și în bară și în foaie). Defalcarea TVA se restrânge la titlu + rezumat (Geist Mono 12px) + Total TVA.

### Drop-zone (empty state pentru încărcare XML)

Pentru `index.html` fresh-load (no XML loaded) și pentru bulk drop A14.

```
border: 2px dashed --border-strong;
border-radius: --radius-md;
background: --surface;
padding: 64px 24px;
text-align: center;
display: flex;
flex-direction: column;
align-items: center;
gap: 12px;
```

Conținut:
- Linia 1 (`.drop-zone-title`): 14px Geist 500 `--text` — "Trage XML eFactura aici sau încarcă fișier".
- Linia 2 (`.drop-zone-sub`): 11px `--text-muted` — "sau" + buton secondary "Începe factură nouă" (deschide modal A19).

Hover / drag-active state: `border-color: --primary; background: --primary-soft;` (transition 150ms ease-out pe ambele).

### Spinner Mono cycle

Indicator de loading inline pentru ANAF call states (validate / PDF / CIF lookup) și orice operație async vizibilă.

Renderează un singur caracter braille care ciclează prin `⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏` la 80ms/frame (durata totală 800ms, repeat infinite).

```css
.spinner-mono {
  display: inline-block;
  width: 1ch;
  font-family: 'Geist Mono', monospace;
  font-variant-numeric: tabular-nums;
  color: --text-muted;
  /* keyframes pe content property — vezi styles/main.css */
}
```

Folosit inline în butoane ("Se validează… ⠹") și în badges/labels async. NICIODATĂ ca element decorativ.

## Responsive

- **Breakpoint principal:** 720px.
- **Sub 720px:**
  - Form grids: 3-col / 2-col → 1-col.
  - Totaluri: 2-col (notes + box) → 1-col stack.
  - Sidebar: vertical stack deasupra workspace, `border-bottom` în loc de `border-right`.
  - Header actions: `flex-wrap: wrap`, butoanele se mută pe a doua linie dacă nu încap.
  - Tables: `font-size: 12px`. Considerare scroll orizontal vs collapse rows pentru lățimi extreme.
- **Touch targets:** minim 44×44px pentru butoane primary/danger, 32×32px pentru btn-add și icon buttons.

## Accessibility

- **Contrast minim:** `--text` pe `--surface` = 16.4:1 (AAA). `--text-muted` pe `--surface` = 7.2:1 (AAA). `--primary` pe `--surface` = 7.0:1 (AA Large + AAA Small). `--header-text` pe `--header-bg` = 16.0:1 (AAA).
- **Focus visible:** 2px outline cu offset 2px sau box-shadow 2px ring `--primary` la 15% opacity. NICIODATĂ `outline: none` fără înlocuitor.
- **Keyboard nav:** tab order = layout order (header → form sections de sus în jos → footer). Modale capturează focus. Esc închide modale. Enter = primary action în modal.
- **Form labels:** întotdeauna `<label>` asociat cu `<input>` (nu placeholder-as-label). Helper text inline cu `aria-describedby`.
- **Error states:** `aria-invalid="true"` + helper text vizibil cu eroare. Niciodată "doar culoare roșie" — culoarea suplimentează, nu transmite.
- **Tabular nums:** read by screen reader corect (cifrele se aliniază vizual fără să strice ordinea logică).

## Anti-patterns (NEVER do)

- ❌ Purple/violet/indigo gradient bg (SaaS slop)
- ❌ 3-column feature grid cu icon-in-circle
- ❌ Centered everything (text-align: center peste tot)
- ❌ Border-radius uniform mare (bubbly)
- ❌ Decorative blobs, floating circles, wavy SVG dividers
- ❌ Emoji ca element de design (rachete, stele, etc.)
- ❌ Generic hero copy ("Welcome to...", "Unlock the power of...")
- ❌ system-ui ca PRIMARY display font (= "am renunțat la tipografie")
- ❌ Hover-only affordances (cursor change is not enough indicator)
- ❌ Placeholder-as-label (label trebuie vizibil când input are conținut)
- ❌ Stacked cards SaaS-style cu shadow heavy (`0 4px 12px rgba(0,0,0,0.15)`)

## Dogfood checklist (apply before each PR)

- [ ] Toate cifrele numerice (Price, Qty, Amount, Total, CIF, IBAN, date) folosesc `.mono` sau `.num`?
- [ ] Toate text-urile sunt în română?
- [ ] Niciun `parseFloat()` în display path, doar `Big(input.dataset.raw).toFixed()`?
- [ ] Border + 1px subtle shadow, nu shadow heavy?
- [ ] Border-radius hierarchic (sm/md/lg), nu uniform?
- [ ] Niciun nou `font-family:` declarat în CSS — totul cade pe Geist via clasa `body` sau `.mono`?
- [ ] Niciun gradient/blob/decor adăugat?
- [ ] Focus visible pe toate input-urile și butoanele interactive?
- [ ] Mobil ≤720px: form-grid 1-col, sidebar vertical?
- [ ] Empty/loading/error state specificate pentru orice nouă feature UI?

## Decisions Log

| Date | Decision | Rationale |
|---|---|---|
| 2026-04-30 | Initial design system created | `/design-consultation` rezultă în primul DESIGN.md formal pentru proiect. Plan Track 1 + Track 2 D adaugă 8+ componente UI noi (BR panel, ANAF buttons, profil, sidebar bulk, modal CIF, A11 badges). DESIGN.md elimină ambiguitatea înainte de implementare. |
| 2026-04-30 | Geist + Geist Mono ales over Inter / system-ui | Inter e blacklist (overused). Geist neutral, OSS Vercel, free, tabular-nums excellent. Single family = vendor budget mic + sistem coherent. Mono pe cifre = aliniere verticală scan rapid = "respect timpul contabilului". |
| 2026-04-30 | Header slate-900 (#0f172a) over blue card | Tool posture, nu SaaS marketing posture. Diferențiator ferm vs SmartBill/Oblio (toate au blue/purple SaaS chrome). Comunică "instrument", nu "pagină comercială". |
| 2026-04-30 | bg #fafaf9 warm paper over #f0f2f5 cool gray | Vibrație contabilitate paper-based RO. Warm stone-50 = mai uman, mai aproape de hârtie de imprimată. Subtil dar perceptibil. |
| 2026-04-30 | Border + subtle shadow over heavy box-shadow | Modernă convenție 2025+. Heavy shadow = SaaS 2010s. Border = clean editorial. Shadow rezidual `0 1px 2px rgba(0,0,0,0.03)` doar pentru lift sutil. |
| 2026-04-30 | Bunny Fonts over Google Fonts CDN | Privacy-first (GDPR-friendly pentru audiența RO). Aceeași API ca Google Fonts. Fallback: system-ui dacă CDN cade. |
| 2026-04-30 | PR-CSS: Toast + Drop-zone + Spinner Mono adăugate la Components | D17: PR-CSS introduce primele 3 componente noi (din lista plan/2026-04-30): Toast pentru notificări sistem (D14), Drop-zone pentru empty state (D13), Spinner Mono cycle pentru ANAF call states (D8). Toate compatibile cu posture industrial / utilitarian — text-only, semantic-soft backgrounds, zero icons. |
| 2026-12-14 | Mobil ≤720px: inputuri de 16px (excepție de la 14px din Typography/Inputs) | Sub 16px iOS Safari face zoom automat la fiecare focus pe un câmp, iar pagina rămâne mărită. 16px e singura soluție fără a bloca zoom-ul utilizatorului. Desktopul rămâne la 14px. Aprobat de Marius. |
| 2026-12-14 | Mobil: culoare pe secțiune (dungă + titlu fix colorat la deschidere), varianta C din 3 machete | Cu toate cardurile albe, la derularea unei secțiuni deschise nu mai știai unde ești. Titlul lipit sus spune mereu secțiunea; dunga ajută recunoașterea în lista pliată fără să încarce vizual. Excepție de la paleta neutră, doar pe mobil. Ales de Marius. |
| 2026-12-14 | Mobil: bară de jos + foaie de erori în loc de panou BR plutitor; câmpuri rare în „Mai multe” | Un singur buton Salvează la îndemâna degetului mare, erori la o atingere, formular mai scurt. Nr. înregistrare și Țară rămân vizibile (Țara condiționează Județul și regulile BR). |
| 2026-12-17 | Regula de densitate pentru ecranele aplicației | Machetele E2b/E4 aveau prea multe date și stiluri. Ecranele noi copiază aspectul celor existente: 2 rânduri pe card, un cip de stare, data mereu vizibilă, fără text explicativ. Cerut de Marius. |
