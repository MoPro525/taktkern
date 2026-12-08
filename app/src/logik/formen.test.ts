// Bedienung · SHAPE (FORMEN): anspielen, an den Motor, Bilder im Display, Reihe 3 und 4.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, FORM_GRUND, formEinsetzen, kornSek, tonZeitSek, kategorieVon, klangWahl } from './musik';
import { FELDER } from './projekt';
import { PAD } from '../design';
import { befehle, drehen, fertig, neu, taste, v, z, kitOeffnen } from './bedien-hilfe';

describe('Lauf 10, T6 · FORMEN anspielen (B19)', () => {
  const mit = () => {
    const f = { gespielt: [] as unknown[][], losgelassen: [] as unknown[][] };
    const m = new Maschine({ spielen: (...a: unknown[]) => f.gespielt.push(a), loslassen: (...a: unknown[]) => f.losgelassen.push(a) });
    m.setState({ padMode: 'formen', shift: true, page: 'modus' });
    return { m, f };
  };

  it('Melodie: Reihe 4 = Grundton, Terz, Quinte, Oktave der Tonart (Lauf 13, A2); Tipp spielt die gewählte Spur, Loslassen beendet', () => {
    const { m, f } = mit();
    const pads = v(m).pads;
    expect(pads.slice(0, 8).map((p: { main: string }) => p.main)).toEqual(['SAMPLE', 'ENVELOPE', 'FILTER', 'LFO', 'DIRT', 'VOICE', 'INIT', 'SAVE']);
    // Lauf 13 (A1): Reihe 3 = vier neue Abschnitte.
    expect(pads.slice(8, 12).map((p: { main: string }) => p.main)).toEqual(['GRANULAR', 'PITCH', 'LOOP', 'RANDOM']);
    // A-Moll: A2 C3 E3 A3.
    expect(pads.slice(12).map((p: { main: string; sub: string }) => p.main + p.sub)).toEqual(['A2', 'C3', 'E3', 'A3']);
    expect(pads.slice(12).map((p: { tag: string }) => p.tag)).toEqual(['ROOT', '3RD', '5TH', 'OCTAVE']);
    pads[12].down();
    expect(f.gespielt).toEqual([[8, 45, 0, 0, undefined]]);
    pads[12].up();
    expect(f.losgelassen).toEqual([[8, 45, 0]]);
    // Andere Tonart: andere Töne — F#-Dorisch F# A C# F#, C-Dur C E G C, A-Penta (Moll-Pentatonik) A C E A.
    m.setState({ root: 6, scale: 2 });
    expect(v(m).pads.slice(12).map((p: { main: string }) => p.main)).toEqual(['F#', 'A', 'C#', 'F#']);
    m.setState({ root: 0, scale: 1 });
    expect(v(m).pads.slice(12).map((p: { main: string; sub: string }) => p.main + p.sub)).toEqual(['C3', 'E3', 'G3', 'C4']);
    m.setState({ root: 9, scale: 3 });
    expect(v(m).pads.slice(12).map((p: { main: string; sub: string }) => p.main + p.sub)).toEqual(['A2', 'C3', 'E3', 'A3']);
  });

  it('nur anhören: gestoppt wird nichts gesetzt, laufend mit REC nichts aufgenommen; der Tipp beendet die GRUNDSTELLUNG-Nachfrage', () => {
    const { m } = mit();
    const vorher = m.state.tracks[8].notes;
    v(m).pads[13].down(); v(m).pads[13].up();
    expect(m.state.tracks[8].notes).toBe(vorher);
    m.setState({ playing: true, rec: true, recStart: 0 });
    v(m).pads[14].down(); v(m).pads[14].up();
    expect(m.state.tracks[8].notes).toBe(vorher);
    m.setState({ playing: false, rec: false });
    v(m).pads.find((p: { main: string }) => p.main === 'INIT')!.down();
    expect(m.state.formFrage).toBe(true);
    v(m).pads[12].down();
    expect(m.state.formFrage).toBe(false);
  });

  it('Schlag: Reihe 4 = derselbe Schlag in 4 Lautstärken (Lauf 13, A2; Vorbild MPC 16 Levels); ohne Klang bleibt sie dunkel', () => {
    const { m, f } = mit();
    m.setState({ sel: 1 });
    const pads = v(m).pads;
    expect(pads.slice(8, 12).map((p: { main: string }) => p.main)).toEqual(['GRANULAR', 'PITCH', 'LOOP', 'RANDOM']);
    expect(pads.slice(12).map((p: { main: string }) => p.main)).toEqual(['32', '64', '95', '127']);
    pads[15].down();
    expect(f.gespielt).toEqual([[1, 57, 0, 0, 127]]);
    pads[15].up();
    expect(f.losgelassen).toEqual([[1, 57, 0]]);
    expect(m.state.tracks[1].notes.filter(Boolean).length).toBe(2); // nichts gesetzt
    m.setState({ sel: 13 });
    expect(v(m).pads.slice(12).every((p: { bg: string; main: string }) => p.bg === PAD.dunkel && p.main === '')).toBe(true);
  });

  it('jede FORMEN-Änderung ist beim nächsten Anspielen hörbar: der Regler schickt die FORMEN der Spur, der Tipp danach spielt auf ihr', () => {
    const { m, f } = mit();
    m.setState({ formAb: 2 });
    const b = befehle(m, () => drehen(m, 'CUTOFF', 30));
    expect(b).toEqual([expect.objectContaining({ art: 'form', spur: 8, frequenz: 0.3 })]);
    v(m).pads[12].down();
    expect(f.gespielt.at(-1)).toEqual([8, 45, 0, 0, undefined]);
  });

  it('Moduswechsel mit gehaltenem Anspiel-Pad lässt den Ton los; das spätere Loslassen auf einem fremden Pad tut nichts (FEHLER 72/77)', () => {
    const { m, f } = mit();
    const p = v(m).pads[15];
    p.down();
    taste(m, 'SHIFT'); // FORMEN → SOUND
    expect(f.losgelassen).toEqual([[8, 57, 0]]); // Lauf 13: Oktave A3
    p.up();
    expect(f.losgelassen.length).toBe(1);
  });
});

