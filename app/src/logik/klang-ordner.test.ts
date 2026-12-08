// Lauf 8, B13: Unterordner und Genres an einer Stelle (`assets/klang-ordner.json`). Jeder Klang der Bibliothek steht
// genau einmal in einem Unterordner, jedes Kit hat ein Genre, es gibt keine leeren Unterordner.
import { describe, expect, it } from 'vitest';
import verzeichnis from '../../../assets/klaenge/instrumente/instruments.json';
import daten from '../../../assets/klang-ordner.json';
import { CATS, einstimmig, kennung, klangLaden, ORDNER, rolle, SAMPLE_LISTE, SOUND0, SOUNDS, spurArt, spurFxListe, spurName, spurTon, tonName } from './musik';

type Ins = { id: string; category: string; hidden?: boolean; pieces?: { id: string }[] };
const alle = (verzeichnis as { instruments: Ins[] }).instruments.filter((i) => !i.hidden);

describe('Klang-Ordner (B13)', () => {
  it('jede Kennung der Bibliothek genau einmal in einem Unterordner', () => {
    const erwartet = alle.flatMap((i) => (i.pieces ? i.pieces.map((t) => `${i.id}/${t.id}`) : [i.id])).sort();
    const gelistet = CATS.flatMap((c) => SOUNDS[c]).map((n) => kennung(n, 0)).filter((k): k is string => !!k).sort();
    expect(gelistet).toEqual(erwartet);
  });

  it('jedes Kit hat ein Genre aus der Genre-Liste; keine Zuordnung zu einem unbekannten Kit', () => {
    const kits = alle.filter((i) => i.pieces && i.category !== 'FX').map((i) => i.id).sort();
    expect(Object.keys(daten.drums.kits).sort()).toEqual(kits);
    for (const g of Object.values(daten.drums.kits)) expect(daten.drums.genres).toContain(g);
  });

  it('keine leeren Unterordner, höchstens 7 je Kategorie (Platz 8 = VORHÖREN, Lauf 11); SAMPLE ohne Bibliotheks-Ordner (Lauf 15, B33)', () => {
    expect(CATS[7]).toBe('SAMPLE');
    expect(ORDNER.SAMPLE).toEqual([]);
    for (const c of CATS.filter((x) => x !== 'SAMPLE')) {
      expect(ORDNER[c].length).toBeGreaterThan(0);
      expect(ORDNER[c].length).toBeLessThanOrEqual(7);
      for (const o of ORDNER[c]) expect(o.eintraege.some((e) => !e.kopf)).toBe(true);
    }
    expect(ORDNER.DRUMS.map((o) => o.name)).toEqual(['KICK', 'SNARE', 'CLAP', 'HI-HAT', 'CYMBAL', 'TOM', 'PERC']);
  });

  it('SAMPLE WÄHLEN: dieselbe Ordnung, Unterordner und Genres als Zwischenzeilen; Demo-Spuren stehen darin', () => {
    expect(SAMPLE_LISTE.filter((e) => e.kopf === 'ordner').map((e) => e.name)).toEqual(ORDNER.DRUMS.map((o) => o.name));
    expect(SAMPLE_LISTE.filter((e) => !e.kopf).map((e) => e.name)).toEqual(SOUNDS.DRUMS);
    for (const n of SOUND0.slice(0, 8)) expect(SOUNDS.DRUMS).toContain(n);
  });

  it('Startbelegung klingt wie vorher: Drum-Teile haben dieselbe Kennung wie das TR-808-Kit je Rolle', () => {
    expect(SOUND0.slice(0, 8).map((n, i) => kennung(n, i))).toEqual([
      'fischer-tr808-kit/r808-kick', 'fischer-tr808-kit/r808-snare', 'fischer-tr808-kit/r808-clap',
      'fischer-tr808-kit/r808-hat-closed', 'fischer-tr808-kit/r808-hat-open', 'fischer-tr808-kit/r808-tom-hi',
      'fischer-tr808-kit/r808-rim', 'fischer-tr808-kit/r808-cowbell', // wie die Pads in Build 10 („Cowbell TR-808“)
    ]);
  });
});

