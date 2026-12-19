// Țară / județ / oraș pe furnizor și client: listele, București = sectoare, județul doar pentru RO. Mutate din script.js (beta-85).
import { ISO_3166_1_CODES, ROMANIAN_COUNTY_CODES } from './codes.js?v=0.9-beta-80';

// numele țării în română din browser, ca la județe: „Germania (DE)”; ordonate după nume
const _regionName = (() => { try { return new Intl.DisplayNames(['ro'], { type: 'region' }); } catch { return null; } })();
export const countryLabel = (code) => {
    let name = code;
    try { name = _regionName?.of(code) || code; } catch { /* cod necunoscut browserului */ }
    return name === code ? code : `${name} (${code})`;
};

export function createCountryOptions() {
    return Array.from(ISO_3166_1_CODES)
        .map(code => [code, countryLabel(code)])
        .sort((a, b) => a[1].localeCompare(b[1], 'ro'))
        .map(([code, label]) => `<option value="${code}" ${code === 'RO' ? 'selected' : ''}>${label}</option>`)
        .join('');
}

export function createCountyOptions() {
    return Array.from(ROMANIAN_COUNTY_CODES).map(code => {
        const label = code.replace('RO-', '');
        const counties = {
            'AB': 'Alba', 'AR': 'Arad', 'AG': 'Argeș', 'BC': 'Bacău', 'BH': 'Bihor', 
            'BN': 'Bistrița-Năsăud', 'BT': 'Botoșani', 'BV': 'Brașov', 'BR': 'Brăila', 
            'B': 'București', 'BZ': 'Buzău', 'CS': 'Caraș-Severin', 'CL': 'Călărași', 
            'CJ': 'Cluj', 'CT': 'Constanța', 'CV': 'Covasna', 'DB': 'Dâmbovița', 
            'DJ': 'Dolj', 'GL': 'Galați', 'GR': 'Giurgiu', 'GJ': 'Gorj', 'HR': 'Harghita', 
            'HD': 'Hunedoara', 'IL': 'Ialomița', 'IS': 'Iași', 'IF': 'Ilfov', 
            'MM': 'Maramureș', 'MH': 'Mehedinți', 'MS': 'Mureș', 'NT': 'Neamț', 
            'OT': 'Olt', 'PH': 'Prahova', 'SM': 'Satu Mare', 'SJ': 'Sălaj', 
            'SB': 'Sibiu', 'SV': 'Suceava', 'TR': 'Teleorman', 'TM': 'Timiș', 
            'TL': 'Tulcea', 'VS': 'Vaslui', 'VL': 'Vâlcea', 'VN': 'Vrancea'
        };
        return `<option value="${code}">${counties[label] || label} (${label})</option>`;
    }).join('');
}

export function initializeLocationSelectors() {
    // Replace country inputs with selects for both supplier and customer
    ['supplier', 'customer', 'delivery'].forEach(party => {
        const isDelivery = party === 'delivery';
        const countryInput = document.querySelector(`[name="${party}Country"]`);
        if (countryInput) {
            const select = document.createElement('select');
            select.className = 'form-input';
            select.name = countryInput.name;
            select.innerHTML = (isDelivery ? '<option value=""></option>' : '') + createCountryOptions();
            select.value = countryInput.dataset.xmlValue || countryInput.value || (isDelivery ? '' : 'RO');
            countryInput.parentNode?.replaceChild(select, countryInput);
        }

        const countyInput = document.querySelector(`[name="${party}CountrySubentity"]`);
        if (countyInput) {
            const select = document.createElement('select');
            select.className = 'form-input';
            select.name = countyInput.name;
            select.innerHTML = (isDelivery ? '<option value=""></option>' : '') + createCountyOptions();
            select.value = countyInput.dataset.xmlValue || countyInput.value || '';
            countyInput.parentNode?.replaceChild(select, countyInput);
        }
    });

    // Initialize location handlers for both parties
    setupPartyLocationHandlers('supplier');
    setupPartyLocationHandlers('customer');
    setupPartyLocationHandlers('delivery');
}

