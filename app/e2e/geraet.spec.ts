// Lauf 14 (B32, Funktionskarte Lauf 14 Regeln 5–11): Die Blender-Bilder folgen der Bedienung — Druckbild je Finger mit
// allen Enden der Halte-Bedienung (FEHLER E2), SHIFT-Hebel, Rad, Regler, Master, Schieber, Leuchtstufen.
import { type Page } from '@playwright/test';
import { expect, test, bereit, kreisen, stellung } from './hilfe';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await bereit(page);
});

const src = (p: Page, teil: string) => p.locator(`[data-teil="${teil}"]`).getAttribute('src');
const ereignis = (p: Page, sel: string, art: string, id: number, n = 0) =>
  p.locator(sel).nth(n).dispatchEvent(art, { pointerId: id, bubbles: true });

test('B5: Pad und Taste sofort gedrückt, zurück beim Loslassen, Hinausgleiten und Abbruch — je Finger', async ({ page }) => {
  const pad = '[data-zone="pad"]';
  await ereignis(page, pad, 'pointerdown', 21, 4);
  expect(await src(page, 'pad-5')).toMatch(/-gedrueckt\.png$/);
  // Die Schrift sinkt mit (5 % kleiner).
  expect(await page.locator(pad).nth(4).evaluate((e) => getComputedStyle(e).transform)).toContain('0.95');
  // Ein zweiter Finger auf einem anderen Pad; sein Loslassen löst das erste nicht.
  await ereignis(page, pad, 'pointerdown', 22, 9);
  await ereignis(page, pad, 'pointerup', 22, 9);
  expect(await src(page, 'pad-5')).toMatch(/-gedrueckt\.png$/);
  // Drücken → Ansicht wechselt → loslassen: das gedrückte Pad kommt zurück.
  await stellung(page, 'VIEW', 1, 5);
  expect(await src(page, 'pad-5')).toMatch(/-gedrueckt\.png$/);
  await ereignis(page, pad, 'pointerup', 21, 4);
  await ereignis(page, pad, 'pointerout', 21, 4);
  await ereignis(page, pad, 'pointerleave', 21, 4);
  await expect.poll(() => src(page, 'pad-5'), { timeout: 1000 }).toMatch(/-oben\.png$/);
  // Pad 10 zeigte sich unten, solange Pad 5 hielt: sein Ton liegt im gehaltenen Akkord (v10: HALTEN + Pads = Akkord im
  // Step), und ein Ton-Pad blitzt nach dem Anschlag 150 ms auf (`flash`). Nach dem Loslassen ist alles oben.
  expect(await src(page, 'pad-10')).toMatch(/-oben\.png$/);
  // Hinausgleiten und Systemabbruch beenden den Druck ebenso.
  await ereignis(page, pad, 'pointerdown', 23, 2);
  await ereignis(page, pad, 'pointerout', 23, 2); // daraus macht React `onPointerLeave` (wie der echte Finger)
  await ereignis(page, pad, 'pointerleave', 23, 2);
  await expect.poll(() => src(page, 'pad-3'), { timeout: 1000 }).toMatch(/-oben\.png$/);
  await ereignis(page, pad, 'pointerdown', 24, 2);
  await ereignis(page, pad, 'pointercancel', 24, 2);
  await expect.poll(() => src(page, 'pad-3'), { timeout: 1000 }).toMatch(/-oben\.png$/);
  // Tasten: PLAY, ◀, SET und eine Funktionstaste.
  for (const [aria, teil] of [['Back', 'zurueck'], ['Set or load (Shift: undo)', 'set'], ['CHORD (Shift: KEY)', 'drums'] /* 1.2.0: CHORD liegt auf dem Bauteil `drums` */]) {
    const t = `[aria-label="${aria}"]`;
    await ereignis(page, t, 'pointerdown', 30);
    expect(await src(page, teil), teil).toMatch(/-gedrueckt\.png$/);
    await ereignis(page, t, 'pointerup', 30);
    expect(await src(page, teil), teil).toMatch(/-oben\.png$/);
  }
});

test('B9: SHIFT rastet ein — der Hebel steht um, bis SHIFT wieder ausgeschaltet ist', async ({ page }) => {
  expect(await src(page, 'shift')).toMatch(/shift-aus\.png$/);
  await page.getByRole('button', { name: /^SHIFT/ }).click();
  expect(await src(page, 'shift')).toMatch(/shift-an\.png$/);
  await page.waitForTimeout(300);
  expect(await src(page, 'shift')).toMatch(/shift-an\.png$/); // bleibt ohne Finger
  await page.getByRole('button', { name: /^SHIFT/ }).click();
  expect(await src(page, 'shift')).toMatch(/shift-aus\.png$/);
});

