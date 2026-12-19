import { test, expect } from '../helpers/test';
import type { Page } from '@playwright/test';
import * as fs from 'fs';
import { localOnly, openApp, fx, loadXmlFile, setField, saveXml } from '../helpers/ui';

localOnly(test);

// beta-84 (A15): XML ▾ → Diferențe XML: fișierul încărcat față de XML-ul generat acum, rând cu rând.

const dialog = (page: Page) => page.locator('#modal-xmldiff');
async function openDiff(page: Page) {
  await page.locator('#btnXml').click();
  await page.locator('#xmlMenu').getByRole('menuitem', { name: /Diferențe XML/ }).click();
  await expect(dialog(page)).toBeVisible();
}

test('fără fișier încărcat nu există ▾; XML rămâne un clic (descarcă)', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('#btnXml')).toBeHidden();
  await page.evaluate(() => (window as any).generateNewInvoice());
  await expect(page.locator('#btnXml')).toBeHidden();
});

test('factura încărcată, neschimbată: XML ▾ are două intrări; Diferențe = doar ce rescrie aplicația', async ({ page }) => {
  await openApp(page);
  await loadXmlFile(page, fx('factura-baza.xml'));
  await expect(page.locator('#btnXml')).toBeVisible();
  await page.locator('#btnXml').click();
  await expect(page.locator('#xmlMenu').getByRole('menuitem')).toHaveText([/Generează XML/, /Diferențe XML.*factura-baza\.xml/]);
  await page.keyboard.press('Escape');
  // „Generează XML” (un clic) descarcă și acum, cu fișier încărcat
  const { xml } = await saveXml(page);
  await openDiff(page);
  // ce s-ar genera = ce s-a descărcat: diff-ul e între fișier și exact acest text
  const shown = await dialog(page).locator('.dx-l.add > span:nth-child(4)').allTextContents();
  for (const l of shown) expect(xml).toContain(l);
  await expect(dialog(page).locator('.dx-head')).toContainText('factura-baza.xml → XML-ul de acum (TST 0001)');
});

test('scadența și cantitatea schimbate: blocuri cu − / +, partea schimbată îngroșată; Alături; Tot fișierul; Descarcă diff', async ({ page }) => {
  await openApp(page);
  await loadXmlFile(page, fx('factura-baza.xml'));
  await openDiff(page);
  const before = await dialog(page).locator('.dx-l.del').count();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  await setField(page, 'dueDate', '30.04.2026');
  await setField(page, 'quantity0', '3');
  await openDiff(page);
  const d = dialog(page);
  await expect(d.locator('.dx-hunk', { hasText: 'Data scadenței' })).toHaveCount(1);
  await expect(d.locator('.dx-l.del', { hasText: '<cbc:DueDate>2026-04-09' }).locator('b')).toHaveText('09');
  await expect(d.locator('.dx-l.add', { hasText: '<cbc:DueDate>2026-04-30' }).locator('b')).toHaveText('30');
  await expect(d.locator('.dx-hunk', { hasText: /Articolul 1/ })).not.toHaveCount(0);
  await expect(d.locator('.dx-l.add', { hasText: '<cbc:InvoicedQuantity unitCode="H87">3.000' })).toHaveCount(1);
  expect(await d.locator('.dx-l.del').count()).toBeGreaterThan(before);

  await d.getByRole('button', { name: 'Alături' }).click();
  await expect(d.locator('.dx-sbs .col')).toHaveCount(2);
  await expect(d.locator('.dx-sbs .col').first().locator('.dx-l.del', { hasText: '2026-04-09' })).toHaveCount(1);
  await expect(d.locator('.dx-sbs .col').last().locator('.dx-l.add', { hasText: '2026-04-30' })).toHaveCount(1);
  await d.getByRole('button', { name: 'Unul sub altul' }).click();

  const short = await d.locator('.dx-l').count();
  await d.getByLabel('Tot fișierul').check();
  expect(await d.locator('.dx-l').count()).toBeGreaterThan(short + 20);

  const dl = page.waitForEvent('download');
  await d.getByRole('button', { name: 'Descarcă diff' }).click();
  const f = await dl;
  expect(f.suggestedFilename()).toBe('factura-baza.diff');
  const text = fs.readFileSync((await f.path())!, 'utf8');
  expect(text).toContain('--- factura-baza.xml');
  expect(text).toContain('-  <cbc:DueDate>2026-04-09</cbc:DueDate>');
  expect(text).toContain('+  <cbc:DueDate>2026-04-30</cbc:DueDate>');

  await d.getByRole('button', { name: 'Închide' }).click();
  await expect(dialog(page)).toHaveCount(0);
});

test('altă factură în editor (Factură Nouă): ▾ dispare', async ({ page }) => {
  await openApp(page);
  await loadXmlFile(page, fx('factura-baza.xml'));
  await expect(page.locator('#btnXml')).toBeVisible();
  page.on('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Factură Nouă' }).click();
  await expect(page.locator('#btnXml')).toBeHidden();
});

test('mai multe fișiere (bara laterală): diferențele sunt față de fișierul activ, cum a venit, și după comutare', async ({ page }) => {
  await openApp(page);
  await page.locator('#fileInput').setInputFiles([fx('factura-baza.xml'), fx('factura-baza-b.xml')]);
  await expect(page.locator('#xml-sidebar .xml-sidebar-item')).toHaveCount(2);
  await setField(page, 'dueDate', '30.04.2026');
  await page.locator('#xml-sidebar .xml-sidebar-item').nth(1).click();
  await openDiff(page);
  await expect(dialog(page).locator('.dx-head')).toContainText('factura-baza-b.xml');
  await expect(dialog(page).locator('.dx-l', { hasText: '2026-04-30' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.locator('#xml-sidebar .xml-sidebar-item').nth(0).click();
  await openDiff(page);
  await expect(dialog(page).locator('.dx-head')).toContainText('factura-baza.xml →');
  await expect(dialog(page).locator('.dx-l.del', { hasText: '2026-04-09' })).toHaveCount(1);
  await expect(dialog(page).locator('.dx-l.add', { hasText: '2026-04-30' })).toHaveCount(1);
});

test.describe('pe telefon', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  test('XML din bara de jos: fără fișier descarcă; cu fișier încărcat deschide XML ▾ (Generează / Diferențe), Diferențe doar unul sub altul', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => (window as any).generateNewInvoice());
    await loadXmlFile(page, fx('factura-baza.xml'));
    await page.evaluate(() => { const el = document.querySelector('[name="dueDate"]') as HTMLInputElement; el.value = '30.04.2026'; el.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.keyboard.press('Escape');
    await page.locator('.m-bar-save').click();
    await expect(page.locator('#xmlMenu')).toBeVisible();
    await page.locator('#xmlMenu').getByRole('menuitem', { name: /Diferențe XML/ }).click();
    const d = dialog(page);
    await expect(d).toBeVisible();
    await expect(d.getByRole('button', { name: 'Alături' })).toBeHidden();
    await expect(d.locator('.dx-l.add', { hasText: '2026-04-30' })).toHaveCount(1);
    await d.getByRole('button', { name: 'Închide' }).click();
    const dl = page.waitForEvent('download');
    await page.locator('.m-bar-save').click();
    await page.locator('#xmlMenu').getByRole('menuitem', { name: /Generează XML/ }).click();
    expect(fs.readFileSync((await (await dl).path())!, 'utf8')).toContain('2026-04-30');
  });;
});
