// Bedienung · Motorfader des SEITE-Schiebers, Drehregler, Bediengeräusche.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it, vi } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, SOUNDS } from './musik';
import { masterBild } from '../geraet';
import { BEDIENGERAEUSCHE, GERAEUSCH_PEGEL, SETUP_ITEMS, setupEinsetzen } from './setup';
import { befehle, neu, taste, v, z } from './bedien-hilfe';

describe('Lauf 10, T7 · SEITE-Schieber als Motorfader (B25)', () => {
  const mitFader = () => {
    let rasten = 0;
    const m = new Maschine({ raste: () => { rasten++; }, spielen: () => undefined, loslassen: () => undefined });
    return { m, rasten: () => rasten };
  };
  const seiten: string[] = [];
  const fahren = (m: Maschine, ms: number) => { for (let t = 0; t < ms; t += 10) { vi.advanceTimersByTime(10); if (seiten.at(-1) !== m.state.page) seiten.push(m.state.page); } };

  it('Funktion mit MODUS-Seite: der Schieber fährt sichtbar Stellung für Stellung dorthin, je Stellung eine Raste', () => {
    vi.useFakeTimers();
    try {
      const { m, rasten } = mitFader();
      seiten.length = 0; seiten.push(m.state.page);
      taste(m, 'CHORD');
      expect(m.state.page).toBe('klang'); // fährt erst los
      fahren(m, 400);
      expect(seiten).toEqual(['klang', 'note', 'timing', 'lock', 'spur', 'modus']);
      expect(rasten()).toBe(5);
      expect(v(m).pageName).toBe('MODE · CHORD');
      // FORMEN, KEY, MIX, MASTER ebenso (★ Funktionskarte; KEY liegt seit F15 auf SHIFT + CHORD, auf MODE steht dort
      // TEMPO). KIT fährt nicht mehr (Befund 1.1 der Bedienkarte: keine eigene MODE-Seite).
      for (const [k, shift] of [['SOUND', true], ['CHORD', true], ['MIX', false], ['MIX', true]] as const) {
        m.setState({ shift: false, page: 'klang' });
        if (shift) taste(m, 'SHIFT');
        taste(m, k);
        fahren(m, 400);
        expect([m.state.padMode, m.state.page]).toEqual([{ SOUND: 'formen', CHORD: 'tonart', MIX: shift ? 'master' : 'mix' }[k], 'modus']);
      }
      // STEP und KIT (SHIFT + STEP, seit 1.2.0) haben keine eigene MODE-Seite und fahren nicht.
      m.setState({ shift: false, page: 'klang' });
      taste(m, 'STEP');
      fahren(m, 400);
      expect([m.state.padMode, m.state.page]).toEqual(['step', 'klang']);
      taste(m, 'SHIFT');
      fahren(m, 400);
      expect([m.state.padMode, m.state.page]).toEqual(['kit', 'klang']);
    } finally { vi.useRealTimers(); }
  });

  it('zurück zu SPIEL, STUMM, TEIL, DRUMS, FX, SPUR: die Seite, die dort zuletzt offen war; beim ersten Besuch von MODUS aus KLANG', () => {
    vi.useFakeTimers();
    try {
      const { m } = mitFader();
      v(m).onPageSlide({ target: { value: '2' } }); // SPIEL auf TIMING
      taste(m, 'SHIFT'); taste(m, 'SOUND'); // FORMEN → MODUS
      fahren(m, 400);
      expect(m.state.page).toBe('modus');
      taste(m, 'SHIFT'); taste(m, 'PLAY'); // SPIEL wieder: TIMING
      fahren(m, 400);
      expect([m.state.padMode, m.state.page]).toEqual(['spiel', 'timing']);
      taste(m, 'MIX'); fahren(m, 400);
      taste(m, 'MUTE'); fahren(m, 400); // erster Besuch, von MODUS aus: KLANG
      expect([m.state.padMode, m.state.page]).toEqual(['stumm', 'klang']);
      v(m).onPageSlide({ target: { value: '3' } }); // STUMM auf LOCK
      taste(m, 'SHIFT'); taste(m, 'EDIT'); fahren(m, 400); // erster Besuch von LOCK aus: bleibt
      expect(m.state.page).toBe('lock');
      taste(m, 'CHORD'); fahren(m, 400);
      taste(m, 'MUTE'); fahren(m, 400);
      expect(m.state.page).toBe('lock');
    } finally { vi.useRealTimers(); }
  });

  it('Finger auf dem Schieber hält ihn fest; von Hand bewegt endet die Fahrt; ein neuer Wechsel mitten in der Fahrt fährt zum neuen Ziel', () => {
    vi.useFakeTimers();
    try {
      const { m, rasten } = mitFader();
      v(m).onSeiteHalten(true);
      taste(m, 'CHORD');
      fahren(m, 400);
      expect([m.state.page, rasten()]).toEqual(['klang', 0]);
      v(m).onSeiteHalten(false);
      fahren(m, 400);
      expect(m.state.page).toBe('klang'); // losgelassen bleibt er, wo der Finger ihn ließ
      // Von Hand mitten in der Fahrt: er bleibt, wo die Hand ihn hinstellt.
      taste(m, 'PLAY'); taste(m, 'MIX');
      fahren(m, 90);
      expect(m.state.page).toBe('timing');
      v(m).onPageSlide({ target: { value: '0' } });
      fahren(m, 400);
      expect(m.state.page).toBe('klang');
      // Neuer Wechsel mitten in der Fahrt: SPIEL (zuletzt KLANG) → er kehrt um.
      taste(m, 'CHORD');
      fahren(m, 90);
      expect(m.state.page).toBe('timing');
      taste(m, 'PLAY');
      fahren(m, 400);
      expect(m.state.page).toBe('klang');
    } finally { vi.useRealTimers(); }
  });

  it('Ansichten PROJEKT und SETUP → MODUS (deren Regler), zurück in TRACK → die Seite von vorher; Funktionswechsel dort fährt nicht', () => {
    vi.useFakeTimers();
    try {
      const { m } = mitFader();
      v(m).onPageSlide({ target: { value: '1' } }); // NOTE
      v(m).onViewSlide({ target: { value: '3' } }); fahren(m, 400);
      expect([m.state.page, v(m).pageName]).toEqual(['modus', 'MODE · PROJECT']);
      taste(m, 'STEP'); fahren(m, 400);
      expect(m.state.page).toBe('modus');
      v(m).onViewSlide({ target: { value: '4' } }); fahren(m, 400);
      expect(v(m).pageName).toBe('MODE · DEVICE');
      v(m).onViewSlide({ target: { value: '0' } }); fahren(m, 400);
      expect(m.state.page).toBe('note');
    } finally { vi.useRealTimers(); }
  });

  it('Moduswechsel mit gehaltenem Pad: der Ton endet, der Schieber fährt trotzdem (FEHLER 72/77)', () => {
    vi.useFakeTimers();
    try {
      const los: unknown[] = [];
      const m = new Maschine({ raste: () => undefined, spielen: () => undefined, loslassen: (...a: unknown[]) => los.push(a) });
      m.setState({ sel: 9, padMode: 'spiel' });
      const p = v(m).pads[12];
      p.down();
      taste(m, 'CHORD');
      expect(los.length).toBe(1);
      fahren(m, 400);
      expect(m.state.page).toBe('modus');
      p.up();
      expect(los.length).toBe(1);
      expect(m.state.hold).toBe(null);
    } finally { vi.useRealTimers(); }
  });
});

