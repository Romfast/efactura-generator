# TODO

Regula: aplicația rămâne HTML + JavaScript în browser (fără build, fără server obligatoriu).
Istoricul a ce s-a făcut e în `CHANGELOG.md`; aici stă doar ce urmează.

## Acum — v0.9-beta-49 (cerute 16.12.2026)

- [ ] **Numerotare fără găuri:** contorul seriei crește la „Salvează XML”, nu la „Generează Factură” (azi un număr generat și abandonat rămâne gaură în serie).
- [ ] **Avertisment la ieșire** (`beforeunload`) când factura are modificări nesalvate; ciornă automată în browser, restaurată la redeschidere.
- [ ] **Factură nouă din factura deschisă:** bifă „Păstrează clientul și articolele” în fereastra Factură Nouă (facturi lunare recurente).
- [ ] **Anulare la ștergerea unui articol:** toast „Articol șters · Anulează” câteva secunde.
- [ ] **Cache `index.html`** pe romfast.ro: `Cache-Control: no-cache` pentru `.html` în `.htaccess` (utilizatorii văd versiunea veche după deploy).

## Următoarele

- [ ] **Logo furnizor** în profil (încărcat o dată, păstrat în browser), afișat pe PDF și la tipărire.
- [ ] **Preț cu TVA inclus** pe linie (B2C): comutator pe articol, prețul fără TVA calculat cu `Big`, atenție la rotunjiri (BR-CO).
- [ ] **Pikaday local** în `js/vendor/` în loc de CDN (aplicația și testele nu mai depind de CDN).
- [ ] **Erorile JavaScript ale utilizatorilor** (`window.onerror`, `unhandledrejection`) trimise la `receiver.php` → `error_log`, cu limită de rată.
- [ ] **Limite upload în `receiver.php`:** mărime maximă XML, număr maxim de fișiere în `temp/`.

## Aplicație de facturare portabilă (viziune, de detaliat cu Marius)

Din editor de un XML → aplicație de facturare cu memorie, tot în browser. Decizii deschise: stocare
(IndexedDB vs SQLite-WASM), ce înseamnă „portabilă”, sincronizare între calculatoare, mai multe firme.

- [ ] Listă facturi emise, cu filtru perioadă / client / stare (fostul D2)
- [ ] Adresar clienți (completare automată la tastare) (D3)
- [ ] Catalog produse cu istoric prețuri — catalogul există, lipsește istoricul (D4)
- [ ] Ciorne și stare factură: ciornă → emisă → trimisă la ANAF → încasată (D6)
- [ ] Rapoarte: total lunar, top clienți, TVA pe perioadă (D7)
- [ ] Export / import / restaurare baza de date într-un singur fișier (D8)
- [ ] Mutare între calculatoare: prin fișierul de backup sau altfel (D9)
- [ ] Aplicație instalabilă, merge fără internet (PWA) — devine relevantă odată cu memoria (fostul A20)

## Idei amânate (fără cerere reală)

- [ ] Multi-monedă cu curs BNR automat (A3)
- [ ] Diferențe XML original vs editat (A15)
- [ ] Tipărire în engleză pentru clienți străini (A17)
- [ ] Import din CSV / SmartBill / Saga (A21)
- [ ] Verificare semnătură XML, doar citire (A7)

## Calitate

- [ ] Restul de 16 `parseFloat` din `js/script.js` (citire XML, cote TVA, curs) → `numeric.js`/`Big`; apoi un pas în `.github/workflows/teste.yml` care pică dacă `parseFloat` reapare.
- [ ] Buget `js/vendor/`: azi ≈170 KB gzip (big.js + JSZip + jsPDF) + fontul DejaVu; pas în CI care pică peste 256 KB, sau ridicăm pragul conștient.
- [ ] `js/script.js` (~5.600 linii): la fiecare atingere a unei zone, mutare într-un modul separat (ca `anaf.js`, `mobile.js`, `pdf.js`). Fără rescriere mare.
- [ ] Verificare pe telefon real: bara de jos se ascunde cu tastatura deschisă (Android verificat de Marius; iOS neverificat).

## Scoase din plan

- Trimitere în SPV / OAuth cu token USB (B2): necesită backend; aplicația e editor.
- Completare din PDF prin OCR/LLM (A22): refuzat explicit.
- Link partajat cu XML în URL (A18): fără nevoie reală.
- Undo/redo complet și „state central” (A16, E5): reluat doar dacă memoria o cere.
- `trusted_proxies` în receiver: inutil, căutarea CIF e publică din beta-47.
