// Scriptul paginilor de tipărire (templates/print*.html). E într-un fișier, nu inline,
// pentru Content-Security-Policy (script-src 'self').

// Descarcă PDF: același PDF cu text real ca butonul „Descarcă PDF” din editor (js/pdf.js),
// generat de fereastra editorului care a deschis-o pe aceasta.
async function savePdf() {
    const btn = document.getElementById('btnSavePdf');
    if (btn) { btn.disabled = true; btn.textContent = 'Generare…'; }
    try {
        const editor = window.opener;
        if (!editor || editor.closed || typeof editor.downloadPDF !== 'function') {
            throw new Error('Fereastra editorului s-a închis. Folosiți „Descarcă PDF” din editor.');
        }
        await editor.downloadPDF();
    } catch (err) {
        alert('Eroare la generarea PDF: ' + err.message);
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Descarcă PDF'; }
    }
}

// doar în modelul compact: rândurile de reduceri / taxe apar numai când au sumă
function updateAllowancesChargesVisibility() {
    const allowancesRow = document.getElementById('print-allowances-row');
    const chargesRow = document.getElementById('print-charges-row');
    if (!allowancesRow || !chargesRow) return;
    const allowancesAmount = /[1-9]/.test(document.getElementById('print-allowances').textContent) ? 1 : 0; // „0,50” e sumă, „0,00” nu
    const chargesAmount = /[1-9]/.test(document.getElementById('print-charges').textContent) ? 1 : 0; // „0,50” e sumă, „0,00” nu
    allowancesRow.style.display = allowancesAmount > 0 ? 'block' : 'none';
    chargesRow.style.display = chargesAmount > 0 ? 'block' : 'none';
}

window.savePdf = savePdf;
window.addEventListener('load', updateAllowancesChargesVisibility);
document.querySelector('.btn-print')?.addEventListener('click', () => window.print());
document.getElementById('btnSavePdf')?.addEventListener('click', savePdf);
