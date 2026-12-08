// Season am Apple-Konto (Regeln 7–10 in season.ts): verbindet den Merker in der Geräte-Datei mit dem iCloud-Konto.
// Das Konto selbst (iCloud-Schlüsselwertspeicher) spricht `src-tauri/src/icloud.rs` an; hier stehen nur die Wege:
// Beim Start lesen, jede spätere Lieferung aus iCloud übernehmen (auch Minuten nach dem Start, ohne Neustart), und ein
// freigeschaltetes Gerät ins Konto schreiben. Ein Konto, das nicht antwortet, ändert nichts.

import { seasonAusIcloud, seasonEinsetzen, seasonJetzt } from './season';

/** Das iCloud-Konto, wie die App es sieht. Ohne iCloud liest es `false` und merkt nur lokal (nie ein Fehler). */
export interface Konto {
  /** Steht die Freischaltung im Konto? */
  lesen(): Promise<boolean>;
  /** Freischaltung ins Konto schreiben. */
  merken(): void;
  /** Meldet jeden Stand, den iCloud später liefert (erster Abgleich nach der Installation, anderes Gerät). */
  beiAenderung(fn: (frei: boolean) => void): void;
}

interface Geraet {
  state: Record<string, unknown>;
  setState(o: Record<string, unknown>): void;
  ohneVerlauf?: (fn: () => void) => void;
}

/** Nach dem Start (Speicherung fertig, Season geprüft) aufrufen. `freigeschaltet` läuft, wenn der Merker aus iCloud das
 * Gerät eben freigeschaltet hat (dann legt die Speicherung den Weihnachtssong unter LOAD). Gibt `pruefen` zurück: liest
 * das Konto erneut (bei der Rückkehr in die App, falls iOS eine Lieferung im Hintergrund nicht meldete). */
export function seasonKontoVerbinden(m: Geraet, konto: Konto, freigeschaltet: () => void) {
  let gemerkt = false;
  const merken = () => {
    if (gemerkt || !seasonEinsetzen(m.state.season).xmas2026) return;
    gemerkt = true;
    try {
      konto.merken();
    } catch {
      gemerkt = false; // nächster Versuch beim nächsten Abgleich
    }
  };
  const abgleichen = (icloud: boolean) => {
    const neu = seasonAusIcloud(seasonEinsetzen(m.state.season), icloud === true, seasonJetzt());
    if (neu) {
      const setzen = () => m.setState({ season: neu });
      if (m.ohneVerlauf) m.ohneVerlauf(setzen); else setzen();
      freigeschaltet();
    }
    // Meldet das Konto „nicht frei“ (anderes Apple-Konto, Konto geleert), bekommt es den Merker eines freigeschalteten
    // Geräts neu; weggenommen wird nie etwas.
    if (!icloud) gemerkt = false;
    merken();
  };
  const pruefen = () => {
    konto.lesen().then(abgleichen, () => merken());
  };
  merken();
  konto.beiAenderung(abgleichen);
  pruefen();
  return { pruefen };
}
