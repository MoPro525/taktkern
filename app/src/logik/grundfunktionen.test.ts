// Grundfunktionen quer durch das Gerät: TIMING und LOCK, Seite TRACK, KIT und SHAPE, CHORD, PROJECT mit Namenseingabe
// und NEW, Teile, MASTER, REC-Seite, beide Schieber, SETUP und HELP. Bis 2026-11-20 liefen diese Fälle als
// `scripts/mockup-funktionstests.js` zugleich gegen das eingefrorene Mockup v10, mit einem Schalter je Abweichung der App
// und einer Übersetzungstabelle für die englischen Beschriftungen. Die App ist die Referenz; das Mockup-Ziel ist
// gestrichen (Willi 2026-11-20), die Erwartungen stehen hier in den Werten der App.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Maschine } from './maschine';
import { PAD } from '../design';

type V = ReturnType<Maschine['renderVals']>;
interface Note { toene: number[]; len: number }
interface Zustand {
  page: string; cursor: number; sel: number; padMode: string; view: string; overlay: string | null; shift: boolean;
  tracks: { len: number; sound: string; notes: (Note | undefined)[] }[];
  kits: unknown[]; kitName: string; projSel: number; projName: string; projects: { name: string }[];
  nameEd: { mode: string; chars: string[]; pos: number }; newConfirm: unknown; bpm: number;
  teil: number; teile: { mute: Record<number, boolean> }[]; master: number;
  rec: boolean; recHold: boolean; recSeite: boolean; setupSel: number;
}

const ALPHA = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
/** Zeilen der PROJECT-Liste. */
const PJ = { name: 0, speichern: 2, laden: 4, neu: 6 };
const neu = () => new Maschine({});
const z = (c: Maschine) => c.state as unknown as Zustand;
const v = (c: Maschine): V => c.renderVals();
const setzen = (c: Maschine, o: Partial<Zustand>) => { Object.assign(c.state, o); };
const labels = (c: Maschine) => v(c).encs.map((e: { label: string }) => e.label).join(',');
const regler = (c: Maschine, label: string) => v(c).encs.find((e: { label: string }) => e.label === label)!;
const drehen = (c: Maschine, label: string, wert: number) => regler(c, label).change({ target: { value: String(wert) } });
const zelle = (c: Maschine, idx: number) => v(c).rows[Math.floor(idx / 16)].groups[Math.floor((idx % 16) / 4)].cells[idx % 4];
const rad = (c: Maschine, zeichen: string) => v(c).onWheel({ target: { value: String(ALPHA.indexOf(zeichen)) } });
/** Namenseingabe beenden: mit dem Pad DONE (SET geht nur eine Stelle weiter, Lauf 11, B27). */
const fertig = (c: Maschine) => v(c).pads.find((p: { main: string }) => p.main === 'DONE')!.down();
const padNamen = (c: Maschine, von: number, bis?: number) => v(c).pads.slice(von, bis).map((p: { main: string }) => p.main);

