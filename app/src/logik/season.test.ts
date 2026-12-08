// Start nach dem Update und Season (XMAS-Update 1.2.0, Regeln 1–6 von Willi am 2026-12-01 bestätigt, in season.ts).
// Über die echte Speicherung: Geräte-Datei → Start → Fenster, Skin, Freischaltung, und was beim nächsten Start bleibt.
// Die Uhr stellt jeder Test selbst (`globalThis.__taktkernUhr`, Vorgabe in test-uhr.ts: nach der Season).
import { afterEach, describe, expect, it } from 'vitest';
import { v } from './bedien-hilfe';
import { CATS, kitSampleListe, kitZeilen, ordnerVon, zeileVonEigenemKit } from './klanglisten';
import { Maschine } from './maschine';
import { WERK_KITS, WERK_KLAENGE, WERK_ORDNER } from './musik';
import { werkseinstellung, type Ablage } from './projekt';
import { GESPERRT, SEASON_ENDE, XMAS_SKIN, setupWahl } from './season';
import { SETUP_FORMAT, SETUP_ITEMS, SKIN, TOUR, setupWerk } from './setup';
import { skinLesen, Speicherung } from './speicherung';

type Z = Record<string, unknown>;
const g = globalThis as { __taktkernUhr?: number };
const NACH_TEST_UHR = g.__taktkernUhr;
afterEach(() => { g.__taktkernUhr = NACH_TEST_UHR; });

const IN_SEASON = new Date(2026, 11, 3, 18, 0).getTime();
const LETZTE_MINUTE = new Date(2026, 11, 31, 23, 59).getTime();
const NACH_SEASON = new Date(2027, 0, 2, 10, 0).getTime();
const uhr = (t: number) => { g.__taktkernUhr = t; };

class Speicher implements Ablage {
  dateien = new Map<string, string>();
  async liste(b: string) { return [...this.dateien.keys()].filter((k) => k.startsWith(b + '/')).map((k) => k.slice(b.length + 1)).sort(); }
  async lesen(b: string, n: string) { return this.dateien.get(`${b}/${n}`) ?? null; }
  async schreiben(b: string, n: string, inhalt: string) { this.dateien.set(`${b}/${n}`, inhalt); }
  async loeschen(b: string, n: string) { this.dateien.delete(`${b}/${n}`); }
}

/** Geräte-Datei wie aus 1.1.0 (SETUP-Stand 3, an SKIN 0 SILVER, 1 BUTTER, 2 SAGE); die Tour-Frage kam schon. */
function aus110(skin: number) {
  const a = new Speicher();
  const setup = setupWerk(); setup[SKIN] = skin;
  a.dateien.set('geraet/einstellungen', JSON.stringify({ setup, setupFormat: 3, tourStand: { gefragt: true } }));
  return a;
}

let zaehler = 0;
async function starten(ablage = new Speicher()) {
  const m = new Maschine({
    vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined,
    neueId: () => `p-season-${++zaehler}`,
    werk: () => werkseinstellung(new Maschine({}).state as Z),
  });
  const s = new Speicherung(m, ablage, new Maschine({}).state as Z, () => undefined);
  m.beiAenderung = () => s.beobachten();
  await s.starten();
  return { m, s, ablage };
}
/** Was die Speicherung beim nächsten Schreiben in die Geräte-Datei legt (sofort, ohne die Pause abzuwarten). */
async function geraetDatei(s: Speicherung, ablage: Speicher) {
  await s.jetzt();
  (s as unknown as { geraetJetzt: () => void }).geraetJetzt();
  await s.jetzt();
  return JSON.parse(ablage.dateien.get('geraet/einstellungen')!) as Z;
}
type Fenster = { kopf: string; zeilen: string[]; knoepfe: { label: string; tun: () => void }[] } | null;
const fenster = (m: Maschine) => (v(m) as unknown as { tour: Fenster }).tour;
const knopf = (m: Maschine, label: string) => { m.geste(); fenster(m)!.knoepfe.find((k) => k.label === label)!.tun(); };
const skinName = (m: Maschine) => SETUP_ITEMS[SKIN].v[m.state.setup[SKIN]];

