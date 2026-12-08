// Bedienung · SOUND aus der Bibliothek, Laden und Audio-Neustart, Klang in der Titelzeile, Spurname und Spurart, Vorhören in den Listen.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it, vi } from 'vitest';
import { zeileVonEigenemKit } from './klanglisten';
import { Maschine } from './maschine';
import { akkordName, befehleAus, FORM_GRUND, kennung, klangWahl, ORDNER, SOUND0 as SOUND_START, SOUNDS, slotName, spurArt, spurName, type JsBefehl } from './musik';
import { MotorVerbindung } from '../motor';
import { F, PAD } from '../design';
import { neu, taste, v, z } from './bedien-hilfe';

/** Freigeschaltetes Gerät (Season, Regel 5): Nur dort stehen die Weihnachts-Inhalte zur Wahl. */
const SEASON_FREI = { xmas2026: true, fenster: true };

describe('D2 · SOUND aus der Bibliothek', () => {
  it('Kategorie-Pads, Liste im Display, Rad + SET lädt den Klang auf die Spur', () => {
    const { m } = neu();
    taste(m, 'SOUND');
    expect(v(m).showList).toBe(true);
    expect(v(m).ctxLeft).toBe('BASS · SYNTH BASS'); // Lauf 8: Kategorie · Unterordner
    v(m).pads[4].down(); // FLÄCHEN
    expect(v(m).ctxLeft).toBe('PADS · SYNTH PAD');
    v(m).next();
    const alt = z(m);
    v(m).toggle();
    const name = SOUNDS['PADS'][1];
    expect(m.state.tracks[8].sound).toBe(name);
    expect(klangWahl(alt, z(m))).toEqual([{ teil: 0, spur: 8, kennung: kennung(name, 8) }]);
    // Neue Klangfarbe → Noten neu senden (Bass-Lage entfällt für eine Fläche: eine Oktave höher)
    // T1: nur im laufenden Teil — der Klang gehört dem Teil, Teil 2 spielt weiter den Bass.
    const b = befehleAus(alt, z(m)).filter((x) => x.art === 'step' && x.index === 0);
    expect(b).toEqual([0].map((teil) => ({ art: 'step', teil, spur: 8, index: 0, toene: [45], laenge: 2, velo: 100, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0 })));
  });

  it('Lauf 8 (B13), D1/D2: DRUMS → Unterordner HI-HAT, nach Genre gruppiert, nur das zuletzt gewählte Genre offen; SET auf einer Genre-Zeile klappt sie auf, SET auf einem Klang lädt ihn', () => {
    const { m } = neu();
    m.setState({ sel: 4 }); // Spur 5 (Hi-Hat offen)
    taste(m, 'SOUND');
    v(m).pads[0].down(); // DRUMS
    expect(v(m).pads.slice(8).map((p: { main: string }) => p.main)).toEqual(['KICK', 'SNARE', 'CLAP', 'HI-HAT', 'CYMBAL', 'TOM', 'PERC', 'PREVIEW']);
    v(m).pads[11].down(); // HI-HAT
    expect(v(m).ctxLeft).toBe('DRUMS · HI-HAT');
    // D3: im Demo-Projekt (wie in einem neuen) ist das Genre des Startkits offen, die anderen sind je eine Zeile.
    expect(v(m).listRows[0]).toMatchObject({ mark: '−', name: 'ANALOG 808/909' });
    expect(m.state.sel2).toBe(1); // der erste Klang
    const zeilen = () => v(m).listRows.map((r: { mark: string; name: string }) => r.mark + r.name);
    const gewaehlt = () => v(m).listRows.find((r: { bg: string }) => r.bg === F.displayHell)?.name ?? '';
    for (let i = 0; i < 40 && gewaehlt() !== 'LO-FI'; i++) v(m).next();
    expect(zeilen()).toContain('+LO-FI');
    expect(v(m).listRows.some((r: { name: string }) => r.name.includes('· Lo-Fi'))).toBe(false); // zugeklappt
    v(m).toggle(); // LO-FI auf, ANALOG zu
    expect([m.state.drumGenre, gewaehlt(), zeilen()[0]]).toEqual(['LO-FI', 'LO-FI', '+ANALOG 808/909']);
    for (let i = 0; i < 40 && gewaehlt() !== 'Hi-Hat Open · Lo-Fi'; i++) v(m).next();
    const alt = z(m);
    v(m).toggle();
    expect(klangWahl(alt, z(m))).toEqual([{ teil: 0, spur: 4, kennung: 'dr-lofi-kit/lf-hat-open' }]);
    expect(m.state.drumGenre).toBe('LO-FI');
  });

  it('ein Name ohne Klang in der Bibliothek macht die Spur still statt den alten Klang weiterzuspielen', () => {
    const { m } = neu();
    const alt = z(m);
    m.updTrack(8, (t: { sound: string }) => { t.sound = 'GIBT ES NICHT'; });
    expect(klangWahl(alt, z(m))).toEqual([{ teil: 0, spur: 8, kennung: null }]);
  });

  it.skip('Lauf 11 (B29): kein Ordner ZULETZT; unten rechts fest VORHÖREN — spielt den markierten Eintrag, lädt nichts', () => {
    const gehoert: [string, number][] = [];
    const m = new Maschine({ klangVorhoeren: (n: string, s: number) => gehoert.push([n, s]) });
    m.setState({ season: SEASON_FREI }); // der Ordner XMAS steht nur auf einem freigeschalteten Gerät da (season.ts)
    taste(m, 'SOUND'); // BASS
    expect(v(m).pads.slice(8).map((p: { main: string }) => p.main)).toEqual(['SYNTH BASS', '808', 'ELECTRIC BASS', 'UPRIGHT BASS', 'XMAS' /* F26 */, '', '', 'PREVIEW']);
    v(m).next();
    v(m).pads[15].down();
    expect(gehoert).toEqual([[SOUNDS.BASS[1], 8]]);
    expect(m.state.toast).toEqual({ l: 'PREVIEW', v: SOUNDS.BASS[1] });
    expect(m.state.tracks[8].sound).toBe(SOUND_START[8]);
    // SET lädt; es entsteht kein ZULETZT-Ordner.
    v(m).toggle();
    expect(v(m).pads.slice(8).map((p: { main: string }) => p.main)).not.toContain('ZULETZT');
    expect('zuletzt' in m.state).toBe(false);
  });

  it('Lauf 11 (B29): DRUMS mit eigenem Drum-Klang hat 8 Ordner — das siebte Pad schaltet bei jedem Tipp durch die übrigen (Vorbild MPC-Bank)', () => {
    const { m } = neu();
    m.setState({ eigene: [{ name: 'BUMM', sound: SOUND_START[0], form: { ...FORM_GRUND, freq: 30 }, decay: 100 }] });
    taste(m, 'SOUND');
    v(m).pads[0].down(); // DRUMS
    const ordner = () => v(m).pads.slice(8).map((p: { main: string }) => p.main);
    expect(ordner()).toEqual(['KICK', 'SNARE', 'CLAP', 'HI-HAT', 'CYMBAL', 'TOM', 'PERC', 'PREVIEW']);
    expect(v(m).pads[14].tag).toBe('FOLDER ▸');
    v(m).pads[14].down(); // PERC
    expect(v(m).ctxLeft).toBe('DRUMS · PERC');
    v(m).pads[14].down(); // weiter: EIGENE
    expect([v(m).ctxLeft, ordner()[6]]).toEqual(['DRUMS · USER', 'USER']);
    expect(v(m).listRows.map((r: { name: string }) => r.name)).toEqual(['BUMM']);
    v(m).pads[14].down(); // wieder PERC
    expect(v(m).ctxLeft).toBe('DRUMS · PERC');
  });
});

