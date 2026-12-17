// js/pdf.js — „Descarcă PDF” cu text real (jsPDF), nu o captură de ecran.
//
// jsPDF (~420 KB) și fontul DejaVu Sans (subset Latin + ș/ț, ~22 KB pe stil) se încarcă
// doar la primul clic. Fonturile de bază din PDF (Helvetica) nu au ș și ț, de aceea DejaVu.
// Textul se poate selecta/căuta/copia; fișierul are câțiva zeci de KB.

let _libPromise = null;
let _fontCache = null;

function loadJsPDF() {
    if (globalThis.jspdf?.jsPDF) return Promise.resolve(globalThis.jspdf.jsPDF);
    if (_libPromise) return _libPromise;
    _libPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = new URL('./vendor/jspdf.umd.min.js', import.meta.url).href;
        s.onload = () => globalThis.jspdf?.jsPDF ? resolve(globalThis.jspdf.jsPDF)
            : reject(new Error('jsPDF încărcat, dar window.jspdf lipsește'));
        s.onerror = () => { _libPromise = null; reject(new Error('Nu s-a putut încărca jspdf.umd.min.js')); };
        document.head.appendChild(s);
    });
    return _libPromise;
}

async function fontB64(file) {
    const res = await fetch(new URL('./vendor/fonts/' + file, import.meta.url));
    if (!res.ok) throw new Error('Fontul ' + file + ' lipsește (' + res.status + ')');
    const bytes = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
}

async function loadFonts() {
    if (!_fontCache) {
        _fontCache = Promise.all([fontB64('DejaVuSans.ttf'), fontB64('DejaVuSans-Bold.ttf')])
            .catch(e => { _fontCache = null; throw e; });
    }
    return _fontCache;
}

const VAT_LABELS = { S: '', Z: 'cota zero', E: 'scutit', AE: 'taxare inversă', K: 'intracomunitar', G: 'export', O: 'neplătitor TVA', L: 'IGIC', M: 'IPSI' };

/**
 * Construiește PDF-ul facturii.
 * @param {object} d datele din InvoicePrintHandler.collectInvoiceData() (+ typeCode, payments)
 * @returns {Promise<object>} documentul jsPDF (apelantul face .save(nume))
 */
