// Lauf 4, T2: Projekte überleben einen Neustart (Willis Regeln 1 und 2). Prüft die Verdrahtung in `App.tsx`
// (Ablage im Browser = localStorage, Hintergrund-Ereignis, Start lädt „zuletzt“); die Regeln selbst prüft
// `src/logik/speicherung.test.ts`.
import { type Page } from '@playwright/test';
import { expect, test, bereit } from './hilfe';
import kitsAbWerk from '../../assets/klaenge/kits-ab-werk.json' with { type: 'json' };

// Direkt nach `page.reload()` gibt es die Bedienlogik noch nicht; dann ist der Zustand leer und `expect.poll` fragt erneut
// (vorher warf die Abfrage in diesem Augenblick und der Test fiel gelegentlich um, 2026-11-20).
const zustand = (p: Page) => p.evaluate(() => (globalThis as any).__groovebox?.state ?? {});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await bereit(page);
  await page.evaluate(() => document.fonts.ready);
});

test('Änderung wird nach der Pause gespeichert und ist nach dem Neustart wieder da', async ({ page }) => {
  // Erster Start (F12): das leere FIRST BEAT ist offen, der Demo-Beat steht daneben in der Liste.
  await expect.poll(async () => (await zustand(page)).projects.map((p: any) => p.name).sort()).toEqual(['BEAT 01', 'FIRST BEAT']);
  await page.evaluate(() => {
    const m = (globalThis as any).__groovebox;
    m.setState({ bpm: 117, projName: 'BAHNFAHRT' });
    m.updTrack(9, (t: any) => { t.len = 40; });
  });
  await page.waitForTimeout(600);
  await page.reload();
  await expect.poll(async () => (await zustand(page)).bpm).toBe(117);
  const st = await zustand(page);
  expect(st.projName).toBe('BAHNFAHRT');
  expect(st.tracks[9].len).toBe(40);
  // Die Mockup-Platzhalter (NACHTBUS, STAUBLICHT) gibt es nicht.
  expect(st.projects.map((p: any) => p.name).sort()).toEqual(['BAHNFAHRT', 'BEAT 01']);
});

test('Wechsel in den Hintergrund speichert sofort, ohne die Pause abzuwarten', async ({ page }) => {
  await expect.poll(async () => (await zustand(page)).projects.length).toBe(2);
  await page.evaluate(() => {
    (globalThis as any).__groovebox.setState({ bpm: 64 });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(20); // kürzer als die Speicherpause; ohne Hintergrund-Ereignis ginge es verloren
  await page.reload();
  await expect.poll(async () => (await zustand(page)).bpm).toBe(64);
});

test('kaputte Projektdatei: Start mit neuem Projekt und Meldung, kein Absturz', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem('groovebox/projekte/p-kaputt', '{ kaputt');
    localStorage.setItem('groovebox/geraet/zuletzt', JSON.stringify({ id: 'p-kaputt' }));
  });
  await page.reload();
  await expect.poll(async () => (await zustand(page)).toast?.l).toBe('CAN\'T READ');
  expect((await zustand(page)).projId).not.toBe('p-kaputt');
  await expect(page.locator('[data-zone="pad"]').first()).toBeVisible();
});

test('Lauf 7, T15: eigenes Kit liegt im Gerät — nach dem Neustart und in einem neuen Projekt wieder da', async ({ page }) => {
  await expect.poll(async () => (await zustand(page)).projects.length).toBe(2);
  await page.evaluate(() => {
    const m = (globalThis as any).__groovebox;
    m.updTrack(0, (t: any) => { t.form = { ...t.form, tune: 4 }; t.pan = -20; });
    m.setState({ padMode: 'kit', sel: 0 });
    m.renderVals().pads.find((p: any) => p.main === 'SAVE KIT').down();
    // Lauf 8 (B5): Name mit dem Rad; Lauf 11 (B27): fertig mit dem Pad FERTIG
    m.renderVals().onWheel({ target: { value: String(' ABCDEFGHIJKLMNOPQRSTUVWXYZ'.indexOf('K')) } });
    m.renderVals().pads.find((p: any) => p.main === 'DONE').down();
  });
  await page.waitForTimeout(600);
  await page.reload();
  await expect.poll(async () => (await zustand(page)).kits.length).toBe(1);
  // Anderes Projekt (neue Kennung, Werkseinstellung der Spuren): das Kit bleibt und lädt Stimmung und Pan.
  await page.evaluate((zeile: number) => {
    const m = (globalThis as any).__groovebox;
    m.updTrack(0, (t: any) => { t.form = { ...t.form, tune: 0 }; t.pan = 0; });
    m.setState({ projId: 'p-anderes', projName: 'ANDERES', padMode: 'kit', sel: 0 });
    m.renderVals().pads.find((p: any) => p.main === 'LOAD KIT').down();
    // F25: oben stehen die fertigen Kits (PRESETS), das eigene Kit ist die erste Zeile unter USER.
    m.setState({ kitSel: zeile });
    m.renderVals().toggle();
    // Der Test läuft nach der Season (hilfe.ts): Das fertige Kit XMAS POP steht dort nicht in der Liste (season.ts).
  }, 1 + kitsAbWerk.kits.filter((k: { name: string }) => k.name !== 'XMAS POP').length + 1);
  const st = await zustand(page);
  expect(st.kits.map((k: any) => k.name)).toEqual(['K']);
  expect([st.tracks[0].form.tune, st.tracks[0].pan]).toEqual([4, -20]);
});

// Lauf 10, T8 (B18): Die App öffnet dort, wo man war — Spur, Pad-Funktion, Ansicht, Seite, Cursor; die Liste ist zu.
test('Bedienzustand: nach dem Neustart dieselbe Spur, Funktion, Ansicht, Seite und derselbe Cursor; Listen zu', async ({ page }) => {
  await expect.poll(async () => (await zustand(page)).projects.length).toBe(2);
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ sel: 12, padMode: 'sound', overlay: null, ovHide: false, view: 'alle', page: 'timing', cursor: 9 }));
  await page.waitForTimeout(600);
  await page.reload();
  await expect.poll(async () => (await zustand(page)).sel).toBe(12);
  expect(await zustand(page)).toMatchObject({ padMode: 'sound', view: 'alle', page: 'timing', cursor: 9, overlay: null });
  await expect(page.locator('[data-zone="display"]').getByText('13 PLUCK').first()).toBeVisible();
});
