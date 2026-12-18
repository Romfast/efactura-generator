# Plan: memorie sigură + sincronizare între dispozitive

Decis cu Marius pe 18.12.2026. Macheta (v2): https://claude.ai/artifact/YPGPZhMgRxSZQhyRhZWQ3B
Context și variantele verificate: `docs/analiza-server-spv.md` § „Sincronizare și backup între dispozitive”. Fără server: nimic prin Romfast.

## Decizii

- **Un singur lucru, „Sincronizare”**, în locul ferestrei „Backup / Restaurare” (v1 respinsă: „nu e clară diferența între backup și sincronizare; formulare verbose, multe controale, mult text”). Sincronizarea *este* backup-ul.
  - ☰: intrarea „Sincronizare”, cu starea în dreapta („✓ acum 2 min”; punct de atenție dacă e veche / nepornită, ca azi la backup).
  - **Calculator (Chrome / Edge / Opera, `showDirectoryPicker`):**
    - Nesincronizat: „● Nesincronizat · Facturile sunt doar în acest browser.” + **Alege folderul…** + un rând „Un folder din OneDrive, Google Drive sau Dropbox.”
    - Sincronizat: „● Sincronizat acum 2 min · OneDrive › efactura-sync · 3 dispozitive” + **Versiuni** · **Sincronizează** + legătura „Schimbă folderul”.
    - Automat: scrie `efactura-sync/<CUI>/<dispozitiv>/<dată-oră>.zip` la câteva secunde după o modificare (ultimele 30 pe dispozitiv); citește și îmbină la deschidere, la revenirea în fereastră și la câteva minute. Permisiunea pierdută după repornire → starea „Apasă Sincronizează” (un clic).
  - **Telefon, Firefox, Safari (manual):** „● Ultima: ieri, 18:40 · Pe telefon se face manual, din folderul efactura-sync.” + **Trimite** · **Adu** + legătura „Versiuni”.
    - Trimite = zip-ul prin Web Share (Drive / OneDrive / Fișiere); dacă `canShare` refuză fișierul → descărcare.
    - Adu = alegi un `.zip` → se îmbină.
  - **Versiuni** (și pe telefon): listă „azi 14:02 · PC birou · 42 facturi · [Restaurează]”, din fișierele din folder (pe telefon: din copiile locale + fișierul ales). Sub listă: „Restaurează îmbină; nimic nu se șterge fără întrebare.”
  - **Restaurează = îmbină.** „Înlocuiește tot” doar cu confirmare separată (și întâi o versiune a datelor de acum).
- **Numele dispozitivului** se cere o dată, la pornire, precompletat „Calculator” / „Telefon”; se poate schimba.
- **Memorie protejată:** `navigator.storage.persist()` cerut singur; nu se afișează text despre el.
- **Îmbinare** (din TODO, 17.12.2026): nou → se adaugă; schimbat pe un singur dispozitiv → se ia; încasările se adună; șters vs. schimbat → rămâne cel schimbat; ciorne / clienți / produse schimbate pe ambele → cea mai nouă; **facturi emise schimbate pe ambele → amândouă, cip „Conflict” în listă, alege utilizatorul**. Anunț: „3 facturi aduse de pe Laptop”.
- **Serii:** fiecare dispozitiv emite pe seria lui; număr dublat la îmbinare → avertisment.
- Prima etapă = tot, **plus ecranul Versiuni**.

## De verificat la implementare

- Baza de azi are id stabil + data modificării pe facturi, clienți, produse, încasări? Altfel migrare + fixtură (`tests/app-migrare*.spec.ts`).
- Testele de azi pentru Backup / Restaurare (`app-memorie`, `app-backup*`, visual) se mută pe „Sincronizare” (schimbare cerută de interfața aprobată).
- Playwright: `showDirectoryPicker` se simulează cu OPFS (`navigator.storage.getDirectory()`), două contexte = două dispozitive.
