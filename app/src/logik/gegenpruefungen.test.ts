// Bedienung · Befunde der Gegenprüfungen je Lauf (gemischte Themen; der Titel jedes Blocks nennt Lauf und Befunde).
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it, vi } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, FORM_GRUND, ORDNER, rolle, SOUND0 as SOUND_START, SOUNDS, spurFxListe, type JsBefehl } from './musik';
import { F, PAD } from '../design';
import { befehle, drehen, fertig, neu, taste, v, z } from './bedien-hilfe';

describe('Lauf 5 · Gegenprüfung: Befunde 1, 6, 11', () => {
  function mitFx() {
    const m: Maschine = new Maschine({
      spurFx: (s: number) => spurFxListe(m.state.tracks[s].sound, s, m.state.tracks[s].chain ?? []),
    });
    return m;
  }
  const maske = (m: Maschine) => befehleAus(null, z(m)).find((x) => x.art === 'punchIn');

  it('Befund 1: Moduswechsel bei gehaltenem PUNCH-IN-Pad — beim Loslassen ist der Effekt aus', () => {
    const { m } = neu();
    taste(m, 'SHIFT');
    taste(m, 'FX');
    v(m).pads[3].down(); // RÜCKWÄRTS gehalten
    taste(m, 'KIT'); // zweiter Finger: anderer Modus
    v(m).pads[3].up(); // Loslassen trifft jetzt ein DRUMS-Pad
    expect(maske(m)).toEqual({ art: 'punchIn', maske: 0 });
  });

  it('Befund 6: nach Klangwechsel bleiben aktive Effekte als Pad und lassen sich abwählen', () => {
    const m = mitFx();
    m.setState({ sel: 0 });
    taste(m, 'FX');
    for (const n of ['FATTER KICK', 'PUNCHIER KICK', 'TIGHTER & DRIER']) v(m).pads.find((p: { main: string }) => p.main === n)!.down();
    m.updTrack(0, (t: { sound: string }) => { t.sound = m.state.tracks[8].sound; }); // Bass statt Kick
    const namen = v(m).pads.map((p: { main: string }) => p.main);
    expect(namen.slice(0, 2)).toEqual(['TIGHTER BASS', 'SOFTER']);
    expect(namen).toEqual(expect.arrayContaining(['FATTER KICK', 'PUNCHIER KICK', 'TIGHTER & DRIER']));
    v(m).pads.find((p: { main: string }) => p.main === 'FATTER KICK')!.down();
    v(m).pads.find((p: { main: string }) => p.main === 'TIGHTER BASS')!.down();
    expect(m.state.tracks[0].chain).toEqual(['Punchier Kick', 'Tighter & Drier', 'Tighter Bass']);
  });

  it('Befund 11: die Rolle kommt vom Klang, nicht von der Spurnummer (Spur 9 ohne Bass-Klang)', () => {
    const m = mitFx();
    m.setState({ sel: 8 });
    taste(m, 'FX');
    m.updTrack(8, (t: { sound: string }) => { t.sound = SOUNDS.FX[0]; });
    expect(rolle(m.state.tracks[8].sound, 8)).toBe('fx');
    expect(v(m).pads[0].main).toBe('BIGGER TRANSITION');
    m.updTrack(8, (t: { sound: string }) => { t.sound = m.state.tracks[0].sound; }); // Kick-Teil auf Spur 9 (Lauf 8: Teil statt Kit)
    expect(rolle(m.state.tracks[8].sound, 8)).toBe('kick');
    expect(v(m).pads[0].main).toBe(spurFxListe(m.state.tracks[8].sound, 8)[0].toUpperCase());
  });
});

describe('Lauf 7 · Zwischenhalt-Prüfbefunde', () => {
  it('Befund 1 (Lauf 9: Teile): Wechsel, die der Motor meldet (Wiederholung, KETTE, Vormerkung), schicken keinen Befehl zurück', () => {
    const { m } = neu();
    taste(m, 'SHIFT'); taste(m, 'EDIT');
    m.setState({ playing: true, kette: true });
    const wahl = (b: JsBefehl[]) => b.filter((x) => x.art === 'teilWahl');
    expect(wahl(befehle(m, () => m.tick(129, Array(16).fill(1), 1, 128)))).toEqual([]); // KETTE: Teil 2
    expect(wahl(befehle(m, () => m.tick(257, Array(16).fill(1), 0, 256)))).toEqual([]); // wieder Teil 1
    expect(m.state).toMatchObject({ teil: 0, tStart: 256 });
    // Vormerkung, die der Motor ausführt: ebenfalls kein Echo; nur der Tipp selbst schickt die Wahl.
    expect(wahl(befehle(m, () => v(m).pads[1].down()))).toEqual([{ art: 'teilWahl', teil: 1 }]);
    expect(wahl(befehle(m, () => m.tick(273, Array(16).fill(1), 1, 272)))).toEqual([]);
    expect(m.state).toMatchObject({ teil: 1, queued: null });
  });

  it('Befund 10: NEU stoppt', () => {
    const n = new Maschine({ werk: () => ({}), neueId: () => 'p-neu' });
    n.setState({ playing: true, overlay: 'name', nameEd: { chars: ['X'], pos: 0, mode: 'new' } });
    fertig(n); // NEU entsteht mit dem fertigen Namen (Willi 2026-10-29)
    expect(n.state).toMatchObject({ playing: false, g: 0, projId: 'p-neu', projName: 'X', overlay: 'wizTempo' });
  });

  it('Befund 11: zurück an den Anfang übernimmt die Vormerkung wie der Motor', () => {
    const { m } = neu();
    taste(m, 'SHIFT'); taste(m, 'EDIT');
    m.setState({ playing: true, g: 37 });
    v(m).pads[1].down(); // Teil 2 vormerken
    v(m).togglePlay(); // STOP bei 37
    v(m).togglePlay(); // STOP im Stand = zurück an den Anfang
    expect(m.state).toMatchObject({ teil: 1, queued: null, g: 0 });
  });
});

