// Lauf 2, F3: Welche Bedienung welchen Impuls anfordert (die Wirkung selbst fühlt nur Willi am iPhone).
import { test, expect, type Page } from '@playwright/test';
import { bereit, kreisen, stellung, ziehen } from './hilfe';

const protokoll = (p: Page) => p.evaluate(() => (globalThis as any).__haptik.splice(0) as string[]);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await bereit(page);
  await page.evaluate(() => document.fonts.ready);
  await protokoll(page);
});

test('Pad: Druckimpuls beim Berühren, Nachimpuls beim Loslassen — genau einmal', async ({ page }) => {
  const pad = page.locator('[data-zone="pad"]').first();
  const b = (await pad.boundingBox())!;
  await page.mouse.move(b.x + 20, b.y + 20);
  await page.mouse.down();
  expect(await protokoll(page)).toEqual(['padAn']);
  await page.mouse.up();
  expect(await protokoll(page)).toEqual(['padAus']);
});

test('Tasten klicken beim Drücken — schon vor dem Loslassen; PLAY startet beim Drücken', async ({ page }) => {
  for (const name of [/^KIT /, /^Play/, /^Set/]) { // die Taste heißt seit F15 KIT / SAMPLE
    const b = (await page.getByRole('button', { name }).boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    expect(await protokoll(page)).toEqual(['taste']);
    if (String(name) === String(/^Play/)) expect(await page.evaluate(() => (globalThis as any).__groovebox.state.playing)).toBe(true);
    await page.mouse.up();
  }
});

test('Zwei Finger auf einem Pad: zwei Druck- und zwei Loslass-Impulse', async ({ page }) => {
  // Mehrfinger lässt sich mit dem Mauszeiger nicht nachstellen; die Pads werden direkt mit Zeiger-Ereignissen bedient.
  const pfad = await page.evaluate(() => {
    const pad = document.querySelector('[data-zone="pad"]')!;
    for (const [typ, id] of [['pointerdown', 1], ['pointerdown', 2], ['pointerup', 1], ['pointerup', 2]] as const) {
      pad.dispatchEvent(new PointerEvent(typ, { pointerId: id, bubbles: true }));
    }
    return (globalThis as any).__haptik.splice(0);
  });
  expect(pfad).toEqual(['padAn', 'padAn', 'padAus', 'padAus']);
});

test('Lauf 3: lang gehaltenes Pad — keine Textauswahl, ein Systemabbruch zählt als Loslassen (Nachimpuls, Note aus)', async ({ page }) => {
  // Am iPhone startete langes Drücken die Textauswahl; iOS brach dabei die Berührung ab (pointercancel), das Loslassen
  // kam nie an. Die Textauswahl ist jetzt aus; bricht das System trotzdem ab, endet der Druck wie beim Loslassen.
  const stil = await page.evaluate(() => {
    const c = getComputedStyle(document.querySelector('[data-zone="pad"]')!);
    return [c.webkitUserSelect || c.userSelect, (c as any).webkitTouchCallout ?? 'none'];
  });
  expect(stil).toEqual(['none', 'none']);
  const pfad = await page.evaluate(() => {
    const g = globalThis as any;
    const noten: string[] = [];
    const motor = g.__groovebox.props;
    const los = motor.loslassen;
    motor.loslassen = (...a: unknown[]) => (noten.push('aus'), los(...a));
    const pad = document.querySelector('[data-zone="pad"]')!;
    pad.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, bubbles: true }));
    pad.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7, bubbles: true }));
    motor.loslassen = los;
    return [...g.__haptik.splice(0), ...noten];
  });
  expect(pfad).toEqual(['padAn', 'padAus', 'aus']);
});

test('Regler: eine Raste je Wert; am Ende ein Anschlag', async ({ page }) => {
  await stellung(page, 'PAGE', 4, 6); // SPUR
  // Lauf 9 (Zwischenhalt 2, Befund 4): FOLGT AKK. entfällt — TEMPO hat drei Stufen (½×, 1×, 2×), Grundstellung 1×.
  await protokoll(page);
  await kreisen(page, /^Knob 2: SPEED/, -45); // 1× → ½× nach 15°, danach am Anschlag (Lauf 8: im Kreis)
  const p = await protokoll(page);
  expect(p[0]).toBe('raste');
  expect(p).toContain('anschlag'); // weiter nach unten, obwohl schon ½×
});

