// Imagini de test generate pe loc (fără logo-uri reale): BMP 24 biți cu margine albă
// și un dreptunghi colorat la mijloc, ca exemplele reale (logo-uri .bmp cu margini mari).

/** BMP w×h, fundal alb, dreptunghi `rect` (x, y, w, h) cu culoarea `rgb`. */
export function makeBmp(w: number, h: number, rect: [number, number, number, number], rgb: [number, number, number]): Buffer {
  const row = Math.ceil((w * 3) / 4) * 4;
  const size = 54 + row * h;
  const b = Buffer.alloc(size, 0);
  b.write('BM', 0, 'latin1');
  b.writeUInt32LE(size, 2);
  b.writeUInt32LE(54, 10);
  b.writeUInt32LE(40, 14);
  b.writeInt32LE(w, 18);
  b.writeInt32LE(h, 22);           // pozitiv: rândurile de jos în sus
  b.writeUInt16LE(1, 26);
  b.writeUInt16LE(24, 28);
  b.writeUInt32LE(row * h, 34);
  const [rx, ry, rw, rh] = rect;
  for (let y = 0; y < h; y++) {
    const top = h - 1 - y;         // rândul y din fișier e rândul `top` de sus
    for (let x = 0; x < w; x++) {
      const inside = x >= rx && x < rx + rw && top >= ry && top < ry + rh;
      const [r, g, bl] = inside ? rgb : [255, 255, 255];
      const o = 54 + y * row + x * 3;
      b[o] = bl; b[o + 1] = g; b[o + 2] = r;
    }
  }
  return b;
}

/** Logo lat (ca un nume de firmă): 400×200 cu dreptunghi roșu 300×60 la mijloc. */
export const logoBmp = () => ({ name: 'logo-test.bmp', mimeType: 'image/bmp', buffer: makeBmp(400, 200, [50, 70, 300, 60], [220, 40, 40]) });

/** Certificare pătrată: 120×120 cu pătrat colorat 100×100. */
export const certBmp = (i = 0) => {
  const colors: [number, number, number][] = [[30, 60, 160], [20, 120, 110], [150, 40, 100], [90, 90, 90], [200, 120, 0], [0, 140, 200], [120, 0, 160]];
  return { name: `cert-${i + 1}.bmp`, mimeType: 'image/bmp', buffer: makeBmp(120, 120, [10, 10, 100, 100], colors[i % colors.length]) };
};
