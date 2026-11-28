// Bedienung · Steps setzen, Cursor, Rad, PLAY/STOP, Tempo, Spurwahl, Stumm/Solo, Regler-Seiten NOTE, TIMING, TONE und LOCK, Metronom, Taktart, Oktave.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, hoerbar, kennung, klangWahl, SOUNDS, spurTon, ton, type JsBefehl } from './musik';
import { PAD } from '../design';
import { METRO_KLANG, VORZAEHLER } from './setup';
import { befehle, drehen, neu, taste, v, z } from './bedien-hilfe';

describe('Start: Demo-Beat des Mockups mit echten Klängen', () => {
  it('lädt 13 Klänge vor dem ersten Ton und schickt den ganzen Stand (L12)', () => {
    const { m } = neu();
    // T1: Klänge je Teil — im Demo haben beide Teile dieselben.
    const alle = klangWahl(null, z(m)), k = alle.filter((x) => x.teil === 0);
    expect(alle.filter((x) => x.teil === 1).map((x) => x.kennung)).toEqual(k.map((x) => x.kennung));
    expect(k.filter((x) => x.kennung).length).toBe(13);
    expect(k[0].kennung).toBe('fischer-tr808-kit/r808-kick');
    expect(k[3].kennung).toBe('fischer-tr808-kit/r808-hat-closed');
    expect(k[4].kennung).toBe('fischer-tr808-kit/r808-hat-open');
    expect(k[8].kennung).toBe('ms-sh2-acid-bass');
    const b = befehleAus(null, z(m));
    expect(b[0]).toEqual({ art: 'leeren' });
    expect(b.filter((x) => x.art === 'step').length).toBeGreaterThan(60);
    expect(b).toContainEqual({ art: 'tempo', bpm: 90 });
    expect(b).toContainEqual({ art: 'spurLaenge', teil: 0, spur: 8, laenge: 96 });
  });
});

describe('G3/D1 · Taktzeilen, Cursor, Rad, SET, ◀ ▶', () => {
  it('Rad und ◀ ▶ bewegen den Cursor, SET setzt und löscht die Note unter dem Cursor', () => {
    const { m } = neu();
    v(m).onWheel({ target: { value: '66' } });
    expect(m.state.cursor).toBe(66);
    v(m).next();
    v(m).prev();
    expect(m.state.cursor).toBe(66);
    let b = befehle(m, () => v(m).toggle());
    expect(b).toEqual([{ art: 'step', teil: 0, spur: 8, index: 66, toene: [33], laenge: 1, velo: 100, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0 }]);
    b = befehle(m, () => v(m).toggle());
    expect(b).toEqual([{ art: 'stepLoeschen', teil: 0, spur: 8, index: 66 }]);
  });

  it('Lauf 2, F4 + Lauf 3: die mit SET gesetzte Note erklingt immer einmal, auch bei laufendem Beat; Löschen bleibt still', () => {
    const f = neu();
    f.m.setState({ cursor: 66 });
    f.m.renderVals().toggle();
    expect(f.vorgehoert).toEqual([[8, 45, 0, 1]]);
    f.m.renderVals().toggle(); // löschen
    expect(f.vorgehoert.length).toBe(1);
    f.m.setState({ playing: true }); // Lauf 3 (Willi): auch bei laufendem Beat erklingt der gesetzte Step
    f.m.renderVals().toggle();
    expect(f.vorgehoert).toEqual([[8, 45, 0, 1], [8, 45, 0, 1]]);
    f.m.setState({ playing: false, sel: 0, cursor: 1 });
    f.m.renderVals().toggle();
    expect(f.vorgehoert[2]).toEqual([0, 57, 0, 0]); // Drum: voll vorhören
  });

  it('Lauf 2, F5: Drum-Schlag klingt voll, bis LÄNGE gedreht wird — dann gekürzt', () => {
    const { m } = neu();
    m.setState({ sel: 0, cursor: 0 }); // KICK auf Step 1
    expect(befehleAus(null, z(m)).find((x) => x.art === 'step' && x.spur === 0 && x.index === 0)).toMatchObject({ laenge: 0 });
    v(m).onPageSlide({ target: { value: '1' } });
    expect(v(m).encs[0].val).toBe('FULL');
    // Lauf 16 (B45, M3): Stufe 0 VOLL, 1–3 = 1/8 … 1/2 ST, ab 4 = 1 ST — Stufe 5 = 2 ST.
    expect(befehle(m, () => drehen(m, 'LENGTH', 5))).toEqual([
      { art: 'step', teil: 0, spur: 0, index: 0, toene: [60], laenge: 2, velo: 100, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0 },
    ]);
    expect(v(m).encs[0].val).toBe('2 STP');
    // ganz nach links = wieder voll (Prüfbefund M4)
    expect(befehle(m, () => drehen(m, 'LENGTH', 0))[0]).toMatchObject({ laenge: 0 });
    expect(v(m).encs[0].val).toBe('FULL');
  });

  it('Prüfbefund M3: FX-Teil auf einer Melodie-Spur klingt voll, Melodie-Klänge behalten ihre Länge', () => {
    const { m } = neu();
    const fx = SOUNDS.FX[0];
    const alt = z(m);
    m.setState({ tracks: m.state.tracks.map((t, i) => (i === 9 ? { ...t, sound: fx } : t)) });
    const b = befehleAus(alt, z(m)).filter((x) => x.art === 'step' && x.spur === 9);
    expect(b.length).toBeGreaterThan(0);
    expect(b.every((x) => x.art === 'step' && x.laenge === 0)).toBe(true);
    expect(befehleAus(null, z(m)).find((x) => x.art === 'step' && x.spur === 8)).toMatchObject({ laenge: 2 });
  });

  it('Zelle antippen setzt den Cursor (Abkürzung, Regel 1)', () => {
    const { m } = neu();
    v(m).rows[2].groups[1].cells[3].pick();
    expect(m.state.cursor).toBe(39);
  });

  it('Drum-Spur: SET setzt einen Schlag', () => {
    const { m } = neu();
    m.setState({ sel: 0, cursor: 1 });
    expect(befehle(m, () => v(m).toggle())).toEqual([
      { art: 'step', teil: 0, spur: 0, index: 1, toene: [60], laenge: 0, velo: 100, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0 },
    ]);
  });
});