describe('Lauf 8, T7 / Lauf 9, T11 · FORMEN an den Motor (vorher Kit-Editor)', () => {
  const formSetzen = (m: Maschine, s: number, x: Record<string, number>) => m.updTrack(s, (t) => { t.form = { ...t.form, ...x }; });
  it('Grundstellung schickt den neutralen FORMEN-Befehl; eine Änderung genau einen Befehl, Werte umgerechnet wie im Motor', () => {
    const { m } = neu();
    const form = befehleAus(null, z(m)).filter((x) => x.art === 'form');
    expect(form).toHaveLength(32); // T1: je Teil
    const neutral = { art: 'form', teil: 0, spur: 0, start: 0, laenge: 1, attack: 0, sustain: 0, filter: 0, frequenz: 1, resonanz: 0, filterHuelle: 0,
      lfoZiel: 0, lfoTempo: 2, lfoTiefe: 0, lfoForm: 0, drive: 0, bitcrush: 0, stimmen: 0, glide: 0, unison: 1, choke: 0,
      // Lauf 13 (B35): Reihe 3 neutral — DICHTE 0, START 0, WIE KLANG, kein Zufall (Größe, Zeit, Kurve wirken dann nicht).
      kornPos: 0, kornGroesse: kornSek(40), kornDichte: 0, kornStreuung: 0, tonStart: 0, tonZeit: tonZeitSek(30), tonKurve: 0.5,
      schleife: 0, schleifeStart: 0, schleifeLaenge: 1, schleifeBlende: 0, zufallTon: 0, zufallLautst: 0, zufallStart: 0, zufallFilter: 0 };
    expect(form[0]).toEqual(neutral);
    const b = befehle(m, () => formSetzen(m, 3, { drive: 50, att: 100, laenge: 25, choke: 1, rel: 50, typ: 2, freq: 50, glide: 100, unison: 3, mono: 1 }));
    expect(b).toEqual([{ ...neutral, spur: 3, laenge: 0.25, attack: 0.5, drive: 0.5, choke: 1, release: 0.2, filter: 2, frequenz: 0.5, glide: 0.5, unison: 3, stimmen: 1 }]);
  });

  it('RÜCKWÄRTS lädt den Klang umgedreht nach — Kit-Teile wie Melodie-Klänge (Lauf 9, T11: SAMPLE gilt für alle)', () => {
    const { m } = neu();
    const alt = z(m);
    formSetzen(m, 1, { rev: 1 });
    expect(klangWahl(alt, z(m))).toEqual([{ teil: 0, spur: 1, kennung: 'fischer-tr808-kit/r808-snare#rueckwaerts' }]);
    const alt2 = z(m);
    formSetzen(m, 8, { rev: 1 });
    expect(klangWahl(alt2, z(m))).toEqual([{ teil: 0, spur: 8, kennung: 'ms-sh2-acid-bass#rueckwaerts' }]);
  });
});

