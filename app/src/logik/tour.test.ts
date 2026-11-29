// F12 · Rundgang (Regeln von Willi bestätigt 2026-11-28, nach seinem ersten Durchspielen überarbeitet): Der Rundgang baut
// den ersten Beat — Four-to-the-floor, 120 BPM, A-Moll. Hier läuft er einmal ganz von Hand durch (jeder Schritt über die
// echte Bedienung) und einmal nur mit SKIP („erledige es für mich“); dazu BACK, Minimieren und die Frage am Anfang.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Maschine } from './maschine';
import { einstimmig, spurFxListe } from './musik';
import { werkseinstellung } from './projekt';
import { SETUP_ITEMS, TOUR } from './setup';
import { KAPITEL, SCHRITTE, ZEILE_MAX, imKapitel, istZeigen, tourStandEinsetzen } from './tour';
import { tasten, v } from './bedien-hilfe';

type Z = Record<string, unknown>;
type Pad = { main: string; tour?: boolean; down: () => void; up: () => void };
type Knopf = { label: string; ziel: boolean; tun: () => void };
type Tour = { kopf: string; klein: boolean; zeilen: string[]; knoepfe: Knopf[] } | null;
type Ziel = { teil?: string; stopp?: number; taste?: string };

// Der SEITE-Schieber ist ein Motorfader: Nach einem Funktions- oder Ansichtswechsel fährt er Raste für Raste.
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const fahren = () => { vi.advanceTimersByTime(900); };

let zaehler = 0;
/** Lage des Beats in Steps, wie der Motor sie beim Einspielen meldet. */
const lage = { wert: 0 };
const fluss = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
/** Gerät wie nach dem allerersten Start: leeres FIRST BEAT, die Frage „TOUR“ steht da. */
function geraet() {
  const m: Maschine = new Maschine({
    vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined,
    spurFx: (s: number) => spurFxListe(m.state.tracks[s].sound, s, m.state.tracks[s].chain),
    neueId: () => `p-tour-${++zaehler}`,
    lage: () => Promise.resolve(lage.wert),
    einstimmig: (i: number) => einstimmig(m.state.tracks[i].sound, i), // wie in der App: Bass und Lead ab Werk einstimmig
    werk: () => werkseinstellung(new Maschine({}).state as Z),
  });
  m.tourProjekt();
  m.tourAnbieten();
  return m;
}
const anz = (m: Maschine) => v(m) as unknown as { tour: Tour; tourZiele: Ziel[]; tourHell: Ziel[]; rows: { groups: { cells: { tour?: boolean; soll?: boolean }[] }[] }[] };
const tour = (m: Maschine) => anz(m).tour;
const knopf = (m: Maschine, label: string) => { m.geste(); tour(m)!.knoepfe.find((k) => k.label === label)!.tun(); fahren(); };
const ziele = (m: Maschine) => anz(m).tourZiele.map((z) => z.taste ?? z.teil + (z.stopp === undefined ? '' : ':' + z.stopp));
const pads = (m: Maschine) => v(m).pads as unknown as Pad[];
const zielPads = (m: Maschine) => pads(m).filter((p) => p.tour).map((p) => p.main);
const zellen = (m: Maschine, feld: 'tour' | 'soll') => anz(m).rows[0].groups.flatMap((g) => g.cells).map((c, k) => (c[feld] ? k : -1)).filter((k) => k >= 0);
const pad = (m: Maschine, p: number | string) => { m.geste(); const x = typeof p === 'number' ? pads(m)[p] : pads(m).find((q) => q.main === p)!; x.down(); x.up(); };
const taste = (m: Maschine, name: string) => { m.geste(); const k = tasten(m).find((x: { label: string }) => x.label === name)!; k.down(); k.up(); fahren(); };
const set = (m: Maschine) => { m.geste(); v(m).toggle(); };
const ansicht = (m: Maschine, i: number) => { v(m).onViewSlide({ target: { value: String(i) } }); fahren(); };
const seite = (m: Maschine, i: number) => v(m).onPageSlide({ target: { value: String(i) } });
const rad = (m: Maschine, wert: number) => v(m).onWheel({ target: { value: String(wert) } });
const regler = (m: Maschine, i: number, wert: number) => v(m).encs[i].change({ target: { value: String(wert) } });
const start = (m: Maschine) => { m.geste(); v(m).togglePlay(); };
const rec = (m: Maschine) => { m.geste(); v(m).recTaste(); };
const schritt = (m: Maschine) => m.state.tour!.i;
const zeile = (m: Maschine) => tour(m)!.zeilen[0];
const stepsVon = (m: Maschine, i: number) => m.state.tracks[i].notes.map((n, k) => (n ? k : -1)).filter((k) => k >= 0);
const anhoeren = (m: Maschine) => { expect(ziele(m)).toEqual(['play']); start(m); expect(m.state.playing).toBe(true); start(m); expect(m.state.playing).toBe(false); };
const spurWaehlen = (m: Maschine, i: number) => { if (m.state.padMode !== 'spiel') taste(m, 'PLAY'); expect(ziele(m)).toEqual(['shift']); taste(m, 'SHIFT'); expect(pads(m)[i].tour).toBe(true); pad(m, i); };
/** Schläge wie geführt: Der Rundgang zeigt erst SET (Cursor steht richtig) bzw. Rad und Step, dann SET. */
const gefuehrt = (m: Maschine, steps: number[]) => {
  for (const k of steps) {
    if (m.state.cursor !== k) { expect(ziele(m)).toEqual(['rad']); expect(zellen(m, 'tour')).toEqual([k]); rad(m, k); }
    expect(ziele(m)).toEqual(['set']);
    set(m);
  }
};
const AKKORD_PADS = [0, 5, 2, 6];

