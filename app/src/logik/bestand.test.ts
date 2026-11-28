// Lauf 15, T1 (Regel 14, Risiko-Gate 029): Echte gespeicherte Stände aus dem Simulator laden nach dem Umbau auf
// Sample-Kennungen unverändert. Die Dateien liegen wörtlich in `testdaten/` (Projekt vom 17.10., gespeichert von
// Build 16, von Build 17 unverändert geladen; Geräte-Datei mit zwei Kits vom 12.10.). Verglichen wird, was beim Motor
// ankommt: alle Befehle des ganzen Stands, die Klangwahl je Spur und die Kennung jedes Kit-Slots. Die Vergleichsdatei
// entstand am Stand vor Lauf 15 (`sicherung-vor-lauf15`).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, kennung, klangWahl, type Zustand } from './musik';
import { type Ablage } from './projekt';
import { Speicherung } from './speicherung';
import { songBefehle, songKlaenge } from './testdaten/song-sicht';

type Z = Record<string, unknown>;
const datei = (n: string) => readFileSync(new URL(`./testdaten/${n}`, import.meta.url), 'utf8');

class Speicher implements Ablage {
  dateien = new Map<string, string>();
  async liste(b: string) {
    return [...this.dateien.keys()].filter((k) => k.startsWith(b + '/')).map((k) => k.slice(b.length + 1)).sort();
  }
  async lesen(b: string, n: string) {
    return this.dateien.get(`${b}/${n}`) ?? null;
  }
  async schreiben(b: string, n: string, inhalt: string) {
    this.dateien.set(`${b}/${n}`, inhalt);
  }
  async loeschen(b: string, n: string) {
    this.dateien.delete(`${b}/${n}`);
  }
}

describe('Bestand aus Build 16/17', () => {
  it('Projekt und Kits aus dem Simulator ergeben dieselben Motor-Befehle wie vor Lauf 15', async () => {
    const ablage = new Speicher();
    ablage.dateien.set('projekte/groovebox-projekt-1', datei('projekt-simulator-2026-10-17.json'));
    ablage.dateien.set('geraet/einstellungen', datei('einstellungen-simulator-2026-10-12.json'));
    ablage.dateien.set('geraet/zuletzt', JSON.stringify({ id: 'groovebox-projekt-1' }));
    const m = new Maschine({});
    m.state = { ...m.state, projects: [] };
    const s = new Speicherung(m, ablage, new Maschine({}).state as Z, (e) => { throw e; });
    await s.starten();
    const st = m.state as unknown as Zustand & { kits: { name: string; slots: { sound: string }[] }[]; projName: string };
    expect(st.projName).toBe('BEAT 01');
    const kits = st.kits.map((k) => ({ name: k.name, slots: k.slots.map((x, i) => kennung(x.sound, i)) }));
    // T1: Einstellungen je Teil, für den Vergleich mit der alten Referenz je Spur gefaltet (jeder Teil gleich, sonst Fehler).
    const stand = { befehle: songBefehle(befehleAus(null, st)), klaenge: songKlaenge(klangWahl(null, st), st.teile.length), kits };
    await expect(JSON.stringify(stand, null, 1)).toMatchFileSnapshot('./testdaten/bestand-befehle.json');
  });
});
