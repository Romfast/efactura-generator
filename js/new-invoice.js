// Factură Nouă: fereastra cu serie/număr, numerotarea, anul nou, profilul furnizorului.
// Mutat din script.js (beta-88, docs/plan-script-split.md pasul 7).
import { setRaw, DP_PRICE } from './numeric.js?v=0.9-beta-70';
import { getJSON, setJSON } from './storage.js?v=0.9-beta-76';
import { bnrFill } from './bnr.js?v=0.9-beta-77';
import { mobileStartWizard } from './mobile.js?v=0.9-beta-96';
import { _seqRead, _seqWrite, _seqFormat } from './numbering.js?v=0.9-beta-81';
import { showToast, _escapeHtml } from './dom.js?v=0.9-beta-87';
import { inclVat } from './totals.js?v=0.9-beta-86';
import { _updateBRPanel } from './br-panel.js?v=0.9-beta-96';
import { createEmptyInvoice, fillXmlFromForm } from './xml-write.js?v=0.9-beta-87';
import { S, _markDirty } from './state.js?v=0.9-beta-88';
import { updateAllVATTypes, addLineItem, updateTotals, _setInclVatState, _syncInclVatToggle, _applyProfileInclVat, _bnrFilled } from './form.js?v=0.9-beta-96';
import { parseXML } from './xml-read.js?v=0.9-beta-96';

export const SUPPLIER_PROFILE_KEY = 'efactura.profil.v1';

export const SUPPLIER_FIELDS = [
    'supplierName', 'supplierVAT', 'supplierCompanyId',
    'supplierAddress', 'supplierCity', 'supplierCountrySubentity',
    'supplierCountry', 'supplierPhone', 'supplierContactName', 'supplierEmail'
];

/** Actualizează vizibilitatea butoanelor "Folosește / Șterge profil". */
export function _updateProfileButtons() {
    const profile = getJSON(SUPPLIER_PROFILE_KEY);
    const hasProfile = profile !== null;
    const btnUse    = document.getElementById('btnUseProfile');
    const btnDelete = document.getElementById('btnDeleteProfile');
    if (btnUse)    btnUse.style.display    = hasProfile ? '' : 'none';
    if (btnDelete) btnDelete.style.display = hasProfile ? '' : 'none';
}

/** Salvează câmpurile furnizorului în localStorage. */
export function saveSupplierProfile() {
    const profile = {};
    SUPPLIER_FIELDS.forEach(f => {
        const el = document.querySelector(`[name="${f}"]`);
        if (el) profile[f] = el.value;
    });
    profile.pricesInclVat = inclVat();
    setJSON(SUPPLIER_PROFILE_KEY, profile);
    _updateProfileButtons();
    showToast('Profil furnizor salvat.', 'success');
}

/** Populează câmpurile furnizorului din profilul salvat. */
export function useSupplierProfile() {
    const profile = getJSON(SUPPLIER_PROFILE_KEY);
    if (!profile) {
        showToast('Nu există profil salvat.', 'info');
        return;
    }
    SUPPLIER_FIELDS.forEach(f => {
        const el = document.querySelector(`[name="${f}"]`);
        if (el && profile[f] !== undefined) el.value = profile[f];
    });
    // ca la tastarea Codului TVA: articolele „Neplătitor” devin cota standard dacă furnizorul e RO
    updateAllVATTypes(); // include recalcularea erorilor BR
    _applyProfileInclVat(profile);
    _markDirty(); // câmpurile s-au completat fără tastare: „Salvează” / salvarea automată trebuie să le vadă
    showToast('Profil furnizor aplicat.', 'success');
}

/** Șterge profilul furnizorului din localStorage. */
export function deleteSupplierProfile() {
    localStorage.removeItem(SUPPLIER_PROFILE_KEY);
    _updateProfileButtons();
    showToast('Profil furnizor șters.', 'info');
}

/** Actualizează previzualizarea din modal cu valorile curente. */
export function _seqUpdatePreview() {
    const preview = document.getElementById('seq-preview');
    if (preview) preview.textContent = _seqFormat({
        serie:     (document.getElementById('seq-serie')?.value || '').trim().toUpperCase(),
        an:        parseInt(document.getElementById('seq-year')?.value) || new Date().getFullYear(),
        contor:    Math.max(1, parseInt(document.getElementById('seq-counter')?.value) || 1),
        includeAn: document.getElementById('seq-include-an')?.checked ?? true,
        cifre:     document.getElementById('seq-cifre')?.value,
    });
}

