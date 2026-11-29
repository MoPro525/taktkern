// F12 · Rundgang (Regeln von Willi 2026-11-28, nach seinem ersten Durchspielen überarbeitet): beim ersten Start das leere
// FIRST BEAT mit der Frage „TOUR“ (START · DISMISS); was der Nutzer anfassen soll, ist umrandet und blinkt; SKIP, BACK,
// END und Verkleinern sind Tippflächen im Display; die Zeilen passen in jedem Layout ins Feld. Die Schritte selbst prüft
// `src/logik/tour.test.ts`.
import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { bereit, stellung } from './hilfe';

const zustand = (p: Page) => p.evaluate(() => (globalThis as any).__groovebox.state);
const kopf = (p: Page) => p.locator('[data-zone="tour"] span').first().innerText();
const rahmen = (p: Page) => p.locator('[data-zone="tour-ziele"] > div').evaluateAll((ds) => ds.map((d) => (d as HTMLElement).dataset.ziel));
const knopf = (p: Page, name: string) => p.getByRole('button', { name: 'Tour: ' + name, exact: true });
const HOCH = JSON.parse(readFileSync(new URL('../src/geraet-hoch.json', import.meta.url), 'utf8'));
const LAYOUTS = { hoch: [390, 844], quer: [844, 390], ipadQuer: [1180, 820], ipadHoch: [820, 1180] } as const;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await bereit(page, true);
  // Der allererste Start: Die Frage steht da (leerer Speicher je Test).
  await page.waitForFunction(() => (globalThis as any).__groovebox.state.tourFrage === true);
});

test('erster Start: FIRST BEAT in ALL, die Frage TOUR; START beginnt; Ziele sind umrandet; NEXT, BACK, Verkleinern, END', async ({ page }) => {
  expect(await zustand(page)).toMatchObject({ projName: 'FIRST BEAT', bpm: 90, view: 'alle', sel: 5 });
  await expect(page.locator('[data-zone="tour"]')).toContainText('GUIDED TOUR: BUILD YOUR FIRST OWN BEAT');
  await knopf(page, 'START').tap();
  expect(await kopf(page)).toBe('PROJECT 1/3');
  // Der VIEW-Schieber ist umrandet, dazu die Stellung PROJECT.
  expect(await rahmen(page)).toEqual(['ansicht', 'ansicht']);
  // Der Rahmen liegt um die sichtbare Schiene (Mitte `quer` aus dem Blender-Layout), nicht um die Berührfläche: Die
  // reicht in die Gravuren, der Rahmen saß damit 5 px zu hoch (Willi 2026-11-28). Der zweite Rahmen sitzt auf PROJECT.
  const lagen = await page.evaluate(() => {
    const g = document.querySelector('[data-zone="gehaeuse"]')!.getBoundingClientRect();
    return [...document.querySelectorAll('[data-zone="tour-ziele"] > div')].map((d) => { const r = d.getBoundingClientRect(); return { mitteX: (r.left + r.right) / 2 - g.left, mitteY: (r.top + r.bottom) / 2 - g.top, hoch: r.height, proPunkt: g.width / 390 }; });
  });
  const schiene = HOCH.teile['fader-ansicht'];
  expect(lagen[0].mitteY / lagen[0].proPunkt).toBeCloseTo(schiene.quer, 0);
  expect(lagen[0].hoch / lagen[0].proPunkt).toBeLessThanOrEqual(schiene.teil[3] + 8);
  expect(lagen[1].mitteX / lagen[1].proPunkt).toBeCloseTo(schiene.stopps[3], 0);
  await stellung(page, 'VIEW', 3, 5);
  await expect.poll(() => kopf(page)).toBe('PROJECT 2/3');
  expect(await rahmen(page)).toEqual(['rad']);
  // Umschauen: NEXT blinkt erst, wenn die Liste zu Ende gedreht ist.
  await expect(knopf(page, 'NEXT')).not.toHaveClass(/tour-ziel/);
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ projSel: 9 }));
  await expect(knopf(page, 'NEXT')).toHaveClass(/tour-ziel/);
  expect(await rahmen(page)).toEqual([]);
  await knopf(page, 'NEXT').tap();
  expect(await kopf(page)).toBe('PROJECT 3/3');
  expect(await rahmen(page)).toEqual(['regler0']);
  // BACK zeigt den vorigen Tipp; „–“ verkleinert das Feld auf die Kopfzeile, „+“ öffnet es.
  await knopf(page, 'BACK').tap();
  expect(await kopf(page)).toBe('PROJECT 2/3');
  const hoch = (await page.locator('[data-zone="tour"]').boundingBox())!.height;
  await knopf(page, 'minimize').tap();
  expect((await page.locator('[data-zone="tour"]').boundingBox())!.height).toBeLessThan(hoch * 0.6);
  await expect(page.locator('[data-zone="tour"]')).not.toContainText('TURN THE BIG WHEEL');
  await knopf(page, 'open').tap();
  await expect(page.locator('[data-zone="tour"]')).toContainText('TURN THE BIG WHEEL');
  await knopf(page, 'END').tap();
  await expect(page.locator('[data-zone="tour"]')).toHaveCount(0);
  await expect(page.locator('[data-zone="tour-ziele"] > div')).toHaveCount(0);
});

