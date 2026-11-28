// Bedienung · Tasten TRACK, EDIT und PART; Teile im Motor und im Datenmodell.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, SOUND0 as SOUND_START, teilSechzehntel, type JsBefehl } from './musik';
import { PAD } from '../design';
import { befehle, fertig, neu, taste, v, z } from './bedien-hilfe';

describe('Lauf 6, T5 · Taste TRACK (D16); BEARBEITEN ohne SHIFT, PART mit SHIFT (Willi 2026-10-25)', () => {
  const notenAuf = (m: Maschine, s: number) => m.state.tracks[s].notes.map((n: { toene: number[] } | null, i: number) => (n ? `${i}:${n.toene.join('+')}` : '')).filter(Boolean);
  // T5 (Willi 2026-10-25): Reihe 1 Teil, Reihe 2 Spur (seit 2026-10-26 mit MIT KLANG statt ZURÜCK), Reihe 3 Takt, Reihe 4
  // Verschieben, neuer Teil, Kette.
  const AKTIONEN = ['COPY PART', 'PASTE PART', 'NAME PART', 'DELETE PART', 'COPY TRACK', 'PASTE TRACK', 'CLEAR TRACK', 'PASTE + SOUND',
    'COPY BAR', 'PASTE BAR', 'CLEAR BAR', 'DOUBLE BAR', 'NUDGE ←', 'NUDGE →', 'NEW PART', 'CHAIN'];
  const aktion = (m: Maschine, name: string) => {
    m.geste();
    v(m).pads[AKTIONEN.indexOf(name)].down();
  };
  // Willi 2026-10-25: BEARBEITEN liegt ohne SHIFT — zurück heißt dort SHIFT dazu + SET.
  const zurueck = (m: Maschine) => {
    const s = m.state.shift;
    m.geste();
    m.setState({ shift: true });
    v(m).toggle();
    m.setState({ shift: s });
  };

  it('TRACK (Lauf 9: SHIFT + SPIEL): 16 Pads = 16 Spuren; Tipp wählt ohne Ton und springt zurück nach SPIEL, SHIFT aus; LED = Spur spielt', () => {
    const f = neu();
    const { m } = f;
    m.setState({ view: 'alle' });
    taste(m, 'SHIFT');
    taste(m, 'PLAY');
    expect(m.state.padMode).toBe('spuren');
    expect(v(m).pads.map((p: { tag: string }) => p.tag)).toEqual(Array.from({ length: 16 }, (_, i) => String(i + 1).padStart(2, '0')));
    expect(v(m).pads[0].main).toBe('KICK');
    v(m).pads[3].down();
    expect(m.state).toMatchObject({ sel: 3, padMode: 'spiel', shift: false, view: 'alle' });
    expect(f.gespielt).toEqual([]);
    m.setState({ padMode: 'spuren' });
    expect(v(m).pads[3].bg).not.toBe(v(m).pads[4].bg);
    // KICK hat Noten auf 0, 4, 8, 12: läuft der Beat auf Step 4, leuchtet die LED auf Pad 1
    m.setState({ playing: true, g: 4, steps: Array(16).fill(4) });
    expect(v(m).pads[0].led).toBe(1);
    m.setState({ g: 5, steps: Array(16).fill(5) });
    expect(v(m).pads[0].led).toBe(0);
    // Prüfbefund 7: eine stumme Spur leuchtet nicht
    m.setState({ g: 4, steps: Array(16).fill(4), teile: m.state.teile.map((x, i) => (i === m.state.teil ? { ...x, mute: { 0: true } } : x)) });
    expect(v(m).pads[0].led).toBe(0);
  });

  it('BEARBEITEN: Spur kopieren, einfügen, SHIFT + SET nimmt zurück; Leeren', () => {
    const { m } = neu();
    taste(m, 'EDIT');
    expect(m.state.padMode).toBe('bearbeiten');
    expect(v(m).pads.map((p: { tag: string; main: string }) => `${p.tag}/${p.main}`)).toEqual([
      'PART/COPY', 'PART/PASTE', 'PART/NAME', 'PART/DELETE',
      'TRACK/COPY', 'TRACK/PASTE', 'TRACK/CLEAR', 'TRACK/+ SOUND',
      'BAR/COPY', 'BAR/PASTE', 'BAR/CLEAR', 'BAR/DOUBLE',
      'NUDGE/← 1 STEP', 'NUDGE/1 STEP →', 'PART/NEW', 'PART/CHAIN',
    ]);
    m.setState({ sel: 0 });
    const kick = notenAuf(m, 0);
    aktion(m, 'COPY TRACK');
    m.setState({ sel: 13 });
    const b = befehle(m, () => aktion(m, 'PASTE TRACK'));
    expect(notenAuf(m, 13)).toEqual(kick);
    expect(b.filter((x) => x.art === 'step' && x.spur === 13)).toHaveLength(kick.length);
    zurueck(m);
    expect(notenAuf(m, 13)).toEqual([]);
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'PASTE TRACK' });
    m.setState({ sel: 0 });
    aktion(m, 'CLEAR TRACK');
    expect(notenAuf(m, 0)).toEqual([]);
    zurueck(m);
    expect(notenAuf(m, 0)).toEqual(kick);
  });

  const startpunkte = (m: Maschine, s: number) => notenAuf(m, s).map((x: string) => Number(x.split(':')[0]));

  it('BEARBEITEN: Takt-Aktionen nur im hörbaren Bereich; Verdoppeln fügt dahinter ein und verlängert (Prüfbefund 1)', () => {
    const { m } = neu();
    taste(m, 'EDIT');
    m.setState({ sel: 0, cursor: 5 }); // KICK, Länge 16, Noten 0 4 8 12
    aktion(m, 'DOUBLE BAR');
    expect(m.state.tracks[0].len).toBe(32);
    expect(startpunkte(m, 0)).toEqual([0, 4, 8, 12, 16, 20, 24, 28]);
    m.setState({ cursor: 20 });
    aktion(m, 'CLEAR BAR');
    expect(startpunkte(m, 0)).toEqual([0, 4, 8, 12]);
    // Cursor hinter der Spurlänge: keine stille Aktion, sondern Meldung (vorher landeten Noten unhörbar dahinter)
    m.setState({ cursor: 3 });
    aktion(m, 'COPY BAR');
    m.setState({ sel: 13, cursor: 18 }); // leere Spur, Länge 16
    aktion(m, 'PASTE BAR');
    expect(m.state.toast).toEqual({ l: 'PART 1 · 14 — EMPTY · BAR 2', v: 'BAR PAST TRACK END' });
    expect(startpunkte(m, 13)).toEqual([]);
    m.setState({ cursor: 2 });
    aktion(m, 'PASTE BAR');
    expect(startpunkte(m, 13)).toEqual([0, 4, 8, 12]);
    // 12er-Spur: der Takt ist 12 Steps lang → 24 Steps, Muster wiederholt (Spur 5, Hi-Hat offen: 2, 8)
    m.setState({ sel: 4, cursor: 0 });
    aktion(m, 'DOUBLE BAR');
    expect(m.state.tracks[4].len).toBe(24);
    expect(startpunkte(m, 4)).toEqual([2, 8, 14, 20]);
    // 24er-Spur, Takt 1: Kopie dahinter, Takt 2 (16–23) rückt nach hinten (PERC: 5, 13, 21)
    m.setState({ sel: 7, cursor: 0 });
    aktion(m, 'DOUBLE BAR');
    expect(m.state.tracks[7].len).toBe(40);
    expect(startpunkte(m, 7)).toEqual([5, 13, 21, 29, 37]);
    // Verschieben rundum innerhalb der Spurlänge (SNARE 4, 12)
    m.setState({ sel: 1, cursor: 0 });
    aktion(m, 'NUDGE →');
    expect(startpunkte(m, 1)).toEqual([5, 13]);
    for (let i = 0; i < 6; i++) aktion(m, 'NUDGE ←');
    expect(startpunkte(m, 1)).toEqual([7, 15]);
  });

  it('BEARBEITEN: lange Noten überlappen nach Verdoppeln und Leeren nicht (Prüfbefund 6)', () => {
    const { m } = neu();
    m.updTrack(13, (t: { len: number; notes: unknown[] }) => {
      t.len = 32;
      const n = Array(128).fill(null);
      n[0] = { toene: [50], len: 24, g: 0, v: 100, prob: 100, rat: 1, mik: 0, cond: 0, oct: 0, lk: {} };
      t.notes = n;
    });
    taste(m, 'EDIT');
    m.setState({ sel: 13, cursor: 0 });
    aktion(m, 'DOUBLE BAR');
    expect((m.state.tracks[13].notes[0] as unknown as { len: number }).len).toBe(16); // endet, wo die Kopie beginnt
    expect((m.state.tracks[13].notes[16] as unknown as { len: number }).len).toBe(24);
    zurueck(m);
    expect(m.state.tracks[13].len).toBe(32);
    expect((m.state.tracks[13].notes[0] as unknown as { len: number }).len).toBe(24);
    aktion(m, 'DOUBLE BAR');
    m.setState({ cursor: 20 });
    aktion(m, 'CLEAR BAR');
    expect((m.state.tracks[13].notes[0] as unknown as { len: number }).len).toBe(16); // ragt nicht mehr in den geleerten Takt
  });

  it('S1 (Willi 2026-10-25): TRACK EINFÜGEN übernimmt Noten, Länge, Effekte, Lautstärke, Panorama und Echo — Klang, FORMEN und Klang-Regler der Ziel-Spur bleiben', () => {
    const { m } = neu();
    m.updTrack(8, (t) => {
      t.knobs = { ...t.knobs, FILTER: 30 }; t.chain = ['Softer']; t.chainMenge = [70]; t.vol = 55; t.pan = -20; t.echo = 15; t.form = { ...t.form, drive: 40 };
    });
    taste(m, 'EDIT');
    m.setState({ sel: 8 });
    aktion(m, 'COPY TRACK');
    m.setState({ sel: 9 }); // E-Piano
    const vorher = m.state.tracks[9];
    aktion(m, 'PASTE TRACK');
    const a = m.state.tracks[8], b = m.state.tracks[9];
    expect(b).toMatchObject({ len: a.len, tf: a.tf, chain: ['Softer'], chainMenge: [70], vol: 55, pan: -20, echo: 15 });
    expect([b.sound, b.knobs, b.form]).toEqual([vorher.sound, vorher.knobs, vorher.form]);
    expect(m.spurName(9)).toBe('E-PIANO');
    expect(notenAuf(m, 9)).toEqual(notenAuf(m, 8));
    zurueck(m);
    expect(m.state.tracks[9].chain).toEqual(vorher.chain);
  });

  it('Rückgängig gilt nur im selben Projekt; VOLL bei 128 Steps; Takt hinter dem Spurende', () => {
    const { m } = neu();
    taste(m, 'EDIT');
    m.setState({ sel: 0 });
    aktion(m, 'CLEAR TRACK');
    m.setState({ projId: 'p-anderes' });
    zurueck(m);
    expect(notenAuf(m, 0)).toEqual([]);
    expect(m.state.toast).toEqual({ l: 'HISTORY EMPTY', v: 'NOTHING TO UNDO' });
    m.setState({ sel: 11, cursor: 0 }); // Spur 12 (SYNTH-PAD), Länge 128
    aktion(m, 'DOUBLE BAR');
    expect(m.state.toast).toEqual({ l: 'PART 1 · 12 SYNTH PAD · BAR 1', v: 'FULL' });
    m.setState({ sel: 0, cursor: 120 });
    aktion(m, 'DOUBLE BAR');
    expect(m.state.toast).toEqual({ l: 'PART 1 · 01 KICK · BAR 8', v: 'BAR PAST TRACK END' });
  });

  it('T2/T3 (Willi 2026-10-25): NEUER PART legt einen leeren Teil hinter dem laufenden an; PART KOPIEREN und EINFÜGEN überschreiben einen beliebigen Teil; höchstens 16', () => {
    const { m } = neu();
    taste(m, 'EDIT');
    const kick = notenAuf(m, 0);
    m.setState({ teile: m.state.teile.map((x, i) => (i === 0 ? { ...x, mute: { 5: true } } : x)) });
    aktion(m, 'COPY PART');
    expect(m.state.toast).toEqual({ l: 'PART 1', v: 'COPIED' });
    const b = befehle(m, () => aktion(m, 'NEW PART'));
    expect(m.state.teile.length).toBe(3);
    expect(m.state.teil).toBe(1);
    expect(m.state.toast).toEqual({ l: 'PART 2', v: 'NEW' });
    expect(m.state.tracks.every((t: { notes: unknown[]; len: number }) => t.len === 16 && t.notes.every((n) => !n))).toBe(true);
    expect(m.state.tracks[8].sound).toBe(SOUND_START[8]); // mit den Klängen des Teils, aus dem er kam
    expect(b.filter((x) => x.art === 'teilAnzahl')).toEqual([{ art: 'teilAnzahl', anzahl: 3 }]);
    expect(b.filter((x) => x.art === 'teilWahl')).toEqual([{ art: 'teilWahl', teil: 1 }]);
    // EINFÜGEN überschreibt den laufenden Teil mit der Kopie: Noten, Stummschaltung; unabhängig vom Original.
    aktion(m, 'PASTE PART');
    expect(notenAuf(m, 0)).toEqual(kick);
    expect(m.state.teile[1].mute).toEqual({ 5: true });
    expect(m.state.teile[1].mute).not.toBe(m.state.teile[0].mute);
    expect(m.state.toast).toEqual({ l: 'PART 2', v: 'COPY OF PART 1' });
    // Teil 3 (der alte Teil 2) wie Teil 1: hingehen und einfügen.
    taste(m, 'SHIFT'); v(m).pads[2].down(); taste(m, 'SHIFT');
    const mute3 = m.state.teile[2].mute;
    aktion(m, 'PASTE PART');
    expect([m.state.teil, notenAuf(m, 0), m.state.teile[2].mute]).toEqual([2, kick, { 5: true }]);
    zurueck(m);
    expect(m.state.teile[2].mute).toEqual(mute3);
    // Laufend: vorgemerkt bis zum Taktende.
    m.setState({ playing: true });
    aktion(m, 'NEW PART');
    expect(m.state).toMatchObject({ teil: 2, queued: 3 });
    expect(m.state.toast).toEqual({ l: 'PART 4 · AT BAR END', v: 'NEW' });
    m.setState({ playing: false, queued: null });
    while (m.state.teile.length < 16) aktion(m, 'NEW PART');
    aktion(m, 'NEW PART');
    expect(m.state.teile.length).toBe(16);
    expect(m.state.toast).toEqual({ l: 'NEW PART', v: 'ALL 16 USED' });
    // Rückgängig nimmt das Anlegen zurück.
    zurueck(m);
    expect(m.state.teile.length).toBe(15);
  });

  it('T2: ohne Kopie meldet EINFÜGEN „NICHTS KOPIERT“ (auch MIT KLANG)', () => {
    const { m } = neu();
    taste(m, 'EDIT');
    aktion(m, 'PASTE PART');
    expect(m.state.toast).toEqual({ l: 'PART', v: 'NOTHING COPIED' });
    aktion(m, 'PASTE + SOUND');
    expect(m.state.toast).toEqual({ l: 'TRACK', v: 'NOTHING COPIED' });
  });

  it('TRACK MIT KLANG (Willi 2026-10-26): wie EINFÜGEN, dazu Instrument, FORMEN mit Sample-Einstellungen und Klang-Regler', () => {
    const { m } = neu();
    taste(m, 'EDIT');
    m.setState({ sel: 8 });
    m.updTrack(8, (t) => { t.form = { ...t.form, start: 30, laenge: 60 }; t.knobs = { ...t.knobs, FILTER: 20 }; t.vol = 55; });
    const quelle = m.state.tracks[8];
    aktion(m, 'COPY TRACK');
    m.setState({ sel: 9 });
    const ziel = m.state.tracks[9];
    expect(ziel.sound).not.toBe(quelle.sound);
    aktion(m, 'PASTE TRACK');
    // EINFÜGEN: Noten und Lautstärke kommen mit, Instrument, FORMEN und Klang-Regler bleiben (S1).
    expect([m.state.tracks[9].sound, m.state.tracks[9].form, m.state.tracks[9].knobs, m.state.tracks[9].vol]).toEqual([ziel.sound, ziel.form, ziel.knobs, 55]);
    aktion(m, 'PASTE + SOUND');
    const t = m.state.tracks[9];
    expect([t.sound, t.form, t.knobs, t.vol, notenAuf(m, 9)]).toEqual([quelle.sound, quelle.form, quelle.knobs, 55, notenAuf(m, 8)]);
    expect(m.state.toast).toEqual({ l: expect.any(String), v: 'PASTED + SOUND' });
    zurueck(m);
    expect(m.state.tracks[9].sound).toBe(ziel.sound);
  });

  it('T4: PART NAME — Name auf dem Teil-Pad, in der Kopfzeile, in SONG und in Meldungen; leer = wieder „PART n“', () => {
    const { m } = neu();
    taste(m, 'EDIT');
    aktion(m, 'NAME PART');
    expect(m.state.overlay).toBe('name');
    expect(v(m).ctxLeft).toBe('PART 1 · NAME');
    const zeichen = 'REFRAIN'.split('');
    zeichen.forEach((c, i) => { v(m).onWheel({ target: { value: String(' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'.indexOf(c)) } }); if (i < zeichen.length - 1) v(m).next(); });
    fertig(m);
    expect((m.state.teile[0] as { name?: string }).name).toBe('REFRAIN');
    expect(v(m).teilKopf).toBe('REFRAIN');
    m.setState({ sel: 0, cursor: 0 });
    aktion(m, 'CLEAR BAR');
    expect(m.state.toast).toEqual({ l: 'REFRAIN · 01 KICK · BAR 1', v: 'CLEARED' });
    taste(m, 'SHIFT');
    expect(v(m).pads[0]).toMatchObject({ tag: 'PART 1', main: 'REFRAIN' });
    v(m).onViewSlide({ target: { value: '2' } });
    expect(v(m).blocks[0].name).toBe('REFRAIN');
    // Leeren: der Teil heißt wieder TEIL 1.
    taste(m, 'SHIFT');
    aktion(m, 'NAME PART');
    for (let i = 0; i < 12; i++) v(m).prev();
    for (let i = 0; i < 12; i++) { v(m).onWheel({ target: { value: '0' } }); v(m).next(); }
    fertig(m);
    expect((m.state.teile[0] as { name?: string }).name).toBeUndefined();
    expect(v(m).teilKopf).toBe('PART');
  });

  it('Lauf 9: PART LÖSCHEN fragt nach, der folgende rückt nach, der letzte Teil bleibt; KETTE an/aus', () => {
    const { m } = neu();
    taste(m, 'EDIT');
    const b0 = befehle(m, () => aktion(m, 'CHAIN'));
    expect(m.state.kette).toBe(true);
    expect(b0).toContainEqual({ art: 'teilKette', an: true });
    expect(v(m).pads[15].bg).toBe(PAD.orange);
    aktion(m, 'DELETE PART');
    expect(m.state.teile.length).toBe(2);
    expect(m.state.toast).toEqual({ l: 'DELETE PART 1?', v: 'TAP AGAIN' });
    aktion(m, 'COPY TRACK'); // andere Aktion bricht die Nachfrage ab
    aktion(m, 'DELETE PART');
    expect(m.state.teile.length).toBe(2);
    const mute2 = m.state.teile[1].mute;
    const b = befehle(m, () => aktion(m, 'DELETE PART'));
    expect(m.state.teile.length).toBe(1);
    expect(m.state.teile[0].mute).toBe(mute2); // Teil 2 ist nachgerückt
    expect(m.state.teil).toBe(0);
    expect(b.filter((x) => x.art === 'teilAnzahl')).toEqual([{ art: 'teilAnzahl', anzahl: 1 }]);
    // Der Motor behält den Platz, sein Inhalt kommt neu; `teilWahl` auf denselben Platz löscht eine Vormerkung
    // (Gegenprüfung Lauf 9, Befund 7). Die Anzahl kommt vorher.
    expect(b.filter((x) => x.art === 'teilWahl')).toEqual([{ art: 'teilWahl', teil: 0 }]);
    expect(b.findIndex((x) => x.art === 'teilAnzahl')).toBeLessThan(b.findIndex((x) => x.art === 'teilWahl'));
    aktion(m, 'DELETE PART');
    aktion(m, 'DELETE PART');
    expect(m.state.teile.length).toBe(1);
    expect(m.state.toast).toEqual({ l: 'LAST PART', v: 'STAYS' });
    zurueck(m);
    expect(m.state.teile.length).toBe(2);
  });

  it('Lauf 9: Spur- und Takt-Aktionen wirken im laufenden Teil, auch aus der Ansicht ALLE; die Meldung nennt Teil, Spur, Takt', () => {
    const { m } = neu();
    taste(m, 'SHIFT'); taste(m, 'EDIT');
    v(m).pads[1].down(); // Teil 2
    taste(m, 'SHIFT'); // SHIFT aus: die Taste springt auf BEARBEITEN
    expect(m.state.padMode).toBe('bearbeiten');
    m.setState({ view: 'alle', sel: 0, cursor: 0 });
    aktion(m, 'CLEAR BAR');
    expect(m.state.toast).toEqual({ l: 'PART 2 · 01 KICK · BAR 1', v: 'CLEARED' });
    expect(notenAuf(m, 0)).toEqual([]);
    expect(m.state.teile[0].pat![0].notes.filter(Boolean).length).toBe(4); // Teil 1 unberührt
  });
});