describe('Season · Stichtag', () => {
  it.skip('endet mit dem 31.12.2026 in Ortszeit', () => {
    expect(new Date(SEASON_ENDE - 1).getDate()).toBe(31);
    expect(new Date(SEASON_ENDE).getFullYear()).toBe(2027);
  });
});

describe('Season · Update vor dem Stichtag (Regeln 1–4)', () => {
  for (const [alt, skin] of [['SILVER', 0], ['BUTTER', 1], ['SAGE', 2]] as const) {
    it.skip(`Stand aus 1.1.0 mit ${alt}: XMAS ist an, das Fenster kommt einmal, auch nach der Anfänger-Tour`, async () => {
      uhr(IN_SEASON);
      const ablage = aus110(skin);
      expect(await skinLesen(ablage)).toBe(XMAS_SKIN); // schon vor dem ersten Bild (main.tsx), kein SILVER-Blitz
      const { m, s } = await starten(ablage);
      expect(skinName(m)).toBe('XMAS');
      expect([m.state.xmasFrage, m.state.tourFrage]).toEqual([true, false]);
      expect(fenster(m)).toMatchObject({ kopf: 'XMAS UPDATE', knoepfe: [{ label: 'START' }, { label: 'SWITCH SKIN' }, { label: 'DISMISS' }] });
      const datei = await geraetDatei(s, ablage);
      expect(datei).toMatchObject({ season: { xmas2026: true, fenster: true }, setupFormat: SETUP_FORMAT });
      // Nächster Start (auch nach dem Stichtag): kein Fenster mehr, XMAS bleibt.
      uhr(NACH_SEASON);
      const { m: m2 } = await starten(ablage);
      expect([m2.state.xmasFrage, m2.state.tourFrage, skinName(m2)]).toEqual([false, false, 'XMAS']);
    });
  }

  it.skip('noch in der letzten Minute des 31.12. schaltet das Öffnen frei', async () => {
    uhr(LETZTE_MINUTE);
    const { m } = await starten(aus110(0));
    expect([m.state.season.xmas2026, m.state.xmasFrage, skinName(m)]).toEqual([true, true, 'XMAS']);
  });

  it.skip('START beginnt die Weihnachts-Tour in einem neuen MY XMAS SONG', async () => {
    uhr(IN_SEASON);
    const { m } = await starten(aus110(0));
    knopf(m, 'START');
    expect(m.state.xmasFrage).toBe(false);
    expect(m.state).toMatchObject({ projName: 'MY XMAS SONG', tour: { t: 'xmas', i: 0 } });
    expect(skinName(m)).toBe('XMAS');
  });

  it.skip('SWITCH SKIN stellt auf SILVER, das Fenster bleibt; ein zweites Mal wieder XMAS', async () => {
    uhr(IN_SEASON);
    const { m } = await starten(aus110(0));
    knopf(m, 'SWITCH SKIN');
    expect([skinName(m), m.state.xmasFrage]).toEqual(['SILVER', true]);
    expect(m.state.toast).toMatchObject({ v: 'SKIN · SILVER' });
    knopf(m, 'SWITCH SKIN');
    expect([skinName(m), m.state.xmasFrage]).toEqual(['XMAS', true]);
    knopf(m, 'SWITCH SKIN');
    knopf(m, 'DISMISS');
    expect([skinName(m), m.state.xmasFrage]).toEqual(['SILVER', false]);
  });

  it.skip('DISMISS schließt das Fenster und nennt SETUP › TOUR und SETUP › SKIN; es kommt kein zweites Mal', async () => {
    uhr(IN_SEASON);
    const { m, s, ablage } = await starten(aus110(0));
    knopf(m, 'DISMISS');
    expect([m.state.xmasFrage, m.state.tour]).toEqual([false, null]);
    expect(m.state.toast).toEqual({ l: 'XMAS LATER', v: 'SETUP › TOUR · SKIN' });
    m.startAnbieten();
    expect(m.state.xmasFrage).toBe(false);
    await geraetDatei(s, ablage);
    const { m: m2 } = await starten(ablage);
    expect([m2.state.xmasFrage, m2.state.tourFrage]).toEqual([false, false]);
  });

  it.skip('andere Bedienung beendet das Fenster nicht (wie die Frage TOUR); RÜCKGÄNGIG kennt es nicht', async () => {
    uhr(IN_SEASON);
    const { m } = await starten(aus110(0));
    m.geste(); m.setState({ cursor: 3, view: 'spur' });
    expect(m.state.xmasFrage).toBe(true);
    m.geste(); m.zurueck();
    expect(m.state.xmasFrage).toBe(true);
  });

  it.skip('SETUP › SKIN bietet XMAS an', async () => {
    uhr(IN_SEASON);
    const { m } = await starten(aus110(0));
    knopf(m, 'DISMISS');
    m.setState({ view: 'setup', setupSel: SKIN });
    m.setState({ setup: m.state.setup.map((x, i) => (i === SKIN ? 0 : x)) });
    v(m).toggle();
    expect(skinName(m)).toBe('XMAS');
  });
});

