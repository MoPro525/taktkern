// Die Vorlage des Mockups v10 (`<x-dc>`-Markup, Zeilen 19–208) als JSX: Struktur, Reihenfolge, aria-Beschriftungen und
// Ereignisse wie im Mockup (Bedienlogik). Seit Lauf 14 (B32) kommt das Aussehen aus Blender: `Front.tsx` legt die
// gerenderten Bilder unter diese Flächen; hier bleiben Displayinhalt, Pad-Schrift, Pad-Rahmen und die Bedienflächen.
// `<!--FEST-->`-Bereiche des Mockups sind hier mit FEST markiert (Regel 6).
// Breite Layouts (2026-10-28): Jede Bedienfläche steht absolut an ihrem Rechteck aus dem Manifest des Layouts
// (`useGeraet`); die Zonen sind Ebenen über die ganze Front, ihre Zwischenebenen `display: contents`. So bleibt die
// Struktur des Mockups erhalten, und hochkant liegen alle Flächen genau wie bisher.
import { Fragment, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { haptik } from './haptik';
import type { Maschine as Logik } from './logik/maschine';
import { GRAVUR, STIL, SVG, css } from './design';
import { Bedienstueck } from './Bedienstueck';
import { Front } from './Front';
import { FUNKTIONSTASTE, padSchriften, useGeraet, type Geraet } from './geraet';

type V = ReturnType<Logik['renderVals']>;
type Taste = V['fkShift'];

/** Kopfzeile (Gegenprüfung Lauf 7, Befund 4): „1/2 → 2“ ohne Leerzeichen um den Pfeil, damit Teil und Tonart auch bei
 * dreistelligem Tempo ganz lesbar bleiben. */
const eng = (s: string) => s.replace(/ → /g, '→');

/** F18 (Willi 2026-11-29, Reddit-Feedback): Der Name der markierten Listenzeile läuft langsam durch, wenn er nicht
 * passt (Vorbild Laufschrift am Autoradio und am MPC-Browser): stehen, nach links bis zum Ende, stehen, von vorn. Die
 * anderen Zeilen bleiben, wie sie sind (abgeschnitten mit „…“). */
const LAUF_PX_JE_S = 24, LAUF_PAUSE_MS = 1200;
function ListenName({ text, an }: { text: string; an: boolean }) {
  const aussen = useRef<HTMLSpanElement>(null), innen = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const a = aussen.current, i = innen.current;
    if (!an || !a || !i || typeof i.animate !== 'function') return;
    const weg = i.scrollWidth - a.clientWidth;
    if (weg <= 1) return;
    const fahrt = (weg / LAUF_PX_JE_S) * 1000, dauer = fahrt + 2 * LAUF_PAUSE_MS;
    const anim = i.animate(
      [
        { transform: 'translateX(0)', offset: 0 },
        { transform: 'translateX(0)', offset: LAUF_PAUSE_MS / dauer },
        { transform: `translateX(${-weg}px)`, offset: (LAUF_PAUSE_MS + fahrt) / dauer },
        { transform: `translateX(${-weg}px)`, offset: 1 },
      ],
      { duration: dauer, iterations: Infinity, easing: 'linear' },
    );
    return () => anim.cancel();
  }, [text, an]);
  if (!an) return <span style={css(STIL.listenNameFest)}>{text}</span>;
  return (
    <span ref={aussen} data-lauf style={css(STIL.listenNameFest + '; text-overflow:clip')}>
      <span ref={innen} style={{ display: 'inline-block' }}>{text}</span>
    </span>
  );
}

/** Bedienfläche an ihrem Rechteck (x, y, Breite, Höhe) der Front. */
const lage = (r: number[]): React.CSSProperties => ({ position: 'absolute', left: r[0], top: r[1], width: r[2], height: r[3], pointerEvents: 'auto' });
/** Zone als Ebene über die ganze Front; nur ihre Bedienflächen nehmen Berührungen an. */
const EBENE: React.CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };

/** F12: Rechtecke, die ein Ziel des Rundgangs umranden — das Bedienteil und bei einem Schieber dazu das Band der
 * Stellung, in die er soll (ANSICHT hat fünf Stellungen, SEITE sechs). */
