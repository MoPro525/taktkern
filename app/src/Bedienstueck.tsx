// Bedienstücke ohne natives <input type="range"> (Willi, Lauf 2, Punkt 1 und 2): Auf dem iPhone bewegt ein
// unsichtbarer Range-Regler sich nur, wenn der Finger auf seinem (unsichtbaren) Griff beginnt — darum musste man
// erst antippen. Und er bildet 0–127 auf 46 px ab — darum war kein Wert genau zu treffen.
//
// Hier fasst jede Berührung sofort (Zeiger-Erfassung beim ersten Kontakt):
//   regler   Endlos-Drehregler (Funktionskarte Regel 6, Lauf 8 B3): Drehwinkel um den Mittelpunkt, im
//            Uhrzeigersinn = mehr, 24 Rasten je Umdrehung, schnell gedreht beschleunigt (`drehen.ts`).
//   rad      Daumenrad: waagerecht wischen, ein Schritt je 12 px, schnell = Sprünge.
//   schieber Schieber mit festen Stellungen: Antippen springt, Ziehen folgt dem Finger (Funktionskarte v10).
// Die Bedienlogik bekommt dieselben Ereignisse wie vom Mockup-Regler (`{ target: { value } }`).
import { useEffect, useRef } from 'react';
import type { Stilobjekt } from './design';
import { haptik } from './haptik';
import { drehen, neueDrehung, type Drehung } from './drehen';

type Art = 'regler' | 'rad' | 'schieber-waagerecht' | 'schieber-senkrecht';

interface Props {
  art: Art;
  min: number;
  max: number;
  value: number;
  onChange: (e: { target: { value: string } }) => void;
  'aria-label': string;
  className?: string;
  style?: Stilobjekt;
  /** Lauf 10 (B25): ein Finger liegt auf dem Bedienstück (true) bzw. hat es verlassen (false) — der Motorfader hält. */
  onHalten?: (an: boolean) => void;
  /** Lauf 13 (C13): Regler — der Finger hat um n Rasten gedreht (+ = im Uhrzeigersinn); so weit dreht das Bild. */
  onRaste?: (n: number) => void;
  /** Lauf 14 (B7): Rad — der Finger ist um dx App-Pixel gewischt (+ = nach rechts); so weit läuft die Lauffläche mit. */
  onWisch?: (dx: number) => void;
}

/** Schieber: ab dieser Geschwindigkeit (px/ms) gleitet er mit vollem Geräusch (ANSICHT in 0,4 s ganz durch). */
const GLEITEN_VOLL = 0.8;
/** Schieber: so lange ohne Bewegung = er steht (das Gleiten verstummt, auch wenn der Finger liegen bleibt). */
const GLEITEN_STILL_MS = 80;

/** Daumenrad: ein Schritt je 12 px. */
const RAD_PX = 12;

/** Beschleunigung des Rads: schnell bewegt (px/ms) = größere Sprünge, langsam = jeder Wert einzeln erreichbar. */
function beschleunigung(geschwindigkeit: number): number {
  if (geschwindigkeit > 1.5) return 4;
  if (geschwindigkeit > 0.7) return 2;
  return 1;
}

