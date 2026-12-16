import { test, expect } from '../helpers/test';
import type { Page } from '@playwright/test';
import { localOnly, openWithFixture, saveXml } from '../helpers/app';

localOnly(test);

// Bug: inchiderea/reincarcarea paginii (pe telefon un gest „inapoi”) pierdea factura completata fara nicio intrebare.
/** Inchide pagina ca un utilizator si spune daca browserul a cerut confirmare (beforeunload). */
async function asksOnClose(page: Page): Promise<boolean> {
  let asked = false;
  page.on('dialog', async (d) => { if (d.type() === 'beforeunload') asked = true; await d.dismiss(); });
  await page.close({ runBeforeUnload: true });
  await Promise.race([page.waitForEvent('close').catch(() => {}), new Promise(r => setTimeout(r, 1000))]);
  return asked;
}

test.describe('modificari nesalvate: confirmare la inchiderea paginii', () => {
  test('factura doar deschisa: inchiderea nu cere confirmare', async ({ page }) => {
    await openWithFixture(page);
    expect(await asksOnClose(page)).toBe(false);
  });

  test('dupa o tastare in formular: inchiderea cere confirmare', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('[name="customerName"]').fill('CLIENT MODIFICAT SRL');
    expect(await asksOnClose(page)).toBe(true);
  });

  test('dupa Salveaza XML: inchiderea nu mai cere confirmare', async ({ page }) => {
    await openWithFixture(page);
    await page.locator('[name="customerName"]').fill('CLIENT MODIFICAT SRL');
    await saveXml(page);
    expect(await asksOnClose(page)).toBe(false);
  });
});
