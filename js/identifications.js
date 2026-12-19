// Identificatori pe articol (cod vânzător / cumpărător / standard, clasificare CPV…): HTML, citire din XML, scriere în XML, validare. Mutate din script.js (beta-85).
import { XML_NAMESPACES, IDENTIFICATION_TYPES } from './codes.js?v=0.9-beta-80';
import { createXMLElement } from './xml.js?v=0.9-beta-80';
import { _escapeHtml } from './dom.js?v=0.9-beta-87';

export function createIdentificationHTML(index, type, value = '', schemeId = '') {
    const typeInfo = IDENTIFICATION_TYPES[type];
    const id = `${type.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    if (type === 'COMMODITY') {
        return `
            <div class="identification-row" data-type="${type}" data-id="${id}">
                <div class="identification-content">
                    <select class="form-input scheme-select" name="scheme_${id}">
                        ${typeInfo.schemes.map(scheme => 
                            `<option value="${scheme.id}" ${scheme.id === schemeId ? 'selected' : ''}>
                                ${scheme.name}
                            </option>`
                        ).join('')}
                    </select>
                    <input type="text" class="form-input" name="value_${id}" 
                           value="${_escapeHtml(value)}" placeholder="${typeInfo.label}">
                    <button type="button" class="button button-small button-danger delete-identification" 
                            data-click="removeIdentification('${id}')">✕</button>
                </div>
            </div>`;
    }
    
    return `
        <div class="identification-row" data-type="${type}" data-id="${id}">
            <div class="identification-content">
                ${type === 'STANDARD' ? `<input type="hidden" name="scheme_${id}" value="0160">` : ''}
                <input type="text" class="form-input" name="value_${id}" 
                       value="${_escapeHtml(value)}" placeholder="${typeInfo.label}">
                <button type="button" class="button button-small button-danger delete-identification" 
                        data-click="removeIdentification('${id}')">✕</button>
            </div>
        </div>`;
}

window.addIdentification = function(lineItemIndex, type) {
    const container = document.querySelector(`#identifications${lineItemIndex}`);
    if (container) {
        container.insertAdjacentHTML('beforeend', createIdentificationHTML(lineItemIndex, type));
        validateIdentifications(lineItemIndex);
    }
}

window.removeIdentification = function(id) {
    const element = document.querySelector(`[data-id="${id}"]`);
    if (element) {
        const lineItem = element.closest('.line-item');
        element.remove();
        if (lineItem) {
            validateIdentifications(parseInt(lineItem.dataset.index));
        }
    }
};


// Update XML parsing
export function parseIdentifications(itemElement, lineItemIndex) {
    // console.log("Parsing identifications for line", lineItemIndex);

    const container = document.querySelector(`#identifications${lineItemIndex}`);
    if (!container) return;

    const listContainer = container.querySelector('.identifications-list');
    listContainer.innerHTML = '';

    // Parse BuyersItemIdentification
    const buyersId = itemElement.querySelector('cac\\:BuyersItemIdentification cbc\\:ID, BuyersItemIdentification ID');
    if (buyersId) {
        listContainer.insertAdjacentHTML('beforeend',
            createIdentificationHTML(lineItemIndex, 'BUYERS', buyersId.textContent)
        );
    }

    // Parse SellersItemIdentification
    const sellersId = itemElement.querySelector('cac\\:SellersItemIdentification cbc\\:ID, SellersItemIdentification ID');
    if (sellersId) {
        listContainer.insertAdjacentHTML('beforeend',
            createIdentificationHTML(lineItemIndex, 'SELLERS', sellersId.textContent)
        );
    }

    // Parse StandardItemIdentification
    const standardId = itemElement.querySelector('cac\\:StandardItemIdentification cbc\\:ID, StandardItemIdentification ID');
    if (standardId) {
        listContainer.insertAdjacentHTML('beforeend',
            createIdentificationHTML(lineItemIndex, 'STANDARD', standardId.textContent)
        );
    }

    // Parse CommodityClassifications
    const commodityClassifications = itemElement.querySelectorAll('cac\\:CommodityClassification cbc\\:ItemClassificationCode, CommodityClassification ItemClassificationCode');
    commodityClassifications.forEach(classification => {
        const listId = classification.getAttribute('listID') || 'CV';
        const code = classification.textContent;
        if (code && listId) {
            listContainer.insertAdjacentHTML('beforeend',
                createIdentificationHTML(lineItemIndex, 'COMMODITY', code, listId)
            );
        }
    });
}

// Update XML saving
export function saveIdentificationsToXML(xmlDoc, itemElement, lineItemIndex) {
    const container = document.querySelector(`#identifications${lineItemIndex}`);
    if (!container) return;

    container.querySelectorAll('.identification-row').forEach(row => {
        const type = row.dataset.type;
        const id = row.dataset.id;
        const schemeInput = document.querySelector(`[name="scheme_${id}"]`);
        const valueInput = document.querySelector(`[name="value_${id}"]`);

        if (!valueInput?.value) return;

        if (type === 'COMMODITY') {
            const schemeSelect = document.querySelector(`[name="scheme_${id}"]`);
            if (!schemeSelect) return;

            const identificationElement = createXMLElement(xmlDoc, XML_NAMESPACES.cac, 'cac:CommodityClassification');
            const idElement = createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 'cbc:ItemClassificationCode', valueInput.value);
            idElement.setAttribute('listID', schemeSelect.value);
            identificationElement.appendChild(idElement);
            itemElement.appendChild(identificationElement);
        } else {
            const typeInfo = IDENTIFICATION_TYPES[type];
            const identificationElement = createXMLElement(xmlDoc, XML_NAMESPACES.cac, `cac:${typeInfo.xmlTag}`);
            const idElement = createXMLElement(xmlDoc, XML_NAMESPACES.cbc, 'cbc:ID', valueInput.value);
            
            if (type === 'STANDARD') {
                idElement.setAttribute('schemeID', '0160');
            }
            
            identificationElement.appendChild(idElement);
            itemElement.appendChild(identificationElement);
        }
    });
}


// Add validation
export function validateIdentifications(lineItemIndex) {
    const container = document.querySelector(`#identifications${lineItemIndex}`);
    if (!container) return true;

    let isValid = true;
    container.querySelectorAll('.identification-row').forEach(row => {
        const type = row.dataset.type;
        const id = row.dataset.id;
        const input = row.querySelector(`[name="value_${id}"]`);
        
        if (type === 'COMMODITY') {
            const scheme = row.querySelector('.scheme-select').value;
            if (scheme === 'TSP' && !/^\d{8}-\d$/.test(input.value)) {
                input.classList.add('invalid');
                isValid = false;
            } else if (scheme === 'STI' && !/^\d{8}$/.test(input.value)) {
                input.classList.add('invalid');
                isValid = false;
            } else {
                input.classList.remove('invalid');
            }
        }
    });
    
    return isValid;
}
