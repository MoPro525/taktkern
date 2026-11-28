// Lauf 2, F2 (Willi Punkt 1 und 2): Regler, Rad und Schieber reagieren beim ersten Kontakt und lassen sich genau
// einstellen. Jeder Test beginnt direkt mit dem Drehen bzw. Ziehen — kein Antippen vorher.
import { test, expect, type Page } from '@playwright/test';
import { bereit, grundstellung, kreisen, stellung, ziehen } from './hilfe';

const zustand = (p: Page) => p.evaluate(() => (globalThis as any).__groovebox.state);
const mitte = async (p: Page, name: RegExp) => {
  const b = (await p.getByRole('slider', { name }).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await bereit(page);
  await grundstellung(page);
  await page.evaluate(() => document.fonts.ready);
});

// Lauf 8, B3 (Willi): Drehregler drehen im Kreis — Winkel um den Mittelpunkt, im Uhrzeigersinn = mehr, 24 Rasten je
// Umdrehung, schnell gedreht beschleunigt. Das frühere Hoch-/Rechts-Wischen gibt es nicht mehr.
test('B3: im Uhrzeigersinn = mehr, gegen = weniger, 15° je Wert; der Finger darf neben dem Regler kreisen', async ({ page }) => {
  await stellung(page, 'PAGE', 4, 6); // SPUR
  await kreisen(page, /^Knob 3: LEVEL/, -157.5); // 10 Rasten zurück (halbe Raste Spielraum: Mauspunkte sind ganze Pixel)
  expect((await zustand(page)).tracks[8].vol).toBe(70);
  await kreisen(page, /^Knob 3: LEVEL/, 52.5, { r: 70 }); // neben dem Regler, 3 Rasten vor
  expect((await zustand(page)).tracks[8].vol).toBe(73);
});

test('B3: Spurlänge 96 → genau 48 mit zwei langsamen Umdrehungen am Stück, ohne vorher anzutippen', async ({ page }) => {
  await stellung(page, 'PAGE', 4, 6);
  await kreisen(page, /^Knob 1: LENGTH/, -727.5);
  expect((await zustand(page)).tracks[8].len).toBe(48);
  await kreisen(page, /^Knob 1: LENGTH/, 22.5, { von: 100 });
  expect((await zustand(page)).tracks[8].len).toBe(49);
});

test('B3: kleiner Wertebereich — Spur-Tempo ½× / 1× / 2× eine Raste je Wert', async ({ page }) => {
  await stellung(page, 'PAGE', 4, 6);
  await kreisen(page, /^Knob 2: SPEED/, 10); // weniger als eine Raste
  expect((await zustand(page)).tracks[8].tf).toBe(1);
  await kreisen(page, /^Knob 2: SPEED/, 20);
  expect((await zustand(page)).tracks[8].tf).toBe(2);
});

// Lauf 13 (Regel C13): Das Bild des Reglers dreht genau mit dem Finger, 15° je Raste — auch wenn der Wert springt.
test('C13: Regler-Bild dreht 15° je Raste mit dem Finger, nicht über den Wertebereich', async ({ page }) => {
  await stellung(page, 'PAGE', 4, 6); // SPUR
  const regler = page.getByRole('slider', { name: /^Knob 3: LEVEL/ });
  // Lauf 14 (B6): Bild n = n Rasten im Uhrzeigersinn (Blender, 24 Bilder je Regler).
  const winkel = () => page.locator('[data-teil="regler-3"]').getAttribute('src');
  await expect(regler).toBeVisible();
  expect(await winkel()).toBe('geraet/regler-3-00.png');
  await kreisen(page, /^Knob 3: LEVEL/, 97.5); // 6 Rasten
  expect(await winkel()).toBe('geraet/regler-3-06.png');
  // Schnell gedreht (beschleunigt): der Wert springt um mehr als die Rasten, das Bild dreht genau die Rasten mit.
  const vorher = (await zustand(page)).tracks[8].vol;
  await kreisen(page, /^Knob 3: LEVEL/, -367.5, { je: 24.5, ms: 16 }); // 24 Rasten zurück, schnell
  expect(vorher - (await zustand(page)).tracks[8].vol).toBeGreaterThan(24);
  expect(await winkel()).toBe('geraet/regler-3-06.png');
});

