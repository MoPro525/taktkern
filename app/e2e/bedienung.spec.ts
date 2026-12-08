// T5 im Browser (WebKit 390×844): Die Kernbedienung mit echten Klicks. Geprüft wird an Elementen (aria-Label,
// Rolle), nie am Seitentext (FEHLER.md Nr. 16). Ohne Tauri bleibt der Motor stumm; die Logik ist dieselbe.
import { type Page } from '@playwright/test';
import { expect, test, bereit, grundstellung, stellung, ziehen } from './hilfe';

const taste = (p: Page, name: string) => p.getByRole('button', { name: new RegExp('^' + name + '( |$)') }).click();
// Lauf 10 (B24): Spurnamen sind Ordnernamen (SYNTH-BASS, 808).
const titel = (p: Page) => p.locator('span', { hasText: /^\d\d [A-ZÄÖÜ0-9 —·-]+$/ }).first();

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await bereit(page);
  await grundstellung(page);
});

test('Cursor per Zelle und ◀ ▶, SET setzt eine Note auf einen leeren Step und löscht sie wieder', async ({ page }) => {
  // Takt 5 Step 3 (Index 66) ist im Demo-Beat leer; gezählt wird an der Kontextzeile, nicht am Seitentext
  // (Prüfbefund B3: „A2“ stand auch auf einem Pad).
  await page.getByRole('button', { name: 'Bar 5 step 2', exact: true }).click();
  await page.getByRole('button', { name: 'Forward' }).click();
  // Dahinter steht in SPIEL der Akkord, dem das Licht folgt (FITS …).
  const ort = page.getByText(/^BAR 5 · STEP 3 · /);
  const note = ort.locator('xpath=following-sibling::span');
  await expect(note).toHaveText('—');
  await page.getByRole('button', { name: 'Set or load' }).click();
  await expect(note).toHaveText('A2');
  await page.getByRole('button', { name: 'Set or load' }).click();
  await expect(note).toHaveText('—');
});