test('die Frage bleibt bei anderer Bedienung; DISMISS beendet sie; nach dem Neustart kommt sie nicht wieder', async ({ page }) => {
  await page.getByRole('button', { name: /^SOUND / }).tap();
  await expect(page.locator('[data-zone="tour"]')).toContainText('GUIDED TOUR');
  await knopf(page, 'DISMISS').tap();
  await expect(page.locator('[data-zone="tour"]')).toHaveCount(0);
  await expect(page.locator('[data-zone="display"]')).toContainText('SETUP › TOUR');
  await page.waitForTimeout(700); // Geräte-Datei schreiben lassen
  await page.reload();
  await bereit(page, true);
  await page.waitForFunction(() => (globalThis as any).__groovebox.state.projects.length >= 2);
  expect((await zustand(page)).tourFrage).toBe(false);
});

test('jede Zeile jedes Schritts passt in jedem Layout ins Feld; Tippflächen groß genug; jeder Rahmen liegt im Gerät', async ({ page }) => {
  await knopf(page, 'START').tap();
  // Anzahl der Schritte: einmal mit SKIP bis zum Ende laufen.
  const anzahl = await page.evaluate(() => { const g = (globalThis as any).__groovebox; let n = 0; while (g.state.tour) { n = g.state.tour.i + 1; g.tourWeiter(); } return n; });
  expect(anzahl).toBeGreaterThan(80);
  for (const [layout, [w, h]] of Object.entries(LAYOUTS)) {
    await page.setViewportSize({ width: w, height: h });
    await expect(page.locator('[data-layout]').first()).toHaveAttribute('data-layout', layout);
    const fehler = await page.evaluate(async (anzahl) => {
      const g = (globalThis as any).__groovebox, aus: string[] = [];
      const geraet = document.querySelector('[data-zone="gehaeuse"]')!.getBoundingClientRect();
      for (let i = 0; i < anzahl; i++) {
        // Direkt setzen: `tourSchritt` überspränge Schritte, die schon erfüllt sind.
        g.setState({ tour: { i }, tourKlein: false });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const feld = document.querySelector('[data-zone="tour"]')!, inhalt = document.querySelector('[data-zone="inhalt"]')!.getBoundingClientRect();
        for (const z of feld.querySelectorAll('div > div, span')) if (z.scrollWidth > z.clientWidth + 0.5) aus.push(`${i}: zu breit: ${z.textContent}`);
        const f = feld.getBoundingClientRect();
        if (f.left < inhalt.left - 0.5 || f.right > inhalt.right + 0.5 || f.bottom > inhalt.bottom + 0.5 || f.top < inhalt.top - 0.5) aus.push(`${i}: Feld ragt aus dem Inhalt`);
        for (const d of document.querySelectorAll('[data-zone="tour-ziele"] > div')) {
          const r = d.getBoundingClientRect();
          if (r.width < 10 || r.height < 10 || r.left < geraet.left - 0.5 || r.right > geraet.right + 0.5 || r.top < geraet.top - 0.5 || r.bottom > geraet.bottom + 0.5) aus.push(`${i}: Rahmen ${(d as HTMLElement).dataset.ziel} außerhalb`);
        }
      }
      return aus;
    }, anzahl);
    expect(fehler, layout).toEqual([]);
    for (const k of await page.getByRole('button', { name: /^Tour: / }).all()) expect((await k.boundingBox())!.height, layout + ': Höhe der Tippfläche').toBeGreaterThanOrEqual(22);
  }
});

