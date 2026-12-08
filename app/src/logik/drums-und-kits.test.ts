// Bedienung · DRUMS, Kit-Pads, Kick-Spuren, Drums zusammenkleben, eigene Kits, Drum-Listen.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it } from 'vitest';
import { zeileVonEigenemKit } from './klanglisten';
import type { Stand } from './typen';
import { Maschine } from './maschine';
import { befehleAus, FORM_GRUND, kennung, klangWahl, ORDNER, rolle, SOUNDS, spurFxListe, type JsBefehl, type Spur } from './musik';
import { FELDER } from './projekt';
import { F, PAD } from '../design';
import { befehle, drehen, fertig, neu, taste, v, z, kitOeffnen } from './bedien-hilfe';

// Die Funktion DRUMS gibt es seit F15 (Willi 2026-11-27) nicht mehr: PLAY zeigt auf einer Drum-Spur dieselben Kit-Pads.
describe('D3 · Kit-Pads in PLAY (Lauf 13, D15–D16)', () => {
  it('SPIEL auf einer Drum-Spur: das Kit-Pad der gewählten Spur schreibt den Schlag auf den Cursor, ein anderes wechselt nur (Willi 2026-10-25)', () => {
    const { m } = neu();
    m.setState({ sel: 0, cursor: 1 });
    let b = befehle(m, () => v(m).pads[3].down()); // Spur 4 (Hi-Hat zu), Step 2 ist leer
    expect(m.state.sel).toBe(3);
    expect(b.filter((x) => x.art === 'step')).toEqual([]);
    v(m).pads[3].up();
    b = befehle(m, () => v(m).pads[3].down());
    expect(b).toContainEqual({ art: 'step', teil: 0, spur: 3, index: 1, toene: [60], laenge: 0, velo: 100, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0 });
  });
});

describe('Lauf 13, T2 (Regeln D15–D16): 16 Pads in SPIEL auf einer Kit-Spur', () => {
  const klang = (m: Maschine, spur: number, sound: string) => m.updTrack(spur, (t: { sound: string }) => { t.sound = sound; });
  const kitAnsicht = (m: Maschine) => v(m).pads.length === 16 && v(m).pads[0].tag === 'PLAY · KIT';

  it('SPIEL auf einer Kit-Spur: 16 Pads; ein Schlag auf Spur 9–16 wählt sich, schreibt erst beim zweiten Tipp auf den Cursor, und die Kit-Pads bleiben', () => {
    const f = neu();
    klang(f.m, 14, SOUNDS.FX[0]);
    f.m.setState({ sel: 0, cursor: 2, padMode: 'spiel' });
    expect(kitAnsicht(f.m)).toBe(true);
    expect(v(f.m).pads[14].tag).toBe('PLAY · KIT');
    // Fix nach Build 23 (Willi 2026-10-25): Das Pad einer anderen Spur wechselt nur dorthin.
    let b = befehle(f.m, () => v(f.m).pads[14].down());
    expect(f.m.state.sel).toBe(14);
    expect(b.filter((x) => x.art === 'step')).toEqual([]);
    v(f.m).pads[14].up();
    b = befehle(f.m, () => v(f.m).pads[14].down());
    expect(b.some((x) => x.art === 'step' && x.spur === 14 && x.index === 2)).toBe(true);
    // Die Pads springen nicht unter dem Finger auf die 16 Lautstärken (Lauf 10, B24) — das Kit bleibt.
    expect(kitAnsicht(f.m)).toBe(true);
    expect([PAD.orange, PAD.hellorange]).toContain(v(f.m).pads[14].bg); // blitzt, danach gewählt
    v(f.m).pads[14].up();
    expect(f.losgelassen.at(-1)).toEqual([14, 57, 0]);
    // Zurück auf ein Kit-Pad der Reihe 1–2.
    v(f.m).pads[1].down();
    v(f.m).pads[1].up();
    expect(f.m.state.sel).toBe(1);
    expect(kitAnsicht(f.m)).toBe(true);
  });

  it('anders gewählt (SPUR, Rad) zeigt ein Schlag auf Spur 9–16 weiter 16 Lautstärken (Lauf 10, B24)', () => {
    const f = neu();
    klang(f.m, 12, SOUNDS.FX[0]);
    f.m.setState({ sel: 12, padMode: 'spiel' });
    expect(kitAnsicht(f.m)).toBe(false);
    expect(v(f.m).pads[0].tag).toBe('VELO');
    // Erst über ein Kit-Pad gewählt, dann über die Spurwahl weg und wieder hin: wieder die Lautstärken.
    f.m.setState({ sel: 0 });
    v(f.m).pads[12].down();
    v(f.m).pads[12].up();
    expect(kitAnsicht(f.m)).toBe(true);
    f.m.setState({ sel: 3 });
    f.m.setState({ sel: 12 });
    expect(kitAnsicht(f.m)).toBe(false);
  });

  it('Moduswechsel hin und zurück behält die Kit-Ansicht der über ein Kit-Pad gewählten Spur', () => {
    const f = neu();
    klang(f.m, 12, SOUNDS.FX[0]);
    f.m.setState({ sel: 0, padMode: 'spiel' });
    v(f.m).pads[12].down();
    v(f.m).pads[12].up();
    taste(f.m, 'MUTE');
    taste(f.m, 'PLAY');
    expect(f.m.state.sel).toBe(12);
    expect(kitAnsicht(f.m)).toBe(true);
  });

  it('jede Ansicht hat 16 Pads (eine Pad-Geometrie, D15)', () => {
    const f = neu();
    for (const t of ['PLAY', 'CHORD', 'EDIT', 'MUTE', 'KIT', 'FX', 'SOUND', 'MIX']) {
      if (t === 'KIT') kitOeffnen(f.m); else taste(f.m, t);
      expect(v(f.m).pads.length).toBe(16);
    }
  });
});