describe('Gegenprüfung Lauf 7 · Befund 5', () => {
  it('CHORD zeigt auf einer Drum-Spur „—“ und schreibt nichts (Lauf 9, T7: FOLGT AKK. und ARP-Seite entfallen)', () => {
    const { m } = neu();
    m.setState({ sel: 0, padMode: 'akkord', cursor: 2 });
    expect(v(m).pads.slice(0, 7).every((p: { main: string }) => p.main === '—')).toBe(true);
    const vorher = m.state.tracks[0].notes;
    v(m).pads[0].down();
    v(m).pads[8].down();
    expect(m.state.tracks[0].notes).toBe(vorher);
  });
});

describe('Lauf 10 · Zwischenhalt-Gegenprüfung (Befunde 2–12)', () => {
  const klang = (m: Maschine, spur: number, sound: string) => m.updTrack(spur, (t: { sound: string }) => { t.sound = sound; });
  const kick = () => ORDNER.DRUMS[0].eintraege.find((e) => !e.kopf)!.name;

  it('Befund 2: ein ungeformter eigener Klang benennt keine Spur; ein geformter nur die Spur mit derselben Formung (samt DECAY)', () => {
    const { m } = neu();
    const bass = m.state.tracks[8].sound;
    m.setState({ eigene: [{ name: 'MEINBASS', sound: bass, form: FORM_GRUND, decay: 100 }, { name: 'WUMMS', sound: bass, form: { ...FORM_GRUND, freq: 40 }, decay: 60 }] });
    klang(m, 13, bass);
    expect([m.spurName(8), m.spurName(13)]).toEqual(['SYNTH BASS', 'SYNTH BASS']);
    m.updTrack(13, (t) => { t.form = { ...FORM_GRUND, freq: 40 }; t.knobs = { ...t.knobs, DECAY: 60 }; });
    expect(m.spurName(13)).toBe('WUMMS');
    m.updTrack(13, (t: { knobs: object }) => { t.knobs = { ...t.knobs, DECAY: 61 }; });
    expect(m.spurName(13)).toBe('SYNTH BASS');
  });

  it('Befund 4 und 5: die Lautstärke eines Stufen-Pads kommt beim Motor an, laufend mit REC in der Note und ohne REC über CAPTURE', async () => {
    const gespielt: unknown[][] = [];
    const m = new Maschine({ spielen: (...a: unknown[]) => gespielt.push(a), loslassen: () => undefined });
    klang(m, 11, kick());
    m.setState({ sel: 11, padMode: 'spiel', cursor: 0 });
    v(m).pads[12].down(); // leisestes: 8
    expect(gespielt.at(-1)).toEqual([11, 57, 0, 0, 8]);
    v(m).pads[12].up();
    // REC + PLAY: die Note bekommt die Lautstärke des Pads.
    m.setState({ playing: true, rec: true, recStart: 0, g: 3, tStart: 0, steps: Array(16).fill(3) });
    v(m).pads[1].down(); // 111
    await new Promise((r) => setTimeout(r, 0));
    v(m).pads[1].up();
    expect(m.state.tracks[11].notes[3]).toMatchObject({ toene: [57], v: 111 });
    // Ohne REC mitgeschnitten, dann SHIFT + REC: CAPTURE übernimmt die Lautstärke.
    m.setState({ rec: false, recStart: null, g: 5, steps: Array(16).fill(5) });
    v(m).pads[13].down(); // 16
    await new Promise((r) => setTimeout(r, 0));
    v(m).pads[13].up();
    await new Promise((r) => setTimeout(r, 0));
    m.setState({ shift: true });
    m.capture();
    expect(m.state.tracks[11].notes[5]).toMatchObject({ toene: [57], v: 16 });
  });

  it('Befund 6: KIT · VORHÖREN auf einem Slot mit Melodie-Klang klingt 4 Steps, ein Schlag voll, ein leerer Slot nicht', () => {
    const f = neu();
    klang(f.m, 5, SOUNDS.BASS[0]);
    f.m.setState({ padMode: 'kit', shift: true, sel: 5 });
    const vor = () => v(f.m).pads.find((p: { main: string }) => p.main === 'PREVIEW')!.down();
    vor();
    f.m.setState({ sel: 0 });
    vor();
    klang(f.m, 2, '');
    f.m.setState({ sel: 2 });
    vor();
    expect(f.vorgehoert).toEqual([[5, 57, 0, 4], [0, 57, 0, 0]]);
  });

  it('Befund 7 (seit S1, Willi 2026-10-25): TRACK KOPIEREN/PASTE nimmt PAN und ECHO mit, FORMEN und Klang bleiben — die Zielspur heißt wie vorher', () => {
    const { m } = neu();
    const bass = m.state.tracks[8].sound;
    const form = { ...FORM_GRUND, freq: 40 };
    m.setState({ eigene: [{ name: 'WUMMS', sound: bass, form, decay: 100 }] });
    m.updTrack(8, (t) => { t.form = form; t.pan = -20; t.echo = 30; });
    m.setState({ padMode: 'bearbeiten', shift: true, sel: 8 });
    m.bearbeiten('COPY TRACK');
    m.setState({ sel: 13 });
    const vorher = m.state.tracks[13], name = m.spurName(13);
    m.bearbeiten('PASTE TRACK');
    expect(m.state.tracks[13]).toMatchObject({ form: vorher.form, sound: vorher.sound, pan: -20, echo: 30 });
    expect(m.spurName(13)).toBe(name);
  });

  it('Befund 10: eine leere Kit-Spur 1–8 behält in SPIEL die Kit-Pads (keine Klaviatur nach SLOT LEEREN)', () => {
    const { m } = neu();
    klang(m, 2, '');
    m.setState({ sel: 2, padMode: 'spiel' });
    expect(v(m).pads[0].tag).toBe('PLAY · KIT');
    klang(m, 2, SOUNDS.KEYS[0]);
    expect(v(m).pads.some((p: { tag: string }) => p.tag === 'PLAY · KIT')).toBe(false);
  });

  it('Befund 11: SAMPLE ohne Samples (bis Lauf 14: EIGENE ohne Ordner) lässt die Anzeige nicht abstürzen', () => {
    const { m } = neu();
    m.setState({ padMode: 'sound', cat: 7, ordner: 3, sel2: 5 });
    expect(() => v(m)).not.toThrow();
    expect(v(m).listRows.map((r: { name: string }) => r.name)).toEqual(['· NONE YET · RECORD']);
    expect(v(m).pads.length).toBe(16);
  });

  it('Befund 12: ein Klang, den es nicht gibt, ist überall leer — Titelzeile „—“, FORMEN → SPEICHERN „KEIN KLANG“', () => {
    const { m } = neu();
    klang(m, 8, 'GIBT ES NICHT');
    expect([m.spurName(8), v(m).klangLabel]).toEqual(['— EMPTY', '—']);
    m.setState({ padMode: 'formen', shift: true });
    v(m).pads.find((p: { main: string }) => p.main === 'SAVE')!.down();
    expect(m.state.overlay).toBe(null);
    expect(m.state.toast).toEqual({ l: 'SAVE', v: 'NO SOUND' });
  });
});