describe('Lauf 12, T4 (B39) · 808 beim Bass', () => {
  const NEU = ['808 (1 s) · 808 Trap', '808 (3 s) · 808 Trap', '808 Drill · 808 Trap', '808 Kick (C1) · Trap & Drill', '808 Kick (F1) · Trap & Drill',
    '808 Stab · Trap & Drill', '808 Stab Saturated · Trap & Drill', '808 Distorted · Trap & Drill', '808 Distorted (C1) · Trap & Drill',
    '808 Distorted (F1) · Trap & Drill', '808 Long · analog drum machine']; // Reverse Bass (Harha, CC BY) seit Runde 26 entfernt
  const ordner = (kat: string, name: string) => ORDNER[kat].find((o) => o.name === name)!.eintraege.map((e) => e.name);

  it('BASS › 808 (vorher „808 · SUB“): der bisherige 808-Bass und die elf aus den Kits', () => {
    expect(ORDNER.BASS.map((o) => o.name)).toEqual(['SYNTH BASS', '808', 'ELECTRIC BASS', 'UPRIGHT BASS']);
    expect(ordner('BASS', '808')).toEqual(['808 Bass · Trap Vault', ...NEU]);
  });

  it('sie spielen wie jeder Bass: Melodie, einstimmig (Glide), Rolle Bass, Spur heißt 808, eine Oktave tiefer', () => {
    for (const n of NEU) {
      expect(spurArt(n, 9)).toBe('melodie');
      expect(einstimmig(n, 9)).toBe(true);
      expect(rolle(n, 9)).toBe('bass');
      expect(spurName(n, 9)).toBe('808');
      // C3 auf dem Pad klingt als C (Bass eine Oktave tiefer); der Motor stimmt nach dem gemessenen Grundton (grundton_808.rs).
      expect(tonName(spurTon({ sound: n }, 9, 48, 0))).toEqual(['C', '2']);
      // auch auf einer Kit-Spur bleibt es ein Ton, kein Einmal-Schlag
      expect(spurArt(n, 0)).toBe('melodie');
    }
  });

  it('DRUMS › KICK ohne die langen 808er; kurze Kicks und Hardstyle-/Hardcore-Kicks bleiben', () => {
    const kick = ordner('DRUMS', 'KICK');
    for (const n of NEU) expect(SOUNDS.DRUMS).not.toContain(n);
    // die bisherigen Kit-Namen der zwölf (Kennung = Kit-Teil) gibt es nicht mehr
    for (const alt of ['Kick verzerrt (C1) · Trap & Drill', 'Kick verzerrt (F1) · Trap & Drill', 'Kick lang · TR-808', '808 (1 s) · 808 Trap']) {
      expect(kennung(alt, 0)?.includes('/') ?? false).toBe(false);
    }
    for (const n of ['Kick · Analog 808', '808 Low · Trap & Drill', '808-Kick Round · Trap & Drill', 'Kick E · Hardstyle', 'Kick Layered · Hardstyle', 'Kick Acer · Hardtekk', 'Hardcore (G1) · Kick Collection', 'Kick · 808 Trap']) expect(kick).toContain(n);
  });

  it('Kit-Startbelegung: ganze Kits (ältere Projekte, eigene Kits) geben Spur 1 weiter eine kurze Kick; die Demo bleibt', () => {
    expect(kennung('Kit 808 Trap · Johnnie Holiday', 0)).toBe('jh-808-trap-kit/jh-kick');
    expect(kennung('Kit Trap & Drill · MBase 11 & Trap Vault', 0)).toBe('mb-trap-drill-kit/td-kick-punch');
    expect(kennung('Kit Analog 808 · Michael Fischer', 0)).toBe('fischer-tr808-kit/r808-kick');
    for (let spur = 0; spur < 8; spur++) expect(kennung(SOUND0[spur], spur)).not.toBeNull();
  });
});

