import { test, expect } from '../helpers/test';
import { localOnly, openApp, openWithFixture, loadXmlFile, setField, reveal, fx } from '../helpers/app';
import { mockReceiver } from '../helpers/ui';

localOnly(test);

// Erorile BR afișate trebuie să fie mereu cele actuale. Bug-urile din 14.12.2026 aveau aceeași cauză:
// o acțiune completa câmpuri prin cod (fără evenimente) și lista/numărul de erori rămâneau vechi
// (număr precompletat raportat lipsă, Furnizor completat din profil / „Caută” ANAF cu „2 erori”).
// Regula verificată după fiecare acțiune: ce se vede == o recalculare forțată.

const codes = async (page: any) =>
  (await page.locator('#br-panel-body .br-panel__item').evaluateAll((els: HTMLElement[]) =>
    els.map(e => `${e.querySelector('.br-panel__item-code')!.textContent} ${e.dataset.fieldRef}`))).sort();

async function expectFresh(page: any, label: string) {
  const shown = await codes(page);
  const bar = await page.locator('.m-bar-err').textContent();
  // scadența declanșa recalcularea și înainte de corectură, deci testul prinde și codul vechi
  await page.locator('[name="dueDate"]').dispatchEvent('change');
  // change pe scadenta deschide calendarul (Pikaday); il inchidem ca un utilizator, cu o atingere in afara lui,
  // altfel poate acoperi bara de pasi la urmatoarea atingere
  if (await page.locator('.pika-single:not(.is-hidden)').count()) await page.evaluate(() => document.body.click());
  expect(await codes(page), `${label}: erori vechi`).toEqual(shown);
  await expect(page.locator('.m-bar-err'), `${label}: bara`).toHaveText(bar!);
}

const CIF = {
  found: true, cui: 1879855, denumire: 'ROMFAST SRL', nrRegCom: 'J13/626/1991', tvaActiv: true,
  strada: 'Bld. Mamaia 17', adresa: 'BLD. MAMAIA 17, CONSTANTA', oras: 'CONSTANTA', judetCod: 'RO-CT', codPostal: '900000',
};
const PROFILE = {
  supplierName: 'ROMFAST SRL', supplierVAT: 'RO1879855', supplierCompanyId: 'J13/626/1991',
  supplierAddress: 'Bld. Mamaia 17', supplierCountrySubentity: 'RO-CT', supplierCity: 'Constanța', supplierCountry: 'RO',
};