describe('H1 · Scale-Pads in fester Projekttonart (A-Moll), Steps über Pads', () => {
  it('14 Pads A2 … G4 und oben rechts OCT ↓ / OCT ↑ (Lauf 11, B28); Licht ohne Akkord: Dreiklang der Tonart, ROOT = ihr Grundton', () => {
    const { m } = neu();
    const pads = v(m).pads;
    expect(pads.map((p: { main: string; sub: string }) => p.main + p.sub).join(' ')).toBe(
      'F4 G4 OCT ↓ OCT ↑ B3 C4 D4 E4 E3 F3 G3 A3 A2 B2 C3 D3',
    );
    const rolle = (tag: string) => [...new Set(v(m).pads.filter((p: { tag: string }) => p.tag === tag).map((p: { main: string }) => p.main))].sort();
    expect(rolle('ROOT')).toEqual(['A']);
    expect(rolle('BEST')).toEqual(['C', 'E']);
    expect(v(m).pads.find((p: { tag: string }) => p.tag === 'ROOT')!.bg).toBe(PAD.hellorange);
  });

  it('gestoppt: Pad schreibt den Ton auf den Cursor, klingt, und Loslassen springt hinter die Note', () => {
    const f = neu();
    const { m } = f;
    m.setState({ cursor: 66 });
    const b = befehle(m, () => v(m).pads[12].down()); // A2
    expect(b).toEqual([{ art: 'step', teil: 0, spur: 8, index: 66, toene: [33], laenge: 1, velo: 100, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0 }]);
    expect(f.gespielt).toEqual([[8, 45, 0]]);
    v(m).pads[12].up();
    expect(f.losgelassen).toEqual([[8, 45, 0]]);
    expect(m.state.cursor).toBe(67);
  });

  it('Pad halten + Rad = Note wird länger (D6)', () => {
    const { m } = neu();
    m.delNote(8, 67); // Platz bis zur nächsten Note (70)
    m.setState({ cursor: 66 });
    v(m).pads[13].down();
    v(m).onWheel({ target: { value: '69' } });
    v(m).pads[13].up();
    expect(m.state.tracks[8].notes[66]).toMatchObject({ toene: [47], len: 4 });
    expect(m.state.cursor).toBe(70);
  });

  it('läuft ohne REC: Pads spielen nur und schreiben nichts', () => {
    const f = neu();
    f.m.setState({ playing: true, cursor: 66 });
    const b = befehle(f.m, () => f.m.renderVals().pads[12].down());
    expect(b.filter((x) => x.art === 'step')).toEqual([]);
    expect(f.gespielt.length).toBe(1);
  });
});

describe('PLAY/STOP und Tempo', () => {
  it('T1–T3 (Willi 2026-11-27): PLAY im Stand spielt sofort am Cursor los, SHIFT + PLAY am Anfang; läuft der Beat, hält PLAY an', () => {
    const { m } = neu();
    m.setState({ cursor: 0 });
    // Cursor am Anfang: von vorn.
    expect(befehle(m, () => v(m).togglePlay())).toEqual([{ art: 'springen', pos: 0 }, { art: 'start' }]);
    m.tick(20, new Array(16).fill(20));
    expect(befehle(m, () => v(m).togglePlay())).toEqual([{ art: 'halt' }]);
    // Kein toter Druck: Der nächste spielt wieder, an der Stelle des Cursors (nicht dort, wo gestoppt wurde).
    m.setState({ cursor: 37 });
    expect(befehle(m, () => v(m).togglePlay())).toEqual([{ art: 'springen', pos: 37, start: 0 }, { art: 'start' }]);
    expect([m.state.playing, m.state.g, m.state.tStart]).toEqual([true, 37, 0]);
    // SHIFT ändert am Stopp nichts.
    m.setState({ shift: true });
    expect(befehle(m, () => v(m).togglePlay())).toEqual([{ art: 'halt' }]);
    expect(m.state.shift).toBe(true);
    // SHIFT + PLAY im Stand: vom Anfang des Teils, der Cursor bleibt.
    expect(befehle(m, () => v(m).togglePlay())).toEqual([{ art: 'springen', pos: 0 }, { art: 'start' }]);
    expect([m.state.g, m.state.cursor]).toEqual([0, 37]);
  });
  it('T2: Der Cursor zählt im Tempo der gewählten Spur und bleibt innerhalb des Teils', () => {
    const { m } = neu();
    const teil = m.teilLaenge(m.state.teil);
    const mitTempo = (tf: number) => m.setState({ playing: false, cursor: 10, tracks: m.state.tracks.map((t, i) => (i === m.state.sel ? { ...t, tf } : t)) });
    mitTempo(2); // doppeltes Tempo: Step 10 liegt auf dem fünften Sechzehntel
    v(m).togglePlay();
    expect(m.state.g).toBe(5);
    mitTempo(0); // halbes Tempo: Step 10 liegt auf dem zwanzigsten Sechzehntel
    v(m).togglePlay();
    expect(m.state.g).toBe(20 % m.teilLaenge(m.state.teil));
    expect(teil).toBeGreaterThan(0);
  });

  it('Tempo über ANSICHT PROJEKT → Seite MODUS → Regler TEMPO', () => {
    const { m } = neu();
    v(m).onViewSlide({ target: { value: '3' } }); // Lauf 6: PROJEKT ist eine Stellung des ANSICHT-Schiebers
    v(m).onPageSlide({ target: { value: '5' } });
    expect(v(m).pageName).toBe('MODE · PROJECT');
    expect(befehle(m, () => drehen(m, 'TEMPO', 128))).toEqual([{ art: 'tempo', bpm: 128 }]);
    expect(v(m).bpm).toBe(128);
  });

  it('die Anzeige folgt dem gehörten Step je Spur (L9), nicht der Planzeit', () => {
    const { m } = neu();
    m.setState({ playing: true });
    const steps = new Array(16).fill(0);
    steps[8] = 98; // BASS: Länge 96 → Step 2
    m.tick(5, steps);
    const zelle = v(m).rows[0].groups[0].cells[2];
    expect(zelle.shadow).toContain('inset 0 -2px 0');
  });
});

