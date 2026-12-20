import { test, expect } from '../helpers/test';
import { localOnly, openWithFixture } from '../helpers/app';

localOnly(test);

// 20.12.2026: la Verificare pe telefon, opționalele goale erau carduri întregi cu „–” și împingeau totalul sub ecran
test('telefon 412: la Verificare opționalele goale sunt cipuri pe un rând', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await openWithFixture(page);
  await page.locator('[data-m-goto="5"]').click();
  const boxes = [];
  for (const k of ['note', 'delivery', 'charges']) {
    const sec = page.locator(`[data-m-sec="${k}"]`);
    await expect(sec, k).toHaveClass(/d-chip/);
    const b = (await sec.boundingBox())!;
    expect(b.height, `${k}: cip, nu card`).toBeLessThan(60);
    boxes.push(b);
  }
  expect(boxes[1].y, 'Text adițional și Livrare pe același rând').toBe(boxes[0].y);
  // clic pe cip: secțiunea se deschide întreagă
  await page.locator('[data-m-sec="note"] > .section-title').click();
  await expect(page.locator('[name="invoiceNote"]')).toBeVisible();
  expect((await page.locator('[data-m-sec="note"]').boundingBox())!.width).toBeGreaterThan(300);
});
