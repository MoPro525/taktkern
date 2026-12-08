// Prüfungen, die für jede Tour gelten (Anfänger-Tour `tour.spec.ts`, Weihnachts-Tour `tour-xmas.spec.ts`): Zeilen und
// Rahmen je Schritt, was das offene Feld verdeckt, Schatten und helle Stellen. Jede läuft im Browser über alle Schritte
// der Tour und gibt die Abweichungen als Sätze zurück.
import { type Page } from '@playwright/test';

export const LAYOUTS = { hoch: [390, 844], quer: [844, 390], ipadQuer: [1180, 820], ipadHoch: [820, 1180] } as const;

/** Jede Zeile jedes Schritts passt ins Feld, das Feld liegt im Inhalt, jeder Rahmen im Gerät. */
export const zeilenUndRahmen = (page: Page, tour: 'basics' | 'xmas', anzahl: number) => page.evaluate(async ({ tour, anzahl }) => {
  const g = (globalThis as any).__groovebox, aus: string[] = [];
  const geraet = document.querySelector('[data-zone="gehaeuse"]')!.getBoundingClientRect();
  for (let i = 0; i < anzahl; i++) {
    // Direkt setzen: `tourSchritt` überspränge Schritte, die schon erfüllt sind.
    g.setState({ tour: { t: tour, i }, tourKlein: false });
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
}, { tour, anzahl });

/** Die Tour neu beginnen (`start` = Methode der Maschine) und mit SKIP durchlaufen: Das offene Feld verdeckt nichts,
 * was gewählt ist oder blinkt (Listen, ALL, SONG, Steps). */
export const verdecktVomFeld = (page: Page, start: 'tourAnnehmen' | 'xmasStarten') => page.evaluate(async (start) => {
  const g = (globalThis as any).__groovebox, aus: string[] = []; let geprueft = 0;
  g[start]();
  for (let n = 0; n < 1000 && g.state.tour; n++) {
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
}, start);

/** Die Tour neu beginnen und durchlaufen, bei jedem Schritt mit Schatten: Er deckt das Gerät, und hell bleibt, was der
 * Schritt verlangt oder freigibt, dazu das Feld. */
export const schattenUndHelles = (page: Page, start: 'tourAnnehmen' | 'xmasStarten') => page.evaluate(async (start) => {
  const g = (globalThis as any).__groovebox, aus: string[] = []; let geprueft = 0;
  g[start]();
  for (let n = 0; n < 1000 && g.state.tour; n++) {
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
}, start);
