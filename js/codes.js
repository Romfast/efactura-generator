// Liste de coduri UBL / ANAF folosite de editor (date pure, fără DOM).

export const XML_NAMESPACES = {
    ubl: "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2",
    cbc: "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
    cac: "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
};

export const VAT_TYPES = {
    "S": "Cotă Standard",
    "AE": "Taxare Inversă",
    "O": "Neplătitor TVA",
    "Z": "Cotă 0% TVA",
    "E": "Neimpozabil",
    "K": "Livrare Intracomunitară",
    "G": "Export"
};

// PR-TIPURI (A4): UN/CEFACT 1001 InvoiceTypeCode — subset folosit în RO.
//   380 = Factură comercială (default)
//   381 = Notă de credit (storno)
//   384 = Factură corectată (rectificare)
//   389 = Autofactură (self-billed)
export const INVOICE_TYPES = {
    '380': 'Factură comercială',
    '381': 'Notă de credit',
    '384': 'Factură corectată',
    '389': 'Autofactură'
};

// PR-TODO (A5): cod-uri UN/CEFACT 4461 PaymentMeansCode folosite frecvent în RO.
export const PAYMENT_MEANS_CODES = {
    '30': 'Transfer bancar',
    '10': 'Numerar',
    '48': 'Card',
    '58': 'Transfer SEPA',
    '42': 'Plată în cont furnizor',
    '49': 'Debit direct',
    '97': 'Compensare',
    '1': 'Instrument neidentificat'
};

export const VAT_EXEMPTION_CODES = {
    'AE': {
        code: 'VATEX-EU-AE',
        reason: 'Taxare inversa'
    },
    'K': {
        code: 'VATEX-EU-IC',
        reason: 'Livrare intracomunitara'
    },
    'G': {
        code: 'VATEX-EU-G',
        reason: 'Export in afara UE'
    },
    'O': {
        code: 'VATEX-EU-O',
        reason: 'Neplatitor TVA'
    },
    'E': [
        {
            code: '',
            reason: 'Scutit'
        },
        {
            code: 'VATEX-EU-F',
            reason: 'Bunuri second hand'
        },
        {
            code: 'VATEX-EU-D',
            reason: 'Regim special agentii de turism'
        }
    ]
};

export const UNIT_CODES = new Map([
    ['EA', 'Bucată (EA)'],
    ['XPP', 'Bucată (XPP)'],
    ['KGM', 'Kilogram (KGM)'],
    ['MTR', 'Metri (MTR)'],
    ['LTR', 'Litru (LTR)'],
    ['H87', 'Bucată (H87)'],
    ['MTQ', 'Metri cubi (MTQ)']
]);

export const ISO_3166_1_CODES = new Set([
    'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 
    'AZ', 'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 
    'BR', 'BS', 'BT', 'BV', 'BW', 'BY', 'BZ', 'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 
    'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 
    'DO', 'DZ', 'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET', 'FI', 'FJ', 'FK', 'FM', 'FO', 'FR', 
    'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 
    'GT', 'GU', 'GW', 'GY', 'HK', 'HM', 'HN', 'HR', 'HT', 'HU', 'ID', 'IE', 'IL', 'IM', 'IN', 
    'IO', 'IQ', 'IR', 'IS', 'IT', 'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 
    'KP', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 
    'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 
    'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 
    'NL', 'NO', 'NP', 'NR', 'NU', 'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 
    'PN', 'PR', 'PS', 'PT', 'PW', 'PY', 'QA', 'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC', 
    'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 
    'SX', 'SY', 'SZ', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 
    'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'UM', 'US', 'UY', 'UZ', 'VA', 'VC', 'VE', 'VG', 'VI', 
    'VN', 'VU', 'WF', 'WS', 'XI', 'YE', 'YT', 'ZA', 'ZM', 'ZW'
]);

export const ROMANIAN_COUNTY_CODES = new Set([
    'RO-AB', 'RO-AG', 'RO-AR', 'RO-B', 'RO-BC', 'RO-BH', 'RO-BN', 'RO-BR', 'RO-BT', 'RO-BV', 
    'RO-BZ', 'RO-CJ', 'RO-CL', 'RO-CS', 'RO-CT', 'RO-CV', 'RO-DB', 'RO-DJ', 'RO-GJ', 'RO-GL', 
    'RO-GR', 'RO-HD', 'RO-HR', 'RO-IF', 'RO-IL', 'RO-IS', 'RO-MH', 'RO-MM', 'RO-MS', 'RO-NT', 
    'RO-OT', 'RO-PH', 'RO-SB', 'RO-SJ', 'RO-SM', 'RO-SV', 'RO-TL', 'RO-TM', 'RO-TR', 'RO-VL', 
    'RO-VN', 'RO-VS'
]);

export const CHARGE_REASON_CODES = {
    'TV': 'Cheltuieli de transport',
    'FC': 'Taxe transport',
    'ZZZ': 'Definite reciproc'
};

export const ALLOWANCE_REASON_CODES = {
    '95': 'Reducere',
    '41': 'Bonus lucrări în avans',
    '42': 'Alt bonus',
    '60': 'Reducere volum',
    '62': 'Alte reduceri',
    '63': 'Reducere producător',
    '64': 'Din cauza războiului',
    '65': 'Reducere outlet nou',
    '66': 'Reducere mostre',
    '67': 'Reducere end-of-range',
    '68': 'Cost ambalaj returnabil',
    '70': 'Reducere Incoterm',
    '71': 'Prag vânzări',
    '88': 'Suprataxă/deducere materiale',
    '100': 'Reducere specială',
    '102': 'Termen lung fix',
    '103': 'Temporar',
    '104': 'Standard',
    '105': 'Cifră de afaceri anuală'
};

// Structure for item identifications
export const IDENTIFICATION_TYPES = {
    SELLERS: {
        type: 'sellers',
        label: 'Cod Furnizor',
        xmlTag: 'SellersItemIdentification'
    },
    BUYERS: {
        type: 'buyers',
        label: 'Cod Client',
        xmlTag: 'BuyersItemIdentification'
    },
    STANDARD: {
        type: 'standard',
        label: 'Cod Bare',
        xmlTag: 'StandardItemIdentification',
        schemeID: '0160'
    },
    COMMODITY: {
        type: 'commodity',
        label: 'Cod Clasificare',
        xmlTag: 'CommodityClassification',
        schemes: [
            { id: 'CV', name: 'Cod Vamal' },
            { id: 'TSP', name: 'Cod CPV' },
            { id: 'STI', name: 'Cod NC8' }
        ]
    }
};