describe('Lauf 8, T8 · Kit-Editor: Wellenform im Display (B12)', () => {
  it('SHAPE · SAMPLE zeigt die Wellenform mit Start-/Endmarke und Hüllkurve; sonst die Steps', () => {
    const angefragt: number[] = [];
    const m: Maschine = new Maschine({ welle: (s: number) => { angefragt.push(s); return { punkte: Array.from({ length: 48 }, (_, i) => 1 - i / 48), sekunden: 0.5 }; } });
    m.setState({ sel: 1 });
    expect(v(m).showSeq).toBe(true);
    taste(m, 'SHIFT');
    taste(m, 'SOUND'); // FORMEN, Abschnitt SAMPLE
    type W = { showWelle: boolean; showSeq: boolean; welle: { start: string; ende: string; huelle: string; balken: { an: boolean }[] } };
    let w = v(m) as unknown as W;
    expect(w.showWelle).toBe(true);
    expect(w.showSeq).toBe(false);
    expect(angefragt).toContain(1);
    expect(w.welle.balken).toHaveLength(48);
    expect([w.welle.start, w.welle.ende]).toEqual(['0.00', '100.00']);
    expect(w.welle.balken.every((b: { an: boolean }) => b.an)).toBe(true);
    m.updTrack(1, (t) => { t.form = { ...t.form, start: 25, laenge: 50, att: 100 }; });
    w = v(m) as unknown as W;
    expect([w.welle.start, w.welle.ende]).toEqual(['25.00', '75.00']);
    expect(w.welle.balken.filter((b: { an: boolean }) => b.an).length).toBe(24);
    // Hüllkurve beginnt bei ATTACK unten (y = 39) und erreicht oben (y = 3) nach 0,5 s = ganzer Klang
    const punkte = w.welle.huelle.split(' ').map((p: string) => p.split(',').map(Number));
    expect(punkte[0]).toEqual([25, 39]);
    expect(punkte.at(-1)![1]).toBeGreaterThan(3);
    // Ohne Motor (Browser): nur Marken und Hüllkurve, keine Balken
    const ohne: Maschine = new Maschine({});
    ohne.setState({ sel: 1, padMode: 'formen', shift: true });
    expect((v(ohne) as unknown as W).welle.balken).toEqual([]);
    // Lauf 9, T11: FORMEN gilt auch für Melodie-Spuren (Bild auch dort); HÜLLKURVE, FILTER, BEWEGUNG haben eigene Bilder.
    // Lauf 12 (B38): DRECK und STIMME auch — das Display springt in keinem Abschnitt mehr zu den Steps.
    ohne.setState({ sel: 8 });
    expect(v(ohne).showWelle).toBe(true);
    for (const [ab, bild] of [[1, 'ENVELOPE'], [2, 'FILTER'], [3, 'LFO'], [4, 'DIRT'], [5, 'VOICE']] as const) {
      ohne.setState({ formAb: ab });
      expect(v(ohne).showWelle).toBe(true);
      expect(v(ohne).showSeq).toBe(false);
      expect((v(ohne) as unknown as { welle: { bild: string; huelle: string } }).welle).toMatchObject({ bild });
      expect((v(ohne) as unknown as { welle: { huelle: string } }).welle.huelle.split(' ').every((p) => p.split(',').map(Number).every(Number.isFinite))).toBe(true);
    }
  });
});

describe('Lauf 12, T3 (B38) · FORMEN-Bilder DRECK und STIMME', () => {
  type Welle = { bild: string; huelle: string; linien?: { p: string; schwach: boolean }[]; punkte?: { x: number; y: number }[] };
  const welle = (m: Maschine) => (v(m) as unknown as { welle: Welle }).welle;
  const ys = (pkte: string) => pkte.split(' ').map((p) => Number(p.split(',')[1]));
  const formen = (sel: number, ab: number, form: Record<string, number>) => {
    const m = new Maschine({});
    m.setState({ sel, padMode: 'formen', shift: true, formAb: ab });
    m.updTrack(sel, (t) => { t.form = { ...FORM_GRUND, ...form }; });
    return m;
  };
  it('DRECK: ohne Drive/Crush eine glatte Schwingung; DRIVE flacht oben und unten runder ab; BITCRUSH macht eine Treppe', () => {
    const glatt = ys(welle(formen(8, 4, {})).huelle);
    const roh = ys(welle(formen(8, 4, {})).linien![0].p);
    expect(glatt).toEqual(roh); // ohne DRECK = die Vorlage
    // DRIVE: gleich hohe Spitzen, aber mehr Punkte nahe der Spitze (abgeflacht wie eine tanh-Kennlinie)
    const nahSpitze = (y: number[]) => y.filter((x) => x < 20 - 17 * 0.92 * 0.9).length;
    const gefahren = ys(welle(formen(8, 4, { drive: 100 })).huelle);
    expect(Math.min(...gefahren)).toBeCloseTo(Math.min(...glatt), 1);
    expect(nahSpitze(gefahren)).toBeGreaterThan(2 * nahSpitze(glatt));
    // BITCRUSH: wenige Höhen (Stufen) statt vieler; bei mehr BITCRUSH weniger Stufen
    const stufen = (crush: number) => new Set(ys(welle(formen(8, 4, { crush })).huelle).map((y) => y.toFixed(2))).size;
    expect(stufen(0)).toBeGreaterThanOrEqual(30); // glatte Schwingung: jede Höhe nur symmetrisch doppelt
    expect(stufen(50)).toBeLessThanOrEqual(15);
    expect(stufen(100)).toBeLessThan(stufen(50));
  });
  it('STIMME: MONO ein Punkt, POLY mehrere; UNISON fächert; GLIDE gleitet langsamer bei mehr Glide; CHOKE schneidet ab', () => {
    expect(welle(formen(8, 5, { mono: 1 })).punkte).toHaveLength(1);
    expect(welle(formen(8, 5, { mono: 2 })).punkte!.length).toBeGreaterThan(1);
    // UNISON: so viele Schwingungen wie Stimmen, am rechten Rand weiter auseinander bei mehr Stimmen
    const facher = (unison: number) => { const l = welle(formen(8, 5, { unison })).linien!; const ende = l.map((x) => ys(x.p).at(-1)!); return { n: l.length, breite: Math.max(...ende) - Math.min(...ende) }; };
    expect(facher(1)).toEqual({ n: 1, breite: 0 });
    expect(facher(2).n).toBe(2);
    expect(facher(4).breite).toBeGreaterThan(facher(2).breite);
    // GLIDE (einstimmig): von einem Ton zum nächsten; mehr Glide = längere Strecke bis zum neuen Ton
    const bisOben = (glide: number) => { const p = welle(formen(8, 5, { mono: 1, glide })).huelle.split(' ').map((q) => q.split(',').map(Number)); return p.find((q) => q[1] <= 24.01)![0]; };
    expect(bisOben(0)).toBe(46); // ohne Glide springt der Ton
    expect(bisOben(100)).toBeGreaterThan(bisOben(20));
    expect(bisOben(20)).toBeGreaterThan(46);
    // CHOKE (Drum-Spur 1): ohne Gruppe klingt der erste Schlag unter dem zweiten weiter, mit Gruppe endet er bei x = 56
    const letztesX = (choke: number) => Math.max(...welle(formen(0, 5, { choke })).huelle.split(' ').map((q) => Number(q.split(',')[0])));
    expect(letztesX(0)).toBe(100);
    expect(letztesX(1)).toBe(56);
    expect(welle(formen(0, 5, {})).punkte).toHaveLength(1); // Drums: einstimmig
  });
});