export function Bedienstueck({ art, min, max, value, onChange, className, style, onHalten, onRaste, onWisch, ...rest }: Props) {
  // Ein Zug gehört genau einem Finger (Prüfbefund K1: Bewegungen zweier Finger mischten sich); seit B1 der zuletzt
  // aufgesetzte.
  const zug = useRef<{
    id: number; x: number; y: number; t: number; rest: number; v: number; anschlag: boolean;
    /** Regler: Mittelpunkt und Drehung (B3). */
    mx: number; my: number; dreh: Drehung;
  } | null>(null);
  const aktuell = useRef(value);
  aktuell.current = value;
  // Lauf 13 (Gegenprüfung Befund 3): Liegt der Finger still auf dem Schieber, kommen keine Bewegungen mehr — nach
  // GLEITEN_STILL_MS ohne Bewegung steht er, das Gleitgeräusch verstummt.
  const still = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gleitenAus = () => {
    if (still.current) clearTimeout(still.current);
    still.current = null;
    haptik.gleiten(0);
  };
  useEffect(() => () => { if (still.current) clearTimeout(still.current); }, []);

  // Endlosregler (mit `onRaste`, Lauf 13): fühlbar und hörbar je Raste des Fingers, nicht je Wert — siehe `bewegen`.
  const endlos = art === 'regler' && !!onRaste;
  const setzen = (v: number) => {
    const neu = Math.max(min, Math.min(max, Math.round(v)));
    if (neu !== aktuell.current) {
      aktuell.current = neu;
      onChange({ target: { value: String(neu) } });
      if (endlos) return true;
      if (art.startsWith('schieber')) haptik.stellung();
      else if (art === 'rad') haptik.rad(); // Lauf 13 (B40): das Rad klingt anders als die Regler
      else haptik.raste();
      return true;
    }
    return false;
  };

  const absolut = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const anteil =
      art === 'schieber-senkrecht' ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    setzen(min + Math.max(0, Math.min(0.999, anteil)) * (max - min + 1) - 0.5);
  };

  const unten = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    // B1 (Lauf 8): Eine neue Berührung ersetzt einen alten Zug. Meldet iOS das Ende einer Berührung nie (Systemgeste,
    // App-Wechsel), blieb sonst der alte Zug stehen — und weil am iPhone jede Berührung eine neue Zeiger-ID hat, fand
    // keine weitere mehr Gehör, bis die App neu startete.
    if (zug.current && zug.current.id !== e.pointerId) {
      try {
        e.currentTarget.releasePointerCapture(zug.current.id);
      } catch {
        // Der alte Zeiger ist dem Browser schon unbekannt: nichts loszulassen.
      }
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    const mx = r.left + r.width / 2;
    const my = r.top + r.height / 2;
    zug.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, rest: 0, v: 0, anschlag: false, mx, my, dreh: neueDrehung(e.timeStamp) };
    onHalten?.(true);
    if (art === 'regler') drehen(zug.current.dreh, e.clientX - mx, e.clientY - my, e.timeStamp, max - min + 1);
    if (art.startsWith('schieber')) absolut(e);
  };

  const bewegen = (e: React.PointerEvent<HTMLDivElement>) => {
    const z = zug.current;
    if (!z || z.id !== e.pointerId) return;
    if (art.startsWith('schieber')) {
      absolut(e);
      // Lauf 13 (B40, Regel B9): Gleitgeräusch, solange geschoben wird — lauter, je schneller (geglättet, wie das Rad).
      const weg = art === 'schieber-senkrecht' ? e.clientY - z.y : e.clientX - z.x;
      const dt = Math.max(16, e.timeStamp - z.t);
      z.v = 0.7 * z.v + 0.3 * (Math.abs(weg) / dt);
      z.x = e.clientX;
      z.y = e.clientY;
      z.t = e.timeStamp;
      haptik.gleiten(z.v / GLEITEN_VOLL);
      if (still.current) clearTimeout(still.current);
      still.current = setTimeout(gleitenAus, GLEITEN_STILL_MS);
      return;
    }
    let schritte: number;
    if (art === 'regler') {
      schritte = drehen(z.dreh, e.clientX - z.mx, e.clientY - z.my, e.timeStamp, max - min + 1);
      if (endlos && z.dreh.rasten) {
        // Lauf 13 (C13 mit B8; Gegenprüfung Befund 4): Der Endlosregler dreht und rastet je Fingerraste weiter, auch am
        // Ende des Bereichs — dort beim ersten Mal der Anschlag, danach weiter die Raste (der Wert bleibt stehen).
        onRaste?.(z.dreh.rasten);
        const ziel = aktuell.current + schritte;
        if (schritte && setzen(ziel)) {
          z.anschlag = false;
          haptik.raste();
        } else if (!z.anschlag && (ziel < min || ziel > max || (schritte === 0 && (aktuell.current === min || aktuell.current === max)))) {
          z.anschlag = true;
          haptik.anschlag();
        } else haptik.raste();
        return;
      }
      if (endlos) {
        if (schritte) setzen(aktuell.current + schritte); // beschleunigter Wert ohne volle Fingerraste: still
        return;
      }
    } else {
      // Rad: waagerecht wischen. Geschwindigkeit geglättet, mindestens 16 ms (Prüfbefund K2).
      const dx = e.clientX - z.x;
      // Bildschirm- in App-Pixel: das Gehäuse ist als Ganzes skaliert (Rahmen.tsx).
      onWisch?.(dx / (e.currentTarget.getBoundingClientRect().width / e.currentTarget.offsetWidth || 1));
      const dt = Math.max(16, e.timeStamp - z.t);
      z.v = 0.7 * z.v + 0.3 * (Math.abs(dx) / dt);
      z.x = e.clientX;
      z.t = e.timeStamp;
      z.rest += (dx * beschleunigung(z.v)) / RAD_PX;
      schritte = Math.trunc(z.rest + (z.rest > 0 ? 1e-9 : -1e-9)); // 30 × (2/12) ist 4,999… statt 5
      z.rest -= schritte;
    }
    if (!schritte) return;
    const ziel = aktuell.current + schritte;
    const bewegt = setzen(ziel);
    if (bewegt) z.anschlag = false;
    // Anschlag einmal je Anlauf gegen das Ende, nicht bei jedem weiteren Millimeter (Prüfbefund K3).
    else if ((ziel < min || ziel > max) && !z.anschlag) {
      z.anschlag = true;
      haptik.anschlag();
    }
  };

  // Loslassen, Abbruch durch das System und verlorene Zeiger-Erfassung beenden den Zug (B1).
  const loslassen = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zug.current?.id !== e.pointerId) return;
    zug.current = null;
    if (art.startsWith('schieber')) gleitenAus(); // losgelassen: das Gleiten verstummt
    onHalten?.(false);
  };

  const taste = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (d) {
      e.preventDefault();
      if (art === 'regler') onRaste?.(d);
      setzen(aktuell.current + d);
      if (endlos) haptik.raste();
    }
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={rest['aria-label']}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      className={className}
      style={{ ...style, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
      onPointerDown={unten}
      onPointerMove={bewegen}
      onPointerUp={loslassen}
      onPointerCancel={loslassen}
      onLostPointerCapture={loslassen}
      onKeyDown={taste}
    />
  );
}
