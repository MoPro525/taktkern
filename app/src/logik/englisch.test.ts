// Englisch überall (Willi 2026-10-27, Glossar `docs/uebersetzung/glossar.md`): Was die App aus den Daten zeigt — Klang-,
// Kit-, Teil-, Ordner- und Preset-Namen, Kategorien, Credits —, ist englisch. Wächter für neue Klang-Runden, deren
// Rezepte in `scripts/` noch deutsche Namen tragen können.
import { describe, expect, it } from 'vitest';
import verzeichnis from '../../../assets/klaenge/instrumente/instruments.json';
import ordner from '../../../assets/klang-ordner.json';
import effekte from '../../../assets/effekte.json';
import namenAlt from '../../../assets/klaenge/namen-alt.json';
import { CATS, SOUNDS } from './musik';

// Nach Build 34 ergänzt: deutsche Anführungszeichen und „Glas“ (Glas-Pad, Glas-Keys waren durchgerutscht).
const DEUTSCH = /[äöüÄÖÜß„]|\b(und|mit|aus|von|für|kurz|lang|Klang|Fläche|Bässe|Tasten|Streicher|Gitarren|Orgel|Sirene|Platte|gemeinfrei|Glas|offen|geschlossen)\b/;
// Eigennamen bleiben (Glossar A3), z. B. Nutzernamen bei freesound.
const EIGENNAMEN = /Sami_Kullström/g;
type Eintrag = { name: string; category: string; variant?: string; pieces?: { name: string }[] };
type Quelle = { title: string; author: string; license: string };

function texte(): string[] {
  const v = verzeichnis as unknown as { instruments: Eintrag[]; credits: Quelle[] };
  const aus: string[] = [];
  for (const i of v.instruments) aus.push(i.name, i.category, i.variant ?? '', ...(i.pieces ?? []).map((t) => t.name));
  for (const c of v.credits) aus.push(c.title, c.author, c.license);
  JSON.stringify(ordner, (k, w) => {
    if ((k === 'name' || k === 'kategorien') && w) aus.push(...([] as string[]).concat(w as string | string[]));
    return w;
  });
  const e = effekte as unknown as { presets: { name: string }[]; master: { name: string }[] };
  aus.push(...[...e.presets, ...e.master].map((p) => p.name));
  return aus.filter(Boolean);
}

describe('Englisch überall: Daten', () => {
  it('Klangkatalog, Ordner, Presets und Credits ohne deutsche Wörter', () => {
    expect(texte().filter((t) => DEUTSCH.test(t.replace(EIGENNAMEN, '')))).toEqual([]);
  });

  it('die Klangliste zeigt nur englische Namen', () => {
    expect(CATS.flatMap((c) => SOUNDS[c]).filter((n) => DEUTSCH.test(n))).toEqual([]);
  });

  it('jede alte Kennung aus der Umstellung gibt es noch (A2: alte Projekte laden ihre Klänge)', () => {
    const ids = new Set((verzeichnis as { instruments: { id: string; pieces?: { id: string }[] }[] }).instruments.flatMap((i) => [i.id, ...(i.pieces ?? []).map((t) => `${i.id}/${t.id}`)]));
    expect(Object.values((namenAlt as { klaenge: Record<string, string> }).klaenge).filter((k) => !ids.has(k))).toEqual([]);
  });
});