describe('L12 · ein früher Pad-Druck wartet, bis die Klänge geladen sind', () => {
  it('Befehle hinter einem Ladevorgang kommen erst danach beim Motor an', async () => {
    const log: string[] = [];
    let fertig = () => {};
    const motor = new MotorVerbindung(async <T,>(b: string, a?: Record<string, unknown>) => {
      if (b === 'klaenge') await new Promise<void>((ok) => (fertig = ok));
      log.push(b + (a?.liste ? ':' + JSON.stringify(a.liste).slice(0, 20) : ''));
      return undefined as T;
    });
    motor.klaenge([{ spur: 0, kennung: 'fischer-tr808-kit/r808-kick' }]);
    motor.befehle([{ art: 'noteAn', spur: 0, ton: 60, velo: 100 }]);
    await new Promise((ok) => setTimeout(ok, 10));
    expect(log).toEqual([]);
    fertig();
    await new Promise((ok) => setTimeout(ok, 10));
    expect(log.map((x) => x.split(':')[0])).toEqual(['klaenge', 'befehle']);
  });
});

describe('Prüfung nach Build 34 (P1) · Audio-Neustart', () => {
  it('Der Abgleich nach einem Neustart leert den Motor vor dem Laden der Klänge und Takes', async () => {
    const log: string[] = [];
    const motor = new MotorVerbindung(async <T,>(b: string, a?: Record<string, unknown>) => {
      log.push(b === 'befehle' ? (a!.liste as JsBefehl[]).map((x) => x.art).join('+') : b);
      return undefined as T;
    });
    motor.abgleich([{ teil: 0, spur: 5, kennung: 'take', take: true }], [{ art: 'leeren' }, { art: 'tempo', bpm: 90 }]);
    motor.abgleich([{ spur: 0, kennung: 'x' }], [{ art: 'tempo', bpm: 91 }]);
    await new Promise((ok) => setTimeout(ok, 10));
    expect(log).toEqual(['leeren', 'klaenge', 'tempo', 'klaenge', 'tempo']);
  });
});

