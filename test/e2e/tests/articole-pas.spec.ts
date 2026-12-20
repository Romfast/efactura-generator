import { test, expect } from '../helpers/test';
import { localOnly, openWithFixture, reveal } from '../helpers/app';

localOnly(test);

const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

// 20.12.2026: la articole, Cantitate / Preț / Discount: textul se selectează la focus; ▲▼ și ↑↓ (pas 1, Shift = 10)
for (const vp of [{ width: 1280, height: 800 }, { width: 412, height: 915 }]) {
  test(`articole: selectare la focus, ▲▼ și ↑↓ (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await openWithFixture(page);
    const line = page.locator('#lineItems .line-item').first();
    const qty = line.locator('[name^="quantity"]'), price = line.locator('[name^="price"]'), disc = line.locator('[name^="lineDiscount"]');
    const phone = vp.width < 721;
    if (phone) {
      await page.locator('[data-m-goto="4"]').click();
      await page.locator('#lineItems .line-item > .m-line-head').first().click();
    } else await reveal(qty);

    // clic în câmp: tot textul e selectat, tastarea îl înlocuiește
    await qty.click();
    expect(await qty.evaluate((e: HTMLInputElement) => [e.selectionStart, e.selectionEnd, e.value.length]))
      .toEqual(await qty.evaluate((e: HTMLInputElement) => [0, e.value.length, e.value.length]));

    const total = async () => num(await page.locator('#total').innerText());
    const q0 = num(await qty.inputValue()), t0 = await total();
    const wrap = (n: string) => line.locator(`.num-wrap:has([name^="${n}"])`);
    await wrap('quantity').getByRole('button', { name: 'Crește cu 1' }).click();
    await expect.poll(async () => num(await qty.inputValue())).toBe(q0 + 1);
    await expect.poll(total, 'totalul urmează cantitatea').toBeGreaterThan(t0);
    await wrap('quantity').getByRole('button', { name: 'Scade cu 1' }).click();
    await expect.poll(async () => num(await qty.inputValue())).toBe(q0);
    await expect.poll(total).toBe(t0);

    // tastele ↑↓ pe preț; Shift = 10; nu scade sub 0
    await price.focus();
    const p0 = num(await price.inputValue());
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => num(await price.inputValue())).toBe(p0 + 1);
    await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(async () => num(await price.inputValue())).toBe(Math.max(0, p0 - 9));

    await reveal(disc);
    await disc.focus();
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => num(await disc.inputValue()), 'discountul nu scade sub 0').toBe(0);
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => num(await disc.inputValue())).toBe(1);
  });
}

// 20.12.2026: pe telefon Preț și TVA stau pe același rând (și cu Discount deschis)
for (const width of [412, 390]) {
  test(`telefon ${width}: Preț și TVA pe același rând`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openWithFixture(page);
    await page.locator('[data-m-goto="4"]').click();
    const line = page.locator('#lineItems .line-item').first();
    await line.locator('> .m-line-head').click();
    const row = async () => {
      const p = (await line.locator('[name^="price"]').boundingBox())!, v = (await line.locator('.vat-combo').boundingBox())!;
      return { same: Math.abs(p.y - v.y) < 2, gap: v.x - (p.x + p.width) };
    };
    let r = await row();
    expect(r.same, 'Preț și TVA pe același rând').toBe(true);
    expect(r.gap, 'nu se suprapun').toBeGreaterThan(0);
    await reveal(line.locator('[name^="lineDiscount"]'));
    r = await row();
    expect(r.same, 'și cu Discount deschis').toBe(true);
  });
}