describe('Lauf 9, T11 · FORMEN bedienen', () => {
  const formen = (m: Maschine) => { m.setState({ padMode: 'formen', shift: true, page: 'modus' }); };
  const labels = (m: Maschine) => v(m).encs.map((e: { label: string }) => e.label).join(',');
  const werte = (m: Maschine) => v(m).encs.map((e: { val: string }) => e.val).join(',');
  const pad = (m: Maschine, name: string) => v(m).pads.find((p: { main: string }) => p.main === name)!.down();
  const ALPH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
  const nameEingeben = (m: Maschine, name: string) => {
    for (const [i, ch] of [...name].entries()) { if (i) v(m).next(); v(m).onWheel({ target: { value: String(ALPH.indexOf(ch)) } }); }
    fertig(m);
  };

  it('Pads = sechs Abschnitte + GRUNDSTELLUNG + SPEICHERN; ein Abschnitt legt seine vier Werte auf MODUS; Drum/Melodie zeigen „—“, wo es nicht gilt', () => {
    const f = neu();
    const { m } = f;
    formen(m);
    expect(v(m).pads.slice(0, 8).map((p: { main: string }) => p.main)).toEqual(['SAMPLE', 'ENVELOPE', 'FILTER', 'LFO', 'DIRT', 'VOICE', 'INIT', 'SAVE']);
    const erwartet: [number, string, string][] = [
      [0, 'START,LENGTH,TUNE,REVERSE', '0%,100%,0,OFF'],
      [1, 'ATTACK,DECAY,SUSTAIN,RELEASE', '0 MS,NATURAL,—,NATURAL' /* B13: SUSTAIN wirkt erst mit DECAY unter NATURAL */],
      [2, 'TYPE,CUTOFF,RESONANCE,ENV AMT', 'LOWPASS,20.0 KHZ,0%,0%'],
      [3, 'TARGET,RATE,DEPTH,WAVE', 'PITCH,1 BAR,OFF,SINE'],
      [4, 'DRIVE,BITCRUSH,—,—', 'OFF,OFF,—,—'],
      [5, 'MONO/POLY,GLIDE,UNISON,CHOKE', 'SOUND,—,OFF,—'],
    ];
    for (const [i, l, w] of erwartet) {
      v(m).pads[i].down();
      expect(v(m).pads[i].bg).toBe(PAD.orange);
      expect(v(m).pageName).toBe('MODE · SHAPE · ' + v(m).pads[i].main);
      expect(labels(m)).toBe(l);
      expect(werte(m)).toBe(w);
    }
    // GLIDE gilt nur einstimmig: MONO an → GLIDE einstellbar.
    m.updTrack(8, (t) => { t.form = { ...t.form, mono: 1 }; });
    expect(werte(m)).toBe('MONO,OFF,OFF,—');
    // Drum-Spur: CHOKE gilt, MONO/POLY und GLIDE nicht.
    m.setState({ sel: 1, formAb: 5 });
    expect(werte(m)).toBe('—,—,OFF,OFF');
    m.setState({ formAb: 0 });
    expect(werte(m)).toBe('0%,100%,0,OFF');
  });

  it('Regler setzen die FORMEN der Spur und gehen genau einmal an den Motor; DECAY ist der KLANG-DECAY (eine Quelle)', () => {
    const { m } = neu();
    formen(m);
    m.setState({ formAb: 2 });
    const b = befehle(m, () => drehen(m, 'RESONANCE', 60));
    expect(m.state.tracks[8].form!.reso).toBe(60);
    expect(b).toEqual([expect.objectContaining({ art: 'form', spur: 8, resonanz: 0.6 })]);
    drehen(m, 'CUTOFF', 50);
    expect(v(m).encs[1].val).toBe('632 HZ');
    m.setState({ formAb: 1 });
    const d = befehle(m, () => drehen(m, 'DECAY', 30));
    expect(m.state.tracks[8].knobs.DECAY).toBe(30);
    expect(d).toContainEqual(expect.objectContaining({ art: 'klangformung', spur: 8, decay: 30 }));
    drehen(m, 'RELEASE', 50);
    expect(v(m).encs[3].val).toBe('200 MS');
    m.setState({ padMode: 'spiel', page: 'klang' });
    expect(v(m).encs.map((e: { label: string; val: string }) => e.label + '=' + e.val)).toEqual(['DJ FILTER=50', 'DECAY=30', 'SWING=0%', 'REVERB=0']);
  });

  it('GRUNDSTELLUNG fragt nach und setzt FORMEN und DECAY zurück; Rückgängig holt sie wieder', () => {
    const { m } = neu();
    formen(m);
    m.updTrack(8, (t) => { t.form = { ...t.form, reso: 80, unison: 3 }; t.knobs = { ...t.knobs, DECAY: 20 }; });
    m.geste();
    pad(m, 'INIT');
    expect(m.state.toast).toEqual({ l: 'INIT?', v: 'TAP AGAIN' });
    expect(m.state.tracks[8].form!.reso).toBe(80);
    pad(m, 'INIT');
    expect(m.state.tracks[8].form).toEqual(FORM_GRUND);
    expect(m.state.tracks[8].knobs.DECAY).toBe(100);
    m.geste(); m.setState({ shift: true }); v(m).toggle();
    expect(m.state.tracks[8].form!.reso).toBe(80);
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'INIT' });
    // Ein anderer Abschnitt bricht die Nachfrage ab.
    pad(m, 'INIT');
    pad(m, 'FILTER');
    pad(m, 'INIT');
    expect(m.state.tracks[8].form!.reso).toBe(80);
  });

  it('SPEICHERN: Name per Rad, der Klang landet unter SOUND → EIGENE seiner Kategorie; SET lädt Klang, FORMEN, DECAY; gleicher Name ersetzt nach Nachfrage', () => {
    const { m } = neu();
    formen(m);
    m.updTrack(8, (t) => { t.form = { ...t.form, typ: 1, freq: 40 }; t.knobs = { ...t.knobs, DECAY: 45 }; });
    const klang = m.state.tracks[8].sound;
    pad(m, 'SAVE');
    expect(m.state.overlay).toBe('name');
    expect(v(m).ctxLeft).toBe('SAVE SOUND · NAME');
    nameEingeben(m, 'WUMMS');
    expect(m.state.eigene).toEqual([{ name: 'WUMMS', sound: klang, form: { ...FORM_GRUND, typ: 1, freq: 40 }, decay: 45 }]);
    // Lauf 10 (B20): Die Meldung nennt den Ort — Kategorie des Klangs · EIGENE.
    expect(m.state.toast).toEqual({ l: `${kategorieVon(klang)} · USER`, v: 'WUMMS' });
    expect(kategorieVon(klang)).toBe('BASS');
    // Auf einer anderen Spur laden: SOUND, Kategorie des Klangs, Ordner EIGENE.
    m.setState({ sel: 10, padMode: 'sound', shift: false });
    const cat = v(m).pads.findIndex((p: { main: string }) => p.main === kategorieVon(klang));
    v(m).pads[cat].down();
    const ord = v(m).pads.find((p: { main: string; tag: string }) => p.tag === 'FOLDER' && p.main === 'USER')!;
    ord.down();
    expect(v(m).listRows.map((r: { name: string }) => r.name)).toEqual(['WUMMS']);
    v(m).toggle();
    expect(m.state.tracks[10]).toMatchObject({ sound: klang, form: { typ: 1, freq: 40 }, knobs: { DECAY: 45 } });
    expect(v(m).listRows[0]).toMatchObject({ mark: '●' });
    // Gleicher Name: erst nach dem zweiten FERTIG ersetzt.
    m.setState({ padMode: 'formen', sel: 8 });
    m.updTrack(8, (t) => { t.form = { ...t.form, freq: 70 }; });
    pad(m, 'SAVE');
    nameEingeben(m, 'WUMMS');
    expect(m.state.toast).toEqual({ l: 'REPLACE WUMMS?', v: 'PRESS DONE AGAIN' });
    expect((m.state.eigene[0] as unknown as { form: { freq: number } }).form.freq).toBe(40);
    fertig(m);
    expect(m.state.eigene).toHaveLength(1);
    expect((m.state.eigene[0] as unknown as { form: { freq: number } }).form.freq).toBe(70);
  });

  it('Eigene Klänge sind Geräte-Einstellung; unlesbare Einträge fallen weg', async () => {
    const { GERAET_FELDER, eigeneEinsetzen } = await import('./projekt');
    expect(GERAET_FELDER).toContain('eigene');
    expect(FELDER).not.toContain('eigene');
    expect(eigeneEinsetzen([{ name: 'A', sound: 'x', form: { reso: 500 }, decay: -4 }, { name: 'B' }, null, { name: 'C', sound: '' }])).toEqual([
      { name: 'A', sound: 'x', form: { ...FORM_GRUND, reso: 100 }, decay: 0 },
    ]);
    expect(eigeneEinsetzen('quatsch')).toEqual([]);
  });

  it('KIT: ein Slot wählt die Drum-Spur, FORMEN formt sie; die KIT-Reglerseiten aus Lauf 8 sind weg', () => {
    const { m } = neu();
    kitOeffnen(m); // KIT
    v(m).pads[3].down(); // Spur 4 (Hi-Hat zu)
    expect(m.state.sel).toBe(3);
    m.setState({ page: 'modus' });
    expect(v(m).pageName).toBe('MODE · PROJECT'); // F15: ohne eigene MODE-Seite stehen dort die Projekt-Regler
    m.setState({ page: 'klang' });
    expect(labels(m)).toBe('DJ FILTER,DECAY,SWING,REVERB');
    taste(m, 'SOUND'); // SHIFT ist von KIT (SHIFT + STEP, seit 1.2.0) noch an: SOUND wird FORMEN
    expect(m.state.padMode).toBe('formen');
    m.setState({ page: 'modus', formAb: 5 });
    drehen(m, 'CHOKE', 1);
    expect(m.state.tracks[3].form!.choke).toBe(1);
    expect(v(m).trackLabel).toBe('04 HI-HAT');
  });
});

