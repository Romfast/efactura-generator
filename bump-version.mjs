#!/usr/bin/env node
// Versiunea nouă doar unde trebuie: în fișierele schimbate de la ultimul release și în cele care le încarcă.
//
//   node bump-version.mjs 0.9-beta-71          # scrie
//   node bump-version.mjs 0.9-beta-71 --dry    # doar arată
//   node bump-version.mjs --check              # fiecare fișier are peste tot același ?v= (rulat de test/run.sh)
//
// Regula: o referință „fișier?v=X” poartă versiunea fișierului. Când un fișier se schimbă, toate
// referințele la el primesc versiunea nouă, deci și fișierele care îl încarcă se schimbă (în lanț,
// până la index.html). Același modul are peste tot același ?v=, altfel browserul îl încarcă de două ori.
// „Schimbat” = diferit față de commitul ultimului release (ultima schimbare a lui #app-version).
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const [ver, flag] = process.argv.slice(2);
const check = ver === '--check';
if (!check && !/^\d+\.\d+-beta-\d+$/.test(ver || '')) { console.error('folosire: node bump-version.mjs 0.9-beta-N [--dry]'); process.exit(1); }
const dry = flag === '--dry';
const root = dirname(fileURLToPath(import.meta.url)); // merge și pe Windows
const sh = (c) => execSync(c, { cwd: root, encoding: 'utf8' }).trim();

// fișierele aplicației care pot avea referințe ?v=
const SKIP = new Set(['test', 'node_modules', '.git', 'vendor', 'docs']);
const walk = (d) => readdirSync(join(root, d)).flatMap(n => {
    const p = d ? `${d}/${n}` : n;
    if (SKIP.has(n) || n.startsWith('.')) return [];
    return statSync(join(root, p)).isDirectory() ? walk(p) : /\.(html|js|css)$/.test(n) ? [p] : [];
});
const files = walk('');
const text = Object.fromEntries(files.map(f => [f, readFileSync(join(root, f), 'utf8')]));

// referința „./x.js?v=…” din fișierul f → calea din repo (față de f; altfel față de rădăcină, ca la șabloanele din print.js)
const REF = /(["'`])([^"'`\s]+?)\?v=\d+\.\d+-beta-\d+\1/g;
const target = (f, p) => {
    for (const base of [dirname(f), '']) {
        const t = normalize(join(base, p)).replace(/\\/g, '/');
        if (existsSync(join(root, t))) return t;
    }
    return null;
};

if (check) {
    const seen = new Map(); // fișier → Set(versiuni)
    const bad = [];
    for (const f of files) for (const m of text[f].matchAll(/(["'`])([^"'`\s]+?)\?v=(\d+\.\d+-beta-\d+)\1/g)) {
        const t = target(f, m[2]);
        if (!t) { bad.push(`${f}: ${m[2]} nu există`); continue; }
        if (!seen.has(t)) seen.set(t, new Map());
        seen.get(t).set(m[3], f);
    }
    for (const [t, vs] of seen) if (vs.size > 1) bad.push(`${t} are versiuni diferite: ${[...vs].map(([v, f]) => `${v} (în ${f})`).join(', ')}`);
    if (bad.length) { console.error('versiuni ?v= nepotrivite:\n  ' + bad.join('\n  ')); process.exit(1); }
    console.log(`?v= potrivite: ${seen.size} fișiere`);
    process.exit(0);
}

const base = sh(`git log -G 'id="app-version"' -1 --format=%H -- index.html`);
const changed = new Set(sh(`git diff --name-only ${base} -- .`).split('\n').filter(f => f in text));
changed.add('index.html'); // #app-version

// lanțul: cine încarcă un fișier schimbat se schimbă și el
for (let grew = true; grew;) {
    grew = false;
    for (const f of files) {
        if (changed.has(f)) continue;
        for (const m of text[f].matchAll(REF)) if (changed.has(target(f, m[2]))) { changed.add(f); grew = true; break; }
    }
}

for (const f of [...changed].sort()) {
    let s = text[f].replace(REF, (all, q, p) => changed.has(target(f, p)) ? `${q}${p}?v=${ver}${q}` : all);
    if (f === 'index.html') s = s.replace(/(id="app-version">v)[^<]*/, `$1${ver}`);
    if (!dry && s !== text[f]) writeFileSync(join(root, f), s);
}
console.log(`${dry ? '[dry] ' : ''}${ver}: ${changed.size} fișiere (față de ${base.slice(0, 7)})`);
console.log([...changed].sort().map(f => '  ' + f).join('\n'));