describe('Lauf 6, T2 · Kick-Spuren für das Pumpen (K7)', () => {
  it('Demo: Spur 1 (Kick-Teil) ist Kick-Spur; Klangwechsel ändert die Maske', () => {
    const { m } = neu();
    const k = (b: JsBefehl[]) => b.filter((x) => x.art === 'kickSpuren');
    // Lauf 9: je Teil — die Kick spielt im Demo in beiden Teilen.
    expect(k(befehleAus(null, z(m)))).toEqual([0, 1].map((teil) => ({ art: 'kickSpuren', teil, maske: 1 })));
    // T1: Der Klang gehört dem Teil — nur Teil 1 verliert seine Kick.
    expect(k(befehle(m, () => m.updTrack(0, (t: { sound: string }) => { t.sound = SOUNDS.BASS[0]; })))).toEqual([{ art: 'kickSpuren', teil: 0, maske: 0 }]);
    // Snare-Teil auf Spur 2 → keine Kick: Maske bleibt 0, kein neuer Befehl
    const snare = SOUNDS.DRUMS.find((n) => rolle(n, 1) === 'snare')!;
    expect(k(befehle(m, () => m.updTrack(1, (t: { sound: string }) => { t.sound = snare; })))).toEqual([]);
  });

  it('Prüfbefund 5: leere oder stumme Kick-Spur zählt nicht (dann Zählzeit)', () => {
    const { m } = neu();
    const k = (b: JsBefehl[]) => b.filter((x) => x.art === 'kickSpuren');
    expect(k(befehle(m, () => m.updTrack(0, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); })))).toEqual([{ art: 'kickSpuren', teil: 0, maske: 0 }]);
    const { m: m2 } = neu();
    const stumm = m2.state.teile.map((x, i) => (i === m2.state.teil ? { ...x, mute: { ...x.mute, 0: true } } : x));
    expect(k(befehle(m2, () => m2.setState({ teile: stumm })))).toEqual([{ art: 'kickSpuren', teil: 0, maske: 0 }]);
  });
});

describe('Lauf 6, T3 · „Drums zusammenkleben“ als Kit-Einstellung (K6)', () => {
  function mitFx() {
    const m: Maschine = new Maschine({
      spurFx: (s: number) => spurFxListe(m.state.tracks[s].sound, s, m.state.tracks[s].chain ?? []),
    });
    return m;
  }
  const kl = (b: JsBefehl[]) => b.filter((x) => x.art === 'drumKleber');

  it('auf jeder Drum-Spur mit Hinweis ALLE DRUMS; Tipp schaltet für alle, belegt keinen Platz der Spur', () => {
    const m = mitFx();
    m.setState({ sel: 2 });
    taste(m, 'FX');
    const pad = () => v(m).pads.find((p: { main: string }) => p.main === 'GLUE DRUMS')!;
    expect(pad().tag).toBe('ALL DRUMS');
    expect(kl(befehle(m, () => pad().down()))).toEqual([{ art: 'drumKleber', menge: 1 }]);
    expect(m.state.tracks[2].chain).toEqual([]);
    m.setState({ sel: 5 }); // andere Drum-Spur: dort ebenfalls an
    expect(pad().bg).not.toBe(v(m).pads.find((p: { main: string }) => p.main !== 'GLUE DRUMS' && p.main !== '—')!.bg);
    expect(kl(befehle(m, () => pad().down()))).toEqual([{ art: 'drumKleber', menge: 0 }]);
  });

  it('MODUS-Regler 4 = Menge; auf Melodie-Spuren weder Pad noch Regler', () => {
    const m = mitFx();
    m.setState({ sel: 0 });
    taste(m, 'FX');
    v(m).onPageSlide({ target: { value: '5' } });
    expect(kl(befehle(m, () => drehen(m, 'GLUE', 40)))).toEqual([{ art: 'drumKleber', menge: 0.4 }]);
    m.setState({ sel: 8 });
    expect(v(m).pads.some((p: { main: string }) => p.main === 'GLUE DRUMS')).toBe(false);
    expect(v(m).encs[3].label).toBe('—');
  });

  it('Lauf 7, T2: Pad merkt sich die Menge beim Ausschalten und stellt sie beim Einschalten wieder her', () => {
    const m = mitFx();
    m.setState({ sel: 0 });
    taste(m, 'FX');
    v(m).onPageSlide({ target: { value: '5' } });
    const pad = () => v(m).pads.find((p: { main: string }) => p.main === 'GLUE DRUMS')!;
    expect(kl(befehle(m, () => drehen(m, 'GLUE', 35)))).toEqual([{ art: 'drumKleber', menge: 0.35 }]);
    expect(kl(befehle(m, () => pad().down()))).toEqual([{ art: 'drumKleber', menge: 0 }]);
    expect(kl(befehle(m, () => pad().down()))).toEqual([{ art: 'drumKleber', menge: 0.35 }]);
    // Regler auf 0 = aus; danach stellt das Pad die zuletzt gedrehte Menge wieder her.
    drehen(m, 'GLUE', 60);
    drehen(m, 'GLUE', 0);
    expect(kl(befehle(m, () => pad().down()))).toEqual([{ art: 'drumKleber', menge: 0.6 }]);
    expect(FELDER).toContain('kleberMerk');
  });
});