describe('Lauf 10 · Abschluss-Prüfung (Befunde 1, 2, 7, 8)', () => {
  const fahren = (ms: number) => vi.advanceTimersByTime(ms);
  it('Befund 1: Funktionswechsel in PROJEKT merkt keine falsche Seite — zurück in TRACK stehen SPIEL und STUMM auf ihren Seiten', () => {
    vi.useFakeTimers();
    try {
      const m = new Maschine({ raste: () => undefined });
      v(m).onPageSlide({ target: { value: '1' } }); // SPIEL auf NOTE
      v(m).onViewSlide({ target: { value: '3' } }); fahren(400);
      taste(m, 'MUTE');
      v(m).onViewSlide({ target: { value: '0' } }); fahren(400);
      expect([m.state.padMode, m.state.page]).toEqual(['stumm', 'note']); // erster Besuch: die Seite von vorher
      taste(m, 'PLAY'); fahren(400);
      expect([m.state.page, v(m).pageName]).toEqual(['note', 'NOTE']);
      expect((m.state.seiten as Record<string, string>).spiel).toBe('note');
    } finally { vi.useRealTimers(); }
  });

  it('Befund 2: Wechsel mitten in der Fahrt merkt das Ziel, nicht die Zwischenstellung', () => {
    vi.useFakeTimers();
    try {
      const m = new Maschine({ raste: () => undefined });
      v(m).onPageSlide({ target: { value: '1' } }); // SPIEL auf NOTE
      taste(m, 'CHORD'); fahren(400);
      taste(m, 'PLAY'); fahren(45); // unterwegs zurück zu NOTE
      taste(m, 'MUTE'); fahren(400);
      expect((m.state.seiten as Record<string, string>).spiel).toBe('note');
      taste(m, 'PLAY'); fahren(400);
      expect(m.state.page).toBe('note');
    } finally { vi.useRealTimers(); }
  });

  it('Befund 7 und 8: Kategoriewechsel kurz nach dem Drehen spielt nichts; VORHÖREN direkt nach dem Rad spielt einmal', () => {
    vi.useFakeTimers();
    try {
      const gehoert: string[] = [];
      const m = new Maschine({ klangVorhoeren: (n: string) => gehoert.push(n) });
      taste(m, 'SOUND');
      v(m).next();
      v(m).pads[3].down(); // Kategorie SYNTH binnen 150 ms
      fahren(300);
      expect(gehoert).toEqual([]);
      m.setState({ padMode: 'kit', shift: true, sel: 1 });
      v(m).pads.find((p: { main: string }) => p.main === 'PICK SAMPLE')!.down();
      v(m).next();
      v(m).pads.find((p: { main: string }) => p.main === 'PREVIEW')!.down();
      fahren(300);
      expect(gehoert.length).toBe(1);
    } finally { vi.useRealTimers(); }
  });
});