test.describe('erorile BR nu raman vechi dupa nicio actiune (desktop)', () => {
  test('deschiderea paginii (numarul precompletat nu e raportat lipsa)', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('[name="invoiceNumber"]')).not.toHaveValue('');
    expect((await codes(page)).filter(c => c.startsWith('BR-01 '))).toEqual([]);
    await expectFresh(page, 'start');
  });

  test('Factura Noua', async ({ page }) => {
    await openWithFixture(page);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await expectFresh(page, 'factura noua');
  });

  test('Factura Noua cu „Pastreaza clientul si articolele”', async ({ page }) => {
    await openWithFixture(page);
    await page.evaluate(() => (window as any).generateNewInvoice({ keep: true })); // Duplică / recurente
    await expectFresh(page, 'factura noua + pastreaza');
  });

  test('Factura Noua cu profil salvat (furnizorul vine din profil)', async ({ page }) => {
    await page.addInitScript((p) => localStorage.setItem('efactura.profil.v1', JSON.stringify(p)), PROFILE);
    await openApp(page);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await expect(page.locator('[name="supplierName"]')).toHaveValue('ROMFAST SRL');
    expect((await codes(page)).filter(c => c.includes('supplier'))).toEqual([]);
    await expectFresh(page, 'factura noua + profil');
  });

  test('Foloseste profil', async ({ page }) => {
    await page.addInitScript((p) => localStorage.setItem('efactura.profil.v1', JSON.stringify(p)), PROFILE);
    await openApp(page);
    await page.locator('[name="supplierName"]').fill('');
    await page.locator('#btnUseProfile').click();
    await expect(page.locator('[name="supplierName"]')).toHaveValue('ROMFAST SRL');
    await expectFresh(page, 'foloseste profil');
  });

  for (const party of ['supplier', 'customer'] as const) {
    test(`Cauta ANAF pe ${party} (receiver simulat)`, async ({ page }) => {
      await mockReceiver(page, { cif: CIF });
      await openApp(page);
      const btn = page.locator(party === 'supplier' ? '#btnLookupSupplierCif' : '#btnLookupCustomerCif');
      await expect(btn).toBeVisible({ timeout: 8000 });
      await page.locator(`[name="${party}VAT"]`).fill('1879855');
      await btn.click();
      await expect(page.locator(`[name="${party}Name"]`)).toHaveValue('ROMFAST SRL');
      expect((await codes(page)).filter(c => c.includes(`${party}Name`) || c.includes(`${party}VAT`))).toEqual([]);
      await expectFresh(page, `cauta ${party}`);
    });
  }

  test('incarcare XML, apoi alt XML peste el', async ({ page }) => {
    await openWithFixture(page);
    await expectFresh(page, 'xml 1');
    await loadXmlFile(page, fx('factura-k-g.xml'));
    await expectFresh(page, 'xml 2');
  });

  test('Storneaza', async ({ page }) => {
    await openWithFixture(page);
    await page.getByRole('button', { name: 'Stornează' }).click();
    await expectFresh(page, 'storno');
  });

  test('articol: adaugare, produs din catalog, stergere', async ({ page }) => {
    await openWithFixture(page);
    await page.evaluate(async () => {
      const m = await import('/js/catalog.js');
      await m.catalogAdd({ name: 'Servicii consultanta', unit: 'EA', price: '150', vatType: 'S', vatRate: '21' });
    });
    await page.getByRole('button', { name: 'Adaugă Articol' }).click();
    await expectFresh(page, 'articol nou');
    const desc = page.locator('[name="description2"]');
    await desc.click();
    await desc.pressSequentially('Serv');
    await page.locator('.catalog-dropdown .catalog-dropdown-item').first().dispatchEvent('mousedown');
    await expect(desc).toHaveValue('Servicii consultanta');
    await expectFresh(page, 'catalog');
    page.once('dialog', d => d.accept());
    await page.locator('.line-item').last().locator('.remove-line-item').click();
    await expect(page.locator('.line-item')).toHaveCount(2);
    await expectFresh(page, 'stergere articol');
  });

  test('Preturi cu TVA inclus: comutator, produs din catalog, Factura Noua cu „Pastreaza”', async ({ page }) => {
    await openWithFixture(page);
    await page.evaluate(async () => {
      const m = await import('/js/catalog.js');
      await m.catalogAdd({ name: 'Servicii consultanta', unit: 'EA', price: '150', vatType: 'S', vatRate: '21' });
    });
    await page.locator('#pricesInclVat').check();
    await expectFresh(page, 'comutator pornit');
    await page.getByRole('button', { name: 'Adaugă Articol' }).click();
    const desc = page.locator('[name="description2"]');
    await desc.pressSequentially('Serv');
    await page.locator('.catalog-dropdown .catalog-dropdown-item').first().dispatchEvent('mousedown');
    await expect(page.locator('[name="price2"]')).toHaveValue('181,50');
    await expectFresh(page, 'catalog cu TVA inclus');
    await page.evaluate(() => (window as any).generateNewInvoice({ keep: true })); // Duplică / recurente
    await expect(page.locator('#pricesInclVat')).toBeChecked();
    await expectFresh(page, 'factura noua + pastreaza, cu TVA inclus');
    await page.locator('#pricesInclVat').uncheck();
    await expectFresh(page, 'comutator oprit');
  });

  test('judet, tip factura, livrare, reducere', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('[name="customerCountrySubentity"]').selectOption('RO-CT');
    await expectFresh(page, 'judet');
    await reveal(page.locator('[name="invoiceTypeCode"]'));
    await page.locator('[name="invoiceTypeCode"]').selectOption('381');
    await expectFresh(page, 'tip 381');
    await page.locator('#btnToggleDelivery').click();
    await setField(page, 'deliveryDate', '12.03.2026');
    await expectFresh(page, 'livrare');
    await page.getByRole('button', { name: 'Adaugă Reducere/Taxă' }).click();
    await setField(page, 'chargeAmount0', '10');
    await expectFresh(page, 'reducere');
  });

  test('Curs BNR completat prin cod (factura in EUR)', async ({ page }) => {
    await page.route(/receiver\.php\?action=bnr/, (r: any) => r.fulfill({ json: { moneda: 'EUR', curs: '4.9775', data: '2026-03-09' } }));
    await openWithFixture(page);
    await setField(page, 'documentCurrencyCode', 'EUR');
    await expect(page.locator('[name="exchangeRate"]')).toHaveValue('4.9775');
    await expectFresh(page, 'curs BNR');
  });

  test('formular golit: fiecare camp are cel mult un mesaj (fara dubluri BR-01/BR-RO-003)', async ({ page }) => {
    await openApp(page);
    for (const n of ['invoiceNumber', 'documentCurrencyCode', 'supplierName', 'supplierVAT', 'supplierAddress', 'supplierCity',
      'customerName', 'customerVAT', 'customerAddress', 'customerCity', 'description0'])
      await page.locator(`[name="${n}"]`).fill('');
    const refs = (await codes(page)).map(c => c.split(' ').slice(1).join(' '));
    expect(refs.filter((r, i) => refs.indexOf(r) !== i), 'campuri cu mesaje duble').toEqual([]);
    expect((await codes(page)).some(c => c.startsWith('BR-RO-003'))).toBe(false);
  });
});

