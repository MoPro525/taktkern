// Teile-Umbau (T1, Willi 2026-10-25): Die Risiko-Gates vergleichen mit Referenzen, die ältere Builds geschrieben haben.
// Ein Projekt von vor dem Umbau hat in jedem Teil dieselben Einstellungen; der Motor bekommt sie jetzt je Teil. Diese
// Sicht faltet sie zurück in einen Befehl je Spur ohne Teil — und prüft dabei, dass jeder Teil genau dasselbe bekam
// (sonst wäre der Vergleich mit der alten Referenz keiner).
import type { JsBefehl } from '../musik';

const JE_TEIL = new Set(['swing', 'lautstaerke', 'klangformung', 'pan', 'spurTempo', 'form', 'kette', 'stimme', 'echo'] /* SWING und Spur-Tempo je Teil seit 2026-10-26 */);

/** `n` aufeinanderfolgende Einträge, je einer für Teil 0 … n−1, mit sonst gleichem Inhalt → einer ohne `teil`. */
function falten<T extends { teil?: number }>(liste: T[], k: number, n: number): Omit<T, 'teil'> {
  const { teil: _t, ...erst } = liste[k];
  for (let t = 0; t < n; t++) {
    const { teil, ...rest } = liste[k + t] ?? ({} as T);
    if (teil !== t || JSON.stringify(rest) !== JSON.stringify(erst)) throw new Error(`Teil ${t} weicht ab: ${JSON.stringify(liste[k + t])}`);
  }
  return erst;
}

export function songBefehle(befehle: JsBefehl[]): JsBefehl[] {
  const n = (befehle.find((b) => b.art === 'teilAnzahl') as { anzahl: number } | undefined)?.anzahl ?? 1;
  const aus: JsBefehl[] = [];
  for (let k = 0; k < befehle.length;) {
    if (!JE_TEIL.has(befehle[k].art)) aus.push(befehle[k++]);
    else {
      aus.push(falten(befehle as (JsBefehl & { teil?: number })[], k, n) as JsBefehl);
      k += n;
    }
  }
  return aus;
}

export function songKlaenge(liste: { teil: number; spur: number; kennung: string | null }[], n: number) {
  const aus: { spur: number; kennung: string | null }[] = [];
  for (let k = 0; k < liste.length; k += n) aus.push(falten(liste, k, n));
  return aus;
}

/** Takes wie vor dem Umbau (ohne die Kennzeichnung `take`). */
export const alteTakes = (liste: { teil: number; spur: number; kennung: string | null; take: true }[]) =>
  liste.map(({ take: _take, ...rest }) => rest);