describe('F12 · die Schritte', () => {
  it('jede Zeile passt ins Display; jedes Kapitel hat Schritte; MACHEN-Schritte nennen ein Ziel und können sich selbst erledigen', () => {
    for (const s of SCHRITTE) for (const z of s.zeilen) expect(z.length, z).toBeLessThanOrEqual(ZEILE_MAX);
    expect(KAPITEL.every((_k, kap) => SCHRITTE.some((x) => x.kap === kap))).toBe(true);
    expect(KAPITEL).toHaveLength(10);
    expect(imKapitel(0)).toEqual([1, 3]);
    // Wer etwas tun soll, sieht, wo (Ziel) — außer beim freien Einspielen; SKIP kann jeden Schritt erledigen, der einen
    // Stand hinterlässt (▶ zum Anhören hinterlässt keinen).
    const ohneZiel = SCHRITTE.filter((s) => !istZeigen(s) && !s.ziele).map((s) => s.zeilen[0]);
    expect(ohneZiel).toEqual([]);
    const ohneTun = SCHRITTE.filter((s) => !istZeigen(s) && !s.tun).map((s) => s.zeilen[0]);
    expect(ohneTun).toEqual(['TURN THE BIG WHEEL TO THE END OF THE LIST', 'PRESS ▶ (TOP LEFT) TO LISTEN', 'PRESS ▶ (TOP LEFT) TO LISTEN', 'PRESS ▶ (TOP LEFT) TO LISTEN', 'PRESS ▶ (TOP LEFT) TO LISTEN',
      'PRESS ▶ (TOP LEFT)', 'PRESS ▶ (TOP LEFT) TO LISTEN']);
    // Funktionstasten heißen im Text „FUNCTION BUTTON“ (PLAY ist sonst mit ▶ zu verwechseln).
    expect(SCHRITTE.filter((s) => /^PRESS (PLAY|KIT|SOUND|CHORD|EDIT|MUTE|MIX|FX)\b/.test(s.zeilen[0]))).toEqual([]);
    expect(tourStandEinsetzen({ gefragt: true, merk: 99999 }) /* ältere Gerätedatei */).toEqual({ gefragt: true });
    expect(tourStandEinsetzen('x')).toEqual({ gefragt: false });
  });
});

describe('F12 · die Frage beim Start', () => {
  it('START beginnt im leeren FIRST BEAT (C-Dur, 90 BPM, Spur 6); die Frage bleibt, bis START oder DISMISS gedrückt ist', () => {
    const m = geraet();
    expect(m.state).toMatchObject({ tourFrage: true, projName: 'FIRST BEAT', bpm: 90, view: 'alle', root: 0, scale: 1, sel: 5 });
    expect(tour(m)).toMatchObject({ kopf: 'TOUR', zeilen: ['GUIDED TOUR: BUILD YOUR FIRST OWN BEAT', 'NEW TO DEVICES LIKE THIS? START HERE'], knoepfe: [{ label: 'START' }, { label: 'DISMISS' }] });
    // Eine andere Bedienung beendet die Frage nicht, und SET hat seine gewohnte Bedeutung.
    taste(m, 'SOUND'); taste(m, 'PLAY'); m.setState({ cursor: 3 });
    expect([m.state.tourFrage, m.state.tour]).toEqual([true, null]);
    knopf(m, 'START');
    expect([m.state.tourFrage, schritt(m), m.state.toast]).toEqual([false, 0, null]);
    expect(tour(m)).toMatchObject({ kopf: 'PROJECT 1/3', knoepfe: [{ label: 'BACK' }, { label: 'SKIP' }, { label: 'END' }, { label: '–' }] });
    // DISMISS: weg, mit Hinweis; die Frage kommt kein zweites Mal.
    const n = geraet();
    knopf(n, 'DISMISS');
    expect([n.state.tourFrage, n.state.tour, n.state.toast]).toEqual([false, null, { l: 'TOUR LATER', v: 'SETUP › TOUR' }]);
    n.tourAnbieten();
    expect(n.state.tourFrage).toBe(false);
  });

  it('wer die App schon hat: START legt ein neues leeres FIRST BEAT an, statt im offenen Projekt zu beginnen', () => {
    const m = new Maschine({ neueId: () => 'p-neu', werk: () => werkseinstellung(new Maschine({}).state as Z) });
    const alt = m.state.projId;
    m.tourAnbieten();
    knopf(m, 'START');
    expect(m.state).toMatchObject({ projName: 'FIRST BEAT', projId: 'p-neu', bpm: 90, view: 'alle', tour: { i: 0 } });
    expect(m.state.projId).not.toBe(alt);
    expect(m.state.tracks.every((t) => !t.notes.some(Boolean))).toBe(true);
    expect(m.state.toast).toBeNull();
  });
});