test('das offene Feld verdeckt in keinem Layout, was gewählt ist oder blinkt (Listen, ALL, SONG, Steps)', async ({ page }) => {
  await knopf(page, 'START').tap();
  for (const [layout, [w, h]] of Object.entries(LAYOUTS)) {
    await page.setViewportSize({ width: w, height: h });
    await expect(page.locator('[data-layout]').first()).toHaveAttribute('data-layout', layout);
    const fehler = await page.evaluate(async () => {
      const g = (globalThis as any).__groovebox, aus: string[] = []; let geprueft = 0;
      // Je Layout ein frisches FIRST BEAT: Im schon gebauten Beat wären die meisten Schritte erfüllt und übersprungen.
      g.tourProjekt();
      g.tourStarten(true);
      for (let n = 0; n < 200 && g.state.tour; n++) {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const feld = document.querySelector('[data-zone="tour"]')!, f = feld.getBoundingClientRect();
        for (const e of document.querySelectorAll('[data-zone="inhalt"] [data-wahl], [data-zone="inhalt"] .tour-ziel, [data-zone="inhalt"] .tour-soll')) {
          if (feld.contains(e)) continue;
          const r = e.getBoundingClientRect(); geprueft++;
          if (r.bottom > f.top + 0.5) aus.push(`${g.state.tour.i} ${g.renderVals().tour.zeilen[0]}: verdeckt ${(e.textContent || e.className).slice(0, 30)}`);
        }
        g.tourWeiter();
      }
      return { aus, geprueft };
    });
    expect(fehler.aus, layout).toEqual([]);
    expect(fehler.geprueft, layout + ': geprüfte Zeilen und Steps').toBeGreaterThan(20);
  }
});