describe('Lauf 13, T3 (Regeln A1, A2, A7): FORMEN Reihe 3 und 4', () => {
  const formen = (sel = 8) => {
    const { m } = neu();
    m.setState({ sel, padMode: 'formen', shift: true, page: 'modus' });
    return m;
  };
  const ab = (m: Maschine, name: string) => v(m).pads.find((p: { main: string }) => p.main === name)!.down();
  const labels = (m: Maschine) => v(m).encs.map((e: { label: string }) => e.label);

  it('Tippen auf einen Abschnitt der Reihe 3 legt seine vier Werte auf die MODUS-Regler', () => {
    const m = formen();
    ab(m, 'GRANULAR');
    expect(m.state.formAb).toBe(6);
    expect(v(m).pageName).toBe('MODE · SHAPE · GRANULAR');
    expect(labels(m)).toEqual(['POSITION', 'SIZE', 'DENSITY', 'SPREAD']); // KORNGRÖSSE gekürzt (passt sonst nicht)
    expect(v(m).encs.map((e: { val: string }) => e.val)).toEqual(['0%', '36 MS', 'OFF', 'OFF']);
    ab(m, 'PITCH');
    expect(labels(m)).toEqual(['START', 'TIME', 'CURVE', '—']);
    expect(v(m).encs[0].min).toBe(-24);
    expect(v(m).encs[0].max).toBe(24);
    ab(m, 'LOOP');
    expect(labels(m)).toEqual(['MODE', 'START', 'LENGTH', 'X-FADE']);
    expect(v(m).encs[0].val).toBe('AUTO'); // „WIE KLANG“, im Wertefeld gekürzt
    ab(m, 'RANDOM');
    expect(labels(m)).toEqual(['PITCH', 'LEVEL', 'START', 'FILTER']);
  });

  it('ein Regler schickt genau einen FORMEN-Befehl mit dem umgerechneten Wert', () => {
    const m = formen();
    ab(m, 'GRANULAR');
    let b = befehle(m, () => drehen(m, 'DENSITY', 1));
    expect(b).toEqual([expect.objectContaining({ art: 'form', spur: 8, kornDichte: 4 })]);
    b = befehle(m, () => drehen(m, 'DENSITY', 100));
    expect(b).toEqual([expect.objectContaining({ kornDichte: 100 })]);
    ab(m, 'PITCH');
    b = befehle(m, () => drehen(m, 'START', -24));
    expect(b).toEqual([expect.objectContaining({ tonStart: -24 })]);
    expect(v(m).encs[0].val).toBe('-24 HT');
    ab(m, 'LOOP');
    b = befehle(m, () => drehen(m, 'MODE', 2));
    expect(b).toEqual([expect.objectContaining({ schleife: 2 })]);
    expect(v(m).encs[0].val).toBe('OFF');
    ab(m, 'RANDOM');
    b = befehle(m, () => drehen(m, 'FILTER', 1));
    expect(b).toEqual([expect.objectContaining({ zufallFilter: 0.01 })]);
  });

  it('GRUNDSTELLUNG setzt auch Reihe 3 zurück', () => {
    const m = formen();
    m.updTrack(8, (t) => { t.form = { ...t.form, gdichte: 50, pstart: 12, sart: 1, zton: 30 }; });
    ab(m, 'INIT');
    ab(m, 'INIT');
    expect(m.state.tracks[8].form).toEqual(FORM_GRUND);
    expect(FORM_GRUND).toMatchObject({ gdichte: 0, pstart: 0, sart: 0, zton: 0, zlaut: 0, zstart: 0, zfilter: 0 });
  });

  it('SPEICHERN (eigener Klang) und KIT SPEICHERN nehmen Reihe 3 mit', () => {
    const m = formen(1);
    const reihe3 = { gpos: 40, ggroesse: 70, gdichte: 55, gstreu: 20, pstart: -7, pzeit: 60, pkurve: 90, sart: 1, sstart: 10, slaenge: 30, sblende: 50, zton: 5, zlaut: 15, zstart: 25, zfilter: 35 };
    m.updTrack(1, (t) => { t.form = { ...t.form, ...reihe3 }; });
    ab(m, 'SAVE');
    fertig(m);
    expect((z(m) as unknown as { eigene: { form: object }[] }).eigene.at(-1)?.form).toMatchObject(reihe3);
    m.setState({ padMode: 'kit', shift: true, overlay: null });
    v(m).pads.find((p: { main: string }) => p.main === 'SAVE KIT')!.down();
    fertig(m);
    expect((z(m) as unknown as { kits: { slots: { form: object }[] }[] }).kits.at(-1)?.slots[1].form).toMatchObject(reihe3);
  });

  it('gespeicherte Stände ohne die neuen Felder laden mit Grundstellung; Fremdwerte werden begrenzt', () => {
    const alt = { ...FORM_GRUND } as Record<string, number>;
    for (const k of ['gpos', 'ggroesse', 'gdichte', 'gstreu', 'pstart', 'pzeit', 'pkurve', 'sart', 'sstart', 'slaenge', 'sblende', 'zton', 'zlaut', 'zstart', 'zfilter']) delete alt[k];
    expect(formEinsetzen(alt)).toEqual(FORM_GRUND);
    expect(formEinsetzen({ pstart: 99, sart: 7.6, gdichte: -3, zton: 12.4, lv: 1 })).toMatchObject({ pstart: 24, sart: 2, gdichte: 0, zton: 12 });
  });
});

