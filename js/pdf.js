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

const VAT_LABELS = { S: 'Standard', Z: 'Cotă 0%', E: 'Scutit', AE: 'Taxare inversă', K: 'Intracomunitar', G: 'Export', O: 'Neplătitor TVA', L: 'IGIC', M: 'IPSI' };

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

    const W = 210, M = 15, R = W - M, BOTTOM = 280;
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

    // ---- Antet
    const title = d.typeCode === '381' ? 'NOTĂ DE CREDIT' : 'FACTURĂ';
    font(18, 'bold', blue); doc.text(title, M, y + 6);
    font(9, 'normal', muted);
    doc.text(`Monedă: ${d.documentCurrencyCode || 'RON'}`, R, y + 2, { align: 'right' });
    if (d.taxCurrencyCode && d.taxCurrencyCode !== d.documentCurrencyCode) {
        doc.text(`TVA în: ${d.taxCurrencyCode}`, R, y + 6, { align: 'right' });
    }
    y += 11;
    font(10, 'normal');
    const meta = [`Nr. ${d.invoiceNumber || '—'}`, `Data: ${d.issueDate || '—'}`, d.dueDate && `Scadență: ${d.dueDate}`].filter(Boolean).join('   ·   ');
    doc.text(meta, M, y);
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
    y = Math.max(drawParty('Furnizor', d.supplier, M), drawParty('Client', d.customer, M + colW + 8)) + 4;

    // ---- Tabel articole
    const hasDiscount = d.items.some(it => it.discount);
    const cols = [
        { key: 'number', label: '#', w: 7 },
        { key: 'description', label: 'Denumire', w: 0 },
        { key: 'unit', label: 'UM', w: 12 },
        { key: 'quantity', label: 'Cant.', w: 18, right: true },
        { key: 'price', label: 'Preț unit.', w: 24, right: true },
        ...(hasDiscount ? [{ key: 'discount', label: 'Reducere', w: 20, right: true }] : []),
        { key: 'vatRate', label: 'TVA %', w: 13, right: true },
        { key: 'totalAmount', label: 'Valoare', w: 25, right: true },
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
    y += 2;

    // ---- Note, livrare, plată
    const para = (label, text) => {
        if (!text) return;
        font(9, 'normal', muted);
        const ls = doc.splitTextToSize(`${label}${text}`, R - M);
        newPageIfNeeded(ls.length * lh(9) + 2);
        doc.text(ls, M, y); y += ls.length * lh(9) + 2;
    };
    para('Notă: ', d.note);
    const dl = d.delivery || {};
    para('Livrare: ', [dl.date && `Data: ${dl.date}`, dl.name, dl.address].filter(Boolean).join(' | '));
    para('Plată: ', (d.payments || []).map(p => [p.label, p.iban && `IBAN ${p.iban}`].filter(Boolean).join(' ')).join('; '));
    y += 2;

    // ---- Defalcare TVA (stânga) + totaluri (dreapta)
    const blockH = Math.max(d.vatBreakdown.length * 5 + 10, 40);
    newPageIfNeeded(blockH);
    const top = y;
    if (d.vatBreakdown.length) {
        font(8, 'bold', muted); doc.text('DEFALCARE TVA', M, y); y += 4.5;
        font(8, 'normal', muted);
        const vx = [M, M + 34, M + 52, M + 80];
        doc.text('Tip', vx[0], y); doc.text('Cotă', vx[1], y);
        doc.text('Bază', vx[2] + 24, y, { align: 'right' }); doc.text('TVA', vx[3] + 20, y, { align: 'right' });
        y += 4;
        font(9);
        d.vatBreakdown.forEach(v => {
            doc.text(VAT_LABELS[v.type] || v.type, vx[0], y);
            doc.text(`${v.rate}%`, vx[1], y);
            doc.text(String(v.base), vx[2] + 24, y, { align: 'right' });
            doc.text(String(v.amount), vx[3] + 20, y, { align: 'right' });
            y += 4.5;
        });
    }
    const leftEnd = y;
    y = top;
    const tx = R - 70;
    const nonZero = (v) => v && v.replace(/[^\d]/g, '').replace(/^0+/, '') !== '';
    const totalRow = (label, value, big = false) => {
        font(big ? 11 : 9, big ? 'bold' : 'normal');
        doc.text(label, tx, y); doc.text(String(value), R, y, { align: 'right' });
        y += big ? 6 : 5;
    };
    const t = d.totals;
    if (nonZero(t.allowances) || nonZero(t.charges)) {
        totalRow('Subtotal:', t.subtotal);
        if (nonZero(t.allowances)) totalRow('Reduceri:', '-' + t.allowances);
        if (nonZero(t.charges)) totalRow('Taxe:', t.charges);
    }
    totalRow('Valoare netă:', t.netAmount);
    totalRow('TVA total:', t.vat);
    doc.setDrawColor(...ink); doc.setLineWidth(0.5); doc.line(tx, y - 3, R, y - 3); y += 1.5;
    totalRow(`TOTAL ${d.documentCurrencyCode || 'RON'}:`, t.total, true);
    y = Math.max(y, leftEnd);

    // ---- Subsol: pagina i/n
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
        doc.setPage(i);
        font(7.5, 'normal', muted);
        doc.text(`Factura ${d.invoiceNumber || ''} · pagina ${i}/${n}`, R, 292, { align: 'right' });
    }
    return doc;
}