test.describe('erorile BR pe mobil: actuale si vizibile in sectiune', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  const startWizard = async (page: any) => {
    await page.getByRole('button', { name: 'Factură Nouă' }).tap();
  };

  // fiecare eroare cu câmp dintr-o secțiune apare și în lista secțiunii (deci se vede ce anume e greșit)
  async function expectListedInSections(page: any) {
    const refs = await page.locator('#br-panel-body .br-panel__item').evaluateAll((els: HTMLElement[]) =>
      els.map(e => e.dataset.fieldRef).filter(r => r && document.querySelector(r!)?.closest('[data-m-sec]')));
    for (const r of refs) await expect(page.locator(`.m-sec-err[data-field-ref='${r}']`), r).toHaveCount(1);
  }

  test('start, apoi fiecare pas din Factura Noua', async ({ page }) => {
    await openApp(page);
    await expectFresh(page, 'start');
    await expectListedInSections(page);
    await startWizard(page);
    for (let step = 1; step <= 5; step++) {
      await page.locator(`[data-m-goto="${step}"]`).tap();
      await expectFresh(page, `pas ${step}`);
    }
    await expectListedInSections(page);
  });

  test('pasul Furnizor: profil si Cauta ANAF sterg erorile furnizorului', async ({ page }) => {
    await page.addInitScript((p) => localStorage.setItem('efactura.profil.v1', JSON.stringify(p)), PROFILE);
    await mockReceiver(page, { cif: CIF });
    await openApp(page);
    await startWizard(page);
    await page.locator('[data-m-goto="2"]').tap();
    const supErr = page.locator('[data-m-sec="supplier"] .m-sec-err');
    await page.locator('[name="supplierName"]').fill('');
    await expect(supErr.first()).toBeVisible();
    await page.locator('#btnUseProfile').tap();
    await expect(supErr).toHaveCount(0);
    await expectFresh(page, 'profil');
    await page.locator('[name="supplierName"]').fill('');
    await expect(supErr.first()).toBeVisible();
    await page.locator('#btnLookupSupplierCif').tap();
    await expect(page.locator('[name="supplierName"]')).toHaveValue('ROMFAST SRL');
    await expect(supErr).toHaveCount(0);
    await expectFresh(page, 'cauta');
  });

  test('factura incarcata: erorile din titluri = erorile listate', async ({ page }) => {
    await openWithFixture(page, 'user-br16-brco15.xml');
    await expectFresh(page, 'xml');
    await expectListedInSections(page);
  });
});

