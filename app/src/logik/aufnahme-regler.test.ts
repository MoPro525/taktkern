// Aufnahme neu (Willi 2026-11-27, Regeln A2–A4 und B1, B2, B5, B6 der Funktionskarte): REPLACE ersetzt nur, was ich
// anfasse; ein gedrehter Regler bleibt beim Aufnehmen stehen und schreibt seinen Stand auf jeden Step; ohne REC läuft
// der Regler mit, und SET löscht seine Bewegung. Die Regler werden hier wie am Gerät bedient: als Endlos-Encoder, der
// vom angezeigten Wert weiterzählt (`Bedienstueck.tsx`: `aktuell + schritte`).
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { v } from './bedien-hilfe';

type Lk = Record<string, number | undefined>;
type Spur = { notes: ({ toene: number[]; lk?: Lk } | null)[]; tl?: Record<number, Lk>; knobs: Record<string, number>; len: number };

const spur = (m: Maschine, i = 8) => (m.state.tracks as unknown as Spur[])[i];
const lock = (m: Maschine, k: number, key = 'f') => ({ ...(spur(m).tl?.[k] ?? {}), ...(spur(m).notes[k]?.lk ?? {}) })[key];
const regler = (m: Maschine, label: string) => v(m).encs.find((e: { label: string }) => e.label === label)!;
/** `rasten` Rasten am Regler, jede zählt vom gerade angezeigten Wert weiter. */
const rasten = (m: Maschine, label: string, n: number) => {
  for (let i = 0; i < Math.abs(n); i++) { const e = regler(m, label); e.change({ target: { value: String(e.v + Math.sign(n)) } }); }
};
/** Der Beat steht auf Step `k` der Bass-Spur, an der Stelle `g` des Stücks. */
const lauf = (m: Maschine, g: number, k: number) => m.tick(g, Array(16).fill(k));

/** Demo, Bass (Spur 9, 96 Steps) gewählt, Seite TONE, REC und PLAY laufen, REC LENGTH LOOP. */
function aufnahme(extra: Record<string, unknown> = {}) {
  const m = new Maschine({ vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined });
  m.setState({ sel: 8, view: 'spur', page: 'klang', rec: true, recSeite: false, playing: true, g: 0, tStart: 0, recStart: 0, recLen: 5, ...extra });
  m.geste();
  return m;
}

describe('A2 · Werk-Werte der Aufnahme', () => {
  it('COUNT-IN 1 BAR, MODE REPLACE, QUANTIZE 100 %, REC LENGTH PART', () => {
    const m = new Maschine({});
    v(m).recTaste();
    expect(v(m).encs.map((e: { label: string; val: string }) => e.label + '=' + e.val)).toEqual(['QUANTIZE=100%', 'MODE=REPLACE', 'COUNT-IN=1 BAR', 'REC LENGTH=PART']);
  });
});

describe('A4 · REPLACE ersetzt nur, was ich anfasse', () => {
  function mitLage() {
    const f = { m: null as unknown as Maschine, lage: 0 as number | null };
    f.m = new Maschine({ lage: () => Promise.resolve(f.lage), einstimmig: (s: number) => s === 8, spielen: () => undefined });
    f.m.setState({ sel: 8, playing: true, g: 0, tStart: 0, recStart: 0, rec: true, recMode: 1, recLen: 5, korr: 100 });
    return f;
  }
  const warten = () => new Promise((r) => setTimeout(r, 0));
  const padA3 = (m: Maschine) => v(m).pads.find((p: { main: string; sub: string }) => p.main === 'A' && p.sub === '3')!;
  const da = (m: Maschine) => spur(m).notes.map((x) => !!x);

  it('ohne Anschlag bleibt alles stehen, auch wenn der Beat darüber läuft', () => {
    const f = mitLage(), vorher = da(f.m);
    expect(vorher[0] && vorher[3] && vorher[6]).toBe(true);
    lauf(f.m, 0, 0);
    lauf(f.m, 40, 40);
    lauf(f.m, 95, 95);
    lauf(f.m, 100, 4);
    expect(da(f.m)).toEqual(vorher);
  });

  it('ab dem ersten Anschlag verschwindet das Alte, davor nicht; in der nächsten Runde wieder erst ab dem Anschlag', async () => {
    const f = mitLage();
    lauf(f.m, 0, 0);
    lauf(f.m, 4, 4); // Step 0 und 3 überfahren, noch kein Anschlag
    f.lage = 5;
    padA3(f.m).down();
    await warten();
    lauf(f.m, 12, 12);
    let n = spur(f.m).notes;
    expect([!!n[0], !!n[3]]).toEqual([true, true]); // vor dem Anschlag: bleibt
    expect(n[5]).toMatchObject({ toene: [57] });
    expect([n[6], n[8], n[11]]).toEqual([null, null, null]); // danach: ersetzt
    // Neue Runde der Spur: Der Beat läuft über Step 0, 3 und die eben gespielte Note auf 5 — nichts verschwindet.
    lauf(f.m, 95, 95);
    lauf(f.m, 104, 8);
    n = spur(f.m).notes;
    expect([!!n[0], !!n[3], !!n[5]]).toEqual([true, true, true]);
    // Ein Anschlag in dieser Runde: Ab hier gilt auch die Note der letzten Runde als alt.
    lauf(f.m, 192, 0);
    f.lage = 1;
    padA3(f.m).down();
    await warten();
    lauf(f.m, 198, 6);
    n = spur(f.m).notes;
    expect(!!n[0]).toBe(true);
    expect(n[1]).toMatchObject({ toene: [57] });
    expect([n[3], n[5]]).toEqual([null, null]);
  });
});

