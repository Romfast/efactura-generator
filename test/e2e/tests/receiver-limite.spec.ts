import { test, expect } from '../helpers/test';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import path from 'node:path';

// receiver.php: limita de 10 MB, temp/ plin, nume aleatoare, erorile din pagină în error_log.
// Fiecare test pornește php -S pe o copie a receiver.php într-un folder temporar: temp/ al repo-ului rămâne neatins.
const ROOT = path.resolve(__dirname, '../../..');
const KEY = 'cheie-test-limite';
const XML = fs.readFileSync(path.join(__dirname, '../fixtures/factura-baza.xml'), 'utf8');

async function withCopy(env: Record<string, string>, port: number, request: any,
  fn: (base: string, dir: string, log: () => string) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receiver-'));
  fs.copyFileSync(path.join(ROOT, 'receiver.php'), path.join(dir, 'receiver.php'));
  let out = '';
  const php = spawn('php', ['-S', `127.0.0.1:${port}`], {
    cwd: dir, env: { ...process.env, ANAF_API_KEY: KEY, ANAF_ALLOWED_IPS: '*', ...env }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  php.stdout.on('data', d => { out += d; });
  php.stderr.on('data', d => { out += d; });
  try {
    const base = `http://127.0.0.1:${port}/receiver.php`;
    await expect.poll(async () => (await request.get(`${base}?action=ping`).catch(() => null))?.status(), { timeout: 10000 }).toBe(200);
    await fn(base, dir, () => out);
  } finally {
    php.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const upload = (request: any, base: string, data: string | Buffer) =>
  request.post(base, { data, headers: { 'Content-Type': 'application/xml', 'X-Api-Key': KEY } });

test.describe('receiver.php: limite', () => {
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'local', 'pornește un php -S local'); });

  test('peste 10 MB: 413 la validare, PDF ANAF și upload, fără să plece ceva la ANAF', async ({ request }, ti) => {
    await withCopy({}, 9010 + ti.workerIndex, request, async (base, dir) => {
      const big = Buffer.alloc(10 * 1024 * 1024 + 1, 'a');
      for (const url of [`${base}?action=validate`, `${base}?action=pdf`]) {
        const r = await request.post(url, { data: big, headers: { 'Content-Type': 'text/plain' } });
        expect(r.status(), url).toBe(413);
        expect((await r.json()).error).toBe('Fișier prea mare');
      }
      expect((await upload(request, base, big)).status()).toBe(413);
      expect(fs.existsSync(path.join(dir, 'temp')) ? fs.readdirSync(path.join(dir, 'temp')) : []).toEqual([]);
    });
  });

  test('upload: nume aleator, cele vechi se șterg la upload, temp/ plin → 503', async ({ request }, ti) => {
    await withCopy({ ANAF_TEMP_MAX_FILES: '2' }, 9030 + ti.workerIndex, request, async (base, dir) => {
      const temp = path.join(dir, 'temp');
      fs.mkdirSync(temp);
      const old = path.join(temp, 'xml_0123abcd.xml');
      fs.writeFileSync(old, XML);
      const t = Date.now() / 1000 - 3 * 3600;
      fs.utimesSync(old, t, t);

      const names: string[] = [];
      for (let i = 0; i < 2; i++) {
        const r = await upload(request, base, XML);
        expect(r.status()).toBe(200);
        names.push((await r.json()).fileName);
      }
      expect(fs.existsSync(old)).toBe(false); // ștearsă la primul upload, nu abia la un GET
      for (const n of names) expect(n).toMatch(/^xml_[a-f0-9]{24}\.xml$/);
      expect(names[0]).not.toBe(names[1]);

      const full = await upload(request, base, XML);
      expect(full.status()).toBe(503);
      expect((await full.json()).error).toBe('Prea multe fișiere în așteptare');
      expect(fs.readdirSync(temp).filter(f => f.endsWith('.xml')).sort()).toEqual([...names].sort());
    });
  });

  test('?action=log: o linie în error_log, fără rânduri noi strecurate; prea mare 413, fără mesaj 400, peste limita pe oră 429', async ({ request }, ti) => {
    await withCopy({ ANAF_LOG_PER_HOUR: '3', ANAF_ALLOWED_IPS: '10.9.9.9' }, 9050 + ti.workerIndex, request, async (base, _dir, log) => {
      const send = (d: unknown) => request.post(`${base}?action=log`, { data: JSON.stringify(d), headers: { 'Content-Type': 'text/plain' } });
      // merge și când IP-ul nu e în allowed_ips (erorile vin de la orice vizitator)
      const r = await send({ msg: 'boom\n[efactura-js] fals', src: '/js/script.js', line: 12, col: 3, stack: 'Error: boom\n at x', v: 'v0.9-test' });
      expect(r.status()).toBe(204);
      expect((await send({ src: 'x' })).status()).toBe(400);
      expect((await request.post(`${base}?action=log`, { data: 'x'.repeat(5000) })).status()).toBe(413);
      expect((await request.get(`${base}?action=log`)).status()).toBe(405);
      expect((await send({ msg: 'doi' })).status()).toBe(204);
      expect((await send({ msg: 'trei' })).status()).toBe(204);
      expect((await send({ msg: 'patru' })).status()).toBe(429);
      await expect.poll(() => (log().match(/\[efactura-js\]/g) || []).length).toBe(4); // 'fals' e în aceeași linie
      const line = log().split('\n').find(l => l.includes('boom'))!;
      expect(line).toContain('[efactura-js] v0.9-test | boom ⏎ [efactura-js] fals | /js/script.js:12:3 | Error: boom ⏎  at x | ');
      expect(log()).not.toMatch(/^(\[[^\]]*\] )?\[efactura-js\] fals/m); // „fals” nu începe o linie a lui
      expect(log()).not.toContain('patru');
    });
  });
});