test('B7: Die Lauffläche des Rads folgt dem Finger, ein Bild je 1/8 Rille, in beide Richtungen', async ({ page }) => {
  const b = (await page.getByRole('slider', { name: /^Wheel/ }).boundingBox())!;
  const y = b.y + b.height / 2, x = b.x + b.width / 2;
  expect(await src(page, 'auswahlrad')).toMatch(/auswahlrad-00\.png$/);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let k = 1; k <= 5; k++) await page.mouse.move(x + k * 0.6, y); // 3 px nach rechts ≈ 5 Achtel-Rillen (0,557 px)
  expect(await src(page, 'auswahlrad')).toMatch(/auswahlrad-05\.png$/);
  for (let k = 1; k <= 10; k++) await page.mouse.move(x + 3 - k * 0.6, y); // 6 px zurück: 10 Achtel nach links
  await page.mouse.up();
  expect(await src(page, 'auswahlrad')).toMatch(/auswahlrad-03\.png$/); // 5 − 10 = −5 ≡ 3 (zyklisch)
});

test('B6, B8: Master aus dem Wert, Schieber an ihrer Stellung, SEITE gleitet als Motorfader', async ({ page }) => {
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ master: 100 }));
  await expect.poll(() => src(page, 'master')).toMatch(/master-54\.png$/);
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ master: 0 }));
  await expect.poll(() => src(page, 'master')).toMatch(/master-00\.png$/);
  await kreisen(page, /^Master/, 127.5, { r: 25 }); // 8 Rasten = Wert 8
  await expect.poll(() => src(page, 'master')).toMatch(/master-04\.png$/); // round(8 × 0,54)
  // ANSICHT auf SETUP: Griff 4 × 52 px weiter; SEITE auf MODUS: 5 × 16 px tiefer.
  await stellung(page, 'VIEW', 4, 5);
  expect(await page.locator('[data-teil="fader-ansicht"]').evaluate((e) => (e as HTMLElement).style.transform)).toBe('translate(208px, 0px)');
  await stellung(page, 'VIEW', 0, 5);
  await stellung(page, 'PAGE', 5, 6);
  const seite = page.locator('[data-teil="fader-seite"]');
  expect(await seite.evaluate((e) => (e as HTMLElement).style.transform)).toBe('translate(0px, 80px)');
  expect(await seite.evaluate((e) => getComputedStyle(e).transitionDuration)).toBe('0.04s');
});

test('C10: Leuchten in drei Stufen (TASTEN-LICHT), REC rot, PLAY leuchtet; gedrückte Taste nimmt ihre LED mit', async ({ page }) => {
  const stufen = () => page.locator('[data-zone="led"]').evaluateAll((ls) => ls.map((l) => `${(l as HTMLElement).dataset.taste}:${(l as HTMLElement).dataset.stufe}`));
  expect(await stufen()).toEqual(['spiel:1']);
  await page.evaluate(() => { const l = (globalThis as any).__groovebox; const s = l.state.setup.slice(); s[3] = 2; l.setState({ setup: s }); });
  await expect.poll(stufen).toEqual(['spiel:2']);
  await page.evaluate(() => { const l = (globalThis as any).__groovebox; const s = l.state.setup.slice(); s[3] = 0; l.setState({ setup: s, rec: true }); });
  await expect.poll(stufen).toEqual(['rec:1']); // TASTEN-LICHT AUS gilt für die Funktionstasten, REC zeigt die Aufnahme
  // Lauf 18 (R1): REC schaltet beim Drücken — aus und wieder an, die gedrückte Taste trägt ihre LED.
  await ereignis(page, '[aria-label="Record"]', 'pointerdown', 39);
  await ereignis(page, '[aria-label="Record"]', 'pointerup', 39);
  await expect.poll(stufen).toEqual([]);
  await ereignis(page, '[aria-label="Record"]', 'pointerdown', 40);
  expect(await page.locator('[data-taste="rec"]').evaluate((e) => (e as HTMLElement).style.transform)).toContain('scale(0.95)');
  await ereignis(page, '[aria-label="Record"]', 'pointerout', 40);
  await expect.poll(() => page.locator('[data-taste="rec"]').evaluate((e) => (e as HTMLElement).style.transform)).toBe('');
});