describe('Lauf 13, T1 (Regel C13–C14): Drehregler drehen mit dem Finger', () => {
  const enc = (m: Maschine, i: number) => v(m).encs[i];

  it('eine Raste dreht das Bild um 15°, unabhängig vom Wert und vom Wertebereich', () => {
    const { m } = neu();
    expect(enc(m, 0).rot).toBe(0);
    enc(m, 0).raste(1);
    expect(enc(m, 0).rot).toBe(15);
    enc(m, 0).raste(3);
    expect(enc(m, 0).rot).toBe(60);
    enc(m, 0).raste(-5);
    expect(enc(m, 0).rot).toBe(345);
    // 24 Rasten = eine Umdrehung, zurück auf derselben Stellung
    enc(m, 1).raste(24);
    expect(enc(m, 1).rot).toBe(0);
  });

  it('ein Wertsprung (Beschleunigung) dreht das Bild nicht mit — nur die Rasten zählen', () => {
    const { m } = neu();
    const e = enc(m, 0);
    e.change({ target: { value: String(Math.min(e.max, e.v + 4)) } });
    expect(enc(m, 0).rot).toBe(0);
    enc(m, 0).raste(1);
    expect(enc(m, 0).rot).toBe(15);
  });

  it('am Ende des Wertebereichs dreht der Regler weiter (Endlosregler), der Wert bleibt', () => {
    const { m } = neu();
    const e = enc(m, 0);
    e.change({ target: { value: String(e.max) } });
    enc(m, 0).raste(2);
    expect(enc(m, 0).rot).toBe(30);
    expect(enc(m, 0).v).toBe(e.max);
  });

  it('die Stellung gehört zum Regler: sie bleibt beim Wechsel der Ansicht stehen', () => {
    const { m } = neu();
    enc(m, 2).raste(4);
    taste(m, 'PLAY');
    expect(enc(m, 2).rot).toBe(60);
  });

  it('der Master-Regler bleibt ein Zeiger mit Anschlag (−135° … 135°): Lauf 14, 55 Bilder in 5°-Schritten aus dem Wert', () => {
    const { m } = neu();
    m.setState({ master: 0 });
    expect(masterBild(v(m).masterV)).toBe(0); // Bild 0 = −135°
    m.setState({ master: 50 });
    expect(masterBild(v(m).masterV)).toBe(27); // Bild 27 = 12 Uhr
    m.setState({ master: 100 });
    expect(masterBild(v(m).masterV)).toBe(54); // Bild 54 = +135°
  });
});