describe('F12 · der ganze Rundgang von Hand über die echte Bedienung', () => {
  it('jeder Schritt zeigt, was ich anfassen soll, und geht weiter, sobald es getan ist — bis der Beat steht', async () => {
    const m = geraet();
    const kap = (k: number) => expect(SCHRITTE[schritt(m)].kap, 'Kapitel ' + KAPITEL[k] + ' · ' + zeile(m)).toBe(k);
    knopf(m, 'START');
    // 1 · PROJECT: der VIEW-Schieber ist umrandet, dazu die Stellung PROJECT.
    expect(ziele(m)).toEqual(['ansicht:3']);
    ansicht(m, 3);
    // Umschauen: Das Rad ist umrandet; erst am Ende der Liste leuchtet NEXT, und weiter geht es nur mit NEXT.
    expect([ziele(m), tour(m)!.knoepfe[1]]).toMatchObject([['rad'], { label: 'NEXT', ziel: false }]);
    rad(m, 4);
    expect(tour(m)!.knoepfe[1].ziel).toBe(false);
    rad(m, 9);
    expect([ziele(m), tour(m)!.knoepfe[1].ziel, schritt(m)]).toEqual([[], true, 1]);
    knopf(m, 'NEXT');
    expect(ziele(m)).toEqual(['regler0']);
    regler(m, 0, 125);
    expect(schritt(m)).toBe(2); // genau 120
    regler(m, 0, 120);
    // 2 · DRUMS: Die Auswahl steht auf 06 TOM, das Rad muss wirklich zu 01 KICK.
    kap(1);
    expect([m.state.sel, ziele(m)]).toEqual([5, ['ansicht:1']]);
    ansicht(m, 1);
    expect(ziele(m)).toEqual(['rad']);
    rad(m, 0);
    expect(ziele(m)).toEqual(['set']);
    set(m);
    expect([m.state.view, m.state.sel]).toEqual(['spur', 0]);
    // KIT: ein anderes Kick-Sample wählen. Die Funktionstaste ist umrandet (kein helleres Lämpchen).
    expect([zeile(m), ziele(m)]).toEqual(['PRESS FUNCTION BUTTON KIT', ['KIT']]);
    taste(m, 'KIT');
    expect(zielPads(m)).toEqual(['PICK SAMPLE']);
    pad(m, 'PICK SAMPLE');
    expect(ziele(m)).toEqual(['rad']);
    for (let w = 0; w < 9 && ziele(m)[0] !== 'set'; w++) rad(m, w); // das Rad zählt die Zeile „‹ BACK“ mit
    expect(ziele(m)).toEqual(['set']);
    // Solange das Feld offen ist, zeigt die Liste drei Zeilen: „‹ BACK“, die gewählte und die nächste — das Feld
    // verdeckt keine. ALL zeigt sieben Spuren um die gewählte, verkleinert wieder alle 16.
    expect(v(m).listRows.map((r: { name: string }) => r.name)).toEqual(['‹ BACK', 'Kick · Analog 909', 'Kick Distorted · Analog 909']);
    const ort = { view: m.state.view, overlay: m.state.overlay };
    m.setState({ view: 'alle', overlay: null, sel: 9 });
    expect(v(m).allRows.map((r: { label: string }) => r.label.slice(0, 2))).toEqual(['07', '08', '09', '10', '11', '12', '13']);
    m.setState({ tourKlein: true });
    expect(v(m).allRows).toHaveLength(16);
    m.setState({ tourKlein: false, sel: 0, ...ort });
    set(m);
    expect(m.state.tracks[0].sound).toBe('Kick · Analog 909');
    expect([zeile(m), ziele(m)]).toEqual(['PRESS FUNCTION BUTTON PLAY', ['PLAY']]);
    taste(m, 'PLAY');
    // Kicks, geführt: Die Ziel-Steps leuchten, der nächste blinkt; steht der Cursor dort, blinkt SET.
    expect([zeile(m), zellen(m, 'soll'), zellen(m, 'tour')]).toEqual(['KICK ON STEPS 1, 5, 9 AND 13', [4, 8, 12], [0]]);
    gefuehrt(m, [0, 4, 8]);
    // Ein Schlag daneben geht nicht: SET wirkt nur auf dem blinkenden Step. Der Schatten zeigt, was dran ist, und geht
    // mit der nächsten richtigen Bedienung wieder weg.
    rad(m, 13); set(m);
    expect([stepsVon(m, 0), m.state.tourDunkel]).toEqual([[0, 4, 8], true]);
    const vor = schritt(m);
    rad(m, 12);
    expect([m.state.tourDunkel, ziele(m)]).toEqual([false, ['set']]);
    set(m);
    expect([stepsVon(m, 0), schritt(m)]).toEqual([[0, 4, 8, 12], vor + 1]);
    anhoeren(m);
    // PAGE-Schieber; LENGTH wird nur gezeigt — verstellt, stellt NEXT sie still auf 16 zurück.
    expect(ziele(m)).toEqual(['seite:4']);
    seite(m, 4);
    // LENGTH wird nur gezeigt: Der Regler ist gesperrt (Schatten sofort); NEXT ist erst nach 5 Sekunden umrandet.
    regler(m, 0, 104);
    expect([m.state.tracks[0].len, m.state.tourDunkel, tour(m)!.knoepfe[1]]).toMatchObject([16, true, { label: 'NEXT', ziel: false }]);
    vi.advanceTimersByTime(4999);
    expect(tour(m)!.knoepfe[1].ziel).toBe(false);
    vi.advanceTimersByTime(1);
    expect([tour(m)!.knoepfe[1].ziel, ziele(m)]).toEqual([true, []]); // NEXT ist jetzt das einzige Ziel
    knopf(m, 'NEXT');
    expect(m.state.tracks[0].len).toBe(16);
    expect(ziele(m)).toEqual(['seite:0']);
    seite(m, 0);
    expect(zielPads(m)).toEqual(['CLAP']);
    pad(m, 2);
    expect([m.state.sel, m.state.cursor]).toEqual([2, 0]);
    gefuehrt(m, [4, 12]);
    expect(zielPads(m)).toEqual(['HI-HAT']);
    pad(m, 3);
    gefuehrt(m, [2, 6, 10, 14]);
    anhoeren(m);
    // 3 · KEY AND CHORDS
    kap(2);
    spurWaehlen(m, 9);
    expect([m.state.sel, m.state.padMode, m.state.shift]).toEqual([9, 'spiel', false]);
    taste(m, 'SOUND');
    expect(zielPads(m)).toEqual(['KEYS']);
    pad(m, 2);
    expect(zielPads(m)).toEqual(['E-PIANO']);
    pad(m, 9);
    expect([zeile(m), ziele(m)]).toEqual(['TURN THE WHEEL TO STAGE PIANO', ['rad']]);
    rad(m, 3);
    expect(ziele(m)).toEqual(['set']);
    set(m);
    expect(m.state.tracks[9].sound).toBe('Stage Piano · analog');
    taste(m, 'CHORD');
    expect([zeile(m), ziele(m)]).toEqual(['FLIP THE SHIFT LEVER', ['shift']]);
    taste(m, 'SHIFT');
    // Tonart: Das Projekt beginnt in C-Dur, ich wähle A und MINOR.
    expect([m.state.padMode, zielPads(m)]).toEqual(['tonart', ['A']]);
    pad(m, 9);
    expect(zielPads(m)).toEqual(['MINOR']);
    pad(m, 12);
    expect([m.state.root, m.state.scale]).toEqual([9, 0]);
    taste(m, 'SHIFT');
    expect(AKKORD_PADS.map((i) => pads(m)[i].main)).toEqual(['Am', 'F', 'C', 'G']);
    for (const i of AKKORD_PADS) { expect(zielPads(m)).toEqual([pads(m)[i].main]); pad(m, i); }
    expect([0, 16, 32, 48].map((k) => [m.state.tracks[9].notes[k]?.akk?.c, m.state.tracks[9].notes[k]?.len])).toEqual([[0, 16], [5, 16], [2, 16], [6, 16]]);
    anhoeren(m);
    // 4 · BASS: ein eigener Klang; dieselben Pads schreiben ihre Grundtöne — eine Oktave tiefer als auf dem E-Piano.
    kap(3);
    spurWaehlen(m, 8);
    taste(m, 'SOUND');
    expect(zielPads(m)).toEqual(['BASS']);
    pad(m, 1);
    rad(m, 2); set(m);
    expect(m.state.tracks[8].sound).toBe('Fat Bass · 80s analog synth');
    taste(m, 'CHORD');
    for (const i of AKKORD_PADS) pad(m, i);
    expect([0, 16, 32, 48].map((k) => m.state.tracks[8].notes[k]?.toene)).toEqual([[45], [53], [48], [55]]);
    expect(m.state.tracks[9].notes[0]?.toene[0]).toBe(57);
    // Der House-Bass: FX, dann PUMP (Sidechain) — der Bass duckt sich bei jeder Kick.
    expect([zeile(m), ziele(m)]).toEqual(['PRESS FUNCTION BUTTON FX', ['FX']]);
    taste(m, 'FX');
    expect([zeile(m), zielPads(m)]).toEqual(['TAP THE PAD PUMP', ['PUMP']]);
    pad(m, 'PUMP');
    expect(m.state.tracks[8].chain.map((x: string) => x.toUpperCase())).toEqual(['PUMP']);
    anhoeren(m);
    // 5 · MELODY
    kap(4);
    spurWaehlen(m, 10);
    taste(m, 'SOUND');
    expect(zielPads(m)).toEqual(['LEADS']);
    pad(m, 5);
    rad(m, 6); set(m);
    expect(m.state.tracks[10].sound).toBe('Square Wave Lead · ZynAddSubFX');
    taste(m, 'SHIFT');
    expect(zielPads(m)).toEqual(['DIRT']);
    pad(m, 'DIRT');
    expect(ziele(m)).toEqual(['regler0']);
    // Regler-Tipp: Der erste Dreh sperrt nichts. NEXT ist umrandet, der Regler wirkt weiter, ebenso die anderen drei;
    // weiter geht es erst mit NEXT.
    regler(m, 0, 40);
    expect([zeile(m), ziele(m), tour(m)!.knoepfe[1]]).toMatchObject(['TURN KNOB 1 · DRIVE', [], { label: 'NEXT', ziel: true }]);
    expect(anz(m).tourHell.map((z) => z.teil)).toEqual(['regler0', 'regler1', 'regler2', 'regler3']);
    regler(m, 0, 55); regler(m, 2, 30);
    expect([m.state.tracks[10].form!.drive, zeile(m), m.state.tourDunkel]).toEqual([55, 'TURN KNOB 1 · DRIVE', false]);
    knopf(m, 'NEXT');
    expect([zeile(m), ziele(m)]).toEqual(['TURN KNOB 2 · BITCRUSH', ['regler1']]);
    regler(m, 1, 20); knopf(m, 'NEXT');
    expect(zielPads(m)).toEqual(['FILTER']);
    pad(m, 'FILTER');
    expect(v(m).encs[1].label).toBe('CUTOFF');
    regler(m, 1, 60); knopf(m, 'NEXT');
    taste(m, 'SHIFT'); taste(m, 'PLAY');
    // Vor der Aufnahme ist die Spur vier Takte lang (die Melodie soll über die Akkorde gehen).
    expect([zeile(m), ziele(m), m.state.tracks[10].len]).toEqual(['PRESS REC (NEXT TO ▶)', ['rec'], 64]);
    rec(m);
    expect([zeile(m), ziele(m)]).toEqual(['PRESS ▶ · ONE BAR COUNT-IN', ['play']]);
    m.setState({ playing: true, recStart: 0, g: 0, tStart: 0, recSeite: false });
    // Der Beat läuft: Der Tipp sagt jetzt klar, was dran ist, und alle Pads wirken (und bleiben im Schatten hell).
    expect([zeile(m), tour(m)!.zeilen[1], ziele(m)]).toEqual(['NOW PLAY A MELODY LIVE ON THE PADS', 'IT IS RECORDED · EVERY PAD FITS THE KEY', []]);
    expect(pads(m).every((p) => (p as unknown as { hell?: boolean }).hell)).toBe(true);
    for (let g = 0; g < 16; g++) {
      lage.wert = g; m.tick(g, m.state.tracks.map((t) => g % t.len));
      if (g % 2 === 0) { pad(m, [0, 4, 5, 4, 0, 4, 5, 6][g / 2]); await fluss(); }
    }
    expect(m.state.tracks[10].notes.filter(Boolean).length).toBeGreaterThanOrEqual(4);
    expect(zeile(m)).toBe('PRESS ▶ TO STOP');
    start(m);
    expect(m.state.playing).toBe(false);
    knopf(m, 'NEXT');
    // 6 · EFFECTS: erst ein gewöhnlicher Effekt, dann ein Pedal.
    kap(5);
    expect(m.state.rec).toBe(false); // REC ging mit dem Stopp still aus
    taste(m, 'FX');
    expect(zielPads(m)).toEqual(['MORE SPACE']);
    pad(m, 'MORE SPACE');
    // Der PAGE-Schieber steht schon auf MODE (FX merkt sich die Seite vom Bass her): Der Schritt dazu entfällt.
    expect([m.state.page, ziele(m)]).toEqual(['modus', ['regler0']]);
    regler(m, 0, 60); knopf(m, 'NEXT');
    expect(zielPads(m)).toEqual(['PEDALS ▸']);
    pad(m, 15);
    expect(zielPads(m)).toEqual(['OCTAVE FUZZ']);
    pad(m, 0);
    expect(m.state.tracks[10].chain).toHaveLength(2);
    regler(m, 3, 60); knopf(m, 'NEXT');
    // 7 · AUTOMATION
    kap(6);
    expect(zeile(m)).toBe('PRESS FUNCTION BUTTON PLAY');
    taste(m, 'PLAY');
    if (m.state.page !== 'klang') seite(m, 0);
    rec(m);
    m.setState({ playing: true, recStart: 0, g: 0, tStart: 0, recSeite: false });
    expect(ziele(m)).toEqual(['regler0']);
    for (let g = 0; g < 6; g++) { m.tick(g, m.state.tracks.map((t) => g % t.len)); regler(m, 0, 40 + g); }
    expect(ziele(m)).toEqual(['rec']);
    rec(m); start(m);
    expect([m.state.rec, m.state.playing]).toEqual([false, false]);
    // 8 · MIX AND MASTER: erst ▶, damit sich die Pegelbalken bewegen.
    kap(7);
    taste(m, 'MIX');
    expect(ziele(m)).toEqual(['play']);
    start(m);
    expect(zielPads(m)).toEqual(['SYNTH BASS']);
    pad(m, 8);
    regler(m, 0, 70); knopf(m, 'NEXT');
    taste(m, 'SHIFT');
    expect(zielPads(m)).toEqual(['GLUE']);
    pad(m, 'GLUE');
    expect(m.state.masterFx.map((x) => x.n)).toEqual(['GLUE']);
    start(m);
    // 9 · PARTS AND SONG
    kap(8);
    taste(m, 'SHIFT'); taste(m, 'EDIT');
    expect([0, 14, 1, 15].map((i) => pads(m)[i].main)).toEqual(['COPY', 'NEW', 'PASTE', 'CHAIN']); // Etikett PART darüber
    pad(m, 0); pad(m, 14); pad(m, 1);
    expect([m.state.teile.length, m.state.teil, stepsVon(m, 0)]).toEqual([2, 1, [0, 4, 8, 12]]);
    taste(m, 'MUTE'); pad(m, 0); knopf(m, 'NEXT');
    expect([m.state.teile[1].mute[0], !!m.state.teile[0].mute[0]]).toEqual([true, false]);
    taste(m, 'EDIT'); pad(m, 15);
    expect(m.state.kette).toBe(true);
    start(m);
    expect(ziele(m)).toEqual(['ansicht:2']);
    ansicht(m, 2); start(m);
    // 10 · DONE
    kap(9);
    ansicht(m, 3); knopf(m, 'NEXT');
    expect(schritt(m)).toBe(SCHRITTE.length - 1);
    knopf(m, 'NEXT');
    expect([m.state.tour, m.state.tourStand, m.state.toast]).toEqual([null, { gefragt: true }, { l: 'TOUR FINISHED', v: 'WELL DONE' }]);
    expect([m.state.bpm, stepsVon(m, 2), stepsVon(m, 3)]).toEqual([120, [4, 12], [2, 6, 10, 14]]);
  });
});

