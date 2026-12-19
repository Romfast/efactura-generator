import { test, expect } from '../helpers/test';
import { openApp, fx, loadXmlFile } from '../helpers/app';

// E7 (beta-71): instalabilă, merge fără internet. Macheta: https://claude.ai/artifact/QnekEoMFxxEHLJAFVkA4Wz
// (B: eticheta „Fără internet” în antet + butoanele ANAF estompate; B: „Versiune nouă” jos; „Instalează” doar în ☰).

const pngSize = (b: Buffer) => [b.readUInt32BE(16), b.readUInt32BE(20)];

test('manifestul: nume, pornire în pagina aplicației, fereastră proprie, iconițe 192 și 512', async ({ page, request }) => {
  await openApp(page);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const res = await request.get(href!);
  expect(res.ok()).toBe(true);
  expect(res.headers()['content-type']).toContain('manifest+json');
  const m = await res.json();
  expect(m).toMatchObject({ short_name: 'eFactura', start_url: './', scope: './', display: 'standalone' });
  for (const size of [192, 512]) {
    const icon = m.icons.find((i: any) => i.sizes === `${size}x${size}`);
    const img = await request.get(icon.src);
    expect(img.ok()).toBe(true);
    expect(pngSize(await img.body())).toEqual([size, size]);
  }
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0f172a');
});

test.describe('fără internet (cu sw.js)', () => {
  test.use({ serviceWorkers: 'allow' });

  test('după o deschidere: fără internet se deschide, încarcă un XML, generează XML, descarcă PDF și tipărește', async ({ page, context }) => {
    await page.route(/receiver\.php/, r => r.abort());
    // fără dialogul de tipărire (în headless „tipărește” instant și fereastra se închide singură)
    await context.addInitScript(() => { window.print = () => {}; });
    await openApp(page);
    await page.evaluate(() => (window as any).efacturaOfflineReady);
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => typeof (window as any).saveXML === 'function' && !!(window as any).addLineItem);
    await expect(page.locator('.offline-chip')).toBeVisible();
    await expect(page.locator('.offline-chip')).toHaveText('Fără internet');
    await loadXmlFile(page, fx('factura-baza.xml'));
    // Generează XML
    let dl = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Generează XML' }).click();
    expect((await dl).suggestedFilename()).toMatch(/\.xml$/i);
    // Descarcă PDF (jsPDF + fontul DejaVu se încarcă abia acum, din copie)
    await page.locator('#btnPrintMenu').click();
    dl = page.waitForEvent('download');
    await page.locator('#btnDownloadPDF').click();
    expect((await dl).suggestedFilename()).toMatch(/\.pdf$/i);
    // Tipărește compact: șablonul și ce încarcă el (QR, print-page.js), din copie
    await page.locator('#btnPrintMenu').click();
    await page.locator('[data-action="format"][data-format="compact"]').click();
    const pop = context.waitForEvent('page');
    await page.locator('[data-action="print"]').click();
    const w = await pop;
    await w.waitForLoadState();
    expect(w.url()).toContain('print-compact.html');
    await expect(w.locator('body')).toContainText('TST 0001');
    await w.close();
    // internetul revine: eticheta dispare
    await context.setOffline(false);
    await expect(page.locator('.offline-chip')).toBeHidden();
  });

  // beta-80: pornită din copie fără internet, „Caută” rămânea ascuns și după revenirea internetului
  test('pornită fără internet, apoi internetul revine: „Caută” apare fără reîncărcare', async ({ page, context }) => {
    let net = true;
    await context.route(/receiver\.php\?action=ping/, r => net ? r.fulfill({ json: { pong: true } }) : r.abort('internetdisconnected'));
    await openApp(page);
    await page.evaluate(() => (window as any).efacturaOfflineReady);
    net = false; await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => typeof (window as any).saveXML === 'function');
    await expect(page.locator('.offline-chip')).toBeVisible();
    await expect(page.locator('#btnLookupSupplierCif')).toBeHidden();
    net = true; await context.setOffline(false);
    await expect(page.locator('.offline-chip')).toBeHidden();
    await expect(page.locator('#btnLookupSupplierCif')).toBeVisible();
  });
});