describe('Lauf 10, T3 · Klang der gewählten Spur in der Titelzeile (B23)', () => {
  it('rechts steht der Klang der gewählten Spur statt der Pad-Funktion; folgt Spurwahl, SOUND → SET und leerem Slot', () => {
    const { m } = neu();
    expect(v(m).klangLabel).toBe(m.state.tracks[8].sound);
    expect('padFn' in v(m)).toBe(false);
    m.setState({ sel: 0 });
    expect(v(m).klangLabel).toBe(SOUND_START[0]);
    // Funktion wechseln ändert die Titelzeile nicht (die Funktion zeigt die Taste).
    taste(m, 'CHORD');
    expect(v(m).klangLabel).toBe(SOUND_START[0]);
    // SOUND → anderer Klang → SET: die Titelzeile folgt.
    m.setState({ sel: 8 });
    taste(m, 'SOUND');
    v(m).next();
    v(m).toggle();
    expect(v(m).klangLabel).toBe(SOUNDS.BASS[1]);
    // Leerer Slot (SLOT LEEREN) bzw. leere Spur: „—“.
    m.setState({ sel: 13 });
    expect(v(m).klangLabel).toBe('—');
  });
});

describe('Lauf 10, T4 · Spurname und Spurart folgen dem Klang (B24)', () => {
  const klang = (m: Maschine, spur: number, sound: string) => m.updTrack(spur, (t: { sound: string }) => { t.sound = sound; });
  const ersterIn = (ordner: string) => Object.values(ORDNER).flat().find((o) => o.name === ordner)!.eintraege.find((e) => !e.kopf)!.name;

  it('eine Quelle: Name = Unterordner, Art aus der Kategorie (DRUMS und FX = Schlag); jeder Klang der Bibliothek hat einen Ordnernamen', () => {
    for (const c of Object.keys(SOUNDS)) for (const n of SOUNDS[c]) {
      expect(spurArt(n, 3)).toBe(c === 'DRUMS' || c === 'FX' ? 'schlag' : 'melodie');
      const ordner = ORDNER[c].find((o) => o.eintraege.some((e) => e.name === n))!.name;
      expect(spurName(n, 3)).toBe(ordner);
    }
    expect([spurArt('', 0), spurName('', 0)]).toEqual(['leer', '— EMPTY']);
    expect([spurArt('GIBT ES NICHT', 0), spurName('GIBT ES NICHT', 0)]).toEqual(['leer', '— EMPTY']);
    // Name und Art stehen nicht im Zustand (nichts nebenher gepflegt) und nicht in der Datei.
    const { m } = neu();
    for (const t of m.state.tracks) expect(Object.keys(t).filter((k) => k === 'name' || k === 'type')).toEqual([]);
  });

  it('Bass auf Spur 6: heißt SYNTH BASS, ist Melodie — SPIEL-Pads mit Tönen, CHORD mit Akkorden; vorhandene Noten bleiben', () => {
    const { m } = neu();
    const vorher = m.state.tracks[5].notes;
    klang(m, 5, SOUNDS.BASS[0]);
    expect(m.state.tracks[5].notes).toBe(vorher);
    m.setState({ sel: 5 });
    expect(v(m).trackLabel).toBe('06 SYNTH BASS');
    expect(m.spurArt(5)).toBe('melodie');
    taste(m, 'PLAY');
    expect(v(m).pads.some((p: { tag: string }) => p.tag === 'PLAY · KIT')).toBe(false);
    expect(v(m).pads.some((p: { tag: string }) => p.tag === 'ROOT')).toBe(true);
    taste(m, 'CHORD');
    expect(v(m).pads[0].main).toBe(akkordName(0, m.state.root, m.state.scale));
    // Steps zeigen Töne, nicht „SCHLAG“.
    m.setState({ cursor: 27 });
    expect(v(m).ctxRight).not.toBe('ONE-SHOT');
  });

  it('Klang auf Spur 14: Name und Art folgen sofort (ALLE, SPUR-Pads, MIX); ohne Klang wieder „— EMPTY“', () => {
    const { m } = neu();
    klang(m, 13, SOUNDS.KEYS[0]);
    m.setState({ view: 'alle' });
    expect(v(m).allRows[13].label).toBe('14 ' + spurName(SOUNDS.KEYS[0], 13));
    expect(v(m).allRows[13].fg).toBe(F.displayHell);
    m.setState({ padMode: 'spuren', shift: true });
    expect(v(m).pads[13]).toMatchObject({ main: spurName(SOUNDS.KEYS[0], 13), bg: PAD.hell });
    m.setState({ padMode: 'mix', shift: false });
    expect(v(m).pads[13].main).toBe(spurName(SOUNDS.KEYS[0], 13));
    klang(m, 13, '');
    m.setState({ padMode: 'spuren', shift: true });
    expect(v(m).pads[13]).toMatchObject({ main: '— EMPTY', bg: PAD.dunkel });
  });

  it('Kick auf Spur 12: Schlag — SPIEL spielt ihn in 16 Lautstärken (Vorbild MPC 16 Levels) und setzt gestoppt den Step mit dieser Lautstärke; CHORD „—“', () => {
    const f = neu();
    const kick = ersterIn('KICK');
    klang(f.m, 11, kick);
    f.m.setState({ sel: 11, cursor: 2 });
    taste(f.m, 'PLAY');
    const pads = v(f.m).pads;
    expect(pads.length).toBe(16);
    expect(pads.map((p: { main: string }) => p.main)).toEqual(['103', '111', '119', '127', '71', '79', '87', '95', '40', '48', '56', '64', '8', '16', '24', '32']);
    pads[3].down();
    expect(f.gespielt.at(-1)).toEqual([11, 57, 0]);
    expect(f.m.state.tracks[11].notes[2]).toMatchObject({ toene: [57], v: 127 });
    pads[3].up();
    expect(f.losgelassen.at(-1)).toEqual([11, 57, 0]);
    expect(v(f.m).ctxRight).toBe('ONE-SHOT');
    taste(f.m, 'CHORD');
    expect(v(f.m).pads[0].main).toBe('—');
    // Auf Spur 1–8 bleibt es bei den Kit-Pads.
    f.m.setState({ sel: 0 });
    taste(f.m, 'PLAY');
    expect(v(f.m).pads[0].tag).toBe('PLAY · KIT');
  });

  it('eigener Klang: die Spur heißt wie er; wird er danach anders geformt, wieder wie der Unterordner', () => {
    const { m } = neu();
    m.setState({ eigene: [{ name: 'WUMMS', sound: m.state.tracks[8].sound, form: { ...FORM_GRUND, freq: 40 }, decay: 100 }] });
    expect(m.spurName(8)).toBe('SYNTH BASS');
    m.updTrack(8, (t) => { t.form = { ...FORM_GRUND, freq: 40 }; });
    expect(m.spurName(8)).toBe('WUMMS');
    expect(v(m).trackLabel).toBe('09 WUMMS');
    m.updTrack(8, (t) => { t.form = { ...FORM_GRUND, freq: 41 }; });
    expect(m.spurName(8)).toBe('SYNTH BASS');
  });

  it('KIT bleibt fest an den Spuren 1–8: ein Melodie-Klang dort steht mit Namen im Slot; ein Schlag auf Spur 12 gehört nicht dazu; KIT LADEN füllt 1–8', () => {
    const { m } = neu();
    klang(m, 5, SOUNDS.BASS[0]);
    klang(m, 11, ersterIn('KICK'));
    m.setState({ padMode: 'kit', shift: true, sel: 0 });
    const slots = v(m).pads.slice(0, 8);
    expect(slots.map((p: { tag: string }) => p.tag)).toEqual(['01', '02', '03', '04', '05', '06', '07', '08']);
    expect(slots[5].main).toBe(slotName(SOUNDS.BASS[0], 5)); // der Melodie-Klang mit Namen im Slot
    m.setState({ sel: 5 });
    expect(v(m).trackLabel).toBe('06 SYNTH BASS');
    m.setState({ padMode: 'spiel', shift: false, sel: 0 }); // PLAY auf einer Drum-Spur: Reihe 1–2 = dieselben 8 Spuren; Lauf 13 (D16): die Kick auf Spur 12 in Reihe 3
    expect(v(m).pads.slice(0, 8).map((p: { main: string }) => p.main)).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((i) => m.spurName(i)));
    expect(v(m).pads[11].main).toBe('KICK');
    expect(v(m).pads[11].tag).toBe('PLAY · KIT');
    // KIT LADEN setzt die Spuren 1–8, nicht die Kick auf Spur 12.
    const slot = { sound: SOUND_START[0], pan: 0, vol: 80, decay: 100, filter: 50, form: FORM_GRUND };
    m.setState({ kits: [{ name: 'K', slots: Array.from({ length: 8 }, () => slot) }], padMode: 'kit', shift: true, overlay: 'kits', kitSel: zeileVonEigenemKit(m.state, 0) });
    m.setState({ shift: false });
    v(m).toggle();
    expect(m.state.tracks.slice(0, 8).every((t: { sound: string }) => t.sound === SOUND_START[0])).toBe(true);
    expect(m.state.tracks[11].sound).toBe(ersterIn('KICK'));
  });
});

