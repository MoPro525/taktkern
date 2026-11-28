// Bedienung · Spur-Effekte, PUNCH-IN, MIX und MASTER mit Hall, Echo und Pegeln.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, PRESETS, rolle, spurFxListe, type JsBefehl } from './musik';
import { FELDER } from './projekt';
import { PAD } from '../design';
import { befehle, drehen, neu, taste, v, z } from './bedien-hilfe';

describe('Lauf 5, T3 · Spur-FX: 019-Presets nach Rolle, höchstens 3, Menge über MODUS (K1)', () => {
  function mitFx() {
    const m: Maschine = new Maschine({
      spurFx: (s: number) => spurFxListe(m.state.tracks[s].sound, s),
    });
    return m;
  }
  const padNamen = (m: Maschine) => v(m).pads.map((p: { main: string }) => p.main);
  const kette = (b: JsBefehl[]) => b.filter((x) => x.art === 'kette');

  it('Kick-Spur: Kick-Presets zuerst, dann die allgemeinen Drum-Presets, freie Pads leer', () => {
    const m = mitFx();
    m.setState({ sel: 0 });
    taste(m, 'FX');
    expect(m.state.padMode).toBe('spurfx');
    expect(padNamen(m)).toEqual([
      'FATTER KICK', 'PUNCHIER KICK', 'TIGHTER & DRIER', 'GLUE DRUMS', 'VINYL FEEL', 'DIRTIER',
      'OFF THE RECORD', 'TAPE' /* Lauf 12, T8 */, ...Array(7).fill('—'), 'PEDALS ▸' /* F11: unten rechts zu den Pedalen */,
    ]);
  });

  it('Rolle kommt vom Klang: Hat-Spur und Bass-Spur bekommen ihre eigenen Presets', () => {
    const m = mitFx();
    m.setState({ sel: 3 });
    taste(m, 'FX');
    expect(padNamen(m)[0]).toBe('AIRY HATS');
    m.setState({ sel: 8 });
    expect(padNamen(m).slice(0, 2)).toEqual(['TIGHTER BASS', 'SOFTER']);
    expect(rolle(m.state.tracks[8].sound, 8)).toBe('bass');
  });

  it('Pad tippen = Preset dazu (Menge 100 %) oder weg; höchstens 3; der Motor bekommt Nummer und Menge', () => {
    const m = mitFx();
    m.setState({ sel: 0 });
    taste(m, 'FX');
    const pad = (name: string) => v(m).pads.find((p: { main: string }) => p.main === name)!;
    let b = kette(befehle(m, () => pad('FATTER KICK').down()));
    expect(b).toEqual([{ art: 'kette', teil: 0, spur: 0, plaetze: [[PRESETS.findIndex((p) => p.name === 'Fatter Kick'), 1], [null, 1], [null, 1]] }]);
    pad('DIRTIER').down();
    pad('OFF THE RECORD').down();
    pad('TIGHTER & DRIER').down(); // vierter: abgewiesen
    expect(m.state.tracks[0].chain).toEqual(['Fatter Kick', 'Dirtier', 'Off the Record']);
    b = kette(befehle(m, () => pad('FATTER KICK').down()));
    expect(m.state.tracks[0].chain).toEqual(['Dirtier', 'Off the Record']);
    expect((b[0] as { plaetze: unknown[] }).plaetze[2]).toEqual([null, 1]);
  });

  it('Seite MODUS bei SPUR-FX: Regler 1–3 = Menge von Effekt 1–3; das Display zeigt die Menge', () => {
    const m = mitFx();
    m.setState({ sel: 0 });
    taste(m, 'FX');
    v(m).pads.find((p: { main: string }) => p.main === 'FATTER KICK')!.down();
    v(m).onPageSlide({ target: { value: '5' } });
    // Lauf 6: Auf Drum-Spuren ist Regler 4 „Drums zusammenkleben“ (KLEBEN).
    expect(v(m).encs.map((e: { label: string }) => e.label)).toEqual(['FX 1', 'FX 2', 'FX 3', 'GLUE']);
    const b = kette(befehle(m, () => drehen(m, 'FX 1', 40)));
    expect((b[0] as { plaetze: [number | null, number][] }).plaetze[0][1]).toBeCloseTo(0.4);
    expect(v(m).chain[0]).toMatchObject({ name: 'FATTER KICK', tag: '40%' });
  });

  it('Demo-Beat ohne Spur-Effekte (klingt wie bisher)', () => {
    const m = mitFx();
    const b = befehleAus(null, z(m)).filter((x) => x.art === 'kette');
    expect(b).toHaveLength(32); // T1: je Teil
    expect(b.every((x) => x.art === 'kette' && x.plaetze.every(([nr]) => nr === null))).toBe(true);
  });
});

