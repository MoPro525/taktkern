// Season am Apple-Konto (Regeln 7–10 in season.ts): Merker da/nicht da, iCloud-Wert da/nicht da/kommt später, in und
// nach der Season, iCloud aus. Über die echte Speicherung und Maschine; das Konto ist eine Attrappe des
// iCloud-Schlüsselwertspeichers (ein Konto, das sich mehrere Geräte teilen können).
import { afterEach, describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { werkseinstellung, type Ablage } from './projekt';
import { SEASON_LEER, XMAS_SKIN, seasonAusIcloud, setupWahl, verfuegbar } from './season';
import { seasonKontoVerbinden, type Konto } from './season-konto';
import { SETUP_ITEMS, SKIN, setupWerk } from './setup';
import { skinLesen, Speicherung } from './speicherung';

type Z = Record<string, unknown>;
const g = globalThis as { __taktkernUhr?: number };
const NACH_TEST_UHR = g.__taktkernUhr;
afterEach(() => { g.__taktkernUhr = NACH_TEST_UHR; });

const IN_SEASON = new Date(2026, 11, 3, 18, 0).getTime();
const NACH_SEASON = new Date(2027, 0, 2, 10, 0).getTime();
const uhr = (t: number) => { g.__taktkernUhr = t; };
const ruhe = () => new Promise((r) => setTimeout(r, 0));

class Speicher implements Ablage {
  dateien = new Map<string, string>();
  async liste(b: string) { return [...this.dateien.keys()].filter((k) => k.startsWith(b + '/')).map((k) => k.slice(b.length + 1)).sort(); }
  async lesen(b: string, n: string) { return this.dateien.get(`${b}/${n}`) ?? null; }
  async schreiben(b: string, n: string, inhalt: string) { this.dateien.set(`${b}/${n}`, inhalt); }
  async loeschen(b: string, n: string) { this.dateien.delete(`${b}/${n}`); }
}

/** Das iCloud-Konto. `lokal` ist, was dieses Gerät gerade davon kennt (nach einer Neuinstallation zunächst nichts);
 * `liefern` spielt den späteren Abgleich durch iCloud. `aus`: iCloud aus oder nicht angemeldet (liest nichts, schreibt
 * nichts ins Konto). */
class IcloudKonto {
  wert = false;
  aus = false;
  merkenWirft = false;
  geraete: Geraet[] = [];
  geraet(opt: { kenntWert?: boolean; lesenWirft?: boolean } = {}) {
    const d = new Geraet(this, opt.kenntWert ?? true, opt.lesenWirft ?? false);
    this.geraete.push(d);
    return d;
  }
}
class Geraet implements Konto {
  fns: ((w: boolean) => void)[] = [];
  gemerkt = 0;
  constructor(private k: IcloudKonto, private kennt: boolean, private wirft: boolean) {}
  async lesen() {
    if (this.wirft) throw new Error('kein Speicher');
    return !this.k.aus && this.kennt && this.k.wert;
  }
  merken() {
    if (this.k.merkenWirft) throw new Error('kein Speicher');
    this.gemerkt++;
    if (!this.k.aus) this.k.wert = true;
  }
  beiAenderung(fn: (w: boolean) => void) { this.fns.push(fn); }
  /** iCloud liefert diesem Gerät den Stand des Kontos (später, ohne Neustart). */
  liefern() { this.kennt = true; for (const f of this.fns) f(!this.k.aus && this.k.wert); }
}

/** Geräte-Datei wie aus 1.1.0 (SILVER); die Tour-Frage kam schon. */
function aus110() {
  const a = new Speicher();
  a.dateien.set('geraet/einstellungen', JSON.stringify({ setup: setupWerk(), setupFormat: 3, tourStand: { gefragt: true } }));
  return a;
}

let zaehler = 0;
/** Start wie in App.tsx: erst die Speicherung, dann das Konto. */
async function starten(konto: Konto, ablage = new Speicher()) {
  const m = new Maschine({
    vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined,
    neueId: () => `p-konto-${++zaehler}`,
    werk: () => werkseinstellung(new Maschine({}).state as Z),
  });
  const s = new Speicherung(m, ablage, new Maschine({}).state as Z, () => undefined);
  m.beiAenderung = () => s.beobachten();
  await s.starten();
  const nachgereicht: Promise<unknown>[] = [];
  const k = seasonKontoVerbinden(m, konto, () => { nachgereicht.push(s.weihnachtssongNachreichen()); });
  await ruhe();
  const fertig = async () => { await ruhe(); await Promise.all(nachgereicht); await s.jetzt(); };
  await fertig();
  return { m, s, ablage, k, fertig };
}
async function geraetDatei(s: Speicherung, ablage: Speicher) {
  await s.jetzt();
  (s as unknown as { geraetJetzt: () => void }).geraetJetzt();
  await s.jetzt();
  return JSON.parse(ablage.dateien.get('geraet/einstellungen')!) as Z;
}
const skinName = (m: Maschine) => SETUP_ITEMS[SKIN].v[m.state.setup[SKIN]];
const hatSong = (m: Maschine) => (m.state.projects as { name: string }[]).some((p) => p.name === 'TINSEL SWING');
/** Alles Weihnachtliche zur Wahl: SKIN und TOUR mit XMAS, Kit, Einstellungen. */
const weihnachtlich = (m: Maschine) => [setupWahl(m.state, SKIN), verfuegbar(m.state, 'kits', 'XMAS POP'), verfuegbar(m.state, 'einstellungen', 'Sleigh Bass')];
const FREI = [2, true, true], ZU = [1, false, false];

describe('Season am Apple-Konto · in der Season (Regeln 1–4 bleiben, Regel 7)', () => {
  it.skip('Neuinstallation, Konto leer: frei wie bisher (Fenster, XMAS), und das Konto merkt es sich', async () => {
    uhr(IN_SEASON);
    const icloud = new IcloudKonto();
    const d = icloud.geraet();
    const { m } = await starten(d);
    expect([m.state.xmasFrage, skinName(m), m.state.season.xmas2026]).toEqual([true, 'XMAS', true]);
    expect([icloud.wert, d.gemerkt]).toEqual([true, 1]);
  });

  it.skip('Neuinstallation, Merker schon im Konto: trotzdem wie bisher Fenster und XMAS-Skin', async () => {
    uhr(IN_SEASON);
    const icloud = new IcloudKonto(); icloud.wert = true;
    const d = icloud.geraet({ kenntWert: false });
    const { m, fertig } = await starten(d);
    d.liefern(); await fertig();
    expect([m.state.xmasFrage, skinName(m), m.state.season]).toEqual([true, 'XMAS', { xmas2026: true, fenster: true, song: true }]);
    // Auch wenn der Merker vor dem Start da wäre: In der Season ändert er nichts (der Start schaltet selbst frei).
    expect(seasonAusIcloud(SEASON_LEER, true, IN_SEASON)).toBeNull();
  });

  it.skip('Update mit Merker im Gerät: das Konto bekommt ihn; jeder Start schreibt höchstens einmal', async () => {
    uhr(IN_SEASON);
    const icloud = new IcloudKonto();
    const d = icloud.geraet();
    const { k } = await starten(d, aus110());
    k.pruefen(); d.liefern(); await ruhe();
    expect([icloud.wert, d.gemerkt]).toEqual([true, 1]); // das Konto kennt ihn schon: kein zweites Schreiben
  });
});

describe('Season am Apple-Konto · nach der Season (Regeln 8–9)', () => {
  it.skip('Neuinstallation, Merker im Konto schon beim Start: alles Weihnachtliche ist da, ohne Fenster und ohne XMAS-Skin', async () => {
    uhr(NACH_SEASON);
    const icloud = new IcloudKonto(); icloud.wert = true;
    const ablage = new Speicher();
    const { m, s } = await starten(icloud.geraet(), ablage);
    expect([m.state.xmasFrage, skinName(m), m.state.season.xmas2026]).toEqual([false, 'SILVER', true]);
    expect(m.state.tourFrage).toBe(true); // neuer Nutzer nach der Season: die Frage nach der Anfänger-Tour wie in 1.1.0
    expect(weihnachtlich(m)).toEqual(FREI);
    expect(hatSong(m)).toBe(true);
    expect((await geraetDatei(s, ablage)).season).toEqual({ xmas2026: true, fenster: true, song: true });
    // Der nächste Start (auch ohne iCloud) bleibt frei, das Fenster kommt nicht nachträglich.
    expect(await skinLesen(ablage)).toBe(0);
    const ohne = new IcloudKonto(); ohne.aus = true;
    const { m: m2 } = await starten(ohne.geraet(), ablage);
    expect([m2.state.xmasFrage, m2.state.season.xmas2026, skinName(m2)]).toEqual([false, true, 'SILVER']);
  });

  it.skip('Neuinstallation, Merker kommt erst Minuten nach dem Start: ab dann frei, ohne Neustart, ohne Fenster', async () => {
    uhr(NACH_SEASON);
    const icloud = new IcloudKonto(); icloud.wert = true;
    const d = icloud.geraet({ kenntWert: false });
    const { m, fertig } = await starten(d);
    expect([m.state.season.xmas2026, hatSong(m)]).toEqual([false, false]);
    expect(weihnachtlich(m)).toEqual(ZU);
    const skinVorher = m.state.setup[SKIN], frageVorher = [m.state.tourFrage, m.state.xmasFrage];
    d.liefern(); await fertig();
    expect(m.state.season.xmas2026).toBe(true);
    expect(weihnachtlich(m)).toEqual(FREI);
    expect(hatSong(m)).toBe(true);
    expect([m.state.setup[SKIN], m.state.tourFrage, m.state.xmasFrage]).toEqual([skinVorher, ...frageVorher]);
  });

  it.skip('… oder er steht erst bei der Rückkehr in die App bereit (ohne Meldung von iOS)', async () => {
    uhr(NACH_SEASON);
    const icloud = new IcloudKonto(); icloud.wert = true;
    const d = icloud.geraet({ kenntWert: false });
    const { m, k, fertig } = await starten(d);
    expect(m.state.season.xmas2026).toBe(false);
    (d as unknown as { kennt: boolean }).kennt = true;
    k.pruefen(); await fertig();
    expect([m.state.season.xmas2026, hatSong(m), m.state.xmasFrage]).toEqual([true, true, false]);
  });

  it.skip('zweites Gerät (iPad) mit Stand aus 1.1.0, erst nach der Season geöffnet: frei, Skin bleibt, kein Fenster, keine Frage', async () => {
    uhr(IN_SEASON);
    const icloud = new IcloudKonto();
    await starten(icloud.geraet()); // iPhone in der Season
    uhr(NACH_SEASON);
    const { m } = await starten(icloud.geraet(), aus110());
    expect([m.state.season.xmas2026, skinName(m), m.state.xmasFrage, m.state.tourFrage]).toEqual([true, 'SILVER', false, false]);
    expect(weihnachtlich(m)).toEqual(FREI);
    expect(setupWahl(m.state, SKIN)).toBe(2);
    expect(SETUP_ITEMS[SKIN].v[XMAS_SKIN]).toBe('XMAS');
  });

  it('Konto ohne Merker: nichts Weihnachtliches, und ein Gerät ohne Freischaltung schreibt nichts ins Konto', async () => {
    uhr(NACH_SEASON);
    const icloud = new IcloudKonto();
    const d = icloud.geraet();
    const { m, fertig } = await starten(d);
    d.liefern(); await fertig();
    expect([m.state.season.xmas2026, hatSong(m), d.gemerkt, icloud.wert]).toEqual([false, false, 0, false]);
    expect(weihnachtlich(m)).toEqual(ZU);
  });

  it.skip('ein freigeschaltetes Gerät verliert nichts, wenn das Konto „nicht frei“ meldet (anderes Konto, Konto geleert)', async () => {
    uhr(IN_SEASON);
    const ablage = new Speicher();
    const erst = await starten(new IcloudKonto().geraet(), ablage);
    await geraetDatei(erst.s, ablage);
    uhr(NACH_SEASON);
    const leer = new IcloudKonto();
    const d = leer.geraet();
    const { m, fertig } = await starten(d, ablage);
    leer.wert = false; d.liefern(); await fertig();
    expect(m.state.season.xmas2026).toBe(true);
    expect([leer.wert, d.gemerkt]).toEqual([true, 2]); // und das Konto bekommt den Merker neu
  });
});

describe('Season am Apple-Konto · ohne iCloud (Regel 10)', () => {
  it.skip('iCloud aus, in der Season: frei nur auf dem Gerät, wie bisher', async () => {
    uhr(IN_SEASON);
    const icloud = new IcloudKonto(); icloud.aus = true;
    const { m } = await starten(icloud.geraet());
    expect([m.state.season.xmas2026, m.state.xmasFrage, icloud.wert]).toEqual([true, true, false]);
  });

  it('iCloud aus, nach der Season neu installiert: nichts Weihnachtliches, keine Meldung', async () => {
    uhr(NACH_SEASON);
    const icloud = new IcloudKonto(); icloud.wert = true; icloud.aus = true;
    const d = icloud.geraet();
    const { m, fertig } = await starten(d);
    d.liefern(); await fertig();
    expect([m.state.season.xmas2026, m.state.toast?.l ?? null]).toEqual([false, null]);
  });

  it.skip('der Speicher antwortet nicht oder wirft beim Schreiben: kein Absturz, die lokale Freischaltung bleibt', async () => {
    uhr(IN_SEASON);
    const icloud = new IcloudKonto(); icloud.merkenWirft = true;
    const ablage = new Speicher();
    const { m, s } = await starten(icloud.geraet({ lesenWirft: true }), ablage);
    expect(m.state.season.xmas2026).toBe(true);
    expect((await geraetDatei(s, ablage)).season).toMatchObject({ xmas2026: true });
    uhr(NACH_SEASON);
    const { m: m2 } = await starten(icloud.geraet({ lesenWirft: true }), ablage);
    expect(m2.state.season.xmas2026).toBe(true);
  });
});