/** Injectează modal-ul în DOM dacă nu există deja. */
export function _ensureNewInvoiceModal() {
    if (document.getElementById('modal-new-invoice')) return;
    const modal = document.createElement('div');
    modal.id = 'modal-new-invoice';
    modal.className = 'modal-overlay';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'modal-new-invoice-title');
    modal.innerHTML = `
<div class="modal-box">
    <h2 class="modal-title" id="modal-new-invoice-title">Numerotare</h2>
    <p class="modal-sub">Seria și numărul următor. Contorul crește când salvezi XML-ul; un număr nesalvat se refolosește.</p>
    <div class="form-group">
        <label class="form-label" for="seq-serie">Serie</label>
        <input id="seq-serie" class="form-input mono" maxlength="10" placeholder="RFT" style="text-transform:uppercase">
    </div>
    <div class="compact-grid" style="grid-template-columns:1fr 1fr;gap:8px">
        <div class="form-group">
            <label class="form-label" for="seq-year">An</label>
            <input id="seq-year" class="form-input mono" type="number" min="2000" max="2099" readonly>
        </div>
        <div class="form-group">
            <label class="form-label" for="seq-counter">Nr. următor</label>
            <input id="seq-counter" class="form-input mono" type="number" min="1" max="99999" step="1">
        </div>
    </div>
    <div class="compact-grid" style="grid-template-columns:1fr 1fr;gap:8px">
        <div class="form-group">
            <label class="form-label" for="seq-cifre">Cifre contor</label>
            <input id="seq-cifre" class="form-input mono" type="number" min="1" max="8" step="1" value="4">
        </div>
        <div class="form-group" style="display:flex;align-items:center;gap:8px;padding-top:22px">
            <input id="seq-include-an" type="checkbox" checked>
            <label for="seq-include-an" class="form-label" style="margin:0">Include an în număr</label>
        </div>
    </div>
    <div class="form-group">
        <label class="form-label">Previzualizare număr factură</label>
        <div id="seq-preview" class="modal-preview">RFT ${new Date().getFullYear()}0001</div>
    </div>
    <div class="modal-actions">
        <button type="button" class="button button-secondary" id="btnCloseNewInvoice">Anulează</button>
        <button type="button" class="button" id="btnSaveNumbering">Salvează</button>
    </div>
</div>`;
    document.body.appendChild(modal);

    // Wire events
    document.getElementById('btnCloseNewInvoice').addEventListener('click', window.closeNewInvoiceModal);
    document.getElementById('btnSaveNumbering').addEventListener('click', _saveNumbering);
    document.getElementById('seq-serie').addEventListener('input', _seqUpdatePreview);
    document.getElementById('seq-counter').addEventListener('input', _seqUpdatePreview);
    document.getElementById('seq-include-an').addEventListener('change', _seqUpdatePreview);
    document.getElementById('seq-cifre').addEventListener('input', _seqUpdatePreview);

    // Close on backdrop click
    modal.addEventListener('click', function(e) {
        if (e.target === modal) window.closeNewInvoiceModal();
    });

    // Esc key
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && modal.classList.contains('is-open')) {
            window.closeNewInvoiceModal();
        }
    });
}

/**
 * Deschide „Numerotare” (⚙ de lângă Număr Factură) cu valorile curente din secvență.
 */
window.openNewInvoiceModal = function() {
    _ensureNewInvoiceModal();
    const seq = _seqRead();

    const serieEl      = document.getElementById('seq-serie');
    const yearEl       = document.getElementById('seq-year');
    const counterEl    = document.getElementById('seq-counter');
    const includeAnEl  = document.getElementById('seq-include-an');
    const cifreEl      = document.getElementById('seq-cifre');

    if (serieEl)      serieEl.value     = seq.serie || 'RFT';
    if (yearEl)       yearEl.value      = new Date().getFullYear();
    if (counterEl)    counterEl.value   = seq.contor || 1;
    if (includeAnEl)  includeAnEl.checked = seq.includeAn !== false;
    if (cifreEl)      cifreEl.value     = seq.cifre || 4;

    _seqUpdatePreview();

    const modal = document.getElementById('modal-new-invoice');
    modal.classList.add('is-open');
    serieEl?.focus();
};