describe('B1, B2 · Reglerbewegung aufnehmen', () => {
  it('der Regler zählt über die Steps hinweg weiter, statt auf jedem neuen Step beim Grundwert zu beginnen', () => {
    const m = aufnahme();
    expect(spur(m).knobs.FILTER).toBe(50);
    const gezeigt: number[] = [];
    for (let k = 3; k <= 8; k++) { lauf(m, k, k); rasten(m, 'DJ FILTER', 3); gezeigt.push(regler(m, 'DJ FILTER').v); }
    expect(gezeigt).toEqual([53, 56, 59, 62, 65, 68]);
    expect([3, 4, 5, 6, 7, 8].map((k) => lock(m, k))).toEqual([53, 56, 59, 62, 65, 68]);
    expect(spur(m).knobs.FILTER).toBe(50); // der Grundwert bleibt
  });

  it('ein still gehaltener Regler schreibt seinen Stand auf jeden Step, auch auf übersprungene', () => {
    const m = aufnahme();
    lauf(m, 3, 3);
    rasten(m, 'DJ FILTER', 10);
    lauf(m, 4, 4);
    lauf(m, 9, 9); // die Abfrage hat vier Steps übersprungen
    expect([3, 4, 5, 6, 7, 8, 9].map((k) => lock(m, k))).toEqual([60, 60, 60, 60, 60, 60, 60]);
    expect(regler(m, 'DJ FILTER').v).toBe(60);
    expect(lock(m, 10)).toBeUndefined();
    // Runter drehen wirkt ab dem Step, auf dem ich drehe.
    rasten(m, 'DJ FILTER', -20);
    lauf(m, 11, 11);
    expect([9, 10, 11].map((k) => lock(m, k))).toEqual([40, 40, 40]);
  });

  it('nur der gedrehte Regler schreibt; ein zweiter kommt dazu, ohne den ersten zu verlieren', () => {
    const m = aufnahme();
    lauf(m, 3, 3);
    rasten(m, 'DJ FILTER', 5);
    lauf(m, 4, 4);
    expect(lock(m, 4, 'd')).toBeUndefined();
    rasten(m, 'DECAY', -5);
    lauf(m, 6, 6);
    expect([lock(m, 6), lock(m, 6, 'd')]).toEqual([55, 95]);
    expect(lock(m, 3, 'd')).toBeUndefined();
  });

  it('beginnt die Spur von vorn, gibt ein ruhender Regler frei; wer gerade dreht, behält ihn', () => {
    const ruht = aufnahme();
    lauf(ruht, 80, 80);
    rasten(ruht, 'DJ FILTER', 10);
    lauf(ruht, 95, 95);
    lauf(ruht, 98, 2);
    expect([lock(ruht, 94), lock(ruht, 95)]).toEqual([60, 60]);
    expect([lock(ruht, 0), lock(ruht, 1), lock(ruht, 2)]).toEqual([undefined, undefined, undefined]);
    expect(regler(ruht, 'DJ FILTER').v).toBe(50);
    const dreht = aufnahme();
    lauf(dreht, 95, 95);
    rasten(dreht, 'DJ FILTER', 10);
    lauf(dreht, 97, 1);
    expect([lock(dreht, 95), lock(dreht, 0), lock(dreht, 1)]).toEqual([60, 60, 60]);
    expect(regler(dreht, 'DJ FILTER').v).toBe(60);
  });

  it('PART: am Ende des Teils endet die Aufnahme, die Steps bis dahin tragen den Stand, die neue Runde nicht', () => {
    const m = aufnahme({ recLen: 4 });
    const teil = m.teilLaenge(m.state.teil);
    lauf(m, teil - 6, 90);
    rasten(m, 'DJ FILTER', 10);
    lauf(m, teil + 1, 1);
    expect(m.state.rec).toBe(false);
    expect([91, 93, 95].map((k) => lock(m, k))).toEqual([60, 60, 60]);
    expect([lock(m, 0), lock(m, 1)]).toEqual([undefined, undefined]);
  });

  it('eine Aufnahme mit Reglerbewegung ist eine Rückgängig-Stufe', () => {
    const m = aufnahme();
    lauf(m, 3, 3);
    rasten(m, 'DJ FILTER', 10);
    lauf(m, 20, 20);
    m.setState({ playing: false, rec: false });
    m.geste();
    m.zurueck();
    expect([3, 10, 20].map((k) => lock(m, k))).toEqual([undefined, undefined, undefined]);
  });
});

