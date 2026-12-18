import { InvoiceFormatter } from './formatter.js?v=0.9-beta-70';
import { parseStrictOr } from './numeric.js?v=0.9-beta-70';
import { getBranding } from './branding.js?v=0.9-beta-72';
// escapare locală: editorul nu depinde de js/app/ (merge și dacă modulul e blocat)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// șabloanele de tipărire (relative la pagină); js/app/pwa.js le păstrează și pentru folosirea fără internet
export const TEMPLATES = {
    standard: './templates/print.html?v=0.9-beta-75',
    compact: './templates/print-compact.html?v=0.9-beta-75'
};

export class InvoicePrintHandler {
    constructor() {
        this.printWindow = null;
        this.formatter = new InvoiceFormatter();
        this.templates = TEMPLATES;
        this.currentTemplate = 'standard';
    }

    setTemplate(templateName) {
        if (this.templates[templateName]) {
            this.currentTemplate = templateName;
        }
    }    

    collectInvoiceData() {
        return {
            // Basic details
            invoiceNumber: document.querySelector('[name="invoiceNumber"]').value,
            issueDate: document.querySelector('[name="issueDate"]').value,
            dueDate: document.querySelector('[name="dueDate"]').value,
            documentCurrencyCode: document.querySelector('[name="documentCurrencyCode"]').value.toUpperCase() || 'RON',
            taxCurrencyCode: document.querySelector('[name="taxCurrencyCode"]').value.toUpperCase(),
            exchangeRate: document.querySelector('[name="exchangeRate"]')?.value || '1',

            // Supplier details
            supplier: {
                name: document.querySelector('[name="supplierName"]').value,
                vat: document.querySelector('[name="supplierVAT"]').value,
                companyId: document.querySelector('[name="supplierCompanyId"]').value,
                address: document.querySelector('[name="supplierAddress"]').value,
                city: document.querySelector('[name="supplierCity"]').value,
                county: document.querySelector('[name="supplierCountrySubentity"]').value,
                country: document.querySelector('[name="supplierCountry"]').value,
                phone: document.querySelector('[name="supplierPhone"]').value,
                contactName: document.querySelector('[name="supplierContactName"]').value,
                email: document.querySelector('[name="supplierEmail"]').value                
            },

            // Customer details
            customer: {
                name: document.querySelector('[name="customerName"]').value,
                vat: document.querySelector('[name="customerVAT"]').value,
                companyId: document.querySelector('[name="customerCompanyId"]').value,
                address: document.querySelector('[name="customerAddress"]').value,
                city: document.querySelector('[name="customerCity"]').value,
                county: document.querySelector('[name="customerCountrySubentity"]').value,
                country: document.querySelector('[name="customerCountry"]').value,
                phone: document.querySelector('[name="customerPhone"]').value,
                contactName: document.querySelector('[name="customerContactName"]').value,
                email: document.querySelector('[name="customerEmail"]').value
            },

            // Line items with formatted values
            items: Array.from(document.querySelectorAll('.line-item')).map((item, index) => ({
                number: index + 1,
                description: item.querySelector('[name^="description"]').value,
                quantity: this.formatter.formatQuantity(item.querySelector('[name^="quantity"]').value),
                unit: item.querySelector('[name^="unit"]').value,
                price: this.formatter.formatCurrency(item.querySelector('[name^="price"]').value),
                vatRate: this.formatter.formatCurrency(item.querySelector('[name^="vatRate"]').value),
                // Reducerea de pe linie; '' cand lipseste, ca sa ascundem coloana
                discount: (v => this.formatter.parseCurrency(v) ? this.formatter.formatCurrency(v) : '')(item.querySelector('[name^="lineDiscount"]')?.value || '0'),
                // Totalul liniei asa cum il afiseaza formularul (cant x pret - reducere)
                totalAmount: item.querySelector('.line-total-value').textContent
            })),

            // Note
            note: document.querySelector('[name="invoiceNote"]')?.value,

            // Livrare
            delivery: this.collectDelivery(),

            // Get totals directly from the display elements
            totals: {
                subtotal: document.getElementById('subtotal').textContent,
                allowances: document.getElementById('totalAllowances').textContent,
                charges: document.getElementById('totalCharges').textContent,
                netAmount: document.getElementById('netAmount').textContent,
                vat: document.getElementById('vat').textContent,
                total: document.getElementById('total').textContent
            },

            // Logo, certificări și modelul (din browser, nu din XML)
            branding: getBranding(),

            // VAT Breakdown
            vatBreakdown: Array.from(document.querySelectorAll('.vat-row')).map(row => ({
                type: row.querySelector('.vat-type').value,
                rate: row.querySelector('.vat-rate').value,
                base: row.querySelector('.vat-base').value,
                amount: row.querySelector('.vat-amount').value
            }))
        };
    }

