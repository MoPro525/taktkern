// Gerätefront aus Blender (Lauf 14, B32, Funktionskarte Lauf 14 Regeln 1–11): Gehäuse, Regler, Master, Rad, Schieber,
// SHIFT, alle Tasten und Pads als gerenderte Bilder an ihren Rechtecken in der Front des Layouts (`geraet-<layout>.json`,
// breite Layouts 2026-10-28), darüber
// die Leuchten (LEDs, REC, PLAY). Die Bedienung liegt unverändert als durchsichtige Flächen darüber (`Maschine.tsx`);
// Displayinhalt, Pad-Schrift und Pad-Rahmen bleiben HTML.
import { FUNKTIONSTASTE, masterBild, reglerBild, useGeraet, type Geraet, type PadFarbe } from './geraet';
import { STIL, css } from './design';
import type { Maschine as Logik } from './logik/maschine';

type V = ReturnType<Logik['renderVals']>;
type Taste = V['fkShift'];

const mod = (a: number, b: number) => ((a % b) + b) % b;

/** Leuchtendes PLAY-Dreieck an der Stelle des eingravierten Symbols. */
function dreieck(G: Geraet) {
  const r = G.tasten.play.teil, [x, y, w, h] = G.playSymbol;
  return `M${r[0] + x} ${r[1] + y} L${r[0] + x + w} ${r[1] + y + h / 2} L${r[0] + x} ${r[1] + y + h} Z`;
}

/** Bild an seinem Rechteck; `dx`/`dy` verschieben (Schieber, Pads), `gleiten` = Motorfader. */
function Bild({ teil, src, rect, dx = 0, dy = 0, gleiten }: { teil: string; src: string; rect: number[]; dx?: number; dy?: number; gleiten?: boolean }) {
  return (
    <img
      data-teil={teil}
      src={src}
      alt=""
      draggable={false}
      style={{
        ...css(STIL.bild),
        left: rect[0], top: rect[1], width: rect[2], height: rect[3],
        transform: dx || dy ? `translate(${dx}px, ${dy}px)` : undefined,
        transition: gleiten ? 'transform 40ms linear' : undefined,
      }}
    />
  );
}

/** Gedrückt: 5 % kleiner um die Mitte der Kappe (`teil`), wie im Bild „gedrückt“ — LEDs und Symbole sinken mit. */
const druckForm = (teil: number[], s: number) =>
  `translate(${teil[0] + teil[2] / 2}px, ${teil[1] + teil[3] / 2}px) scale(${s}) translate(${-(teil[0] + teil[2] / 2)}px, ${-(teil[1] + teil[3] / 2)}px)`;

/** Leuchte über einer Linse: Stufe 1 an, 2 hell (TASTEN-LICHT), rot für REC. */
function Leuchte({ taste, x, y, stufe, rot, form, flaeche }: { taste: string; x: number; y: number; stufe: number; rot?: boolean; form?: string; flaeche: { width: number; height: number } }) {
  if (!stufe) return null;
  const stil = rot ? STIL.ledRot : stufe === 2 ? STIL.ledHell : STIL.ledAn;
  return (
    <span data-zone="led" data-taste={taste} data-stufe={stufe} style={{ ...css(STIL.ledOrt), ...flaeche, transform: form, transformOrigin: '0 0' }}>
      <span style={{ ...css(stil), left: x, top: y }} />
    </span>
  );
}

