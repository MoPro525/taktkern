import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { bereit, nachweisOrdner } from './hilfe';

// Skins (Willi 2026-10-30, S1–S6): SETUP › SKIN färbt das Gerät in allen Layouts um, jedes Gerätebild kommt aus dem
// Ordner des Skins und ist geladen, der Skin bleibt nach dem Neustart (S3). Bilder nach `nachweisOrdner('skins')` (`hilfe.ts`).
const ZIEL = nachweisOrdner('skins');
const SKIN = 13; // Index in SETUP_ITEMS (logik/setup.ts)
const LAYOUTS = { hoch: [390, 844], quer: [844, 390], ipadQuer: [1180, 820], ipadHoch: [820, 1180] } as const;

/** Alle Gerätebilder im Rahmen: Pfad und ob sie dekodiert sind. */
const bilder = (p: Page) => p.locator('[data-skin] img').evaluateAll((is) =>
  is.map((i) => ({ src: (i as HTMLImageElement).getAttribute('src') ?? '', da: (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0 })));

async function skinSetzen(p: Page, i: number) {
  await p.evaluate(([i, n]) => {
    const m = (globalThis as any).__groovebox;
    const setup = [...m.state.setup];
    setup[n] = i;
    m.setState({ setup });
  }, [i, SKIN]);
}

for (const [i, skin] of [[1, 'butter'], [2, 'sage']] as const) {
  test(`S2–S4: ${skin} in allen Layouts, Bilder aus geraet/${skin}/, bleibt nach Neustart`, async ({ page }) => {
    mkdirSync(ZIEL, { recursive: true });
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/');
    await bereit(page);
    await skinSetzen(page, i);
    await expect(page.locator('[data-skin]')).toHaveAttribute('data-skin', skin);
    for (const [layout, [w, h]] of Object.entries(LAYOUTS)) {
      await page.setViewportSize({ width: w, height: h });
      await expect(page.locator('[data-skin]')).toHaveAttribute('data-layout', layout);
      await expect.poll(async () => (await bilder(page)).filter((b) => !b.da).length, { timeout: 15_000 }).toBe(0);
      const alle = await bilder(page);
      expect(alle.length, layout).toBeGreaterThan(20);
      expect(alle.filter((b) => b.src.startsWith('geraet/') && !b.src.startsWith(`geraet/${skin}/`)), layout).toEqual([]);
      await page.waitForTimeout(1600); // Meldung „SKIN · …“ abwarten
      await page.screenshot({ path: `${ZIEL}/${skin}-${layout}.png` });
    }
    // S3: Der Skin gehört zum Gerät und steht nach dem Neustart sofort wieder da.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500); // Geräte-Datei schreibt nacheinander (Kette in speicherung.ts)
    await page.goto('/');
    await bereit(page);
    await expect(page.locator('[data-skin]')).toHaveAttribute('data-skin', skin);
  });
}
