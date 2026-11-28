// B3, B4 (Willi 2026-11-27): Reglerbewegungen in MASTER (Mengen der Summen-Effekte, ECHO, REVERB) und an GLUE. Sie
// gehören zum Teil, nicht zu einer Spur, bleiben stehen, bis die nächste kommt, und laufen im Motor auf der Summen-Bahn.
// Die Regler werden wie am Gerät bedient: als Endlos-Encoder, der vom angezeigten Wert weiterzählt.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, SUMMEN_BAHN, summeEinsetzen, type JsBefehl, type Zustand } from './musik';
import { auszug, einsetzen } from './projekt';
import { v } from './bedien-hilfe';

type Lk = Record<string, number | undefined>;
type Z = Record<string, unknown>;

const z = (m: Maschine) => m.state as unknown as Zustand;
const bahn = (m: Maschine, teil = m.state.teil) => (m.state.teile[teil].summe ?? {}) as Record<number, Lk>;
const regler = (m: Maschine, label: string) => v(m).encs.find((e: { label: string }) => e.label === label)!;
const rasten = (m: Maschine, label: string, n: number) => {
  for (let i = 0; i < Math.abs(n); i++) { const e = regler(m, label); e.change({ target: { value: String(e.v + Math.sign(n)) } }); }
};
/** Der Beat steht an der Stelle `g` des Stücks (der Teil der Demo ist 128 Sechzehntel lang). */
const lauf = (m: Maschine, g: number) => m.tick(g, Array(16).fill(g % 128));
const SEITE = { padMode: 'master', view: 'spur', page: 'modus', shift: true } as const;

/** Demo, MASTER mit GLUE 40 % und LOUDER 60 %; `extra` z. B. REC und PLAY. */
function geraet(extra: Z = {}) {
  const m = new Maschine({ vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined, spurFx: () => [] });
  m.setState({ ...SEITE, masterFx: [{ n: 'GLUE', m: 40 }, { n: 'LOUDER', m: 60 }], g: 0, tStart: 0, ...extra });
  m.geste();
  return m;
}
const aufnahme = (extra: Z = {}) => geraet({ rec: true, recSeite: false, playing: true, recStart: 0, recLen: 5, ...extra });
/** Befehle für die Summen-Bahn, die eine Handlung auslöst. */
function bahnBefehle(m: Maschine, tun: () => void): JsBefehl[] {
  const alt = z(m);
  tun();
  return befehleAus(alt, z(m)).filter((b) => 'spur' in b && b.spur === SUMMEN_BAHN);
}

describe('B4 · Mengen der Summen-Effekte aufnehmen', () => {
  it('der Regler bleibt stehen und schreibt seinen Stand auf jeden Step des Teils, über den der Beat läuft', () => {
    const m = aufnahme();
    lauf(m, 4);
    rasten(m, 'GLUE', 10); // 40 → 50
    expect(regler(m, 'GLUE').v).toBe(50);
    expect(bahn(m)[4]).toEqual({ 'm:GLUE': 50 });
    lauf(m, 5); lauf(m, 8);
    expect(regler(m, 'GLUE').v).toBe(50); // B1: fällt nicht auf den Grundwert zurück
    expect([5, 6, 7, 8].map((k) => bahn(m)[k]?.['m:GLUE'])).toEqual([50, 50, 50, 50]);
    rasten(m, 'GLUE', 5);
    lauf(m, 10);
    expect([8, 9, 10].map((k) => bahn(m)[k]?.['m:GLUE'])).toEqual([55, 55, 55]);
    expect(m.state.masterFx[0].m).toBe(40); // der Grundwert bleibt
    expect(bahn(m)[10]).not.toHaveProperty('m:LOUDER'); // andere Regler bleiben unberührt
  });

  it('die Bewegung gehört zum Teil und steht bei keiner Spur', () => {
    const m = aufnahme({ sel: 3 });
    const vorher = m.state.tracks;
    lauf(m, 2);
    rasten(m, 'LOUDER', -20);
    lauf(m, 6);
    expect(m.state.tracks).toBe(vorher);
    expect(bahn(m)[6]).toEqual({ 'm:LOUDER': 40 });
    m.setState({ sel: 9 }); // Spurwechsel: die Aufnahme am Summen-Regler läuft weiter
    lauf(m, 8);
    expect(bahn(m)[8]).toEqual({ 'm:LOUDER': 40 });
  });

  it('am Ende des Teils gibt ein ruhender Regler frei, ein gerade gedrehter schreibt weiter', () => {
    const m = aufnahme();
    lauf(m, 122);
    rasten(m, 'GLUE', 10);
    lauf(m, 125);
    rasten(m, 'LOUDER', 10);
    lauf(m, 127);
    rasten(m, 'LOUDER', 1); // an Step 128 noch gedreht
    lauf(m, 129); // Teil beginnt von vorn (128 Sechzehntel)
    expect(m.state.tStart).toBe(128);
    expect(bahn(m)[127]).toEqual({ 'm:GLUE': 50, 'm:LOUDER': 71 });
    expect(bahn(m)[0]).toEqual({ 'm:LOUDER': 71 });
    expect(bahn(m)[1]).toEqual({ 'm:LOUDER': 71 });
  });

  it('REC aus beendet die Aufnahme; der nächste Dreh fragt nach der Bewegung statt weiterzuschreiben', () => {
    const m = aufnahme();
    lauf(m, 4); rasten(m, 'GLUE', 10); lauf(m, 6);
    m.setState({ rec: false });
    lauf(m, 9);
    expect(bahn(m)[9]).toBeUndefined();
    rasten(m, 'GLUE', 1);
    expect(m.state.moveFrage).toEqual({ spur: -1, keys: ['m:GLUE'], name: 'GLUE' });
  });

  it('in MASTER leuchtet SHIFT immer: REC schaltet dort die Aufnahme scharf (kein CAPTURE), wie in SHAPE', () => {
    const m = geraet();
    expect(m.state.shift).toBe(true);
    v(m).recTaste();
    expect(m.state.rec).toBe(true);
    // In MIX (ohne die Ausnahme) bleibt SHIFT + REC = CAPTURE.
    const mix = geraet({ padMode: 'mix' });
    v(mix).recTaste();
    expect(mix.state.rec).toBe(false);
  });

  it('im Stand und mit REC im Stand stellt der Regler den Grundwert', () => {
    for (const extra of [{}, { rec: true }]) {
      const m = geraet(extra);
      rasten(m, 'GLUE', 7);
      expect(m.state.masterFx[0].m).toBe(47);
      expect(bahn(m)).toEqual({});
    }
  });
});

