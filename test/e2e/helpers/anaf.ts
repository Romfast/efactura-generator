import type { APIRequestContext } from '@playwright/test';

// Validarea reală la ANAF (serviciul public FCTEL/rest/validare), comună testelor anaf-*.spec.ts.
const ANAF_URL = 'https://webservicesp.anaf.ro/prod/FCTEL/rest/validare/';
const CALL_TIMEOUT = 30_000;
const sleep =(ms: number) => new Promise(r => setTimeout(r, ms));

export interface AnafResult { stare: string; errors: { cod: string; text: string; raw: string }[]; body: string; }

/** Standardul ANAF dupa radacina XML: CreditNote -> FCN, altfel FACT1. */
export const anafService = (xml: string) => /<(?:\w+:)?CreditNote[\s>]/.test(xml.slice(0, 2000)) ? 'FCN' : 'FACT1';

/** Trimite XML-ul la ANAF; reincearca la eroare de retea / 5xx (max 3 incercari), apoi esueaza cu "ANAF indisponibil:". */
export async function anafValidate(request: APIRequestContext, xml: string, service = anafService(xml)): Promise<AnafResult> {
  await sleep(300);
  let last = '';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await request.post(ANAF_URL + service, {
        data: xml, headers: { 'Content-Type': 'text/plain' }, timeout: CALL_TIMEOUT,
      });
      const status = resp.status();
      const body = await resp.text();
      if (status >= 500) {
        last = `HTTP ${status}`;
      } else {
        let j: any = null;
        try { j = JSON.parse(body); } catch { last = `raspuns neinteligibil (HTTP ${status}): ${body.slice(0, 200)}`; }
        if (j) {
          const errors = (j.Messages || []).map((m: any) => {
            const raw = String(m.message || '');
            return {
              cod: (raw.match(/codEroare=([^;]*)/) || [])[1] || '',
              text: (raw.match(/textEroare=(.*?)(?:; expresieValidata=|$)/) || [])[1] || raw,
              raw,
            };
          });
          return { stare: j.stare, errors, body };
        }
      }
    } catch (e) {
      last = String((e as Error).message || e).split('\n')[0];
    }
    if (attempt < 3) await sleep(1500 * attempt);
  }
  throw new Error(`ANAF indisponibil: ${last} (3 incercari). Fara validare reala nu se publica.`);
}

export const fmt = (r: AnafResult) => r.errors.map(e => `${e.cod}: ${e.text}`).join('\n') || r.body;