// Gegenprüfung Lauf 14, Befund 1: Meldet iOS das Ende einer Berührung nie (Systemgeste, App-Wechsel), darf das Druckbild
// nicht hängen bleiben — eine neue Berührung desselben Bauteils löst den alten Finger ab (wie B1 bei den Bedienstücken),
// Verlassen der App lässt alles los.
test('Befund 1: Berührung ohne Ende — die nächste Berührung desselben Bauteils oder das Verlassen der App löst sie', async ({ page }) => {
  // SET hält nichts in der Logik; ein Ton-Pad dagegen zeigt, solange die Logik den verlorenen Finger als Halten zählt
  // (K5: zwei Finger auf einem Pad sind zwei Anschläge — das bleibt so, siehe Protokoll).
  const set = '[aria-label^="Set"]';
  await ereignis(page, set, 'pointerdown', 61); // Ende kommt nie
  await ereignis(page, set, 'pointerdown', 62);
  await ereignis(page, set, 'pointerup', 62);
  expect(await src(page, 'set')).toMatch(/-oben\.png$/);
  await ereignis(page, '[aria-label="Play / Stop"]', 'pointerdown', 63);
  expect(await src(page, 'play')).toMatch(/-gedrueckt\.png$/);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  // Die Oberfläche zeichnet nach dem Ereignis neu, nicht darin: warten, bis die Taste oben ist (sofort gelesen wackelte
  // die Prüfung unter Last, schon beim Stand von Build 45 in 1 von 6 Läufen).
  await expect(page.locator('[data-teil="play"]')).toHaveAttribute('src', /-oben\.png$/);
});

// Gegenprüfung Lauf 14, Befund 6: PLAY, ▶ und REC, Halten ≥ 2 s, Abbruch an einer Funktionstaste.
test('Befund 6: PLAY, ▶, REC gedrückt; 2 s gehalten bleibt unten; Systemabbruch an einer Funktionstaste löst sie', async ({ page }) => {
  for (const [aria, teil] of [['Play / Stop', 'play'], ['Forward', 'vor'], ['Record', 'rec']]) {
    const t = `[aria-label="${aria}"]`;
    await ereignis(page, t, 'pointerdown', 70);
    expect(await src(page, teil), teil).toMatch(/-gedrueckt\.png$/);
    if (teil === 'rec') {
      await page.waitForTimeout(2100);
      expect(await src(page, teil), teil + ' nach 2 s').toMatch(/-gedrueckt\.png$/);
    }
    await ereignis(page, t, 'pointerup', 70);
    expect(await src(page, teil), teil).toMatch(/-oben\.png$/);
  }
  await ereignis(page, '[aria-label^="EDIT"]', 'pointerdown', 71);
  expect(await src(page, 'bearbeiten')).toMatch(/-gedrueckt\.png$/);
  await ereignis(page, '[aria-label^="EDIT"]', 'pointercancel', 71);
  await expect.poll(() => src(page, 'bearbeiten'), { timeout: 1000 }).toMatch(/-oben\.png$/);
});

// Gegenprüfung Lauf 14, Befund 7: Der Fingerweg des Rads wird in App-Pixel umgerechnet, auch wenn das Gehäuse skaliert ist.
test('Befund 7: Rad bei skaliertem Gehäuse (430 × 932) — 3 Bildschirm-px = 2,7 App-px = 4 Achtel-Rillen', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 932 });
  await page.waitForTimeout(300);
  const b = (await page.getByRole('slider', { name: /^Wheel/ }).boundingBox())!;
  const y = b.y + b.height / 2, x = b.x + b.width / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let k = 1; k <= 5; k++) await page.mouse.move(x + k * 0.6, y);
  await page.mouse.up();
  expect(await src(page, 'auswahlrad')).toMatch(/auswahlrad-04\.png$/);
});