describe('Lauf 7, T15 · KIT-Seite und eigene Kits (D4)', () => {
  const kitSeite = (m: Maschine, sel = 0) => {
    m.setState({ sel });
    kitOeffnen(m); // KIT
    m.setState({ page: 'modus' });
  };
  // Lauf 9, T11: Der Kit-Editor ist in FORMEN (Abschnitte auf MODUS); DECAY/DJ-FILTER auf KLANG, LAUTST. auf SPUR. PAN
  // kommt in T12 auf MIX — bis dahin setzt der Test das Spurfeld direkt. Danach zurück in den Modus von vorher.
  const kdrehen = (m: Maschine, label: string, wert: number) => {
    if (label === 'PAN') { m.updTrack(m.state.sel, (t) => { t.pan = wert; }); return; }
    const vorher = { padMode: m.state.padMode, page: m.state.page };
    const ziele: object[] = [...[0, 1, 2, 3, 4, 5].map((formAb) => ({ padMode: 'formen', page: 'modus', formAb })), { page: 'klang' }, { page: 'spur' }];
    for (const z of ziele) {
      m.setState(z);
      const e = v(m).encs.find((x: { label: string }) => x.label === label)!;
      if (e) { e.change({ target: { value: String(wert) } }); m.setState(vorher); return; }
      m.setState(vorher);
    }
    throw new Error(`kein Regler ${label}`);
  };
  const kitSpeichern = (m: Maschine, name: string) => {
    pad(m, 'SAVE KIT');
    const ALPH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
    for (const [i, ch] of [...name].entries()) {
      if (i) v(m).next();
      v(m).onWheel({ target: { value: String(ALPH.indexOf(ch)) } });
    }
    fertig(m); // Lauf 11 (B27): FERTIG beendet, SET geht eine Stelle weiter
  };
  const pad = (m: Maschine, name: string) => v(m).pads.find((p: { main: string }) => p.main === name)!.down();

  it('LEVEL und DECAY sind die Spurwerte (eine Quelle mit SPUR-LEVEL und KLANG-DECAY)', () => {
    const { m } = neu();
    kitSeite(m, 1);
    const b = befehle(m, () => kdrehen(m, 'LEVEL', 40));
    expect(m.state.tracks[1].vol).toBe(40);
    expect(b).toContainEqual({ art: 'lautstaerke', teil: 0, spur: 1, wert: expect.closeTo(0.16, 9) });
    const d = befehle(m, () => kdrehen(m, 'DECAY', 30));
    expect(m.state.tracks[1].knobs.DECAY).toBe(30);
    expect(d).toContainEqual(expect.objectContaining({ art: 'klangformung', spur: 1, decay: 30 }));
    m.setState({ page: 'spur' });
    expect(v(m).encs.find((e: { label: string }) => e.label === 'LEVEL')!.val).toBe('40');
    taste(m, 'SHIFT'); // KIT aus (DRUMS): KLANG ist wieder die Spur-Seite
    m.setState({ page: 'klang' });
    expect(v(m).encs.find((e: { label: string }) => e.label === 'DECAY')!.val).toBe('30');
  });

  it('STIMMUNG verschiebt alle Steps der Spur im laufenden Teil (T1: FORMEN je Teil) und die Pads; PAN geht als Balance an den Motor', () => {
    const { m, vorgehoert } = neu();
    kitSeite(m, 0);
    const b = befehle(m, () => kdrehen(m, 'TUNE', -5));
    const steps = b.filter((x) => x.art === 'step' && x.spur === 0) as { toene: number[]; teil: number }[];
    expect(steps.length).toBe(4); // 4 Kicks in Teil 1; Teil 2 behält seine STIMMUNG
    expect(new Set(steps.map((x) => x.teil))).toEqual(new Set([0]));
    expect(steps.every((x) => x.toene[0] === 55)).toBe(true);
    const p = befehle(m, () => kdrehen(m, 'PAN', -25));
    expect(p).toEqual([{ art: 'pan', teil: 0, spur: 0, wert: -0.5 }]);
    // Der ganze Stand (Start, Export) trägt Pan und Stimmung mit.
    const alles = befehleAus(null, z(m));
    expect(alles).toContainEqual({ art: 'pan', teil: 0, spur: 0, wert: -0.5 });
    // VORHÖREN klingt (vorher nur eine Meldung).
    pad(m, 'PREVIEW');
    expect(vorgehoert.at(-1)).toEqual([0, 57, 0, 0]);
  });

  it('SAMPLE WÄHLEN (Lauf 8, B13): alle Kit-Teile in der Ordnung der SOUND-Ordner, Start beim Teil des Slots; SET lädt hörbar', () => {
    const { m } = neu();
    kitSeite(m, 1); // SNARE
    pad(m, 'PICK SAMPLE');
    expect(m.state.overlay).toBe('samples');
    const gewaehlt = () => v(m).listRows.find((r: { bg: string }) => r.bg === F.displayHell)! as { name: string; mark: string };
    expect(gewaehlt()).toMatchObject({ name: m.state.tracks[1].sound, mark: '●' });
    expect(m.state.tracks[1].sound).toBe('Snare · Analog 808');
    // Zwischenzeilen: Unterordner (■, nicht wählbar) und Genre (D2: wählbar, „−“ offen, „+“ zu)
    v(m).onWheel({ target: { value: '1' } }); // ganz an den Anfang (0 ist die feste Zeile „‹ BACK“): „■ KICK“ wird übersprungen
    expect(v(m).listRows.slice(0, 3).map((r: { mark: string; name: string }) => r.mark + r.name)).toEqual(['‹ BACK', '■KICK', '−ANALOG 808/909']);
    expect(gewaehlt().name).toBe('ANALOG 808/909');
    v(m).next();
    expect(rolle(gewaehlt().name, 0)).toBe('kick');
    for (let i = 0; i < 400 && rolle(gewaehlt().name, 1) !== 'snare'; i++) v(m).next();
    v(m).next();
    const ziel = gewaehlt().name;
    expect(kennung(ziel, 1)).toContain('/');
    const alt = z(m);
    v(m).toggle();
    expect(klangWahl(alt, z(m))).toEqual([{ teil: 0, spur: 1, kennung: kennung(ziel, 1) }]);
  });

  it('KIT SPEICHERN legt ein eigenes Kit an; KIT LADEN stellt erst nach SET alle 8 Slots wieder her', () => {
    const { m } = neu();
    kitSeite(m, 2);
    pad(m, 'LOAD KIT');
    expect(m.state.overlay).toBe('kits'); // F25: öffnet auch ohne eigene Kits, oben die fertigen
    m.setState({ overlay: null });
    kdrehen(m, 'TUNE', 3);
    kdrehen(m, 'PAN', 10);
    kdrehen(m, 'LEVEL', 55);
    kdrehen(m, 'DECAY', 20);
    kdrehen(m, 'START', 12);
    kdrehen(m, 'DRIVE', 40);
    kdrehen(m, 'CHOKE', 1);
    kdrehen(m, 'DJ FILTER', 30);
    kitSpeichern(m, 'EINS');
    expect(m.state.kits.map((k: { name: string }) => k.name)).toEqual(['EINS']);
    expect(m.state.overlay).toBe(null);
    const felder = (t: Spur) => {
      const f = t.form as Record<string, number>;
      return [t.sound, f.tune, t.pan, t.vol, (t.knobs as { DECAY: number }).DECAY, (t.knobs as { FILTER: number }).FILTER, f.start, f.laenge, f.att, f.rev, f.drive, f.crush, f.choke];
    };
    const gespeichert = JSON.parse(JSON.stringify(m.state.tracks.slice(0, 8).map(felder)));
    expect(gespeichert[2]).toEqual([m.state.tracks[2].sound, 3, 10, 55, 20, 30, 12, 100, 0, 0, 40, 0, 1]);
    // Danach Slot verändern: anderes Teil + andere Werte.
    m.updTrack(2, (t: { sound: string }) => { t.sound = 'Snare · Analog 808'; });
    kdrehen(m, 'TUNE', -7);
    kdrehen(m, 'LEVEL', 90);
    kdrehen(m, 'DRIVE', 0);
    kdrehen(m, 'CHOKE', 0);
    pad(m, 'LOAD KIT');
    expect(m.state.overlay).toBe('kits');
    expect(m.state.tracks[2].form!.tune).toBe(-7); // Liste offen: noch nichts ersetzt
    v(m).toggle();
    expect(m.state.tracks.slice(0, 8).map(felder)).toEqual(gespeichert);
    expect(m.state.kitName).toBe('EINS');
    // Zweites Kit mit anderem Namen; gleicher Name ersetzt erst nach Nachfrage (zweites FERTIG).
    kitSpeichern(m, 'ZWEI');
    expect(m.state.kits.map((k: { name: string }) => k.name)).toEqual(['EINS', 'ZWEI']);
    kdrehen(m, 'BITCRUSH', 70);
    kitSpeichern(m, 'EINS');
    expect(m.state.overlay).toBe('name');
    expect(m.state.toast).toEqual({ l: 'REPLACE KIT EINS?', v: 'PRESS DONE AGAIN' });
    expect((m.state.kits[0] as unknown as { slots: { form: { crush: number } }[] }).slots[2].form.crush).toBe(0);
    fertig(m);
    expect(m.state.kits.map((k: { name: string }) => k.name)).toEqual(['EINS', 'ZWEI']);
    expect((m.state.kits[0] as unknown as { slots: { form: { crush: number } }[] }).slots[2].form.crush).toBe(70);
    expect(m.state.toast).toEqual({ l: 'REPLACED', v: 'EINS' });
  });

  it('Eigene Kits sind Geräte-Einstellung (projektübergreifend), unlesbare Einträge fallen weg', async () => {
    const { GERAET_FELDER, kitsEinsetzen } = await import('./projekt');
    expect(GERAET_FELDER).toContain('kits');
    expect(FELDER).not.toContain('kits');
    const slot = { sound: 'x', pan: -3.4, vol: 'laut', decay: 50, form: { tune: 40, drive: 33.3, unison: 9 } };
    const k = kitsEinsetzen([{ name: 'KIT 01', slots: Array(8).fill(slot) }, { name: 'BROKEN', slots: [] }, null]);
    expect(k).toEqual([{ name: 'KIT 01', slots: Array(8).fill({ sound: 'x', pan: -3, vol: 80, decay: 50, filter: 50, form: { ...FORM_GRUND, tune: 24 /* Hotfix B43: STIMMUNG ±24 */, drive: 33, unison: 4 } }) }]);
    expect(kitsEinsetzen('quatsch')).toEqual([]);
  });

  it('FORMEN (STIMMUNG …) und PAN überstehen Speichern + Laden; Werte außerhalb des Bereichs werden begrenzt', async () => {
    const { einsetzen, FORMAT } = await import('./projekt');
    const { m } = neu();
    const spuren = m.state.tracks.map((t, i) =>
      (i === 0 ? { ...t, form: { tune: 7, reso: 55 }, pan: 30 } : i === 1 ? { ...t, form: { tune: 40, typ: 9, lziel: 'x' }, pan: -90.4 } : i === 2 ? { ...t, form: 'kaputt' } : t));
    const datei = JSON.stringify({ format: FORMAT, id: 'p-x', name: 'X', style: 0, bpm: 90, zeit: 0, projekt: { tracks: spuren } });
    const jetzt = einsetzen(m.state, datei) as { tracks: Record<string, unknown>[] };
    expect(jetzt.tracks[0]).toMatchObject({ form: { ...FORM_GRUND, tune: 7, reso: 55 }, pan: 30 });
    expect(jetzt.tracks[1]).toMatchObject({ form: { ...FORM_GRUND, tune: 24 /* Hotfix B43: STIMMUNG ±24 */, typ: 2 }, pan: -50 });
    expect(jetzt.tracks[2].form).toEqual(FORM_GRUND);
  });
});