test('ANSICHT-Schieber ALLE, Rad wählt Spur, SET öffnet sie', async ({ page }) => {
  await stellung(page, 'VIEW', 1, 5);
  await expect(page.getByRole('button', { name: 'Open track 1', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Forward' }).click();
  await page.getByRole('button', { name: 'Set or load' }).click();
  await expect(page.getByRole('button', { name: 'Bar 1 step 1', exact: true })).toBeVisible();
  // Lauf 10 (B24): Name = Unterordner des Klangs.
  await expect(titel(page)).toHaveText('10 E-PIANO');
});

test('KIT: 16 Pads wie überall (Lauf 13, D15); Funktionstaste leuchtet allein', async ({ page }) => {
  const hoeheSpiel = (await page.locator('[data-zone="pad"]').first().boundingBox())!.height;
  // XMAS-Update 1.2.0: KIT ist SHIFT + STEP; die Taste STEP/KIT ist in den Bildern das Bauteil `akkord` (Reihe 1, Platz 2).
  await taste(page, 'STEP');
  await page.evaluate(() => { const v = (globalThis as any).__groovebox.renderVals(); v.fkShift.down(); v.fkShift.up(); });
  // Lauf 14 (C10): Die Leuchte liegt über der Linse im Blender-Bild (`Front.tsx`), nicht mehr in der Taste.
  const leuchtend = await page.locator('[data-zone="led"]').evaluateAll((ls) => ls.map((l) => (l as HTMLElement).dataset.taste));
  expect(leuchtend).toEqual(['akkord']);
  await expect(page.locator('[data-zone="pad"]')).toHaveCount(16);
  // KIT: Reihe 1–2 = die acht Slots (Kennzeile 01–08), darunter die Werkzeuge (PICK SAMPLE …).
  const pads = page.locator('[data-zone="pad"]', { hasText: /^0[1-8]/ });
  await expect(pads).toHaveCount(8);
  await expect(page.locator('[data-zone="pad"]', { hasText: /PICK SAMPLE/ })).toHaveCount(1);
  const box = await pads.first().boundingBox();
  expect(Math.abs(box!.height - hoeheSpiel)).toBeLessThan(1); // eine Pad-Geometrie
});

test('SOUND: Liste der Bibliothek, Kategorie wechseln, laden', async ({ page }) => {
  await taste(page, 'SOUND');
  await expect(page.getByText('BASS · SYNTH BASS')).toBeVisible(); // Lauf 8: Kategorie · Unterordner
  await page.locator('button', { hasText: 'CATEGORY' }).filter({ hasText: 'KEYS' }).click();
  await expect(page.getByText('KEYS · GRAND PIANO')).toBeVisible();
  await page.locator('button', { hasText: 'FOLDER' }).filter({ hasText: 'MALLETS' }).click();
  await expect(page.getByText('KEYS · MALLETS')).toBeVisible();
  await page.getByRole('button', { name: 'Set or load' }).click();
  await expect(page.getByText('LOADED').first()).toBeVisible();
});

test('STUMM in Ansicht ALLE: Pad schaltet die Spur stumm, die Zeile zeigt M', async ({ page }) => {
  await stellung(page, 'VIEW', 1, 5);
  await taste(page, 'MUTE');
  const kick = page.getByRole('button', { name: 'Open track 1', exact: true });
  await expect(kick).not.toContainText('M');
  await page.locator('button', { hasText: 'KICK' }).filter({ hasText: 'ON' }).click();
  await expect(kick).toContainText('M');
});

test('PLAY leuchtet beim Lauf, zweites PLAY hält an', async ({ page }) => {
  const play = page.getByRole('button', { name: 'Play / Stop' });
  await play.click();
  // Lauf 14: Das eingravierte Dreieck im Blender-Bild leuchtet (v10: Dreieck orange).
  await expect(page.locator('[data-zone="play-licht"]')).toBeVisible();
  await play.click();
  await expect(page.locator('[data-zone="play-licht"]')).toHaveCount(0);
});

// Lauf 8, B4: SHIFT + SET nimmt die letzte Berührung zurück; die App meldet jede Berührung (pointerdown) als Geste.
test('SHIFT + SET nimmt die gesetzte Note zurück und meldet „ZURÜCK · NOTE GESETZT“', async ({ page }) => {
  await page.getByRole('button', { name: 'Bar 5 step 3', exact: true }).click();
  // Dahinter steht in SPIEL der Akkord, dem das Licht folgt (FITS …).
  const ort = page.getByText(/^BAR 5 · STEP 3 · /);
  const note = ort.locator('xpath=following-sibling::span');
  await page.getByRole('button', { name: 'Set or load' }).click();
  await expect(note).toHaveText('A2');
  await page.getByRole('button', { name: 'SHIFT', exact: true }).click();
  await page.getByRole('button', { name: 'Set or load' }).click();
  await expect(note).toHaveText('—');
  const meldung = page.locator('[data-zone="inhalt"]');
  await expect(meldung.getByText('UNDO', { exact: true })).toBeVisible();
  await expect(meldung.getByText('NOTE SET', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Set or load' }).click();
  await expect(meldung.getByText('NOTHING TO UNDO', { exact: true })).toBeVisible();
});

// Gegenprüfung Lauf 9, Befund 2: WebKit meldet nach `pointerup` noch `pointerout`/`pointerleave`. Ein Loslassen darf nur einmal
// zählen — sonst springt der Cursor weiter, obwohl ein Pad noch gehalten ist, und der dritte Ton landet daneben.
test('Pad halten + weitere tippen: alle Töne auf denselben Step, auch wenn jedes Loslassen doppelt gemeldet wird', async ({ page }) => {
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ sel: 9, cursor: 10, padMode: 'spiel' }));
  const pad = (n: string) => page.locator('[data-zone="pad"]').filter({ hasText: new RegExp(n + '$') });
  const ereignis = (n: string, art: string, id: number) => pad(n).dispatchEvent(art, { pointerId: id, bubbles: true });
  await ereignis('A3', 'pointerdown', 1);
  for (const [n, id] of [['C4', 2], ['E4', 3]] as const) {
    await ereignis(n, 'pointerdown', id);
    await ereignis(n, 'pointerup', id);
    await ereignis(n, 'pointerout', id); // daraus macht React `onPointerLeave`
    await ereignis(n, 'pointerleave', id);
  }
  const stand = () => page.evaluate(() => { const s = (globalThis as any).__groovebox.state; return { toene: s.tracks[9].notes[10]?.toene, cursor: s.cursor }; });
  expect(await stand()).toEqual({ toene: [57, 60, 64], cursor: 10 });
  await ereignis('A3', 'pointerup', 1);
  await ereignis('A3', 'pointerout', 1);
  await ereignis('A3', 'pointerleave', 1);
  expect(await stand()).toEqual({ toene: [57, 60, 64], cursor: 11 });
});

// Gegenprüfung Lauf 9, Zwischenhalt 2, Befund 3: Moduswechsel mit gehaltenem AKKORD-Pad — die Töne enden mit dem
// Wechsel, das Loslassen des Fingers auf dem Pad des neuen Modus löst nichts mehr aus.
test('AKKORD-Pad halten, Modus wechseln, loslassen: nichts bleibt hängen', async ({ page }) => {
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ sel: 9, cursor: 0, padMode: 'akkord' }));
  const pad = page.locator('[data-zone="pad"]').first();
  const ereignis = (art: string) => pad.dispatchEvent(art, { pointerId: 3, bubbles: true });
  await ereignis('pointerdown');
  expect(await page.evaluate(() => Object.keys((globalThis as any).__groovebox._klingt))).toEqual(['akk:0']);
  await page.getByRole('button', { name: /^PLAY/ }).first().click(); // seit „Akkorde neu“ ist SHIFT + AKKORD frei: ein Funktionswechsel
  expect(await page.evaluate(() => (globalThis as any).__groovebox.state.padMode)).toBe('spiel');
  expect(await page.evaluate(() => Object.keys((globalThis as any).__groovebox._klingt))).toEqual([]);
  await ereignis('pointerup');
  await ereignis('pointerout');
  await ereignis('pointerleave');
  expect(await page.evaluate(() => Object.keys((globalThis as any).__groovebox._klingt))).toEqual([]);
  expect(await page.evaluate(() => (globalThis as any).__groovebox.state.root)).toBe(9); // GRUNDTON C nicht ausgelöst
});