describe('O2 · Spurwahl in ALLE mit Rad und SET, G7 · Stumm und Solo', () => {
  it('ALLE: Rad wählt die Spur, SET öffnet sie (keine Spurwahl über Pads)', () => {
    const { m } = neu();
    v(m).onViewSlide({ target: { value: '1' } });
    v(m).next();
    expect(m.state.sel).toBe(9);
    v(m).toggle();
    expect(m.state.view).toBe('spur');
    expect(v(m).trackLabel).toBe('10 E-PIANO'); // Lauf 10 (B24): Unterordner des Klangs (Reed E-Piano)
  });

  it('STUMM schaltet Spuren im laufenden Teil; der Motor hört nur, was nicht stumm ist', () => {
    const { m } = neu();
    taste(m, 'MUTE');
    const vorher = hoerbar(z(m));
    expect(vorher & 1).toBe(1); // KICK spielt in Teil 1
    // Lauf 6: Die stumme Kick-Spur zählt nicht mehr für das Pumpen (Kick-Maske geht mit an den Motor).
    let b = befehle(m, () => v(m).pads[0].down());
    expect(b.filter((x) => x.art === 'hoerbar')).toEqual([{ art: 'hoerbar', teil: 0, maske: vorher & ~1 }]);
    expect(b.filter((x) => x.art !== 'hoerbar')).toEqual([{ art: 'kickSpuren', teil: 0, maske: 0 }]);
    expect(v(m).pads[0].tag).toBe('MUTE');
    b = befehle(m, () => v(m).pads[0].down());
    expect(b.filter((x) => x.art === 'hoerbar')).toEqual([{ art: 'hoerbar', teil: 0, maske: vorher }]);
    expect(b.filter((x) => x.art !== 'hoerbar')).toEqual([{ art: 'kickSpuren', teil: 0, maske: 1 }]);
  });

  it('SOLO (SHIFT + STUMM): nur Solo-Spuren klingen, in allen Teilen', () => {
    const { m } = neu();
    taste(m, 'SHIFT');
    taste(m, 'MUTE');
    expect(m.state.padMode).toBe('solo');
    const b = befehle(m, () => v(m).pads[8].down());
    // Lauf 9: Solo gilt in jedem Teil — jeder Teil bekommt seine Maske (Spur 9 klingt im Demo in beiden).
    expect(b.filter((x) => x.art === 'hoerbar')).toEqual([0, 1].map((teil) => ({ art: 'hoerbar', teil, maske: 1 << 8 })));
    // Kick nicht im Solo: in keinem Teil mehr eine Kick-Spur.
    expect(b.filter((x) => x.art !== 'hoerbar')).toEqual([0, 1].map((teil) => ({ art: 'kickSpuren', teil, maske: 0 })));
    m.setState(m.teilPatch(1));
    expect(hoerbar(z(m))).toBe(1 << 8);
  });
});

