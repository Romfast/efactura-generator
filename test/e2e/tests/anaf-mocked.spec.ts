import { test, expect, Page } from '../helpers/test';
import * as fs from 'fs';
import { localOnly, openWithFixture, setField } from '../helpers/app';

localOnly(test);

// Toate apelurile catre ANAF sunt simulate (page.route) — nicio cerere nu iese spre ANAF.

async function guardNoRealAnaf(page: Page) {
  const external: string[] = [];
  await page.route(/https?:\/\/[^/]*anaf\.ro\//, route => { external.push(route.request().url()); route.abort(); });
  return external;
}

async function mockPing(page: Page) {
  await page.route(/receiver\.php\?action=ping/, route => route.fulfill({ json: { pong: true } }));
}

async function setup(page: Page) {
  const external = await guardNoRealAnaf(page);
  await mockPing(page);
  await openWithFixture(page);
  await expect(page.locator('#btnValidateAnaf')).toBeVisible({ timeout: 8000 });
  return external;
}

const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

test.describe('validare / PDF ANAF (receiver simulat)', () => {
  test('fara receiver.php: butoanele ANAF raman ascunse', async ({ page }) => {
    await guardNoRealAnaf(page);
    await page.route(/receiver\.php\?action=ping/, route => route.fulfill({ status: 404, body: 'nu exista' }));
    await openWithFixture(page);
    await expect(page.locator('#btnValidateAnaf')).toBeHidden();
    await expect(page.locator('#btnPdfAnaf')).toBeHidden();
  });

  test('Validare ANAF: raspuns fara erori -> toast de succes; trimite XML-ul curent', async ({ page }) => {
    const external = await setup(page);
    let body = '';
    await page.route(/receiver\.php\?action=validate/, async route => {
      body = route.request().postData() || '';
      await route.fulfill({ json: { stare: 'ok', trace_id: 't' } });
    });
    await page.locator('#btnValidateAnaf').click();
    await expect(page.locator('.toast-success')).toContainText('Factură validă ANAF');
    expect(body).toContain('<cbc:ID>TST 0001</cbc:ID>');
    expect(body).toContain('RO76543210');
    expect(external).toEqual([]);
  });

  test('Validare ANAF: erori si avertismente -> toast de eroare cu numarul lor', async ({ page }) => {
    await setup(page);
    await page.route(/receiver\.php\?action=validate/, route => route.fulfill({
      json: { stare: 'nok', Messages: [
        { message: 'BR-CO-15 total gresit', severity: 'ERROR' },
        { message: 'Atentie minora', severity: 'WARNING' },
      ] },
    }));
    await page.locator('#btnValidateAnaf').click();
    const t = page.locator('.toast-error');
    await expect(t).toContainText('1 erori');
    await expect(t).toContainText('1 avertismente');
    await expect(t).toContainText('BR-CO-15 total gresit');
  });

  // 20.12.2026: mesajul real ANAF („tipAssert=…; codEroare=…; textEroare=[cod]-…”) era afișat brut și tăiat la 200 de caractere
  test('Validare ANAF: mesajele reale devin lizibile (regula aplicației în română, altfel textul fără tipAssert)', async ({ page }) => {
    await setup(page);
    const raw = (cod: string, text: string) => `E: validari globale  ; tipAssert=FailedAssert; codEroare=${cod}; localizareEroare=/Invoice; textEroare=[${cod}]-${text}; expresieValidata=exists(x)`;
    await page.route(/receiver\.php\?action=validate/, route => route.fulfill({
      json: { stare: 'nok', Messages: [
        { message: raw('BR-IC-02', 'An Invoice that contains an Invoice line (BG-25) where the Invoiced item VAT category code (BT-151) is Intra-community supply shall contain the Seller VAT Identifier') },
        { message: raw('BR-CO-26', 'In order for the buyer to automatically identify a supplier, the Seller identifier shall be present.') },
      ] },
    }));
    await page.locator('#btnValidateAnaf').click();
    const t = page.locator('.toast-error');
    await expect(t).toContainText('ANAF a respins factura: 2 erori');
    await expect(t).toContainText('BR-IC-02: Factura are linii cu TVA categoria K (livrare intracomunitară)');
    await expect(t).toContainText('BR-CO-26: In order for the buyer to automatically identify a supplier, the Seller identifier shall be present.');
    await expect(t).not.toContainText('tipAssert');
    await expect(t).not.toContainText('[BR-CO-26]');
  });

  // 20.12.2026: client din UE (livrare intracomunitară) cu cod TVA DE… era „CIF invalid: conține caractere nepermise”
  test('client străin (DE…): codul TVA e valid, „Caută” nu întreabă ANAF, ERRIdentif explicat', async ({ page }) => {
    await setup(page);
    await page.locator('[name="customerCountry"]').selectOption('DE');
    await setField(page, 'customerVAT', 'DE123456788');
    await expect(page.locator('[name="customerVAT"]')).not.toHaveAttribute('aria-invalid', 'true');
    expect(await page.locator('#br-panel-body .br-panel__item-code').allTextContents()).not.toContain('BR-RO-002');
    await setField(page, 'customerVAT', 'DE1');
    await expect(page.locator('[name="customerVAT"]')).toHaveAttribute('aria-invalid', 'true');
    await setField(page, 'customerVAT', 'DE123456788');

    let lookups = 0;
    await page.route(/receiver\.php\?action=cif/, route => { lookups++; return route.fulfill({ json: {} }); });
    await page.locator('#btnLookupCustomerCif').click();
    await expect(page.locator('.toast-warning')).toContainText('ANAF caută doar firme din România');
    expect(lookups).toBe(0);

    await page.route(/receiver\.php\?action=validate/, route => route.fulfill({
      json: { stare: 'nok', Messages: [{ message: 'tipAssert=E; codEroare=ERRIdentif; textEroare=nu a fost identificat cui cumparator' }] },
    }));
    await page.locator('#btnValidateAnaf').click();
    await expect(page.locator('.toast-error')).toContainText('ERRIdentif: ANAF nu găsește clientul străin în registrul român');
    await expect(page.locator('.toast-error')).toContainText('extern=DA');
  });

  test('Validare ANAF: raspuns fara "stare" (ex. Unauthorized) nu e "Factura valida"', async ({ page }) => {
    await setup(page);
    await page.route(/receiver\.php\?action=validate/, route => route.fulfill({ json: { message: 'Unauthorized', status: '401' } }));
    await page.locator('#btnValidateAnaf').click();
    await expect(page.locator('.toast-error')).toContainText('Eroare validare ANAF');
    await expect(page.locator('.toast-error')).toContainText('Unauthorized');
    await expect(page.locator('.toast-success')).toHaveCount(0);
  });

  test('Validare ANAF: stare nok cu mesaj fara severitate (raspunsul real ANAF) -> eroare', async ({ page }) => {
    await setup(page);
    await page.route(/receiver\.php\?action=validate/, route => route.fulfill({
      json: { stare: 'nok', Messages: [{ message: "Fisierul transmis nu este valid. The content of element 'Invoice' is not complete." }] },
    }));
    await page.locator('#btnValidateAnaf').click();
    await expect(page.locator('.toast-error')).toContainText('1 erori');
    await expect(page.locator('.toast-success')).toHaveCount(0);
  });

  test('Validare ANAF: HTTP 500 de la receiver -> toast de eroare, butonul revine', async ({ page }) => {
    await setup(page);
    await page.route(/receiver\.php\?action=validate/, route => route.fulfill({ status: 500, body: 'config lipsa' }));
    await page.locator('#btnValidateAnaf').click();
    await expect(page.locator('.toast-error')).toContainText('Eroare validare ANAF');
    await expect(page.locator('#btnValidateAnaf')).toBeEnabled();
    // revine cu iconița și numele (din beta-70 eticheta e „Validare”)
    await expect(page.locator('#btnValidateAnaf')).toHaveText('Validare');
    await expect(page.locator('#btnValidateAnaf svg')).toHaveCount(1);
  });

  test('PDF ANAF: raspuns application/pdf -> descarca TST_0001_ANAF.pdf', async ({ page }) => {
    await setup(page);
    await page.route(/receiver\.php\?action=pdf/, route => route.fulfill({
      status: 200, headers: { 'Content-Type': 'application/pdf' }, body: PDF_BYTES,
    }));
    const dl = page.waitForEvent('download', { timeout: 10000 });
    await page.locator('#btnPrintMenu').click(); // din beta-70 PDF ANAF e în meniul PDF ▾
    await page.locator('#btnPdfAnaf').click();
    const download = await dl;
    expect(download.suggestedFilename()).toBe('TST_0001_ANAF.pdf');
    expect(fs.readFileSync((await download.path())!).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await expect(page.locator('.toast-success')).toContainText('PDF ANAF descărcat');
  });

  test('PDF ANAF: XML respins (JSON cu erori) -> toast, fara descarcare', async ({ page }) => {
    await setup(page);
    await page.route(/receiver\.php\?action=pdf/, route => route.fulfill({
      status: 400, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ Messages: [{ message: 'Element lipsa BT-10', severity: 'ERROR' }] }),
    }));
    let downloaded = false;
    page.on('download', () => { downloaded = true; });
    await page.locator('#btnPrintMenu').click(); // din beta-70 PDF ANAF e în meniul PDF ▾
    await page.locator('#btnPdfAnaf').click();
    await expect(page.locator('.toast-error')).toContainText('ANAF a respins XML-ul');
    await expect(page.locator('.toast-error')).toContainText('Element lipsa BT-10');
    expect(downloaded).toBe(false);
  });

  test('lookupCif: CIF negasit -> mesaj, campurile nu se modifica', async ({ page }) => {
    await guardNoRealAnaf(page);
    await mockPing(page);
    await page.route(/receiver\.php\?action=cif/, route => route.fulfill({ json: { found: false } }));
    await openWithFixture(page);
    await expect(page.locator('#btnLookupCustomerCif')).toBeVisible({ timeout: 8000 });
    await page.locator('#btnLookupCustomerCif').click();
    await expect(page.locator('.toast').first()).toBeVisible({ timeout: 8000 });
    expect(await page.locator('[name="customerName"]').inputValue()).toBe('CLIENT TEST SRL');
  });
});