    collectDelivery() {
        const v = (n) => (document.querySelector(`[name="${n}"]`)?.value || '').trim();
        const country = v('deliveryCountry');
        const county = country === 'RO' ? v('deliveryCountrySubentity') : v('deliverySubdivision');
        const address = [v('deliveryAddress'), v('deliveryCity'), county, v('deliveryPostalZone'), country].filter(Boolean).join(', ');
        return { date: v('deliveryDate'), name: v('deliveryName'), address };
    }

    createPartyHTML(party) {
        return `
            <p><strong>${esc(party.name)}</strong></p>
            <p>CUI: ${esc(party.vat)}</p>
            <p>Nr. Reg. Com.: ${esc(party.companyId)}</p>
            <p>${esc(party.address)}</p>
            <p>${esc(party.city)}${party.county ? ', ' + esc(party.county) : ''}</p>
            <p>${esc(party.country)}</p>
            ${party.phone ? `<p>Tel: ${esc(party.phone)}</p>` : ''}
            ${party.contactName ? `<p>Contact: ${esc(party.contactName)}</p>` : ''}
            ${party.email ? `<p>Email: ${esc(party.email)}</p>` : ''}
        `;
    }

    getVATTypeLabel(type) {
        const labels = {
            'S': 'Standard',
            'AE': 'Taxare Inversă',
            'O': 'Neplătitor TVA',
            'Z': 'Cotă 0%',
            'E': 'Scutit'
        };
        return labels[type] || type;
    }

    async print() {
        try {
            // Collect all the data
            const invoiceData = this.collectInvoiceData();

            // Open new window and load the selected print template
            this.printWindow = window.open(
                this.templates[this.currentTemplate], 
                '_blank', 
                'width=800,height=600'
            );
            
            // Wait for the window to load
            await new Promise(resolve => {
                this.printWindow.onload = resolve;
            });

            // Generate QR code
            const qrData = {
                invoiceNumber: invoiceData.invoiceNumber,
                issueDate: invoiceData.issueDate,
                supplier: invoiceData.supplier.name,
                customer: invoiceData.customer.name,
                total: this.formatter.parseCurrency(invoiceData.totals.total)
            };

            const qrElement = this.printWindow.document.getElementById('qrcode');
            if (qrElement) {
                new this.printWindow.QRCode(qrElement, {
                    text: JSON.stringify(qrData),
                    width: 100,
                    height: 100,
                    colorDark: "#2563eb",
                    colorLight: "#ffffff",
                    correctLevel: this.printWindow.QRCode.CorrectLevel.L
                });
            }

            // Populate the template with data
            this.populatePrintWindow(invoiceData);
            // logo/certificări (data URL) încărcate înainte de dialogul de tipărire
            await Promise.all([...this.printWindow.document.images].map(img => img.decode().catch(() => {})));

            // Print the window
            this.printWindow.print();

            // Clean up
            this.printWindow.onafterprint = () => {
                this.printWindow.close();
                this.printWindow = null;
            };

        } catch (error) {
            console.error('Print failed:', error);
            if (this.printWindow) {
                this.printWindow.close();
                this.printWindow = null;
            }
            alert('A apărut o eroare la printare. Vă rugăm să încercați din nou.');
        }
    }