// Zwischenhalt Lauf 10, Befund 1 und 9: Ein Druck, der die Pad-Ansicht umschaltet (Kit-Pad wählt eine Spur mit
// Melodie-Klang → SPIEL zeigt Töne), darf den Ton nicht hängen lassen — losgelassen wird das Pad, das gedrückt wurde.
test('Kit-Pad auf einem Melodie-Slot halten und loslassen: der Ton endet, obwohl die Pads umschalten', async ({ page }) => {
  await page.evaluate(() => {
    const l = (globalThis as any).__groovebox;
    const bass = (globalThis as any).__groovebox_sounds.BASS[0];
    l.updTrack(5, (t: any) => { t.sound = bass; });
    l.setState({ sel: 0, padMode: 'spiel', playing: false });
  });
  const pad = page.locator('[data-zone="pad"]').nth(5);
  const ereignis = (art: string) => pad.dispatchEvent(art, { pointerId: 4, bubbles: true });
  await ereignis('pointerdown');
  const zustand = () => page.evaluate(() => { const l = (globalThis as any).__groovebox; return { klingt: Object.keys(l._klingt), sel: l.state.sel, kit: l.renderVals().pads[0].tag === 'PLAY · KIT' }; });
  expect(await zustand()).toEqual({ klingt: ['drum:5'], sel: 5, kit: false });
  await ereignis('pointerup');
  await ereignis('pointerout');
  await ereignis('pointerleave');
  expect(await zustand()).toEqual({ klingt: [], sel: 5, kit: false });
});

test('XMAS 1.2.0 · STEP mit echten Klicks: Pad setzt und löscht, ▶ blättert; F18: langer Name läuft nur in der markierten Zeile', async ({ page }) => {
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ sel: 2, view: 'spur', cursor: 0 }));
  await taste(page, 'STEP');
  const pads = page.locator('[data-zone="pad"]');
  const noten = () => page.evaluate(() => (globalThis as any).__groovebox.state.tracks[2].notes.map((n: unknown, i: number) => (n ? i : -1)).filter((i: number) => i >= 0));
  await pads.nth(1).click();
  expect(await noten()).toEqual([1, 12, 28, 30]);
  await pads.nth(1).click();
  expect(await noten()).toEqual([12, 28, 30]);
  await page.getByRole('button', { name: 'Forward' }).click();
  await pads.nth(3).click();
  expect(await noten()).toEqual([12, 19, 28, 30]);
  // F18: SOUND › SAMPLE mit einem langen Dateinamen; nur die markierte Zeile hat eine laufende Animation.
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ padMode: 'sound', shift: false, cat: 7, ordner: 0, sel2: 1, ovHide: false, overlay: null,
    samples: [{ id: 's-1', name: 'KICK HARD', datei: 'KICK HARD FROM THE BASEMENT SESSION 2026 TAKE 03', art: 'schlag', grundton: 60, laenge: 1, zeit: 2, gruppe: 'MY KICKS' },
      { id: 's-2', name: 'KICK SOFT FROM THE GARAGE', art: 'schlag', grundton: 60, laenge: 1, zeit: 1, gruppe: 'MY KICKS' }] }));
  const lauf = page.locator('[data-lauf]');
  await expect(lauf).toHaveCount(1);
  await expect(lauf).toHaveText('KICK HARD FROM THE BASEMENT SESSION 2026 TAKE 03');
  expect(await lauf.evaluate((e) => e.firstElementChild!.getAnimations().length)).toBe(1);
});

