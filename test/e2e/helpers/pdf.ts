/**
 * Textul unui PDF facut de jsPDF (fluxuri necomprimate, fonturi TrueType cu ToUnicode).
 * Fara programe externe (pdftotext), ca testele sa mearga pe orice calculator.
 * Fiecare operator Tj devine un rand in rezultat.
 */
export function pdfText(buf: Buffer): string {
  const s = buf.toString('latin1');
  const obj = (n: string) => s.match(new RegExp(`(?:^|\\n)${n} 0 obj([\\s\\S]*?)endobj`))?.[1] ?? '';
  const fonts: Record<string, Map<string, string>> = {};
  for (const m of s.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    if (fonts[m[1]]) continue;
    const map = new Map<string, string>();
    const tu = obj(m[2]).match(/\/ToUnicode (\d+) 0 R/);
    if (tu) for (const b of obj(tu[1]).matchAll(/<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]{4,8})>/g))
      map.set(b[1].toLowerCase(), String.fromCodePoint(parseInt(b[2], 16)));
    fonts[m[1]] = map;
  }
  let cur = new Map<string, string>();
  const out: string[] = [];
  for (const m of s.matchAll(/\/(F\d+) [\d.]+ Tf|<([0-9a-fA-F]*)> Tj/g)) {
    if (m[1]) { cur = fonts[m[1]] ?? new Map(); continue; }
    out.push((m[2].match(/.{4}/g) ?? []).map(g => cur.get(g.toLowerCase()) ?? '?').join(''));
  }
  return out.join('\n');
}

/** PDF-ul contine imagini (ex. captura de ecran in loc de text)? */
export const pdfHasImage = (buf: Buffer) => /\/Subtype\s*\/Image/.test(buf.toString('latin1'));

/** Textele din PDF cu pozitia lor in mm (x de la stanga, y de sus); un element per operator Tj. */
export function pdfRuns(buf: Buffer): { text: string; x: number; y: number }[] {
  const lines = pdfText(buf).split('\n');
  const s = buf.toString('latin1');
  const pt = 25.4 / 72;
  const out: { text: string; x: number; y: number }[] = [];
  let i = 0;
  for (const bt of s.matchAll(/BT\n([\s\S]*?)\nET/g)) {
    let x = 0, y = 0, tl = 0;
    for (const op of bt[1].matchAll(/([-\d.]+) TL|([-\d.]+) ([-\d.]+) Td|(T\*)|<[0-9a-fA-F]*> Tj/g)) {
      if (op[1]) tl = +op[1];
      else if (op[2]) { x += +op[2]; y += +op[3]; }
      else if (op[4]) y -= tl;
      else out.push({ text: lines[i++], x: x * pt, y: 297 - y * pt });
    }
  }
  return out;
}