describe('Lauf 10, T5 · Vorhören in den Listen (B19)', () => {
  const mitVorhoeren = () => {
    const gehoert: [string, number][] = [];
    const m = new Maschine({ klangVorhoeren: (n: string, s: number) => gehoert.push([n, s]) });
    return { m, gehoert };
  };
  const markiert = (m: Maschine) => v(m).listRows.find((r: { bg: string }) => r.bg === F.displayHell)?.name ?? '';

  it('SOUND: der markierte Eintrag klingt erst, wenn das Rad stehen bleibt — schnelles Drehen spielt nur den letzten', () => {
    vi.useFakeTimers();
    try {
      const { m, gehoert } = mitVorhoeren();
      taste(m, 'SOUND');
      for (let i = 1; i < 6; i++) { v(m).onWheel({ target: { value: String(i) } }); vi.advanceTimersByTime(40); }
      expect(gehoert).toEqual([]); // noch in Bewegung
      vi.advanceTimersByTime(150);
      expect(gehoert).toEqual([[markiert(m), 8]]);
      expect(gehoert[0][0]).toBe(SOUNDS.BASS[5]);
      // Nicht geladen: die Spur behält ihren Klang (SET lädt wie bisher).
      expect(m.state.tracks[8].sound).toBe(SOUND_START[8]);
      // ◀ ▶ ebenso.
      v(m).prev(); v(m).prev();
      vi.advanceTimersByTime(200);
      expect(gehoert.at(-1)).toEqual([SOUNDS.BASS[3], 8]);
      expect(gehoert.length).toBe(2);
    } finally { vi.useRealTimers(); }
  });

  it('KIT · SAMPLE WÄHLEN: Rad spielt den markierten Teil; VORHÖREN spielt den markierten, nicht den geladenen; Zwischenzeilen klingen nie', () => {
    vi.useFakeTimers();
    try {
      const { m, gehoert } = mitVorhoeren();
      m.setState({ padMode: 'kit', shift: true, sel: 1 });
      v(m).pads.find((p: { main: string }) => p.main === 'PICK SAMPLE')!.down();
      expect(m.state.overlay).toBe('samples');
      v(m).next();
      vi.advanceTimersByTime(200);
      const n = markiert(m);
      expect(gehoert).toEqual([[n, 1]]);
      expect(n).not.toBe(m.state.tracks[1].sound);
      // VORHÖREN (SHIFT leuchtet in KIT): der markierte Eintrag sofort.
      v(m).pads.find((p: { main: string }) => p.main === 'PREVIEW')!.down();
      expect(gehoert.at(-1)).toEqual([n, 1]);
      expect(m.state.toast).toMatchObject({ l: 'PREVIEW', v: n });
      // Rad auf eine Zwischenzeile: es bleibt ein Klang markiert, und nur Klänge klingen.
      v(m).onWheel({ target: { value: '0' } });
      vi.advanceTimersByTime(200);
      expect(gehoert.every(([x]) => SOUNDS.DRUMS.includes(x))).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it('Liste vor dem Stehenbleiben verlassen: nichts klingt nach; ohne offene Liste spielt VORHÖREN den Klang des Slots', () => {
    vi.useFakeTimers();
    try {
      const f = { ...mitVorhoeren(), vor: [] as number[][] };
      const m = new Maschine({ klangVorhoeren: (x: string, s: number) => f.gehoert.push([x, s]), vorhoeren: (...a: number[]) => f.vor.push(a) });
      taste(m, 'SOUND');
      v(m).next();
      taste(m, 'PLAY'); // weg, bevor das Rad 150 ms stand
      vi.advanceTimersByTime(300);
      expect(f.gehoert).toEqual([]);
      m.setState({ padMode: 'kit', shift: true, sel: 0, overlay: null });
      v(m).pads.find((p: { main: string }) => p.main === 'PREVIEW')!.down();
      expect(f.gehoert).toEqual([]);
      expect(f.vor).toEqual([[0, 57, 0, 0]]);
    } finally { vi.useRealTimers(); }
  });

  it('MotorVerbindung: Vorhören wartet nicht hinter einem Ladevorgang und nummeriert jede Anfrage (der Motor spielt nur die jüngste)', async () => {
    const log: unknown[] = [];
    let fertig = () => {};
    const motor = new MotorVerbindung(async <T,>(b: string, a?: Record<string, unknown>) => {
      if (b === 'klaenge') await new Promise<void>((ok) => (fertig = ok));
      log.push([b, a?.nr]);
      return undefined as T;
    });
    motor.klaenge([{ spur: 0, kennung: 'fischer-tr808-kit/r808-kick' }]);
    motor.vorhoeren('ms-sh2-acid-bass', 33, 100, 0.6);
    motor.vorhoeren('ms-minitaur-bass', 33, 100, 0.6);
    await new Promise((ok) => setTimeout(ok, 10));
    expect(log.map((x) => (x as unknown[])[0])).toEqual(['vorhoeren_klang', 'vorhoeren_klang']);
    const [a, b] = log.map((x) => (x as number[])[1]);
    expect(b).toBeGreaterThan(a);
    // Abschluss-Prüfung Lauf 10, Befund 3: eine neu geladene Oberfläche fängt nicht wieder bei 1 an.
    expect(a).toBeGreaterThan(Date.now() * 1000 - 60_000_000);
    fertig();
  });

  it('ein eigener Klang in der Liste klingt mit seinem Grundklang', () => {
    vi.useFakeTimers();
    try {
      const { m, gehoert } = mitVorhoeren();
      const bass = m.state.tracks[8].sound;
      m.setState({ eigene: [{ name: 'WUMMS', sound: bass, form: FORM_GRUND, decay: 100 }, { name: 'ZWEI', sound: bass, form: { ...FORM_GRUND, freq: 20 }, decay: 100 }] });
      taste(m, 'SOUND');
      v(m).pads.find((p: { tag: string; main: string }) => p.tag === 'FOLDER' && p.main === 'USER')!.down();
      v(m).next();
      vi.advanceTimersByTime(200);
      expect(gehoert).toEqual([[bass, 8]]);
    } finally { vi.useRealTimers(); }
  });
});

describe('F26 (XMAS-Update, Willi 2026-11-30) · fertige Weihnachts-Einstellungen im Unterordner XMAS', () => {
  it.skip('KEYS › XMAS listet die Einstellungen ab Werk; SET legt Klang, FORMEN und DECAY auf die Spur, die Spur heißt wie die Einstellung', () => {
    const { m } = neu();
    m.setState({ sel: 9, season: SEASON_FREI });
    taste(m, 'SOUND');
    v(m).pads[2].down(); // KEYS
    const ordner = () => v(m).pads.slice(8).map((p: { main: string }) => p.main);
    expect(ordner()).toEqual(['GRAND PIANO', 'E-PIANO', 'ORGAN', 'MALLETS', 'BELLS', 'PLUCKED', 'XMAS', 'PREVIEW']);
    v(m).pads[14].down(); // XMAS
    expect(v(m).ctxLeft).toBe('KEYS · XMAS');
    const zeilen = v(m).listRows.map((r: { name: string; tag: string }) => r.name + ' ' + r.tag);
    expect(zeilen).toEqual(['FM Snow Bells PRESET', 'Ballad Piano PRESET', 'Sparkle Glockenspiel PRESET', 'Snow Harp PRESET', 'Jingle Keys PRESET']);
    v(m).toggle(); // SET auf der ersten Zeile
    const t = m.state.tracks[9];
    expect(t.sound).toBe('FM E-Piano · 80s FM module');
    expect([t.form?.rel, t.form?.unison, t.form?.freq, t.form?.att]).toEqual([75, 2, 85, 0]);
    expect(m.spurName(9)).toBe('FM Snow Bells');
    expect(v(m).listRows[0].tag).toBe('LOADED');
    expect(m.state.eigene).toEqual([]); // ab Werk, keine eigene Kopie
  });

  it.skip('jede Einstellung liegt in der Kategorie ihres Instruments; BASS, SYNTH und PADS haben XMAS, LEADS nicht', () => {
    const { m } = neu();
    m.setState({ season: SEASON_FREI });
    taste(m, 'SOUND');
    const ordnerVon = (pad: number) => { v(m).pads[pad].down(); return v(m).pads.slice(8).map((p: { main: string }) => p.main); };
    for (const pad of [1, 3, 4]) expect(ordnerVon(pad)).toContain('XMAS');
    expect(ordnerVon(5)).not.toContain('XMAS');
  });
});

