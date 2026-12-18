import { test, expect } from '../helpers/test';

// „Caută” (CIF): ANAF spune și dacă firma e inactivă / radiată / cu TVA la încasare.
// Rândul de sub Cod TVA rămâne cât timp CIF-ul e același (macheta B, https://claude.ai/artifact/8h2ETpugMBzKJVyUDUN4MP).
const BASE = {
  found: true, cui: 76543210, denumire: 'CLIENT TEST SRL', nrRegCom: 'J40/1/2015', adresa: 'STR. EXEMPLU 1, CLUJ',
  tvaActiv: true, strada: 'Str. Exemplu 1', oras: 'CLUJ-NAPOCA', judetCod: 'RO-CJ', codPostal: '400000', telefon: '', statusEFactura: true,
  inactiv: false, dataInactivare: '', dataRadiere: '', tvaIncasare: false,
};

async function lookup(page: import('@playwright/test').Page, party: 'customer' | 'supplier', cif: string, data: Record<string, unknown>) {
  await page.unroute(/receiver\.php\?action=cif/).catch(() => {});
  await page.route(/receiver\.php\?action=cif/, r => r.fulfill({ json: data }));
  await page.fill(`[name="${party}VAT"]`, cif);
  await page.click(party === 'customer' ? '#btnLookupCustomerCif' : '#btnLookupSupplierCif');
  await expect(page.locator(`[name="${party}Name"]`)).toHaveValue(String(data.denumire));
}

test.describe('„Caută”: firmă inactivă / radiată / TVA la încasare', () => {
  test.beforeEach(async ({ page }, ti) => {
    if (ti.project.name !== 'local') test.skip();
    await page.route('**/receiver.php?action=ping', r => r.fulfill({ json: { pong: true } }));
    await page.goto('/');
    await expect(page.locator('#btnLookupCustomerCif')).toBeVisible();
  });

  test('client inactiv cu TVA la încasare: rândul sub Cod TVA și mesaj portocaliu; dispare când se schimbă CIF-ul', async ({ page }) => {
    await lookup(page, 'customer', '76543210', { ...BASE, inactiv: true, dataInactivare: '2024-02-01', tvaIncasare: true });
    const note = page.locator('#customerVAT-anaf');
    await expect(note.locator('.cif-note__line')).toHaveText(['Inactivă fiscal din 01.02.2024 (ANAF)', 'TVA la încasare']);
    await expect(note.locator('.is-warn')).toHaveCount(1);
    await expect(page.locator('.toast-warning').filter({ hasText: 'CLIENT TEST SRL' })).toBeVisible();
    // același CIF scris altfel (fără RO): rămâne; alt CIF: dispare
    await page.fill('[name="customerVAT"]', '76543210');
    await expect(note).toBeVisible();
    await page.fill('[name="customerVAT"]', '12345674');
    await expect(note).toHaveCount(0);
  });

  test('furnizor radiat: „Radiată din …” (în locul lui Inactivă); firmă în regulă: niciun rând', async ({ page }) => {
    await lookup(page, 'supplier', '76543210', { ...BASE, inactiv: true, dataInactivare: '2020-01-01', dataRadiere: '2023-05-10' });
    await expect(page.locator('#supplierVAT-anaf .cif-note__line')).toHaveText(['Radiată din 10.05.2023 (ANAF)']);
    await lookup(page, 'supplier', '76543210', { ...BASE });
    await expect(page.locator('#supplierVAT-anaf')).toHaveCount(0);
    await expect(page.locator('.toast-success').filter({ hasText: 'CLIENT TEST SRL' }).first()).toBeVisible();
  });

  test('Factură Nouă: rândul nu rămâne de la factura dinainte', async ({ page }) => {
    await lookup(page, 'customer', '76543210', { ...BASE, tvaIncasare: true });
    await expect(page.locator('#customerVAT-anaf')).toHaveText('TVA la încasare');
    page.on('dialog', d => d.accept()); // „modificări nesalvate”
    await page.getByRole('button', { name: 'Factură Nouă' }).click();
    await expect(page.locator('[name="customerVAT"]')).toHaveValue('');
    await expect(page.locator('#customerVAT-anaf')).toHaveCount(0);
  });
});