// Articolul creat cât furnizorul era gol primește „Neplătitor TVA” (O, 0%). Când furnizorul devine
// plătitor (RO…) prin tastare, profil sau „Caută” ANAF, articolul trebuie să treacă pe cota standard.
test.describe('TVA-ul articolului urmeaza furnizorul platitor', () => {
  const expectStandard = async (page: any) => {
    await expect(page.locator('[name="vatType0"]')).toHaveValue('S');
    expect(parseFloat(await page.locator('[name="vatRate0"]').inputValue())).toBe(21);
  };
  const openBlankLine = async (page: any) => {
    await openApp(page);
    await expect(page.locator('[name="vatType0"]')).toHaveValue('O'); // furnizor gol la start
  };

  test('tastare Cod TVA RO…', async ({ page }) => {
    await openBlankLine(page);
    await page.locator('[name="supplierVAT"]').fill('RO1879855');
    await page.locator('[name="supplierVAT"]').blur();
    await expectStandard(page);
  });

  test('Foloseste profil cu furnizor platitor', async ({ page }) => {
    await page.addInitScript((p) => localStorage.setItem('efactura.profil.v1', JSON.stringify(p)), PROFILE);
    await openBlankLine(page);
    await page.locator('#btnUseProfile').click();
    await expectStandard(page);
    await expectFresh(page, 'profil + TVA');
  });

  test('Cauta ANAF pe furnizor platitor: cota standard', async ({ page }) => {
    await mockReceiver(page, { cif: CIF });
    await openBlankLine(page);
    await expect(page.locator('#btnLookupSupplierCif')).toBeVisible({ timeout: 8000 });
    await page.locator('[name="supplierVAT"]').fill('1879855');
    await page.locator('#btnLookupSupplierCif').click();
    await expect(page.locator('[name="supplierVAT"]')).toHaveValue('RO1879855');
    await expectStandard(page);
    await expectFresh(page, 'cauta + TVA');
  });

  test('Cauta ANAF pe furnizor neplatitor: articolul ramane Neplatitor', async ({ page }) => {
    await mockReceiver(page, { cif: { ...CIF, cui: 14942091, tvaActiv: false } });
    await openBlankLine(page);
    await expect(page.locator('#btnLookupSupplierCif')).toBeVisible({ timeout: 8000 });
    await page.locator('[name="supplierVAT"]').fill('14942091');
    await page.locator('#btnLookupSupplierCif').click();
    await expect(page.locator('[name="supplierVAT"]')).toHaveValue('14942091');
    await expect(page.locator('[name="vatType0"]')).toHaveValue('O');
  });
});