describe('Lauf 13, T4 (Regel A3): GRANULAR-Bild', () => {
  type W = { showWelle: boolean; welle: { bild: string; start: string; huelle: string; balken: { an: boolean }[] } };
  const granular = (form: Record<string, number>) => {
    const m: Maschine = new Maschine({ welle: () => ({ punkte: Array.from({ length: 50 }, () => 0.5), sekunden: 1 }) });
    m.setState({ sel: 8, padMode: 'formen', shift: true, page: 'modus', formAb: 6 });
    m.updTrack(8, (t) => { t.form = { ...t.form, ...form }; });
    return v(m) as unknown as W;
  };
  const koerner = (h: string) => h.split(' ').filter((p) => Number(p.split(',')[1]) < 38).length;

  it('DICHTE 0: Wellenform mit POSITION, ohne Körner, alles hell', () => {
    const w = granular({ gpos: 30, gdichte: 0, gstreu: 50 });
    expect(w.showWelle).toBe(true);
    expect(w.welle.bild).toBe('GRANULAR');
    expect(w.welle.start).toBe('30.00');
    expect(w.welle.huelle).toBe('');
    expect(w.welle.balken.every((b) => b.an)).toBe(true);
  });

  it('mit DICHTE: Körner um die POSITION; STREUUNG macht den hellen Bereich breiter; mehr Größe × Dichte = mehr Körner', () => {
    const eng = granular({ gpos: 50, gdichte: 50, ggroesse: 40, gstreu: 0 });
    const weit = granular({ gpos: 50, gdichte: 50, ggroesse: 40, gstreu: 100 });
    expect(koerner(eng.welle.huelle)).toBeGreaterThan(0);
    expect(weit.welle.balken.filter((b) => b.an).length).toBeGreaterThan(eng.welle.balken.filter((b) => b.an).length);
    expect(weit.welle.balken.filter((b) => b.an).length).toBeLessThan(50);
    const dicht = granular({ gpos: 50, gdichte: 100, ggroesse: 100, gstreu: 100 });
    expect(koerner(dicht.welle.huelle)).toBeGreaterThan(koerner(weit.welle.huelle));
  });
});

