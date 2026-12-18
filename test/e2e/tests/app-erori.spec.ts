import { test, expect } from '../helpers/test';

// Erorile JavaScript ale utilizatorilor ajung în error_log pe server (receiver.php?action=log):
// doar ale paginii, fiecare o dată, cel mult 5 pe deschidere; fără receiver.php (GitHub Pages) nimic.
async function open(page: any, receiver: boolean) {
  const sent: any[] = [];
  await page.route(/receiver\.php\?action=ping/, (r: any) => receiver ? r.fulfill({ json: { pong: true } }) : r.fulfill({ status: 404, body: '' }));
  await page.route(/receiver\.php\?action=log/, (r: any) => { sent.push(JSON.parse(r.request().postData() || '{}')); r.fulfill({ status: 204, body: '' }); });
  page.on('pageerror', () => { /* așteptate */ });
  // un „fișier” al aplicației (aceeași origine, permis de CSP) cu codul din ?c=
  await page.route(/\/test-eroare\.js\?/, (r: any) => r.fulfill({ contentType: 'text/javascript', body: new URL(r.request().url()).searchParams.get('c') }));
  await page.goto('/');
  await expect(page.locator('#app-version')).not.toBeEmpty();
  return sent;
}
// script al paginii (aceeași origine); evaluate nu are sursă și ar fi ignorat, inline îl oprește CSP
let n = 0;
const throwInPage = (page: any, code: string, id = ++n) => page.addScriptTag({ url: `/test-eroare.js?n=${id}&c=${encodeURIComponent(code)}` });

test.describe('erorile din pagină → error_log', () => {
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'local', 'rută mock'); });

  test('o eroare și o promisiune respinsă ajung la server, cu versiunea; aceeași eroare o singură dată; cel mult 5', async ({ page }) => {
    const sent = await open(page, true);
    await expect(page.locator('#btnLookupCustomerCif')).toBeVisible(); // receiver.php găsit
    await throwInPage(page, `setTimeout(() => { throw new Error('test-eroare-1'); })`, 100);
    await throwInPage(page, `Promise.reject(new Error('test-respinsa'))`);
    await expect.poll(() => sent.length).toBe(2);
    const v = (await page.locator('#app-version').textContent()).trim();
    expect(sent[0]).toMatchObject({ msg: expect.stringContaining('test-eroare-1'), v, line: expect.any(Number) });
    expect(sent[0].src).toMatch(/^\/test-eroare\.js\?/);
    expect(sent[1]).toMatchObject({ msg: 'test-respinsa', v });
    expect(sent[1].stack).toContain('test-respinsa');

    await throwInPage(page, `setTimeout(() => { throw new Error('test-eroare-1'); })`, 100); // aceeași, din același fișier
    for (let i = 2; i <= 6; i++) await throwInPage(page, `setTimeout(() => { throw new Error('test-eroare-${i}'); })`);
    await page.waitForTimeout(500);
    expect(sent.map(e => e.msg)).toEqual([
      expect.stringContaining('test-eroare-1'), 'test-respinsa',
      expect.stringContaining('test-eroare-2'), expect.stringContaining('test-eroare-3'), expect.stringContaining('test-eroare-4'),
    ]);
  });

  test('erori din alte surse (extensii, alte site-uri) nu se trimit, cea din pagină da', async ({ page }) => {
    const sent = await open(page, true);
    await expect(page.locator('#btnLookupCustomerCif')).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'din extensie', filename: 'chrome-extension://abc/x.js', lineno: 1 })));
    await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.', filename: '' })));
    await throwInPage(page, `setTimeout(() => { throw new Error('test-din-pagina'); })`);
    await expect.poll(() => sent.map(e => e.msg)).toEqual([expect.stringContaining('test-din-pagina')]);
  });

  test('fără receiver.php (ca pe GitHub Pages) nu se trimite nimic', async ({ page }) => {
    const sent = await open(page, false);
    await throwInPage(page, `setTimeout(() => { throw new Error('test-fara-server'); })`);
    await page.waitForTimeout(1000);
    expect(sent).toEqual([]);
  });
});
