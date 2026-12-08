import { expect, test as basis, type Page } from '@playwright/test';

export { expect };

/** Season-Uhr (logik/season.ts) für jede Seite, bevor die App startet: Die Browser-Tests laufen nach der Season
 * (Januar 2027), damit sie nicht vom echten Datum abhängen und der Start wie in 1.1.0 verläuft. Tests des
 * Weihnachts-Fensters stellen sie mit `test.use({ seasonUhr: … })` in die Season. */
export const test = basis.extend<{ seasonUhr: number }>({
  seasonUhr: [new Date(2027, 0, 15, 12, 0, 0).getTime(), { option: true }],
  page: async ({ page, seasonUhr }, nutzen) => {
    await seasonUhrSetzen(page, seasonUhr);
    await nutzen(page);
  },
});
/** Dasselbe für eine Seite oder einen Kontext, die ein Test selbst öffnet (`browser.newContext`). */
export const seasonUhrSetzen = (z: Pick<Page, 'addInitScript'>, t: number) =>
  z.addInitScript((t) => { (globalThis as { __taktkernUhr?: number }).__taktkernUhr = t; }, t);

/** Ordner für Bilder, die ein Test für den Menschen schreibt. Ohne `NACHWEIS` landen sie im ignorierten
 * `target/nachweis/<standard>/`, damit ein Testlauf keine versionierten Nachweise früherer Läufe überschreibt (Analyse
 * 2026-11-17, Abschnitt 6). Für einen neuen Nachweis: `NACHWEIS=<ordner> npx playwright test …` schreibt nach
 * `docs/nachweis/<ordner>/`. */
export const nachweisOrdner = (standard: string) =>
  process.env.NACHWEIS ? `../docs/nachweis/${process.env.NACHWEIS}` : `../target/nachweis/${standard}`;

/** Lauf 14 (T2): Das Gerät zeichnet erst, wenn alle Gerätebilder dekodiert sind (`main.tsx`). Nach `goto` warten, bis es
 * steht — sonst handelt ein Test vor dem Start (die Bedienlogik und die Pads gibt es dann noch nicht). */
export async function bereit(p: Page, tourFrage = false) {
  await p.waitForFunction(() => !!(globalThis as any).__groovebox && document.querySelectorAll('[data-zone="pad"]').length === 16);
  await p.evaluate(() => document.fonts.ready);
  // F12: Ein leerer Speicher zeigt die Frage „TOUR“, und sie bleibt stehen, bis START oder DISMISS getippt ist. Tests,
  // die nicht den Rundgang prüfen, räumen sie weg (ohne Meldung und ohne Stufe im Verlauf): Ihr Feld kürzte sonst
  // Listen und ALL. Gewartet wird, bis der Start die Frage gestellt hat; ohne Speicherung kommt sie nie.
  if (tourFrage) return;
  await p.waitForFunction(() => (globalThis as any).__groovebox.state.tourStand?.gefragt, undefined, { timeout: 5000 }).catch(() => undefined);
  // Ebenso das Weihnachts-Fenster, wenn ein Test in der Season läuft (`seasonUhr`).
  await p.evaluate(() => { const m = (globalThis as any).__groovebox; if (m.state.tourFrage || m.state.xmasFrage || m.state.tourWeiterFrage) m.ohneVerlauf(() => m.setState({ tourFrage: false, xmasFrage: false, tourWeiterFrage: false })); });
}

/** Grundstellung der Bedienlogik (Startzustand von `maschine.ts`), unabhängig vom Erststart: Seit Build 38 lädt ein
 * leerer Speicher den Demo-Beat (`demo.ts`), die Bedien-Tests rechnen aber mit der Grundstellung (Spur 9, Länge 96 …). */
export async function grundstellung(p: Page) {
  // Erst wenn der Start fertig ist (er legt das erste Projekt ab und setzt „zuletzt“), sonst setzt die Speicherung den
  // Demo-Beat womöglich nach dem Zurücksetzen noch ein.
  await p.waitForFunction(() => !!globalThis.localStorage?.getItem('groovebox/geraet/zuletzt'));
  await p.evaluate(() => {
    const m = (globalThis as any).__groovebox;
    // Ganz ersetzen, nicht über setState: das würde den Demo-Stand nur überlagern (Felder, die die Grundstellung nicht
    // kennt, blieben stehen) und als Schritt in den Verlauf schreiben, den SHIFT + SET zurücknimmt.
    m.state = { ...new m.constructor().state, projects: m.state.projects };
    m.verlaufLeeren();
    m.beiAenderung?.();
  });
  // Erst weiter, wenn die Oberfläche neu gezeichnet ist: sonst treffen die ersten Pad-Ereignisse eines Tests noch die
  // Pads des Demo-Stands.
  await p.evaluate(() => new Promise((fertig) => requestAnimationFrame(() => requestAnimationFrame(fertig))));
}

/** Schieber per Antippen auf Stellung `i` von `n` (wie ein Finger, ohne vorheriges Fokussieren). */
export async function stellung(p: Page, aria: string, i: number, n: number) {
  const s = p.getByRole('slider', { name: new RegExp('^' + aria) });
  const b = (await s.boundingBox())!;
  const senkrecht = b.height > b.width;
  const x = senkrecht ? b.x + b.width / 2 : b.x + ((i + 0.5) / n) * b.width;
  const y = senkrecht ? b.y + ((i + 0.5) / n) * b.height : b.y + b.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.up();
}

/** Langsam ziehen (2 px je 10 ms), wie ein Finger, der einen Wert genau sucht. */
export async function ziehen(p: Page, x: number, y: number, dx: number, dy: number) {
  await p.mouse.move(x, y);
  await p.mouse.down();
  const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2);
  for (let k = 1; k <= n; k++) {
    await p.mouse.move(x + (dx * k) / n, y + (dy * k) / n);
    await p.waitForTimeout(10);
  }
  await p.mouse.up();
}

/** Drehregler im Kreis drehen (Lauf 8, B3): Finger kreist um die Mitte des Reglers mit Abstand `r`, von `von` Grad um
 * `grad` Grad (+ = im Uhrzeigersinn), `je` Grad alle `ms` ms — langsam wie ein Finger, der einen Wert sucht. */
export async function kreisen(p: Page, name: RegExp, grad: number, opt: { r?: number; von?: number; je?: number; ms?: number } = {}) {
  const { r = 30, von = -90, je = 5, ms = 30 } = opt;
  const b = (await p.getByRole('slider', { name }).boundingBox())!;
  const mx = b.x + b.width / 2;
  const my = b.y + b.height / 2;
  const punkt = (g: number, rr = r) => [mx + rr * Math.cos((g * Math.PI) / 180), my + rr * Math.sin((g * Math.PI) / 180)] as const;
  // Aufsetzen auf dem Regler (12 px neben der Mitte), dann auf der Geraden nach außen — der Winkel bleibt dabei gleich.
  await p.mouse.move(...punkt(von, 12));
  await p.mouse.down();
  await p.mouse.move(...punkt(von), { steps: 3 });
  const n = Math.round(Math.abs(grad) / je);
  for (let k = 1; k <= n; k++) {
    await p.mouse.move(...punkt(von + Math.sign(grad) * je * k));
    if (ms) await p.waitForTimeout(ms);
  }
  await p.mouse.up();
}
