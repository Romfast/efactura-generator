import { test, expect } from '../helpers/test';
import { localOnly, openWithFixture } from '../helpers/app';

localOnly(test);

// 20.12.2026: la totaluri se vede doar „Total TVA”; defalcarea (titlu, cote, butoane) apare doar la extindere
for (const vp of [{ width: 1280, height: 800 }, { width: 412, height: 915 }]) {
  test(`Total TVA fără defalcare; clic pe „Total TVA” o extinde și o restrânge (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await openWithFixture(page);
    if (vp.width < 721) await page.locator('[data-m-goto="5"]').click();
    const vb = page.locator('#vatBreakdown');
    await expect(vb.locator('#vat')).toBeVisible();
    const seen = await vb.evaluate(e => (e as HTMLElement).innerText);
    expect(seen, 'doar Total TVA').not.toMatch(/defalcare|21\s*%|11\s*%/i);
    const toggle = vb.getByRole('button', { name: /Total TVA/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(page.locator('#vatBreakdownRows .vat-row').first()).toBeVisible();
    await expect(vb.locator('> h3')).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await toggle.click();
    await expect(page.locator('#vatBreakdownRows')).toBeHidden();
  });
}
