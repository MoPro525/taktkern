// F11 · die Pedale (Regeln P1–P7; Willi 2026-11-27: „Ja, so bauen“, „Ja, weiter so“, „Ja, eigene Seite“): OCTAVE FUZZ,
// RING MOD, ENV FILTER, HARD DRIVE, SWELL. Sie liegen auf einer eigenen Pad-Seite (PEDALS ▸ unten rechts in FX und in
// MASTER): auf jeder Spur außer VOCALS, auf den Drum-Spuren daneben für alle Drums zusammen, in MASTER für die Summe. Der
// erste Tipp zeigt die Regler, der zweite schaltet. Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, PEDALE, pedaleEinsetzen, pedalMixEinsetzen, PRESETS, MASTER_FX, spurFxListe, VOCALS, type JsBefehl, type Zustand } from './musik';
import { auszug, einsetzen } from './projekt';
import { taste, v } from './bedien-hilfe';

type Z = Record<string, unknown>;
type Pad = { main: string; tag: string; rahmen?: number; down: () => void };

const z = (m: Maschine) => m.state as unknown as Zustand;
const pads = (m: Maschine) => v(m).pads as Pad[];
const pad = (m: Maschine, name: string) => pads(m).find((p) => p.main === name);
const regler = (m: Maschine) => v(m).encs.map((e: { label: string; val: string }) => e.label + '=' + e.val);
const drehen = (m: Maschine, label: string, wert: number) => v(m).encs.find((e: { label: string }) => e.label === label)!.change({ target: { value: String(wert) } });
const FUZZ = PEDALE[0];
const NR = PRESETS.findIndex((p) => p.name === FUZZ.preset);

/** Demo, Funktion FX auf Spur `sel` (0 = Kick, 8 = Bass), SEITE auf MODE; `pedale` = die Pad-Seite der Pedale ist offen. */
function geraet(sel: number, pedale = true) {
  const m: Maschine = new Maschine({ spurFx: (s: number) => spurFxListe(m.state.tracks[s].sound, s, m.state.tracks[s].chain), vorhoeren: () => undefined, spielen: () => undefined });
  m.setState({ sel });
  taste(m, 'FX');
  m.setState({ page: 'modus' }); // der SEITE-Schieber ist auf MODE angekommen (am Gerät fährt ihn der Motorfader)
  m.geste();
  if (pedale) pad(m, 'PEDALS ▸')!.down();
  return m;
}
/** Befehle, die eine Handlung beim Motor auslöst. */
function befehle(m: Maschine, tun: () => void): JsBefehl[] {
  const alt = z(m);
  tun();
  return befehleAus(alt, z(m));
}
const pedalBefehle = (b: JsBefehl[]) => b.filter((x) => x.art === 'pedal' || x.art === 'drumPedal');

describe('F11 · die Pad-Seite der Pedale in FX', () => {
  it('unten rechts steht PEDALS ▸ auf jeder Spur außer VOCALS; die Effekte kommen mit 15 Pads aus', () => {
    for (const sel of [0, 3, 8, 11]) {
      const m = geraet(sel, false), namen = pads(m).map((p) => p.main);
      expect(namen[15], 'Spur ' + (sel + 1)).toBe('PEDALS ▸');
      for (const p of PEDALE) expect(namen, p.summe).not.toContain(p.summe); // Pedale stehen nie zwischen den Effekten
    }
    const m = geraet(8, false);
    const tracks = m.state.tracks.slice();
    tracks[8] = { ...tracks[8], sound: VOCALS };
    m.setState({ tracks });
    expect(pad(m, 'PEDALS ▸')).toBeUndefined();
    // Über alle Klänge der Bibliothek passt die Liste der Effekte auf 15 Pads.
    for (const p of PRESETS) expect(p.ziel.includes('vocals') || !PEDALE.some((x) => x.preset === p.name) || p.ziel.length === 0, p.name).toBe(true);
  });

  it('der Tipp zeigt die fünf Pedale der Spur, auf einer Drum-Spur darunter dieselben für alle Drums; ‹ EFFECTS führt zurück', () => {
    const bass = geraet(8);
    expect(pads(bass).map((p) => p.main)).toEqual(['OCTAVE FUZZ', 'RING MOD', 'ENV FILTER', 'HARD DRIVE', 'SWELL', ...Array(10).fill('—'), '‹ EFFECTS']);
    const kick = geraet(0);
    expect(pads(kick).map((p) => p.main)).toEqual([
      'OCTAVE FUZZ', 'RING MOD', 'ENV FILTER', 'HARD DRIVE', 'SWELL', '—', '—', '—',
      'FUZZ DRUMS', 'RING DRUMS', 'FILTER DRUMS', 'DRIVE DRUMS', 'SWELL DRUMS', '—', '—', '‹ EFFECTS',
    ]);
    expect(pads(kick).slice(8, 13).every((p) => p.tag === 'ALL DRUMS')).toBe(true);
    pad(kick, '‹ EFFECTS')!.down();
    expect(pads(kick)[0].main).toBe('FATTER KICK');
    expect(kick.state.pedalPads).toBe(false);
  });

  it('die Seite bleibt beim Spurwechsel und endet mit der Funktion (Lehre E2/E3)', () => {
    const m = geraet(8);
    m.setState({ sel: 9 });
    expect(pads(m)[0].main).toBe('OCTAVE FUZZ');
    taste(m, 'PLAY');
    expect(m.state.pedalPads).toBe(false);
    taste(m, 'FX');
    expect(pads(m)[15].main).toBe('PEDALS ▸');
  });
});