describe('F12 · eingerastet: es wirkt nur, was der Tipp verlangt', () => {
  /** Was sich für den Nutzer geändert hätte: Ort und Inhalt. */
  const bild = (m: Maschine) => { const z = m.state; return JSON.stringify([z.view, z.page, z.padMode, z.shift, z.sel, z.cursor, z.overlay, z.playing, z.rec, z.bpm, z.tracks.map((t) => [t.sound, t.len, t.notes.filter(Boolean).length])]); };

  it('der VIEW-Schieber rastet ein, sobald PROJECT erreicht ist; Tasten, SHIFT, PAGE, SET, REC, Rad und Regler ohne Auftrag ändern nichts; ▶ wirkt immer', () => {
    const m = geraet();
    knopf(m, 'START');
    // Tipp 1 verlangt nur den VIEW-Schieber: Alles andere ändert nichts und bringt sofort den Schatten.
    const vorher = bild(m);
    for (const falsch of [() => taste(m, 'SOUND'), () => taste(m, 'SHIFT'), () => seite(m, 3), () => set(m), () => rec(m), () => rad(m, 9), () => regler(m, 0, 70), () => v(m).allRows[2].pick()]) {
      m.setState({ tourDunkel: false });
      falsch();
      expect([bild(m), m.state.tourDunkel, schritt(m)]).toEqual([vorher, true, 0]);
    }
    // ▶ wirkt immer (spontan reinhören), auch wenn der Tipp etwas anderes verlangt; der Tipp bleibt stehen.
    m.setState({ tourDunkel: false });
    start(m);
    expect([m.state.playing, m.state.tourDunkel, schritt(m)]).toEqual([true, false, 0]);
    start(m);
    expect(m.state.playing).toBe(false);
    m.setState({ tourDunkel: true });
    // Der Schieber selbst wirkt (auch über Zwischenstellungen) und nimmt den Schatten weg.
    ansicht(m, 2);
    expect([m.state.view, m.state.tourDunkel, schritt(m)]).toEqual(['song', false, 0]);
    ansicht(m, 3);
    expect([m.state.view, zeile(m)]).toEqual(['projekt', 'TURN THE BIG WHEEL TO THE END OF THE LIST']);
    // Eingerastet: Weiterschieben auf SETUP oder zurück auf TRACK geht nicht mehr; der Tipp bleibt lesbar am Ort.
    ansicht(m, 4); ansicht(m, 0);
    expect([m.state.view, m.state.tourDunkel]).toEqual(['projekt', true]);
    // Das Rad ist dran, SET nicht: Kein Eintrag der Projektliste läuft los (NEW PROJECT, LOAD …).
    rad(m, 4); set(m);
    expect([m.state.projSel, m.state.view, m.state.overlay, m.state.projName]).toEqual([4, 'projekt', null, 'FIRST BEAT']);
  });

  it('Pads klingen in PLAY und CHORD, ändern aber weder Spur noch Noten; in anderen Funktionen sind fremde Pads gesperrt', () => {
    const m = geraet(), toene: number[] = [];
    m.props.spielen = (spur: number) => { toene.push(spur); };
    knopf(m, 'START');
    while (zeile(m) !== 'KICK ON STEPS 1, 5, 9 AND 13') knopf(m, tour(m)!.knoepfe[1].label);
    // PLAY auf der Kick-Spur: Das Pad CLAP würde zur Spur 3 wechseln. Es klingt, die Spur bleibt.
    let vorher = bild(m);
    pad(m, 2);
    expect([bild(m), m.state.tourDunkel]).toEqual([vorher, false]);
    expect(toene.length).toBeGreaterThan(0);
    // Später in CHORD: Ein falsches Akkord-Pad klingt, schreibt aber nichts und lässt den Cursor stehen.
    while (zeile(m) !== 'TAP THE PAD F') knopf(m, tour(m)!.knoepfe[1].label);
    vorher = bild(m);
    const zuvor = toene.length;
    pad(m, 6);
    expect([bild(m), m.state.tracks[9].notes[16], toene.length > zuvor]).toEqual([vorher, null, true]);
    pad(m, 5);
    expect([m.state.tracks[9].notes[16]?.akk?.c, zeile(m)]).toEqual([5, 'TAP THE PAD C']);
    // In FX (kein Spielen): Ein anderes Effekt-Pad als das verlangte tut nichts, der Schatten kommt.
    while (zeile(m) !== 'TAP THE PAD PUMP') knopf(m, tour(m)!.knoepfe[1].label);
    vorher = JSON.stringify(m.state.tracks[8].chain);
    pad(m, 'MORE SPACE');
    expect([JSON.stringify(m.state.tracks[8].chain), m.state.tourDunkel, zeile(m)]).toEqual([vorher, true, 'TAP THE PAD PUMP']);
    pad(m, 'PUMP');
    expect([m.state.tracks[8].chain.length, m.state.tourDunkel]).toEqual([1, false]);
  });

  it('in SHAPE klingen die Pads weiter, während ich am Klang drehe; ein Akkord-Pad hält den laufenden Beat an und schreibt', () => {
    const m = geraet(), toene: number[] = [];
    m.props.spielen = (spur: number) => { toene.push(spur); };
    knopf(m, 'START');
    // CHORD bei laufendem Beat (▶ ist immer frei): Das Ziel-Pad hält an und schreibt den Akkord wie im Stand.
    while (zeile(m) !== 'TAP THE PAD F') knopf(m, tour(m)!.knoepfe[1].label);
    start(m);
    expect([m.state.playing, zeile(m)]).toEqual([true, 'TAP THE PAD F']);
    pad(m, 5);
    expect([m.state.playing, m.state.tracks[9].notes[16]?.akk?.c, zeile(m)]).toEqual([false, 5, 'TAP THE PAD C']);
    // SHAPE › DIRT › DRIVE: Die Pads der vierten Reihe spielen den Klang; ein Abschnitts-Pad wechselt nichts.
    while (zeile(m) !== 'TURN KNOB 1 · DRIVE') knopf(m, tour(m)!.knoepfe[1].label);
    const zuvor = toene.length, abschnitt = m.state.formAb;
    pad(m, 12); pad(m, 0);
    expect([toene.length > zuvor, m.state.formAb, m.state.padMode, zeile(m)]).toEqual([true, abschnitt, 'formen', 'TURN KNOB 1 · DRIVE']);
  });

  it('beim freien Einspielen wirken alle Pads; steht der Beat oder ist REC aus, zeigt der Tipp, womit es weitergeht', () => {
    const m = geraet();
    knopf(m, 'START');
    // SKIP auf „PRESS REC“ und „PRESS ▶“ schaltet REC ein und startet den Beat.
    while (zeile(m) !== 'NOW PLAY A MELODY LIVE ON THE PADS') knopf(m, tour(m)!.knoepfe[1].label);
    expect([m.state.rec, m.state.playing, m.state.cursor, ziele(m)]).toEqual([true, true, 0, []]);
    // Angehalten: ▶ ist das Ziel. Im Stand schreibt ein Pad auf den Cursor-Step.
    start(m);
    expect([m.state.playing, ziele(m)]).toEqual([false, ['play']]);
    const davor = m.state.tracks[10].notes.filter(Boolean).length;
    pad(m, 0);
    expect(m.state.tracks[10].notes.filter(Boolean).length).toBe(davor + 1);
    // REC aus (z. B. am Ende des Teils): REC ist das Ziel und lässt sich wieder einschalten.
    rec(m);
    expect([m.state.rec, ziele(m)]).toEqual([false, ['rec']]);
    rec(m); start(m);
    expect([m.state.rec, m.state.playing, ziele(m)]).toEqual([true, true, []]);
  });

  it('nach 15 Sekunden ohne richtige Bedienung kommt der Schatten; die richtige Bedienung nimmt ihn weg und zählt neu', () => {
    const m = geraet();
    knopf(m, 'START'); // (die Test-Hilfen lassen nach jeder Bedienung 900 ms vergehen)
    vi.advanceTimersByTime(14099);
    expect(tour(m)).toMatchObject({ dunkel: false });
    vi.advanceTimersByTime(1);
    expect(tour(m)).toMatchObject({ dunkel: true });
    ansicht(m, 2); // der verlangte Schieber, noch nicht am Ziel
    expect(m.state.tourDunkel).toBe(false);
    vi.advanceTimersByTime(14000);
    expect(m.state.tourDunkel).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(m.state.tourDunkel).toBe(true);
    // Ein neuer Tipp beginnt ohne Schatten; END räumt Schatten und Zeitgeber ab.
    ansicht(m, 3);
    expect([schritt(m), m.state.tourDunkel]).toEqual([1, false]);
    knopf(m, 'END');
    vi.advanceTimersByTime(60000);
    expect([m.state.tour, m.state.tourDunkel, m.state.tourReif]).toEqual([null, false, false]);
    // Ohne Rundgang ist nichts gesperrt.
    taste(m, 'SOUND');
    expect(m.state.padMode).toBe('sound');
  });

  it('NEXT ist beim Umschauen umrandet, sobald die Liste zu Ende gedreht ist, spätestens nach 10 Sekunden', () => {
    const m = geraet();
    knopf(m, 'START');
    ansicht(m, 3);
    expect(tour(m)!.knoepfe[1]).toMatchObject({ label: 'NEXT', ziel: false });
    vi.advanceTimersByTime(9099);
    expect(tour(m)!.knoepfe[1].ziel).toBe(false);
    vi.advanceTimersByTime(1);
    expect(tour(m)!.knoepfe[1].ziel).toBe(true);
    // Das Rad wirkt weiter, auch wenn NEXT schon umrandet ist.
    rad(m, 9);
    expect(m.state.projSel).toBe(9);
    // Zurück und gleich zu Ende gedreht: NEXT ist sofort umrandet, ohne die 10 Sekunden.
    knopf(m, 'NEXT'); knopf(m, 'BACK');
    expect([zeile(m), tour(m)!.knoepfe[1].ziel]).toEqual(['TURN THE BIG WHEEL TO THE END OF THE LIST', false]);
    rad(m, 9);
    expect(tour(m)!.knoepfe[1].ziel).toBe(true);
  });
});