test('internetul cade cu pagina deschisă: eticheta în antet, butoanele ANAF estompate, la apăsare mesaj și nicio cerere', async ({ page, context }) => {
  let anafCalls = 0;
  await page.route(/receiver\.php\?action=ping/, r => r.fulfill({ json: { pong: true } }));
  await page.route(/receiver\.php\?action=(validate|cif|pdf)/, r => { anafCalls++; return r.abort(); });
  await openApp(page);
  await loadXmlFile(page, fx('factura-baza.xml'));
  await expect(page.locator('#btnValidateAnaf')).toBeVisible();
  await expect(page.locator('.offline-chip')).toBeHidden();
  await context.setOffline(true);
  await expect(page.locator('.offline-chip')).toBeVisible();
  // eticheta stă în antet, pe rândul logo-ului
  const chip = (await page.locator('.offline-chip').boundingBox())!, head = (await page.locator('.container > .header').boundingBox())!;
  expect(chip.y).toBeGreaterThanOrEqual(head.y);
  expect(chip.y + chip.height).toBeLessThanOrEqual(head.y + head.height);
  expect(Number(await page.locator('#btnValidateAnaf').evaluate(e => getComputedStyle(e).opacity))).toBeLessThan(0.6);
  await page.locator('#btnValidateAnaf').click();
  await expect(page.locator('.toast').last()).toContainText('Fără internet');
  await expect(page.locator('.toast').last()).toContainText('revin când apare conexiunea');
  await page.locator('#btnLookupSupplierCif').click();
  expect(anafCalls).toBe(0);
  await context.setOffline(false);
  await expect(page.locator('.offline-chip')).toBeHidden();
});

// beta-80: verificarea receiver.php se făcea o singură dată, la pornire; deschisă fără internet, aplicația rămânea fără ANAF
test('deschisă fără internet: când revine internetul apar „Caută” și butoanele ANAF, fără reîncărcare', async ({ page, context }) => {
  let up = false;
  await context.route(/receiver\.php\?action=ping/, r => up ? r.fulfill({ json: { pong: true } }) : r.abort());
  await openApp(page);
  await loadXmlFile(page, fx('factura-baza.xml'));
  await expect(page.locator('#btnLookupSupplierCif')).toBeHidden();
  await context.setOffline(true);
  up = true;
  await context.setOffline(false);
  await expect(page.locator('#btnLookupSupplierCif')).toBeVisible();
  await expect(page.locator('#btnValidateAnaf')).toBeVisible();
});

test('rețeaua revine abia după pornire (ping picat, fără eveniment online): se reîncearcă', async ({ page, context }) => {
  let pings = 0;
  await context.route(/receiver\.php\?action=ping/, r => ++pings > 1 ? r.fulfill({ json: { pong: true } }) : r.abort());
  await page.clock.install();
  await openApp(page);
  await expect(page.locator('#btnLookupSupplierCif')).toBeHidden();
  await page.clock.runFor(6000);
  await expect(page.locator('#btnLookupSupplierCif')).toBeVisible();
});

test('versiune nouă pe server: „Versiune nouă · Reîncarcă” jos, rămâne; Reîncarcă reîncarcă pagina', async ({ page }) => {
  await openApp(page);
  await page.route(u => new URL(u).pathname === '/', async r => {
    if (r.request().resourceType() !== 'fetch') return r.continue();
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replace(/id="app-version">[^<]*/, 'id="app-version">v9.9-beta-999') });
  });
  await page.evaluate(() => (window as any).efacturaCheckVersion());
  const t = page.locator('.toast', { hasText: 'Versiune nouă' });
  await expect(t).toBeVisible();
  await expect(t).toContainText('Facturile rămân salvate');
  await page.waitForTimeout(7000); // un mesaj obișnuit ar fi dispărut după 6 s
  await expect(t).toBeVisible();
  await Promise.all([page.waitForEvent('load'), t.getByRole('button', { name: 'Reîncarcă' }).click()]);
});

test('aceeași versiune pe server: niciun anunț', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => (window as any).efacturaCheckVersion());
  await page.waitForTimeout(500);
  await expect(page.locator('.toast', { hasText: 'Versiune nouă' })).toHaveCount(0);
});

test('„Instalează aplicația” apare în ☰ doar când browserul permite; deschide instalarea browserului', async ({ page }) => {
  await openApp(page);
  await page.locator('#btnAppMenu').click();
  await expect(page.locator('#app-menu-install')).toBeHidden();
  await page.locator('#btnAppMenu').click();
  await page.evaluate(() => {
    const e: any = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => { (window as any).__prompted = true; return Promise.resolve(); };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    dispatchEvent(e);
  });
  await page.locator('#btnAppMenu').click();
  const item = page.locator('#app-menu-install');
  await expect(item).toBeVisible();
  await expect(item).toContainText('Instalează aplicația');
  await expect(item).toContainText('merge și fără internet');
  await item.click();
  expect(await page.evaluate(() => (window as any).__prompted)).toBe(true);
  await page.locator('#btnAppMenu').click();
  await expect(item).toBeHidden();
});

test.describe('iPhone (Safari nu are buton de instalare)', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  });
  test('„Instalează aplicația” arată pașii din Safari', async ({ page }) => {
    await openApp(page);
    await page.locator('#btnAppMenu').tap();
    await page.locator('#app-menu-install').tap();
    await expect(page.locator('.toast').last()).toContainText('Partajare → Adaugă pe ecranul principal');
  });
});