describe('F11 · ein Pedal auf einer Spur', () => {
  it('P3: der erste Tipp schaltet an und zeigt die Regler, der zweite schaltet aus', () => {
    const m = geraet(8);
    const an = befehle(m, () => pad(m, 'OCTAVE FUZZ')!.down());
    expect(m.state.tracks[8].chain).toEqual([FUZZ.preset]);
    expect(regler(m)).toEqual(['GAIN=60', 'TONE=50', 'OCTAVE=50', 'MIX=100%']);
    expect(pad(m, 'OCTAVE FUZZ')).toMatchObject({ tag: 'ON', rahmen: 3 });
    expect(v(m).pageName).toBe('OCTAVE FUZZ');
    expect([v(m).ctxLeft, v(m).ctxRight]).toEqual(['TONE: MIDS ◂ ▸ SCOOP', 'ON']);
    // Er belegt einen Platz der Kette; die Regler stehen in Grundstellung, darum geht dafür noch nichts an den Motor.
    expect(an.filter((x) => x.art === 'kette')).toEqual([{ art: 'kette', teil: 0, spur: 8, plaetze: [[NR, 1], [null, 1], [null, 1]] }]);
    expect(pedalBefehle(an)).toEqual([]);
    pad(m, 'OCTAVE FUZZ')!.down();
    expect(m.state.tracks[8].chain).toEqual([]);
    expect(m.state.fxSeite).toBeNull();
    expect(regler(m)[0]).toBe('FX 1=—');
  });

  it('jedes Pedal hat seine Regler, seine Kontextzeile und sein Preset; die Werte gehen als 0–1 an den Motor', () => {
    const erwartet: Record<string, string[]> = {
      fuzz: ['GAIN=60', 'TONE=50', 'OCTAVE=50', 'MIX=100%'],
      ring: ['FREQ=271 HZ', 'RATE=0.5 HZ', 'DEPTH=0', 'MIX=100%'],
      huellfilter: ['SENS=70', 'CUTOFF=210 HZ', 'RESO=60', 'MIX=100%'],
      hart: ['DRIVE=60', 'FILTER=4.0 KHZ', '—=', 'MIX=100%'],
      schwell: ['ATTACK=126 MS', 'SENS=50', '—=', 'MIX=100%'],
    };
    for (const [i, p] of PEDALE.entries()) {
      const m = geraet(8);
      const an = befehle(m, () => pad(m, p.summe)!.down());
      expect(regler(m), p.id).toEqual(erwartet[p.id]);
      expect(v(m).ctxLeft, p.id).toBe(p.hinweis);
      expect(an.filter((x) => x.art === 'kette'), p.id).toEqual([{ art: 'kette', teil: 0, spur: 8, plaetze: [[NR + i, 1], [null, 1], [null, 1]] }]);
      // Der erste Regler auf 90: nur dieses Pedal dieser Spur in diesem Teil.
      expect(pedalBefehle(befehle(m, () => drehen(m, p.regler[0], 90))), p.id)
        .toEqual([{ art: 'pedal', pedal: p.id, ort: 'spur', teil: 0, spur: 8, werte: [0.9, p.grund[1] / 100, p.grund[2] / 100] }]);
      expect(m.state.tracks[8].pedale).toEqual({ [p.id]: [90, p.grund[1], p.grund[2]] });
      // MIX ist die Menge des Platzes.
      expect(befehle(m, () => drehen(m, 'MIX', 40))).toEqual([{ art: 'kette', teil: 0, spur: 8, plaetze: [[NR + i, 0.4], [null, 1], [null, 1]] }]);
      // Namen passen: höchstens sieben Zeichen am Regler, Werte ebenso.
      for (const e of v(m).encs as { label: string; val: string }[]) { expect(e.label.length, e.label).toBeLessThanOrEqual(7); expect(e.val.length, e.val).toBeLessThanOrEqual(7); }
    }
  });

  it('die Werte im Display nennen an den Enden die echten Grenzen', () => {
    const ende = (id: string, k: number) => { const p = PEDALE.find((x) => x.id === id)!; return [p.zeigen[k](0), p.zeigen[k](100)]; };
    expect(ende('ring', 0)).toEqual(['30 HZ', '4.0 KHZ']);
    expect(ende('ring', 1)).toEqual(['0.1 HZ', '25 HZ']);
    expect(ende('huellfilter', 1)).toEqual(['80 HZ', '2.0 KHZ']);
    expect(ende('hart', 1)).toEqual(['500 HZ', '16 KHZ']);
    expect(ende('schwell', 0)).toEqual(['20 MS', '2.0 S']);
  });

  it('an, aber die Regler sind nicht zu sehen: der Tipp zeigt sie wieder, statt auszuschalten', () => {
    const m = geraet(8);
    pad(m, 'RING MOD')!.down();
    pad(m, 'SWELL')!.down(); // das nächste Pedal: seine Regler
    expect(m.state.tracks[8].chain).toEqual(['Ring Mod', 'Swell']);
    expect(regler(m)[0]).toBe('ATTACK=126 MS');
    pad(m, 'RING MOD')!.down();
    expect(m.state.tracks[8].chain).toEqual(['Ring Mod', 'Swell']);
    expect(regler(m)[0]).toBe('FREQ=271 HZ');
    // Ein leeres Pad beendet die Regler-Seite; die Mengen der Kette stehen wieder auf den Reglern.
    pads(m)[6].down();
    expect(regler(m)).toEqual(['FX 1=100%', 'FX 2=100%', 'FX 3=—', '—=—']);
  });

  it('P5: die Regler gehören wie die übrigen Effekte der Spur zum Teil; jede Spur hat eigene', () => {
    const m = geraet(8);
    pad(m, 'OCTAVE FUZZ')!.down();
    drehen(m, 'GAIN', 15);
    const b = befehle(m, () => m.teilAktion('NEW PART'));
    expect(m.state.teil).toBe(1);
    // Der neue Teil übernimmt die Einstellungen der Spuren, auch die des Pedals — und kann sie danach für sich ändern.
    // (Die Demo hat zwei Teile; der alte zweite rückt auf Platz 3 und wird dem Motor dort neu gemeldet.)
    expect(pedalBefehle(b).filter((x) => x.art === 'pedal' && x.spur === 8 && x.teil === 1 && x.pedal === 'fuzz')).toEqual([{ art: 'pedal', pedal: 'fuzz', ort: 'spur', teil: 1, spur: 8, werte: [0.15, 0.5, 0.5] }]);
    expect(regler(m)[0]).toBe('GAIN=15'); // die Regler-Seite steht noch
    expect(pedalBefehle(befehle(m, () => drehen(m, 'GAIN', 70)))).toEqual([{ art: 'pedal', pedal: 'fuzz', ort: 'spur', teil: 1, spur: 8, werte: [0.7, 0.5, 0.5] }]);
    m.setState(m.teilPatch(0));
    expect(m.state.tracks[8].pedale).toEqual({ fuzz: [15, 50, 50] });
    m.setState({ sel: 9 });
    pad(m, 'OCTAVE FUZZ')!.down();
    expect(regler(m)).toEqual(['GAIN=60', 'TONE=50', 'OCTAVE=50', 'MIX=100%']);
  });

  it('die Regler-Seite endet auf jedem Weg: andere Spur, andere Funktion, andere Ansicht, SEITE (Lehre E2/E3)', () => {
    for (const schritt of [{ sel: 3 }, { padMode: 'spiel' }, { view: 'alle' }, { page: 'klang' }]) {
      const m = geraet(8);
      pad(m, 'ENV FILTER')!.down();
      expect(m.state.fxSeite).toEqual({ spur: 8, name: 'Env Filter' });
      m.setState(schritt);
      expect(m.state.fxSeite, JSON.stringify(schritt)).toBeNull();
    }
  });

  it('sind alle drei Plätze belegt, schaltet der Tipp nichts ein; das Display sagt MAX 3', () => {
    const m = geraet(8);
    for (const n of ['OCTAVE FUZZ', 'RING MOD', 'ENV FILTER']) pad(m, n)!.down();
    expect(m.state.tracks[8].chain.length).toBe(3);
    pad(m, 'HARD DRIVE')!.down();
    expect(m.state.tracks[8].chain).not.toContain('Hard Drive');
    expect(m.state.fxSeite).toBeNull();
    expect(m.state.toast).toEqual({ l: 'TRACK FX', v: 'MAX 3' });
  });
});