test.describe('Factura Noua pe mobil: primul articol urmeaza furnizorul', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  const newInvoice = async (page: any) => {
    await page.getByRole('button', { name: 'Factură Nouă' }).tap();
    await page.locator('[data-m-goto="2"]').tap();
  };

  test('factura deschisa la pornire (Cod TVA gol): articolul initial Neplatitor devine cota standard dupa Cauta ANAF', async ({ page }) => {
    await mockReceiver(page, { cif: CIF });
    await openApp(page);
    await expect(page.locator('[name="vatType0"]')).toHaveValue('O');
    await page.locator('[data-m-goto="2"]').tap();
    await page.locator('[name="supplierVAT"]').fill('1879855');
    await page.locator('#btnLookupSupplierCif').tap();
    await expect(page.locator('[name="supplierVAT"]')).toHaveValue('RO1879855');
    await expect(page.locator('[name="vatType0"]')).toHaveValue('S');
    expect(parseFloat(await page.locator('[name="vatRate0"]').inputValue())).toBe(21);
    await page.locator('[data-m-goto="4"]').tap();
    await expect(page.locator('#lineItems .m-line-head').first()).toContainText('TVA 21%');
  });

  test('Factura Noua fara profil: Cod TVA vine cu RO, articolul initial e cota standard', async ({ page }) => {
    await openApp(page);
    await newInvoice(page);
    await expect(page.locator('[name="vatType0"]')).toHaveValue('S');
  });

  test('cu profil platitor: articolul initial e direct cota standard', async ({ page }) => {
    await page.addInitScript((p) => localStorage.setItem('efactura.profil.v1', JSON.stringify(p)), PROFILE);
    await openApp(page);
    await newInvoice(page);
    await expect(page.locator('[name="vatType0"]')).toHaveValue('S');
  });
});

test.describe('articol pe mobil: butonul de stergere nu acopera sageata', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const width of [390, 412]) {
    test(`latime ${width}px, linie pliata si deschisa`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openWithFixture(page);
      await page.locator('[data-m-sec="lines"] > .section-title').click();
      for (const open of [false, true]) {
        if (open) await page.locator('#lineItems .m-line-head').first().click();
        const r = await page.locator('#lineItems .line-item').first().evaluate((li: HTMLElement) => {
          const head = li.querySelector('.m-line-head') as HTMLElement;
          const a = getComputedStyle(head, '::after');
          // săgeata (::after, absolută) se raportează la cel mai apropiat strămoș poziționat
          const cb = getComputedStyle(head).position !== 'static' ? head : li;
          const border = cb === li ? parseFloat(getComputedStyle(li).borderRightWidth) : 0;
          const del = (li.querySelector('.remove-line-item') as HTMLElement).getBoundingClientRect();
          const arrowLeft = cb.getBoundingClientRect().right - border - parseFloat(a.right) - parseFloat(a.width);
          return { delRight: del.right, arrowLeft, arrowWidth: parseFloat(a.width) };
        });
        expect(r.arrowWidth).toBeGreaterThan(0);
        expect(r.delRight, `deschis=${open}`).toBeLessThanOrEqual(r.arrowLeft - 2);
      }
    });
  }
});

// Titlul colorat al secțiunii deschise: butoanele pe rândul doi, întregi, fără să acopere starea din colț.
test.describe('titlul sectiunii deschise pe mobil: butoane pe randul doi, necrestate', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const width of [390, 412]) for (const profile of [false, true]) {
    test(`latime ${width}px, ${profile ? 'cu profil (3 butoane)' : 'fara profil (1 buton)'}: Furnizor, Articole, Reduceri`, async ({ page }) => {
      if (profile) await page.addInitScript((p) => localStorage.setItem('efactura.profil.v1', JSON.stringify(p)), PROFILE);
      await page.setViewportSize({ width, height: 900 });
      await openWithFixture(page);
      for (const sec of ['supplier', 'lines', 'charges']) {
        await page.locator(`[data-m-sec="${sec}"] > .section-title`).click();
        await expect(page.locator(`[data-m-sec="${sec}"]`)).toHaveClass(/m-open/);
        const r = await page.locator(`[data-m-sec="${sec}"] > .section-title`).evaluate((t: HTMLElement) => {
          const top = t.getBoundingClientRect().top;
          const btns = [...t.querySelectorAll('button')].filter(b => b.offsetParent);
          return btns.map(b => ({ text: b.textContent!.trim(), dy: b.getBoundingClientRect().top - top, clipped: b.scrollWidth > b.clientWidth + 1 }));
        });
        expect(r.length, sec).toBeGreaterThan(0);
        for (const b of r) {
          expect(b.clipped, `${sec}: „${b.text}” are textul taiat`).toBe(false);
          expect(b.dy, `${sec}: „${b.text}” trebuie pe randul doi`).toBeGreaterThan(30);
        }
      }
    });
  }
});

