// Numerotarea facturilor: serie + an + contor, în localStorage (efactura.sequence.v1; backup.js o copiază).
// Fără DOM: fereastra ⚙ Numerotare rămâne în script.js.
import { getJSON, setJSON } from './storage.js?v=0.9-beta-76';

const SEQ_KEY = 'efactura.sequence.v1';
const SEQ_DEFAULT = { serie: 'RFT', an: new Date().getFullYear(), contor: 1, includeAn: true, cifre: 4 };

/** Citește secvența curentă din localStorage. */
export function _seqRead() {
    const stored = getJSON(SEQ_KEY, null);
    return { ...SEQ_DEFAULT, ...stored };
}

/** Salvează secvența în localStorage. */
export function _seqWrite(seq) {
    setJSON(SEQ_KEY, seq);
}

/** După salvarea XML: dacă factura are exact numărul următor din serie, îl consumă. */
export function _seqAdvanceIfUsed(invoiceNumber) {
    const seq = _seqRead();
    if ((invoiceNumber || '').trim() === _seqFormat(seq)) _seqWrite({ ...seq, contor: (parseInt(seq.contor) || 1) + 1 });
}

/**
 * Formatează un număr de factură din secvență.
 * Cu includeAn=true:  "{serie} {an}{pad}"  → ex. "RFT 20260042"
 * Cu includeAn=false: "{serie} {pad}"      → ex. "RFT 0042"
 */
export function _seqFormat(seq) {
    const cifre  = Math.max(1, Math.min(8, parseInt(seq.cifre) || 4));
    const pad    = String(seq.contor).padStart(cifre, '0');
    const serie  = (seq.serie || 'RFT').trim();
    const an     = seq.an || new Date().getFullYear();
    return seq.includeAn
        ? `${serie} ${an}${pad}`
        : `${serie} ${pad}`;
}