describe('F11 · ein Pedal auf allen Drums zusammen', () => {
  it('Tipp schaltet an und zeigt die Regler; es belegt keinen Platz der Spur und gilt auf jeder Drum-Spur', () => {
    const m = geraet(0);
    const an = befehle(m, () => pad(m, 'FUZZ DRUMS')!.down());
    expect(m.state.tracks[0].chain).toEqual([]);
    expect(an).toEqual([{ art: 'drumPedal', pedal: 'fuzz', menge: 1 }]);
    expect(regler(m)).toEqual(['GAIN=60', 'TONE=50', 'OCTAVE=50', 'MIX=100%']);
    expect(v(m).pageName).toBe('FUZZ DRUMS');
    expect(befehle(m, () => drehen(m, 'OCTAVE', 20))).toEqual([{ art: 'pedal', pedal: 'fuzz', ort: 'drums', werte: [0.6, 0.5, 0.2] }]);
    expect(befehle(m, () => drehen(m, 'MIX', 35))).toEqual([{ art: 'drumPedal', pedal: 'fuzz', menge: 0.35 }]);
    // Auf einer anderen Drum-Spur dasselbe Pad mit denselben Werten.
    m.setState({ sel: 3 });
    expect(pad(m, 'FUZZ DRUMS')).toMatchObject({ rahmen: 0 });
    pad(m, 'FUZZ DRUMS')!.down(); // an, Regler nicht zu sehen → zeigt sie
    expect(regler(m)).toEqual(['GAIN=60', 'TONE=50', 'OCTAVE=20', 'MIX=35%']);
    // Der zweite Tipp schaltet aus und merkt sich den MIX.
    expect(befehle(m, () => pad(m, 'FUZZ DRUMS')!.down())).toEqual([{ art: 'drumPedal', pedal: 'fuzz', menge: 0 }]);
    expect(m.state.fxSeite).toBeNull();
    expect(befehle(m, () => pad(m, 'FUZZ DRUMS')!.down())).toEqual([{ art: 'drumPedal', pedal: 'fuzz', menge: 0.35 }]);
  });

  it('jedes Pedal hat dort eigene Regler, getrennt von denen der Spur', () => {
    for (const p of PEDALE) {
      const m = geraet(0);
      expect(befehle(m, () => pad(m, p.drums)!.down())).toEqual([{ art: 'drumPedal', pedal: p.id, menge: 1 }]);
      expect(v(m).pageName).toBe(p.drums);
      expect(befehle(m, () => drehen(m, p.regler[1], 5))).toEqual([{ art: 'pedal', pedal: p.id, ort: 'drums', werte: [p.grund[0] / 100, 0.05, p.grund[2] / 100] }]);
      expect(m.state.tracks[0].pedale).toBeUndefined();
      expect(m.state.pedaleDrums).toEqual({ [p.id]: [p.grund[0], 5, p.grund[2]] });
    }
  });

  it('MIX auf 0 gedreht ist aus', () => {
    const m = geraet(0);
    pad(m, 'SWELL DRUMS')!.down();
    drehen(m, 'MIX', 0);
    expect(m.state.drumPedal.schwell).toBe(0);
    expect(regler(m)[3]).toBe('MIX=OFF');
    expect(v(m).ctxRight).toBe('OFF');
  });
});