describe('Lauf 5, T4 · PUNCH-IN auf dem ganzen Mix (K2, D5)', () => {
  const punch = (b: JsBefehl[]) => b.filter((x) => x.art === 'punchIn');
  it('Pad halten = an, loslassen = aus; zweimal tippen rastet ein; mehrere gleichzeitig', () => {
    const { m } = neu();
    taste(m, 'SHIFT');
    taste(m, 'FX');
    expect(m.state.padMode).toBe('fx');
    const pad = (i: number) => v(m).pads[i];
    expect(punch(befehle(m, () => pad(2).down()))).toEqual([{ art: 'punchIn', maske: 1 << 2 }]);
    expect(punch(befehle(m, () => pad(2).up()))).toEqual([{ art: 'punchIn', maske: 0 }]);
    // zweimal tippen (Mockup: < 320 ms) = eingerastet, bleibt nach dem Loslassen
    pad(13).down();
    pad(13).up();
    pad(13).down();
    pad(13).up();
    expect((m.state.latch as Record<number, boolean>)[13]).toBe(true);
    expect(punch(befehle(m, () => pad(0).down()))).toEqual([{ art: 'punchIn', maske: (1 << 13) | 1 }]);
  });

  it('beim ersten Abgleich bekommt der Motor PUNCH-IN = aus', () => {
    const { m } = neu();
    expect(befehleAus(null, z(m))).toContainEqual({ art: 'punchIn', maske: 0 });
  });
});