test('B3: Master-Regler fasst beim ersten Kontakt und dreht im Kreis', async ({ page }) => {
  await kreisen(page, /^Master/, 127.5, { r: 25 }); // 8 Rasten
  expect((await zustand(page)).master).toBe(88);
});

test('B3: hoch oder rechts wischen dreht nicht mehr — ein Zug durch die Mitte nach oben ändert nichts', async ({ page }) => {
  await stellung(page, 'PAGE', 4, 6);
  const m = await mitte(page, /^Knob 3: LEVEL/);
  await ziehen(page, m.x, m.y + 2, 0, -60); // senkrecht durch den Mittelpunkt: Winkel bleibt
  await ziehen(page, m.x - 2, m.y, 60, 0);
  expect((await zustand(page)).tracks[8].vol).toBe(80);
});

test('Rad: waagerecht wischen bewegt den Cursor um einen Step je 12 px', async ({ page }) => {
  const m = await mitte(page, /^Wheel/);
  await ziehen(page, m.x - 40, m.y, 60, 0);
  expect((await zustand(page)).cursor).toBe(47);
  await ziehen(page, m.x + 40, m.y, -24, 0);
  expect((await zustand(page)).cursor).toBe(45);
});

test('Schieber: Antippen springt, Ziehen folgt dem Finger', async ({ page }) => {
  await stellung(page, 'VIEW', 2, 5);
  expect((await zustand(page)).view).toBe('song');
  // Lauf 6: vierte Stellung PROJEKT zeigt die Projekt-Liste
  await stellung(page, 'VIEW', 3, 5);
  expect((await zustand(page)).view).toBe('projekt');
  await expect(page.locator('[data-zone="display"]').getByText('SAVE', { exact: true })).toBeVisible();
  // Lauf 9: fünfte Stellung SETUP zeigt die Geräte-Liste (mit HILFE und INFO).
  await stellung(page, 'VIEW', 4, 5);
  expect((await zustand(page)).view).toBe('setup');
  await expect(page.locator('[data-zone="display"]').getByText('AUDIO BUFFER', { exact: true })).toBeVisible();
  await stellung(page, 'VIEW', 2, 5);
  await stellung(page, 'PAGE', 1, 6);
  expect((await zustand(page)).page).toBe('note');
  const b = (await page.getByRole('slider', { name: /^PAGE/ }).boundingBox())!;
  await ziehen(page, b.x + b.width / 2, b.y + 5, 0, b.height - 10);
  expect((await zustand(page)).page).toBe('modus');
});

// F3 (Willi 2026-11-27): Im iPad quer liegt die Anzeige wie im Hochformat — VIEW waagerecht über dem Display; in den
// anderen breiten Layouts flankieren beide Schieber das Display. Jeder Schieber greift in der Richtung seines Bildes.
test('Schieber in jedem Layout: VIEW und PAGE greifen in ihrer Richtung', async ({ page }) => {
  const LAYOUTS = { hoch: [390, 844, 'x'], quer: [844, 390, 'y'], ipadQuer: [1180, 820, 'x'], ipadHoch: [820, 1180, 'y'] } as const;
  for (const [layout, [w, h, achse]] of Object.entries(LAYOUTS)) {
    await page.setViewportSize({ width: w, height: h });
    await expect(page.locator('[data-layout]').first()).toHaveAttribute('data-layout', layout);
    const b = (await page.getByRole('slider', { name: /^VIEW/ }).boundingBox())!;
    expect(b.width > b.height ? 'x' : 'y', layout + ': VIEW').toBe(achse);
    const s = (await page.getByRole('slider', { name: /^PAGE/ }).boundingBox())!;
    expect(s.height, layout + ': PAGE senkrecht').toBeGreaterThan(s.width);
    for (const [i, view] of [[3, 'projekt'], [1, 'alle'], [0, 'spur']] as const) {
      await stellung(page, 'VIEW', i, 5);
      expect((await zustand(page)).view, `${layout}: VIEW ${i}`).toBe(view);
    }
    // Ziehen entlang der Achse: von der ersten bis zur letzten Stellung.
    const v = (await page.getByRole('slider', { name: /^VIEW/ }).boundingBox())!;
    if (achse === 'x') await ziehen(page, v.x + v.width / 10, v.y + v.height / 2, v.width * 0.8, 0);
    else await ziehen(page, v.x + v.width / 2, v.y + v.height / 10, 0, v.height * 0.8);
    expect((await zustand(page)).view, layout + ': gezogen').toBe('setup');
    await stellung(page, 'VIEW', 0, 5);
    await stellung(page, 'PAGE', 1, 6);
    expect((await zustand(page)).page, layout + ': PAGE').toBe('note');
    await stellung(page, 'PAGE', 0, 6);
  }
});

