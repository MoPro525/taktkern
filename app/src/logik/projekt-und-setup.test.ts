// Bedienung · Export, SETUP, Skins, Namenseingabe und Zeichenleiste, HILFE.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it } from 'vitest';
import { zeileVonEigenemKit } from './klanglisten';
import { Maschine } from './maschine';
import { lizenzZeilen, OPEN_SOURCE } from './musik';
import { MotorVerbindung } from '../motor';
import { FELDER, GERAET_FELDER } from './projekt';
import { PAD } from '../design';
import { AUDIO_PUFFER, HELLIGKEIT, HILFE as HILFE_EINTRAG, INFO, SETUP_FORMAT, SETUP_ITEMS, setupEinsetzen, SKIN, TASTEN_LICHT, VORZAEHLER, WERKSEINSTELLUNG } from './setup';
import { fertig, neu, taste, tasten, v } from './bedien-hilfe';
import paket from '../../package.json';

describe('Lauf 7, T7 · Export WAV und Stems', () => {
  it('PROJEKT-Liste: EXPORT WAV / EXPORT STEMS rufen den Export (Motor) auf', () => {
    const arten: string[] = [];
    const m = new Maschine({ exportieren: (a: string) => arten.push(a) });
    v(m).onViewSlide({ target: { value: '3' } });
    for (const projSel of [7, 8]) { // Liste: NAME, INTERPRET, SPEICHERN, SPEICHERN ALS, LADEN, LÖSCHEN, NEUES PROJEKT, EXPORT WAV, EXPORT STEMS, …
      m.setState({ projSel });
      v(m).toggle();
    }
    expect(arten).toEqual(['wav', 'stems']);
  });

  it('der Export wartet auf geladene Klänge, hält aber die laufenden Befehle nicht auf', async () => {
    const aufrufe: string[] = [];
    let exportFertig: (x: string[]) => void = () => undefined;
    const aufruf = (async (b: string, args?: Record<string, unknown>) => {
      aufrufe.push(b);
      if (b === 'exportieren') {
        expect(args).toMatchObject({ art: 'stems', name: 'BEAT 01', interpret: 'MÖCKER', spurnamen: ['KICK'] });
        return new Promise((r) => (exportFertig = r as (x: string[]) => void));
      }
      return undefined;
    }) as never;
    const mv = new MotorVerbindung(aufruf);
    mv.klaenge([{ spur: 0, kennung: 'x' }]);
    const p = mv.exportieren([{ art: 'leeren' }], 'stems', 'BEAT 01', 'MÖCKER', ['KICK']);
    await new Promise((r) => setTimeout(r, 0));
    mv.befehle([{ art: 'tempo', bpm: 100 }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(aufrufe).toEqual(['klaenge', 'exportieren', 'befehle']);
    exportFertig(['/a.wav']);
    expect(await p).toEqual(['/a.wav']);
  });
});

describe('Lauf 12, T2 (B41) · Auswahl nach dem Export', () => {
  const zeilen = (m: Maschine) => v(m).listRows.map((r: { name: string }) => r.name);
  it('nach dem Rechnen: Display sagt, wo die Datei liegt, Rad wählt IN FILES SICHERN · TEILEN · FERTIG, SET führt aus', () => {
    const wege: string[] = [];
    const m = new Maschine({ exportieren: () => undefined, exportZeigen: (w: string) => wege.push(w) });
    v(m).onViewSlide({ target: { value: '3' } });
    m.exportGespeichert('EXPORT WAV', 1);
    expect(zeilen(m)).toEqual(['IN FILES › TAKTKERN', 'SAVE TO FILES', 'SHARE', 'DONE']);
    expect(v(m).ctxLeft).toBe('EXPORT WAV · SAVED');
    expect(m.state.toast).toBeNull(); // „RECHNET …“ ist weg
    v(m).toggle();
    expect(wege).toEqual(['dateien']);
    expect(m.state.overlay).toBe('export'); // bleibt offen: danach geht auch TEILEN
    v(m).next(); v(m).toggle();
    expect(wege).toEqual(['dateien', 'teilen']);
    v(m).prev(); v(m).prev(); v(m).prev(); // die erste Zeile ist nicht wählbar
    expect(m.state.exportSel).toBe(1);
    v(m).onWheel({ target: { value: '3' } }); v(m).toggle();
    expect(wege).toEqual(['dateien', 'teilen']);
    expect(m.state.overlay).toBeNull();
    expect(zeilen(m)[0]).toBe('NAME: BEAT 01'); // zurück in der PROJEKT-Liste
  });

  it('STEMS nennt die Zahl der Dateien; Ansichts- und Funktionswechsel schließen die Auswahl ohne Wirkung', () => {
    const wege: string[] = [];
    const m = new Maschine({ exportZeigen: (w: string) => wege.push(w) });
    v(m).onViewSlide({ target: { value: '3' } });
    m.exportGespeichert('EXPORT STEMS', 9);
    expect(v(m).ctxLeft).toBe('EXPORT STEMS · 9 FILES');
    taste(m, 'PLAY');
    expect(m.state.overlay).toBeNull();
    m.exportGespeichert('EXPORT STEMS', 9);
    v(m).onViewSlide({ target: { value: '0' } });
    expect(m.state.overlay).toBeNull();
    expect(wege).toEqual([]);
  });
});

describe('Lauf 7, T16 · SETUP komplett', () => {
  const setupListe = (m: Maschine) => {
    m.setState({ view: 'setup', overlay: null, page: 'modus' });
    return v(m).listRows.map((r: { name: string }) => r.name);
  };
  const waehle = (m: Maschine, i: number) => m.setState({ setupSel: i });

  it('Liste nach Willi: ohne PAD-EMPFINDL., mit HILFE (Lauf 9) und INFO; die Stellen sind eine Quelle mit Speichern und Motor', () => {
    // Lauf 13 (B40, Regel B11): BEDIENGERÄUSCHE nach AUTO-SPEICHERN.
    // Lauf 16 (B34, Regel 7): LATENZ je Mikro hinten angehängt (ältere Geräte-Dateien behalten ihre Stellen).
    // Skins (S1, Willi 2026-10-30): SKIN ebenso hinten. B75 (Willi 2026-11-17): BACKGROUND PLAY ebenso.
    // F5 (Willi 2026-11-27): RATE TAKTKERN ebenso (ohne Wert, wie HELP und INFO).
    expect(SETUP_ITEMS.map((x) => x.n)).toEqual(['COUNT-IN', 'CLICK SOUND', 'BRIGHTNESS', 'KEY LIGHT', 'AUDIO BUFFER', 'AUTOSAVE', 'UI SOUNDS', 'FACTORY RESET', 'HELP', 'INFO', 'LATENCY AIRPODS', 'LATENCY IPHONE', 'LATENCY WIRED', 'SKIN', 'BACKGROUND PLAY', 'RATE TAKTKERN', 'TOUR' /* F12 (Willi 2026-11-28): ebenso, ohne Wert */, 'MANUAL' /* F13 (Willi 2026-11-28): ebenso */]);
    const { m } = neu();
    expect(setupListe(m)).not.toContain('PAD-EMPFINDL.');
    expect(m.state.setup.length).toBe(18);
  });

  it('INFO zeigt die Credits: nur Quellen ohne Nennungspflicht (CC0, gemeinfrei; Runde 26)', async () => {
    const { m } = neu();
    setupListe(m);
    waehle(m, INFO);
    v(m).toggle();
    expect(m.state.overlay).toBe('info');
    const r = v(m);
    expect(r.ctxLeft).toBe(`TAKTKERN virtual groovebox ${paket.version}`); // Lauf 14 (D14)
    expect(r.listRows[0].name).toBe('‹ BACK'); // Rückweg aus Listen (Willi 2026-11-27): feste erste Zeile
    expect(r.listRows[1]).toMatchObject({ name: expect.stringMatching(/^Versilian Studios/), tag: 'CC0 1.0' }); // erste Quelle (VCSL)
    // Willi 2026-10-30: Nutzer veröffentlichen ohne Kleingedrucktes — keine Quelle mit Nennungspflicht mehr.
    const { CREDITS } = await import('./musik');
    expect(CREDITS.length).toBeGreaterThan(50);
    for (const c of CREDITS) expect(c.lizenz).toMatch(/^(CC0 1\.0|Unlicense)/);
    for (const a of ['Alexander Holm', 'Harha', 'original_sound', 'Greg Sullivan', 'Paul Kellett']) expect(CREDITS.some((c) => c.name.startsWith(a))).toBe(false);
    v(m).toggle(); // SET zeigt den Titel der Quelle
    expect(m.state.toast).toBeTruthy();
  });

  it('INFO › SOFTWARE LICENSES: letzte Zeile der Credits, Bibliotheken mit Lizenz, SET zeigt den Lizenztext, das Rad blättert', () => {
    const { m } = neu();
    setupListe(m);
    waehle(m, INFO);
    v(m).toggle();
    const info = v(m);
    m.setState({ infoSel: (info.wheelMax as number) - 1 }); // das Rad zählt die feste Zeile „‹ BACK“ mit
    expect(v(m).listRows.find((x: { bg: string; name: string }) => x.bg !== 'transparent')!.name).toBe('SOFTWARE LICENSES');
    v(m).toggle();
    expect(m.state.overlay).toBe('oss');
    const liste = v(m);
    expect(liste.ctxLeft).toBe('SOFTWARE LICENSES');
    expect(liste.listRows[0].name).toBe('‹ BACK');
    const zeilen = liste.listRows.slice(1).map((x: { name: string; tag: string }) => x.tag);
    expect(zeilen.every((t: string) => t.length > 0)).toBe(true);
    const react = OPEN_SOURCE.findIndex((b) => b.name.startsWith('react '));
    expect(react).toBeGreaterThanOrEqual(0);
    m.setState({ ossSel: react });
    v(m).toggle();
    expect(m.state.overlay).toBe('osstext');
    const text = v(m);
    expect(text.ctxLeft).toBe(OPEN_SOURCE[react].name);
    expect(text.listRows.map((x: { name: string }) => x.name).join(' ')).toContain('MIT License');
    expect(text.listRows.every((x: { name: string }) => x.name.length <= 34)).toBe(true);
    v(m).onWheel({ target: { value: String(text.wheelMax) } }); // ans Ende: die letzte Zeile steht unten
    const ende = v(m);
    expect(ende.listRows).toHaveLength(6);
    expect(ende.listRows[5].name).toBe(lizenzZeilen(react).at(-1));
    v(m).toggle(); // SET führt zurück zur Liste
    expect(m.state.overlay).toBe('oss');
  });

  it('SOFTWARE LICENSES nennt jede Bibliothek mit Lizenz und Text', () => {
    expect(OPEN_SOURCE.length).toBeGreaterThan(100);
    for (const b of OPEN_SOURCE) {
      expect(b.lizenz).toMatch(/\S/);
      expect(lizenzZeilen(OPEN_SOURCE.indexOf(b)).length).toBeGreaterThan(3);
    }
  });

  it('HELLIGKEIT dimmt/hellt beide Displays, Stufe 4 = unverändert; TASTEN-LICHT AUS/NORMAL/HELL an Tasten und Pads', () => {
    const { m } = neu();
    expect(v(m).dispFilter).toBe('none');
    const s = m.state.setup.slice();
    s[HELLIGKEIT] = 0;
    m.setState({ setup: s });
    expect(v(m).dispFilter).toBe('brightness(0.55)');
    const lit = () => tasten(m).filter((k: { led: number }) => k.led > 0).length;
    expect(lit()).toBeGreaterThan(0);
    const s2 = m.state.setup.slice();
    s2[TASTEN_LICHT] = 0;
    m.setState({ setup: s2, padMode: 'spuren' });
    expect(lit()).toBe(0);
    expect(v(m).pads.every((p: { led: number }) => p.led === 0)).toBe(true);
    const s3 = m.state.setup.slice();
    s3[TASTEN_LICHT] = 2;
    m.setState({ setup: s3 });
    expect(tasten(m).some((k: { led: number }) => k.led === 2)).toBe(true); // Lauf 14: Stufe HELL
  });

  it('AUDIO-PUFFER zeigt dazu, was das System liefert, wenn es abweicht', () => {
    const { m } = neu();
    setupListe(m);
    const tag = () => v(m).listRows.find((r: { name: string }) => r.name === 'AUDIO BUFFER')!.tag;
    expect(tag()).toBe('128');
    m.setState({ pufferIst: 128 });
    expect(tag()).toBe('128');
    m.setState({ pufferIst: 256 });
    expect(tag()).toBe('128 · ACTUAL 256');
    const s = m.state.setup.slice();
    s[AUDIO_PUFFER] = 2;
    m.setState({ setup: s });
    expect(tag()).toBe('256');
  });

  it('WERKSEINSTELLUNG fragt nach (zweites SET), Rad dazwischen bricht ab; setzt nur SETUP zurück, eigene Kits bleiben', () => {
    const { m } = neu();
    setupListe(m);
    const s = m.state.setup.slice();
    s[HELLIGKEIT] = 0;
    s[VORZAEHLER] = 2;
    m.setState({ setup: s, kits: [{ name: 'KIT 01', slots: [] }] });
    waehle(m, WERKSEINSTELLUNG);
    v(m).toggle();
    expect(m.state.setup[HELLIGKEIT]).toBe(0); // erst nachgefragt
    v(m).onWheel({ target: { value: String(WERKSEINSTELLUNG - 1) } }); // Rad weg: Nachfrage verfällt
    v(m).onWheel({ target: { value: String(WERKSEINSTELLUNG) } });
    v(m).toggle();
    expect(m.state.setup[HELLIGKEIT]).toBe(0);
    v(m).toggle();
    expect(m.state.setup).toEqual(SETUP_ITEMS.map((x) => x.d));
    expect(m.state.kits.length).toBe(1);
  });

  it('Geräte-Datei: anderes setupFormat → Werkswerte; Unsinn → Werkswert', () => {
    expect(setupEinsetzen([4, 2, 1, 0, 3, 2, 0, 0], undefined)).toEqual(SETUP_ITEMS.map((x) => x.d));
    // Lauf 13: 10 Einträge; Lauf 16: dazu LATENZ ×3 mit Werkswert 0 ms (Stufe 30); Skins: SKIN mit Werkswert SILVER;
    // B75: BACKGROUND PLAY mit Werkswert ON; F5: RATE TAKTKERN ohne Wert; F12 TOUR und F13 MANUAL ebenso.
    expect(setupEinsetzen([2, 1, 0, 2, 3, 0, 0, 0], 3)).toEqual([2, 1, 0, 2, 3, 0, 0, 0, 0, 0, 30, 30, 30, 0, 1, 0, 0, 0]);
    expect(setupEinsetzen([9, -1, 'x', 1.5], 3)).toEqual([1, 0, 3, 1, 1, 1, 0, 0, 0, 0, 30, 30, 30, 0, 1, 0, 0, 0]);
    expect(setupEinsetzen(null, 3)).toEqual(SETUP_ITEMS.map((x) => x.d));
    // A2 (Willi 2026-11-27): Der Stand davor (Format 2) bleibt gültig — Skin, Latenz, Puffer bleiben —, nur COUNT-IN OFF
    // wird einmal zu 1 BAR; ein gewähltes 2 BARS bleibt. Im neuen Format bleibt OFF, wenn ich es wähle. Der Skin SAGE (2)
    // ist seit 1.2.0 entfallen und wird SILVER.
    expect(setupEinsetzen([0, 1, 0, 2, 3, 0, 0, 0, 0, 0, 12, 30, 30, 2, 0], 2)).toEqual([1, 1, 0, 2, 3, 0, 0, 0, 0, 0, 12, 30, 30, 0, 0, 0, 0, 0]);
    expect(setupEinsetzen([2, 1, 0, 2, 3, 0, 0, 0], 2)[0]).toBe(2);
    expect(setupEinsetzen([0, 1, 0, 2, 3, 0, 0, 0], 3)[0]).toBe(0);
  });
});

describe('Skins (Willi 2026-10-30, Regeln S1–S6)', () => {
  const skinZeile = (m: Maschine) => {
    m.setState({ view: 'setup', overlay: null, page: 'modus', setupSel: SKIN });
    // Die Liste zeigt nur einen Ausschnitt um die Auswahl.
    const zeile = (v(m).listRows as { name: string; tag: string }[]).find((r) => r.name === 'SKIN');
    if (!zeile) throw new Error('SKIN nicht in der Liste');
    return zeile;
  };

  it('S1, S2: SKIN in SETUP; SET wechselt SILVER → XMAS → SILVER und meldet den Skin', () => {
    const { m } = neu();
    m.setState({ season: { xmas2026: true, fenster: true } }); // XMAS gibt es nur mit Season-Freischaltung (season.test.ts)
    expect(skinZeile(m)).toMatchObject({ name: 'SKIN', tag: 'SILVER' });
    expect(v(m).skin).toBe('silver');
    v(m).toggle();
    expect(skinZeile(m).tag).toBe('XMAS');
    expect(v(m).skin).toBe('xmas');
    expect(m.state.toast).toMatchObject({ l: 'SETUP', v: 'SKIN · XMAS' });
    v(m).toggle();
    expect(skinZeile(m).tag).toBe('SILVER');
    expect(v(m).skin).toBe('silver');
    expect(m.state.toast).toMatchObject({ l: 'SETUP', v: 'SKIN · SILVER' });
  });

  it('S3: der Skin ist ein Wert der Geräte-Datei, kein Projektfeld; unlesbar → SILVER', () => {
    expect(GERAET_FELDER).toContain('setup');
    expect(FELDER).not.toContain('setup');
    const werk = SETUP_ITEMS.map((x) => x.d);
    // XMAS-Update 1.2.0: Wer BUTTER (1) oder SAGE (2) gewählt hatte (Stand 3 und älter), landet sauber auf SILVER und
    // nicht in XMAS, das jetzt an Stelle 1 steht; alles andere aus dem alten Stand bleibt.
    for (const alt of [2, 3]) {
      expect(setupEinsetzen(Object.assign([...werk], { [SKIN]: 1 }), alt)[SKIN], `Stand ${alt}`).toBe(0);
      expect(setupEinsetzen(Object.assign([...werk], { [SKIN]: 2 }), alt)[SKIN], `Stand ${alt}`).toBe(0);
    }
    expect(setupEinsetzen(Object.assign([...werk], { [SKIN]: 1, [AUDIO_PUFFER]: 3 }), 3)[AUDIO_PUFFER]).toBe(3);
    expect(SETUP_FORMAT).toBe(4);
    expect(setupEinsetzen(Object.assign([...werk], { [SKIN]: 1 }), SETUP_FORMAT)[SKIN]).toBe(1); // XMAS, im neuen Stand gewählt
    expect(setupEinsetzen(Object.assign([...werk], { [SKIN]: 2 }), SETUP_FORMAT)[SKIN]).toBe(0);
    expect(setupEinsetzen(Object.assign([...werk], { [SKIN]: 7 }), SETUP_FORMAT)[SKIN]).toBe(0);
  });

  it('S5: FACTORY RESET → SILVER', () => {
    const { m } = neu();
    m.setState({ setup: Object.assign([...m.state.setup], { [SKIN]: 1 }) });
    m.setState({ view: 'setup', overlay: null, page: 'modus', setupSel: WERKSEINSTELLUNG });
    v(m).toggle();
    v(m).toggle();
    expect(v(m).skin).toBe('silver');
  });
});

describe('Lauf 8, T5 · Namenseingabe wie am Gerät (B5)', () => {
  const ALPH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
  const rad = (m: Maschine, ch: string) => v(m).onWheel({ target: { value: String(ALPH.indexOf(ch)) } });
  const ed = (m: Maschine) => m.state.nameEd as unknown as { chars: string[]; pos: number };
  const name = (m: Maschine) => ed(m).chars.join('').trim();

  it('NEU beginnt leer an Stelle 1, kein Zufallsname; nur SPACE, DELETE, CANCEL, DONE leuchten, keine Funktionstaste', () => {
    const { m } = neu();
    m.setState({ view: 'projekt', projSel: 6 });
    v(m).toggle();
    v(m).toggle();
    expect(m.state.overlay).toBe('name');
    expect(m.state.nameEd).toMatchObject({ pos: 0, mode: 'new' });
    expect(name(m)).toBe('');
    const pads = v(m).pads;
    // F10 (Willi 2026-11-27): oberste Reihe, dazu CANCEL.
    expect(pads.map((p: { main: string }) => p.main)).toEqual(['SPACE', 'DELETE', 'CANCEL', 'DONE', '', '', '', '', '', '', '', '', '', '', '', '']);
    // DONE grün, DELETE rot (Farben aus Blender, von Willi abgenommen), SPACE und CANCEL hell.
    expect(pads.slice(0, 4).map((p: { bg: string }) => p.bg)).toEqual([PAD.hell, PAD.rot, PAD.hell, PAD.gruen]);
    expect(pads.slice(4).every((p: { bg: string }) => p.bg === PAD.dunkel)).toBe(true);
    expect(tasten(m).filter((k: { led: number }) => k.led > 0)).toEqual([]);
    for (const p of pads.filter((x: { main: string }) => !x.main)) p.down();
    expect(name(m)).toBe('');
  });

  it('Rad = Buchstabe, ▶ ◀ und SET = Stelle, LEER, LÖSCHEN, FERTIG', () => {
    const { m } = neu();
    m.setState({ view: 'projekt', projSel: 0 });
    v(m).toggle(); // NAME: „BEAT 01“, Stelle hinter dem Namen
    expect(ed(m).pos).toBe(7);
    for (let i = 0; i < 7; i++) v(m).pads[1].down(); // LÖSCHEN
    expect(name(m)).toBe('');
    expect(ed(m).pos).toBe(0);
    rad(m, 'K');
    v(m).next();
    rad(m, 'I');
    v(m).next();
    rad(m, 'C');
    v(m).next();
    rad(m, 'K');
    v(m).pads[0].down(); // LEER: Leerzeichen, eine Stelle weiter
    expect(ed(m).pos).toBe(4);
    v(m).prev();
    rad(m, 'X');
    expect(name(m)).toBe('KICX');
    v(m).toggle(); // Lauf 11 (B27): SET = nächste Stelle
    expect(ed(m).pos).toBe(4);
    fertig(m);
    expect(m.state.projName).toBe('KICX');
    expect(m.state.overlay).toBe('projekt');
  });
});

describe('Lauf 10, T2 · Zeichenleiste beim Benennen (B16)', () => {
  const ALPH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
  const hell = (m: Maschine) => v(m).nameLeiste.filter((z: { an: boolean }) => z.an).map((z: { ch: string }) => z.ch);

  it('jede Namenseingabe zeigt alle Zeichen in Rad-Reihenfolge; hervorgehoben ist das Zeichen an der Stelle', () => {
    const wege: [string, (m: Maschine) => void][] = [
      ['rename', (m) => { m.setState({ view: 'projekt', projSel: 0 }); v(m).toggle(); }],
      ['new', (m) => { m.setState({ view: 'projekt', projSel: 6 }); v(m).toggle(); v(m).toggle(); }],
      ['kit', (m) => { m.setState({ padMode: 'kit', shift: true, sel: 0 }); v(m).pads.find((p: { main: string }) => p.main === 'SAVE KIT')!.down(); }],
      ['kitname', (m) => { m.setState({ padMode: 'kit', shift: true, kits: [{ name: 'ALT', slots: [] }] }); v(m).pads.find((p: { main: string }) => p.main === 'LOAD KIT')!.down(); m.setState({ kitSel: zeileVonEigenemKit(m.state, 0) }); v(m).pads[0].down(); }],
      ['form', (m) => { m.setState({ padMode: 'formen', shift: true }); v(m).pads.find((p: { main: string }) => p.main === 'SAVE')!.down(); }],
    ];
    for (const [modus, oeffnen] of wege) {
      const { m } = neu();
      oeffnen(m);
      const ed = m.state.nameEd as unknown as { mode: string; chars: string[]; pos: number };
      expect(ed.mode).toBe(modus);
      expect(v(m).showName).toBe(true);
      expect(v(m).nameLeiste.map((z: { ch: string }) => z.ch).join('')).toBe(ALPH.replace(' ', '·'));
      const an = ed.chars[ed.pos];
      expect(hell(m)).toEqual([an === ' ' ? '·' : an]);
    }
  });

  it('das Rad bewegt die Hervorhebung mit; Zahlen und Bindestrich stehen am Ende; ▶ zur nächsten Stelle folgt deren Zeichen', () => {
    const { m } = neu();
    m.setState({ view: 'projekt', projSel: 0 });
    v(m).toggle(); // NAME: „BEAT 01“, Stelle 8 (leer)
    expect(hell(m)).toEqual(['·']);
    for (const ch of ['A', 'Z', '0', '9', '-']) {
      v(m).onWheel({ target: { value: String(ALPH.indexOf(ch)) } });
      expect(hell(m)).toEqual([ch]);
    }
    expect(v(m).nameLeiste.slice(-11).map((z: { ch: string }) => z.ch).join('')).toBe('0123456789-');
    v(m).prev(); // Stelle 7: „1“
    expect(hell(m)).toEqual(['1']);
    fertig(m); // keine Leiste mehr
    expect(v(m).showName).toBe(false);
    expect(v(m).nameLeiste).toEqual([]);
  });
});

describe('Lauf 9, T16 · HILFE für jede Funktion', () => {
  it('jedes Thema hat Text (höchstens 6 Zeilen „Stichwort · Satz“, je ≤ 34 Zeichen), beginnt beim Thema der Funktion, nennt den neuen Stand', () => {
    const { m } = neu();
    m.setState({ padMode: 'master', view: 'setup', setupSel: HILFE_EINTRAG });
    v(m).toggle(); // SET auf HILFE
    expect(m.state.overlay).toBe('hilfe');
    expect(v(m).ctxLeft).toBe('HELP · MASTER');
    const themen = v(m).listRows.length >= 0 ? m.state.helpIdx : 0;
    expect(themen).toBeGreaterThan(0);
    const texte: Record<string, string[]> = {};
    for (let i = 0; i < 22; i++) { // Lauf 12: Thema PROJEKT dazu; Lauf 15: SAMPLE; Lauf 16: NOTE, VOCALS; F15: DRUMS entfällt; 1.2.0: STEP
      m.setState({ helpIdx: i });
      const z = v(m).listRows.map((r: { name: string }) => r.name);
      texte[v(m).ctxLeft as string] = z;
      expect(z.length, v(m).ctxLeft).toBeGreaterThan(0);
      expect(z.length, v(m).ctxLeft).toBeLessThanOrEqual(6);
      for (const zeile of z) expect(zeile.length, zeile).toBeLessThanOrEqual(34);
    }
    expect(Object.keys(texte)).toHaveLength(22);
    // Lauf 16: NOTE nennt die Mini-Längen (B45), VOCALS Anlegen, REC, Takes, Löschen, Latenz (B34).
    expect(texte['HELP · NOTE'].join(' ')).toMatch(/1\/8 1\/4 1\/2 STP.*FULL, then 1\/8/);
    // Lauf 17 (B46): dazu die drei Stimm-Effekte (der Hinweis „Take wird nicht gedehnt“ wich ihnen); Lauf 18 (R2): Tipp
    // statt Halten.
    expect(texte['HELP · VOCALS'].join(' ')).toMatch(/one pass · STOP keeps it.*OFFSET · TIMING: shift the take.*SET confirms.*per mic.*TUNE HARMONY VOCODER.*TAP · effect on · knobs · off/);
    // Lauf 18 (R1, R2): BEDIENUNG nennt die REC-Seite; weder VOCALS noch BEDIENUNG sagen „halten“.
    expect(texte['HELP · BASICS'].join(' ')).toContain('REC · on while stopped: REC page');
    expect([...texte['HELP · VOCALS'], ...texte['HELP · BASICS']].join(' ')).not.toMatch(/hold/i);
    // Lauf 15 (B33), 1.2.0: SAMPLE nennt den Weg dorthin (SOUND), Schwelle und Ende, Import vieler Dateien, Resample,
    // Art, die Gesangsspur; STEP (F22) Tipp, Halten, Takt und Rad.
    expect(texte['HELP · SAMPLE'].join(' ')).toMatch(/SOUND, category SAMPLE.*threshold.*SET ends.*folder.*sample.*root.*vocal track/);
    expect(texte['HELP · STEP'].join(' ')).toMatch(/sets or clears.*HOLD · selects.*HOLD \+ WHEEL · note of the step.*WHEEL · picks the track, all 16.*SET \+ WHEEL · clears.*bar/); // F28
    const alles = Object.values(texte).flat().join(' ');
    // Neuer Stand: Teile, Akkorde mit Vorschub und Vorschlägen (seit „Akkorde neu“), TONART unter PROJEKT, FORMEN,
    // MIX/MASTER; nichts mehr von Szenen, Würfeln, FILL, Akkordspur, ARP-Seite, Folgen.
    for (const wort of ['part', 'cursor advance', 'often follows', 'BEST fits', 'SHIFT + CHORD', 'USER', 'level', 'max 4', 'chord in step']) expect(alles).toContain(wort);
    expect(alles).not.toMatch(/progression/i);
    // Lauf 10: Motorfader, 16 Lautstärken, Vorhören beim Drehen, FORMEN anspielen, Spurname aus dem Ordner, SETUP.
    for (const wort of ['motor fader', '16 velocities', 'marked sound plays', 'the marked entry', 'named after folder', 'SETUP']) expect(alles).toContain(wort);
    // Lauf 11: OKTAVE-Pads, VORHÖREN-Pad in SOUND; ZULETZT gibt es nicht mehr.
    for (const wort of ['OCT ↓ ↑', 'PREVIEW · bottom right pad']) expect(alles).toContain(wort);
    // Lauf 12: Export-Auswahl, Spur-Effekte im Takt, FORMEN-Bilder, Pegel, HALL/ECHO.
    for (const wort of ['save to files, share', 'Chopped, Wander', 'steps: crush', 'real level per track', 'REVERB/ECHO', 'TOO LOUD']) expect(alles).toContain(wort);
    // Lauf 13: FORMEN Reihe 4 spielt an (ersetzt „Spur anspielen“ der Reihen 3–4 aus Lauf 10), 16 Kit-Pads, Reihe 3.
    for (const wort of ['audition: notes/levels', '16 kit pads', 'DENSITY 0 off', 'same in export']) expect(alles).toContain(wort);
    // F15: DRUMS als eigene Funktion gibt es nicht mehr. 1.2.0: KIT liegt auf SHIFT + STEP, SAMPLE nicht mehr auf SHIFT + KIT.
    expect(texte['HELP · DRUMS']).toBeUndefined();
    expect(texte['HELP · KIT'].join(' ')).toContain('OPEN · SHIFT + STEP');
    expect(alles).not.toContain('SHIFT + KIT');
    expect(alles).not.toContain('RECENT');
    // Englisch überall (2026-10-27): kein deutscher Buchstabe mehr in der Hilfe.
    expect(alles).not.toMatch(/[äöüÄÖÜß]/);
    for (const alt of ['scene', 'dice', 'FILL', 'chord track']) expect(alles).not.toContain(alt);
  });
});

describe('Rückweg aus Listen und der Namenseingabe (Willi 2026-11-27, Reddit-Feedback)', () => {
  const zeilen = (m: Maschine) => v(m).listRows as { name: string; bg: string }[];
  const markiert = (m: Maschine) => zeilen(m).find((r) => r.bg !== 'transparent')!.name;
  const offen = (m: Maschine, was: Record<string, unknown>) => { m.setState(was); v(m).toggle(); };

  it('jede Liste, die SET geöffnet hat, zeigt „‹ BACK“ als feste erste Zeile, auch mitten in einer langen Liste', () => {
    for (const [was, overlay] of [[{ view: 'projekt', projSel: 4 }, 'projekte'], [{ view: 'projekt', projSel: 5 }, 'projLoeschen'], [{ view: 'setup', setupSel: INFO }, 'info']] as const) {
      const { m } = neu();
      offen(m, was);
      expect(m.state.overlay).toBe(overlay);
      expect(zeilen(m)[0].name).toBe('‹ BACK');
      expect(zeilen(m).length).toBeLessThanOrEqual(6);
    }
    const { m } = neu();
    offen(m, { view: 'setup', setupSel: INFO });
    v(m).onWheel({ target: { value: String(v(m).wheelMax) } }); // ganz ans Ende
    expect(markiert(m)).toBe('SOFTWARE LICENSES');
    expect(zeilen(m)[0].name).toBe('‹ BACK');
    // Die Listen der obersten Ebene haben keinen Rückweg nötig.
    m.setState({ overlay: null, view: 'projekt' });
    expect(zeilen(m)[0].name).not.toBe('‹ BACK');
  });

  it('Rad und ◀ fahren über die erste Zeile hinaus auf „‹ BACK“, ▶ wieder hinein; SET führt in die Liste davor', () => {
    const { m } = neu();
    offen(m, { view: 'projekt', projSel: 4 }); // LOAD
    expect(markiert(m)).not.toBe('‹ BACK');
    v(m).prev();
    expect(markiert(m)).toBe('‹ BACK');
    v(m).prev(); // bleibt
    expect(markiert(m)).toBe('‹ BACK');
    v(m).next();
    expect(markiert(m)).toBe((m.state.projects as unknown as { name: string }[])[0].name);
    v(m).onWheel({ target: { value: '0' } });
    expect(markiert(m)).toBe('‹ BACK');
    const projekt = m.state.projId;
    v(m).toggle();
    expect([m.state.overlay, m.state.projId, m.state.zurueckZeile]).toEqual(['projekt', projekt, false]);
    expect(zeilen(m)[0].name).not.toBe('‹ BACK');
    // SOFTWARE LICENSES liegt zwei Ebenen tief: zurück Ebene für Ebene.
    offen(m, { view: 'setup', overlay: null, setupSel: INFO });
    m.setState({ infoSel: (v(m).wheelMax as number) - 1 });
    v(m).toggle();
    expect(m.state.overlay).toBe('oss');
    v(m).onWheel({ target: { value: '0' } });
    v(m).toggle();
    expect(m.state.overlay).toBe('info');
    v(m).onWheel({ target: { value: '0' } });
    v(m).toggle();
    expect(m.state.overlay).toBe(null);
  });

  it('auf „‹ BACK“ löscht SET nichts, und die Markierung überlebt keinen Wechsel der Liste', () => {
    const { m } = neu();
    offen(m, { view: 'projekt', projSel: 5 }); // DELETE
    const vorher = (m.state.projects as unknown[]).length;
    v(m).onWheel({ target: { value: '2' } });
    v(m).toggle(); // fragt
    expect(m.state.projLoesch).toBeTruthy();
    v(m).onWheel({ target: { value: '0' } }); // auf BACK: Frage weg
    expect(m.state.projLoesch).toBeNull();
    v(m).toggle();
    expect([(m.state.projects as unknown[]).length, m.state.overlay]).toEqual([vorher, 'projekt']);
    offen(m, { projSel: 4 });
    v(m).prev();
    expect(m.state.zurueckZeile).toBe(true);
    m.setState({ view: 'spur', overlay: null });
    expect(m.state.zurueckZeile).toBe(false);
  });

  it('CANCEL in der Namenseingabe: nichts ändert sich, zurück dorthin, wo sie geöffnet wurde', () => {
    const { m } = neu();
    const alt = m.state.projName;
    offen(m, { view: 'projekt', projSel: 0 }); // NAME
    v(m).pads[1].down(); v(m).pads[1].down();
    const cancel = () => v(m).pads.find((p: { main: string }) => p.main === 'CANCEL')!.down();
    cancel();
    expect([m.state.overlay, m.state.nameEd, m.state.projName]).toEqual(['projekt', null, alt]);
    // NEW PROJECT abbrechen: kein neues Projekt.
    const id = m.state.projId;
    offen(m, { projSel: 6 }); v(m).toggle();
    expect(m.state.nameEd).toMatchObject({ mode: 'new' });
    cancel();
    expect([m.state.overlay, m.state.nameEd, m.state.projId]).toEqual(['projekt', null, id]);
  });
});
