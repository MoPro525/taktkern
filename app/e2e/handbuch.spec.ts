import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { bereit, nachweisOrdner } from './hilfe';

// F13 (Willi 2026-11-28): SETUP › MANUAL ist der letzte Eintrag der SETUP-Liste; SET zeigt in der App das Handbuch-PDF
// (Apples PDF-Ansicht). Im Browser gibt es die Ansicht nicht: das Display sagt „ONLY ON IPHONE“. Bilder nach
// `nachweisOrdner('handbuch')` (`hilfe.ts`).
const ZIEL = nachweisOrdner('handbuch');
const HANDBUCH = 17; // Index in SETUP_ITEMS (logik/setup.ts)

test('F13: SETUP › MANUAL steht am Ende der Liste mit ▸, SET meldet im Browser ONLY ON IPHONE', async ({ page }) => {
  mkdirSync(ZIEL, { recursive: true });
  await page.goto('/');
  await bereit(page);
  // VIEW-Schieber auf SETUP, Auswahl auf TOUR; ▶ geht einen Eintrag weiter auf MANUAL.
  await page.evaluate((n) => {
    const m = (globalThis as any).__groovebox;
    m.renderVals().onViewSlide({ target: { value: '4' } });
    m.setState({ setupSel: n - 1 });
  }, HANDBUCH);
  await page.getByRole('button', { name: 'Forward' }).click();
  expect(await page.evaluate(() => (globalThis as any).__groovebox.state.setupSel)).toBe(HANDBUCH);
  const display = page.locator('[data-zone="display"]');
  await expect(display).toContainText('MANUAL');
  await page.screenshot({ path: `${ZIEL}/setup-manual.png` });
  const vorher = await page.evaluate(() => (globalThis as any).__groovebox.state.setup);
  await page.getByRole('button', { name: 'Set or load' }).click();
  await expect(display).toContainText('ONLY ON IPHONE');
  expect(await page.evaluate(() => (globalThis as any).__groovebox.state.setup)).toEqual(vorher);
  await page.screenshot({ path: `${ZIEL}/setup-manual-set.png` });
});