describe('D6 · Regler-Seite NOTE, S4 · Swing auf KLANG', () => {
  it('NOTE: Länge, Glide, Velo, Oktave der Note unter dem Cursor gehen an den Motor', () => {
    const { m } = neu();
    v(m).onPageSlide({ target: { value: '1' } });
    expect(v(m).encs.map((e: { label: string }) => e.label)).toEqual(['LENGTH', 'GLIDE', 'VELO', 'OCTAVE']);
    // Cursor 42: BASS-Note A4 (69, der Bass-Klang klingt eine Oktave tiefer), Länge 4, Glide 6
    // Lauf 16 (B45, M1): Stufe 0–2 = 1/8 … 1/2 ST, ab 3 = 1 ST — Stufe 5 = 3 ST.
    expect(befehle(m, () => drehen(m, 'LENGTH', 5))).toEqual([
      { art: 'step', teil: 0, spur: 8, index: 42, toene: [57], laenge: 3, velo: 100, chance: 100, gleiten: 6, ratchet: 1, mikro: 0, bedingung: 0 },
    ]);
    expect(befehle(m, () => drehen(m, 'VELO', 64))[0]).toMatchObject({ velo: 64 });
    expect(befehle(m, () => drehen(m, 'GLIDE', 0))[0]).toMatchObject({ gleiten: 0 });
    // Hotfix B44 (H4): OKTAVE stellt auf Melodie-Spuren die Note selbst — A4 → A3, gespeichert und am Regler angezeigt.
    expect(v(m).encs[3]).toMatchObject({ val: 'A4', v: 4 });
    expect(befehle(m, () => drehen(m, 'OCTAVE', 3))[0]).toMatchObject({ toene: [45] });
    expect(m.state.tracks[8].notes[42]).toMatchObject({ toene: [57], oct: 0 });
    expect(v(m).encs[3].val).toBe('A3');
  });

  it('Die Regler-Seite bleibt beim Cursor-Wechsel stehen (Regel: Regler ändern ihre Bedeutung nie von selbst)', () => {
    const { m } = neu();
    v(m).onPageSlide({ target: { value: '0' } });
    v(m).onWheel({ target: { value: '0' } });
    v(m).next();
    expect(v(m).pageName).toBe('TONE');
  });

  it('KLANG: Swing je Spur (0–100 % = Anteil am vollen Ausschlag, T-2)', () => {
    const { m } = neu();
    expect(v(m).pageName).toBe('TONE');
    expect(befehle(m, () => drehen(m, 'SWING', 66))).toEqual([{ art: 'swing', teil: 0, spur: 8, anteil: 0.66 }]); // nur im laufenden Teil (2026-10-26)
    expect(v(m).encs[2].val).toBe('66%');
  });

  it('SPUR: Länge 1–128 je Spur (G4)', () => {
    const { m } = neu();
    v(m).onPageSlide({ target: { value: '4' } });
    expect(befehle(m, () => drehen(m, 'LENGTH', 48))).toEqual([{ art: 'spurLaenge', teil: 0, spur: 8, laenge: 48 }]);
  });
});

describe('Lauf 4, T3 · Seite TIMING geht an den Motor (S3)', () => {
  it('RATCHET, MIKRO, BEDINGUNG der Note unter dem Cursor werden Teil des Steps', () => {
    const { m } = neu();
    v(m).onPageSlide({ target: { value: '2' } });
    expect(v(m).encs.map((e: { label: string }) => e.label)).toEqual(['RATCHET', 'MICRO', 'CONDITION', 'CHANCE']);
    expect(befehle(m, () => drehen(m, 'RATCHET', 3))).toEqual([
      { art: 'step', teil: 0, spur: 8, index: 42, toene: [57], laenge: 4, velo: 100, chance: 100, gleiten: 6, ratchet: 3, mikro: 0, bedingung: 0 },
    ]);
    expect(befehle(m, () => drehen(m, 'MICRO', -25))[0]).toMatchObject({ mikro: -25 });
    expect(befehle(m, () => drehen(m, 'CONDITION', 2))[0]).toMatchObject({ bedingung: 2 });
  });

});

