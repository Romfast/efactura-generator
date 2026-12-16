import { test, expect } from '../helpers/test';
import { RECEIVER_URL } from '../helpers/env';
import { spawn } from 'node:child_process';
import path from 'node:path';

test.describe('receiver.php', () => {
  test('ping returns pong', async ({ request }, testInfo) => {
    if (testInfo.project.name === 'prod-romfast') {
      test.skip();
      return;
    }
    const r = await request.get(`${RECEIVER_URL}/receiver.php?action=ping`, { timeout: 10000 });
    expect(r.status()).toBe(200);
    expect(await r.json()).toMatchObject({ pong: true });
  });

  test('cif lookup', async ({ request }, testInfo) => {
    if (testInfo.project.name === 'local' && !process.env.RUN_ANAF_LIVE) {
      test.skip(true, 'apeleaza ANAF real; porneste cu RUN_ANAF_LIVE=1');
      return;
    }
    if (testInfo.project.name === 'prod-romfast') {
      test.skip();
      return;
    }
    const r = await request.get(`${RECEIVER_URL}/receiver.php?action=cif&cif=1879855`, { timeout: 10000 });
    expect(r.status()).toBe(200);
  });

  test('POST fără X-Api-Key returnează 401 sau 403', async ({ request }, testInfo) => {
    if (testInfo.project.name === 'prod-romfast') {
      test.skip();
      return;
    }
    const r = await request.post(`${RECEIVER_URL}/receiver.php`, {
      data: '<dummy/>',
      headers: { 'Content-Type': 'application/xml' },
      timeout: 10000,
    });
    // local: IP whitelist permite 127.0.0.1 → check X-Api-Key → 401
    // prod-roa: IP gate fails first → 403
    expect([401, 403]).toContain(r.status());
  });

  /** Porneste un php -S separat pe receiver.php, cu variabile de mediu proprii. */
  async function withReceiver(env: Record<string, string>, port: number, fn: (base: string) => Promise<void>, request: any) {
    const php = spawn('php', ['-S', `127.0.0.1:${port}`], {
      cwd: path.resolve(__dirname, '../../..'),
      env: { ...process.env, ...env },
      stdio: 'ignore',
    });
    try {
      const base = `http://127.0.0.1:${port}/receiver.php`;
      await expect.poll(async () => (await request.get(`${base}?action=ping`).catch(() => null))?.status(), { timeout: 10000 }).toBe(200);
      await fn(base);
    } finally {
      php.kill();
    }
  }

  // In spatele unui reverse proxy REMOTE_ADDR e IP-ul proxy-ului, nu e in allowed_ips.
  // Cautarea CIF (date publice ANAF) trebuie sa treaca totusi; restul ramane blocat.
  test('cif trece si cand IP-ul nu e in allowed_ips (reverse proxy)', async ({ request }, testInfo) => {
    test.skip(testInfo.project.name !== 'local', 'porneste un php -S local');
    await withReceiver({ ANAF_ALLOWED_IPS: '10.9.9.9' }, 8930 + testInfo.workerIndex, async (base) => {
      // cif=0 e respins de validare (400) inainte de orice apel ANAF: fara retea
      expect((await request.get(`${base}?action=cif&cif=0`)).status()).toBe(400);
      expect((await request.post(base, { data: '<dummy/>' })).status()).toBe(403);
    }, request);
  });

  // config.json nu mai e in repo; fara cheie (sau cu cheia publica din config.example.json)
  // ANAF merge, iar upload-ul XML e refuzat (inainte: 500 pe tot receiver-ul / cheia publica primita).
  for (const [name, key] of [['fara api_key', ''], ['cu cheia publica 1234567890.', '1234567890.']] as const) {
    test(`receiver ${name}: ping si cif merg, upload-ul e refuzat cu 503`, async ({ request }, testInfo) => {
      test.skip(testInfo.project.name !== 'local', 'porneste un php -S local');
      await withReceiver({ ANAF_API_KEY: key, ANAF_ALLOWED_IPS: '*' }, 8950 + testInfo.workerIndex + (key ? 20 : 0), async (base) => {
        expect((await request.get(`${base}?action=cif&cif=0`)).status()).toBe(400);
        const r = await request.post(base, { data: '<dummy/>', headers: { 'Content-Type': 'application/xml', 'X-Api-Key': '1234567890.' } });
        expect(r.status()).toBe(503);
      }, request);
    });
  }
});