describe('Lauf 9, T12 · MIX und MASTER', () => {
  const labels = (m: Maschine) => v(m).encs.map((e: { label: string; val: string }) => e.label + '=' + e.val);

  it('MIX: Pads = 16 Spuren (Tipp wählt), Regler LEVEL/PAN/HALL/ECHO — LEVEL und HALL eine Quelle mit TRACK und KLANG; Display zeigt 16 Pegel', () => {
    const { m } = neu();
    m.setState({ padMode: 'mix', page: 'modus' });
    expect(v(m).pads.map((p: { main: string }) => p.main)).toEqual(m.state.tracks.map((_: unknown, i: number) => m.spurName(i)));
    v(m).pads[11].down();
    expect(m.state.sel).toBe(11);
    expect(v(m).pageName).toBe('MODE · MIX');
    expect(labels(m)).toEqual(['LEVEL=80', 'PAN=CENTER', 'REVERB=0', 'ECHO=OFF']);
    const b = befehle(m, () => { drehen(m, 'LEVEL', 50); drehen(m, 'PAN', -20); drehen(m, 'REVERB', 40); drehen(m, 'ECHO', 50); });
    expect(b).toEqual(expect.arrayContaining([
      { art: 'lautstaerke', teil: 0, spur: 11, wert: expect.closeTo(0.25, 9) },
      { art: 'pan', teil: 0, spur: 11, wert: -0.4 },
      expect.objectContaining({ art: 'klangformung', teil: 0, spur: 11, hall: 40 }),
      { art: 'echo', teil: 0, spur: 11, anteil: 0.25 },
    ]));
    expect(labels(m)).toEqual(['LEVEL=50', 'PAN=L20', 'REVERB=40', 'ECHO=50']);
    m.setState({ page: 'spur' });
    expect(v(m).encs.find((e: { label: string }) => e.label === 'LEVEL')!.val).toBe('50');
    m.setState({ page: 'klang' });
    expect(v(m).encs.find((e: { label: string }) => e.label === 'REVERB')!.val).toBe('40');
    // Display: 16 Säulen, gewählte Spur orange; seit Lauf 12 (T6) Höhe = echter Pegel (ohne Motor: keiner), Strich = LAUTST.
    const w = v(m) as unknown as { showMix: boolean; showSeq: boolean; mix: { farbe: string; h: string; strich: string }[] };
    expect(w.showMix && !w.showSeq).toBe(true);
    expect(w.mix).toHaveLength(16);
    expect(w.mix[11]).toMatchObject({ farbe: 'wahl', h: '0.00', strich: (39 - (48 + 40 * Math.log10(0.5)) / 48 * 36).toFixed(2) });
    expect(v(m).ctxLeft).toBe('MIX · 12 SYNTH PAD');
  });

  it('MASTER: Pads = Summen-Effekte nach Ergebnis, tippen = an/aus, höchstens 4, Regler = Menge; an den Motor als vier Plätze', () => {
    const { m } = neu();
    m.setState({ padMode: 'master', shift: true, page: 'modus' });
    expect(v(m).pads.slice(0, 6).map((p: { main: string }) => p.main)).toEqual(['GLUE', 'WARMER', 'BRIGHTER', 'VINYL', 'WIDER', 'LOUDER']);
    expect(befehleAus(null, z(m))).toContainEqual({ art: 'summe', plaetze: [[null, 1], [null, 1], [null, 1], [null, 1]] });
    m.geste();
    const b = befehle(m, () => { v(m).pads[0].down(); v(m).pads[5].down(); });
    expect(b).toContainEqual({ art: 'summe', plaetze: [[0, 1], [5, 1], [null, 1], [null, 1]] });
    expect(v(m).pads[0]).toMatchObject({ bg: PAD.orange, tag: 'ON' });
    v(m).pads[1].down(); v(m).pads[3].down();
    v(m).pads[4].down(); // fünfter
    expect(m.state.masterFx).toHaveLength(4);
    expect(m.state.toast).toEqual({ l: 'MASTER', v: 'MAX 4' });
    expect(labels(m)).toEqual(['GLUE=100%', 'LOUDER=100%', 'WARMER=100%', 'VINYL=100%']);
    expect(befehle(m, () => drehen(m, 'LOUDER', 40))).toEqual([{ art: 'summe', plaetze: [[0, 1], [5, 0.4], [1, 1], [3, 1]] }]);
    // Liste über dem Display; aus = Platz frei, die anderen rücken nach.
    expect(v(m).listRows.map((r: { name: string; tag: string }) => r.name + ' ' + r.tag)).toEqual(['GLUE 100%', 'LOUDER 40%', 'WARMER 100%', 'VINYL 100%']);
    m.geste();
    v(m).pads[0].down();
    expect(m.state.masterFx.map((x: { n: string }) => x.n)).toEqual(['LOUDER', 'WARMER', 'VINYL']);
    expect(v(m).ctxRight).toBe('3/4');
    // Rückgängig nennt MASTER.
    m.geste(); m.setState({ shift: true }); v(m).toggle();
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'MASTER' });
  });

  it('MASTER und ECHO gehören zum Projekt; kaputte Werte werden bereinigt', async () => {
    const { einsetzen, FORMAT } = await import('./projekt');
    const { m } = neu();
    expect(FELDER).toContain('masterFx');
    const datei = JSON.stringify({ format: FORMAT, id: 'p', projekt: {
      masterFx: [{ n: 'GLUE', m: 70.4 }, { n: 'GIBTS NICHT', m: 10 }, { n: 'GLUE', m: 5 }, { n: 'LOUDER' }, { n: 'VINYL', m: 300 }, { n: 'BRIGHTER', m: 1 }, { n: 'WIDER', m: 1 }],
      tracks: [{ len: 16, echo: 140 }],
    } });
    const t = einsetzen(m.state, datei) as { masterFx: object[]; tracks: { echo: number }[] };
    expect(t.masterFx).toEqual([{ n: 'GLUE', m: 70 }, { n: 'LOUDER', m: 100 }, { n: 'VINYL', m: 100 }, { n: 'BRIGHTER', m: 1 }]);
    expect(t.tracks[0].echo).toBe(100);
  });
});

