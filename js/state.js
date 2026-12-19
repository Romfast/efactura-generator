// Starea editorului comună modulelor (pasul 5a din docs/plan-script-split.md): un singur obiect, ca să se poată
// schimba din orice modul (un `let` importat nu se poate reatribui). Nu importă nimic.
export const S = {
    invoice: null,          // documentul UBL al facturii din editor
    originalTotals: null,   // totalurile din XML-ul încărcat (afișate până la prima modificare)
    manualVatRows: new Set(), // rândurile TVA editate de mână
    xmlOrig: null,          // fișierul XML încărcat, cum a venit ({name, xml}): XML ▾ → Diferențe. Orice alt parseXML îl uită.
    unsaved: false,         // modificări nesalvate din ultima salvare / încărcare
};

/** Prima modificare după o salvare: butonul „Salvează” (js/app/) trece înapoi pe „de salvat”. */
export function _markDirty() {
    if (S.unsaved) return;
    S.unsaved = true;
    document.dispatchEvent(new CustomEvent('efactura:dirty'));
}

// Fișierul XML încărcat, așa cum a venit ({name, xml}): „XML ▾ → Diferențe față de …”. Orice alt parseXML îl uită.
export function _setXmlOrig(v) {
    S.xmlOrig = v;
    const btn = document.getElementById('btnXml');
    if (!btn) return;
    btn.hidden = !v;
    document.body.classList.toggle('has-xml-orig', !!v);
    const it = document.getElementById('btnXmlDiff');
    if (it) it.querySelector('small').textContent = v ? `față de ${v.name}` : '';
}