describe('Runde 25 (B65) · Hip-Hop-Klänge aus Hörrunde 3', () => {
  const ordner = (kat: string, name: string) => ORDNER[kat].find((o) => o.name === name)!.eintraege.map((e) => e.name);

  it('KEYS › E-PIANO: Reed E-Piano, FM-E-Piano, Tine E-Piano, Stage Piano, Reed Piano, alle gespielt wie Melodie (Runde 27: Tine und Reed selbst synthetisiert)', () => {
    const neu = ['Reed E-Piano · modeled', 'FM E-Piano · 80s FM module', 'Tine E-Piano · modeled', 'Stage Piano · analog', 'Reed Piano · 70s electric'];
    expect(ordner('KEYS', 'E-PIANO')).toEqual(neu);
    for (const n of neu) expect(spurArt(n, 9)).toBe('melodie');
  });

  it('FX › VINYL · SCRATCH: drei Vinyl-Klänge und sechs Scratches, alles Einmal-Schläge (XMAS-Update: zusammengelegt, Willi 2026-11-30)', () => {
    expect(ordner('FX', 'VINYL · SCRATCH')).toHaveLength(9);
    for (const n of ordner('FX', 'VINYL · SCRATCH')) expect(spurArt(n, 9)).toBe('schlag');
  });

  it('Kits Boom-Bap und Lo-Fi Staub im Genre LO-FI; ganze Kits legen die Hi-Hats auf die richtigen Spuren', () => {
    expect(daten.drums.kits['bb-boombap-kit']).toBe('LO-FI');
    expect(daten.drums.kits['lf-lofi-staub-kit']).toBe('LO-FI');
    expect(ordner('DRUMS', 'KICK')).toContain('Kick Band · Boom-Bap');
    expect(ordner('DRUMS', 'CYMBAL')).toContain('Ride Band · Boom-Bap');
    expect(ordner('DRUMS', 'CLAP')).toContain('Snap · Lo-Fi Dust');
    const bb = (spur: number) => kennung('Kit Boom-Bap · Band & Cassette', spur);
    expect([0, 1, 3, 4, 6].map(bb)).toEqual(['bb-boombap-kit/bb-kick-band', 'bb-boombap-kit/bb-snare-band', 'bb-boombap-kit/bb-hat-closed',
      'bb-boombap-kit/bb-hat-open', 'bb-boombap-kit/bb-rim-band']);
    const lf = (spur: number) => kennung('Kit Lo-Fi Dust · Freesound CC0', spur);
    expect([2, 3, 4].map(lf)).toEqual(['lf-lofi-staub-kit/lf-snap', 'lf-lofi-staub-kit/lf-hat-closed', 'lf-lofi-staub-kit/lf-hat-open']);
  });
});