describe('Lauf 13, T7 (Regeln B8–B12): Bediengeräusche aus der Bedienlogik', () => {
  it('SETUP BEDIENGERÄUSCHE: ab Werk LEISE, Stufen LEISE · MITTEL · LAUT · AUS; der ganze Stand und jede Änderung schicken den Pegel', () => {
    const { m } = neu();
    expect(SETUP_ITEMS[BEDIENGERAEUSCHE]).toEqual({ n: 'UI SOUNDS', v: ['LOW', 'MID', 'HIGH', 'OFF'], d: 0 });
    expect(befehleAus(null, z(m))).toContainEqual({ art: 'geraeuschPegel', pegel: GERAEUSCH_PEGEL[0] });
    expect(GERAEUSCH_PEGEL[3]).toBe(0);
    const s = m.state.setup.slice();
    s[BEDIENGERAEUSCHE] = 3;
    expect(befehle(m, () => m.setState({ setup: s }))).toEqual([{ art: 'geraeuschPegel', pegel: 0 }]);
    // Der Master-Regler ändert ihn nicht (Regel B11).
    expect(befehle(m, () => m.setState({ master: 20 })).some((b) => b.art === 'geraeuschPegel')).toBe(false);
  });

  it('ältere Geräte-Datei (9 Einträge) liest an den neuen Stellen die Werkswerte', () => {
    const alt = [2, 1, 2, 3, 1, 1, 0, 0, 0];
    expect(setupEinsetzen(alt, 2)[BEDIENGERAEUSCHE]).toBe(0);
    expect(setupEinsetzen(alt, 2)).toHaveLength(18); // F13: MANUAL; F12: TOUR; F5: RATE TAKTKERN; B75: BACKGROUND PLAY; Skins: SKIN; Lauf 16: LATENZ ×3
  });

  it('Pads, die einen Ton spielen, sind als Ton markiert (kein Klick); Menü-Pads nicht (Regel B10)', () => {
    const { m } = neu();
    const ton = () => v(m).pads.map((p: { ton: boolean }) => p.ton);
    m.setState({ padMode: 'spiel', sel: 8 });
    expect(ton().filter(Boolean)).toHaveLength(14); // 14 Töne; OKT ↓ / OKT ↑ spielen keinen Ton und klicken
    m.setState({ padMode: 'spiel', sel: 0 }); // PLAY auf einer Drum-Spur: die Kit-Pads (DRUMS als eigene Funktion gibt es seit F15 nicht mehr)
    expect(ton().slice(0, 8).every(Boolean)).toBe(true); // Kit
    expect(ton().slice(8).some((t: boolean) => !t)).toBe(true); // dunkle Spuren 9–16 klicken
    for (const modus of ['teil', 'bearbeiten', 'stumm', 'mix', 'master', 'spurfx', 'fx', 'tonart']) {
      m.setState({ padMode: modus });
      expect(ton().some(Boolean), modus).toBe(false);
    }
    // Gegenprüfung Lauf 13, Befund 6: in SOUND und KIT spielt nur VORHÖREN einen Ton.
    for (const modus of ['sound', 'kit']) {
      m.setState({ padMode: modus, shift: modus === 'kit' });
      const p = v(m).pads as { main: string; ton: boolean }[];
      expect(p.filter((x) => x.ton).map((x) => x.main), modus).toEqual(['PREVIEW']);
    }
    m.setState({ padMode: 'formen', sel: 8 });
    expect(ton().slice(0, 12).some(Boolean)).toBe(false); // Abschnitte, GRUNDSTELLUNG, SPEICHERN
    expect(ton().slice(12).every(Boolean)).toBe(true); // Reihe 4 spielt an
    m.setState({ padMode: 'akkord', sel: 8 });
    expect(ton().slice(0, 7).every(Boolean)).toBe(true);
    m.setState({ sel: 0 }); // Drum-Spur: Akkord-Pads zeigen „—“ und spielen nicht
    expect(ton().slice(0, 7).some(Boolean)).toBe(false);
  });

  it('SHIFT-Hebel klingt, wenn er umlegt (Loslassen): an, dann aus; Drücken und Hinausgleiten legt nicht um (Befund 5)', () => {
    const hebel: boolean[] = [];
    const m: Maschine = new Maschine({ hebel: (an: boolean) => hebel.push(an) });
    taste(m, 'SHIFT');
    taste(m, 'SHIFT');
    expect(hebel).toEqual([true, false]);
    v(m).fkShift.down();
    v(m).fkShift.leave();
    expect(hebel).toEqual([true, false]);
    expect(m.state.shift).toBe(false);
  });

  it('kitWahl: dieselbe Spur noch einmal über TRACK oder das Rad gewählt zeigt wieder die 16 Lautstärken (Befund 11)', () => {
    const f = neu();
    f.m.updTrack(14, (t: { sound: string }) => { t.sound = SOUNDS.FX[0]; });
    f.m.setState({ sel: 0, padMode: 'spiel' });
    v(f.m).pads[14].down();
    v(f.m).pads[14].up();
    expect(v(f.m).pads[0].tag).toBe('PLAY · KIT');
    v(f.m).onWheel({ target: { value: '14' } }); // Rad in der Spurwahl: gleiche Spur
    f.m.setState({ view: 'alle' });
    v(f.m).onWheel({ target: { value: '14' } });
    f.m.setState({ view: 'spur' });
    expect(f.m.state.kitWahl).toBe(null);
    expect(v(f.m).pads[0].tag).toBe('VELO');
  });

  it('Motorfader: während der Fahrt läuft der Motor, am Ziel, bei festgehaltenem Schieber und von Hand steht er (Regel B9)', () => {
    vi.useFakeTimers();
    const motor: boolean[] = [];
    let rasten = 0;
    const m: Maschine = new Maschine({ motor: (an: boolean) => motor.push(an), raste: () => rasten++ });
    m.setState({ page: 'klang' });
    m.seiteFahren('modus');
    vi.advanceTimersByTime(1000);
    expect(m.state.page).toBe('modus');
    expect(motor).toEqual([true, false]);
    expect(rasten).toBeGreaterThan(1);
    // Mitten in der Fahrt festgehalten: steht.
    m.seiteFahren('klang');
    vi.advanceTimersByTime(60);
    m.setState({ seiteGehalten: true });
    vi.advanceTimersByTime(1000);
    expect(motor.at(-1)).toBe(false);
    // Von Hand: steht.
    m.setState({ seiteGehalten: false });
    m.seiteFahren('modus');
    vi.advanceTimersByTime(60);
    m.seiteVonHand('note');
    expect(motor.at(-1)).toBe(false);
    vi.useRealTimers();
  });
});
