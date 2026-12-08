import { type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { expect, test, bereit, nachweisOrdner } from './hilfe';

// Skins (Willi 2026-10-30, S1–S6): SETUP › SKIN, Gerätebilder je Skin, der Skin bleibt nach dem Neustart (S3). Bilder nach
// `nachweisOrdner('skins')` (`hilfe.ts`).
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

const DATEI = 'groovebox/geraet/einstellungen'; // Geräte-Datei im Browser (speicherAblage in logik/projekt.ts)

/** Alle Layouts durchgehen: jedes Bild dekodiert, alle aus dem Ordner des Skins; je Layout ein Nachweisbild. */
async function alleLayouts(page: Page, skin: 'silver' | 'xmas', bild: string) {
  for (const [layout, [w, h]] of Object.entries(LAYOUTS)) {
    await page.setViewportSize({ width: w, height: h });
    await expect(page.locator('[data-skin]')).toHaveAttribute('data-layout', layout);
    await expect(page.locator('[data-skin]')).toHaveAttribute('data-skin', skin);
    await expect.poll(async () => (await bilder(page)).filter((b) => !b.da).length, { timeout: 20_000 }).toBe(0);
    const alle = await bilder(page);
    expect(alle.length, layout).toBeGreaterThan(20);
    const fremd = alle.filter((b) => (skin === 'silver' ? /^geraet\/(butter|sage|xmas)\//.test(b.src) : !b.src.startsWith('geraet/xmas/')));
    expect(fremd, layout).toEqual([]);
    if (bild) await page.screenshot({ path: `${ZIEL}/${bild}-${layout}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('[data-skin]')).toHaveAttribute('data-layout', 'hoch');
}

/** Geräte-Datei wie aus 1.1.0 (SETUP-Stand 3) mit Skin `i` (0 SILVER, 1 BUTTER, 2 SAGE); danach Neustart. */
async function aus110(page: Page, i: number) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await bereit(page);
  await skinSetzen(page, 0);
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), DATEI)).not.toBeNull();
  await page.waitForTimeout(500); // Geräte-Datei schreibt nacheinander (Kette in speicherung.ts)
  await page.evaluate(([k, i, n]) => {
    const d = JSON.parse(localStorage.getItem(k as string)!);
    d.setupFormat = 3;
    d.setup[n as number] = i;
    delete d.season;
    localStorage.setItem(k as string, JSON.stringify(d));
  }, [DATEI, i, SKIN]);
  await page.goto('/');
  await bereit(page);
}

// XMAS-Update 1.2.0: BUTTER und SAGE sind entfallen, an ihrer ersten Stelle steht jetzt XMAS. Wer 1.2.0 erst nach der
// Season zum ersten Mal öffnet (Vorgabe der Tests, `seasonUhr` in hilfe.ts), sieht nach dem Update SILVER und nicht XMAS.
for (const [i, alt] of [[1, 'butter'], [2, 'sage']] as const) {
  test(`nach der Season: gespeichertes ${alt} aus 1.1.0 fällt auf SILVER zurück, alle Bilder aus geraet/`, async ({ page }) => {
    mkdirSync(ZIEL, { recursive: true });
    await aus110(page, i);
    expect(await page.evaluate((n) => (globalThis as any).__groovebox.state.setup[n], SKIN)).toBe(0);
    await alleLayouts(page, 'silver', '');
    await page.screenshot({ path: `${ZIEL}/nach-${alt}-hoch.png` });
  });
}

// Season (logik/season.ts): Die folgenden Tests laufen am 3.12.2026, das Gerät ist freigeschaltet.
test.describe('in der Season', () => {
  test.use({ seasonUhr: new Date(2026, 11, 3, 18, 0).getTime() });

  for (const [i, alt] of [[0, 'silver'], [1, 'butter'], [2, 'sage']] as const) {
    test(`Update aus 1.1.0 mit ${alt}: XMAS ab dem ersten Bild, alle Bilder aus geraet/xmas/`, async ({ page }) => {
      await aus110(page, i);
      expect(await page.evaluate((n) => (globalThis as any).__groovebox.state.setup[n], SKIN)).toBe(1);
      await alleLayouts(page, 'xmas', '');
    });
  }

  test('XMAS: SETUP › SKIN wechselt das Gerät in allen Layouts, der Skin bleibt nach dem Neustart, das Rad hat 32 Bilder', async ({ page }) => {
    mkdirSync(ZIEL, { recursive: true });
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/');
    await bereit(page);
    await expect(page.locator('[data-skin]')).toHaveAttribute('data-skin', 'xmas'); // erster Start in der Season
    await skinSetzen(page, 0);
    await alleLayouts(page, 'silver', '');
    await skinSetzen(page, 1);
    await alleLayouts(page, 'xmas', 'xmas');
    // Live-Farben des Skins: Signalfarbe Weihnachtsrot.
    expect(await page.locator('[data-skin]').evaluate((e) => getComputedStyle(e).getPropertyValue('--akzent').trim().toUpperCase())).toBe('#F2363D');
    // S3: Der Skin steht in der Geräte-Datei und ist nach dem Neustart sofort da.
    await page.waitForTimeout(500);
    await page.goto('/');
    await bereit(page);
    await expect(page.locator('[data-skin]')).toHaveAttribute('data-skin', 'xmas');
    // Rad: 32 Bilder, eins je 1/8 Rille; beim Drehen kommt jedes davon vor.
    const radBild = () => page.locator('[data-skin] img[src*="auswahlrad-"]').getAttribute('src');
    const flaeche = await page.locator('[data-skin] img[src*="auswahlrad-"]').boundingBox();
    if (!flaeche) throw new Error('Rad nicht gefunden');
    const gesehen = new Set<string>();
    const y = flaeche.y + flaeche.height / 2;
    let x = flaeche.x + flaeche.width * 0.1;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let k = 0; k < 120; k++) { // 120 px in ganzen Pixeln (so meldet der Finger): 1 px = 1,8 Bilder, nach 120 px war jedes dran
      x += 1;
      await page.mouse.move(x, y);
      gesehen.add((await radBild()) ?? '');
    }
    await page.mouse.up();
    expect([...gesehen].every((s) => /^geraet\/xmas\/auswahlrad-\d\d\.png$/.test(s))).toBe(true);
    expect([...gesehen].map((s) => s.slice(-6, -4)).sort().join(' ')).toBe(Array.from({ length: 32 }, (_, i) => String(i).padStart(2, '0')).join(' '));
    // Zurück auf SILVER: wieder die Bilder aus geraet/.
    await skinSetzen(page, 0);
    await alleLayouts(page, 'silver', '');
  });
});