    /**
     * Logo și certificări în fereastra de tipărire, după model (aceeași așezare ca în js/pdf.js):
     * clasic: logo deasupra titlului, certificări în subsol; antet: logo stânga, titlul dreapta,
     * certificări în antet, sub logo și titlu, deasupra liniei albastre; centrat: logo și titlu centrate, certificări centrate în subsol.
     * Subsolul e `position: fixed` la tipărire, deci se repetă pe fiecare pagină.
     */
    applyBranding(doc, b) {
        if (!b || (!b.logo && !b.certs.length)) return;
        doc.body.classList.add('model-' + b.model);
        const style = doc.createElement('style');
        style.textContent = `
            .print-logo { display: block; max-width: 60mm; max-height: 18mm; width: auto; height: auto; margin-bottom: 6px; }
            .print-certs { display: flex; gap: 3mm; align-items: center; flex-wrap: wrap; }
            .print-certs img { height: 15mm; width: auto; }
            .model-centrat .invoice-header { grid-template-columns: calc(100px + 2rem) 1fr auto; }
            .model-centrat .invoice-header::before { content: ''; }
            .model-centrat .invoice-header > :first-child { align-items: center; text-align: center; }
            .model-centrat .print-logo { margin-left: auto; margin-right: auto; }
            .model-antet .invoice-header { grid-template-columns: auto 1fr auto; align-items: center; }
            .model-antet .invoice-header > .print-logo { margin: 0; }
            .model-antet .invoice-header > div:not(.qr-section) { text-align: right; align-items: flex-end; }
            /* compact trage QR-ul peste titlu (margin-left: -3rem); cu titlul la dreapta ar acoperi textul */
            .model-antet .qr-section { margin-left: 1rem; }
            /* certificările: rândul 2 al antetului, sub logo și titlu, lângă QR, deasupra liniei */
            .model-antet .invoice-header > .qr-section { grid-column: 3; grid-row: 1 / span 2; }
            .model-antet .invoice-header > .print-certs { grid-column: 1 / 3; grid-row: 2; }
            .print-certs-footer { margin-top: 1rem; padding-top: 2mm; border-top: 1px solid #e2e8f0; }
            .model-centrat .print-certs-footer { justify-content: center; }
            .print-wrap { width: 100%; border-collapse: collapse; }
            .print-wrap > tbody > tr > td, .print-wrap > tfoot > tr > td { padding: 0; }
            .print-foot-space { height: 20mm; }
            @media screen { .print-foot-space { display: none; } }
            @media print {
                .print-certs-footer { position: fixed; left: 0; right: 0; bottom: 0; margin: 0; background: #fff; }
            }`;
        doc.head.appendChild(style);

        const header = doc.querySelector('.invoice-header');
        if (b.logo && header) {
            const img = doc.createElement('img');
            img.className = 'print-logo';
            img.alt = 'Logo';
            img.src = b.logo;
            if (b.model === 'antet') header.prepend(img);
            else header.firstElementChild.prepend(img);
        }
        if (b.certs.length) {
            const certs = doc.createElement('div');
            certs.className = 'print-certs';
            certs.innerHTML = b.certs.map((c, i) => `<img src="${esc(c)}" alt="Certificare ${i + 1}">`).join('');
            if (b.model === 'antet' && header) header.appendChild(certs);
            else {
                // subsol pe fiecare pagină: rândul fix (position: fixed se repetă la tipărire) + un tfoot gol
                // care se repetă și el și ține loc, ca tabelul de articole să nu intre sub certificări
                certs.classList.add('print-certs-footer');
                const container = doc.querySelector('.invoice-container');
                if (container) {
                    const wrap = doc.createElement('table');
                    wrap.className = 'print-wrap';
                    wrap.innerHTML = '<tbody><tr><td></td></tr></tbody><tfoot><tr><td><div class="print-foot-space"></div></td></tr></tfoot>';
                    container.before(wrap);
                    wrap.querySelector('td').appendChild(container);
                    container.appendChild(certs);
                } else doc.body.appendChild(certs);
            }
        }
    }