describe('Lauf 11 · Gegenprüfung (Befunde 6, 7, 8)', () => {
  it('Befund 6: die Strichhöhe im Display folgt der Oktave — derselbe Ton um eine Oktave höher eingespielt steht gleich hoch', () => {
    const { m } = neu();
    m.setState({ sel: 13, cursor: 0, okt: { 13: 1 } });
    v(m).pads[12].down(); v(m).pads[12].up(); // A3 bei OKT +1
    m.setState({ sel: 14, cursor: 0, okt: {} });
    v(m).pads[12].down(); v(m).pads[12].up(); // A2 bei OKT 0
    const hoehe = (spur: number, okt: number) => { m.setState({ sel: spur, okt: okt ? { [spur]: okt } : {} }); return v(m).rows[0].groups[0].cells[0].tickTop; };
    expect(hoehe(13, 1)).toBe(hoehe(14, 0));
    expect(Number(hoehe(13, 1))).toBeGreaterThan(5); // ein echter Strich, nicht der Rand
    expect(hoehe(13, 0)).not.toBe(hoehe(13, 1)); // ohne Oktaven-Ausgleich stünde er anders
  });

  it('Befund 7: Coach-Licht GRUND bei Oktave ≠ 0, CAPTURE nimmt den verschobenen Ton auf', async () => {
    const { m } = neu();
    m.setState({ sel: 9, okt: { 9: -1 } });
    expect(v(m).pads.filter((p: { tag: string }) => p.tag === 'ROOT').map((p: { main: string; sub: string }) => p.main + p.sub)).toEqual(['A2', 'A1']);
    m.setState({ playing: true, g: 6, tStart: 0, steps: Array(16).fill(6) });
    v(m).pads[12].down(); // A1 (33)
    await new Promise((r) => setTimeout(r, 0));
    v(m).pads[12].up();
    await new Promise((r) => setTimeout(r, 0));
    m.capture();
    expect(m.state.tracks[9].notes[6]).toMatchObject({ toene: [33] });
  });

  it('Befund 8: VORHÖREN bei verdeckter SOUND-Liste öffnet sie und spielt den markierten Eintrag', () => {
    const gehoert: string[] = [];
    const m = new Maschine({ klangVorhoeren: (n: string) => gehoert.push(n) });
    taste(m, 'SOUND');
    v(m).next();
    m.setState({ ovHide: true });
    v(m).pads[15].down();
    expect(gehoert).toEqual([SOUNDS.BASS[1]]);
    expect(m.state.ovHide).toBe(false);
  });
});

describe('Lauf 8 · Zwischenhalt-Gegenprüfung (Befunde 1–6)', () => {
  const geste = (m: Maschine, tun: () => void) => {
    m.geste();
    tun();
  };
  const zurueck = (m: Maschine) => {
    const s = m.state.shift;
    m.setState({ shift: true });
    geste(m, () => v(m).toggle());
    m.setState({ shift: s });
  };

  it('Befund 1: in der PROJEKT-Liste nimmt SHIFT + SET zurück, statt den Eintrag auszuführen', () => {
    const { m } = neu();
    m.setState({ view: 'projekt', page: 'modus' });
    geste(m, () => drehen(m, 'TEMPO', 120));
    expect(m.state.bpm).toBe(120);
    m.setState({ projSel: 6 }); // NEUES PROJEKT: SHIFT + SET führt es nicht aus
    zurueck(m);
    expect(m.state.bpm).toBe(90);
    expect(m.state.newConfirm).toBe(false);
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'TEMPO' });
  });

  it('Befund 2: Moduswechsel mit gehaltenem SPIEL-Pad beendet das Halten; zwei Gesten danach = zwei Stufen', () => {
    const { m } = neu();
    m.setState({ cursor: 4 });
    geste(m, () => v(m).pads[12].down());
    expect(m.state.hold).toBe(4);
    geste(m, () => taste(m, 'KIT'));
    expect(m.state.hold).toBeNull();
    geste(m, () => drehen(m, 'DJ FILTER', 20));
    geste(m, () => drehen(m, 'DJ FILTER', 10));
    zurueck(m);
    expect(m.state.tracks[8].knobs.FILTER).toBe(20);
    expect(m.state.tracks[8].notes[4]).not.toBeNull();
  });

  it('Befund 4: eine REC-Aufnahme heißt „AUFNAHME“, auch wenn währenddessen ein Regler gedreht wurde', () => {
    const { m } = neu();
    m.setState({ sel: 13 });
    geste(m, () => v(m).recTaste());
    geste(m, () => v(m).togglePlay());
    geste(m, () => drehen(m, 'DJ FILTER', 20));
    geste(m, () => v(m).recTaste());
    geste(m, () => v(m).togglePlay());
    zurueck(m);
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'RECORDING' });
  });

  it('Befund 5: Stufen ohne Wirkung werden übersprungen', () => {
    const { m } = neu();
    geste(m, () => drehen(m, 'DJ FILTER', 20));
    taste(m, 'EDIT');
    m.setState({ sel: 13, cursor: 0 }); // leere Spur
    for (let i = 0; i < 3; i++) geste(m, () => v(m).pads[6].down()); // TAKT LEEREN ohne Wirkung
    m.setState({ sel: 8 });
    zurueck(m);
    expect(m.state.tracks[8].knobs.FILTER).toBe(50);
  });

  it('Befund 6: Rückgängig nach KIT LADEN stellt auch den Kit-Namen zurück', () => {
    const { m } = neu();
    const name0 = m.state.kitName;
    m.setState({ kits: [{ name: 'MEINS', slots: Array.from({ length: 8 }, () => ({ sound: SOUNDS.DRUMS[0], pan: 0, vol: 80, decay: 100, form: { ...FORM_GRUND } })) }] });
    m.setState({ sel: 0 });
    taste(m, 'KIT');
    geste(m, () => v(m).pads.find((p: { main: string }) => p.main === 'LOAD KIT')!.down());
    geste(m, () => v(m).toggle()); // SET in der Liste lädt
    expect(m.state.kitName).toBe('MEINS');
    m.setState({ overlay: null, padMode: 'spuren', shift: true }); // KIT braucht seit F15 kein SHIFT; ZURÜCK ist SHIFT + SET
    geste(m, () => v(m).toggle()); // ZURÜCK
    expect(m.state.kitName).toBe(name0);
    expect(m.state.tracks[1].sound).toBe(SOUND_START[1]);
  });
});