describe('Lauf 9, T13 · D17 eigene Kits umbenennen und löschen', () => {
  const ALPH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
  const kits = (m: Maschine) => m.state.kits.map((k: { name: string }) => k.name);
  const pad = (m: Maschine, n: string) => v(m).pads.find((p: { main: string }) => p.main === n)!.down();
  function mitKits() {
    const { m } = neu();
    const slot = { sound: SOUNDS.DRUMS[0], pan: 0, vol: 80, decay: 100, form: { ...FORM_GRUND } };
    m.setState({ kits: ['EINS', 'ZWEI', 'DREI'].map((name) => ({ name, slots: Array(8).fill(slot) })), kitName: 'ZWEI', padMode: 'kit', shift: true });
    pad(m, 'LOAD KIT');
    return m;
  }

  it('Liste offen: Pads UMBENENNEN und LÖSCHEN; SET lädt und schließt die Liste', () => {
    const m = mitKits();
    expect(m.state.overlay).toBe('kits');
    expect(v(m).pads.slice(0, 2).map((p: { main: string }) => p.main)).toEqual(['RENAME', 'DELETE']);
    expect(m.state.kitSel).toBe(zeileVonEigenemKit(m.state, 1)); // auf dem geladenen
    v(m).next();
    v(m).toggle();
    expect(m.state).toMatchObject({ kitName: 'DREI', overlay: null });
  });

  it('UMBENENNEN: Name per Rad, das geladene Kit behält seine Markierung; ein vergebener Name geht nicht', () => {
    const m = mitKits();
    pad(m, 'RENAME');
    expect(m.state.overlay).toBe('name');
    expect(v(m).ctxLeft).toBe('RENAME KIT · NAME');
    expect((m.state.nameEd as unknown as { chars: string[] }).chars.join('').trim()).toBe('ZWEI');
    v(m).onWheel({ target: { value: String(ALPH.indexOf('X')) } }); // Stelle 5: ZWEIX
    fertig(m);
    expect(kits(m)).toEqual(['EINS', 'ZWEIX', 'DREI']);
    expect(m.state).toMatchObject({ kitName: 'ZWEIX', overlay: 'kits' });
    // Name eines anderen Kits: abgelehnt, die Eingabe bleibt offen.
    m.setState({ kitSel: zeileVonEigenemKit(m.state, 0) });
    pad(m, 'RENAME');
    m.setState({ nameEd: { ...m.state.nameEd!, chars: 'DREI        '.split('') } });
    fertig(m);
    expect(m.state.toast).toEqual({ l: 'RENAME', v: 'NAME TAKEN' });
    expect(kits(m)).toEqual(['EINS', 'ZWEIX', 'DREI']);
  });

  it('LÖSCHEN fragt nach (zweites Tippen); ein anderes Kit im Rad bricht ab; nach dem letzten bleiben die fertigen Kits', () => {
    const m = mitKits();
    pad(m, 'DELETE');
    expect(m.state.toast).toEqual({ l: 'DELETE ZWEI?', v: 'TAP AGAIN' });
    expect(v(m).pads[1].bg).toBe(PAD.orange);
    v(m).next(); // anderes Kit: keine Nachfrage mehr für dieses
    pad(m, 'DELETE');
    expect(kits(m)).toEqual(['EINS', 'ZWEI', 'DREI']);
    pad(m, 'DELETE');
    expect(kits(m)).toEqual(['EINS', 'ZWEI']);
    expect(m.state.toast).toEqual({ l: 'DREI', v: 'DELETED' });
    for (const _ of [0, 1]) { pad(m, 'DELETE'); pad(m, 'DELETE'); }
    expect(kits(m)).toEqual([]);
    expect(m.state.overlay).toBe('kits'); // F25: die fertigen Kits bleiben in der Liste
    expect(v(m).listRows.map((r: { name: string }) => r.name)).not.toContain('USER');
  });

  it('Abschluss-Prüfung: die LÖSCHEN-Nachfrage endet mit Moduswechsel, Ansichtswechsel und Rad (hin und zurück)', () => {
    const m = mitKits();
    pad(m, 'DELETE');
    m.setState({ shift: false });
    taste(m, 'MUTE'); // Abbruch mit einer anderen Funktion
    m.setState({ padMode: 'kit', shift: true });
    pad(m, 'LOAD KIT');
    pad(m, 'DELETE');
    expect(kits(m)).toEqual(['EINS', 'ZWEI', 'DREI']); // fragt neu statt zu löschen
    v(m).next(); v(m).prev(); // Rad weg und zurück
    pad(m, 'DELETE');
    expect(kits(m)).toEqual(['EINS', 'ZWEI', 'DREI']);
    v(m).onViewSlide({ target: { value: '1' } }); // Ansicht ALLE
    expect(m.state.kitLoesch).toBe(null);
  });
});