/** Formularul are o factură (client sau un articol cu denumire)? */
export function _formHasContent() {
    if (document.querySelector('[name="customerName"]')?.value.trim()) return true;
    return [...document.querySelectorAll('[name^="description"]')].some(el => el.value.trim());
}

/** Închide modal-ul "Factură Nouă". */
window.closeNewInvoiceModal = function() {
    document.getElementById('modal-new-invoice')?.classList.remove('is-open');
};

/** Seria din „Numerotare”. */
export function _seqFromModal() {
    const v = id => document.getElementById(id);
    return {
        serie: (v('seq-serie')?.value || 'RFT').trim().toUpperCase(),
        an: new Date().getFullYear(),
        contor: Math.max(1, parseInt(v('seq-counter')?.value) || 1),
        includeAn: v('seq-include-an') ? v('seq-include-an').checked : true,
        cifre: Math.max(1, Math.min(8, parseInt(v('seq-cifre')?.value) || 4)),
    };
}

/** „Numerotare” → Salvează: seria nouă; o factură nouă încă nesalvată (cu numărul vechi din serie) primește numărul nou. */
export function _saveNumbering() {
    const before = _seqFormat({ ..._seqRead(), an: new Date().getFullYear() });
    const seq = _seqFromModal();
    _seqWrite(seq);
    const numEl = document.querySelector('[name="invoiceNumber"]');
    if (numEl && numEl.value.trim() === before && numEl.value.trim() !== _seqFormat(seq)) {
        numEl.value = _seqFormat(seq);
        numEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    window.closeNewInvoiceModal();
    showToast(`Numărul următor: ${_seqFormat(seq)}`, 'success');
}

/**
 * Factură nouă cu numărul următor din serie (contorul crește la Salvează XML).
 * keep: clientul și articolele facturii deschise (Duplică, recurente).
 */
window.generateNewInvoice = function({ keep = false } = {}) {
    const seq = { ..._seqRead(), an: new Date().getFullYear() };
    const invoiceNumber = _seqFormat(seq);

    // Contorul crește abia la „Salvează XML” (_seqAdvanceIfUsed): un număr generat și
    // abandonat se refolosește, ca seria să nu aibă găuri.
    _seqWrite(seq);

    // keep: formularul curent scris într-un XML curat — fără atașamente/referințe din factura veche;
    // scadența păstrează același număr de zile.
    keep = keep && _formHasContent();
    const ro = (v) => { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec((v || '').trim()); return m ? new Date(+m[3], m[2] - 1, +m[1]) : null; };
    const oldIssue = ro(document.querySelector('[name="issueDate"]')?.value);
    const oldDue = ro(document.querySelector('[name="dueDate"]')?.value);
    const dueDays = oldIssue && oldDue ? Math.round((oldDue - oldIssue) / 86400000) : null;

    // Cu prețuri cu TVA inclus, valorile tastate (cu TVA) se pun la loc exact după drumul prin XML
    const inclKept = keep && _keepInclVatRaw();

    // Creează o factură goală (sau din formularul curent) și populează formularul
    S.invoice = createEmptyInvoice();
    if (keep) fillXmlFromForm(S.invoice);
    const serializer = new XMLSerializer();
    const serialized = serializer.serializeToString(S.invoice).replace(/^<\?xml[^?]*\?>\s*/, '');
    const xmlString = '<?xml version="1.0" encoding="UTF-8"?>\n' + serialized;
    parseXML(xmlString);

    // Setează numărul de factură generat
    const numEl = document.querySelector('[name="invoiceNumber"]');
    if (numEl) numEl.value = invoiceNumber;
    numEl?.dispatchEvent(new Event('input', { bubbles: true })); // breadcrumb-ul arată numărul (js/app/index.js)

    // Setează data emiterii la azi
    const today = new Date();
    const pad   = n => String(n).padStart(2, '0');
    const dateStr = `${pad(today.getDate())}.${pad(today.getMonth() + 1)}.${today.getFullYear()}`;
    const dateEl = document.querySelector('[name="issueDate"]');
    if (dateEl) dateEl.value = dateStr;
    if (keep) {
        const dueEl = document.querySelector('[name="dueDate"]');
        if (dueEl && dueDays !== null) {
            const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + dueDays);
            dueEl.value = `${pad(due.getDate())}.${pad(due.getMonth() + 1)}.${due.getFullYear()}`;
        }
        ['billingRefId', 'billingRefDate', 'deliveryDate'].forEach(n => {
            const el = document.querySelector(`[name="${n}"]`);
            if (el) el.value = '';
        });
    }

    // Populează furnizorul din profil dacă există
    const profil = getJSON('efactura.profil.v1', null);
    if (profil) {
        SUPPLIER_FIELDS.forEach(f => {
            const el = document.querySelector(`[name="${f}"]`);
            if (el && profil[f] !== undefined) el.value = profil[f];
        });
    }
    if (inclKept) {
        _restoreInclVatRaw(inclKept);
    } else if (!keep) {
        _applyProfileInclVat(profil);
    } else {
        _syncInclVatToggle();
    }

    if (!keep) addLineItem();
    mobileStartWizard();
    _updateBRPanel();
    bnrFill({ force: true, onFilled: _bnrFilled }); // factură în valută: cursul pentru data de azi
    showToast(`Factură nouă creată: ${invoiceNumber}`, 'success', 'Contorul crește când salvezi XML-ul.');
};