function tourRechtecke(G: Geraet, z: { teil?: string; stopp?: number; taste?: string }): number[][] {
  if (z.taste) { const t = G.tasten[FUNKTIONSTASTE[z.taste]]; return t ? [t.teil] : []; }
  // Schieber. Senkrecht: der Rahmen ist die Berührfläche, also Schiene samt Gravuren daneben; mit `stopp` kommt ein
  // zweiter Rahmen um die Zielstellung dazu. Waagerecht (VIEW im Hochformat und auf dem iPad quer) stehen die Gravuren
  // über der Schiene und die Berührfläche reicht halb in sie hinein: Dort liegt der Rahmen um die sichtbare Schiene
  // (Mitte `quer`, so dick wie der Griff plus Rand) — vorher saß er 5 px zu hoch (Willi 2026-11-28).
  const schieber = (s: Geraet['ansicht'], f: number[]) => {
    const n = s.stopps.length;
    if (s.achse === 'y') return z.stopp === undefined ? [f] : [f, [f[0], f[1] + (z.stopp * f[3]) / n, f[2], f[3] / n]];
    const halb = (s.stopps[1] - s.stopps[0]) / 2, dick = s.teil[3] + 6;
    const lage = (von: number, bis: number) => [von - halb, s.quer - dick / 2, bis - von + 2 * halb, dick];
    const ganz = lage(s.stopps[0], s.stopps[n - 1]);
    return z.stopp === undefined ? [ganz] : [ganz, lage(s.stopps[z.stopp], s.stopps[z.stopp])];
  };
  switch (z.teil) {
    case 'ansicht': return schieber(G.ansicht, G.flaechen.ansicht);
    case 'seite': return schieber(G.seite, G.flaechen.seite);
    case 'rad': return [G.flaechen.rad];
    case 'regler0': case 'regler1': case 'regler2': case 'regler3': return [G.flaechen.regler[Number(z.teil.slice(6))]];
    case 'set': return [G.tasten.set.teil];
    case 'play': return [G.tasten.play.teil];
    case 'rec': return [G.tasten.rec.teil];
    case 'shift': return [G.shift.teil];
    case 'vor': return [G.tasten.vor.teil];
    case 'zurueck': return [G.tasten.zurueck.teil];
    default: return [];
  }
}
const DURCH: React.CSSProperties = { display: 'contents' };

/** F12 · Schatten des Rundgangs (Willi 2026-11-28): Wer etwas Gesperrtes drückt oder 15 Sekunden nichts Richtiges tut,
 * sieht alles abgedunkelt bis auf das, was dran ist: die umrandeten Ziele (Bedienteil, Pad, Step, NEXT), alles, was
 * in diesem Schritt sonst noch wirkt (`tour-hell`: Regler, REC, beim freien Einspielen die Pads), das Feld des
 * Rundgangs mit dem Text und, solange das Rad dran ist (`zeile`), die Liste, in der man sucht. Die hellen Stellen werden am Bild gemessen, damit Pads,
 * Steps und Tippflächen in jedem Layout stimmen; der Schatten fängt keine Berührung ab. */
function TourSchatten({ zeile }: { zeile: boolean }) {
  const bild = useRef<SVGSVGElement>(null);
  const [hell, setHell] = useState<number[][]>([]);
  useLayoutEffect(() => {
    const messen = () => {
      const svg = bild.current, geraet = svg?.parentElement;
      if (!svg || !geraet) return;
      const g = svg.getBoundingClientRect();
      if (!g.width || !g.height) return;
      // Ist das Rad dran, bleibt die ganze Liste hell (nicht nur die gewählte Zeile): Man sucht darin den Eintrag.
      const stellen = [...geraet.querySelectorAll('[data-zone="tour-ziele"] > div, .tour-ziel, .tour-hell, [data-zone="tour"]')];
      if (zeile) for (const e of geraet.querySelectorAll('[data-zone="inhalt"] [data-wahl]')) if (e.parentElement) stellen.push(e.parentElement);
      const neu = stellen.map((e) => {
        const r = e.getBoundingClientRect();
        return [(r.left - g.left) / g.width, (r.top - g.top) / g.height, r.width / g.width, r.height / g.height].map((x) => Math.round(x * 10000) / 100);
      });
      setHell((alt) => (JSON.stringify(alt) === JSON.stringify(neu) ? alt : neu));
    };
    messen();
    window.addEventListener('resize', messen);
    return () => window.removeEventListener('resize', messen);
  }); // nach jedem Zeichnen: Ziele wechseln mit jeder Bedienung
  return (
    <svg ref={bild} data-zone="tour-schatten" className="tour-schatten" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style={css(STIL.tourSchatten)}>
      <defs>
        <mask id="tour-schatten-maske">
          <rect x="0" y="0" width="100" height="100" fill="white"></rect>
          {hell.map((r, i) => <rect key={i} x={r[0]} y={r[1]} width={r[2]} height={r[3]} fill="black"></rect>)}
        </mask>
      </defs>
      <rect x="0" y="0" width="100" height="100" fill={SVG.tourSchatten} mask="url(#tour-schatten-maske)"></rect>
    </svg>
  );
}

type Ereignis = (e: React.PointerEvent) => void;
interface Druckgriffe {
  onPointerDown?: Ereignis; onPointerUp?: Ereignis; onPointerLeave?: Ereignis; onPointerCancel?: Ereignis;
}