describe('Lauf 12, T5 (B37) · MASTER: HALL und ECHO einstellbar', () => {
  const labels = (m: Maschine) => v(m).encs.map((e: { label: string; val: string }) => e.label + '=' + e.val);
  const pad = (m: Maschine, n: string) => v(m).pads.find((p: { main: string }) => p.main === n)!;
  const master = () => { const { m } = neu(); m.setState({ padMode: 'master', shift: true, page: 'modus' }); return m; };

  it('Reihe 4: HALL und ECHO; Tipp legt ihre Werte auf die Regler (leuchtet), noch einmal = wieder die Summen-Mengen', () => {
    const m = master();
    expect(v(m).pads.slice(12).map((p: { main: string }) => p.main)).toEqual(['REVERB', 'ECHO', '', 'PEDALS ▸' /* F11 */]);
    pad(m, 'REVERB').down();
    expect(pad(m, 'REVERB')).toMatchObject({ bg: PAD.orange, tag: 'KNOBS' });
    expect(v(m).pageName).toBe('MODE · MASTER · REVERB');
    expect(labels(m)).toEqual(['SIZE=1.2 S', 'DAMPING=30%', 'PRE-DELAY=OFF', 'LEVEL=+0.0 DB']);
    pad(m, 'ECHO').down();
    expect(labels(m)).toEqual(['TIME=1/8', 'FEEDBACK=30%', 'FILTER=30%', 'PING-PONG=OFF']);
    expect(pad(m, 'REVERB').bg).not.toBe(PAD.orange);
    pad(m, 'ECHO').down();
    expect(m.state.masterSeite).toBeNull();
    expect(labels(m)).toEqual(['MASTER 1=—', 'MASTER 2=—', 'MASTER 3=—', 'MASTER 4=—']);
    // Die Effekt-Pads schalten weiter nur an und aus.
    pad(m, 'REVERB').down(); pad(m, 'GLUE').down();
    expect(m.state.masterFx).toEqual([{ n: 'GLUE', m: 100 }]);
    expect(m.state.masterSeite).toBe('hall');
    // Funktionswechsel schließt die Raum-Regler.
    taste(m, 'PLAY');
    expect(m.state.masterSeite).toBeNull();
  });

  it('Regler stellen den gemeinsamen Raum ein und gehen an den Motor; Display zeigt Nachhall bzw. Wiederholungen', () => {
    const m = master();
    expect(befehleAus(null, z(m))).toEqual(expect.arrayContaining([
      { art: 'raum', groesse: 50, daempfung: 30, vor: 0, pegel: 50 },
      { art: 'echoWerte', zeit: 1, rueck: 30, filter: 30, pingPong: false },
    ]));
    pad(m, 'REVERB').down();
    const b = befehle(m, () => { drehen(m, 'SIZE', 80); drehen(m, 'PRE-DELAY', 50); drehen(m, 'LEVEL', 100); });
    expect(b[b.length - 1]).toEqual({ art: 'raum', groesse: 80, daempfung: 30, vor: 50, pegel: 100 });
    expect(labels(m)).toEqual(['SIZE=2.5 S', 'DAMPING=30%', 'PRE-DELAY=100 MS', 'LEVEL=+6.0 DB']);
    const w = v(m) as unknown as { showWelle: boolean; showList: boolean; welle: { bild: string; hoehen: number[] }; ctxLeft: string; ctxRight: string };
    expect(w.showWelle && !w.showList).toBe(true);
    expect(w.welle.bild).toBe('REVERB');
    expect(w.ctxLeft).toBe('MASTER · REVERB');
    expect(w.ctxRight).toBe('DECAY 2.5 S');
    // erst die Lücke der Vorverzögerung, dann der lauteste Punkt, danach fällt es ab
    const h = w.welle.hoehen;
    expect(h[0]).toBe(0);
    expect(Math.max(...h)).toBeGreaterThan(0.9); // PEGEL 100 = volle Höhe (100 Punkte über das Fenster)
    expect(h[h.length - 1]).toBeLessThan(Math.max(...h));
    pad(m, 'ECHO').down();
    m.geste();
    const e = befehle(m, () => { drehen(m, 'TIME', 4); drehen(m, 'FEEDBACK', 90); drehen(m, 'PING-PONG', 1); });
    expect(e[e.length - 1]).toEqual({ art: 'echoWerte', zeit: 4, rueck: 90, filter: 30, pingPong: true });
    const we = v(m) as unknown as { welle: { bild: string; balken: { an: boolean }[] }; ctxRight: string };
    expect(we.welle.bild).toBe('ECHO');
    expect(we.welle.balken.map((x) => x.an)).toEqual([true, false, true, false, true]); // 1/4 punktiert: 5 in zwei Takten, links/rechts
    expect(we.ctxRight).toBe('1/4 DOT. · PING-PONG');
    // Rückgängig nimmt die ganze Geste zurück und nennt den ersten Regler (wie überall seit Lauf 8).
    m.geste(); m.setState({ shift: true }); v(m).toggle();
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'TIME' });
    expect(m.state.echoW).toEqual({ z: 1, r: 30, f: 30, pp: 0 });
  });

  it('Hall und Echo gehören zum Projekt (bereinigt), NEU setzt sie auf Grundstellung', async () => {
    const { einsetzen, FORMAT, werkseinstellung } = await import('./projekt');
    const { m } = neu();
    expect(FELDER).toEqual(expect.arrayContaining(['raum', 'echoW']));
    const datei = JSON.stringify({ format: FORMAT, id: 'p', projekt: { raum: { g: 80.4, d: -5, v: 'x' }, echoW: { z: 9, r: 95, f: 20, pp: 1 } } });
    const t = einsetzen(m.state, datei) as { raum: object; echoW: object };
    expect(t.raum).toEqual({ g: 80, d: 0, v: 0, p: 50 });
    expect(t.echoW).toEqual({ z: 4, r: 90, f: 20, pp: 1 });
    // ohne die Felder (Projekt aus Build 14): Grundstellung
    const alt = einsetzen(m.state, JSON.stringify({ format: FORMAT, id: 'p', projekt: {} })) as { raum: object; echoW: object };
    expect(alt.raum).toEqual({ g: 50, d: 30, v: 0, p: 50 });
    expect(alt.echoW).toEqual({ z: 1, r: 30, f: 30, pp: 0 });
    m.setState({ raum: { g: 1, d: 2, v: 3, p: 4 }, echoW: { z: 0, r: 0, f: 0, pp: 1 } });
    const w = werkseinstellung(m.state);
    expect(w.raum).toEqual({ g: 50, d: 30, v: 0, p: 50 });
    expect(w.echoW).toEqual({ z: 1, r: 30, f: 30, pp: 0 });
  });
});

