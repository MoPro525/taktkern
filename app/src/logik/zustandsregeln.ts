// Regeln, die bei jeder Zustandsänderung gelten (`Maschine.setState` ruft sie): Takes, die Rückgängig nicht zurückbringt,
// wann eine Take-Aufnahme endet, Stimm-Effekte nur auf Vocals-Spuren, Zuschläge auf Melodie-Spuren werden zu Tönen.
import type { Spur, TakeListe, Teil, TeilSpur } from './musik';
import { istStimmFx, istVocals, melodieOhneZuschlag } from './musik';
import type { Aenderung, Stand } from './typen';

// Lauf 16 (Regel 9): Teile ohne die Takes in `weg` (Rückgängig bringt einen gelöschten Take nicht zurück).
export function ohneTakes(teile: Teil[], weg: Record<string, boolean>): Teil[] {
  return teile.map(function (x) {
    if (!x || !x.takes) return x;
    const takes: Record<string, TakeListe> = {}; let anders = false;
    Object.entries(x.takes).forEach(function ([k, l]) {
      const ids = l.ids.map(function (id) { return id && weg[id] ? null : id; });
      if (ids.some(function (id, i) { return id !== l.ids[i]; })) anders = true;
      const aktiv = l.aktiv !== null && ids[l.aktiv] ? l.aktiv : ids.findIndex(Boolean);
      if (aktiv >= 0) takes[k] = Object.assign({}, l, { ids: ids, aktiv: aktiv }); // V2: der Versatz der übrigen bleibt
    });
    return anders ? Object.assign({}, x, { takes: takes }) : x;
  });
}

// Lauf 16 (B34): Welche Änderung beendet die laufende Take-Aufnahme (Logik.setState)? Funktion, Stopp, REC aus, ein
// anderer Teil (gewählt oder vorgemerkt) und ein anderes Projekt. Ob behalten oder verworfen wird, entscheidet setState (V1).
export function takeAbbruch(alt: Stand, o: Aenderung) {
  const anders = function (k: keyof Stand) { return k in o && o[k] !== alt[k]; };
  return anders('padMode') || anders('teil') || anders('projId') || (anders('queued') && o.queued !== null && o.queued !== undefined) ||
    ('playing' in o && !o.playing && alt.playing) || ('rec' in o && !o.rec);
}

// Hotfix B44: Kommen Noten mit Zuschlag auf eine Melodie-Spur, werden sie zu Tönen — in jedem Teil (`musik.ts`
// `melodieOhneZuschlag`). Neue Objekte nur, wenn sich etwas ändert.
// Nur Noten, die neu auf eine Spur kommen (Einfügen, Laden, Rückgängig), nicht ein reiner Klangwechsel: wechselt der
// Klang kurz zur Melodie und zurück, behält ein Drum-Step seinen Lock (Gegenprüfung, Befund 3).
// Fixes nach Build 21 (F2, B49, Willi 2026-10-21): KORRIGIEREN, HARMONIE und VOCODER gibt es nur auf Vocals-Spuren. Wird
// eine Spur auf irgendeinem Weg (SOUND, SAMPLE, KIT, Einfügen, SLOT LEEREN) zu einer anderen, fallen sie samt ihrer Menge
// aus der Kette, ihre Plätze werden frei; die übrigen Effekte rücken mit ihrer Menge nach (MODUS FX n zeigt so weiter auf
// denselben Effekt). Ihre Einstellungen bleiben an der Spur, und die Regler-Seite eines gehaltenen Stimm-Effekts dieser Spur
// endet. SHIFT + SET holt den Stand davor zurück (der Verlauf merkt sich den alten Zustand).
export function ohneStimmFx(alt: Stand | undefined, o: Aenderung): Aenderung {
  if (!o || !Array.isArray(o.tracks)) return o;
  const weg: number[] = [], tracks = o.tracks.map(function (t, i) {
    if (!t || istVocals(t.sound) || !Array.isArray(t.chain) || !t.chain.some(istStimmFx)) return t;
    const mg = t.chainMenge || [], ch: string[] = [], m: number[] = [];
    t.chain.forEach(function (f, k) { if (!istStimmFx(f)) { ch.push(f); m.push(mg[k] === undefined ? 100 : mg[k]); } });
    weg.push(i);
    return Object.assign({}, t, { chain: ch, chainMenge: m });
  });
  if (!weg.length) return o;
  const p: Aenderung = { tracks: tracks }, fs = 'fxSeite' in o ? o.fxSeite : alt && alt.fxSeite;
  if (fs && weg.indexOf(fs.spur) >= 0) p.fxSeite = null;
  return Object.assign({}, o, p);
}
export function ohneZuschlag(alt: Stand | undefined, o: Aenderung): Aenderung {
  if (!o || !('tracks' in o || 'teile' in o)) return o;
  const tracks = 'tracks' in o ? o.tracks : alt && alt.tracks, teile = 'teile' in o ? o.teile : alt && alt.teile;
  if (!Array.isArray(tracks)) return o;
  // Spuren, deren Noten gleich geblieben sind, zählen nicht (Klang, Länge, Regler geändert).
  const neuNoten = function <M extends TeilSpur>(muster: M[], vorher: TeilSpur[] | null | undefined): M[] { return muster.map(function (t, i) { return vorher && vorher[i] && t && vorher[i].notes === t.notes ? null : t; }) as M[]; };
  const p: Aenderung = {}, kandidat = neuNoten(tracks, alt && alt.tracks), tr = melodieOhneZuschlag(kandidat, tracks);
  if (tr !== kandidat) p.tracks = tracks.map(function (t, i) { return tr[i] === kandidat[i] ? t : tr[i]; });
  if (Array.isArray(teile) && 'teile' in o) {
    let geaendert = false; const te = teile.map(function (x, j) {
      if (!x || !Array.isArray(x.pat)) return x;
      const vorher = alt && alt.teile && alt.teile[j] && alt.teile[j].pat;
      // T1: Ob eine Spur Melodie ist, entscheidet der Klang dieses Teils.
      const k = neuNoten(x.pat, vorher), pat = melodieOhneZuschlag(k, x.pat.map(function (q, i) { return q && q.sound !== undefined ? q as { sound: string } : (tracks as Spur[])[i]; }));
      if (pat === k) return x;
      geaendert = true; return Object.assign({}, x, { pat: x.pat.map(function (t, i) { return pat[i] === k[i] ? t : pat[i]; }) });
    });
    if (geaendert) p.teile = te;
  }
  return Object.keys(p).length ? Object.assign({}, o, p) : o;
}
/** Ändert `o` eines der Felder gegenüber `alt`? */
export function aendert(alt: Stand, o: Aenderung, felder: (keyof Stand)[]) { return felder.some(function (k) { return k in o && o[k] !== alt[k]; }); }
