// Start nach dem Update und Season (XMAS-Update 1.2.0, Regeln in src/logik/season.ts, Willi 2026-12-01): Das
// Weihnachts-Fenster beim ersten Start in der Season mit START · SWITCH SKIN · DISMISS; Zeilen und Tippflächen passen in
// jedem Layout, das Gehäuse bleibt fest. Die Regeln selbst prüft `src/logik/season.test.ts`. Bilder nach
// `nachweisOrdner('season')`.
import { mkdirSync } from 'node:fs';
import { type Page } from '@playwright/test';
import { expect, test, bereit, nachweisOrdner } from './hilfe';

const ZIEL = nachweisOrdner('season');
const LAYOUTS = { hoch: [390, 844], quer: [844, 390], ipadQuer: [1180, 820], ipadHoch: [820, 1180] } as const;
const zustand = (p: Page) => p.evaluate(() => (globalThis as any).__groovebox.state);
const knopf = (p: Page, name: string) => p.getByRole('button', { name: 'Tour: ' + name, exact: true });
const feld = (p: Page) => p.locator('[data-zone="tour"]');
const gehaeuse = (p: Page) => p.locator('[data-zone="gehaeuse"]').boundingBox();

test.use({ seasonUhr: new Date(2026, 11, 3, 18, 0).getTime() });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await bereit(page, true);
  // Neuinstallation in der Season: das Weihnachts-Fenster, nicht die Frage TOUR (Regel 6).
  await page.waitForFunction(() => (globalThis as any).__groovebox.state.xmasFrage === true);
});

test('erster Start in der Season: XMAS ist an, das Fenster passt in jedes Layout, das Gehäuse bleibt fest', async ({ page }) => {
  mkdirSync(ZIEL, { recursive: true });
  expect(await zustand(page)).toMatchObject({ xmasFrage: true, tourFrage: false, season: { xmas2026: true, fenster: true } });
  await expect(page.locator('[data-skin]')).toHaveAttribute('data-skin', 'xmas');
  await expect(feld(page)).toContainText('XMAS UPDATE');
  await expect(feld(page)).toContainText('THE XMAS SKIN IS ON');
  for (const [layout, [w, h]] of Object.entries(LAYOUTS)) {
    await page.setViewportSize({ width: w, height: h });
    await expect(page.locator('[data-layout]').first()).toHaveAttribute('data-layout', layout);
    const vorher = await gehaeuse(page);
    const fehler = await page.evaluate(() => {
      const f = document.querySelector('[data-zone="tour"]')!, inhalt = document.querySelector('[data-zone="inhalt"]')!.getBoundingClientRect(), aus: string[] = [];
      for (const z of f.querySelectorAll('div > div, span, button')) if (z.scrollWidth > z.clientWidth + 0.5) aus.push('zu breit: ' + z.textContent);
      const r = f.getBoundingClientRect();
      if (r.left < inhalt.left - 0.5 || r.right > inhalt.right + 0.5 || r.bottom > inhalt.bottom + 0.5 || r.top < inhalt.top - 0.5) aus.push('Feld ragt aus dem Inhalt');
      return aus;
    });
    expect(fehler, layout).toEqual([]);
    for (const k of ['START', 'SWITCH SKIN', 'DISMISS']) expect((await knopf(page, k).boundingBox())!.height, layout + ': ' + k).toBeGreaterThanOrEqual(22);
    await page.screenshot({ path: `${ZIEL}/fenster-${layout}.png` });
    // Gehäuse fest: SWITCH SKIN tauscht nur die Bilder, nichts verschiebt sich.
    await knopf(page, 'SWITCH SKIN').tap();
    await expect(page.locator('[data-skin]')).toHaveAttribute('data-skin', 'silver');
    await expect(feld(page)).toContainText('XMAS UPDATE');
    expect(await gehaeuse(page), layout).toEqual(vorher);
    await knopf(page, 'SWITCH SKIN').tap();
    await expect(page.locator('[data-skin]')).toHaveAttribute('data-skin', 'xmas');
  }
  await page.setViewportSize({ width: 390, height: 844 });
});

test('DISMISS schließt und nennt SETUP › TOUR und SKIN; nach dem Neustart kommt das Fenster nicht wieder, XMAS bleibt', async ({ page }) => {
  await knopf(page, 'DISMISS').tap();
  await expect(feld(page)).toHaveCount(0);
  await expect(page.locator('[data-zone="display"]')).toContainText('SETUP › TOUR · SKIN');
  await page.waitForTimeout(700); // Geräte-Datei schreiben lassen
  await page.reload();
  await bereit(page, true);
  await page.waitForFunction(() => (globalThis as any).__groovebox.state.projects.length >= 1);
  expect(await zustand(page)).toMatchObject({ xmasFrage: false, tourFrage: false });
  await expect(page.locator('[data-skin]')).toHaveAttribute('data-skin', 'xmas');
});

test('START beginnt die Tour', async ({ page }) => {
  await knopf(page, 'START').tap();
  await expect(feld(page)).not.toContainText('XMAS UPDATE');
  expect(await zustand(page)).toMatchObject({ xmasFrage: false, tour: { t: 'xmas', i: 0 } });
});