describe('Season · Neuinstallation vor dem Stichtag (Regel 6)', () => {
  it.skip('nur das Weihnachts-Fenster, keine Frage nach der Anfänger-Tour, XMAS ab dem ersten Bild', async () => {
    uhr(IN_SEASON);
    const ablage = new Speicher();
    expect(await skinLesen(ablage)).toBe(XMAS_SKIN);
    const { m, s } = await starten(ablage);
    expect([m.state.xmasFrage, m.state.tourFrage, skinName(m)]).toEqual([true, false, 'XMAS']);
    expect(m.state.projName).toBe('FIRST BEAT');
    knopf(m, 'DISMISS');
    await geraetDatei(s, ablage);
    const { m: m2 } = await starten(ablage);
    expect([m2.state.xmasFrage, m2.state.tourFrage]).toEqual([false, false]); // auch später keine Anfänger-Frage
  });
});

describe('Season · erster Start nach dem Stichtag (Regeln 4–5)', () => {
  it('Neuinstallation: nichts Weihnachtliches, die Frage nach der Anfänger-Tour wie in 1.1.0', async () => {
    uhr(NACH_SEASON);
    const ablage = new Speicher();
    expect(await skinLesen(ablage)).toBe(0);
    const { m, s } = await starten(ablage);
    expect([m.state.xmasFrage, m.state.tourFrage, skinName(m), m.state.season.xmas2026]).toEqual([false, true, 'SILVER', false]);
    expect(fenster(m)).toMatchObject({ kopf: 'TOUR' });
    expect(await geraetDatei(s, ablage)).toMatchObject({ season: { xmas2026: false, fenster: false } });
  });

  for (const [alt, skin] of [['SILVER', 0], ['BUTTER', 1], ['SAGE', 2]] as const) {
    it(`Update aus 1.1.0 mit ${alt}: SILVER, kein Fenster, keine Frage (sie kam schon)`, async () => {
      uhr(NACH_SEASON);
      const { m } = await starten(aus110(skin));
      expect([m.state.xmasFrage, m.state.tourFrage, skinName(m)]).toEqual([false, false, 'SILVER']);
    });
  }

  it('SETUP › SKIN endet vor XMAS (Regler und SET)', async () => {
    uhr(NACH_SEASON);
    const { m } = await starten(aus110(0));
    m.setState({ view: 'setup', setupSel: SKIN, tourFrage: false });
    v(m).encs[0].change({ target: { value: '1' } });
    expect(skinName(m)).toBe('SILVER');
    v(m).toggle();
    expect(skinName(m)).toBe('SILVER');
  });

  it('XMAS aus einer Geräte-Datei ohne Freischaltung wird SILVER', async () => {
    uhr(NACH_SEASON);
    const a = new Speicher();
    const setup = setupWerk(); setup[SKIN] = XMAS_SKIN;
    a.dateien.set('geraet/einstellungen', JSON.stringify({ setup, setupFormat: SETUP_FORMAT, tourStand: { gefragt: true } }));
    expect(await skinLesen(a)).toBe(0);
    const { m } = await starten(a);
    expect(skinName(m)).toBe('SILVER');
  });

  it('der Link taktkern://tour bietet die Anfänger-Tour an', async () => {
    uhr(NACH_SEASON);
    const { m } = await starten(aus110(0));
    m.linkOeffnen('taktkern://tour');
    expect([m.state.tourFrage, m.state.xmasFrage]).toEqual([true, false]);
  });
});