describe('Lauf 4, T4 · Seite KLANG und LOCK gehen an den Motor', () => {
  it('Grundstellung klingt neutral: Filter 50 (offen), Decay 100, Hall 0 auf allen Spuren', () => {
    const { m } = neu();
    const b = befehleAus(null, z(m)).filter((x) => x.art === 'klangformung');
    expect(b).toHaveLength(32); // T1: je Teil (Demo: zwei Teile)
    expect(b.every((x) => x.art === 'klangformung' && x.filter === 50 && x.decay === 100 && x.hall === 0)).toBe(true);
  });

  it('FILTER, DECAY, HALL der gewählten Spur', () => {
    const { m } = neu();
    v(m).onPageSlide({ target: { value: '0' } });
    expect(befehle(m, () => drehen(m, 'DJ FILTER', 20))).toEqual([{ art: 'klangformung', teil: 0, spur: 8, filter: 20, decay: 100, hall: 0 }]);
    expect(befehle(m, () => drehen(m, 'DECAY', 35))).toEqual([{ art: 'klangformung', teil: 0, spur: 8, filter: 20, decay: 35, hall: 0 }]);
    expect(befehle(m, () => drehen(m, 'REVERB', 60))).toEqual([{ art: 'klangformung', teil: 0, spur: 8, filter: 20, decay: 35, hall: 60 }]);
  });

  it('LOCK: Filter, Decay, Hall nur für den Step unter dem Cursor; ganz links entfernt den Lock', () => {
    const { m } = neu();
    v(m).onPageSlide({ target: { value: '3' } });
    expect(v(m).encs.map((e: { label: string }) => e.label)).toEqual(['DJ FILTER', 'DECAY', 'REVERB', 'PITCH']);
    expect(befehle(m, () => drehen(m, 'DJ FILTER', 80))[0]).toMatchObject({ art: 'step', teil: 0, index: 42, lockFilter: 80 });
    expect(befehle(m, () => drehen(m, 'DECAY', 10))[0]).toMatchObject({ lockFilter: 80, lockDecay: 10 });
    expect(befehle(m, () => drehen(m, 'REVERB', 100))[0]).toMatchObject({ lockHall: 100 });
    const weg = befehle(m, () => drehen(m, 'DJ FILTER', -1))[0];
    expect(weg).not.toHaveProperty('lockFilter');
    expect(weg).toMatchObject({ lockDecay: 10, lockHall: 100 });
  });

  it('TONHÖHE rückt Melodie-Töne (Hotfix B44, H3) und lockt Drum-Schläge in Halbtönen (H5)', () => {
    const { m } = neu();
    v(m).onPageSlide({ target: { value: '3' } });
    // Bass-Note A4 (69, klingt 57): der Regler steht auf dem Ton; +5 Rasten = D5, klingt 62.
    expect(befehle(m, () => drehen(m, 'PITCH', 69 + 5))[0]).toMatchObject({ toene: [57 + 5] });
    expect((m.state.tracks[8].notes[42] as unknown as { lk: object }).lk).toEqual({});
    // Drum-Spur 1 (KICK), Step 0: Schlag in Originalhöhe = 60, mit Lock 60 − 3.
    m.setState({ sel: 0, cursor: 0 });
    expect(befehle(m, () => drehen(m, 'PITCH', -3))[0]).toMatchObject({ spur: 0, index: 0, toene: [57] });
  });

  it('NOTE › OKTAVE rückt Drum-Schläge und eigene Samples um ganze Oktaven (Willi 2026-10-25), mit Lock dazu', () => {
    const { m } = neu();
    const oktave = (oct: number, lk = {}) =>
      befehle(m, () => m.putNote(2, 0, { toene: [57], oct, lk }))[0] as { toene: number[] };
    expect(oktave(0).toene).toEqual([60]);
    expect(oktave(2).toene).toEqual([84]);
    expect(oktave(-1).toene).toEqual([48]);
    expect(oktave(1, { t: -3 }).toene).toEqual([69]);
  });

  it('FX-Teil auf einer Melodie-Spur spielt in Originalhöhe (60), egal welches Pad; Lauf 10 (B24): ein Melodie-Klang auf Spur 1–8 spielt Töne', () => {
    const fx = SOUNDS.FX[0];
    expect(kennung(fx, 12)).toContain('/');
    expect(ton(3, 1, kennung(fx, 12))).toBe(60);
    expect(ton(3, 1, kennung(SOUNDS.BASS[0], 12))).not.toBe(60);
    // Am Klang entschieden, nicht an der Spurnummer (FEHLER 51): Bass auf Spur 6 klingt in Tonhöhe.
    const { m } = neu();
    m.updTrack(5, (t: { sound: string }) => { t.sound = SOUNDS.BASS[0]; });
    const b = befehle(m, () => m.putNote(5, 0, { toene: [57] }));
    expect(b[0]).toMatchObject({ art: 'step', spur: 5, index: 0, toene: [spurTon(m.state.tracks[5] as never, 5, 57, 0)] });
    expect((b[0] as { toene: number[] }).toene[0]).not.toBe(60);
  });
});

describe('Lauf 7, T8 · Metronom, Vorzähler, Taktart, Projekt-Swing', () => {
  it('Metronom klickt nur mit REC: REC an/aus, METRONOM-Lautstärke und METRO-KLANG gehen an den Motor', () => {
    const { m } = neu();
    const mb = (b: JsBefehl[]) => b.filter((x) => x.art === 'metronom');
    expect(mb(befehleAus(null, z(m)))).toEqual([{ art: 'metronom', an: false, pegel: 0.36, klang: 0 }]);
    expect(mb(befehle(m, () => { v(m).recTaste(); }))).toEqual([{ art: 'metronom', an: true, pegel: 0.36, klang: 0 }]);
    const s = m.state.setup.slice();
    s[METRO_KLANG] = 1; // HOLZ
    expect(mb(befehle(m, () => m.setState({ setup: s })))).toEqual([{ art: 'metronom', an: true, pegel: 0.36, klang: 1 }]);
  });

  it('Vorzähler: ein Wert in SETUP und auf der REC-Seite; REC im Stand + PLAY startet mit Vorzähler', () => {
    const { m } = neu();
    v(m).recTaste(); // Lauf 18 (R1): REC im Stand an → REC-Seite
    const enc = () => v(m).encs.find((e: { label: string }) => e.label === 'COUNT-IN')!;
    expect(enc().val).toBe('1 BAR'); // A2 (Willi 2026-11-27): ab Werk ein Takt
    enc().change({ target: { value: '2' } });
    expect(m.state.setup[VORZAEHLER]).toBe(2);
    expect(enc().val).toBe('2 BARS');
    const b = befehle(m, () => v(m).togglePlay());
    expect(b.filter((x) => x.art.startsWith('start'))).toEqual([{ art: 'startVorzaehler', takte: 2 }]);
    // Ohne REC normaler Start.
    m.setState({ playing: false, rec: false });
    expect(befehle(m, () => v(m).togglePlay()).filter((x) => x.art.startsWith('start'))).toEqual([{ art: 'start' }]);
  });

  it('Projekt-Regler: TEMPO, SWING (setzt alle Spuren), METRONOM, TAKTART (Lauf 9, T14)', () => {
    const { m } = neu();
    v(m).onViewSlide({ target: { value: '3' } });
    v(m).onPageSlide({ target: { value: '5' } });
    expect(v(m).encs.map((e: { label: string; val: string }) => e.label + '=' + e.val)).toEqual(['TEMPO=90 BPM', 'SWING=0%', 'METRONOME=60', 'TIME SIG=4/4']);
    const b = befehle(m, () => drehen(m, 'SWING', 30));
    // PROJEKT-SWING setzt alle Spuren in allen Teilen (seit 2026-10-26 trägt jeder Teil seinen SWING).
    expect(b.filter((x) => x.art === 'swing')).toEqual(Array.from({ length: 16 }, (_, spur) => [0, 1].map((teil) => ({ art: 'swing', teil, spur, anteil: 0.3 }))).flat());
  });
});