describe('Lauf 13, T5 (Regeln A4, A5): TONHÖHE- und SCHLEIFE-Bild', () => {
  type W = { showWelle: boolean; welle: { bild: string; start?: string; ende?: string; huelle: string; balken: { an: boolean }[] } };
  const bild = (ab: number, form: Record<string, number>, schleife: [number, number] | null = null) => {
    const m: Maschine = new Maschine({ welle: () => ({ punkte: Array.from({ length: 50 }, () => 0.5), sekunden: 1, schleife }) });
    m.setState({ sel: 8, padMode: 'formen', shift: true, page: 'modus', formAb: ab });
    m.updTrack(8, (t) => { t.form = { ...t.form, ...form }; });
    return v(m) as unknown as W;
  };
  const punkte = (h: string) => h.split(' ').map((p) => p.split(',').map(Number));

  it('TONHÖHE: START 0 = flach auf dem Ton; START +24 beginnt oben und ist nach ZEIT (80 % der Breite) am Ton', () => {
    expect(punkte(bild(7, { pstart: 0 }).welle.huelle).every(([, y]) => y === 20)).toBe(true);
    const p = punkte(bild(7, { pstart: 24, pkurve: 0 }).welle.huelle);
    expect(p[0][1]).toBe(2);
    expect(p[40][1]).toBeCloseTo(11, 2); // gerade: nach halber ZEIT die Hälfte (wie `ton_rest(0,5; 0)` im Motor)
    expect(p[80][1]).toBe(20);
    const gebogen = punkte(bild(7, { pstart: 24, pkurve: 100 }).welle.huelle);
    expect(gebogen[40][1]).toBeCloseTo(20 - 18 * 0.5 ** 8, 2); // stark gebogen: `ton_rest(0,5; 1) = 0,5⁸`
    expect(punkte(bild(7, { pstart: -24 }).welle.huelle)[0][1]).toBe(38);
  });

  it('SCHLEIFE: WIE KLANG zeigt die Schleife des Instruments, AN die eigene mit Überblende, AUS keine', () => {
    const wie = bild(8, { sart: 0 }, [0.3, 0.6]);
    expect(wie.welle.bild).toBe('LOOP');
    expect([wie.welle.start, wie.welle.ende]).toEqual(['30.00', '60.00']);
    expect(wie.welle.balken.filter((b) => b.an).length).toBe(15);
    const ohne = bild(8, { sart: 0 }, null);
    expect(ohne.welle.start).toBeUndefined();
    expect(ohne.welle.balken.every((b) => b.an)).toBe(true);
    const an = bild(8, { sart: 1, sstart: 10, slaenge: 20, sblende: 100 }, [0.3, 0.6]);
    expect([an.welle.start, an.welle.ende]).toEqual(['10.00', '30.00']);
    // Volle Überblende = halbe Schleife: Rampe hoch bis 20 %, sofort wieder runter.
    expect(punkte(an.welle.huelle)).toEqual([[10, 39], [20, 4], [20, 4], [30, 39]]);
    const aus = bild(8, { sart: 2 }, [0.3, 0.6]);
    expect(aus.welle.start).toBeUndefined();
    expect(aus.welle.huelle).toBe('');
  });
});