describe('Lauf 9, T2 · Teile im Motor und im Datenmodell', () => {
  it('ganzer Stand: Anzahl zuerst, Länge je Teil (längste Spur in ganzen Takten), KETTE aus, laufender Teil', () => {
    const { m } = neu();
    const b = befehleAus(null, z(m));
    const i = (art: string) => b.findIndex((x) => x.art === art);
    expect(b.filter((x) => x.art === 'teilAnzahl')).toEqual([{ art: 'teilAnzahl', anzahl: 2 }]);
    expect(i('teilAnzahl')).toBeLessThan(i('step'));
    // Demo: Spur 12 hat 128 Steps → 8 Takte in beiden Teilen.
    expect(b.filter((x) => x.art === 'teilLaenge')).toEqual([0, 1].map((teil) => ({ art: 'teilLaenge', teil, sechzehntel: 128 })));
    expect(b).toContainEqual({ art: 'teilKette', an: false });
    expect(b.filter((x) => x.art === 'teilWahl')).toEqual([{ art: 'teilWahl', teil: 0 }]);
    expect(i('teilWahl')).toBeGreaterThan(i('hoerbar'));
  });

  it('Teil-Länge folgt der längsten Spur samt Spur-Tempo; nur der geänderte Teil geht an den Motor', () => {
    const { m } = neu();
    const lang = (b: JsBefehl[]) => b.filter((x) => x.art === 'teilLaenge');
    expect(teilSechzehntel([{ len: 12, tf: 1 }, { len: 16, tf: 1 }], 16)).toBe(16);
    expect(teilSechzehntel([{ len: 20, tf: 1 }], 16)).toBe(32);
    expect(teilSechzehntel([{ len: 16, tf: 0 }], 16)).toBe(32); // ½× dauert doppelt
    expect(teilSechzehntel([{ len: 16, tf: 2 }], 16)).toBe(16); // 2× = 8 Sechzehntel → ein Takt
    expect(teilSechzehntel([{ len: 20, tf: 1 }], 12)).toBe(24); // 3/4, 6/8: Takt = 12 (Lauf 9, T14)
    expect(lang(befehle(m, () => m.updTrack(11, (t: { len: number }) => { t.len = 16; })))).toEqual([{ art: 'teilLaenge', teil: 0, sechzehntel: 96 }]);
    // Spur-Tempo gilt je Teil (Willi 2026-10-26): nur der laufende Teil wird länger.
    expect(lang(befehle(m, () => m.updTrack(8, (t: { tf: number }) => { t.tf = 0; })))).toEqual([
      { art: 'teilLaenge', teil: 0, sechzehntel: 192 },
    ]);
  });

  it('ohne Motor: am Teilende von vorn, mit KETTE der nächste Teil, nach dem letzten wieder Teil 1', () => {
    const { m } = neu();
    m.setState({ playing: true });
    m.tick(127, undefined as unknown as number[]);
    expect(m.state).toMatchObject({ teil: 0, tStart: 0 });
    m.tick(129, undefined as unknown as number[]);
    expect(m.state).toMatchObject({ teil: 0, tStart: 128 });
    m.setState({ kette: true });
    m.tick(257, undefined as unknown as number[]);
    expect(m.state).toMatchObject({ teil: 1, tStart: 256 });
    m.tick(385, undefined as unknown as number[]);
    expect(m.state).toMatchObject({ teil: 0, tStart: 384 });
  });

  it('nicht angelegte Teile sind dunkel und lassen sich nicht wählen; SONG zeigt Teile mit Takten, SET springt', () => {
    const { m } = neu();
    taste(m, 'SHIFT'); taste(m, 'EDIT');
    expect(v(m).pads.map((p: { main: string }) => p.main).slice(0, 3)).toEqual(['8 BARS', '8 BARS', '—']);
    v(m).pads[5].down();
    expect(m.state.teil).toBe(0);
    expect(m.state.toast).toEqual({ l: 'PART 6 MISSING', v: 'EDIT · NEW PART' });
    v(m).onViewSlide({ target: { value: '2' } });
    expect(v(m).blocks.map((b: { name: string; reps: string }) => b.name + ' ' + b.reps)).toEqual(['PART 1 8 B', 'PART 2 8 B']);
    expect(v(m).ctxLeft).toBe('2 PARTS · 16 BARS');
    taste(m, 'SHIFT'); // Willi 2026-10-25: TEIL liegt auf SHIFT, dort hieße SET ZURÜCK
    v(m).next();
    const b = befehle(m, () => v(m).toggle());
    expect(m.state.teil).toBe(1);
    expect(b.filter((x) => x.art === 'teilWahl')).toEqual([{ art: 'teilWahl', teil: 1 }]);
    expect(v(m).teilLabel).toBe('2/2');
  });
});