describe('D1–D3 (Willi 2026-10-27) · Drum-Listen: nur das zuletzt gewählte Genre ist aufgeklappt', () => {
  const zeilen = (m: Maschine) => v(m).listRows.map((r: { mark: string; name: string }) => r.mark + r.name);
  const gewaehlt = (m: Maschine) => v(m).listRows.find((r: { bg: string }) => r.bg === F.displayHell)?.name ?? '';
  /** SOUND › DRUMS, Ordner KICK, Spur 1. */
  const kicks = () => {
    const { m } = neu();
    m.setState({ sel: 0 });
    taste(m, 'SOUND');
    v(m).pads[0].down(); // DRUMS
    v(m).pads[8].down(); // KICK
    return m;
  };

  it('D1/D2: eine Kick aus HOUSE/TECHNO macht dieses Genre zum offenen — auch in KIT › SAMPLE WÄHLEN; SET auf der offenen Zeile klappt alles zu', () => {
    const m = kicks();
    expect(m.state.drumGenre).toBe('ANALOG 808/909');
    for (let i = 0; i < 40 && gewaehlt(m) !== 'HOUSE/TECHNO'; i++) v(m).next();
    v(m).toggle(); // aufklappen
    v(m).next(); // erste Techno-Kick
    const kick = gewaehlt(m);
    v(m).toggle(); // laden
    expect([m.state.tracks[0].sound, m.state.drumGenre]).toEqual([kick, 'HOUSE/TECHNO']);
    // Andere Spur, andere Liste: dasselbe Genre ist offen.
    m.setState({ sel: 1 });
    v(m).pads[9].down(); // SNARE
    expect(zeilen(m).filter((x: string) => x.startsWith('−'))).toEqual(['−HOUSE/TECHNO']);
    expect(gewaehlt(m)).not.toBe('HOUSE/TECHNO'); // der Ordner beginnt beim ersten Klang
    // KIT › SAMPLE WÄHLEN ebenso.
    m.setState({ overlay: 'samples', smpSel: 0 });
    expect(zeilen(m).filter((x: string) => x.startsWith('−'))).toEqual(['−HOUSE/TECHNO']);
    // SET auf der offenen Genre-Zeile: alles zu, die Markierung bleibt auf der Zeile; die Zählung rechts zählt nur Klänge.
    m.setState({ overlay: 'sound' });
    for (let i = 0; i < 40 && gewaehlt(m) !== 'HOUSE/TECHNO'; i++) v(m).prev();
    v(m).toggle();
    expect([m.state.drumGenre, gewaehlt(m)]).toEqual(['', 'HOUSE/TECHNO']);
    expect(zeilen(m).every((x: string) => x.startsWith('+') || x.startsWith('■'))).toBe(true);
    expect(v(m).ctxRight).toBe('0/0');
    expect(v(m).vorhoerName).toBe(null); // eine Genre-Zeile klingt nicht vor
  });

  it('D2 (Willi 2026-10-29): Aufklappen eines Genres unter SNARE in KIT › SAMPLE WÄHLEN lässt die Markierung unter SNARE, statt zu KICK zu springen', () => {
    const m = kicks();
    m.setState({ overlay: 'samples', smpSel: 0 });
    const snares = ORDNER.DRUMS.find((o) => o.name === 'SNARE')!.eintraege.map((e) => e.name);
    // Zweite HOUSE/TECHNO-Zeile = die unter SNARE (KICK steht davor).
    let gesehen = 0;
    for (let i = 0; i < 200 && gesehen < 2; i++) { v(m).next(); if (gewaehlt(m) === 'HOUSE/TECHNO') gesehen++; }
    expect(gesehen).toBe(2);
    v(m).toggle(); // aufklappen; ANALOG 808/909 unter KICK klappt dabei zu
    expect([m.state.drumGenre, gewaehlt(m)]).toEqual(['HOUSE/TECHNO', 'HOUSE/TECHNO']);
    v(m).next();
    expect(snares).toContain(gewaehlt(m));
  });

  it('D3: neues Projekt = Genre des Startkits; das gewählte Genre wird gespeichert und geladen, Unbekanntes fällt zurück', async () => {
    const { einsetzen, FORMAT, werkseinstellung } = await import('./projekt');
    const m = kicks();
    m.setState({ drumGenre: 'HART' });
    expect((werkseinstellung(m.state) as { drumGenre: string }).drumGenre).toBe('ANALOG 808/909');
    const laden = (g: unknown) => (einsetzen(m.state, JSON.stringify({ format: FORMAT, id: 'p', projekt: { drumGenre: g } })) as { drumGenre: string }).drumGenre;
    expect([laden('LO-FI'), laden(''), laden('POLKA')]).toEqual(['LO-FI', '', 'ANALOG 808/909']);
    expect(FELDER).toContain('drumGenre');
  });
});

