import { test, expect } from '../helpers/test';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import path from 'node:path';

// receiver.php?action=bnr (docs/plan-curs-bnr.md): ultimul curs BNR publicat ÎNAINTE de data facturii.
// php -S pe o copie a receiver.php (temp/bnr/ al repo-ului rămâne neatins); sursa BNR = fișierele din
// fixtures/bnr/, copiate într-un folder al testului (ANAF_BNR_URL), ca să se poată șterge pentru cache.
const ROOT = path.resolve(__dirname, '../../..');
const BNR_FIX = path.join(__dirname, '../fixtures/bnr');

async function withBnr(port: number, request: any, fn: (get: (q: string) => Promise<any>, src: string, dir: string) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receiver-bnr-'));
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'bnr-src-'));
  // .bnr în fixtures/ (nu .xml: round-trip-ul ANAF ia toate .xml-urile de acolo drept facturi)
  for (const f of fs.readdirSync(BNR_FIX)) fs.copyFileSync(path.join(BNR_FIX, f), path.join(src, f.replace(/\.bnr$/, '.xml')));
  fs.copyFileSync(path.join(ROOT, 'receiver.php'), path.join(dir, 'receiver.php'));
  const php = spawn('php', ['-S', `127.0.0.1:${port}`], {
    cwd: dir, env: { ...process.env, ANAF_ALLOWED_IPS: '*', ANAF_BNR_URL: `file://${src}/nbrfxrates{an}.xml` }, stdio: 'ignore',
  });
  try {
    const base = `http://127.0.0.1:${port}/receiver.php`;
    await expect.poll(async () => (await request.get(`${base}?action=ping`).catch(() => null))?.status(), { timeout: 10000 }).toBe(200);
    const get = async (q: string) => { const r = await request.get(`${base}?action=bnr&${q}`); return { status: r.status(), json: await r.json() }; };
    await fn(get, src, dir);
  } finally {
    php.kill();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(src, { recursive: true, force: true });
  }
}

test.describe('receiver.php: curs BNR', () => {
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'local', 'pornește un php -S local'); });

  test('ultimul curs înainte de dată; luni → vineri; ianuarie → anul dinainte; HUF pe unitate', async ({ request }, ti) => {
    await withBnr(9110 + ti.workerIndex, request, async (get) => {
      expect(await get('data=2026-03-10&moneda=EUR')).toEqual({ status: 200, json: { moneda: 'EUR', curs: '4.9775', data: '2026-03-09' } });
      // cursul din ziua facturii nu se folosește
      expect((await get('data=2026-03-09&moneda=EUR')).json).toEqual({ moneda: 'EUR', curs: '5.0941', data: '2026-03-06' });
      // luni 16.03.2026 → vineri 13.03.2026
      expect((await get('data=2026-03-16&moneda=EUR')).json).toEqual({ moneda: 'EUR', curs: '5.0001', data: '2026-03-13' });
      // 02.01.2026: niciun curs în 2026 înainte → 31.12.2025
      expect((await get('data=2026-01-02&moneda=EUR')).json).toEqual({ moneda: 'EUR', curs: '5.0985', data: '2025-12-31' });
      // multiplicator 100: 1.3156 pentru 100 HUF → 0.013156 pentru 1 HUF, fără float
      expect((await get('data=2026-03-10&moneda=HUF')).json).toEqual({ moneda: 'HUF', curs: '0.013156', data: '2026-03-09' });
    });
  });

  test('400 la intrare greșită, 404 fără curs, 502 fără BNR', async ({ request }, ti) => {
    await withBnr(9130 + ti.workerIndex, request, async (get, src) => {
      for (const q of ['data=2026-02-30&moneda=EUR', 'data=10.03.2026&moneda=EUR', 'data=2099-01-01&moneda=EUR',
        'data=2026-03-10&moneda=eur', 'data=2026-03-10&moneda=EURO', 'moneda=EUR'])
        expect((await get(q)).status, q).toBe(400);
      const none = await get('data=2026-03-10&moneda=XYZ');
      expect(none.status).toBe(404);
      expect(none.json.error).toContain('XYZ');
      fs.rmSync(path.join(src, 'nbrfxrates2024.xml'), { force: true });
      fs.rmSync(path.join(src, 'nbrfxrates2023.xml'), { force: true });
      expect((await get('data=2024-05-10&moneda=EUR')).status).toBe(502); // anul nu e nici în cache, nici la sursă
    });
  });

  test('cache: după prima cerere sursa nu mai trebuie; un an lipsă se cere cel mult o dată pe oră', async ({ request }, ti) => {
    await withBnr(9150 + ti.workerIndex, request, async (get, src, dir) => {
      expect((await get('data=2026-03-10&moneda=EUR')).status).toBe(200);
      expect(fs.existsSync(path.join(dir, 'temp/bnr/nbrfxrates2026.xml'))).toBe(true);
      fs.rmSync(path.join(src, 'nbrfxrates2026.xml'));
      // cursul din 13.03 e deja în cache: răspunde fără sursă
      expect((await get('data=2026-03-14&moneda=USD')).json).toEqual({ moneda: 'USD', curs: '4.4300', data: '2026-03-13' });
      // 2024 lipsește la sursă: 502, apoi sursa apare, dar nu se mai cere în aceeași oră
      expect((await get('data=2024-05-10&moneda=EUR')).status).toBe(502);
      fs.writeFileSync(path.join(src, 'nbrfxrates2024.xml'), fs.readFileSync(path.join(BNR_FIX, 'nbrfxrates2025.bnr'), 'utf8').replace(/2025-/g, '2024-'));
      expect((await get('data=2024-05-10&moneda=EUR')).status).toBe(502);
      // după o oră (marcajul încercării îmbătrânit) se cere din nou
      const t = Date.now() / 1000 - 2 * 3600;
      for (const y of ['2023', '2024']) {
        const f = path.join(dir, `temp/bnr/nbrfxrates${y}.try`);
        if (fs.existsSync(f)) fs.utimesSync(f, t, t);
      }
      expect((await get('data=2026-01-01&moneda=EUR')).json.data).toBe('2025-12-31');
      expect((await get('data=2025-01-01&moneda=EUR')).json.data).toBe('2024-12-31'); // 2024 adus acum
    });
  });
});