describe('F11 · die Pedale in MASTER', () => {
  function master(pedale = true) {
    const m = new Maschine({});
    m.setState({ padMode: 'master', view: 'spur', page: 'modus', shift: true });
    m.geste();
    if (pedale) pad(m, 'PEDALS ▸')!.down();
    return m;
  }
  const summenNr = (name: string) => MASTER_FX.indexOf(name);

  it('die erste Seite zeigt die zehn Summen-Effekte, REVERB, ECHO und unten rechts PEDALS ▸; dahinter die fünf Pedale', () => {
    const m = master(false);
    expect(pads(m).map((p) => p.main)).toEqual(['GLUE', 'WARMER', 'BRIGHTER', 'VINYL', 'WIDER', 'LOUDER', 'BASS MONO', 'TAPE', 'AIR', 'MAXIMIZER', '', '', 'REVERB', 'ECHO', '', 'PEDALS ▸']);
    pad(m, 'PEDALS ▸')!.down();
    expect(pads(m).map((p) => p.main)).toEqual(['OCTAVE FUZZ', 'RING MOD', 'ENV FILTER', 'HARD DRIVE', 'SWELL', ...Array(10).fill(''), '‹ MASTER']);
    pad(m, '‹ MASTER')!.down();
    expect(pads(m)[0].main).toBe('GLUE');
  });

  it('Tipp schaltet an und zeigt die Regler; MIX ist die Menge des Summen-Effekts', () => {
    for (const p of PEDALE) {
      const m = master();
      const an = befehle(m, () => pad(m, p.summe)!.down());
      expect(m.state.masterFx).toEqual([{ n: p.summe, m: 100 }]);
      expect(m.state.masterSeite).toBe(p.id);
      expect(an).toEqual([{ art: 'summe', plaetze: [[summenNr(p.summe), 1], [null, 1], [null, 1], [null, 1]] }]);
      expect(regler(m)[0].startsWith(p.regler[0] + '=')).toBe(true);
      expect(regler(m)[3]).toBe('MIX=100%');
      expect(pad(m, p.summe)).toMatchObject({ tag: 'ON', rahmen: 3 });
      expect(v(m).pageName).toBe('MODE · ' + p.summe);
      expect([v(m).ctxLeft, v(m).ctxRight]).toEqual([p.hinweis, 'ON']);
      expect(befehle(m, () => drehen(m, p.regler[1], 80))).toEqual([{ art: 'pedal', pedal: p.id, ort: 'summe', werte: [p.grund[0] / 100, 0.8, p.grund[2] / 100] }]);
      expect(befehle(m, () => drehen(m, 'MIX', 25))).toEqual([{ art: 'summe', plaetze: [[summenNr(p.summe), 0.25], [null, 1], [null, 1], [null, 1]] }]);
      // Die Liste der Summen-Effekte bleibt im Display stehen.
      expect((v(m) as unknown as { listRows: { name: string; tag: string }[] }).listRows[0]).toMatchObject({ name: p.summe, tag: '25%' });
      // Zweiter Tipp: aus, die Regler zeigen wieder die Mengen.
      pad(m, p.summe)!.down();
      expect(m.state.masterFx).toEqual([]);
      expect(m.state.masterSeite).toBeNull();
      expect(regler(m)[0]).toBe('MASTER 1=—');
    }
  });

  it('an, aber die Regler sind nicht zu sehen (REVERB offen): der Tipp zeigt sie', () => {
    const m = master();
    pad(m, 'RING MOD')!.down();
    pad(m, '‹ MASTER')!.down();
    pad(m, 'REVERB')!.down();
    expect(m.state.masterSeite).toBe('hall');
    pad(m, 'PEDALS ▸')!.down();
    pad(m, 'RING MOD')!.down();
    expect(m.state.masterSeite).toBe('ring');
    expect(m.state.masterFx.length).toBe(1);
  });

  it('höchstens vier Summen-Effekte: der fünfte bleibt aus', () => {
    const m = master(false);
    for (const n of ['GLUE', 'WARMER', 'BRIGHTER', 'VINYL']) pad(m, n)!.down();
    pad(m, 'PEDALS ▸')!.down();
    pad(m, 'OCTAVE FUZZ')!.down();
    expect(m.state.masterFx.map((x) => x.n)).toEqual(['GLUE', 'WARMER', 'BRIGHTER', 'VINYL']);
    expect(m.state.masterSeite).toBeNull();
    expect(m.state.toast).toEqual({ l: 'MASTER', v: 'MAX 4' });
  });

  it('andere Funktion beendet Regler-Seite und Pad-Seite', () => {
    const m = master();
    pad(m, 'SWELL')!.down();
    taste(m, 'PLAY');
    expect([m.state.masterSeite, m.state.pedalPads]).toEqual([null, false]);
  });
});