describe('F25 (Willi 2026-11-30) · fertige Kits unter KIT › LOAD KIT', () => {
  const pad = (m: Maschine, n: string) => v(m).pads.find((p: { main: string }) => p.main === n)!.down();
  const ALPH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
  const offen = (kits: Stand['kits'] = []) => {
    const { m } = neu();
    m.setState({ kits, padMode: 'kit', shift: true, sel: 0 });
    pad(m, 'LOAD KIT');
    return m;
  };

  it('öffnet auch ohne eigene Kits; oben PRESETS mit den fertigen Kits, markiert ist das erste', () => {
    const m = offen();
    expect(m.state.overlay).toBe('kits');
    expect(v(m).ctxLeft).toBe('KITS');
    const zeilen = v(m).listRows.map((r: { mark: string; name: string; tag: string }) => [r.mark + r.name, r.tag]);
    expect(zeilen.slice(0, 4)).toEqual([['‹ BACK', ''], ['■PRESETS', ''], ['808 CLASSIC', 'PRESET'], ['RHYTHM 78', 'PRESET']] /* F24: die Klassiker gleich hinter 808 */);
    expect(m.state.kitSel).toBe(1);
  });

  it('SET lädt ein fertiges Kit auf die Spuren 1–8 (Teile in Grundstellung) und schließt die Liste', () => {
    const m = offen();
    v(m).toggle();
    expect(m.state).toMatchObject({ kitName: '808 CLASSIC', overlay: null });
    expect(m.state.tracks.slice(0, 8).map((t: Spur) => kennung(t.sound, 0))).toEqual(
      ['r808-kick', 'r808-snare', 'r808-clap', 'r808-hat-closed', 'r808-hat-open', 'r808-tom-lo', 'r808-rim', 'r808-cowbell'].map((x) => 'fischer-tr808-kit/' + x));
    expect(m.state.tracks[2]).toMatchObject({ pan: 0, vol: 80, form: FORM_GRUND });
    expect(m.state.toast).toEqual({ l: 'KIT LOADED', v: '808 CLASSIC' });
  });

  it('fertige Kits lassen sich nicht umbenennen oder löschen (PRESET KIT)', () => {
    const m = offen();
    pad(m, 'RENAME');
    expect([m.state.overlay, m.state.toast]).toEqual(['kits', { l: '808 CLASSIC', v: 'PRESET KIT' }]);
    pad(m, 'DELETE');
    pad(m, 'DELETE');
    expect([m.state.overlay, m.state.kitLoesch, m.state.toast]).toEqual(['kits', null, { l: '808 CLASSIC', v: 'PRESET KIT' }]);
  });

  it('eigene Kits stehen unter USER nach den fertigen; SAVE KIT und Umbenennen mit dem Namen eines fertigen Kits melden NAME TAKEN', () => {
    const slot = { sound: SOUNDS.DRUMS[0], pan: 0, vol: 80, decay: 100, form: { ...FORM_GRUND } };
    const m = offen([{ name: 'MEINS', slots: Array(8).fill(slot) }]);
    m.setState({ kitSel: zeileVonEigenemKit(m.state, 0) - 1 });
    expect(v(m).listRows.map((r: { mark: string; name: string }) => r.mark + r.name)).toContain('■USER');
    m.setState({ kitSel: zeileVonEigenemKit(m.state, 0) });
    expect(v(m).listRows.find((r: { name: string }) => r.name === 'MEINS')!.tag).toBe('USER');
    pad(m, 'RENAME');
    m.setState({ nameEd: { ...m.state.nameEd!, chars: 'TRAP        '.split('') } });
    fertig(m);
    expect(m.state.toast).toEqual({ l: 'RENAME', v: 'NAME TAKEN' });
    m.setState({ overlay: null, nameEd: null });
    pad(m, 'SAVE KIT');
    for (const [i, ch] of [...'TRAP'].entries()) { if (i) v(m).next(); v(m).onWheel({ target: { value: String(ALPH.indexOf(ch)) } }); }
    fertig(m);
    expect(m.state.toast).toEqual({ l: 'SAVE KIT', v: 'NAME TAKEN' });
    expect(m.state.kits.map((k: { name: string }) => k.name)).toEqual(['MEINS']);
  });
});