export async function buildInvoicePdf(d) {
    const [jsPDF, [regular, bold]] = await Promise.all([loadJsPDF(), loadFonts()]);
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    doc.addFileToVFS('DejaVuSans.ttf', regular);
    doc.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
    doc.addFileToVFS('DejaVuSans-Bold.ttf', bold);
    doc.addFont('DejaVuSans-Bold.ttf', 'DejaVu', 'bold');
    doc.setProperties({ title: 'Factura ' + (d.invoiceNumber || ''), creator: 'Romfast Editor eFactura' });

    const W = 210, M = 15, R = W - M;
    let BOTTOM = 280;
    const ink = [30, 41, 59], muted = [100, 116, 139], blue = [37, 99, 235], line = [226, 232, 240];
    let y = M;

    const font = (size, style = 'normal', color = ink) => {
        doc.setFont('DejaVu', style); doc.setFontSize(size); doc.setTextColor(...color);
    };
    const lh = (size) => size * 0.42;           // înălțimea unui rând (mm) pentru o mărime în pt
    const hr = (yy, color = line, w = 0.2) => { doc.setDrawColor(...color); doc.setLineWidth(w); doc.line(M, yy, R, yy); };
    const newPageIfNeeded = (need) => {
        if (y + need <= BOTTOM) return false;
        doc.addPage(); y = M; return true;
    };

    // ---- Logo și certificări (js/branding.js): mărimi în mm, păstrând proporțiile
    const b = d.branding || {};
    const model = b.model || 'clasic';
    const fit = (src, maxW, maxH) => {
        try {
            const p = doc.getImageProperties(src);
            const k = Math.min(maxW / p.width, maxH / p.height);
            return { src, w: p.width * k, h: p.height * k };
        } catch { return null; }            // imagine stricată: o sărim, nu stricăm PDF-ul
    };
    const logo = b.logo ? fit(b.logo, 60, 18) : null;
    const certs = (b.certs || []).map(c => fit(c, 40, 15)).filter(Boolean);
    const certsInFooter = certs.length > 0 && model !== 'antet';
    if (certsInFooter) BOTTOM = 268;        // loc pentru rândul de certificări din subsol
    const drawImg = (im, x, yy, alias) => doc.addImage(im.src, 'PNG', x, yy, im.w, im.h, alias);
    // rândul de certificări: încape în `avail` mm (altfel se micșorează toate)
    const certRow = (x0, yy, avail, align) => {
        const gap = 3;
        const total = certs.reduce((s, c) => s + c.w, 0) + gap * (certs.length - 1);
        const k = Math.min(1, avail / total);
        let x = align === 'center' ? x0 + (avail - total * k) / 2 : x0;
        certs.forEach((c, i) => {
            doc.addImage(c.src, 'PNG', x, yy + (15 - c.h * k), c.w * k, c.h * k, 'cert' + i);
            x += (c.w + gap) * k;
        });
    };

    // ---- Antet (logo doar pe pagina 1)
    const title = d.typeCode === '381' ? 'NOTĂ DE CREDIT' : 'FACTURĂ';
    const meta = [`Nr. ${d.invoiceNumber || '—'}`, `Data: ${d.issueDate || '—'}`, d.dueDate && `Scadență: ${d.dueDate}`].filter(Boolean).join('   ·   ');
    const hasTaxCur = d.taxCurrencyCode && d.taxCurrencyCode !== d.documentCurrencyCode;
    const currency = (yy) => {
        font(9, 'normal', muted);
        doc.text(`Monedă: ${d.documentCurrencyCode || 'RON'}`, R, yy, { align: 'right' });
        if (hasTaxCur) doc.text(`TVA în: ${d.taxCurrencyCode}`, R, yy + 4, { align: 'right' });
    };
    const hTop = y;
    if (model === 'antet') {
        // logo stânga; titlul, numărul și moneda aliniate la dreapta; certificările dedesubt
        if (logo) drawImg(logo, M, hTop, 'logo');
        font(18, 'bold', blue); doc.text(title, R, hTop + 6, { align: 'right' });
        font(10, 'normal'); doc.text(meta, R, hTop + 11, { align: 'right' });
        currency(hTop + 15);
        y = hTop + Math.max(logo ? logo.h : 0, hasTaxCur ? 19 : 15) + 3;
        if (certs.length) { certRow(M, y, R - M, 'left'); y += 17; }
        y -= 3;
    } else {
        const center = model === 'centrat';
        let ty = hTop;
        if (logo) { drawImg(logo, center ? (W - logo.w) / 2 : M, hTop, 'logo'); ty = hTop + logo.h + 3; }
        currency(hTop + 2);
        font(18, 'bold', blue); doc.text(title, center ? W / 2 : M, ty + 6, center ? { align: 'center' } : undefined);
        y = ty + 11;
        font(10, 'normal');
        doc.text(meta, center ? W / 2 : M, y, center ? { align: 'center' } : undefined);
    }
    y += 3; hr(y, blue, 0.5); y += 6;

    // ---- Furnizor / Client
    const colW = (R - M - 8) / 2;
    const partyLines = (p) => [
        p.vat && `CUI: ${p.vat}`,
        p.companyId && `Nr. Reg. Com.: ${p.companyId}`,
        p.address,
        [p.city, p.county].filter(Boolean).join(', '),
        p.country,
        p.phone && `Tel: ${p.phone}`,
        p.contactName && `Contact: ${p.contactName}`,
        p.email && `Email: ${p.email}`,
    ].filter(Boolean);
    const drawParty = (label, p, x) => {
        let yy = y;
        font(8, 'bold', muted); doc.text(label.toUpperCase(), x, yy); yy += lh(8) + 1;
        font(10, 'bold');
        const name = doc.splitTextToSize(p.name || '—', colW);
        doc.text(name, x, yy); yy += name.length * lh(10);
        font(9);
        partyLines(p).forEach(t => {
            const ls = doc.splitTextToSize(t, colW);
            doc.text(ls, x, yy); yy += ls.length * lh(9);
        });
        return yy;
    };
    y = Math.max(drawParty('Furnizor', d.supplier, M), drawParty('Client', d.customer, M + colW + 8)) + 9;

    // ---- Tabel articole
    const hasDiscount = d.items.some(it => it.discount);
    const cols = [
        { key: 'number', label: '#', w: 7 },
        { key: 'description', label: 'Denumire', w: 0 },
        { key: 'unit', label: 'UM', w: 12 },
        { key: 'quantity', label: 'Cant.', w: 18, right: true },
        { key: 'price', label: d.pricesInclVat ? 'Preț fără TVA' : 'Preț unit.', w: 24, right: true },
        ...(d.pricesInclVat ? [{ key: 'priceGross', label: 'Preț cu TVA', w: 22, right: true }] : []),
        ...(hasDiscount ? [{ key: 'discount', label: 'Reducere', w: 20, right: true }] : []),
        { key: 'vatRate', label: 'TVA %', w: 13, right: true },
        { key: 'totalAmount', label: d.pricesInclVat ? 'Val. fără TVA' : 'Valoare', w: 25, right: true },
    ];
    cols[1].w = (R - M) - cols.reduce((s, c) => s + c.w, 0);
    let x = M; cols.forEach(c => { c.x = x; x += c.w; });
    const cellText = (c, t) => doc.text(String(t ?? ''), c.right ? c.x + c.w - 1.5 : c.x + 1.5, y, c.right ? { align: 'right' } : undefined);
    const header = () => {
        doc.setFillColor(248, 250, 252); doc.rect(M, y - 4, R - M, 6.5, 'F');
        font(7.5, 'bold', muted);
        cols.forEach(c => cellText(c, c.label.toUpperCase()));
        y += 3.5; hr(y); y += 4;
    };
    header();
    d.items.forEach(it => {
        font(9);
        const desc = doc.splitTextToSize(it.description || '', cols[1].w - 3);
        const h = desc.length * lh(9) + 2;
        if (newPageIfNeeded(h + 2)) header();
        font(9);
        const row = { ...it, discount: it.discount ? '-' + it.discount : '' };
        cols.forEach(c => c.key === 'description' ? doc.text(desc, c.x + 1.5, y) : cellText(c, row[c.key]));
        y += h - lh(9) + 1; hr(y, [241, 245, 249]); y += 4;
    });
    y += 5;

    // ---- Note, livrare, plată (stânga) + totaluri cu TVA pe cote (dreapta)
    const tx = R - 72;                     // începutul coloanei de totaluri
    const leftW = tx - M - 8;
    const dl = d.delivery || {};
    const paras = [
        ['Notă: ', d.note],
        ['Livrare: ', [dl.date && `Data: ${dl.date}`, dl.name, dl.address].filter(Boolean).join(' | ')],
        // IBAN pe rândul lui: în coloana îngustă s-ar rupe la mijloc
        ...(d.payments || []).flatMap(p => [['Plată: ', p.label], ['IBAN ', p.iban]]),
    ].filter(([, text]) => text);
    font(9);
    const leftLines = paras.map(([label, text]) => doc.splitTextToSize(label + text, leftW));

    // TVA: un rând pe cotă doar când sunt mai multe cote; „Standard” nu se scrie (e implicit)
    const nonZero = (v) => v && v.replace(/[^\d]/g, '').replace(/^0+/, '') !== '';
    const vatLabel = (v) => [`TVA ${v.rate}%`, VAT_LABELS[v.type] ?? v.type].filter(Boolean).join(' ');
    const vb = d.vatBreakdown || [];
    const t = d.totals;
    const rows = [];
    if (nonZero(t.allowances) || nonZero(t.charges)) {
        rows.push(['Subtotal:', t.subtotal]);
        if (nonZero(t.allowances)) rows.push(['Reduceri:', '-' + t.allowances]);
        if (nonZero(t.charges)) rows.push(['Taxe:', t.charges]);
    }
    rows.push(['Valoare netă:', t.netAmount]);
    if (vb.length === 1) rows.push([vatLabel(vb[0]) + ':', t.vat]);
    else {
        vb.forEach(v => rows.push([`${vatLabel(v)} din ${v.base}`, v.amount, true]));
        rows.push(['TVA total:', t.vat]);
    }
    const rowH = (r) => r[2] ? 4.2 : 5;
    const rightH = rows.reduce((h, r) => h + rowH(r), 0) + 8;
    const leftH = leftLines.reduce((h, ls) => h + ls.length * lh(9) + 2, 0);
    newPageIfNeeded(Math.max(leftH, rightH));
    const top = y;

    font(9, 'normal', muted);
    leftLines.forEach((ls, i) => { doc.text(ls, M, y); y += ls.length * lh(9) + (paras[i + 1]?.[0] === 'IBAN ' ? 0.5 : 2); });
    const leftEnd = y;

    y = top;
    rows.forEach(([label, value, small]) => {
        font(small ? 8 : 9, 'normal', small ? muted : ink);
        doc.text(label, tx, y); doc.text(String(value), R, y, { align: 'right' });
        y += rowH([label, value, small]);
    });
    doc.setDrawColor(...ink); doc.setLineWidth(0.5); doc.line(tx, y - 3, R, y - 3); y += 1.5;
    font(11, 'bold');
    doc.text(`TOTAL ${d.documentCurrencyCode || 'RON'}:`, tx, y); doc.text(String(t.total), R, y, { align: 'right' });
    y = Math.max(y + 6, leftEnd);

    // ---- Subsol: certificările (clasic, centrat) și pagina i/n, pe fiecare pagină
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
        doc.setPage(i);
        if (certsInFooter) certRow(M, 274, model === 'centrat' ? R - M : R - M - 45, model === 'centrat' ? 'center' : 'left');
        font(7.5, 'normal', muted);
        doc.text(`Factura ${d.invoiceNumber || ''} · pagina ${i}/${n}`, R, 292, { align: 'right' });
    }
    return doc;
}
