import { test as base, expect } from '@playwright/test';

export { expect };
export type { Page, Locator, BrowserContext, TestInfo } from '@playwright/test';

/** `test` comun pentru toate spec-urile. Din E0 pagina nu mai ia nimic de pe CDN (Pikaday, fonturi, QR sunt locale). */
export const test = base;