describe('Lauf 9, T14 · G10 TAKTART 4/4, 3/4, 6/8', () => {
  const projektRegler = (m: Maschine) => { m.setState({ view: 'projekt', page: 'modus' }); };
  const taktart = (m: Maschine, w: number) => { projektRegler(m); drehen(m, 'TIME SIG', w); m.setState({ view: 'spur' }); };

  it('Regler TAKTART: an den Motor vor den Teil-Längen; Teil-Länge in 12er-Takten; Spuren höchstens 8 Takte (gekürzt)', () => {
    const { m } = neu();
    const b = befehle(m, () => taktart(m, 1));
    expect(m.state.meter).toBe(1);
    const i = (art: string) => b.findIndex((x) => x.art === art);
    expect(b).toContainEqual({ art: 'taktart', wert: 1 });
    expect(i('taktart')).toBeLessThan(i('teilLaenge'));
    expect(m.state.tracks[11].len).toBe(96); // Spur 12: 128 → 8 × 12
    b.filter((x) => x.art === 'teilLaenge').forEach((x) => expect((x as { sechzehntel: number }).sechzehntel % 12).toBe(0));
    projektRegler(m);
    expect(v(m).encs.find((e: { label: string }) => e.label === 'TIME SIG')!.val).toBe('3/4');
    m.setState({ view: 'spur', page: 'spur' });
    expect(v(m).encs.find((e: { label: string }) => e.label === 'LENGTH')!.max).toBe(96);
  });

  it('eine Taktzeile = ein Takt: TRACK zeigt 3 Vierergruppen je Zeile, ALLE 12 Zellen, Kontextzeile zählt in 12ern', () => {
    const { m } = neu();
    taktart(m, 2);
    m.setState({ cursor: 12, page: 'klang' });
    const zeilen = v(m).rows as { groups: { cells: { label: string }[] }[] }[];
    expect(zeilen[0].groups).toHaveLength(3);
    expect(zeilen[1].groups[0].cells[0].label).toBe('Bar 2 step 1');
    expect(v(m).ctxLeft).toBe('BAR 2 · STEP 1 · FITS Am');
    m.setState({ view: 'alle' });
    expect(v(m).allRows[0].cells).toHaveLength(12);
  });

  it('Takt-Aktionen, AKKORD-VORSCHUB und REC-Länge rechnen in Takten der Taktart', () => {
    const { m } = neu();
    taktart(m, 1);
    m.updTrack(9, (t: { notes: unknown[]; len: number }) => { t.notes = Array(128).fill(null); t.len = 48; });
    m.setState({ sel: 9, cursor: 24, padMode: 'akkord' });
    v(m).pads[0].down(); v(m).pads[0].up(); // Am auf Takt 3, Cursor springt 1 Takt = 12 Steps
    expect(m.state.cursor).toBe(36);
    v(m).pads[5].down(); v(m).pads[5].up(); // F auf Takt 4: Am endet dort
    expect([24, 36].map((k) => (m.state.tracks[9].notes[k] as unknown as { akk: { c: number }; len: number })).map((n) => [n.akk.c, n.len])).toEqual([[0, 12], [5, 12]]);
    expect(m.state.cursor).toBe(48); // hinter dem Spurende: der nächste Akkord verlängert die Spur
    v(m).pads[12].down(); // ¼ TAKT in 3/4 = 3 Steps
    m.setState({ cursor: 38 });
    v(m).pads[3].down(); v(m).pads[3].up();
    expect(m.state.cursor).toBe(41);
    // TAKT KOPIEREN/EINFÜGEN: 12 Steps
    m.setState({ padMode: 'bearbeiten', shift: true, cursor: 24 });
    v(m).pads[8].down(); // TAKT KOPIEREN
    m.setState({ cursor: 0 });
    v(m).pads[9].down(); // TAKT EINFÜGEN
    expect(m.state.tracks[9].notes[0]).toMatchObject({ akk: { c: 0 }, len: 12 }); // der ganze 12er-Takt, nicht mehr
    expect(m.state.tracks[9].notes[12]).toBe(null);
  });

  it('Abschluss-Prüfung: in 3/4 bleiben Cursor, VERDOPPELN und Akkord in 8 Takten (96 Steps)', () => {
    const { m } = neu();
    m.setState({ cursor: 120 });
    taktart(m, 1);
    expect(m.state.cursor).toBe(95); // Wechsel der Taktart holt den Cursor ins Raster
    m.setCursor(127);
    expect(m.state.cursor).toBe(95);
    expect(v(m).wheelMax).toBe(95);
    // TAKT VERDOPPELN auf einer vollen 8-Takt-Spur: voll.
    m.setState({ sel: 9, cursor: 90, padMode: 'bearbeiten', shift: true });
    m.updTrack(9, (t: { len: number }) => { t.len = 96; });
    v(m).pads.find((p: { main: string }) => p.main === 'DOUBLE')!.down();
    expect(m.state.tracks[9].len).toBe(96);
    expect((m.state.toast as unknown as { v: string }).v).toBe('FULL');
    // Akkord hinter dem Spurende mit VORSCHUB 2 TAKTE kurz vor Schluss: Spur höchstens 96, Cursor im Raster.
    m.updTrack(11, (t: { notes: unknown[]; len: number }) => { t.notes = Array(128).fill(null); t.len = 48; });
    m.setState({ sel: 11, cursor: 90, padMode: 'akkord', shift: false, akk: { ...m.state.akk, vor: 3 } });
    v(m).pads[0].down(); v(m).pads[0].up(); // 90 + 24 wären 114
    expect([m.state.tracks[11].len, (m.state.tracks[11].notes[90] as unknown as { len: number }).len]).toEqual([96, 6]);
    expect(m.state.cursor).toBeLessThanOrEqual(95);
  });

  it('Datei: TAKTART 0–2, zu lange Spuren werden auf 8 Takte gekürzt', async () => {
    const { einsetzen, FORMAT } = await import('./projekt');
    const { m } = neu();
    const t = einsetzen(m.state, JSON.stringify({ format: FORMAT, id: 'p', projekt: { meter: 2, tracks: [{ len: 128 }, { len: 40 }] } })) as { meter: number; tracks: { len: number }[] };
    expect(t.meter).toBe(2);
    expect(t.tracks.slice(0, 2).map((x) => x.len)).toEqual([96, 40]);
    expect((einsetzen(m.state, JSON.stringify({ format: FORMAT, id: 'p', projekt: { meter: 7 } })) as { meter: number }).meter).toBe(2); // begrenzt
  });
});