test.describe('erorile BR dupa „Continuă” ciorna (E1)', () => {
  test('ciorna cu un camp gresit: dupa Continuă erorile sunt cele actuale', async ({ page }) => {
    await openWithFixture(page);
    await setField(page, 'customerName', '');
    await setField(page, 'invoiceNote', 'ciorna br');
    await expect.poll(() => page.evaluate(() => new Promise<string>(res => {
      const r = indexedDB.open('efactura');
      r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get('draft'); q.onsuccess = () => { r.result.close(); res(q.result?.v?.xml || ''); }; };
    }))).toContain('ciorna br');
    await page.reload();
    await page.locator('#btnDraftContinue').click();
    await expect(page.locator('[name="invoiceNote"]')).toHaveValue('ciorna br');
    expect((await codes(page)).length).toBeGreaterThan(0);
    await expectFresh(page, 'continua ciorna');
  });
});

test.describe('erorile BR dupa actiunile din pagina Facturi (E2)', () => {
  for (const act of ['open', 'dup', 'storno'] as const) {
    test(`Facturi → ⋯ → ${act}`, async ({ page }) => {
      await openWithFixture(page);
      await setField(page, 'customerName', '');
      // factura cu o eroare intră în memorie direct (Salvează XML refuză facturile cu erori)
      const xml = await page.evaluate(() => { const d = (window as any).efacturaApi.currentInvoiceCopy(); (window as any).efacturaApi.fillXmlFromForm(d); return new XMLSerializer().serializeToString(d); });
      await page.evaluate(async (xml) => {
        const db = await import('/js/app/db.js');
        const rec = db.newInvoiceRecord(db.invoiceFromXml(xml), 'restore');
        await db.tx(['invoices'], 'readwrite', (s: any) => db.req(s.invoices.put(rec)));
      }, xml);
      page.once('dialog', d => d.accept()); // beta-67: Factură Nouă direct întreabă de modificările nesalvate
      await page.getByRole('button', { name: 'Factură Nouă' }).click();
      await page.locator('#btnAppMenu').click();
      await page.locator('#app-menu-list').click();
      await page.locator('#list-period').selectOption('all');
      await page.locator('#list-body .list-row .list-more').first().click();
      await page.locator(`#list-menu [data-act="${act}"]`).click();
      await expect(page.locator('#invoiceForm')).toBeVisible();
      expect((await codes(page)).length).toBeGreaterThan(0);
      await expectFresh(page, act);
    });
  }
});

test.describe('erorile BR dupa alegerea din adresar (E3)', () => {
  test('client din sugestii (Nume) si produs din sugestii (Denumire)', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('#btnSave').click();
    await expect.poll(() => page.evaluate(() => new Promise<number>(res => {
      const r = indexedDB.open('efactura');
      r.onsuccess = () => { const q = r.result.transaction('clients').objectStore('clients').count(); q.onsuccess = () => { r.result.close(); res(q.result); }; };
    }))).toBe(1);
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    expect((await codes(page)).some(c => c.includes('customer'))).toBe(true);
    await page.locator('[name="customerName"]').pressSequentially('CLI');
    await page.locator('.catalog-dropdown .catalog-dropdown-item').first().dispatchEvent('mousedown');
    await expect(page.locator('[name="customerVAT"]')).toHaveValue('RO12345674');
    expect((await codes(page)).filter(c => c.includes('customer'))).toEqual([]);
    await expectFresh(page, 'client din adresar');
    await page.locator('[name="description0"]').pressSequentially('Produs A');
    await page.locator('.catalog-dropdown .catalog-dropdown-item').first().dispatchEvent('mousedown');
    await expect(page.locator('[name="price0"]')).toHaveValue('100,00');
    await expectFresh(page, 'produs din adresar');
  });
});
