// Date pentru E6 Rapoarte (tests/app-rapoarte.spec.ts și testele de așezare).
// Firma din profil: FURNIZOR TEST SRL RO76543210. Facturi UBL minime, cu sumele date exact (șiruri).
import type { Page } from '@playwright/test';

type Line = [rate: string, base: string, vat: string];
export type Inv = {
  number: string; date: string; lines: Line[];
  cur?: string; ronVat?: string; type?: '380' | '381'; ref?: string;
  customer?: string; cui?: string;     // clientul (emise)
  supplier?: string; scui?: string;    // furnizorul (primite: altcineva, clientul = firma)
};

const FIRM = { name: 'FURNIZOR TEST SRL', cui: 'RO76543210' };
const cents = (s: string) => Math.round(Number(s) * 100);
const amt = (c: number) => (c / 100).toFixed(2);

const party = (name: string, cui: string) => `<cac:Party><cac:PartyName><cbc:Name>${name}</cbc:Name></cac:PartyName>
<cac:PostalAddress><cbc:StreetName>Str. Test 1</cbc:StreetName><cbc:CityName>Cluj-Napoca</cbc:CityName><cbc:CountrySubentity>RO-CJ</cbc:CountrySubentity><cac:Country><cbc:IdentificationCode>RO</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
<cac:PartyTaxScheme><cbc:CompanyID>${cui}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
<cac:PartyLegalEntity><cbc:RegistrationName>${name}</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party>`;