describe('Grundfunktionen quer durch das Gerät', () => {
  // Die Logik plant Zeitgeber (Motorfader, Vorhören, Meldungen); hier laufen sie nie ab, wie im früheren Prüfskript.
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('TIMING, NOTE und LOCK: Regler, Anzeige in der Zelle, Lock setzen und entfernen', () => {
    const c = neu();
    setzen(c, { page: 'timing' });
    expect(labels(c)).toBe('RATCHET,MICRO,CONDITION,CHANCE');
    v(c).encs[0].change({ target: { value: '3' } });
    v(c).encs[1].change({ target: { value: '25' } });
    v(c).encs[2].change({ target: { value: '2' } });
    const ce = zelle(c, z(c).cursor);
    expect(ce.condT, 'Bedingung in der Zelle').toBe('¼');
    expect(ce.mx, 'Mikro-Versatz in der Zelle').toBe('2.0');
    expect(ce.tickBg, 'Ratchet-Striche in der Zelle').toContain('repeating');
    setzen(c, { cursor: 42, page: 'note' });
    expect(v(c).encs[3].label, 'NOTE: vierter Regler').toBe('OCTAVE');
    setzen(c, { page: 'lock' });
    expect(v(c).encs[0].val, 'LOCK ohne Lock').toBe('—');
    v(c).encs[0].change({ target: { value: '70' } });
    expect(v(c).encs[0].val).toBe('70');
    expect(zelle(c, 42).lockD, 'Punkt in der Zelle').toBe('block');
    v(c).encs[0].change({ target: { value: '-1' } });
    expect(zelle(c, 42).lockD, 'Regler ganz links entfernt den Lock').toBe('none');
  });

  it('Seite TRACK: Länge dunkelt die Takte dahinter ab, Spur-Tempo 2×', () => {
    const c = neu();
    setzen(c, { page: 'spur' });
    expect(labels(c)).toBe('LENGTH,SPEED,LEVEL,—');
    drehen(c, 'LENGTH', 48);
    expect(z(c).tracks[8].len).toBe(48);
    expect(v(c).rows[3].opacity, 'ab Takt 4 abgedunkelt').toBe(0.3);
    drehen(c, 'SPEED', 2);
    expect(regler(c, 'SPEED').val).toBe('2×');
  });

  it('KIT und SHAPE: Abschnitte, Sample wählen, Slot kopieren, Kit speichern und laden', () => {
    // Die Regler eines Kit-Teils liegen in SHAPE (SHIFT + SOUND); KIT hat auf MODE keine eigenen, dort stehen die
    // Projekt-Regler (F15).
    const k = neu();
    setzen(k, { padMode: 'kit', sel: 0, page: 'modus' });
    expect(v(k).pageName).toBe('MODE · PROJECT');
    const fm = neu();
    setzen(fm, { padMode: 'formen', sel: 0, page: 'modus' });
    expect(padNamen(fm, 0, 8).join(',')).toBe('SAMPLE,ENVELOPE,FILTER,LFO,DIRT,VOICE,INIT,SAVE');
    v(fm).pads[2].down();
    expect(labels(fm), 'Abschnitt FILTER legt seine vier Werte auf MODE').toBe('TYPE,CUTOFF,RESONANCE,ENV AMT');
    expect(v(fm).pageName).toBe('MODE · SHAPE · FILTER');

    v(k).pads[8].down();
    expect(z(k).overlay, 'SELECT SAMPLE öffnet die Sample-Liste').toBe('samples');
    const kick0 = z(k).tracks[0].sound;
    v(k).next(); v(k).toggle();
    const kick1 = z(k).tracks[0].sound;
    expect(kick1, 'Rad + SET lädt ein anderes Kit-Teil in den Slot').not.toBe(kick0);
    expect(kick1).toContain(' · ');
    setzen(k, { overlay: null });
    v(k).pads[12].down();
    setzen(k, { sel: 1 });
    v(k).pads[13].down();
    expect(z(k).tracks[1].sound, 'Slot kopieren und einfügen').toBe(kick1);
    v(k).pads[10].down();
    rad(k, 'K'); fertig(k);
    expect(z(k).kits.length, 'SAVE KIT fragt nach dem Namen und legt das Kit an').toBe(1);
    expect(z(k).kitName).toBe('K');
    v(k).pads[11].down();
    expect(z(k).overlay, 'LOAD KIT zeigt die Kit-Liste').toBe('kits');
  });

  it('CHORD: sieben Akkorde der Tonart, vier außerhalb, VORSCHUB, Vorschläge, Seite MODE', () => {
    const a = neu();
    setzen(a, { padMode: 'akkord', sel: 9, cursor: 8 });
    expect(v(a).showList, 'keine Liste über dem Display').toBeFalsy();
    expect(padNamen(a, 0, 7).join(' ')).toBe('Am B° C Dm Em F G');
    expect(v(a).pads[7].main, 'Pad 8: Spielart').toBe('ARP OFF');
    expect(padNamen(a, 8, 12).join(' '), 'Reihe 3: V, IV, ♭II, I außerhalb von A-Moll').toBe('E D A# A');
    expect(padNamen(a, 12).join(','), 'Reihe 4: VORSCHUB').toBe('¼ BAR,½ BAR,1 BAR,2 BARS');
    const f = v(a).pads[5];
    f.down(); f.up?.();
    const n = z(a).tracks[9].notes[8];
    expect(n?.toene.join(','), 'Akkord F auf dem Cursor-Step').toBe('65,69,72');
    expect(n?.len, 'klingt bis zur nächsten Note').toBe(8);
    expect(z(a).cursor, 'Cursor springt 1 Takt').toBe(24);
    expect(v(a).pads[6].tag, 'nach F leuchtet G (A4)').toBe('BEST');
    expect(v(a).pads[2].tag, 'nach F leuchtet C (A4)').toBe('BEST');
    expect(v(a).pads[0].tag).not.toBe('BEST');
    setzen(a, { page: 'modus' });
    expect(labels(a)).toBe('TYPE,INVERSION,RANGE,ARP RATE');
  });

  it('PROJECT: Regler, Namenseingabe mit Rad, SAVE, NEW in zwei Schritten, LOAD', () => {
    const pr = neu();
    setzen(pr, { view: 'projekt', page: 'modus' });
    expect(labels(pr)).toBe('TEMPO,SWING,METRONOME,TIME SIG');
    setzen(pr, { projSel: PJ.name });
    v(pr).toggle();
    expect(z(pr).overlay, 'NAME öffnet die Namenseingabe').toBe('name');
    expect(z(pr).nameEd.mode).toBe('rename');
    expect(v(pr).showName).toBeTruthy();
    expect(v(pr).pads.length).toBe(16);
    expect(padNamen(pr, 0).filter(Boolean).join(','), 'Pads nur SPACE, DELETE, CANCEL, DONE').toBe('SPACE,DELETE,CANCEL,DONE');
    expect(v(pr).pads[3].main).toBe('DONE');
    for (let i = 0; i < 7; i++) v(pr).pads[1].down();
    rad(pr, 'M'); v(pr).next(); rad(pr, 'A');
    expect(z(pr).nameEd.chars.join('').trim(), 'Löschen + Rad/▶: M, A').toBe('MA');
    rad(pr, 'X');
    expect(z(pr).nameEd.chars[z(pr).nameEd.pos], 'Rad wählt das Zeichen an der Stelle').toBe('X');
    fertig(pr);
    expect(z(pr).projName, 'DONE beendet, das Projekt heißt MX').toBe('MX');
    expect(z(pr).overlay).toBe('projekt');
    setzen(pr, { projSel: PJ.speichern });
    v(pr).toggle();
    expect(z(pr).projects[0].name, 'SAVE legt das Projekt an').toBe('MX');
    setzen(pr, { projSel: PJ.neu });
    v(pr).toggle();
    expect(z(pr).newConfirm, 'NEW fragt nach').toBeTruthy();
    expect(String(v(pr).ctxLeft)).toMatch(/^PROJECT/);
    v(pr).toggle();
    expect(z(pr).overlay, 'zweites SET: Schritt 1 Name').toBe('name');
    expect(z(pr).nameEd.mode).toBe('new');
    fertig(pr);
    expect(z(pr).overlay, 'Schritt 2 Tempo').toBe('wizTempo');
    for (let i = 0; i < 40; i++) v(pr).next();
    expect(z(pr).bpm, 'Rad stellt das Tempo').toBe(130);
    v(pr).toggle();
    expect(z(pr).overlay, 'Projekt erstellt').toBeNull();
    expect(z(pr).tracks.every((t) => t.notes.every((n) => !n)), 'Spuren leer').toBe(true);
    setzen(pr, { overlay: null, view: 'projekt', projSel: PJ.laden });
    v(pr).toggle();
    expect(z(pr).overlay, 'LOAD zeigt die Projektliste').toBe('projekte');
    v(pr).next(); v(pr).toggle();
    expect(z(pr).overlay, 'Rad + SET lädt ein Projekt').toBe('projekt');
    expect(z(pr).projName).not.toBe('');
  });

  it('Teile: 16 Pads, Wechsel im Stand sofort, Stumm gilt je Teil', () => {
    const tl = neu();
    setzen(tl, { padMode: 'teil' });
    const noten = z(tl).tracks[8].notes;
    expect(v(tl).pads.length).toBe(16);
    expect(v(tl).pads[0].bg, 'der laufende Teil ist orange').toBe(PAD.orange);
    expect(v(tl).pads[2].main, 'nicht angelegte Teile').toBe('—');
    v(tl).pads[1].down();
    expect(z(tl).teil, 'Teil 2 antippen (Stand): sofort').toBe(1);
    expect(z(tl).tracks[8].notes, 'Teil 2 der Grundstellung hat dieselben Noten').toBe(noten);
    setzen(tl, { padMode: 'stumm' });
    v(tl).pads[0].down();
    expect(z(tl).teile[1].mute[0], 'Stumm gilt im laufenden Teil').toBeTruthy();
    expect(z(tl).teile[0].mute[0]).toBeFalsy();
    setzen(tl, { padMode: 'teil' });
    v(tl).pads[0].down();
    expect(z(tl).teil, 'zurück zu Teil 1').toBe(0);
  });

  it('MASTER-Regler setzt den Wert; die REC-Seite zeigt REC LENGTH', () => {
    const ms = neu();
    v(ms).onMaster({ target: { value: '55' } });
    expect(z(ms).master).toBe(55);
    expect(Number(v(ms).masterV), 'der Wert kommt in der Anzeige an').toBe(55);
    setzen(ms, { rec: true, recHold: true, recSeite: true });
    expect(v(ms).encs[3].label).toBe('REC LENGTH');
  });

  it('REC im Stand zeigt die REC-Seite, PLAY führt zurück (Lauf 18, R1)', () => {
    const c = neu();
    v(c).recTaste();
    expect(z(c).rec).toBe(true);
    expect(v(c).pageName).toBe('REC');
    v(c).togglePlay();
    expect(v(c).pageName).not.toBe('REC');
  });

  it('VIEW- und PAGE-Schieber: SONG zeigt die Teile, MODE folgt der Funktion', () => {
    const c = neu();
    v(c).onViewSlide({ target: { value: '2' } });
    expect(z(c).view).toBe('song');
    expect(v(c).showSong).toBeTruthy();
    expect(v(c).blocks.length).toBe(2);
    expect(v(c).blocks[0].name).toBe('PART 1');
    v(c).onPageSlide({ target: { value: '5' } });
    setzen(c, { padMode: 'formen' });
    expect(v(c).pageName, 'MODE zeigt die SHAPE-Regler').toBe('MODE · SHAPE · SAMPLE');
    setzen(c, { padMode: 'spiel' });
    expect(v(c).pageName, 'MODE in SONG: die Projekt-Regler (F15)').toBe('MODE · PROJECT');
    setzen(c, { view: 'spur' });
    expect(v(c).pageName, 'MODE ohne Funktions-Regler: die Projekt-Regler (F15)').toBe('MODE · PROJECT');
  });

  it('SETUP: Regler 1 stellt die gewählte Einstellung; HELP beginnt beim Thema der benutzten Funktion', () => {
    const su = neu();
    setzen(su, { view: 'setup', overlay: null, page: 'modus', setupSel: 4 });
    // Im Display nur „VALUE“ (die Einstellung steht markiert in der Liste), der Vorlesetext nennt sie (Regel R3).
    expect(v(su).encs[0].label).toBe('VALUE');
    expect(v(su).encs[0].aria).toContain('AUDIO BUFFER');
    expect(v(su).encs[0].val).toBe('128');
    v(su).encs[0].change({ target: { value: '0' } });
    expect(v(su).listRows.find((r: { name: string }) => r.name === 'AUDIO BUFFER')!.tag, 'die Liste zeigt den neuen Puffer').toBe('64');

    const hp = neu();
    setzen(hp, { padMode: 'fx', shift: true });
    v(hp).onViewSlide({ target: { value: '4' } });
    expect(z(hp).view).toBe('setup');
    expect(v(hp).showList).toBeTruthy();
    expect(String(v(hp).ctxLeft)).toMatch(/^SETUP/);
    // HELP ist Eintrag 9 der Liste; ohne SHIFT (mit SHIFT wäre SET = UNDO).
    setzen(hp, { shift: false, setupSel: 8 });
    v(hp).toggle();
    expect(z(hp).overlay).toBe('hilfe');
    expect(v(hp).ctxLeft, 'HELP zum gerade benutzten Punch-in').toBe('HELP · PUNCH-IN');
    v(hp).onWheel({ target: { value: '0' } });
    expect(v(hp).listRows.some((r: { name: string }) => r.name.startsWith('PAGE · ') && r.name.includes('knob')), 'das erste Thema erklärt die Schieber').toBe(true);
  });

  it('Ansicht PROJECT: Liste im Display, Pads behalten ihre Funktion, MODE zeigt die Projekt-Regler; SETUP und ALL', () => {
    const pa = neu();
    setzen(pa, { padMode: 'kit' });
    v(pa).onViewSlide({ target: { value: '3' } });
    expect(z(pa).view).toBe('projekt');
    expect(v(pa).showList).toBeTruthy();
    expect(v(pa).listRows.map((r: { name: string }) => r.name.split(':')[0]).join(','), 'die sechs sichtbaren Zeilen').toMatch(/^NAME,ARTIST,SAVE,SAVE AS,LOAD,DELETE/);
    expect(z(pa).padMode, 'die Pads behalten ihre Funktion').toBe('kit');
    expect(v(pa).pads.length).toBe(16);
    v(pa).onPageSlide({ target: { value: '5' } });
    expect(labels(pa)).toBe('TEMPO,SWING,METRONOME,TIME SIG');
    v(pa).onViewSlide({ target: { value: '4' } });
    expect(String(v(pa).ctxLeft)).toMatch(/^SETUP/);
    expect(v(pa).pageName, 'SETUP: MODE zeigt die Geräte-Regler').toBe('MODE · DEVICE');
    v(pa).onViewSlide({ target: { value: '1' } });
    expect(z(pa).view).toBe('alle');
    expect(v(pa).showAll).toBeTruthy();
  });
});