describe('XMAS-Update 1.2.0 (F20, Willi 2026-11-30) · Weihnachtsklänge', () => {
  const ordner = (kat: string, name: string) => ORDNER[kat].find((o) => o.name === name)!.eintraege.map((e) => e.name);

  it.skip('FX › XMAS als siebter FX-Ordner mit sechs Effekten', () => {
    expect(ORDNER.FX.map((o) => o.name)).toEqual(['RISER', 'IMPACT', 'SWEEP', 'SIREN · LASER', 'GLITCH', 'VINYL · SCRATCH', 'XMAS']);
    expect(ordner('FX', 'XMAS')).toEqual(['Fireplace · Christmas', 'Ho Ho Ho · Christmas', 'Church Bells · Christmas',
      'Match & Candle · Christmas', 'Toy Train Whistle · Christmas', 'Wind Chimes · Christmas']);
  });

  it('Melodie-Instrumente in KEYS › BELLS und MALLETS, LEADS › FLUTE und REED, PADS › CHOIR und BOWED', () => {
    expect(ordner('KEYS', 'BELLS')).toEqual(['Tubular Bells · VCSL', 'Hand Chimes · VCSL', 'Toy Glockenspiel · vintage', 'Music Box · hand-crank']);
    expect(ordner('KEYS', 'MALLETS')).toContain('Steel Tongue Drum · hollandm');
    expect(ordner('LEADS', 'FLUTE')).toEqual(expect.arrayContaining(['Ocarina · VCSL', 'Piccolo · VSCO']));
    expect(ordner('LEADS', 'REED')).toEqual(['Harmonica · chromatic', 'Accordion · Cellini']);
    expect(ordner('PADS', 'CHOIR')).toEqual(expect.arrayContaining(['Choir Aah · amateur group', 'Choir Ooh · amateur group']));
    expect(ordner('PADS', 'BOWED')).toEqual(['Bowed Psaltery · VCSL', 'Wine Glasses · VCSL']);
    for (const n of ['Tubular Bells · VCSL', 'Ocarina · VCSL', 'Choir Aah · amateur group']) expect(spurArt(n, 9)).toBe('melodie');
  });

  it.skip('Kit XMAS Pop im Genre XMAS belegt die Spuren 1–8 wie besprochen', () => {
    expect((daten.drums.kits as Record<string, string>)['xp-xmas-pop-kit']).toBe('XMAS');
    const xp = (spur: number) => kennung('Kit XMAS Pop · Christmas', spur);
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(xp)).toEqual(['xp-kick', 'xp-snare', 'xp-clap', 'xp-hat-closed', 'xp-hat-open',
      'xp-tambourine', 'xp-tubular-bell', 'xp-ride-bell'].map((t) => 'xp-xmas-pop-kit/' + t));
    expect(ordner('DRUMS', 'SNARE')).toEqual(expect.arrayContaining(['Snare 80s Power · XMAS Pop', 'Snare Orchestra · XMAS Pop']));
    expect(ordner('DRUMS', 'CYMBAL')).toContain('Cymbal Bell · XMAS Pop');
  });
});

describe('Lauf 12, T8 (B36) · neue Spur-Effekte nach Rolle', () => {
  const pads = (name: string, spur: number) => spurFxListe(name, spur);
  it('erscheinen nur bei passenden Klängen, höchstens 16 je Rolle', () => {
    const flaeche = pads(SOUND0[11], 11), keys = pads(SOUND0[9], 9), snare = pads(SOUND0[1], 1), hat = pads(SOUND0[3], 3), kick = pads(SOUND0[0], 0), bass = pads(SOUND0[8], 8);
    for (const n of ['Float', 'Jet', 'Chopped', 'Wander', 'Phone', 'Tape']) expect(flaeche).toContain(n);
    for (const n of ['Float', 'Chopped', 'Wander', 'Phone', 'Tape']) expect(keys).toContain(n);
    expect(keys).not.toContain('Jet');
    expect(snare).toEqual(expect.arrayContaining(['Phone', 'Reverse Reverb']));
    expect(snare).not.toContain('Float');
    expect(hat).toEqual(expect.arrayContaining(['Jet', 'Wander']));
    expect(hat).not.toContain('Reverse Reverb');
    expect(kick).toContain('Tape');
    expect(bass).toContain('Tape');
    expect(bass).not.toContain('Chopped');
    for (const l of [flaeche, keys, snare, hat, kick, bass]) expect(l.length).toBeLessThanOrEqual(16);
  });
});