export function Maschine({ v }: { v: V }) {
  const G = useGeraet(), welle = v.welle, mix = v.mix;
  // Fix iPad (2026-11-16): kein Pad-Name bricht mitten im Wort um (`padSchriften`, je Layout).
  const schriften = padSchriften(v.pads as { main?: unknown; size: number }[], G.pad.positionen.map((p) => p[2]));
  /** Rad (Lauf 14, B7): ein Bild je 1/8 Rille Fingerweg. */
  const RAD_SCHRITT_PX = G.rad.rillenabstandPx / G.rad.bilder.length;
  // Haptik (Lauf 2, F3): welche Pads gerade gehalten werden, damit Loslassen genau einmal fühlbar ist.
  // PLAY, ◀ ▶ und SET wirken beim Drücken, nicht beim Loslassen (Funktionskarte Regel 5, Prüfbefund K4).
  // Finger → Pad und dessen Loslassen (Prüfbefund K5: zwei Finger auf einem Pad). Zwischenhalt Lauf 10, Befund 1: das
  // Loslassen des Pads, das gedrückt wurde — schaltet der Druck die Pad-Ansicht um (Kit-Pad wählt eine Melodie-Spur,
  // Klang wechselt), gehört der Platz beim Loslassen einem anderen Pad, und dessen `up` ließ den Ton hängen.
  const gehalten = useRef(new Map<number, { i: number; up?: (e: unknown) => void }>());
  // Lauf 14 (B5, FEHLER E2): Druckbild je Finger — sofort beim Aufsetzen „gedrückt“, zurück beim Loslassen, Hinausgleiten
  // und Abbruch durch das System; jeder Finger löst nur sein eigenes Bauteil.
  const finger = useRef(new Map<number, string>());
  const [, neuZeichnen] = useReducer((n: number) => n + 1, 0);
  const gedrueckt = (id: string) => [...finger.current.values()].includes(id);
  const mitDruck = (id: string, g: Druckgriffe = {}) => {
    const ende = (f?: Ereignis) => (e: React.PointerEvent) => {
      if (finger.current.get(e.pointerId) === id) {
        finger.current.delete(e.pointerId);
        neuZeichnen();
      }
      f?.(e);
    };
    return {
      onPointerDown: (e: React.PointerEvent) => {
        // Gegenprüfung Lauf 14, Befund 1: Meldet iOS das Ende einer Berührung nie, löst die nächste Berührung desselben
        // Bauteils den alten Finger ab (wie B1 in `Bedienstueck.tsx`) — sonst bliebe das Bild bis zum Neustart unten.
        for (const [f, t] of finger.current) if (t === id) finger.current.delete(f);
        finger.current.set(e.pointerId, id);
        neuZeichnen();
        g.onPointerDown?.(e);
      },
      onPointerUp: ende(g.onPointerUp),
      onPointerLeave: ende(g.onPointerLeave),
      onPointerCancel: ende(g.onPointerCancel),
    };
  };
  // Befund 1: Verlässt die App den Vordergrund, kommt kein Loslassen mehr — alle Druckbilder lösen sich.
  useEffect(() => {
    const loslassen = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) return;
      // Die Logik lässt dabei alles Gehaltene los (`allesLoslassen`, App.tsx); ein spätes Loslassen zählt nicht noch einmal.
      gehalten.current.clear();
      if (!finger.current.size) return;
      finger.current.clear();
      neuZeichnen();
    };
    document.addEventListener('visibilitychange', loslassen);
    window.addEventListener('blur', loslassen);
    return () => {
      document.removeEventListener('visibilitychange', loslassen);
      window.removeEventListener('blur', loslassen);
    };
  }, []);
  // Lauf 14 (B7): Stellung der Lauffläche des Rads in 1/8 Rillen; folgt dem Finger, nicht dem Wert.
  const [rad, setRad] = useState(0);
  const radRest = useRef(0);
  const wischen = (dx: number) => {
    radRest.current += dx / RAD_SCHRITT_PX;
    const n = Math.trunc(radRest.current);
    if (n) {
      radRest.current -= n;
      setRad((r) => r + n);
    }
  };
  const taste = (f: (e: unknown) => void) => (e: unknown) => {
    haptik.taste();
    f?.(e);
  };
  // Loslassen, Hinausgleiten und Abbruch durch das System (Lauf 3) beenden den Druck genau einmal.
  const padLos = (e: React.PointerEvent, i: number) => {
    // Gegenprüfung Lauf 9, Befund 2: WebKit meldet nach `pointerup` noch `pointerleave` — `up` nur einmal je Finger,
    // sonst zählt „Pad halten + weitere tippen“ doppelt herunter.
    const g = gehalten.current.get(e.pointerId);
    if (!g || g.i !== i) return;
    gehalten.current.delete(e.pointerId);
    haptik.padAus();
    g.up?.(e);
  };
  const fkId = (fk: Taste) => FUNKTIONSTASTE[fk.label];
  return (
    <div data-zone="gehaeuse" style={{ ...css(STIL.gehaeuse), width: G.breite, height: G.hoehe }} onContextMenu={(e) => e.preventDefault()}>
      <Front v={v} gedrueckt={gedrueckt} rad={rad} />

      <div data-zone="kopf" style={EBENE}>
        {/* FEST: PLAY und REC */}
        <button aria-label="Play / Stop" {...mitDruck('play', { onPointerDown: taste(v.togglePlay) })} style={{ ...css(STIL.transportTasteFest), ...lage(G.tasten.play.teil) }}></button>
        <button
          aria-label="Record"
          {...mitDruck('rec', { onPointerDown: taste(v.recTaste) })}
          style={{ ...css(STIL.transportTasteFest), ...lage(G.tasten.rec.teil) }}
        ></button>
        <div style={{ ...css(STIL.kopfRahmenFest), ...lage(G.flaechen.kopf) }}>
          <div style={{ ...css(STIL.kopfDisplayFest), filter: v.dispFilter }}>
            {/* Lauf 9: BPM als Beschriftung über der Zahl wie TEIL und TONART daneben — so bleiben Teil und Tonart auch bei
                dreistelligem Tempo ganz lesbar (FEHLER 68). */}
            <div style={css(STIL.bpmGruppeFest)}>
              <span style={css(STIL.klein9)}>BPM</span>
              <span style={css(STIL.bpmZahlFest)}>{v.bpm}</span>
            </div>
            {/* T4 (Willi 2026-10-25): Die TEIL-Spalte nimmt den freien Platz zwischen Tempo und Tonart — für den Namen des
                laufenden Teils statt „TEIL“. */}
            <div style={css(STIL.teilSpalteFest)}>
              <div style={css(STIL.teilKopfFest)}>{v.teilKopf}</div>
              {/* App (Lauf 9): „1/2 → 2“ bleibt in einer Zeile */}
              <div style={css(STIL.mittel11Umbruchfrei)}>{eng(v.teilLabel)}</div>
            </div>
            {/* Lauf 9 (Willi): Kopfzeile Tempo · TEIL n/N · Tonart — der Akkord steht nicht mehr darin. */}
            <div style={css(STIL.kopfFeldFest)}>
              <div style={css(STIL.klein9UmbruchfreiFest)}>KEY</div>
              <div style={css(STIL.mittel11UmbruchfreiFest)}>{v.keyLabel}</div>
            </div>
          </div>
        </div>
        {/* FEST: Master */}
        <div style={{ ...css(STIL.masterFeld), ...lage(G.flaechen.master) }}>
          <Bedienstueck
            art="regler"
            className="gbx3-wheel-input"
            min={0}
            max={100}
            value={v.masterV}
            onChange={v.onMaster}
            aria-label="Master volume"
          />
        </div>
        {/* Lautsprecher: im Gehäusebild */}
        <div style={{ ...css(STIL.gitterFest), ...lage(G.flaechen.gitter), pointerEvents: 'none' }} aria-hidden="true"></div>
      </div>

      {/* FEST: ANSICHT-Schieber (Lauf 9: fünf Stellungen; Beschriftung und Griff im Bild). Breite Layouts: senkrecht
          rechts am Display. */}
      <div data-zone="ansicht" style={EBENE}>
        <span style={{ display: 'none' }}></span>
        <div style={{ ...css(STIL.ansichtBahnFest), ...lage(G.flaechen.ansicht) }}>
          <Bedienstueck
            art={G.ansicht.achse === 'x' ? 'schieber-waagerecht' : 'schieber-senkrecht'}
            className="gbx3-wheel-input"
            min={0}
            max={4}
            value={v.viewThumb}
            onChange={v.onViewSlide}
            aria-label="VIEW slider: Track, All, Song, Project, Setup"
            style={css(STIL.greifen)}
          />
        </div>
      </div>

      <div data-zone="display" style={{ ...css(STIL.displayRahmen), ...lage(G.flaechen.display) }}>
        <div style={{ ...css(STIL.display), filter: v.dispFilter }}>
          <div style={css(STIL.titelzeileFest)}>
            <span style={css(STIL.titelLinks)}>{v.viewName}</span>
            <span style={css(STIL.mittel11Umbruchfrei)}>{v.trackLabel}</span>
            {/* Lauf 10 (B23): Klang der gewählten Spur, zu lang mit „…“ */}
            <span data-zone="kopfklang" style={css(STIL.titelKlangFest)}>{v.klangLabel}</span>
          </div>
          <div style={css(STIL.kontextzeile)}>
            <span>{v.summe ? v.summe.links : v.ctxLeft}</span>
            {/* Lauf 12, T6 (Regel E17): in MASTER rechts der Summenpegel links/rechts, Limiter-Eingriff bzw. ZU LAUT */}
            {v.summe ? (
              <span style={css(STIL.summe)} aria-label="Master level">
                <span style={css(v.summe.laut ? STIL.summeLaut : STIL.hell)}>{v.summe.text}</span>
                <svg viewBox="0 0 100 10" preserveAspectRatio="none" width="80" height="10" style={css(STIL.svgAkzent)}>
                  <rect x="0" y="1" width="100" height="3" fill={SVG.welleAus}></rect>
                  <rect x="0" y="6" width="100" height="3" fill={SVG.welleAus}></rect>
                  <rect x="0" y="1" width={v.summe.l} height="3" fill={SVG.welleAn}></rect>
                  <rect x="0" y="6" width={v.summe.r} height="3" fill={SVG.welleAn}></rect>
                  <rect x={Math.max(0, Number(v.summe.sl) - 1.5)} y="1" width="1.5" height="3" fill={SVG.welleMarke}></rect>
                  <rect x={Math.max(0, Number(v.summe.sr) - 1.5)} y="6" width="1.5" height="3" fill={SVG.welleMarke}></rect>
                </svg>
              </span>
            ) : (
              <span style={css(STIL.hell)}>{v.ctxRight}</span>
            )}
          </div>
          <div data-zone="inhalt" style={css(STIL.inhalt)}>
            {v.showSeq && (
              <div style={css(STIL.spalteVerteiltFest)}>
                {/* Willi, Build 58: Liegt das Ziel der Tour in einem Takt, den das Raster gerade nicht zeigt, zeigt eine Zeile
                    am Rand dorthin. */}
                {v.rasterPfeil && !v.rasterPfeil.unten && <div data-zone="rasterpfeil" className="tour-soll" style={css(STIL.rasterPfeil)}>{v.rasterPfeil.text}</div>}
                {v.rows.map((row, r) => (
                  <div key={r} style={css(STIL.taktzeileFest, { row })}>
                    <span style={css(STIL.taktNummer, { row })}>{row.num}</span>
                    {row.groups.map((grp, g) => (
                      <div key={g} style={css(STIL.viererGruppe)}>
                        {grp.cells.map((cell, c) => (
                          <button key={c} aria-label={cell.label} onClick={cell.pick} className={cell.tour ? 'tour-ziel' : cell.soll ? 'tour-soll' : undefined} style={css(STIL.zelle, { cell })}>
                            <span style={css(STIL.zelleNote, { cell })}></span>
                            <span style={css(STIL.zelleWelleA, { cell })}></span>
                            <span style={css(STIL.zelleWelleB, { cell })}></span>
                            <span style={css(STIL.zelleLock, { cell })}></span>
                            <span style={css(STIL.zelleBedingung)}>{cell.condT}</span>
                            <span style={css(STIL.zelleGlide, { cell })}></span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                ))}
                {v.rasterPfeil && v.rasterPfeil.unten && <div data-zone="rasterpfeil" className="tour-soll" style={css(STIL.rasterPfeil)}>{v.rasterPfeil.text}</div>}
              </div>
            )}
            {v.showAll && (
              // F12: Über dem offenen Feld des Rundgangs stehen sieben Spuren dicht untereinander statt 16 über die ganze Höhe.
              <div style={v.allRows.length < 16 ? { ...css(STIL.spalteVerteiltFest), justifyContent: 'flex-start' } : css(STIL.spalteVerteiltFest)}>
                {v.allRows.map((ar, i) => (
                  <button key={i} onClick={ar.pick} aria-label={ar.aria} data-wahl={ar.wahl || undefined} style={css(STIL.alleZeileFest, { ar })}>
                    <span style={css(STIL.alleKopfFest)}>
                      <span data-zone="spurname" style={css(STIL.alleNameFest)}>{ar.label}</span>
                      <span data-zone="spurlaenge" style={{ ...css(STIL.alleLaengeFest), ...(ar.laenge ? {} : css(STIL.alleLaengeLeer)) }}>{ar.laenge}</span>
                    </span>
                    <span style={css(STIL.alleFlagge)}>{ar.flag}</span>
                    {ar.cells.map((ac, k) => (
                      <span key={k} style={css(STIL.alleZelle, { ac })}></span>
                    ))}
                  </button>
                ))}
              </div>
            )}
            {v.showSong && (
              <div style={css(STIL.songListe)}>
                {v.blocks.map((bl, i) => (
                  <button key={i} onClick={bl.pick} data-wahl={bl.wahl || undefined} style={css(STIL.teilZeile, { bl })}>
                    <span style={css(STIL.songFortschritt, { bl })}></span>
                    <span style={css(STIL.songNummer)}>{bl.n}</span>
                    <span style={css(STIL.songName)}>{bl.name}</span>
                    <span style={css(STIL.songWiederh)}>{bl.reps}</span>
                  </button>
                ))}
              </div>
            )}
            {v.showList && (
              <div style={css(STIL.liste)}>
                {v.listRows.map((li, i) => (
                  <div key={i} data-wahl={li.bg !== 'transparent' || undefined} style={v.tour && !v.tour.klein ? { ...css(STIL.listenZeile, { li }), ...css(STIL.listenZeileEng) } : css(STIL.listenZeile, { li })}>
                    <span style={css(STIL.listenMarke)}>{li.mark}</span>
                    <ListenName text={li.name} an={li.bg !== 'transparent'} />
                    <span style={css(STIL.listenTag)}>{li.tag}</span>
                  </div>
                ))}
              </div>
            )}
            {v.showName && (
              <div style={css(STIL.nameFeldFest)}>
                <div style={css(STIL.nameRaster)}>
                  {v.nameChars.map((nc, i) => (
                    <span key={i} style={css(STIL.nameZeichen, { nc })}>
                      {nc.ch}
                    </span>
                  ))}
                </div>
                {/* Lauf 10 (B16): alle Zeichen in Rad-Reihenfolge, das unter dem Rad hervorgehoben */}
                <div data-zone="zeichenleiste" style={css(STIL.nameLeisteFest)} aria-label="Character on wheel">
                  {v.nameLeiste.map((lz, i) => (
                    <span key={i} style={css(STIL.nameLeisteZeichenFest, { lz })}>
                      {lz.ch}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {welle && (
              <div style={css(STIL.welleFeld)}>
                {/* Lauf 9, T11: Bild des FORMEN-Abschnitts — Wellenform mit Start-/Endmarke und Hüllkurve (seit Lauf 8, Vorbild
                    Digitakt, MPC), ADSR, Filterkurve, LFO-Welle (Vorbild Digitone); Lauf 12 (B38): DRECK, STIMME mit
                    weiteren Linien und Stimmen-Punkten (das SVG ist 100 × 40 und verzerrt, darum Punkte als Rechtecke) */}
                <svg viewBox="0 0 100 40" preserveAspectRatio="none" width="100%" height="100%" role="img" aria-label={'SHAPE · ' + welle.bild} style={css(STIL.svgAkzent)}>
                  {welle.balken.map((b, i) => (
                    <rect key={i} x={b.x} y={20 - b.h * 18} width={b.b} height={Math.max(0.4, b.h * 36)} fill={b.an ? SVG.welleAn : SVG.welleAus}></rect>
                  ))}
                  {welle.start !== undefined && (
                    <line x1={welle.start} y1="0" x2={welle.start} y2="40" stroke={SVG.welleMarke} strokeWidth="1.2" vectorEffect="non-scaling-stroke"></line>
                  )}
                  {welle.ende !== undefined && (
                    <line x1={welle.ende} y1="0" x2={welle.ende} y2="40" stroke={SVG.welleMarke} strokeWidth="1.2" vectorEffect="non-scaling-stroke"></line>
                  )}
                  {(welle.linien || []).map((l, i) => (
                    <polyline key={'l' + i} points={l.p} fill="none" stroke={l.schwach ? SVG.welleAus : SVG.welleAn} strokeWidth="1.2" vectorEffect="non-scaling-stroke"></polyline>
                  ))}
                  <polyline points={welle.huelle} fill="none" stroke={SVG.welleMarke} strokeWidth="1.5" vectorEffect="non-scaling-stroke"></polyline>
                  {(welle.punkte || []).map((p, i) => (
                    <rect key={'p' + i} x={p.x - 1.6} y={p.y - 3.2} width="3.2" height="6.4" fill={SVG.welleMarke}></rect>
                  ))}
                </svg>
              </div>
            )}
            {mix && (
              <div style={css(STIL.welleFeld)}>
                {/* Lauf 9, T12: MIX — 16 Pegel; seit Lauf 12, T6 der echte Pegel je Spur */}
                <svg viewBox="0 0 100 40" preserveAspectRatio="none" width="100%" height="100%" role="img" aria-label="Levels of the 16 tracks" style={css(STIL.svgAkzent)}>
                  {mix.map((s, i) => (
                    <g key={i}>
                      <rect x={s.x} y={s.y} width={s.b} height={s.h} fill={s.farbe === 'wahl' ? SVG.welleMarke : s.farbe === 'an' ? SVG.welleAn : SVG.welleAus}></rect>
                      {/* Lauf 12, T6: Strich = Stellung des LAUTST.-Reglers, kurzer Strich = Spitzenwert */}
                      <rect x={s.x} y={Number(s.strich) - 0.4} width={s.b} height="0.8" fill={SVG.welleStrich}></rect>
                      {s.spitze !== null && <rect x={s.x} y={Number(s.spitze) - 0.3} width={s.b} height="0.6" fill={s.farbe === 'wahl' ? SVG.welleMarke : SVG.welleAn}></rect>}
                    </g>
                  ))}
                </svg>
              </div>
            )}
            {/* F12: die Zeilen des Rundgangs; NEXT/SKIP und END sind Tippflächen (Ausnahme von „alles ohne Display“). */}
            {v.tour && (
              <div data-zone="tour" style={css(v.tour.klein ? STIL.tourFeldKlein : STIL.tourFeld)}>
                <div style={css(STIL.tourKopf)}>
                  <span style={css(STIL.tourKapitel)}>{v.tour.kopf}</span>
                  <span style={css(STIL.tourKnoepfe)}>
                    {v.tour.knoepfe.map((k) => (
                      <button key={k.label} aria-label={'Tour: ' + (k.label === '–' ? 'minimize' : k.label === '+' ? 'open' : k.label)} className={k.ziel ? 'tour-ziel' : undefined} onPointerDown={(e) => { e.stopPropagation(); haptik.taste(); k.tun(); }} style={css(STIL.tourKnopf)}>{k.label}</button>
                    ))}
                  </span>
                </div>
                {!v.tour.klein && <div style={css(STIL.tourZeile)}>{v.tour.zeilen[0]}</div>}
                {!v.tour.klein && <div style={css(STIL.tourZeile2)}>{v.tour.zeilen[1]}</div>}
              </div>
            )}
            {v.showToast && (
              // F12: Läuft der Rundgang, steht die Meldung über seinem Feld statt mitten darauf.
              <div style={v.tour ? { ...css(STIL.meldung), top: '30%' } : css(STIL.meldung)}>
                <div style={css(STIL.meldungLabel)}>{v.toastLabel}</div>
                <div style={css(STIL.meldungWert)}>{v.toastVal}</div>
              </div>
            )}
          </div>
          <div data-zone="reglerzeile" style={css(STIL.reglerzeile)}>
            <div style={css(STIL.seitenName)}>
              <span style={css(STIL.seitenNameText)}>{v.pageName}</span>
            </div>
            <div style={css(STIL.reglerWerte)}>
              {v.encs.map((ef, i) => (
                <div key={i} style={css(STIL.reglerWert)}>
                  <span style={css(STIL.reglerLabelFest)}>{ef.label}</span>
                  <span style={css(STIL.mittel11Umbruchfrei)}>{ef.val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* FEST: SEITE-Schieber, Rad, ◀ ▶, SET, Regler */}
      <div data-zone="bedien" style={EBENE}>
        <div style={{ ...css(STIL.seiteFeld), ...lage(G.flaechen.seite) }}>
          {/* Lauf 10 (B25): Motorfader — der Griff (Bild) gleitet von Stellung zu Stellung */}
          <Bedienstueck
            art="schieber-senkrecht"
            min={0}
            max={5}
            value={v.pageThumb}
            onChange={v.onPageSlide}
            onHalten={v.onSeiteHalten}
            aria-label="PAGE slider: Tone, Note, Timing, Lock, Track, Mode"
            style={css(STIL.seiteEingabe)}
          />
        </div>
        <div style={DURCH}>
          <div style={DURCH}>
            <button aria-label="Back" {...mitDruck('zurueck', { onPointerDown: taste(v.prev) })} style={{ ...css(STIL.pfeilTaste), ...lage(G.tasten.zurueck.teil) }}></button>
            <div style={{ ...css(STIL.radMulde), ...lage(G.flaechen.rad) }}>
              <Bedienstueck
                art="rad"
                className="gbx3-wheel-input"
                min={0}
                max={v.wheelMax ?? 0}
                value={v.wheelVal ?? 0}
                onChange={v.onWheel}
                onWisch={wischen}
                aria-label="Wheel: scroll steps or sounds"
              />
            </div>
            <button aria-label="Forward" {...mitDruck('vor', { onPointerDown: taste(v.next) })} style={{ ...css(STIL.pfeilTaste), ...lage(G.tasten.vor.teil) }}></button>
            <button aria-label="Set or load (Shift: undo)" {...mitDruck('set', { onPointerDown: taste(() => { v.toggle(); v.setHalten(); }), onPointerUp: v.setLos, onPointerLeave: v.setLos, onPointerCancel: v.setLos /* F23 */ })} style={{ ...css(STIL.setTasteFest), ...lage(G.tasten.set.teil) }}></button>
          </div>
          <div style={DURCH}>
            <div style={DURCH}>
              {v.encs.map((enc, i) => (
                <div key={i} style={{ ...css(STIL.reglerFeld), ...lage(G.flaechen.regler[i]) }}>
                  <Bedienstueck
                    art="regler"
                    className="gbx3-wheel-input"
                    min={enc.min}
                    max={enc.max}
                    value={enc.v}
                    onChange={enc.change}
                    onRaste={enc.raste}
                    aria-label={enc.aria}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* FEST: Tastenfeld (Lauf 9, Willi, Variante A): SHIFT links, daneben 2 × 4 Funktionstasten; Namen im Bild */}
      <div data-zone="tasten" style={EBENE}>
        <button
          aria-label={v.fkShift.aria}
          // Lauf 13 (B8): SHIFT ist ein Hebel — er klingt, wenn er umlegt (beim Loslassen, `props.hebel`), nicht beim Drücken.
          onPointerDown={v.fkShift.down}
          onPointerUp={v.fkShift.up}
          onPointerLeave={v.fkShift.leave}
          onPointerCancel={v.fkShift.leave} // Gegenprüfung Lauf 14, Befund 6: Systemabbruch = Hinausgleiten
          style={{ ...css(STIL.shiftTasteFest), ...lage(G.shift.teil) }}
        ></button>
        <div style={DURCH}>
          {[v.fkTop, v.fkBottom].map((reihe, r) => (
            <div key={r} style={DURCH}>
              {reihe.map((fk) => (
                <button
                  key={fk.label}
                  aria-label={fk.aria}
                  {...mitDruck(fkId(fk), { onPointerDown: taste(fk.down), onPointerUp: fk.up, onPointerLeave: fk.leave, onPointerCancel: fk.leave })}
                  style={{ ...css(STIL.funktionsTaste), ...lage(G.tasten[fkId(fk)].teil) }}
                ></button>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* F12: Rahmen um die Bedienteile, die der Rundgang verlangt; bei Schiebern dazu die Stellung, in die er soll. */}
      <div data-zone="tour-ziele" style={EBENE} aria-hidden="true">
        {v.tourZiele.flatMap((z, i) => tourRechtecke(G, z).map((r, k) => (
          <div key={i + '-' + k} data-ziel={z.taste ?? z.teil} className="tour-ziel" style={{ ...css(STIL.tourRahmen), ...lage(r), pointerEvents: 'none' /* der Rahmen fängt keine Berührung ab */ }}></div>
        )))}
        {/* Ohne Rahmen, aber im Schatten hell: was in diesem Schritt noch wirkt (z. B. der Regler, wenn schon NEXT umrandet ist). */}
        {v.tourHell.flatMap((z, i) => tourRechtecke(G, z).slice(0, 1).map((r) => (
          <div key={'hell-' + i} data-hell={z.taste ?? z.teil} className="tour-hell" style={{ ...css(STIL.tourRahmen), ...lage(r), pointerEvents: 'none' }}></div>
        )))}
      </div>
      <div data-zone="pads" style={EBENE}>
        {v.pads.map((pad, i) => {
          const groesse = schriften[i];
          const druck = !!pad.gedrueckt || gedrueckt('pad' + i);
          return (
            <Fragment key={i}>
              <button
                data-zone="pad"
                {...mitDruck('pad' + i, {
                  onPointerDown: (e) => {
                    haptik.pad(!!pad.ton); // Lauf 13 (B10): ein Pad, das einen Ton spielt, klickt nicht
                    gehalten.current.set(e.pointerId, { i, up: pad.up });
                    pad.down();
                  },
                  onPointerUp: (e) => padLos(e, i),
                  onPointerLeave: (e) => padLos(e, i),
                  onPointerCancel: (e) => padLos(e, i),
                })}
                // F12: Das Pad, das der Rundgang verlangt, blinkt mit seinem Rahmen.
                className={pad.tour ? 'tour-ziel' : pad.hell ? 'tour-hell' : undefined}
                // Lauf 14 (A2, C11): Schrift eingraviert je Pad-Farbe, Rahmen (Auswahl 3 px) live; gedrückt sinkt beides mit.
                style={{
                  ...css(STIL.padFest, { pad }),
                  ...lage(G.pad.positionen[i]),
                  ...css(pad.rahmen ? STIL.padRahmen : STIL.padOhneRahmen),
                  transform: druck ? `scale(${G.pad.gedruecktSkalierung})` : undefined,
                }}
              >
                <span style={css(pad.led === 2 ? STIL.padLedHell : pad.led ? STIL.padLed : STIL.padLedAus)}></span>
                <span style={{ ...css(STIL.padTagFest), ...css(GRAVUR[pad.bg as keyof typeof GRAVUR]), ...(pad.leer ? css(STIL.gravurLeer) : {}) }}>{pad.tag}</span>
                <span style={{ ...css(STIL.padHauptFest, { pad: { ...pad, size: groesse } }), ...css(GRAVUR[pad.bg as keyof typeof GRAVUR]), ...(pad.leer ? css(STIL.gravurLeer) : {}) }}>
                  {pad.main}
                  <span style={css(STIL.padSub)}>{pad.sub}</span>
                </span>
              </button>
            </Fragment>
          );
        })}
      </div>
      {v.tour?.dunkel && <TourSchatten zeile={v.tourZiele.some((z) => z.teil === 'rad' || z.teil === 'set')} />}
    </div>
  );
}
