import { test, expect } from '../helpers/test';
import type { Page } from '@playwright/test';
import { localOnly, openApp, fx, loadXmlFile } from '../helpers/ui';
import { dbDump } from '../helpers/appdb';

localOnly(test);

// 19.12.2026 (beta-92): o factură deja salvată în listă se rescrie singură la 1 s după ultima modificare,
// inclusiv după „Folosește profil” (înainte: câmpurile completate prin cod nu porneau „Salvează”, factura rămânea veche).
// Excepții: număr schimbat (factură nouă), factură „Trimisă ANAF” (rămâne Salvează cu confirmare).

const field = (page: Page, n: string) => page.locator(`[name="${n}"]`);
const saveBtn = (page: Page) => page.locator('#btnSave');
const stored = async (page: Page) => (await dbDump(page)).invoices || [];

async function savedFixture(page: Page) {
  await openApp(page);
  await loadXmlFile(page, fx('factura-baza.xml'));
  await saveBtn(page).click();
  await expect(saveBtn(page)).toHaveClass(/is-saved/);
}

test('Folosește profil pe o factură salvată: se salvează singură, cu furnizorul din profil', async ({ page }) => {
  await savedFixture(page);
  // profilul: același furnizor cu alt nume (câmpul pus la loc fără evenimente: factura rămâne „Salvată”)
  const old = await field(page, 'supplierName').inputValue();
  await field(page, 'supplierName').evaluate((e: HTMLInputElement) => { e.value = 'PROFIL NOU SRL'; });
  await page.locator('#btnSaveProfile').click();
  await field(page, 'supplierName').evaluate((e: HTMLInputElement, v) => { e.value = v; }, old);
  await expect(saveBtn(page)).toHaveClass(/is-saved/);
  await page.locator('#btnUseProfile').click();
  await expect(field(page, 'supplierName')).toHaveValue('PROFIL NOU SRL');
  await expect(saveBtn(page)).toHaveClass(/is-saved/, { timeout: 5000 });
  await expect.poll(async () => (await stored(page))[0]?.xml ?? '').toContain('PROFIL NOU SRL');
  expect(await stored(page)).toHaveLength(1);
});

test('tastare pe o factură salvată: se salvează singură; număr schimbat: nu', async ({ page }) => {
  await savedFixture(page);
  await field(page, 'customerName').fill('CLIENT SCHIMBAT SRL');
  await expect(saveBtn(page)).toHaveText('Salvează');
  await expect(saveBtn(page)).toHaveClass(/is-saved/, { timeout: 5000 });
  expect((await stored(page))[0].xml).toContain('CLIENT SCHIMBAT SRL');
  await field(page, 'invoiceNumber').fill('TST 0099');
  await page.waitForTimeout(1600);
  await expect(saveBtn(page)).toHaveText('Salvează');
  expect((await stored(page)).map((i: any) => i.number)).toEqual(['TST 0001']);
});

test('factură „Trimisă ANAF”: nu se rescrie singură, fără întrebare', async ({ page }) => {
  await savedFixture(page);
  await page.locator('.app-tile[data-tile="spv"]').click();
  await expect(page.locator('.app-tile[data-tile="spv"]')).toContainText('Trimisă');
  let dialogs = 0;
  page.on('dialog', d => { dialogs++; d.dismiss(); });
  await field(page, 'customerName').fill('NU SE SALVEAZA SRL');
  await page.waitForTimeout(1600);
  await expect(saveBtn(page)).toHaveText('Salvează');
  expect(dialogs).toBe(0);
  expect((await stored(page))[0].xml).not.toContain('NU SE SALVEAZA SRL');
});

test('breadcrumb: numărul din formular și la o factură deschisă din fișier, nesalvată', async ({ page }) => {
  await openApp(page);
  await loadXmlFile(page, fx('factura-baza.xml'));
  await expect(page.locator('#app-crumb [aria-current="page"]')).toHaveText('TST 0001');
});

for (const vp of [{ width: 1280, height: 800 }, { width: 412, height: 915 }]) {
  test(`profil furnizor: unelte cu iconiță deasupra textului (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await openApp(page);
    await loadXmlFile(page, fx('factura-baza.xml'));
    await page.evaluate(() => localStorage.setItem('efactura.profil.v1', JSON.stringify({ supplierName: 'X' })));
    await page.reload();
    await loadXmlFile(page, fx('factura-baza.xml'));
    if (vp.width < 721) await page.locator('[data-m-goto="2"]').click();
    for (const name of ['Salvează profil', 'Folosește profil', 'Șterge profil']) {
      const b = page.getByRole('button', { name, exact: true });
      await expect(b).toBeVisible();
      const ic = (await b.locator('svg').boundingBox())!;
      const tx = (await b.locator('span').boundingBox())!;
      expect(ic.y + ic.height, `${name}: iconița deasupra textului`).toBeLessThanOrEqual(tx.y + 1);
      const bb = (await b.boundingBox())!;
      expect(bb.x + bb.width).toBeLessThanOrEqual(vp.width);
      expect(bb.height).toBeGreaterThanOrEqual(vp.width < 721 ? 44 : 32);
    }
  });
}