    populatePrintWindow(data) {
        if (!this.printWindow) return;

        const doc = this.printWindow.document;

        // Basic details
        doc.getElementById('print-invoice-number').textContent = data.invoiceNumber;
        doc.getElementById('print-issue-date').textContent = data.issueDate;
        doc.getElementById('print-due-date').textContent = data.dueDate;
        doc.getElementById('print-document-currency').textContent = data.documentCurrencyCode;
        
        // Currency information
        const taxCurrencyContainer = doc.getElementById('print-tax-currency-container');
        if (data.taxCurrencyCode && data.taxCurrencyCode !== data.documentCurrencyCode) {
            taxCurrencyContainer.style.display = 'block';
            doc.getElementById('print-tax-currency').textContent = data.taxCurrencyCode;
            doc.getElementById('print-exchange-rate').textContent = this.formatter.formatNumber(data.exchangeRate);
        }

        this.applyBranding(doc, data.branding);

        // Party details
        doc.getElementById('print-supplier-details').innerHTML = this.createPartyHTML(data.supplier);
        doc.getElementById('print-customer-details').innerHTML = this.createPartyHTML(data.customer);

        // Note
        if (data.note) {
            const noteSection = doc.getElementById('print-note');
            noteSection.style.display = 'block';
            noteSection.querySelector('div').textContent = data.note;
        }

        // Livrare: bloc afisat doar daca exista date
        const dl = data.delivery;
        if (dl && (dl.date || dl.name || dl.address)) {
            doc.getElementById('print-delivery').style.display = 'block';
            doc.getElementById('print-delivery-text').textContent = [dl.date && `Data: ${dl.date}`, dl.name, dl.address].filter(Boolean).join(' | ');
        }

        // Line items - use formatted values from data
        const hasDiscount = data.items.some(i => i.discount);
        const priceTh = doc.querySelector('.items-table thead th:nth-child(5)');
        if (hasDiscount) priceTh.insertAdjacentHTML('afterend', '<th>Reducere</th>');
        // Prețuri cu TVA inclus: prețul fără TVA rămâne, plus coloana „Preț cu TVA”
        const incl = !!data.pricesInclVat;
        if (incl) {
            priceTh.textContent = 'Preț fără TVA';
            priceTh.insertAdjacentHTML('afterend', '<th>Preț cu TVA</th>');
            doc.querySelector('.items-table thead th:last-child').textContent = 'Total fără TVA';
        }
        doc.getElementById('print-items').innerHTML = data.items.map(item => `
            <tr>
                <td>${esc(item.number)}</td>
                <td>${esc(item.description)}</td>
                <td>${esc(item.unit)}</td>
                <td class="number-cell">${esc(item.quantity)}</td>
                <td class="number-cell">${esc(item.price)}</td>
                ${incl ? `<td class="number-cell">${esc(item.priceGross)}</td>` : ''}
                ${hasDiscount ? `<td class="number-cell">${item.discount ? '-' + esc(item.discount) : ''}</td>` : ''}
                <td class="number-cell">${esc(item.vatRate)}%</td>
                <td class="number-cell">${esc(item.totalAmount)}</td>
            </tr>
        `).join('');

        // Totals - use values directly from display
        doc.getElementById('print-subtotal').textContent = data.totals.subtotal;
        doc.getElementById('print-allowances').textContent = data.totals.allowances;
        doc.getElementById('print-charges').textContent = data.totals.charges;
        doc.getElementById('print-net-amount').textContent = data.totals.netAmount;
        doc.getElementById('print-total').textContent = data.totals.total;

        // VAT Breakdown - use values directly from display
        doc.getElementById('print-vat-breakdown').innerHTML = data.vatBreakdown.map(vat => `
            <div>${esc(this.getVATTypeLabel(vat.type))}</div>
            <div>${esc(vat.rate)}%</div>
            <div>${esc(vat.base)}</div>
            <div>${esc(vat.amount)}</div>
        `).join('');

        // VAT totals
        doc.getElementById('print-vat-currency-main').textContent = data.documentCurrencyCode;
        doc.getElementById('print-vat-main').textContent = data.totals.vat;

        const secondaryVatRow = doc.getElementById('print-vat-secondary');
        if (data.taxCurrencyCode && data.taxCurrencyCode !== data.documentCurrencyCode) {
            secondaryVatRow.style.display = 'flex';
            doc.getElementById('print-vat-currency-secondary').textContent = data.taxCurrencyCode;
            const vatInTaxCurrency = parseStrictOr(data.totals.vat).times(parseStrictOr(data.exchangeRate, '1')).round(2, 1);
            doc.getElementById('print-vat-secondary-amount').textContent = 
                this.formatter.formatCurrency(vatInTaxCurrency);
        }
    }
}