describe('Lauf 13, T6 (Regel A6): ZUFALL-Bild', () => {
  type W = { welle: { bild: string; balken: { x: string; h: number; an: boolean }[]; punkte: { x: number; y: number }[] } };
  const bild = (form: Record<string, number>) => {
    const m: Maschine = new Maschine({});
    m.setState({ sel: 2, padMode: 'formen', shift: true, page: 'modus', formAb: 9 });
    m.updTrack(2, (t) => { t.form = { ...t.form, ...form }; });
    return (v(m) as unknown as W).welle;
  };
  it('alles 0: acht gleiche Schläge auf der Mitte; jede Menge verändert genau ihr Merkmal', () => {
    const aus = bild({});
    expect(aus.bild).toBe('RANDOM');
    expect(aus.balken).toHaveLength(8);
    expect(new Set(aus.balken.map((b) => b.h)).size).toBe(1);
    expect(aus.punkte.every((p) => p.y === 20)).toBe(true);
    expect(aus.balken.every((b) => b.an)).toBe(true);
    const ton = bild({ zton: 100 });
    expect(ton.punkte.some((p) => p.y < 10) && ton.punkte.some((p) => p.y > 30)).toBe(true);
    expect(ton.balken.map((b) => b.h)).toEqual(aus.balken.map((b) => b.h));
    const laut = bild({ zlaut: 100 });
    expect(laut.balken.every((b, i) => b.h <= aus.balken[i].h)).toBe(true);
    expect(new Set(laut.balken.map((b) => b.h)).size).toBe(8);
    const start = bild({ zstart: 100 });
    expect(start.balken.every((b, i) => Number(b.x) >= Number(aus.balken[i].x))).toBe(true);
    expect(bild({ zfilter: 100 }).balken.some((b) => !b.an)).toBe(true);
  });
});