export function Front({ v, gedrueckt, rad }: { v: V; gedrueckt: (id: string) => boolean; rad: number }) {
  const G = useGeraet();
  const taste = (id: string, druck: boolean) => {
    const t = G.tasten[id];
    return <Bild key={id} teil={id} src={t.zustaende[druck ? 'gedrueckt' : 'oben']} rect={t.rect} />;
  };
  const fk = [...v.fkTop, ...v.fkBottom];
  const fkDruck = (k: Taste) => !!k.gedrueckt || gedrueckt(FUNKTIONSTASTE[k.label]);
  const s = (id: string) => G.tasten[id].gedruecktSkalierung;
  const playDruck = gedrueckt('play');
  const ansicht = G.ansicht.stopps[v.viewThumb] - G.ansicht.stopps[0];
  const seite = G.seite.stopps[v.pageThumb] - G.seite.stopps[0];
  const flaeche = { width: G.breite, height: G.hoehe };
  return (
    <div data-zone="front" style={{ ...css(STIL.front), ...flaeche }} aria-hidden="true">
      <Bild teil="gehaeuse" src={G.gehaeuse.datei} rect={G.gehaeuse.rect} />
      {/* B6: Endlos-Regler aus der Fingerraste (15° je Bild), Master aus dem Wert (Bild = round(Wert × 0,54)). */}
      {v.encs.map((enc, i) => (
        <Bild key={'r' + i} teil={'regler-' + (i + 1)} src={G.regler[i].bilder[reglerBild(enc.rot)]} rect={G.regler[i].rect} />
      ))}
      <Bild teil="master" src={G.master.bilder[masterBild(v.masterV)]} rect={G.master.rect} />
      {/* B7: Die Lauffläche folgt dem Finger, ein Bild je 1/8 Rille. */}
      <Bild teil="auswahlrad" src={G.rad.bilder[mod(rad, G.rad.bilder.length)]} rect={G.rad.rect} />
      {/* B8: Griffe an ihrer Stellung, entlang ihrer Achse (hochkant ANSICHT waagerecht, breit beide senkrecht); SEITE
          gleitet als Motorfader. */}
      <Bild teil="fader-ansicht" src={G.ansicht.datei} rect={G.ansicht.rect} {...(G.ansicht.achse === 'x' ? { dx: ansicht } : { dy: ansicht })} />
      <Bild teil="fader-seite" src={G.seite.datei} rect={G.seite.rect} {...(G.seite.achse === 'x' ? { dx: seite } : { dy: seite })} gleiten />
      {/* B9, H1: SHIFT rastet ein — aus = Hebel oben, an = Hebel unten, bis erneutes SHIFT ausschaltet. */}
      <Bild teil="shift" src={G.shift.zustaende[v.shiftAn ? 'an' : 'aus']} rect={G.shift.rect} />
      {/* B5: Tasten sofort gedrückt, solange ein Finger liegt (oder die Logik sie hält). */}
      {taste('play', playDruck)}
      {taste('rec', gedrueckt('rec'))}
      {taste('zurueck', gedrueckt('zurueck'))}
      {taste('vor', gedrueckt('vor'))}
      {taste('set', gedrueckt('set'))}
      {fk.map((k) => taste(FUNKTIONSTASTE[k.label], fkDruck(k)))}
      {/* A2, C11: Pads in vier Farben, alle 16 Plätze teilen einen Bildsatz. */}
      {v.pads.map((pad, i) => {
        const p0 = G.pad.positionen[0], p = G.pad.positionen[i];
        const farbe = pad.bg as PadFarbe;
        return (
          <Bild
            key={'p' + i}
            teil={'pad-' + (i + 1)}
            src={G.pad.zustaende[farbe][pad.gedrueckt || gedrueckt('pad' + i) ? 'gedrueckt' : 'oben']}
            rect={G.pad.rect}
            dx={p[0] - p0[0]}
            dy={p[1] - p0[1]}
          />
        );
      })}
      {/* C10: Leuchten über den Linsen, die im Bild aus sind. */}
      {fk.map((k) => {
        const id = FUNKTIONSTASTE[k.label], t = G.tasten[id];
        return <Leuchte key={'l' + id} taste={id} x={G.leds[id][0]} y={G.leds[id][1]} stufe={k.led} flaeche={flaeche} form={fkDruck(k) ? druckForm(t.teil, s(id)) : undefined} />;
      })}
      <Leuchte taste="rec" x={G.recLed[0]} y={G.recLed[1]} stufe={v.rec ? 1 : 0} rot flaeche={flaeche} form={gedrueckt('rec') ? druckForm(G.tasten.rec.teil, s('rec')) : undefined} />
      {/* PLAY läuft: das eingravierte Dreieck leuchtet (v10: Dreieck orange). */}
      {v.spielt && (
        <svg data-zone="play-licht" width={G.breite} height={G.hoehe} style={{ ...css(STIL.bild), left: 0, top: 0, transform: playDruck ? druckForm(G.tasten.play.teil, s('play')) : undefined, transformOrigin: '0 0' }}>
          <path d={dreieck(G)} style={css(STIL.playLeuchte)} />
        </svg>
      )}
    </div>
  );
}