describe('Lauf 8 · Abschluss-Gegenprüfung (Befunde 2–5, 7)', () => {
  const pad = (m: Maschine, name: string) => v(m).pads.find((p: { main: string }) => p.main === name)!.down();
  const kit = (m: Maschine, sel: number) => {
    m.setState({ sel });
    taste(m, 'KIT');
  };

  it('Befund 2: SAMPLE WÄHLEN startet beim Teil des Slots und markiert ihn — auch bei alten Kit-Namen', () => {
    const { m } = neu();
    kit(m, 0);
    pad(m, 'PICK SAMPLE');
    const gewaehlt = v(m).listRows.find((r: { bg: string }) => r.bg === F.displayHell)! as { name: string; mark: string };
    expect(gewaehlt).toMatchObject({ name: m.state.tracks[0].sound, mark: '●' });
    // Projekt aus Build 10: ganzes Kit auf Spur 2 → Liste steht auf „Snare · Analog 808“ und markiert sie
    m.setState({ overlay: null });
    m.updTrack(1, (t: { sound: string }) => { t.sound = 'Kit Analog 808 · Michael Fischer'; });
    m.setState({ sel: 1 });
    pad(m, 'PICK SAMPLE');
    expect(v(m).listRows.find((r: { bg: string }) => r.bg === F.displayHell)!).toMatchObject({ name: 'Snare · Analog 808', mark: '●' });
  });

  it('Befund 4: Kit-Editor nur auf Einmal-Schlägen — ein Bass auf einer Drum-Spur zeigt „—“', () => {
    const { m } = neu();
    m.updTrack(0, (t: { sound: string }) => { t.sound = SOUNDS.BASS[0]; });
    kit(m, 0);
    m.setState({ page: 'klang' });
    expect(v(m).encs.map((e: { label: string }) => e.label)).toEqual(['DJ FILTER', 'DECAY', 'SWING', 'REVERB']);
    m.setState({ page: 'modus' }); // F15: KIT hat keine eigene MODE-Seite, dort stehen die Projekt-Regler
    expect(v(m).encs.map((e: { label: string }) => e.label)).toEqual(['TEMPO', 'SWING', 'METRONOME', 'TIME SIG']);
    expect(v(m).showWelle).toBe(false);
  });

  it('Befund 5: ZURÜCK nach KIT SPEICHERN zeigt das gespeicherte Kit als geladen; Meldung „KIT“', () => {
    const { m } = neu();
    kit(m, 0);
    m.setState({ page: 'modus' });
    m.geste();
    m.setState({ padMode: 'formen', formAb: 4 }); // FORMEN · DRECK
    v(m).encs[0].change({ target: { value: '40' } }); // DRIVE
    m.setState({ padMode: 'kit' });
    m.geste();
    pad(m, 'SAVE KIT');
    v(m).onWheel({ target: { value: '2' } }); // B
    fertig(m);
    expect(m.state.kitName).toBe('B');
    m.geste();
    m.updTrack(0, (t) => { t.form = { ...t.form, choke: 2 }; });
    m.geste();
    m.setState({ padMode: 'spuren', shift: true }); // KIT braucht seit F15 kein SHIFT; ZURÜCK ist SHIFT + SET
    v(m).toggle(); // ZURÜCK
    expect(m.state.kitName).toBe('B');
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'SHAPE' });
  });

  it('Lauf 10 (B17): die fünfte ANSICHT-Stellung heißt SETUP — Ansicht, Display und MODUS-Seite', () => {
    const { m } = neu();
    v(m).onViewSlide({ target: { value: '4' } });
    expect(m.state.view).toBe('setup');
    expect(v(m).ctxLeft).toBe('SETUP');
    expect(v(m).viewName).toBe('SETUP');
    v(m).onPageSlide({ target: { value: '5' } });
    expect(v(m).pageName).toBe('MODE · DEVICE');
  });

  it('Lauf 15 (B33, Regeln 1–2): Kategorie SAMPLE ist hell; unten AUFNEHMEN … VORHÖREN, SET lädt das markierte Sample (ID)', () => {
    const { m } = neu();
    taste(m, 'SOUND');
    const kat = v(m).pads[7];
    expect(kat).toMatchObject({ main: 'SAMPLE', bg: PAD.dunkel, leer: false });
    kat.down();
    expect(m.state.cat).toBe(7);
    // F15 (Willi 2026-11-27): In SOUND › SAMPLE liegen unten nur noch Ordner und PREVIEW; die Werkzeuge liegen auf
    // SAMPLE (SHIFT + KIT), Reihe 1 und 2.
    expect(v(m).pads.slice(8).map((p: { main: string }) => p.main)).toEqual(['ALL', '', '', '', '', '', '', 'PREVIEW']);
    expect(v(m).pads[7]).toMatchObject({ bg: PAD.orange });
    taste(m, 'SHIFT'); taste(m, 'KIT');
    expect(m.state.padMode).toBe('sample');
    expect(v(m).pads.map((p: { main: string }) => p.main)).toEqual(['RECORD', 'IMPORT', 'RESAMPLE', 'VOCALS', 'TYPE', 'NAME', 'DELETE', 'PREVIEW', '', '', '', '', '', '', '', '']);
    // Ohne Samples: ein Hinweis, nichts wählbar, SET tut nichts.
    expect(v(m).ctxLeft).toBe('SAMPLE · ALL');
    const klang = m.state.tracks[m.state.sel].sound;
    v(m).toggle();
    expect(m.state.tracks[m.state.sel].sound).toBe(klang);
    // Mit Samples: neueste zuerst (so kommen sie aus der Ablage), das Rad blättert, SET lädt per ID.
    m.setState({ samples: [
      { id: 's-b', name: 'BRUMM', art: 'melodie', grundton: 43, laenge: 1, zeit: 2 },
      { id: 's-a', name: 'KLATSCH', art: 'schlag', grundton: 60, laenge: 0.3, zeit: 1 },
    ] });
    expect(v(m).listRows.map((r: { name: string; tag: string }) => [r.name, r.tag])).toEqual([['BRUMM', 'G2'], ['KLATSCH', 'ONE-SHOT']]);
    v(m).next();
    v(m).toggle();
    expect(m.state.tracks[m.state.sel].sound).toBe('sample:s-a');
    expect(v(m).listRows[1]).toMatchObject({ mark: '●', tag: 'LOADED' });
    expect(v(m).trackName).toBe('KLATSCH');
    // Die anderen Kategorien bleiben wie sie sind (zurück in SOUND).
    taste(m, 'SHIFT'); taste(m, 'SOUND');
    v(m).pads[2].down();
    expect(m.state.cat).toBe(2);
    expect(v(m).pads[8].tag).toBe('FOLDER');
  });

  it('Lauf 15 (B33, Regel 2): Samples erscheinen auch in KIT › SAMPLE WÄHLEN, SET legt die ID in den Slot', () => {
    const { m } = neu();
    m.setState({ samples: [{ id: 's-a', name: 'KLATSCH', art: 'schlag', grundton: 60, laenge: 0.3, zeit: 1 }] });
    taste(m, 'KIT');
    v(m).pads.find((p: { main: string }) => p.main === 'PICK SAMPLE')!.down();
    const n = v(m).ctxRight.split('/')[1];
    v(m).onWheel({ target: { value: String(v(m).wheelMax) } });
    expect(v(m).ctxRight).toBe(`${n}/${n}`);
    expect(v(m).listRows.at(-1)).toMatchObject({ name: 'KLATSCH', bg: expect.anything() });
    v(m).toggle();
    expect(m.state.tracks[0].sound).toBe('sample:s-a');
    // Wieder öffnen: die Liste steht auf dem Sample des Slots.
    m.setState({ overlay: null });
    v(m).pads.find((p: { main: string }) => p.main === 'PICK SAMPLE')!.down();
    expect(v(m).ctxRight).toBe(`${n}/${n}`);
  });
});

