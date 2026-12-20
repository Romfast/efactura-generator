// Fișierele încărcate: un XML, ZIP sau mai multe XML-uri (bara laterală, fiecare cu starea lui), drag & drop.
// Mutat din script.js (beta-88, docs/plan-script-split.md pasul 7).
import JSZip from './vendor/jszip.mjs';
import { showToast } from './dom.js?v=0.9-beta-87';
import { _setXmlOrig } from './state.js?v=0.9-beta-88';
import { _currentXMLString } from './form.js?v=0.9-beta-97';
import { parseXML } from './xml-read.js?v=0.9-beta-97';

// PR-A14: Multi-XML bulk state
export let _multiXmlFiles = [];   // [{name, content, orig, dirty}]

export let _activeFileIdx = -1;   // index în _multiXmlFiles (-1 = single-file mode)

export let _loadingFile = false;  // suprimă dirty events cât timp parseXML populează formularul

// ZIP magic bytes: "PK\x03\x04" — local file header signature.
export async function isZipFile(file) {
    if (!file || file.size < 4) return false;
    const head = await file.slice(0, 4).arrayBuffer();
    const b = new Uint8Array(head);
    return b[0] === 0x50 && b[1] === 0x4B && b[2] === 0x03 && b[3] === 0x04;
}

// Încarcă un fișier (XML simplu sau ZIP cu un XML eFactura înăuntru).
// Detectează ZIP pe magic bytes (PK\x03\x04). Fallback la text() pentru XML.
export async function loadInvoiceFile(file) {
    if (!file) return;
    try {
        if (await isZipFile(file)) {
            const buf = await file.arrayBuffer();
            const zip = await JSZip.loadAsync(buf);
            const xmlEntries = Object.values(zip.files).filter(f => !f.dir && f.name.toLowerCase().endsWith('.xml'));
            if (xmlEntries.length === 0) {
                alert('Arhiva ZIP nu conține niciun fișier .xml.');
                return;
            }
            // Primul .xml din arhivă (sortat după nume pentru determinism).
            xmlEntries.sort((a, b) => a.name.localeCompare(b.name));
            const xmlContent = await xmlEntries[0].async('string');
            parseXML(xmlContent);
            _setXmlOrig({ name: xmlEntries[0].name.split('/').pop(), xml: xmlContent });
        } else {
            const xmlContent = await file.text();
            parseXML(xmlContent);
            _setXmlOrig({ name: file.name, xml: xmlContent });
        }
    } catch (err) {
        console.error('Eroare la încărcarea fișierului:', err);
        alert('Nu s-a putut încărca fișierul: ' + (err && err.message ? err.message : err));
    }
}

export function handleFileSelect(event) {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    if (files.length === 1) {
        loadInvoiceFile(files[0]);
    } else {
        loadMultipleFiles(Array.from(files));
    }
    // Reset input so same file(s) can be re-selected
    event.target.value = '';
}

/**
 * Citește conținutul text al unui fișier XML sau al primului XML dintr-un ZIP.
 * @param {File} file
 * @returns {Promise<string|null>} conținut XML sau null la eroare
 */
export async function _readFileContent(file) {
    try {
        if (await isZipFile(file)) {
            const buf = await file.arrayBuffer();
            const zip = await JSZip.loadAsync(buf);
            const xmlEntries = Object.values(zip.files)
                .filter(f => !f.dir && f.name.toLowerCase().endsWith('.xml'));
            if (xmlEntries.length === 0) return null;
            xmlEntries.sort((a, b) => a.name.localeCompare(b.name));
            return await xmlEntries[0].async('string');
        } else {
            return await file.text();
        }
    } catch (err) {
        console.error('_readFileContent:', file.name, err);
        return null;
    }
}

/**
 * Încarcă mai multe fișiere XML/ZIP în modul bulk.
 * - Citește fișierele async cu yield între ele (responsivitate UI).
 * - Aplică limitarea la 50 de fișiere, cu toast de avertizare.
 * - Afișează sidebar-ul și încarcă primul fișier în formular.
 * @param {File[]} files
 */
export async function loadMultipleFiles(files) {
    const MAX = 50;
    const existing = _multiXmlFiles.length;
    const available = Math.max(0, MAX - existing);
    let dropped = 0;

    if (files.length > available) {
        dropped = files.length - available;
        files = files.slice(0, available);
    }

    if (files.length === 0) {
        if (dropped > 0) {
            showToast(`Limita de ${MAX} fișiere atinsă — ${dropped} fișier(e) ignorat(e).`, 'warning');
        }
        return;
    }

    // Citire async cu yield între iterații
    const newEntries = [];
    for (const file of files) {
        const content = await _readFileContent(file);
        if (content !== null) {
            newEntries.push({ name: file.name, content, orig: content, dirty: false });
        }
        // yield pentru ca UI să rămână responsiv
        await new Promise(r => setTimeout(r, 0));
    }

    if (newEntries.length === 0) {
        showToast('Niciun fișier XML valid găsit.', 'error');
        return;
    }

    const wasEmpty = _multiXmlFiles.length === 0;
    _multiXmlFiles.push(...newEntries);

    if (dropped > 0) {
        showToast(`Limita de ${MAX} fișiere: ${dropped} fișier(e) ignorat(e).`, 'warning');
    }

    // Prima activare: dacă nu era niciun fișier activ sau era single-file mode
    if (wasEmpty) {
        _activeFileIdx = 0;
    }
    // Altfel păstrăm indexul activ curent

    _renderXmlSidebar();
    _activateFile(_activeFileIdx, false /* nu salva — tocmai am intrat în bulk mode */);
}

/**
 * Salvează starea curentă a formularului înapoi în _multiXmlFiles[idx].content.
 * Apelat înaintea switch-ului de fișier.
 */