export function updateCountyVisibility(countrySelect, countySelect) {
    if (!countrySelect || !countySelect) return;
    const showCounty = countrySelect.value === 'RO';
    countySelect.style.display = showCounty ? 'block' : 'none';
    countySelect.required = showCounty;
    // livrare în afara RO: subdiviziunea ISO 3166-2 se scrie ca text (BR-RO-211)
    const other = countySelect.name === 'deliveryCountrySubentity' ? document.querySelector('[name="deliverySubdivision"]') : null;
    const showOther = !!other && !!countrySelect.value && !showCounty;
    if (other) other.style.display = showOther ? 'block' : 'none';
    // fără niciun câmp vizibil, eticheta „Județ” nu rămâne singură
    const group = countySelect.closest('.form-group');
    if (group) {
        group.style.display = (showCounty || showOther) ? '' : 'none';
        group.toggleAttribute('data-no-county', !(showCounty || showOther)); // pe mobil Orașul ia rândul întreg
    }
}

// București: orașul e întotdeauna SECTOR1..SECTOR6 (CIUS-RO), nu ce dă ANAF/XML-ul
// ("BUCURESTI SECTORUL 1", "Sector 1 Mun. București", "Sec. 1"...). Fallback: codul
// poștal bucureștean 0Sxxxx, unde S = sectorul.
export function bucharestSector(...texts) {
    for (const t of texts) {
        const m = String(t || '').match(/SEC(?:TOR(?:UL)?)?\.?\s*([1-6])(?!\d)/i);
        if (m) return `SECTOR${m[1]}`;
    }
    for (const t of texts) {
        const m = String(t || '').trim().match(/^0([1-6])\d{4}$/);
        if (m) return `SECTOR${m[1]}`;
    }
    return '';
}

export function setupPartyLocationHandlers(party) {
    const countrySelect = document.querySelector(`[name="${party}Country"]`);
    const countySelect = document.querySelector(`[name="${party}CountrySubentity"]`);
    const cityContainer = document.querySelector(`[name="${party}City"]`)?.parentNode;

    if (!countrySelect || !countySelect || !cityContainer) return;

    const handleLocationChange = () => {
        const isBucharest = countrySelect.value === 'RO' && countySelect.value === 'RO-B';
        const currentElement = cityContainer.querySelector('input, select');
        const isCurrentlySector = currentElement.tagName.toLowerCase() === 'select';

        if (isBucharest && !isCurrentlySector) {
            const sectorSelect = document.createElement('select');
            sectorSelect.className = 'form-input';
            sectorSelect.name = `${party}City`;
            sectorSelect.innerHTML = `
                <option value="">Selectați sectorul</option>
                <option value="SECTOR1">Sectorul 1</option>
                <option value="SECTOR2">Sectorul 2</option>
                <option value="SECTOR3">Sectorul 3</option>
                <option value="SECTOR4">Sectorul 4</option>
                <option value="SECTOR5">Sectorul 5</option>
                <option value="SECTOR6">Sectorul 6</option>
            `;

            // Try to preserve any existing sector value
            const sector = bucharestSector(currentElement.value);
            if (sector) sectorSelect.value = sector;

            cityContainer.replaceChild(sectorSelect, currentElement);
        } else if (!isBucharest && isCurrentlySector) {
            const cityInput = document.createElement('input');
            cityInput.type = 'text';
            cityInput.className = 'form-input';
            cityInput.name = `${party}City`;
            cityInput.value = '';
            cityContainer.replaceChild(cityInput, currentElement);
        }
    };

    // Set up event listeners
    countrySelect.addEventListener('change', () => {
        updateCountyVisibility(countrySelect, countySelect);
        handleLocationChange();
    });

    countySelect.addEventListener('change', handleLocationChange);

    // Initial setup
    updateCountyVisibility(countrySelect, countySelect);
    handleLocationChange();
}
