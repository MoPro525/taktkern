import { Component, Fragment, type ReactNode } from 'react';
import { F } from './design';
import { GeraetKontext } from './geraet';

/** Kommt binnen dieser Zeit nach einem Neuaufbau die nächste Ausnahme, bleibt die Meldung stehen. */
export const FRIST_MS = 10_000;

/** Was nach einer Ausnahme zu tun ist: die erste baut die App neu auf, eine weitere kurz danach lässt die Meldung
 * stehen (sonst jagt ein Neuaufbau den nächsten). */
export function nachAusnahme(jetzt: number, zuletzt: number | null): 'neu' | 'meldung' {
  return zuletzt !== null && jetzt - zuletzt < FRIST_MS ? 'meldung' : 'neu';
}

interface Stand { lauf: number; steht: boolean; meldung: boolean }

/**
 * Fängt eine Ausnahme beim Zeichnen ab. Ohne das blieb der Bildschirm schwarz, bis man die App beendete.
 * Beim ersten Mal baut er die App neu auf; sie lädt den zuletzt gespeicherten Stand (den Zustand, der nicht zu zeichnen
 * war, speichert `App` nicht mehr). Hilft das nicht, steht „ERROR · TAP TO RESTART“ im Gehäuse, ein Tipp lädt die
 * Oberfläche neu.
 */
export class Auffang extends Component<{ children?: ReactNode; neuLaden?: () => void }, Stand> {
  static contextType = GeraetKontext;
  declare context: React.ContextType<typeof GeraetKontext>;
  state: Stand = { lauf: 0, steht: false, meldung: false };
  private zuletzt: number | null = null;

  static getDerivedStateFromError(): Partial<Stand> {
    return { steht: true };
  }

  componentDidCatch(fehler: unknown) {
    console.error('Zeichnen:', fehler);
    const jetzt = Date.now();
    const was = nachAusnahme(jetzt, this.zuletzt);
    this.zuletzt = jetzt;
    if (was === 'meldung') this.setState({ meldung: true });
    else this.setState((s) => ({ lauf: s.lauf + 1, steht: false }));
  }

  render() {
    const { lauf, steht, meldung } = this.state;
    if (meldung) {
      const g = this.context;
      const neuLaden = this.props.neuLaden ?? (() => window.location.reload());
      return (
        <div
          role="button"
          aria-label="Restart"
          onPointerDown={neuLaden}
          style={{
            width: g.breite, height: g.hoehe, boxSizing: 'border-box', background: F.displayGrund, color: F.displayHell,
            fontFamily: "'Martian Mono', monospace", display: 'flex', flexDirection: 'column', alignItems: 'center',
            justifyContent: 'center', gap: 10, touchAction: 'none', userSelect: 'none',
          }}
        >
          <div style={{ fontSize: 9, letterSpacing: 1, color: F.displayGrau }}>ERROR</div>
          <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: 1 }}>TAP TO RESTART</div>
        </div>
      );
    }
    if (steht) return null;
    return <Fragment key={lauf}>{this.props.children}</Fragment>;
  }
}