export function _saveCurrentFileState() {
    if (_activeFileIdx < 0 || _activeFileIdx >= _multiXmlFiles.length) return;
    const xml = _currentXMLString();
    if (xml) {
        _multiXmlFiles[_activeFileIdx].content = xml;
    }
}

/**
 * Activează fișierul la indexul dat: parsează XML-ul în formular.
 * @param {number} idx
 * @param {boolean} [saveFirst=true] dacă să salveze starea fișierului activ înainte de switch
 */
export function _activateFile(idx, saveFirst = true) {
    if (idx < 0 || idx >= _multiXmlFiles.length) return;

    if (saveFirst && _activeFileIdx >= 0 && _activeFileIdx !== idx) {
        _saveCurrentFileState();
    }

    _activeFileIdx = idx;
    const entry = _multiXmlFiles[idx];

    _loadingFile = true;
    parseXML(entry.content);
    _setXmlOrig({ name: entry.name, xml: entry.orig ?? entry.content });
    // Suprimă dirty events generate de popularea formularului
    queueMicrotask(() => { _loadingFile = false; });

    _renderXmlSidebar();
}

/**
 * Marchează fișierul activ ca dirty (modificat).
 * Apelat din event delegation pe formularul de editare.
 */
export function _markActiveDirty() {
    if (_loadingFile) return;
    if (_activeFileIdx < 0 || _activeFileIdx >= _multiXmlFiles.length) return;
    if (_multiXmlFiles[_activeFileIdx].dirty) return; // deja marcat
    _multiXmlFiles[_activeFileIdx].dirty = true;
    _updateSidebarItem(_activeFileIdx);
}

/** Redă întregul sidebar cu lista de fișiere. */
export function _renderXmlSidebar() {
    const hasBulk = _multiXmlFiles.length >= 2;
    document.body.classList.toggle('has-xml-sidebar', hasBulk);

    if (!hasBulk) {
        const old = document.getElementById('xml-sidebar');
        if (old) old.remove();
        return;
    }

    let sidebar = document.getElementById('xml-sidebar');
    if (!sidebar) {
        sidebar = document.createElement('div');
        sidebar.id = 'xml-sidebar';
        sidebar.setAttribute('role', 'navigation');
        sidebar.setAttribute('aria-label', 'Fișiere XML');
        document.body.insertBefore(sidebar, document.body.firstChild);
    }

    sidebar.innerHTML = '';

    // Header
    const hdr = document.createElement('div');
    hdr.className = 'xml-sidebar-header';
    hdr.textContent = `Fișiere (${_multiXmlFiles.length})`;
    sidebar.appendChild(hdr);

    // Items
    const list = document.createElement('ul');
    list.className = 'xml-sidebar-list';
    _multiXmlFiles.forEach((entry, idx) => {
        const li = _buildSidebarItem(entry, idx);
        list.appendChild(li);
    });
    sidebar.appendChild(list);
}

/** Construiește un <li> pentru un fișier din sidebar. */
export function _buildSidebarItem(entry, idx) {
    const li = document.createElement('li');
    li.className = 'xml-sidebar-item' + (idx === _activeFileIdx ? ' is-active' : '');
    li.dataset.idx = idx;
    li.title = entry.name;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'xml-sidebar-item-name';
    nameSpan.textContent = entry.name;

    const dirtyDot = document.createElement('span');
    dirtyDot.className = 'xml-sidebar-dirty' + (entry.dirty ? ' is-dirty' : '');
    dirtyDot.title = entry.dirty ? 'Modificat (nesalvat)' : '';
    dirtyDot.setAttribute('aria-hidden', 'true');

    li.appendChild(nameSpan);
    li.appendChild(dirtyDot);

    li.addEventListener('click', () => {
        if (idx === _activeFileIdx) return;
        _activateFile(idx, true);
    });

    return li;
}

/** Actualizează doar un item din sidebar (fără re-render complet). */
export function _updateSidebarItem(idx) {
    const sidebar = document.getElementById('xml-sidebar');
    if (!sidebar) return;
    const list = sidebar.querySelector('.xml-sidebar-list');
    if (!list) return;
    const items = list.querySelectorAll('.xml-sidebar-item');
    if (!items[idx]) return;
    const entry = _multiXmlFiles[idx];
    const old = items[idx];
    const replacement = _buildSidebarItem(entry, idx);
    list.replaceChild(replacement, old);
}

// Expune pe window pentru butonul "Salvează XML" în bulk mode
window.saveCurrentFileAndMark = function() {
    if (_activeFileIdx < 0) return;
    _saveCurrentFileState();
    _multiXmlFiles[_activeFileIdx].dirty = false;
    _updateSidebarItem(_activeFileIdx);
};

// Drag-and-drop: acceptă XML sau ZIP la drop pe oriunde în pagină.
export function setupDragAndDrop() {
    const target = document.body;
    const prevent = (e) => { e.preventDefault(); e.stopPropagation(); };
    ['dragenter', 'dragover'].forEach(ev => {
        target.addEventListener(ev, (e) => {
            if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
                prevent(e);
                e.dataTransfer.dropEffect = 'copy';
                target.classList.add('drag-over');
            }
        });
    });
    ['dragleave', 'dragend'].forEach(ev => {
        target.addEventListener(ev, (e) => {
            if (e.target === target) target.classList.remove('drag-over');
        });
    });
    target.addEventListener('drop', (e) => {
        if (!e.dataTransfer || !e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
        prevent(e);
        target.classList.remove('drag-over');
        const files = Array.from(e.dataTransfer.files);
        if (files.length === 1) {
            loadInvoiceFile(files[0]);
        } else {
            loadMultipleFiles(files);
        }
    });
}