// Factură Nouă din antet; js/app/index.js o înlocuiește cu varianta care întreabă de modificările nesalvate.
window.newInvoice = () => window.generateNewInvoice();

/** Valorile tastate cu TVA (preț, discount, reduceri/taxe), dacă e pornit „Prețuri cu TVA inclus”; altfel null. */
export function _keepInclVatRaw() {
    if (!inclVat()) return null;
    return ['price', 'lineDiscount', 'chargeAmount', 'chargeBaseAmount']
        .map(n => [...document.querySelectorAll(`[name^="${n}"]`)].map(el => el.dataset.raw ?? el.value));
}

/** Pune la loc valorile din _keepInclVatRaw după drumul prin XML, pornește comutatorul și recalculează tot. */
export function _restoreInclVatRaw(kept) {
    ['price', 'lineDiscount', 'chargeAmount', 'chargeBaseAmount'].forEach((n, k) =>
        document.querySelectorAll(`[name^="${n}"]`).forEach((el, i) => { if (kept[k][i] !== undefined && kept[k][i] !== '') setRaw(el, kept[k][i], n === 'price' ? DP_PRICE : 2); }));
    _setInclVatState(true);
    _syncInclVatToggle();
    updateTotals();
}

/**
 * Banner an nou (D24) — resetează contorul la 1 pentru noul an.
 */
window.yearRolloverReset = function() {
    const seq = _seqRead();
    const newYear = new Date().getFullYear();
    _seqWrite({ ...seq, an: newYear, contor: 1 });
    document.getElementById('year-rollover-banner')?.remove();
    showToast(`Seria ${seq.serie}: contor resetat la 1 pentru ${newYear}.`, 'success');
};

/**
 * Banner an nou (D24) — continuă cu contorul existent pentru noul an.
 */
window.yearRolloverContinue = function() {
    const seq = _seqRead();
    const newYear = new Date().getFullYear();
    _seqWrite({ ...seq, an: newYear });
    document.getElementById('year-rollover-banner')?.remove();
    showToast(`Seria ${seq.serie}: continuă cu nr. ${seq.contor} pentru ${newYear}.`, 'info');
};

/** Verifică dacă secvența aparține unui an anterior → injectează banner D24. */
export function _checkYearRollover() {
    const seq  = _seqRead();
    const year = new Date().getFullYear();
    if (!seq.an || seq.an >= year) return; // nicio problemă

    // Evită duplicat
    if (document.getElementById('year-rollover-banner')) return;

    const banner = document.createElement('div');
    banner.id        = 'year-rollover-banner';
    banner.className = 'year-rollover-banner';
    banner.innerHTML = `
<p>
    <strong>An nou ${year} detectat.</strong>
    Seria <em>${_escapeHtml(seq.serie)}</em> are contorul la ${seq.contor} (an ${seq.an}).
    Alegeți cum să continuați numerotarea în ${year}.
</p>
<div class="banner-actions">
    <button type="button" class="button button-small button-secondary" data-click="window.yearRolloverContinue()">
        Continuă cu ${seq.contor}
    </button>
    <button type="button" class="button button-small" data-click="window.yearRolloverReset()">
        Resetează la 1
    </button>
</div>`;

    // Injectează sub header (primul copil al .container)
    const container = document.querySelector('.container');
    const header    = container?.querySelector('.header');
    if (header?.nextSibling) {
        container.insertBefore(banner, header.nextSibling);
    } else if (container) {
        container.appendChild(banner);
    }
}