describe('Season · freigeschaltetes Gerät nach dem Stichtag (Regel 4)', () => {
  async function freigeschaltet() {
    uhr(IN_SEASON);
    const { m, s, ablage } = await starten(aus110(0));
    knopf(m, 'SWITCH SKIN'); knopf(m, 'DISMISS'); // auf SILVER gestellt
    await geraetDatei(s, ablage);
    uhr(NACH_SEASON);
    return starten(ablage);
  }

  it.skip('alles bleibt: SETUP › SKIN bietet XMAS, der gewählte Skin bleibt, kein Fenster', async () => {
    const { m } = await freigeschaltet();
    expect([m.state.season.xmas2026, m.state.xmasFrage, skinName(m)]).toEqual([true, false, 'SILVER']);
    m.setState({ view: 'setup', setupSel: SKIN });
    v(m).toggle();
    expect(skinName(m)).toBe('XMAS');
  });

  it.skip('der Link taktkern://tour öffnet das Weihnachts-Fenster', async () => {
    const { m } = await freigeschaltet();
    m.linkOeffnen('taktkern://tour');
    expect([m.state.xmasFrage, m.state.tourFrage]).toEqual([true, false]);
    knopf(m, 'START');
    expect(m.state.tour).toEqual({ t: 'xmas', i: 0 });
  });

  it.skip('WERKSEINSTELLUNG stellt SETUP zurück, die Freischaltung bleibt', async () => {
    const { m } = await freigeschaltet();
    m.setState({ view: 'setup', setupSel: SKIN });
    v(m).toggle(); // XMAS
    m.setState({ setupSel: 7 });
    v(m).toggle(); v(m).toggle();
    expect([skinName(m), m.state.season.xmas2026]).toEqual(['SILVER', true]);
  });
});