export function ubl(o: Inv): string {
  const cur = o.cur || 'RON';
  const net = o.lines.reduce((a, l) => a + cents(l[1]), 0);
  const vat = o.lines.reduce((a, l) => a + cents(l[2]), 0);
  const sup = o.supplier ? party(o.supplier, o.scui || '') : party(FIRM.name, FIRM.cui);
  const cus = o.supplier ? party(FIRM.name, FIRM.cui) : party(o.customer || 'CLIENT TEST SRL', o.cui ?? 'RO12345674');
  const subs = o.lines.map(([r, b, v]) => `<cac:TaxSubtotal><cbc:TaxableAmount currencyID="${cur}">${b}</cbc:TaxableAmount><cbc:TaxAmount currencyID="${cur}">${v}</cbc:TaxAmount>
<cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${r}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>`).join('');
  const lines = o.lines.map(([r, b], i) => `<cac:InvoiceLine><cbc:ID>${i + 1}</cbc:ID><cbc:InvoicedQuantity unitCode="H87">1</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="${cur}">${b}</cbc:LineExtensionAmount>
<cac:Item><cbc:Name>Produs ${i + 1}</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${r}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item>
<cac:Price><cbc:PriceAmount currencyID="${cur}">${b}</cbc:PriceAmount></cac:Price></cac:InvoiceLine>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:efactura.mfinante.ro:CIUS-RO:1.0.1</cbc:CustomizationID>
<cbc:ID>${o.number}</cbc:ID><cbc:IssueDate>${o.date}</cbc:IssueDate><cbc:InvoiceTypeCode>${o.type || '380'}</cbc:InvoiceTypeCode>
<cbc:DocumentCurrencyCode>${cur}</cbc:DocumentCurrencyCode>${cur !== 'RON' && o.ronVat ? '<cbc:TaxCurrencyCode>RON</cbc:TaxCurrencyCode>' : ''}
${o.ref ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${o.ref}</cbc:ID></cac:InvoiceDocumentReference></cac:BillingReference>` : ''}
<cac:AccountingSupplierParty>${sup}</cac:AccountingSupplierParty><cac:AccountingCustomerParty>${cus}</cac:AccountingCustomerParty>
<cac:TaxTotal><cbc:TaxAmount currencyID="${cur}">${amt(vat)}</cbc:TaxAmount>${subs}</cac:TaxTotal>
${cur !== 'RON' && o.ronVat ? `<cac:TaxTotal><cbc:TaxAmount currencyID="RON">${o.ronVat}</cbc:TaxAmount></cac:TaxTotal>` : ''}
<cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="${cur}">${amt(net)}</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="${cur}">${amt(net)}</cbc:TaxExclusiveAmount>
<cbc:TaxInclusiveAmount currencyID="${cur}">${amt(net + vat)}</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="${cur}">${amt(net + vat)}</cbc:PayableAmount></cac:LegalMonetaryTotal>
${lines}</Invoice>`;
}

const mm = (n: number) => String(n).padStart(2, '0');

/**
 * Trimestrul care începe cu luna `m0` (1, 4, 7, 10) din anul `y`. Sumele în RON, calculate de mână:
 * emise în trimestru: 4 (o factură EUR cu curs, o notă de credit 381) + una EUR fără curs + una înainte de trimestru;
 * primite: 2 în trimestru + una înainte. Rezultatul în `EXPECT`.
 */
export function quarterData(y: number, m0: number) {
  const d = (k: number, day: string) => `${y}-${mm(m0 + k)}-${day}`;
  const before = m0 === 1 ? `${y - 1}-12-28` : `${y}-${mm(m0 - 1)}-28`;
  const emise: Inv[] = [
    { number: 'TST 1001', date: d(0, '05'), lines: [['21.00', '100.10', '21.02'], ['11.00', '0.20', '0.02']] },
    { number: 'TST 1002', date: d(1, '12'), customer: 'BETA SERV SRL', cui: 'RO23456781', lines: [['21.00', '1000.00', '210.00']] },
    // EUR cu TVA în RON: cursul = 104.53 / 21 → bază 497,76, TVA 104,53, total 602,29
    { number: 'TST 1003', date: d(1, '20'), customer: 'GAMA COM SRL', cui: 'RO34567898', cur: 'EUR', ronVat: '104.53', lines: [['21.00', '100.00', '21.00']] },
    { number: 'TST 1004', date: d(2, '01'), customer: 'GAMA COM SRL', cui: 'RO34567898', cur: 'EUR', lines: [['21.00', '10.00', '2.10']] },
    { number: 'TST 1005', date: d(2, '10'), type: '381', ref: 'TST 1001', lines: [['21.00', '50.00', '10.50']] },
    { number: 'TST 0999', date: before, lines: [['21.00', '500.00', '105.00']] },
  ];
  const primite: Inv[] = [
    { number: 'FE 1', date: d(0, '15'), supplier: 'ALFA DISTRIBUTIE SRL', scui: 'RO45678905', lines: [['21.00', '200.00', '42.00'], ['11.00', '0.10', '0.01']] },
    { number: 'FE 2', date: d(2, '18'), supplier: 'ALFA DISTRIBUTIE SRL', scui: 'RO45678905', lines: [['21.00', '0.30', '0.06']] },
    { number: 'FE 0', date: before, supplier: 'ALFA DISTRIBUTIE SRL', scui: 'RO45678905', lines: [['21.00', '1000.00', '210.00']] },
  ];
  return { emise, primite, payments: [{ number: 'TST 1002', amount: '1000.00', date: d(1, '20') }] };
}

/** Ce trebuie să arate Rapoarte pe trimestrul din `quarterData`. */
export const EXPECT = {
  n: 4, net: '1.548,06', vat: '325,07', total: '1.873,13', paid: '1.000,00', sold: '873,13',
  vat21: '325,05', vat11: '0,02', base21: '1.547,86', base11: '0,20',
  inN: 2, inVat: '42,07', inBase21: '200,30', inVat21: '42,06', inBase11: '0,10', inVat11: '0,01',
  payable: '283,00',
  months: [['100,30', '21,04', '121,34'], ['1.497,76', '314,53', '1.812,29'], ['-50,00', '-10,50', '-60,50']],
  top: [['BETA SERV SRL', '1.210,00'], ['GAMA COM SRL', '602,29'], ['CLIENT TEST SRL', '60,84']],
};

/** Încasare scrisă direct în memorie, pentru factura cu numărul dat. */
export async function addPayment(page: Page, number: string, amount: string, date: string) {
  await page.evaluate(({ number, amount, date }) => new Promise<void>((res, rej) => {
    const r = indexedDB.open('efactura');
    r.onsuccess = () => {
      const db = r.result;
      const t = db.transaction(['invoices', 'payments'], 'readwrite');
      const g = t.objectStore('invoices').index('number').get(number);
      g.onsuccess = () => {
        t.objectStore('payments').put({ id: `p-${number}-${date}`, invoiceId: g.result.id, date, amount, method: '', doc: '' });
      };
      t.oncomplete = () => { db.close(); res(); };
      t.onerror = () => rej(t.error);
    };
    r.onerror = () => rej(r.error);
  }), { number, amount, date });
}