describe('B5, B6 · ohne REC läuft der Regler mit, SET löscht die Bewegung', () => {
  function mitBewegung() {
    const m = aufnahme();
    lauf(m, 3, 3);
    rasten(m, 'DJ FILTER', 20);
    lauf(m, 8, 8);
    m.setState({ rec: false });
    return m;
  }

  it('der Regler zeigt beim Abspielen den aufgenommenen Wert, sonst den Grundwert', () => {
    const m = mitBewegung();
    lauf(m, 5, 5);
    expect(regler(m, 'DJ FILTER').v).toBe(70);
    lauf(m, 12, 12);
    expect(regler(m, 'DJ FILTER').v).toBe(50);
    m.setState({ playing: false });
    expect(regler(m, 'DJ FILTER').v).toBe(50);
  });

  it('ein Dreh auf einem Step mit Bewegung ändert nichts und fragt; SET löscht die Bewegung dieses Reglers', () => {
    const m = mitBewegung();
    lauf(m, 5, 5);
    rasten(m, 'DJ FILTER', 1);
    expect(spur(m).knobs.FILTER).toBe(50);
    expect(lock(m, 5)).toBe(70);
    expect(m.state.moveFrage).toMatchObject({ spur: 8, keys: ['f'] });
    // Die Frage steht im Display und wird nicht vom Namen des Reglers verdeckt.
    expect(m.state.toast).toEqual({ l: 'DJ FILTER HAS A MOVE', v: 'SET CLEARS IT' });
    v(m).toggle();
    expect(m.state.moveFrage).toBeFalsy();
    expect([3, 5, 8].map((k) => lock(m, k))).toEqual([undefined, undefined, undefined]);
    expect((m.state.toast as unknown as { v: string }).v).toBe('MOVE CLEARED');
  });

  it('auch mit eingerastetem SHIFT (SHAPE, MASTER) löscht SET die Bewegung, statt rückgängig zu machen', () => {
    const m = mitBewegung();
    m.setState({ shift: true });
    lauf(m, 5, 5);
    rasten(m, 'DJ FILTER', 1);
    expect(m.state.moveFrage).toBeTruthy();
    const noten = spur(m).notes;
    m.geste(); // jede Berührung beginnt eine neue Stufe von RÜCKGÄNGIG
    v(m).toggle();
    expect([3, 5, 8].map((k) => lock(m, k))).toEqual([undefined, undefined, undefined]);
    expect(spur(m).notes.map((x) => !!x)).toEqual(noten.map((x) => !!x));
    // SHIFT + SET danach holt die Bewegung zurück.
    m.geste();
    v(m).toggle();
    expect(lock(m, 5)).toBe(70);
  });

  it('die Frage endet mit jedem anderen Schritt; ein Dreh ohne Bewegung stellt den Grundwert', () => {
    for (const schritt of [{ sel: 3 }, { page: 'note' }, { playing: false }, { cursor: 9 }, { rec: true }, { view: 'alle' }]) {
      const m = mitBewegung();
      lauf(m, 5, 5);
      rasten(m, 'DJ FILTER', 1);
      expect(m.state.moveFrage).toBeTruthy();
      m.setState(schritt);
      expect([Object.keys(schritt)[0], m.state.moveFrage]).toEqual([Object.keys(schritt)[0], null]);
    }
    const m = mitBewegung();
    lauf(m, 12, 12);
    rasten(m, 'DJ FILTER', 4);
    expect(spur(m).knobs.FILTER).toBe(54);
    expect(m.state.moveFrage).toBeFalsy();
  });
});