// F23 (Willi 2026-11-30; Vorbild MPC ERASE): Ein Finger hält SET, ein zweiter wischt über das Rad — jede überfahrene
// Note der Spur ist weg, Loslassen meldet CLEARED. Der SET-Finger ist ein eigener Zeiger (Kennung 7), wie am iPhone.
test('SET halten und Rad wischen löscht die überfahrenen Steps, Loslassen meldet CLEARED', async ({ page }) => {
  const zustand = () => page.evaluate(() => (globalThis as any).__groovebox.state);
  await page.getByRole('button', { name: 'Bar 3 step 9', exact: true }).click(); // Step 40
  const vorher = await zustand();
  const noten = (s: any) => s.tracks[s.sel].notes.map((n: unknown, i: number) => (n ? i : -1)).filter((i: number) => i >= 40 && i <= 45);
  expect(noten(vorher).length).toBeGreaterThan(0);
  const set = page.getByRole('button', { name: 'Set or load' });
  const sb = (await set.boundingBox())!;
  const finger = (typ: string) => set.dispatchEvent(typ, { pointerId: 7, pointerType: 'touch', isPrimary: false, bubbles: true, clientX: sb.x + sb.width / 2, clientY: sb.y + sb.height / 2 });
  await finger('pointerdown');
  await expect(page.getByText('HOLD SET · WHEEL CLEARS')).toBeVisible();
  const r = (await page.getByRole('slider', { name: /^Wheel/ }).boundingBox())!;
  await ziehen(page, r.x + r.width / 2 - 40, r.y + r.height / 2, 60, 0); // 5 Steps weiter
  const nachher = await zustand();
  expect(nachher.cursor).toBe(45);
  expect(noten(nachher)).toEqual([]);
  await finger('pointerup');
  await expect(page.getByText(/^CLEARED \d+$/)).toBeVisible();
  expect((await zustand()).setZug).toBeNull();
});

// F28 (Willi 2026-12-01 nach Build 55): In STEP wählt das Rad alle 16 Spuren, SET halten + Rad löscht wie in PLAY, ein
// gehaltenes Step-Pad + Rad ändert auf einer melodischen Spur den Ton des Steps. Die haltenden Finger sind eigene Zeiger
// (Kennung 7 und 8), wie am iPhone; das Rad dreht die Maus.
test('F28 · STEP: Rad über alle 16 Spuren, SET halten + Rad löscht, Step halten + Rad wählt den Ton', async ({ page }) => {
  const zustand = () => page.evaluate(() => (globalThis as any).__groovebox.state);
  const r = (await page.getByRole('slider', { name: /^Wheel/ }).boundingBox())!;
  // je Wisch höchstens 5 Rasten (12 px), damit der Finger auf dem Rad bleibt
  const rad = async (rasten: number) => {
    for (let rest = rasten; rest !== 0;) { const n = Math.sign(rest) * Math.min(5, Math.abs(rest)); await ziehen(page, r.x + r.width / 2 - n * 6, r.y + r.height / 2, n * 12, 0); rest -= n; }
  };
  const finger = async (ort: ReturnType<typeof page.locator>, id: number, typ: string) => {
    const b = (await ort.boundingBox())!;
    await ort.dispatchEvent(typ, { pointerId: id, pointerType: 'touch', isPrimary: false, bubbles: true, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 });
  };
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ sel: 6, view: 'spur', cursor: 0 }));
  await taste(page, 'STEP');
  // Regel 2: über Spur 08 hinaus bis zur 16.
  await rad(15);
  const s1 = await zustand();
  expect([s1.sel, s1.padMode]).toEqual([15, 'step']);
  await rad(-7);
  expect((await zustand()).sel).toBe(8); // BASS
  // Regel 3: Step 1 halten, Rad dreht seinen Ton.
  const pad0 = page.locator('[data-zone="pad"]').nth(0);
  const vorher = (await zustand()).tracks[8].notes[0].toene[0];
  await finger(pad0, 8, 'pointerdown');
  await page.waitForTimeout(450);
  expect((await zustand()).stepHalt).toBe(0);
  await rad(3);
  const s2 = await zustand();
  expect(s2.sel).toBe(8);
  expect(s2.tracks[8].notes[0].toene[0]).toBeGreaterThan(vorher);
  await finger(pad0, 8, 'pointerup');
  expect((await zustand()).stepHalt ?? null).toBeNull();
  // Regel 1: SET halten + Rad löscht auf der KICK (Spur 1).
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ sel: 0, cursor: 0 }));
  const set = page.getByRole('button', { name: 'Set or load' });
  await finger(set, 7, 'pointerdown');
  await expect(page.getByText('HOLD SET · WHEEL CLEARS')).toBeVisible();
  await rad(8);
  const s3 = await zustand();
  expect(s3.tracks[0].notes.slice(0, 9).filter(Boolean)).toEqual([]);
  expect(s3.sel).toBe(0);
  await finger(set, 7, 'pointerup');
  await expect(page.getByText(/^CLEARED \d+$/)).toBeVisible();
  expect((await zustand()).setZug).toBeNull();
});