test('Schieber: deutlicher Impuls bei jeder neuen Stellung, keiner ohne Wechsel; dazu gleitet er hörbar (Lauf 13, B9)', async ({ page }) => {
  const s = (await page.getByRole('slider', { name: /^PAGE/ }).boundingBox())!;
  await ziehen(page, s.x + s.width / 2, s.y + 5, 0, s.height - 10); // KLANG → MODUS: 5 Wechsel
  const p = await protokoll(page);
  expect(p.filter((a) => a === 'stellung')).toEqual(['stellung', 'stellung', 'stellung', 'stellung', 'stellung']);
  // Gleiten während des Ziehens, und beim Loslassen zuletzt „steht“.
  expect(p.filter((a) => a === 'gleiten').length).toBeGreaterThan(1);
  expect(p.at(-1)).toBe('gleiten');
  expect(p.every((a) => a === 'stellung' || a === 'gleiten')).toBe(true);
  await stellung(page, 'PAGE', 5, 6); // schon MODUS: tippen ohne Bewegung — keine Raste
  expect((await protokoll(page)).filter((a) => a === 'stellung')).toEqual([]);
});

// Lauf 13 (B40, Regeln B8, B10): SHIFT als Hebel (an/aus verschieden), Pads in Menü-Funktionen klicken, das Rad hat
// sein eigenes Geräusch.
test('Lauf 13: SHIFT-Hebel an und aus, Menü-Pad, Rad', async ({ page }) => {
  const shift = page.getByRole('button', { name: /^SHIFT/ });
  await shift.dispatchEvent('pointerdown', { pointerId: 3 });
  await shift.dispatchEvent('pointerup', { pointerId: 3 });
  await shift.dispatchEvent('pointerdown', { pointerId: 4 });
  await shift.dispatchEvent('pointerup', { pointerId: 4 });
  expect(await protokoll(page)).toEqual(['hebelAn', 'hebelAus']);
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ padMode: 'teil' }));
  const pad = page.locator('[data-zone="pad"]').first();
  await pad.dispatchEvent('pointerdown', { pointerId: 5 });
  await pad.dispatchEvent('pointerup', { pointerId: 5 });
  expect(await protokoll(page)).toEqual(['padMenue', 'padAus']);
  const r = (await page.getByRole('slider', { name: /^Wheel/ }).boundingBox())!;
  await ziehen(page, r.x + r.width / 2 - 30, r.y + r.height / 2, 40, 0);
  const p = await protokoll(page);
  expect(p.length).toBeGreaterThan(0);
  expect(p.every((a) => a === 'rad')).toBe(true);
});

// Gegenprüfung Lauf 13, Befund 4: Der Endlosregler rastet je Fingerraste, auch am Ende des Bereichs (dort einmal der
// Anschlag, dann weiter die Raste); Befund 3: liegt der Finger still, verstummt das Gleiten ohne Loslassen.
test('Lauf 13: Endlosregler rastet auch am Ende weiter; Schieber still = Gleiten aus', async ({ page }) => {
  await stellung(page, 'PAGE', 4, 6); // SPUR
  await protokoll(page);
  await kreisen(page, /^Knob 2: SPEED/, -97.5); // 1× → ½× (eine Raste), dann noch fünf Rasten am Ende
  const p = await protokoll(page);
  expect(p.length).toBe(6);
  expect(p.filter((a) => a === 'anschlag')).toEqual(['anschlag']);
  expect(p.filter((a) => a === 'raste').length).toBe(5);
  const s = (await page.getByRole('slider', { name: /^PAGE/ }).boundingBox())!;
  await page.mouse.move(s.x + s.width / 2, s.y + 5);
  await page.mouse.down();
  for (let k = 1; k <= 4; k++) await page.mouse.move(s.x + s.width / 2, s.y + 5 + k * 12);
  await page.waitForTimeout(300); // Finger liegt still, kein Loslassen
  const staerken = await page.evaluate(() => (globalThis as any).__haptikStaerken.slice(-1)[0]);
  expect(staerken).toBe(0);
  await page.mouse.up();
});
