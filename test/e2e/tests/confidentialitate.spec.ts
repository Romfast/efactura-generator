import { test, expect } from '../helpers/test';
import { localOnly, openApp } from '../helpers/app';
import { mockReceiver } from '../helpers/ui';

localOnly(test);

// Subsolul „Date și confidențialitate” (decis 17.12.2026, docs/analiza-server-spv.md)
test.describe('Date si confidentialitate (subsol)', () => {
  test('cu receiver.php: adresa reala a serverului pe randurile Caută / ANAF / erori', async ({ page }) => {
    await mockReceiver(page);
    await openApp(page);
    const btn = page.getByRole('button', { name: 'Date și confidențialitate' });
    const panel = page.locator('#privacyPanel');
    await expect(panel).toBeHidden();
    await btn.click();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(panel).toBeVisible();
    const host = new URL(page.url()).host;
    for (const row of ['Caută (CIF)', 'Validare ANAF, PDF ANAF', 'Erori din pagină'])
      await expect(panel.getByRole('row', { name: new RegExp(row.replace(/[()]/g, '\\$&')) })).toContainText(`${host}/receiver.php`);
    const shown = await panel.innerText(); // doar ce se vede
    expect(shown).toContain('Se salvează doar în acest browser.');
    expect(shown).toContain('Altceva nu se trimite nicăieri.');
    expect(shown).not.toContain('Indisponibile aici');
    await btn.click();
    await expect(panel).toBeHidden();
  });

  test('fara receiver.php (GitHub Pages): un singur rand „Indisponibile aici”, nimic nu se trimite', async ({ page }) => {
    await page.route(/receiver\.php/, r => r.fulfill({ status: 404, body: '' }));
    await openApp(page);
    await page.getByRole('button', { name: 'Date și confidențialitate' }).click();
    const panel = page.locator('#privacyPanel');
    await expect(panel.getByText('Indisponibile aici')).toBeVisible();
    const shown = await panel.innerText(); // doar ce se vede
    expect(shown).toContain('Nu se trimite nimic nicăieri.');
    expect(shown).not.toContain('Erori din pagină');
    expect(shown).not.toContain('Altceva');
    expect(shown).not.toContain('Nu se rețin date');
  });
});