describe('Lauf 12, T6 (B37) · Pegel in MIX und MASTER', () => {
  type Mix = { mix: { h: string; strich: string; spitze: string | null }[]; summe: { l: string; r: string; text: string; laut: boolean } | null; ctxLeft: string };
  const w = (m: Maschine) => v(m) as unknown as Mix;
  const db = (x: number) => 10 ** (x / 20);

  it('MIX: jede Säule zeigt den Pegel ihrer Spur, steigt sofort, fällt mit 20 dB/s; Spitze bleibt 1,5 s stehen', () => {
    const { m } = neu();
    m.setState({ padMode: 'mix', page: 'modus' });
    const spuren = Array(16).fill(0); spuren[3] = db(-6);
    m.pegelSetzen(spuren, [db(-6), db(-6)], 0, 1000);
    expect(Number(w(m).mix[3].h)).toBeCloseTo((48 - 6) / 48 * 36, 2); // Anzeige auf 0,01 gerundet
    expect(w(m).mix[0].h).toBe('0.00');
    expect(w(m).mix[0].spitze).toBeNull();
    // 0,5 s nichts: Anzeige 10 dB tiefer, Spitze steht noch
    m.pegelSetzen(Array(16).fill(0), [0, 0], 0, 1500);
    expect(Number(w(m).mix[3].h)).toBeCloseTo((48 - 16) / 48 * 36, 2); // Anzeige auf 0,01 gerundet
    expect(Number(w(m).mix[3].spitze)).toBeCloseTo(39 - (48 - 6) / 48 * 36, 2); // Anzeige auf 0,01 gerundet
    // nach 1,5 s fällt auch die Spitze
    m.pegelSetzen(Array(16).fill(0), [0, 0], 0, 2600);
    expect(Number(w(m).mix[3].spitze)).toBeGreaterThan(39 - (48 - 6) / 48 * 36);
    // Strich = LAUTST. auf derselben Skala (80 → −3,9 dB)
    expect(Number(w(m).mix[3].strich)).toBeCloseTo(39 - (48 + 40 * Math.log10(0.8)) / 48 * 36, 2); // Anzeige auf 0,01 gerundet
  });

  it('MASTER: Summenpegel links/rechts oben, Limiter-Eingriff in dB, ab 6 dB „ZU LAUT“ (orange)', () => {
    const { m } = neu();
    m.setState({ padMode: 'master', shift: true, page: 'modus' });
    expect(w(m).summe).toMatchObject({ l: '0.0', r: '0.0', text: '', laut: false });
    m.pegelSetzen(Array(16).fill(0), [db(-12), db(-24)], 0, 1000);
    expect(w(m).summe).toMatchObject({ l: '75.0', r: '50.0', text: '' });
    m.pegelSetzen(Array(16).fill(0), [db(2), db(2)], 3.2, 1100);
    expect(w(m).summe).toMatchObject({ l: '100.0', text: 'LIMIT −3.2 DB', laut: false });
    m.pegelSetzen(Array(16).fill(0), [db(8), db(8)], 7.5, 1200);
    expect(w(m).summe).toMatchObject({ text: 'TOO LOUD', laut: true });
    // bleibt 1,5 s stehen, dann weg
    m.pegelSetzen(Array(16).fill(0), [0, 0], 0, 2600);
    expect(w(m).summe!.laut).toBe(true);
    m.pegelSetzen(Array(16).fill(0), [0, 0], 0, 2800);
    expect(w(m).summe!.laut).toBe(false);
    // auch mit offenem HALL; nicht in anderen Funktionen
    v(m).pads.find((p: { main: string }) => p.main === 'REVERB')!.down();
    expect(w(m).summe).not.toBeNull();
    taste(m, 'PLAY');
    expect(w(m).summe).toBeNull();
  });
});