// Lauf 15 (B33, Regel 4, FEHLER E3/E14): Geht die App weg, während AUFNEHMEN bereit steht oder läuft, wird die Aufnahme
// verworfen — das Display steht danach nicht mehr auf BEREIT (die App-Seite stellt die Sitzung zurück, `mikro.rs`).
// B75 (Willi 2026-11-17, löst Regel 4 aus Lauf 15 ab): Ein App-Wechsel lässt die Aufnahme laufen — Text aus den
// Notizen ablesen und dabei einsingen. Gehaltenes endet trotzdem (PUNCH-IN).
test('B75: App-Wechsel lässt AUFNEHMEN und die Take-Aufnahme laufen, gehaltene PUNCH-IN-Effekte enden', async ({ page }) => {
  const wechseln = () =>
    page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    });
  for (const phase of ['bereit', 'laeuft']) {
    await page.evaluate((p) => (globalThis as any).__groovebox.setState({ padMode: 'sound', cat: 7, aufnahme: { phase: p, mikro: 'IPHONE', pegel: -30, sek: 1 } }), phase);
    await expect(page.locator('[data-zone="display"]')).toContainText('RECORD ·');
    await wechseln();
    expect(await page.evaluate(() => (globalThis as any).__groovebox.state.aufnahme?.phase)).toBe(phase);
    await expect(page.locator('[data-zone="display"]')).toContainText('RECORD ·');
  }
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ aufnahme: null, takeAufn: { phase: 'laeuft', nr: 3, teil: 0, spur: 9, sek: 2 }, held: { 4: true }, latch: { 6: true } }));
  await wechseln();
  const st = await page.evaluate(() => { const s = (globalThis as any).__groovebox.state; return { take: s.takeAufn?.phase, held: s.held, latch: s.latch }; });
  expect(st).toEqual({ take: 'laeuft', held: {}, latch: { 6: true } });
});

// Lauf 18 (R1, R2; Willi 2026-10-21): echte Ereignisfolgen — Stimm-Effekt-Pad: Tipp = an und seine Regler, Tipp auf das
// sichtbare = aus, 2 s Halten wirkt wie ein Tipp; HALL bleibt An/Aus. REC im Stand zeigt die REC-Seite, PLAY führt zurück.
test('Lauf 18: KORRIGIEREN tippen zeigt TEMPO · MENGE, nochmal aus; REC im Stand zeigt die REC-Seite', async ({ page }) => {
  await page.evaluate(() => {
    const l = (globalThis as any).__groovebox;
    l.updTrack(5, (t: any) => { t.sound = 'vocals'; t.chain = []; t.chainMenge = []; });
    l.setState({ sel: 5, padMode: 'spurfx', view: 'spur', page: 'modus', overlay: null, ovHide: false });
  });
  const pad = page.locator('[data-zone="pad"]', { hasText: /TUNE$/ });
  const hall = page.locator('[data-zone="pad"]', { hasText: /^(TRACK|ON)REVERB$/ });
  const zust = () => page.evaluate(() => { const s = (globalThis as any).__groovebox.state; return [s.tracks[5].chain.join(), s.fxSeite?.name ?? null]; });
  const reglerzeile = page.locator('[data-zone="reglerzeile"]');
  const tipp = async (ort: typeof pad, id: number, ms = 0) => {
    await ort.dispatchEvent('pointerdown', { pointerId: id, bubbles: true });
    if (ms) await page.waitForTimeout(ms);
    await ort.dispatchEvent('pointerup', { pointerId: id, bubbles: true });
    await ort.dispatchEvent('pointerleave', { pointerId: id, bubbles: true });
  };
  await tipp(pad, 41);
  expect(await zust()).toEqual(['Tune', 'Tune']);
  await expect(reglerzeile).toContainText('SPEED');
  await expect(reglerzeile).toContainText('AMOUNT');
  await tipp(pad, 42, 2000); // gehalten = getippt: seine Regler sind zu sehen → aus
  expect(await zust()).toEqual(['', null]);
  await expect(reglerzeile).not.toContainText('SPEED');
  await tipp(hall, 43);
  expect(await zust()).toEqual(['Reverb', null]);
  await tipp(hall, 44);
  expect(await zust()).toEqual(['', null]);
  // R1 auf einer Melodie-Spur (die Take-Aufnahme gibt es nur am iPhone).
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ sel: 8, padMode: 'spiel', page: 'note' }));
  await tipp(page.locator('[aria-label="Record"]'), 50, 700);
  await expect(reglerzeile).toContainText('REC LENGTH');
  await expect(reglerzeile).toContainText('COUNT-IN');
  await tipp(page.locator('[aria-label="Play / Stop"]'), 51);
  await expect(reglerzeile).not.toContainText('REC LENGTH');
  expect(await page.evaluate(() => { const s = (globalThis as any).__groovebox.state; return [s.rec, s.playing]; })).toEqual([true, true]);
});