describe('Season · Sperre für Inhalte (Regel 5, ein Mechanismus, Listen als Daten)', () => {
  const merk = { ...GESPERRT, klaenge: [...GESPERRT.klaenge], kits: [...GESPERRT.kits], einstellungen: [...GESPERRT.einstellungen], genres: [...GESPERRT.genres] };
  afterEach(() => { Object.assign(GESPERRT, merk); });
  const frei = { xmas2026: true, fenster: true }, zu = { xmas2026: false, fenster: false };

  it.skip('die Listen decken den Weihnachts-Bestand ganz ab: Skin, Tour, Song, Genre XMAS mit seinen Klängen, FX › XMAS, Kit XMAS POP, die 14 Einstellungen', () => {
    expect([GESPERRT.skins, GESPERRT.touren, GESPERRT.songs, GESPERRT.genres, GESPERRT.kits]).toEqual([['XMAS'], ['XMAS'], ['TINSEL SWING'], ['XMAS'], ['XMAS POP']]);
    expect(WERK_KITS.map((k) => k.name)).toContain('XMAS POP');
    // Jede fertige Einstellung ab Werk liegt im Ordner XMAS: alle 14 sind gesperrt.
    expect([...GESPERRT.einstellungen].sort()).toEqual(WERK_KLAENGE.map((e) => e.name).sort());
    expect(GESPERRT.einstellungen).toHaveLength(14);
    // Alle Klänge des Genres XMAS (aufgeklappt) und alle Zeilen des Ordners FX › XMAS stehen in der Liste der Klänge.
    const m = new Maschine({});
    m.setState({ season: frei, drumGenre: 'XMAS' });
    const genre = [...new Set(kitSampleListe(m.state).filter((e) => e.genre === 'XMAS').map((e) => e.name))];
    const fx = ordnerVon(m.state, CATS.indexOf('FX')).find((o) => o.name === 'XMAS')!.eintraege.map((e) => e.name);
    expect([genre.length, fx.length]).toEqual([10, 6]);
    expect([...GESPERRT.klaenge].sort()).toEqual([...genre, ...fx].sort());
    // Die Teile des fertigen Kits XMAS POP sind alle darunter.
    expect(WERK_KITS.find((k) => k.name === 'XMAS POP')!.slots.every((x) => GESPERRT.klaenge.includes(x.sound))).toBe(true);
  });

  it.skip('ohne Freischaltung nach dem Stichtag steht nichts davon zur Wahl; ein Season-Gerät sieht alles', () => {
    const sicht = (season: typeof frei) => {
      const m = new Maschine({});
      // Auch wenn das Projekt das Genre XMAS offen gemerkt hat (von einem freigeschalteten Gerät).
      m.setState({ season, drumGenre: 'XMAS' });
      const ordner = CATS.map((_c, i) => ordnerVon(m.state, i));
      const zeilen = ordner.flat().flatMap((o) => o.eintraege.map((e) => e.name)).concat(kitSampleListe(m.state).map((e) => e.name));
      return {
        ordnerXmas: ordner.flat().filter((o) => o.name === 'XMAS').length,
        genreZeilen: kitSampleListe(m.state).filter((e) => e.klapp === 'XMAS').length + ordnerVon(m.state, 0).flatMap((o) => o.eintraege).filter((e) => e.klapp === 'XMAS').length,
        gesperrteKlaenge: [...new Set(zeilen.filter((n) => GESPERRT.klaenge.includes(n)))].length,
        einstellungen: [...new Set(zeilen.filter((n) => GESPERRT.einstellungen.includes(n)))].length,
        kit: kitZeilen(m.state).some((z) => z.name === 'XMAS POP'),
        skin: setupWahl(m.state, SKIN), tour: setupWahl(m.state, TOUR),
        // Die anderen Genres und Ordner bleiben.
        andereGenres: kitSampleListe(m.state).filter((e) => e.klapp === 'ACOUSTIC').length, fxOrdner: ordnerVon(m.state, CATS.indexOf('FX')).length,
      };
    };
    // Fünf Ordner XMAS (BASS, KEYS, SYNTH, PADS mit den Einstellungen, FX mit seinen Klängen); die Zeile des Genres je
    // Drum-Ordner und in KIT › PICK SAMPLE.
    expect(sicht(frei)).toMatchObject({ ordnerXmas: 5, gesperrteKlaenge: 16, einstellungen: 14, kit: true, skin: 2, tour: 2, fxOrdner: 7 });
    expect(sicht(frei).genreZeilen).toBeGreaterThan(8);
    expect(sicht(zu)).toEqual({ ordnerXmas: 0, genreZeilen: 0, gesperrteKlaenge: 0, einstellungen: 0, kit: false, skin: 1, tour: 1, andereGenres: sicht(frei).andereGenres, fxOrdner: 6 });
  });

  it.skip('der volle TINSEL SWING liegt einmal je freigeschaltetem Gerät unter LOAD, hinter den eigenen Projekten; gelöscht kommt er nicht wieder', async () => {
    uhr(IN_SEASON);
    const { m, s, ablage } = await starten(aus110(0));
    const namen = () => (m.state.projects as { name: string }[]).map((p) => p.name);
    // Das offene Projekt bleibt offen, der Song steht am Ende der Liste.
    expect([namen().indexOf('TINSEL SWING'), namen().length - 1, m.state.projName === 'TINSEL SWING', m.state.season.song]).toEqual([namen().length - 1, namen().length - 1, false, true]);
    const datei = JSON.parse(ablage.dateien.get('projekte/taktkern-xmas-90er')!) as { name: string; projekt: { teile: unknown[]; meter: number } };
    expect([datei.name, datei.projekt.teile.length, datei.projekt.meter]).toEqual(['TINSEL SWING', 13, 2]);
    expect((await geraetDatei(s, ablage)).season).toEqual({ xmas2026: true, fenster: true, song: true });
    // Gelöscht: Der nächste Start legt ihn nicht wieder an.
    ablage.dateien.delete('projekte/taktkern-xmas-90er');
    uhr(NACH_SEASON);
    const zwei = await starten(ablage);
    expect((zwei.m.state.projects as { name: string }[]).some((p) => p.name === 'TINSEL SWING')).toBe(false);
  });

  it('ohne Freischaltung (erster Start nach dem Stichtag) gibt es den Song nicht', async () => {
    uhr(NACH_SEASON);
    const { m, ablage } = await starten();
    expect([(m.state.projects as { name: string }[]).some((p) => p.name === 'TINSEL SWING'), ablage.dateien.has('projekte/taktkern-xmas-90er'), m.state.season.song]).toEqual([false, false, undefined]);
  });

  it('ein gesperrtes Kit steht ohne Freischaltung nicht in LOAD KIT; die eigenen Kits rücken nach', () => {
    const kit = WERK_KITS[0].name;
    GESPERRT.kits = [kit];
    const m = new Maschine({});
    m.setState({ kits: [{ name: 'MEINS', slots: [] }], season: zu });
    expect(kitZeilen(m.state).map((z) => z.name)).not.toContain(kit);
    expect(kitZeilen(m.state)[zeileVonEigenemKit(m.state, 0)].name).toBe('MEINS');
    m.setState({ season: frei });
    expect(kitZeilen(m.state).map((z) => z.name)).toContain(kit);
    expect(kitZeilen(m.state)[zeileVonEigenemKit(m.state, 0)].name).toBe('MEINS');
  });

  it.skip('eine gesperrte fertige Einstellung fehlt im Ordner XMAS; ein gesperrter Klang fehlt in seinem Ordner, spielt aber weiter', () => {
    const e = WERK_KLAENGE[0];
    const m = new Maschine({});
    m.setState({ season: frei });
    const cat = ordnerVon(m.state, 0) && [0, 1, 2, 3, 4, 5, 6].find((c) => ordnerVon(m.state, c).some((o) => o.name === WERK_ORDNER && o.eintraege.some((x) => x.name === e.name)))!;
    GESPERRT.einstellungen = [e.name];
    m.setState({ season: zu });
    expect(ordnerVon(m.state, cat).some((o) => o.eintraege.some((x) => x.name === e.name))).toBe(false);
    m.setState({ season: frei });
    expect(ordnerVon(m.state, cat).some((o) => o.eintraege.some((x) => x.name === e.name))).toBe(true);
    // Klang der Bibliothek: Spur 9 spielt ihn, gesperrt steht er nicht zur Wahl, die Spur behält ihn.
    const klang = m.state.tracks[8].sound;
    GESPERRT.klaenge = [klang];
    m.setState({ season: zu });
    expect([0, 1, 2, 3, 4, 5, 6].some((c) => ordnerVon(m.state, c).some((o) => o.eintraege.some((x) => x.name === klang)))).toBe(false);
    expect(m.state.tracks[8].sound).toBe(klang);
  });
});