describe('F24 (Willi 2026-11-30) · klassische Drumcomputer als Kits Analog 78 und Analog 606', () => {
  it('beide im Genre ANALOG 808/909; ganze Kits legen Kick, Snare, Hats, Tom und Rim auf die richtigen Spuren', async () => {
    const { default: ordner } = await import('../../../assets/klang-ordner.json');
    expect([ordner.drums.kits['a78-kit' as keyof typeof ordner.drums.kits], ordner.drums.kits['a606-kit' as keyof typeof ordner.drums.kits]]).toEqual(['ANALOG 808/909', 'ANALOG 808/909']);
    const a606 = (spur: number) => kennung('Kit Analog 606 · 80s analog', spur);
    expect([0, 1, 3, 4, 5, 6].map(a606)).toEqual(['a606-kick', 'a606-snare', 'a606-hat-closed', 'a606-hat-open', 'a606-tom-lo', 'a606-rim'].map((x) => 'a606-kit/' + x));
    const a78 = (spur: number) => kennung('Kit Analog 78 · rhythm box', spur);
    expect([0, 1, 3, 4, 6, 7].map(a78)).toEqual(['a78-kick', 'a78-snare', 'a78-hat-closed', 'a78-open-cymbal', 'a78-rim', 'a78-maracas'].map((x) => 'a78-kit/' + x));
  });
});