test('B3: schnell gedreht beschleunigt (eine schnelle Umdrehung > 24 Werte)', async ({ page }) => {
  await stellung(page, 'PAGE', 4, 6);
  await kreisen(page, /^Knob 1: LENGTH/, -360, { je: 30, ms: 0 });
  expect((await zustand(page)).tracks[8].len).toBeLessThan(96 - 24);
});

test('Prüfbefund K2: ein kurzes schnelles Zucken unter einer Raste ändert nichts', async ({ page }) => {
  await stellung(page, 'PAGE', 4, 6);
  await kreisen(page, /^Knob 3: LEVEL/, 10, { je: 5, ms: 0 });
  expect((await zustand(page)).tracks[8].vol).toBe(80);
});

// Lauf 8, B1 (Willi: „Rad hängt manchmal, nur App-Neustart hilft“): Meldet iOS das Ende einer Berührung nie, bleibt ein
// alter Zug stehen. Am iPhone hat jede Berührung eine neue Zeiger-ID — der alte Zug blockierte dann jede weitere.
// Nachgestellt mit einer Touch-Berührung (ID 77), deren Ende nie kommt; die Zeiger-Erfassung dafür wird übergangen,
// weil der Browser sie für einen erfundenen Zeiger verweigert.
const haengenLassen = (p: Page, name: RegExp) =>
  p.getByRole('slider', { name }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const capture = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = () => {};
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'touch', clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, isPrimary: true }));
    Element.prototype.setPointerCapture = capture;
  });

test('B1: eine neue Berührung ersetzt einen hängen gebliebenen Zug — Regler, Rad, Schieber', async ({ page }) => {
  await stellung(page, 'PAGE', 4, 6);
  await haengenLassen(page, /^Knob 1: LENGTH/);
  await kreisen(page, /^Knob 1: LENGTH/, -157.5);
  expect((await zustand(page)).tracks[8].len).toBe(86);

  await haengenLassen(page, /^Wheel/);
  const r = await mitte(page, /^Wheel/);
  await ziehen(page, r.x - 40, r.y, 60, 0);
  expect((await zustand(page)).cursor).toBe(47);

  await haengenLassen(page, /^VIEW/);
  await stellung(page, 'VIEW', 2, 5);
  expect((await zustand(page)).view).toBe('song');
});

test('B1: verlorene Zeiger-Erfassung beendet den Zug', async ({ page }) => {
  const m = await mitte(page, /^Master/);
  const punkt = (g: number) => [m.x + 25 * Math.cos((g * Math.PI) / 180), m.y + 25 * Math.sin((g * Math.PI) / 180)] as const;
  await page.mouse.move(m.x, m.y - 12);
  await page.mouse.down();
  await page.mouse.move(...punkt(-90), { steps: 3 });
  for (let g = -85; g <= -30; g += 5) await page.mouse.move(...punkt(g));
  const nachZug = (await zustand(page)).master;
  expect(nachZug).toBeGreaterThan(80);
  await page.getByRole('slider', { name: /^Master/ }).evaluate((el) =>
    el.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true, pointerId: 1, pointerType: 'mouse' })),
  );
  for (let g = -25; g <= 60; g += 5) await page.mouse.move(...punkt(g));
  expect((await zustand(page)).master).toBe(nachZug);
  await page.mouse.up();
});