describe('B5, B6 · ohne REC läuft der Regler mit, SET löscht die Bewegung', () => {
  function mitBewegung() {
    const m = geraet();
    const teile = m.state.teile.slice();
    teile[m.state.teil] = { ...teile[m.state.teil], summe: { 8: { 'm:GLUE': 90, rp: 20 }, 40: { 'm:GLUE': 10 } } };
    m.setState({ teile, playing: true });
    return m;
  }

  it('der Wert bleibt stehen, bis der nächste kommt, auch über das Ende des Teils hinweg', () => {
    const m = mitBewegung();
    lauf(m, 0);
    expect(regler(m, 'GLUE').v).toBe(10); // vor Step 9 gilt der Lock von Step 41 aus der vorigen Runde
    lauf(m, 8);
    expect(regler(m, 'GLUE').v).toBe(90);
    lauf(m, 39);
    expect(regler(m, 'GLUE').v).toBe(90);
    // Die Liste im Display zeigt denselben Wert wie der Regler.
    m.setState({ overlay: 'master' });
    expect((v(m) as unknown as { listRows: { name: string; tag: string }[] }).listRows.find((r) => r.name === 'GLUE')?.tag).toBe('90%');
    m.setState({ overlay: null });
    lauf(m, 40);
    expect(regler(m, 'GLUE').v).toBe(10);
    lauf(m, 127);
    expect(regler(m, 'GLUE').v).toBe(10);
    expect(regler(m, 'LOUDER').v).toBe(60); // ohne Bewegung: der Grundwert
  });

  it('im Stand zeigt der Regler den Grundwert', () => {
    const m = mitBewegung();
    lauf(m, 8);
    m.setState({ playing: false });
    expect(regler(m, 'GLUE').v).toBe(40);
  });

  it('ein Dreh ändert nichts und fragt; SET löscht nur die Bewegung dieses Reglers in diesem Teil', () => {
    const m = mitBewegung();
    lauf(m, 8);
    rasten(m, 'GLUE', 5);
    expect(m.state.masterFx[0].m).toBe(40);
    expect(bahn(m)[8]).toEqual({ 'm:GLUE': 90, rp: 20 });
    expect(m.state.toast).toEqual({ l: 'GLUE HAS A MOVE', v: 'SET CLEARS IT' });
    v(m).toggle();
    expect(bahn(m)).toEqual({ 8: { rp: 20 } }); // Step 41 trug nur GLUE und ist weg
    expect(m.state.moveFrage).toBeNull();
    expect(regler(m, 'GLUE').v).toBe(40);
    rasten(m, 'GLUE', 5); // jetzt wieder der Grundwert
    expect(m.state.masterFx[0].m).toBe(45);
  });

  it('jeder andere Schritt beendet die Frage (Lehre E2/E3)', () => {
    for (const schritt of [{ sel: 3 }, { padMode: 'spiel' }, { view: 'song' }, { playing: false }, { rec: true }]) {
      const m = mitBewegung();
      lauf(m, 8);
      rasten(m, 'GLUE', 1);
      expect(m.state.moveFrage).not.toBeNull();
      m.setState(schritt);
      expect(m.state.moveFrage, JSON.stringify(schritt)).toBeNull();
      expect(bahn(m)[8]).toEqual({ 'm:GLUE': 90, rp: 20 });
    }
  });
});