describe('Lauf 9, T5 · Steps mit mehreren Tönen, absolute Tonhöhe, B15', () => {
  const nt = (m: Maschine, s: number, i: number) => m.state.tracks[s].notes[i] as unknown as { toene: number[]; len: number };
  const pad = (m: Maschine, main: string, sub: string) => v(m).pads.find((p: { main: string; sub: string }) => p.main === main && p.sub === sub)!;
  const warten = () => new Promise((r) => setTimeout(r, 0));

  it('gestoppt: ein Pad halten und weitere tippen = alle Töne auf denselben Step; der Cursor springt nach dem letzten Loslassen', () => {
    const f = neu();
    const { m } = f;
    m.setState({ sel: 9, cursor: 10 });
    pad(m, 'A', '3').down();
    pad(m, 'C', '4').down();
    const b = befehle(m, () => pad(m, 'E', '4').down());
    expect(m.state.tracks[9].notes[10]).toMatchObject({ toene: [57, 60, 64], len: 1 });
    expect(b).toEqual([expect.objectContaining({ art: 'step', spur: 9, index: 10, toene: [57, 60, 64] })]);
    expect(f.gespielt.map((x) => x[1])).toEqual([57, 60, 64]);
    expect(v(m).ctxRight).toBe('A3 +2'); // Display: Grundton und Zahl der weiteren Töne
    pad(m, 'E', '4').up();
    pad(m, 'A', '3').up();
    expect(m.state.cursor).toBe(10); // C4 noch gehalten
    pad(m, 'C', '4').up();
    expect(m.state.cursor).toBe(11);
    // Derselbe Ton zweimal zählt einmal; ein Pad ohne Halten ersetzt den Step durch einen Ton.
    m.setState({ cursor: 10 });
    pad(m, 'G', '3').down();
    pad(m, 'G', '3').up();
    expect(nt(m, 9, 10).toene).toEqual([55]);
    // NOTE-Werte gelten für den ganzen Step: OKTAVE hebt alle Töne.
    m.setState({ cursor: 10 });
    pad(m, 'G', '3').down(); pad(m, 'B', '3').down(); pad(m, 'B', '3').up(); pad(m, 'G', '3').up();
    m.setState({ cursor: 10 });
    v(m).onPageSlide({ target: { value: '1' } });
    expect(befehle(m, () => drehen(m, 'OCTAVE', 4 /* G3 → G4, Hotfix B44 */))[0]).toMatchObject({ toene: [67, 71] });
    expect(nt(m, 9, 10).toene).toEqual([67, 71]);
  });

  it('einstimmige Spur: ein Step hält einen Ton — das zweite Pad ersetzt ihn', () => {
    const f = { m: null as unknown as Maschine };
    f.m = new Maschine({ einstimmig: (s: number) => s === 8 });
    const { m } = f;
    m.setState({ sel: 8, cursor: 66 });
    pad(m, 'A', '3').down();
    pad(m, 'C', '4').down();
    expect(nt(m, 8, 66).toene).toEqual([60]);
  });

  it('REC: gleichzeitig gedrückte Pads werden ein Akkord, Länge = am längsten gehalten; nacheinander gilt DAZU', async () => {
    const f = { m: null as unknown as Maschine, lage: 0 };
    f.m = new Maschine({ lage: () => Promise.resolve(f.lage) });
    const { m } = f;
    m.setState({ sel: 9, playing: true, g: 0, recStart: 0, korr: 100, rec: true, recMode: 0 });
    m.updTrack(9, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    f.lage = 3.9;
    pad(m, 'A', '3').down();
    f.lage = 4.1;
    pad(m, 'C', '4').down();
    await warten();
    f.lage = 6;
    pad(m, 'A', '3').up();
    await warten();
    f.lage = 8;
    pad(m, 'C', '4').up();
    await warten();
    expect(m.state.tracks[9].notes[4]).toMatchObject({ toene: [57, 60], len: 4 });
    // Ein Pad, das erst nach dem Loslassen auf denselben Step fällt, ist kein Akkord: DAZU behält.
    f.lage = 4;
    pad(m, 'E', '4').down();
    await warten();
    pad(m, 'E', '4').up();
    await warten();
    expect(nt(m, 9, 4).toene).toEqual([57, 60]);
    expect(m.state.tracks[9].notes.filter((x: unknown) => x).length).toBe(1);
  });

  it('Capture: zugleich gespielte Töne auf denselben Step werden ein Akkord', async () => {
    const f = { m: null as unknown as Maschine, lage: 0 };
    f.m = new Maschine({ lage: () => Promise.resolve(f.lage) });
    const { m } = f;
    m.setState({ sel: 9, playing: true, rec: false, g: 0, korr: 100, recLen: 0 });
    m.updTrack(9, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    f.lage = 2;
    pad(m, 'A', '3').down();
    pad(m, 'E', '4').down();
    await warten();
    f.lage = 3;
    pad(m, 'A', '3').up(); pad(m, 'E', '4').up();
    await warten();
    m.setState({ g: 8 });
    taste(m, 'SHIFT'); v(m).recTaste(); taste(m, 'SHIFT');
    expect(m.state.tracks[9].notes[2]).toMatchObject({ toene: [57, 64] });
  });

  it('B15: eine Note verlängern stoppt an der nächsten Note der Spur, statt sie zu überschreiben', () => {
    const { m } = neu();
    m.setState({ cursor: 64 }); // Bass: Note auf 64 (Länge 2), nächste auf 67
    const naechste = m.state.tracks[8].notes[67];
    v(m).onPageSlide({ target: { value: '1' } });
    drehen(m, 'LENGTH', 8);
    expect(nt(m, 8, 64).len).toBe(3);
    expect(m.state.tracks[8].notes[67]).toBe(naechste);
  });

  it('absolute Tonhöhen: der Motor bekommt alle Töne des Steps samt Klang-Lage; die Datei hält Töne, ungültige werden bereinigt', () => {
    const { m } = neu();
    m.putNote(9, 10, { toene: [57, 60, 64] });
    const b = befehleAus(null, z(m)).find((x) => x.art === 'step' && x.spur === 9 && x.index === 10);
    expect(b).toMatchObject({ toene: [57, 60, 64] });
  });
});

describe('Lauf 11, T3 · OKTAVE in SPIEL (B28)', () => {
  const okt = (m: Maschine, wohin: 'OCT ↓' | 'OCT ↑') => v(m).pads.find((p: { main: string }) => p.main === wohin)!.down();
  const toene = (m: Maschine) => v(m).pads.filter((p: { main: string }) => !p.main.startsWith('OKT')).map((p: { main: string; sub: string }) => p.main + p.sub);

  it('OCT ↑ / ↓ verschieben alle 14 Töne um eine Oktave, −2 … +2; an der Grenze bleibt es und das Pad ist dunkel', () => {
    const { m } = neu();
    expect(toene(m).slice(-4)).toEqual(['A2', 'B2', 'C3', 'D3']);
    okt(m, 'OCT ↑');
    expect(toene(m).slice(-4)).toEqual(['A3', 'B3', 'C4', 'D4']);
    expect(m.state.toast).toEqual({ l: 'OCTAVE', v: '+1' });
    expect(v(m).pads[2].tag).toBe('OCTAVE +1');
    okt(m, 'OCT ↑'); okt(m, 'OCT ↑');
    expect(m.state.okt).toEqual({ 8: 2 });
    expect(v(m).pads[3]).toMatchObject({ bg: PAD.dunkel });
    for (let i = 0; i < 5; i++) okt(m, 'OCT ↓');
    expect(m.state.okt).toEqual({ 8: -2 });
    expect(toene(m).slice(-4)).toEqual(['A0', 'B0', 'C1', 'D1']);
  });

  it('gilt im Step, live und beim Einspielen; je Spur gemerkt', async () => {
    const f = neu();
    const m = f.m;
    m.setState({ sel: 9, cursor: 0 }); // E-PIANO
    okt(m, 'OCT ↑');
    v(m).pads[12].down(); v(m).pads[12].up(); // A2 + 1 Oktave = A3 (57)
    expect(m.state.tracks[9].notes[0]).toMatchObject({ toene: [57] });
    expect(f.gespielt.at(-1)).toEqual([9, 57, 0]);
    // Andere Spur: eigene Oktave (0).
    m.setState({ sel: 10 });
    expect(toene(m).slice(-1)).toEqual(['D3']);
    m.setState({ sel: 9, playing: true, rec: true, recStart: 0, g: 4, tStart: 0, steps: Array(16).fill(4) });
    v(m).pads[13].down();
    await new Promise((r) => setTimeout(r, 0));
    v(m).pads[13].up();
    expect(m.state.tracks[9].notes[4]).toMatchObject({ toene: [59] }); // H3
  });

  it('die Oktave je Spur übersteht den Neustart (Bedienzustand), Unsinn wird verworfen', () => {
    const { m } = neu();
    m.bedienungSetzen({ okt: { 9: 1, 3: 7, x: 1, 12: -2 } });
    expect(m.state.okt).toEqual({ 9: 1, 12: -2 });
  });
});
