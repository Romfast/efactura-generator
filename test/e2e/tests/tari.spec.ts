import { test, expect } from '../helpers/test';
import { localOnly, openWithFixture, saveXml, xmlTexts } from '../helpers/app';

localOnly(test);

// 20.12.2026: lista Țară arăta doar codurile (DE, RO); acum numele în română + codul, ca la județe, ordonate după nume.
test('Țară: numele țării și codul, ordonate după nume; în XML rămâne codul', async ({ page }) => {
  await openWithFixture(page);
  for (const n of ['supplierCountry', 'customerCountry', 'deliveryCountry']) {
    const sel = page.locator(`[name="${n}"]`);
    await expect(sel.locator('option[value="RO"]')).toHaveText('România (RO)');
    await expect(sel.locator('option[value="DE"]')).toHaveText('Germania (DE)');
    const labels = (await sel.locator('option').allTextContents()).filter(Boolean);
    expect(labels, `${n}: ordonate după nume`).toEqual([...labels].sort((a, b) => a.localeCompare(b, 'ro')));
  }
  await expect(page.locator('[name="supplierCountry"]')).toHaveValue('RO');
  await page.locator('[name="customerCountry"]').selectOption({ label: 'Germania (DE)' });
  const { xml } = await saveXml(page);
  expect(await xmlTexts(page, xml, 'AccountingCustomerParty PostalAddress Country IdentificationCode')).toEqual(['DE']);
});