test('eingerastet: Gesperrtes ändert nichts und bringt den Schatten; hell bleiben nur Ziel, gewählte Zeile und Feld — in jedem Layout', async ({ page }) => {
  await knopf(page, 'START').tap();
  const schatten = page.locator('[data-zone="tour-schatten"]');
  await expect(schatten).toHaveCount(0);
  // Tipp 1 verlangt den VIEW-Schieber. Eine Funktionstaste ändert nichts, der Schatten kommt sofort.
  await page.getByRole('button', { name: /^SOUND / }).tap();
  expect((await zustand(page)).padMode).toBe('spiel');
  await expect(schatten).toHaveCount(1);
  // Der Schieber wirkt und nimmt den Schatten weg; auf PROJECT rastet er ein: weiter auf SETUP geht nicht.
  await stellung(page, 'VIEW', 3, 5);
  await expect.poll(() => kopf(page)).toBe('PROJECT 2/3');
  await expect(schatten).toHaveCount(0);
  await stellung(page, 'VIEW', 4, 5);
  expect((await zustand(page)).view).toBe('projekt');
  await expect(schatten).toHaveCount(1);
  // Was das Gerät von selbst tut, zählt nicht als falsche Bedienung: Nach der Funktionstaste FX fährt der
  // PAGE-Schieber (Motorfader) auf MODE, ohne dass ein Schatten kommt.
  await page.evaluate(() => { const g = (globalThis as any).__groovebox; for (let n = 0; n < 80 && g.renderVals().tour.zeilen[0] !== 'PRESS FUNCTION BUTTON FX'; n++) g.tourWeiter(); });
  await page.getByRole('button', { name: /^FX / }).tap();
  await expect(page.locator('[data-zone="tour"]')).toContainText('TAP THE PAD PUMP');
  await page.waitForTimeout(1500);
  expect((await zustand(page)).page).toBe('modus');
  await expect(schatten).toHaveCount(0);
  await page.getByRole('button', { name: /^SOUND / }).tap();
  await expect(schatten).toHaveCount(1);
  // Der Schatten liegt über dem ganzen Gerät und fängt keine Berührung ab: END im Feld lässt sich tippen.
  expect(await schatten.evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
  for (const [layout, [w, h]] of Object.entries(LAYOUTS)) {
    await page.setViewportSize({ width: w, height: h });
    await expect(page.locator('[data-layout]').first()).toHaveAttribute('data-layout', layout);
    const fehler = await page.evaluate(async () => {
      const g = (globalThis as any).__groovebox, aus: string[] = []; let geprueft = 0;
      g.tourProjekt();
      g.tourStarten(true);
      for (let n = 0; n < 200 && g.state.tour; n++) {
        // Fährt der PAGE-Schieber noch (Motorfader), erfüllt sich ein Tipp von selbst und der nächste beginnt ohne
        // Schatten: dann noch einmal setzen.
        for (let versuch = 0; versuch < 3 && !(g.state.tourDunkel && document.querySelector('[data-zone="tour-schatten"]')); versuch++) {
          g.setState({ tourDunkel: true, tourReif: true });
          for (let k = 0; k < 3; k++) await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        }
        const svg = document.querySelector('[data-zone="tour-schatten"]');
        const wo = `${g.state.tour.i} ${g.renderVals().tour.zeilen[0]}`;
        if (!svg) { aus.push(`${wo}: kein Schatten`); g.tourWeiter(); continue; }
        const s = svg.getBoundingClientRect(), geraet = document.querySelector('[data-zone="gehaeuse"]')!.getBoundingClientRect();
        if (Math.abs(s.left - geraet.left) > 1 || Math.abs(s.top - geraet.top) > 1 || Math.abs(s.width - geraet.width) > 1 || Math.abs(s.height - geraet.height) > 1) aus.push(`${wo}: Schatten deckt das Gerät nicht`);
        const loecher = [...svg.querySelectorAll('mask rect')].slice(1).map((r) => { const q = r as SVGRectElement; return { l: s.left + q.x.baseVal.value / 100 * s.width, t: s.top + q.y.baseVal.value / 100 * s.height, b: q.width.baseVal.value / 100 * s.width, h: q.height.baseVal.value / 100 * s.height }; });
        const hell = [...document.querySelectorAll('[data-zone="tour-ziele"] > div, .tour-ziel, .tour-hell, [data-zone="tour"]')];
        // Freies Einspielen: alle 16 Pads wirken und bleiben hell. Regler-Tipp: alle vier Regler.
        const zeile = g.renderVals().tour.zeilen[0];
        if (zeile === 'NOW PLAY A MELODY LIVE ON THE PADS' && document.querySelectorAll('[data-zone="pad"].tour-hell').length !== 16) aus.push(`${wo}: beim Einspielen sind nicht alle Pads hell`);
        if (zeile === 'TURN KNOB 1 · DRIVE' && document.querySelectorAll('[data-hell^="regler"], [data-ziel^="regler"]').length !== 4) aus.push(`${wo}: nicht alle vier Regler hell`);
        if (hell.length < 2) aus.push(`${wo}: nur ${hell.length} helle Stelle(n) — Ziel oder Feld fehlt`);
        for (const e of hell) {
          const r = e.getBoundingClientRect(); geprueft++;
          if (!loecher.some((o) => r.left >= o.l - 1 && r.top >= o.t - 1 && r.right <= o.l + o.b + 1 && r.bottom <= o.t + o.h + 1)) aus.push(`${wo}: liegt im Schatten: ${(e as HTMLElement).dataset.ziel || e.textContent?.slice(0, 20) || e.className}`);
        }
        g.tourWeiter();
      }
      return { aus, geprueft };
    });
    expect(fehler.aus, layout).toEqual([]);
    expect(fehler.geprueft, layout).toBeGreaterThan(150);
  }
});

test('Schläge setzen: der Ziel-Step blinkt, die übrigen leuchten; das Ziel-Pad und die Funktionstaste sind umrandet', async ({ page }) => {
  await knopf(page, 'START').tap();
  // Bis „KICK ON STEPS …“ überspringen (SKIP erledigt jeden Schritt).
  await page.evaluate(() => { const g = (globalThis as any).__groovebox; for (let n = 0; n < 40 && !/^KICK ON STEPS/.test(g.renderVals().tour.zeilen[0]); n++) g.tourWeiter(); });
  await expect(page.locator('[data-zone="tour"]')).toContainText('KICK ON STEPS 1, 5, 9 AND 13');
  const zellen = page.locator('[data-zone="inhalt"] button');
  await expect(zellen.nth(0)).toHaveClass(/tour-ziel/);
  await expect(page.locator('[data-zone="inhalt"] button.tour-soll')).toHaveCount(3);
  expect(await rahmen(page)).toEqual(['set']);
  await page.getByRole('button', { name: /^Set or load/ }).tap();
  expect(await rahmen(page)).toEqual(['rad']);
  await expect(zellen.nth(4)).toHaveClass(/tour-ziel/);
  // SKIP legt den Rest; der nächste Tipp umrandet ▶.
  await knopf(page, 'SKIP').tap();
  expect((await zustand(page)).tracks[0].notes.map((n: unknown, k: number) => (n ? k : -1)).filter((k: number) => k >= 0)).toEqual([0, 4, 8, 12]);
  expect(await rahmen(page)).toEqual(['play']);
  // Ein Pad als Ziel (CLAP) und eine Funktionstaste (KIT).
  await page.evaluate(() => { const g = (globalThis as any).__groovebox; for (let n = 0; n < 20 && g.renderVals().tour.zeilen[0] !== 'TAP THE PAD CLAP'; n++) g.tourWeiter(); });
  await expect(page.locator('[data-zone="pad"]').nth(2)).toHaveClass(/tour-ziel/);
  await expect(page.locator('[data-zone="pad"].tour-ziel')).toHaveCount(1);
});