describe('B3 · REVERB, ECHO und GLUE', () => {
  it('REVERB: SIZE, DAMPING, PRE-DELAY und LEVEL nehmen auf', () => {
    const m = aufnahme({ masterSeite: 'hall' });
    lauf(m, 2);
    rasten(m, 'SIZE', 4); rasten(m, 'DAMPING', -5); rasten(m, 'PRE-DELAY', 3); rasten(m, 'LEVEL', -10);
    lauf(m, 4);
    expect(bahn(m)[4]).toEqual({ rg: 54, rd: 25, rv: 3, rp: 40 });
    expect(m.state.raum).toMatchObject({ g: 50, d: 30, v: 0, p: 50 });
  });

  it('ECHO: FEEDBACK und FILTER nehmen auf; TIME und PING-PONG sind Auswahl und stellen wie immer', () => {
    const m = aufnahme({ masterSeite: 'echo' });
    lauf(m, 2);
    rasten(m, 'FEEDBACK', 10); rasten(m, 'FILTER', -10); rasten(m, 'TIME', 1); rasten(m, 'PING-PONG', 1);
    lauf(m, 3);
    expect(bahn(m)[3]).toEqual({ er: 40, ef: 20 });
    expect(m.state.echoW).toMatchObject({ z: 2, r: 30, f: 30, pp: 1 });
  });

  it('GLUE (Seite TRACK FX einer Drum-Spur) nimmt auf die Summen-Bahn auf, nicht auf die Spur', () => {
    const m = aufnahme({ padMode: 'spurfx', shift: false, sel: 0, drumKleber: 30 });
    const spur = m.state.tracks[0];
    lauf(m, 2);
    rasten(m, 'GLUE', 10);
    lauf(m, 4);
    expect(bahn(m)[4]).toEqual({ kl: 40 });
    expect(m.state.drumKleber).toBe(30);
    expect(m.state.tracks[0]).toBe(spur);
    expect(regler(m, 'GLUE').val).toBe('40%');
  });
});

describe('B4 · Summen-Bahn im Motor', () => {
  it('jeder Step der Bahn wird ein leerer Step mit Locks auf Bahn 17; die Menge geht an den Platz ihres Effekts', () => {
    const m = aufnahme();
    lauf(m, 4);
    const b = bahnBefehle(m, () => rasten(m, 'LOUDER', 1));
    expect(b).toEqual([
      { art: 'spurLaenge', teil: 0, spur: 16, laenge: 128 },
      { art: 'spurTempo', teil: 0, spur: 16, stufe: 1 },
      { art: 'step', teil: 0, spur: 16, index: 4, toene: [60], laenge: 1, velo: 100, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0, ohneTon: true, locks: [[33, 0.61]] },
    ]);
    // Der nächste Dreh schickt nur noch den Step.
    expect(bahnBefehle(m, () => rasten(m, 'LOUDER', 1)).map((x) => x.art)).toEqual(['step']);
  });

  it('REVERB, ECHO und GLUE in den Einheiten ihrer Befehle', () => {
    const m = geraet();
    const b = bahnBefehle(m, () => {
      const teile = m.state.teile.slice();
      teile[0] = { ...teile[0], summe: { 0: { er: 45, ef: 12, rg: 70, rd: 5, rv: 33, rp: 100, kl: 80, 'm:GLUE': 25 } } };
      m.setState({ teile });
    });
    expect(b.find((x) => x.art === 'step')).toMatchObject({ index: 0, locks: [[32, 0.25], [36, 45], [37, 12], [38, 70], [39, 5], [40, 33], [41, 100], [42, 0.8]] });
  });

  it('wechselt ein Effekt den Platz oder geht aus, folgt seine Bewegung; ohne den Effekt bleibt sie ohne Wirkung', () => {
    const m = geraet();
    const teile = m.state.teile.slice();
    teile[0] = { ...teile[0], summe: { 3: { 'm:LOUDER': 80 } } };
    m.setState({ teile });
    let b = bahnBefehle(m, () => m.setState({ masterFx: [{ n: 'LOUDER', m: 60 }] }));
    expect(b.find((x) => x.art === 'step')).toMatchObject({ index: 3, locks: [[32, 0.8]] });
    b = bahnBefehle(m, () => m.setState({ masterFx: [] }));
    expect(b).toEqual([{ art: 'stepLoeschen', teil: 0, spur: 16, index: 3 }]);
    expect(bahn(m)[3]).toEqual({ 'm:LOUDER': 80 }); // die Bewegung bleibt gespeichert
  });

  it('ein Teil über 128 Sechzehntel spielt die Bahn in Achteln; das spätere Sechzehntel gewinnt', () => {
    const m = geraet();
    const tracks = m.state.tracks.slice();
    tracks[8] = { ...tracks[8], len: 128, tf: 0 }; // 256 Sechzehntel
    const teile = m.state.teile.slice();
    teile[0] = { ...teile[0], summe: { 6: { rp: 10 }, 7: { rp: 30, rg: 5 }, 200: { rp: 90 } } };
    const b = bahnBefehle(m, () => m.setState({ tracks, teile }));
    expect(b.slice(0, 2)).toEqual([{ art: 'spurLaenge', teil: 0, spur: 16, laenge: 128 }, { art: 'spurTempo', teil: 0, spur: 16, stufe: 0 }]);
    expect(b.filter((x) => x.art === 'step').map((x) => [(x as { index: number }).index, (x as { locks: unknown }).locks])).toEqual([[3, [[38, 5], [41, 30]]], [100, [[41, 90]]]]);
  });

  it('ein Projekt ohne Bewegungen in MASTER schickt nichts für die Bahn', () => {
    const m = geraet();
    expect(befehleAus(null, z(m)).filter((b) => 'spur' in b && b.spur === SUMMEN_BAHN)).toEqual([]);
  });

  it('der ganze Stand schickt Länge, Raster und alle Steps der Bahn jedes Teils', () => {
    const m = geraet();
    const teile = m.state.teile.slice();
    teile[0] = { ...teile[0], summe: { 2: { kl: 50 } } };
    m.setState({ teile });
    expect(befehleAus(null, z(m)).filter((b) => 'spur' in b && b.spur === SUMMEN_BAHN).map((b) => b.art)).toEqual(['spurLaenge', 'spurTempo', 'step']);
  });
});