describe('Keine Hersteller- und Produktnamen in den Klangnamen (Willi 2026-10-30, App-Review-Regel 5.2.1)', () => {
  it('kein Klang heißt nach Roland, Moog, Korg & Co.; alte Namen laden die neuen Klänge', () => {
    const marken = /Roland|Moog|Korg|Arturia|Akai|Yamaha|Kawai|DX7|Waldorf|Fender|DSI|Metasynth|Hohner|Wurlitzer|Steinway|Unitra|TR-808|Juno|Jupiter|Rhodes|Pianet|Nord Drum|Mopho/i;
    const namen = [...Object.values(SOUNDS).flat(), ...SAMPLE_LISTE.map((e) => e.name)];
    expect(namen.length).toBeGreaterThan(100);
    expect(namen.filter((n) => marken.test(n))).toEqual([]);
    expect(klangLaden('Kick · TR-808')).toBe('Kick · Analog 808');
    expect(klangLaden('Rhodes · mda ePiano')).toBe('Tine E-Piano · modeled'); // Runde 27: eigene Synthese statt mda ePiano
    expect(klangLaden('Acid Bass · Roland SH-2')).toBe('Acid Bass · 70s mono synth');
    expect(klangLaden('Kit TR-808 · Michael Fischer')).toBe('Kit Analog 808 · Michael Fischer');
    expect(klangLaden('Kit Nord Drum · menegass')).toBe('Kit Modeled Drums · menegass');
    expect(klangLaden('Hi-Hat Open · MoPhO Analog')).toBe('Hi-Hat Open · Mono Synth Drums');
  });
});

describe('Runde 26 (Willi 2026-10-30) · Klänge mit Nennungspflicht entfernt', () => {
  const WEG: [string, string][] = [
    ['salamander-piano', 'vcsl-piano-kawai'], ['harha-hardstyle-kit/hs-kick-e2', 'hsk-hardstyle-kit/hsk-kick-e'],
    ['harha-hardstyle-kit/hs-snare', 'hsk-hardstyle-kit/hsk-snare'],
    // Wurlitzer und Rhodes: eigene Synthese (Runde 27, Willi 2026-10-31); Reverse Bass ersatzlos, nächster vorhandener Klang
    ['gs-wurlitzer', 'tk-reed-epiano'], ['mda-rhodes', 'tk-tine-epiano'], ['808-hs-reverse-bass', '808-td-dist'],
  ];

  it('nicht mehr in der Bibliothek und in keinem Ordner', () => {
    const ids = new Set(alle.flatMap((i) => [i.id, ...(i.pieces ?? []).map((t) => `${i.id}/${t.id}`)]));
    for (const [weg] of WEG) expect(ids.has(weg)).toBe(false);
    expect(ids.has('harha-hardstyle-kit')).toBe(false);
    expect(JSON.stringify(daten)).not.toMatch(/salamander|gs-wurlitzer|mda-rhodes|harha|reverse-bass/);
  });

  it('Projekte mit einem entfernten Klang laden seinen CC0-Ersatz bzw. den nächsten vorhandenen (Kennung und alter Name)', () => {
    for (const [weg, ersatz] of WEG) expect(kennung(klangLaden(weg), 9)).toBe(ersatz);
    expect(kennung(klangLaden('Wurlitzer EP200 · hart angeschlagen'), 9)).toBe('tk-reed-epiano');
    expect(kennung(klangLaden('Tine E-Piano · mda ePiano'), 9)).toBe('tk-tine-epiano');
    expect(kennung(klangLaden('Reed E-Piano · hard struck'), 9)).toBe('tk-reed-epiano');
    expect(kennung(klangLaden('Flügel · Salamander'), 9)).toBe('vcsl-piano-kawai');
    expect(kennung(klangLaden('Kit Hardstyle · Harha'), 0)).toMatch(/^hsk-hardstyle-kit\/hsk-kick/);
  });

  it('CC0-Ersatz in den Ordnern: Flügel vorne in KEYS › GRAND PIANO, Hardstyle-Kit im Genre HARD', () => {
    const ordner = (kat: string, name: string) => ORDNER[kat].find((o) => o.name === name)!.eintraege.map((e) => e.name);
    expect(ordner('KEYS', 'GRAND PIANO')[0]).toBe('Grand Piano · studio');
    expect((daten as { drums: { kits: Record<string, string> } }).drums.kits['hsk-hardstyle-kit']).toBe('HARD');
    expect(ordner('DRUMS', 'PERC')).toContain('Screech · Hardstyle');
  });
});