describe('F12 · SKIP erledigt den Schritt, BACK geht zurück, das Feld lässt sich verkleinern', () => {
  it('nur mit SKIP und NEXT durch den ganzen Rundgang: am Ende steht derselbe Beat wie von Hand', () => {
    const m = geraet();
    knopf(m, 'START');
    let n = 0;
    while (m.state.tour && n++ < 200) knopf(m, tour(m)!.knoepfe[1].label);
    expect(m.state.tour).toBeNull();
    expect(n).toBeLessThan(SCHRITTE.length + 1);
    const t = m.state.tracks;
    expect([m.state.bpm, m.state.root, m.state.scale]).toEqual([120, 9, 0]);
    expect([stepsVon(m, 0), stepsVon(m, 2), stepsVon(m, 3)]).toEqual([[0, 4, 8, 12], [4, 12], [2, 6, 10, 14]]);
    expect([t[0].sound, t[9].sound, t[8].sound, t[10].sound]).toEqual(['Kick · Analog 909', 'Stage Piano · analog', 'Fat Bass · 80s analog synth', 'Square Wave Lead · ZynAddSubFX']);
    expect([0, 16, 32, 48].map((k) => t[9].notes[k]?.akk?.c)).toEqual([0, 5, 2, 6]);
    expect([0, 16, 32, 48].map((k) => t[8].notes[k]?.toene)).toEqual([[45], [53], [48], [55]]);
    expect([t[10].len, t[10].notes.filter(Boolean).length]).toEqual([64, 16]);
    expect([t[10].form?.drive, t[10].form?.crush, t[10].form?.freq]).toEqual([40, 20, 60]);
    expect(t[10].chain.map((x) => x.toUpperCase())).toEqual(['MORE SPACE', 'OCTAVE FUZZ']);
    expect(Object.keys(t[10].tl || {}).length + t[10].notes.filter((x) => x && x.lk && x.lk.f !== undefined).length).toBe(16);
    expect(m.state.masterFx.map((x) => x.n)).toEqual(['GLUE']);
    expect([m.state.teile.length, m.state.teile[1].mute[0], m.state.kette, m.state.playing, m.state.rec]).toEqual([2, true, true, false, false]);
  });

  it('SKIP auf „KICK ON STEPS …“ legt die vier Kicks für mich; BACK spult alles zurück: Tipp, Ort, Inhalt und Transport', () => {
    const m = geraet();
    knopf(m, 'START');
    while (zeile(m) !== 'KICK ON STEPS 1, 5, 9 AND 13') knopf(m, tour(m)!.knoepfe[1].label);
    expect(stepsVon(m, 0)).toEqual([]);
    knopf(m, 'SKIP');
    expect([stepsVon(m, 0), zeile(m)]).toEqual([[0, 4, 8, 12], 'PRESS ▶ (TOP LEFT) TO LISTEN']);
    // ▶ von Hand: Der Beat läuft, der nächste Tipp will ihn anhalten. BACK: Der Beat steht wieder wie beim Tipp davor.
    start(m);
    expect([zeile(m), m.state.playing]).toEqual(['PRESS ▶ AGAIN TO STOP', true]);
    knopf(m, 'BACK');
    expect([zeile(m), m.state.playing, tour(m)!.knoepfe[1].label]).toEqual(['PRESS ▶ (TOP LEFT) TO LISTEN', false, 'SKIP']);
    knopf(m, 'SKIP'); // ▶ anhören: nichts zu erledigen; „stoppen“ ist schon erfüllt und kommt gar nicht
    expect([zeile(m), m.state.page]).toEqual(['MOVE THE PAGE SLIDER (LEFT) TO TRACK', 'klang']);
    seite(m, 4);
    expect(zeile(m)).toBe('KNOB 1 = LENGTH OF THE TRACK');
    // BACK: der vorige Tipp, die SEITE steht wieder auf TONE; der Tipp verhält sich wie beim ersten Mal.
    knopf(m, 'BACK');
    expect([zeile(m), m.state.page, tour(m)!.knoepfe[1]]).toMatchObject(['MOVE THE PAGE SLIDER (LEFT) TO TRACK', 'klang', { label: 'SKIP', ziel: false }]);
    expect(ziele(m)).toEqual(['seite:4']);
    seite(m, 4);
    expect(zeile(m)).toBe('KNOB 1 = LENGTH OF THE TRACK');
    // Drei Tipps zurück: Die Kicks, die in der Zwischenzeit entstanden sind, sind wieder weg.
    knopf(m, 'BACK'); knopf(m, 'BACK'); knopf(m, 'BACK');
    expect([zeile(m), m.state.view, m.state.padMode, stepsVon(m, 0)]).toEqual(['KICK ON STEPS 1, 5, 9 AND 13', 'spur', 'spiel', []]);
    expect(ziele(m)).toEqual(['set']);
    // Noch weiter zurück: auch der geladene Klang und die Funktion stehen wie damals.
    knopf(m, 'BACK'); knopf(m, 'BACK');
    expect([zeile(m), m.state.tracks[0].sound === 'Kick · Analog 909', m.state.overlay]).toEqual(['TURN THE WHEEL TO KICK · ANALOG 909', false, 'samples']);
    knopf(m, 'SKIP'); knopf(m, 'SKIP'); knopf(m, 'SKIP');
    expect([stepsVon(m, 0), m.state.tracks[0].sound, zeile(m)]).toEqual([[0, 4, 8, 12], 'Kick · Analog 909', 'PRESS ▶ (TOP LEFT) TO LISTEN']);
  });

  it('„–“ verkleinert das Feld auf seine Kopfzeile, „+“ öffnet es; der nächste Schritt öffnet es von selbst', () => {
    const m = geraet();
    knopf(m, 'START');
    knopf(m, '–');
    expect(tour(m)).toMatchObject({ klein: true, kopf: 'PROJECT 1/3' });
    expect(tour(m)!.knoepfe[3].label).toBe('+');
    knopf(m, '+');
    expect(tour(m)!.klein).toBe(false);
    knopf(m, '–');
    ansicht(m, 3);
    expect([schritt(m), tour(m)!.klein]).toEqual([1, false]);
  });

  it('END beendet; SETUP › TOUR startet die ganze Tour von vorn, nach einer Nachfrage (keine Kapitel zur Auswahl)', () => {
    const m = geraet();
    knopf(m, 'START');
    knopf(m, 'SKIP'); knopf(m, 'NEXT'); knopf(m, 'SKIP'); // bis DRUMS
    expect(tour(m)!.kopf).toBe('DRUMS 1/' + SCHRITTE.filter((x) => x.kap === 1).length);
    knopf(m, 'END');
    expect([m.state.tour, m.state.tourStand, m.state.toast]).toEqual([null, { gefragt: true }, { l: 'TOUR ENDED', v: 'SETUP › TOUR' }]);
    expect(SETUP_ITEMS[TOUR]).toEqual({ n: 'TOUR', v: ['START'], d: 0 });
    // SET auf TOUR: keine Liste, erst die Nachfrage (der Rundgang legt ein neues Projekt an), dann beginnt er vorn.
    const id = m.state.projId;
    ansicht(m, 4);
    rad(m, TOUR); set(m);
    expect([m.state.overlay, m.state.tourNeu, m.state.projId, m.state.tour, m.state.toast]).toEqual([null, true, id, null, { l: 'TOUR STARTS A NEW PROJECT', v: 'PRESS SET AGAIN' }]);
    // Eine andere Zeile wählen nimmt die Nachfrage zurück.
    rad(m, TOUR - 1);
    expect(m.state.tourNeu).toBe(false);
    rad(m, TOUR); set(m); set(m);
    expect([m.state.projId === id, m.state.projName, schritt(m), m.state.view, tour(m)!.kopf]).toEqual([false, 'FIRST BEAT', 0, 'alle', 'PROJECT 1/3']);
  });

  it('im Rundgang und bei der Frage erscheint kein Bewertungsdialog (W2)', () => {
    const m = geraet();
    expect(m.bewertungRuhig()).toBe(false);
    knopf(m, 'START');
    expect(m.bewertungRuhig()).toBe(false);
    knopf(m, 'END');
    expect(m.bewertungRuhig()).toBe(true);
  });
});