describe('B4 · die Bewegung gehört zum Teil', () => {
  it('ein anderer Teil hat seine eigene Bahn; COPY PART und PASTE PART nehmen sie mit', () => {
    const m = geraet();
    const teile = m.state.teile.slice();
    teile[0] = { ...teile[0], summe: { 5: { 'm:GLUE': 77 } } };
    m.setState({ teile });
    m.teilAktion('COPY PART');
    m.teilAktion('NEW PART');
    expect(m.state.teil).toBe(1);
    expect(bahn(m)).toEqual({});
    m.setState({ playing: true });
    lauf(m, 6);
    expect(regler(m, 'GLUE').v).toBe(40); // Teil 2 ohne Bewegung: der Grundwert
    m.setState({ playing: false });
    m.teilAktion('PASTE PART');
    expect(bahn(m)).toEqual({ 5: { 'm:GLUE': 77 } });
    expect(bahn(m, 0)).toEqual({ 5: { 'm:GLUE': 77 } });
  });

  it('RÜCKGÄNGIG nimmt eine aufgenommene Bewegung zurück', () => {
    const m = aufnahme();
    lauf(m, 4); rasten(m, 'GLUE', 10); lauf(m, 8);
    m.setState({ rec: false, playing: false });
    expect(Object.keys(bahn(m)).length).toBeGreaterThan(0);
    m.zurueck();
    expect(bahn(m)).toEqual({});
  });

  it('Speichern und Laden behalten die Bahn; Unsinn in der Datei fällt weg', () => {
    const m = geraet();
    const teile = m.state.teile.slice();
    teile[0] = { ...teile[0], summe: { 5: { 'm:GLUE': 77, rp: 12 }, 60: { kl: 3 } } };
    m.setState({ teile });
    const neu = einsetzen(new Maschine({}).state as unknown as Z, JSON.stringify(auszug(m.state as unknown as Z))) as unknown as Zustand;
    expect(neu.teile[0].summe).toEqual({ 5: { 'm:GLUE': 77, rp: 12 }, 60: { kl: 3 } });
    expect(summeEinsetzen({ 5: { 'm:GLUE': 250, 'm:NIX': 5, rp: 'x', quatsch: 1, er: 95.4 }, '-1': { kl: 5 }, 999: { kl: 5 }, a: { kl: 5 }, 7: 'x', 8: {} }))
      .toEqual({ 5: { 'm:GLUE': 100, er: 90 } });
    for (const roh of [null, 'x', [], 7, {}]) expect(summeEinsetzen(roh)).toBeUndefined();
  });
});
