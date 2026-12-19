import { test, expect } from '../helpers/test';
import { localOnly, openApp } from '../helpers/ui';

localOnly(test);

// Subsolul: logo Romfast, versiune, „Date și confidențialitate”, „Aplicații online” pe un singur rând, în ordinea asta,
// pe desktop și pe telefon (412 = telefonul lui Marius, 390).
for (const vp of [{ width: 1280, height: 800 }, { width: 412, height: 915 }, { width: 390, height: 844 }]) {
  test(`subsol pe un rând, în ordine (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await openApp(page);
    const items = [
      page.locator('.app-footer .footer-logo-link'),
      page.locator('.app-footer #app-version'),
      page.locator('.app-footer .footer-privacy-btn'),
      page.locator('.app-footer a', { hasText: 'Aplicații online' }),
    ];
    const boxes = [];
    for (const it of items) {
      await it.scrollIntoViewIfNeeded();
      const b = await it.boundingBox();
      expect(b).not.toBeNull();
      boxes.push(b!);
    }
    const mid = (b: { y: number; height: number }) => b.y + b.height / 2;
    for (let i = 1; i < boxes.length; i++) {
      expect(Math.abs(mid(boxes[i]) - mid(boxes[0])), `element ${i} pe alt rând`).toBeLessThan(6);
      expect(boxes[i].x, `element ${i} nu e după ${i - 1}`).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width);
    }
    // nimic nu iese din ecran și niciun text nu se rupe pe două rânduri
    expect(boxes[3].x + boxes[3].width).toBeLessThanOrEqual(vp.width);
    expect(boxes[0].x).toBeGreaterThanOrEqual(0);
    // rândul pornește din stânga (beta-90), aliniat cu formularul, nu centrat
    const form = (await page.locator('.container').boundingBox())!;
    expect(boxes[0].x - form.x, 'logo-ul nu e în stânga').toBeLessThan(40);
    for (const b of boxes.slice(1)) expect(b.height).toBeLessThan(24);
  });
}