describe('F11 · Speichern, Laden und Bestand', () => {
  it('ein Projekt ohne Pedale schickt nichts dafür (der Motor steht nach LEEREN in Grundstellung)', () => {
    expect(pedalBefehle(befehleAus(null, z(new Maschine({}))))).toEqual([]);
  });

  it('der ganze Stand schickt, was von der Grundstellung abweicht', () => {
    const m = geraet(8);
    pad(m, 'OCTAVE FUZZ')!.down();
    drehen(m, 'GAIN', 100);
    m.setState({ drumPedal: { ring: 50, hart: 0 }, pedaleDrums: { ring: [10, 20, 30] }, pedaleMaster: { schwell: [40, 50, 0], huellfilter: [1, 2, 3] } });
    expect(pedalBefehle(befehleAus(null, z(m)))).toEqual([
      { art: 'pedal', pedal: 'fuzz', ort: 'spur', teil: 0, spur: 8, werte: [1, 0.5, 0.5] },
      { art: 'pedal', pedal: 'ring', ort: 'drums', werte: [0.1, 0.2, 0.3] },
      { art: 'drumPedal', pedal: 'ring', menge: 0.5 },
      { art: 'pedal', pedal: 'huellfilter', ort: 'summe', werte: [0.01, 0.02, 0.03] },
    ]);
  });

  it('Speichern und Laden behalten alles; Unsinn in der Datei wird zur Grundstellung', () => {
    const m = geraet(8);
    pad(m, 'ENV FILTER')!.down();
    drehen(m, 'RESO', 5);
    m.setState({ drumPedal: { fuzz: 45 }, drumPedalMerk: { fuzz: 45, ring: 80 }, pedaleDrums: { fuzz: [10, 20, 30] }, pedaleMaster: { hart: [1, 2, 0] }, masterFx: [{ n: 'HARD DRIVE', m: 70 }] });
    const vorlage = new Maschine({}).state as unknown as Z;
    const neu = einsetzen(vorlage, JSON.stringify(auszug(m.state as unknown as Z))) as unknown as Zustand & { drumPedalMerk: Z };
    expect(neu.tracks[8].pedale).toEqual({ huellfilter: [70, 30, 5] });
    expect(neu.tracks[8].chain).toEqual(['Env Filter']);
    expect([neu.drumPedal, neu.drumPedalMerk, neu.pedaleDrums, neu.pedaleMaster]).toEqual([{ fuzz: 45 }, { fuzz: 45, ring: 80 }, { fuzz: [10, 20, 30] }, { hart: [1, 2, 0] }]);
    expect(neu.masterFx).toEqual([{ n: 'HARD DRIVE', m: 70 }]);
    expect(pedaleEinsetzen({ fuzz: [250, -4, 'x'], wah: [1, 2, 3], ring: 7, hart: [] })).toEqual({ fuzz: [100, 0, 50], hart: [60, 60, 0] });
    for (const roh of [null, 'x', 7, [], {}]) expect(pedaleEinsetzen(roh)).toBeUndefined();
    expect(pedalMixEinsetzen({ fuzz: 250, ring: 'x', wah: 5, schwell: 12.4 })).toEqual({ fuzz: 100, schwell: 12 });
    const d = JSON.parse(JSON.stringify(auszug(m.state as unknown as Z))) as { projekt: Z };
    Object.assign(d.projekt, { drumPedal: 'laut', drumPedalMerk: [], pedaleDrums: 7, pedaleMaster: { fuzz: [999] } });
    const kaputt = einsetzen(vorlage, JSON.stringify(d)) as unknown as Zustand & { drumPedalMerk: Z };
    expect([kaputt.drumPedal, kaputt.drumPedalMerk, kaputt.pedaleDrums, kaputt.pedaleMaster]).toEqual([{}, {}, {}, { fuzz: [100, 50, 50] }]);
  });

  it('jedes Pedal hat sein Spur-Preset und sein Summen-Preset in der Datei, in der Reihenfolge der Pads', () => {
    expect(PRESETS.slice(NR).map((p) => p.name)).toEqual(PEDALE.map((p) => p.preset));
    expect(MASTER_FX.slice(-PEDALE.length)).toEqual(PEDALE.map((p) => p.summe));
    expect(PEDALE.map((p) => p.id)).toEqual(['fuzz', 'ring', 'huellfilter', 'hart', 'schwell']); // wie `Pedal::ALLE` im Motor
  });
});