describe('Lauf 9 · Zwischenhalt 1, Gegenprüfung (Befunde 1, 3–9)', () => {
  const AKT = ['COPY PART', 'PASTE PART', 'NAME PART', 'DELETE PART', '', '', '', '', '', '', '', '', '', '', 'NEW PART', 'CHAIN'];
  const bearbeiten = (m: Maschine) => { if (m.state.shift) taste(m, 'SHIFT'); taste(m, 'EDIT'); };
  const aktion = (m: Maschine, name: string) => { m.geste(); v(m).pads[AKT.indexOf(name)].down(); };
  const zurueck = (m: Maschine) => { m.geste(); m.setState({ shift: true }); v(m).toggle(); };
  const pad = (m: Maschine, main: string, sub: string) => v(m).pads.find((p: { main: string; sub: string }) => p.main === main && p.sub === sub)!;
  const nt = (m: Maschine, s: number, i: number) => m.state.tracks[s].notes[i] as unknown as { toene: number[]; len: number; cond: number } | null;
  const warten = () => new Promise((r) => setTimeout(r, 0));

  it('Befund 1: meldet der Motor einen Teil, den es nicht mehr gibt, zählt nur die Position — kein Absturz', () => {
    const { m } = neu();
    m.setState({ playing: true });
    bearbeiten(m);
    aktion(m, 'DELETE PART');
    aktion(m, 'DELETE PART');
    expect(m.state.teile.length).toBe(1);
    expect(() => m.tick(20, Array(16).fill(4), 1, 0)).not.toThrow();
    expect(m.state.teil).toBe(0);
    expect(m.state.g).toBe(20);
  });

  it('Befund 3: Moduswechsel mit gehaltenem SPIEL-Pad — danach ist jeder Tipp wieder ein eigener Step', () => {
    const { m } = neu();
    m.setState({ sel: 9, cursor: 8 });
    pad(m, 'A', '3').down(); // Loslassen kommt nie an
    taste(m, 'EDIT');
    taste(m, 'PLAY');
    for (const [n, o] of [['B', '3'], ['C', '4']]) { pad(m, n, o).down(); pad(m, n, o).up(); }
    // Der Cursor stand noch auf 8 (A3 wurde nie losgelassen): H3 ersetzt dort, C4 kommt dahinter — nichts verschmilzt.
    expect(nt(m, 9, 8)?.toene).toEqual([59]);
    expect(nt(m, 9, 9)?.toene).toEqual([60]);
    expect(m.state.cursor).toBe(10);
    expect(m.state.hold).toBe(null);
  });

  it('Befund 4: PART LÖSCHEN am letzten Teil lässt sich zurücknehmen', () => {
    const { m } = neu();
    taste(m, 'SHIFT'); taste(m, 'EDIT');
    v(m).pads[1].down(); // Teil 2 von 2 (gestoppt: sofort)
    expect(m.state.teil).toBe(1);
    bearbeiten(m);
    aktion(m, 'DELETE PART');
    aktion(m, 'DELETE PART');
    expect(m.state.teile.length).toBe(1);
    zurueck(m);
    expect(m.state.teile.length).toBe(2);
  });

  it('Befund 5: BEDINGUNG geht nur bis JEDES 4.; aus einer Datei wird sie begrenzt', () => {
    const { m } = neu();
    m.setState({ cursor: 42, page: 'timing' });
    expect(v(m).encs.find((e: { label: string }) => e.label === 'CONDITION')!.max).toBe(2);
    drehen(m, 'CONDITION', 2);
    expect(nt(m, 8, 42)?.cond).toBe(2);
    expect(v(m).encs.find((e: { label: string }) => e.label === 'CONDITION')!.val).toBe('EVERY 4TH');
  });

  it('Befund 6: Rückgängig nach NEUER PART (laufend) lässt keine Vormerkung auf einen fehlenden Teil stehen; PLAY startet', () => {
    const { m } = neu();
    m.setState({ playing: true });
    bearbeiten(m);
    const i = m.state.teil;
    aktion(m, 'NEW PART');
    expect(m.state.queued).toBe(i + 1);
    zurueck(m);
    expect(m.state.teile.length).toBe(2);
    expect(m.state.queued).toBe(null);
    expect(m.state.tSel).toBeLessThan(2);
    expect(v(m).teilLabel).toBe(i + 1 + '/2');
    m.setState({ playing: false, g: 8 });
    expect(() => { m.play(); m.play(); m.play(); }).not.toThrow();
  });

  it('Befund 8: Capture-Akkord — die Länge kommt vom am längsten gehaltenen Ton', async () => {
    const f = { m: null as unknown as Maschine, lage: 0 };
    f.m = new Maschine({ lage: () => Promise.resolve(f.lage) });
    const { m } = f;
    m.setState({ sel: 9, playing: true, rec: false, g: 0, korr: 100, recLen: 0 });
    m.updTrack(9, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    f.lage = 2;
    pad(m, 'A', '3').down();
    pad(m, 'E', '4').down();
    await warten();
    f.lage = 3;
    pad(m, 'A', '3').up();
    await warten();
    f.lage = 7;
    pad(m, 'E', '4').up();
    await warten();
    m.setState({ g: 8 });
    taste(m, 'SHIFT'); v(m).recTaste(); taste(m, 'SHIFT');
    expect(nt(m, 9, 2)).toMatchObject({ toene: [57, 64], len: 5 });
  });

  it('Befund 9: REC — gleichzeitig zählt beim Drücken, auch wenn das erste Pad losgelassen ist, bevor die Lage zurückkommt', async () => {
    const f = { m: null as unknown as Maschine, lage: 0 };
    f.m = new Maschine({ lage: () => Promise.resolve(f.lage) });
    const { m } = f;
    m.setState({ sel: 9, playing: true, g: 0, recStart: 0, korr: 100, rec: true, recMode: 1 });
    m.updTrack(9, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    f.lage = 4;
    pad(m, 'A', '3').down();
    pad(m, 'C', '4').down();
    pad(m, 'A', '3').up();
    await warten();
    await warten();
    expect(nt(m, 9, 4)?.toene).toEqual([57, 60]);
  });
});

describe('Lauf 9 · Zwischenhalt 2, Gegenprüfung (Oberfläche: Befunde 2, 3, 7–10, 13, 17)', () => {
  type N = { toene: number[]; len: number; art?: number; arpT?: number; akk?: { c: number } | null } | null;
  const nt = (m: Maschine, s: number, i: number) => m.state.tracks[s].notes[i] as unknown as N;
  const rolle = (m: Maschine, tag: string) => [...new Set(v(m).pads.filter((p: { tag: string }) => p.tag === tag).map((p: { main: string }) => p.main))].sort();
  const leer = (m: Maschine) => { for (let s = 8; s < 16; s++) m.updTrack(s, (t: { notes: unknown[]; len: number }) => { t.notes = Array(128).fill(null); t.len = 64; }); };
  const form = (m: Maschine, s: number, x: object) => m.updTrack(s, (t) => { t.form = { ...t.form, ...x }; });

  it('Befund 2: MONO/POLY aus FORMEN gilt auch in der Oberfläche (Akkord, Coach)', () => {
    const f = { m: null as unknown as Maschine };
    f.m = new Maschine({ einstimmig: (s: number) => s === 8 });
    const { m } = f;
    leer(m);
    form(m, 8, { mono: 2 }); // Bass POLY
    form(m, 11, { mono: 1 }); // Fläche MONO
    m.setState({ sel: 8, cursor: 0, padMode: 'akkord' });
    v(m).pads[0].down(); v(m).pads[0].up();
    expect(nt(m, 8, 0)?.toene).toEqual([45, 48, 52]); // Bass-Instrument: eine Oktave tiefer (Willi 2026-11-28)
    m.setState({ sel: 11, cursor: 0 });
    v(m).pads[0].down(); v(m).pads[0].up();
    expect(nt(m, 11, 0)?.toene).toEqual([57]);
    m.putNote(8, 0, { len: 16 }); // ein Akkord klingt sonst bis zum Spurende (A5); hier soll bei Step 32 nur die Fläche klingen
    // Coach: von der MONO-Fläche zählt nur der Grundton.
    m.putNote(11, 32, { toene: [57, 60, 64] });
    m.setState({ sel: 9, cursor: 32, padMode: 'spiel', teile: m.state.teile.map((x: object) => ({ ...x, mute: {} })) });
    expect(rolle(m, 'ROOT')).toEqual(['A']);
  });

  it('Befund 3: Moduswechsel mit gehaltenem AKKORD- oder SPIEL-Pad lässt die Töne los; ein späteres Loslassen auf einem fremden Pad tut nichts', () => {
    const f = neu();
    const { m } = f;
    m.setState({ sel: 9, cursor: 0, padMode: 'akkord' });
    const am = v(m).pads[0];
    am.down();
    expect(f.gespielt.map((x) => x[1])).toEqual([57, 60, 64]);
    taste(m, 'PLAY'); // Funktionswechsel (SHIFT + AKKORD ist seit „Akkorde neu“ frei)
    expect(f.losgelassen.map((x) => x[1]).sort()).toEqual([57, 60, 64]);
    am.up(); // das alte Pad-Objekt: kein zweites Loslassen
    v(m).pads[0].up?.(); // Pad am selben Platz im neuen Modus
    expect(f.losgelassen).toHaveLength(3);
    v(m).pads[12].down();
    taste(m, 'SHIFT'); taste(m, 'EDIT');
    expect(f.losgelassen.at(-1)).toEqual([9, 45, 0]);
  });

  it('Befund 7: Licht auf einer Spur mit ½×', () => {
    const { m } = neu();
    leer(m);
    m.putNote(11, 32, { toene: [64, 67, 71], len: 4, akk: { c: 4 } }); // Em
    m.updTrack(9, (t: { tf: number }) => { t.tf = 0; });
    m.setState({ sel: 9, cursor: 16, padMode: 'spiel', teile: m.state.teile.map((x: object) => ({ ...x, mute: {} })) });
    expect(rolle(m, 'ROOT')).toEqual(['E']);
  });

  it('Befund 9: UMKEHRUNG/LAGE/STIMMEN ändern nur die Töne — Länge, Spielart, ARP RATE bleiben; Befund 17: SPIELART-Pad und ARP RATE-Regler zeigen den Step', () => {
    const { m } = neu();
    leer(m);
    m.putNote(9, 8, { toene: [57, 60, 64], len: 2, akk: { c: 0 }, art: 2, arpT: 0 });
    m.setState({ sel: 9, cursor: 8, padMode: 'akkord', page: 'modus' });
    expect([v(m).pads[7].main, v(m).encs[3].val]).toEqual(['ARP ↓', '1/8']);
    drehen(m, 'INVERSION', 1);
    expect(nt(m, 9, 8)).toMatchObject({ toene: [60, 64, 69], len: 2, art: 2, arpT: 0 });
    drehen(m, 'TYPE', 4);
    expect(nt(m, 9, 8)).toMatchObject({ toene: [60, 64, 67, 69], len: 2, art: 2, arpT: 0 });
    v(m).pads[7].down(); // ARP ↓ → ARP ↑↓ (vom Step aus)
    expect(nt(m, 9, 8)).toMatchObject({ art: 3, arpT: 0, len: 2 });
  });

  it('Befund 10: GRUNDSTELLUNG-Nachfrage endet mit Ansichtswechsel und Reglerdreh; ERSETZEN? von SPEICHERN zählt nicht als Nachfrage', () => {
    const { m } = neu();
    m.setState({ padMode: 'formen', shift: true, page: 'modus', formAb: 2 });
    form(m, 8, { reso: 80 });
    const pad = (n: string) => v(m).pads.find((p: { main: string }) => p.main === n)!.down();
    pad('INIT');
    v(m).onViewSlide({ target: { value: '1' } }); v(m).onViewSlide({ target: { value: '0' } });
    pad('INIT');
    expect(m.state.tracks[8].form!.reso).toBe(80);
    drehen(m, 'RESONANCE', 70);
    pad('INIT');
    expect(m.state.tracks[8].form!.reso).toBe(70);
    // SPEICHERN mit vorhandenem Namen fragt „ERSETZEN?“ — danach ist GRUNDSTELLUNG nicht scharf.
    m.setState({ eigene: [{ name: 'X', sound: 'y', form: {}, decay: 100 }], formFrage: false });
    pad('SAVE');
    v(m).onWheel({ target: { value: '24' } }); // X
    fertig(m);
    expect(m.state.toast).toEqual({ l: 'REPLACE X?', v: 'PRESS DONE AGAIN' });
    v(m).onViewSlide({ target: { value: '1' } }); v(m).onViewSlide({ target: { value: '0' } });
    pad('INIT');
    expect(m.state.tracks[8].form!.reso).toBe(70);
  });

  it('Befund 13 (seit „Akkorde neu“, A5): ein Akkord hinter dem Spurende verlängert die Spur um den VORSCHUB', () => {
    const { m } = neu();
    leer(m);
    m.updTrack(9, (t: { len: number }) => { t.len = 16; });
    m.setState({ sel: 9, cursor: 16, padMode: 'akkord' });
    v(m).pads[15].down(); // 2 TAKTE
    v(m).pads[0].down(); v(m).pads[0].up();
    expect([nt(m, 9, 16)?.len, m.state.tracks[9].len]).toEqual([32, 48]);
  });
});