test('B1: Pads und Tasten — eine Berührung ohne Ende blockiert keine neue', async ({ page }) => {
  const pad = page.locator('[data-zone="pad"]').first();
  const taste = page.getByRole('button', { name: /^MUTE/ });
  for (const el of [pad, taste]) {
    await el.evaluate((e) => {
      const r = e.getBoundingClientRect();
      e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 78, pointerType: 'touch', clientX: r.x + 5, clientY: r.y + 5 }));
    });
  }
  await taste.click();
  expect((await zustand(page)).padMode).toBe('stumm');
  await pad.click();
  expect((await zustand(page)).teile[0].mute[0]).toBe(true);
});

// Lauf 10, T7 (B25): SEITE-Schieber als Motorfader — mit echter Ereignisfolge im Browser. Ein Finger (Maus) liegt auf
// dem Schieber, ein zweiter tippt eine Funktionstaste: der Schieber bleibt. Ohne Finger fährt er zur MODUS-Seite, je
// Stellung eine Raste; ein gehaltenes Pad endet beim Wechsel.
test('Motorfader: fährt beim Funktionswechsel zu MODUS, je Stellung eine Raste; Finger auf dem Schieber hält ihn', async ({ page }) => {
  const haptik = () => page.evaluate(() => ((globalThis as any).__haptik as string[]).filter((x) => x === 'stellung').length);
  const taste = (name: string) => page.getByRole('button', { name: new RegExp('^' + name + '( |$)') }).tap();
  // Finger auf dem Schieber (KLANG), zweiter Finger tippt AKKORD.
  const s = (await page.getByRole('slider', { name: /^PAGE/ }).boundingBox())!;
  await page.mouse.move(s.x + s.width / 2, s.y + 4);
  await page.mouse.down();
  expect((await zustand(page)).page).toBe('klang');
  await taste('CHORD');
  await page.waitForTimeout(400);
  expect((await zustand(page)).padMode).toBe('akkord');
  expect((await zustand(page)).page).toBe('klang');
  await page.mouse.up();
  // Ohne Finger: SPIEL (zuletzt KLANG) und wieder AKKORD — er fährt, fünf Rasten bis MODUS.
  await taste('PLAY');
  await page.waitForTimeout(100);
  const vorher = await haptik();
  await taste('CHORD');
  await page.waitForTimeout(400);
  expect((await zustand(page)).page).toBe('modus');
  expect((await haptik()) - vorher).toBe(5);
  // Pad halten (echte Folge), Funktion wechseln: der Ton endet, der Schieber fährt zurück zu KLANG.
  await taste('PLAY');
  const pad = page.locator('[data-zone="pad"]').nth(12);
  await pad.dispatchEvent('pointerdown', { pointerId: 9, bubbles: true });
  expect(await page.evaluate(() => Object.keys((globalThis as any).__groovebox._klingt))).toEqual(['spiel:0']);
  await taste('MIX');
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => Object.keys((globalThis as any).__groovebox._klingt))).toEqual([]);
  expect((await zustand(page)).page).toBe('modus');
  for (const art of ['pointerup', 'pointerout', 'pointerleave']) await pad.dispatchEvent(art, { pointerId: 9, bubbles: true });
  expect(await page.evaluate(() => Object.keys((globalThis as any).__groovebox._klingt))).toEqual([]);
});

// Lauf 10, T7 (FEHLER 72): Kommt das Loslassen des Fingers auf dem Schieber nie an (App-Wechsel mitten im Halten), hält
// der Motorfader nicht für immer fest — beim Wechsel in den Hintergrund lässt die App ihn los.
test('Motorfader: ein Halten ohne Ende endet, wenn die App in den Hintergrund geht', async ({ page }) => {
  const s = (await page.getByRole('slider', { name: /^PAGE/ }).boundingBox())!;
  await page.mouse.move(s.x + s.width / 2, s.y + 4);
  await page.mouse.down();
  expect((await zustand(page)).seiteGehalten).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect((await zustand(page)).seiteGehalten).toBe(false);
});
