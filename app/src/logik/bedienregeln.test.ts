// Grundregeln der Bedienung (Funktionskarte, Regeln 1–6): jede Taste mit und ohne SHIFT aus jeder Ansicht × jeder
// Pad-Funktion × PLAY/REC × Spurart, dazu Pads, Rad, SET, beide Schieber und der Transport. Rund 12 000 Durchläufe.
// Bis 2026-11-20 lief diese Prüfung als `scripts/mockup-check.js` zugleich gegen das eingefrorene Mockup v10, mit einem
// Schalter je Abweichung der App. Die App ist die Referenz; das Mockup-Ziel und die Schalter sind gestrichen (Willi
// 2026-11-20), die Regeln stehen hier in den Werten der App (LED-Stufe, `gedrueckt`, SHIFT-Hebel).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Maschine } from './maschine';

type V = ReturnType<Maschine['renderVals']>;
interface Taste { label: string; slash?: string; shiftLabel?: string; led: number; gedrueckt: boolean; down: () => void; up: () => void }
interface Zustand { view: string; padMode: string; shift: boolean; playing: boolean; rec: boolean; sel: number; overlay: string | null; pressed?: string; page: string; masterSeite?: unknown }

/** Taste → [Funktion ohne SHIFT, Funktion mit SHIFT]. SHIFT + CHORD ist KEY (F15, Willi 2026-11-27). */
const EBENEN: Record<string, [string, string | null]> = {
  PLAY: ['spiel', 'spuren'], CHORD: ['akkord', 'tonart'], EDIT: ['bearbeiten', 'teil'], MUTE: ['stumm', 'solo'],
  KIT: ['kit', 'sample'], FX: ['spurfx', 'fx'], SOUND: ['sound', 'formen'], MIX: ['mix', 'master'],
};
const TASTE_VON: Record<string, string> = {};
for (const [k, [ohne, mit]] of Object.entries(EBENEN)) { TASTE_VON[ohne] = k; if (mit) TASTE_VON[mit] = k; }
const gegenstueck = (funktion: string, shift: boolean) => EBENEN[TASTE_VON[funktion]][shift ? 1 : 0] ?? funktion;
const ANSICHTEN = ['spur', 'alle', 'song', 'projekt', 'setup'];
/** Funktionen, deren Liste über dem Display liegt, bis ANSICHT sie ausblendet. */
const LISTEN = ['sound', 'sample', 'spurfx', 'master'];
const FUNKTIONEN = Object.keys(TASTE_VON);
const TASTEN = Object.keys(EBENEN);

const z = (c: Maschine) => c.state as unknown as Zustand;
const tasten = (v: V): Taste[] => [v.fkShift, ...v.fkTop, ...v.fkBottom];
function frisch(view: string, padMode: string, shift: boolean, playing: boolean, rec: boolean, sel: number) {
  const c = new Maschine({});
  Object.assign(c.state, { view, padMode, shift, playing, rec, sel, ovHide: false, overlay: null });
  return c;
}
function druecken(c: Maschine, name: string): V {
  tasten(c.renderVals()).find((k) => k.label === name)!.down();
  tasten(c.renderVals()).find((k) => k.label === name)!.up();
  return c.renderVals();
}

describe('Grundregeln der Bedienung über alle Zustände', () => {
  // Die Logik plant Zeitgeber (Motorfader, Vorhören, Meldungen); hier laufen sie nie ab, wie im früheren Prüfskript.
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('genau eine Funktionstaste leuchtet, SHIFT schaltet nur die Ebene, nichts stürzt ab oder bleibt hängen', () => {
    const verstoesse: string[] = [];
    let pruefungen = 0;
    const beschriftung: Record<string, string> = {}; // Regel 6: feste Bauteile ändern ihre Beschriftung nie

    function regeln(c: Maschine, v: V, ort: string) {
      pruefungen++;
      const st = z(c);
      const an = tasten(v).filter((k) => (k.label === 'SHIFT' ? v.shiftAn : k.led)).map((k) => k.label);
      const sagen = (m: string) => verstoesse.push(`${ort} → ${m} | LEDs=${an.join(',')} mode=${st.padMode} shift=${st.shift}`);
      const funktion = an.filter((l) => l !== 'SHIFT');
      // In der Namenseingabe leuchtet keine Funktionstaste (die Pads sind LEER, LÖSCHEN, FERTIG).
      if (st.overlay === 'name') { if (funktion.length) sagen('Namenseingabe: keine Funktionstaste darf leuchten'); }
      else if (funktion.length !== 1) sagen('genau eine Funktionstaste muss leuchten');
      else if (funktion[0] !== TASTE_VON[st.padMode]) sagen('leuchtende Taste passt nicht zur Pad-Funktion');
      if (an.includes('SHIFT') !== !!st.shift) sagen('SHIFT-Hebel passt nicht zum SHIFT-Zustand');
      if (![8, 16].includes(v.pads.length)) sagen('Pad-Anzahl ' + v.pads.length);
      const bilder = (['showSeq', 'showAll', 'showSong', 'showList', 'showName', 'showWelle', 'showMix'] as const).filter((k) => v[k]);
      const zurAnsicht: Record<string, string> = { spur: 'showSeq', alle: 'showAll', song: 'showSong' };
      if (bilder.length !== 1) sagen('genau eine Display-Ansicht erwartet: ' + bilder.join(','));
      else if (
        !['showList', 'showName'].includes(bilder[0]) && bilder[0] !== zurAnsicht[st.view]
        // In TRACK zeigt SHAPE das Bild seines Abschnitts, MIX die Pegel, MASTER mit offenem REVERB/ECHO dessen Bild.
        && !(bilder[0] === 'showWelle' && st.view === 'spur' && st.padMode === 'formen')
        && !(bilder[0] === 'showMix' && st.view === 'spur' && st.padMode === 'mix')
        && !(bilder[0] === 'showWelle' && st.view === 'spur' && st.padMode === 'master' && st.masterSeite)
      ) sagen('Display passt nicht zur Ansicht');
      if (!v.pageName || v.encs.length !== 4) sagen('Reglerzeile unvollständig');
      if (!v.trackLabel || !v.klangLabel || v.ctxLeft === undefined) sagen('Titel- oder Kontextzeile fehlt');
      if (/RAD =|SET =|PAD =|WHEEL =/.test(String(v.ctxLeft) + String(v.ctxRight))) sagen('Bedienhinweis im Display (gehört in HELP)');
      for (const k of tasten(v)) {
        const sig = k.label + (k.slash ?? '') + (k.shiftLabel ?? '');
        beschriftung[k.label] ??= sig;
        if (beschriftung[k.label] !== sig) sagen('Beschriftung von ' + k.label + ' ändert sich');
        if (k.gedrueckt && st.pressed !== k.label) sagen(k.label + ' bleibt eingedrückt');
      }
    }

    for (const view of ANSICHTEN) for (const mode of FUNKTIONEN) for (const playing of [false, true]) for (const rec of [false, true]) for (const sel of [0, 8]) {
      const ort = `[${view}/${mode}/${playing ? 'läuft' : 'steht'}${rec ? '/REC' : ''}/Spur ${sel + 1}]`;
      const c0 = frisch(view, mode, false, playing, rec, sel);
      regeln(c0, c0.renderVals(), ort + ' Ausgangslage');
      // SHIFT schaltet die Ebene: Die aktive Funktion springt sofort aufs Gegenstück derselben Taste.
      const ebene = EBENEN[TASTE_VON[mode]];
      const mitShift = mode === ebene[1] && mode !== ebene[0];
      const cs = frisch(view, mode, mitShift, playing, rec, sel);
      regeln(cs, druecken(cs, 'SHIFT'), ort + ' SHIFT umschalten');
      if (z(cs).shift === mitShift) verstoesse.push(ort + ' SHIFT schaltet nicht um');
      if (z(cs).padMode !== gegenstueck(mode, !mitShift)) verstoesse.push(`${ort} SHIFT springt nicht aufs Gegenstück (${z(cs).padMode} statt ${gegenstueck(mode, !mitShift)})`);
      regeln(cs, druecken(cs, 'SHIFT'), ort + ' SHIFT zurück');
      if (z(cs).shift !== mitShift) verstoesse.push(ort + ' zweites SHIFT schaltet nicht zurück');

      for (const k of TASTEN) {
        let c = frisch(view, mode, false, playing, rec, sel);
        regeln(c, druecken(c, k), `${ort} ${k}`);
        if (z(c).padMode !== EBENEN[k][0]) verstoesse.push(`${ort} ${k} → ${z(c).padMode}, erwartet ${EBENEN[k][0]}`);
        c = frisch(view, mode, true, playing, rec, sel);
        regeln(c, druecken(c, k), `${ort} SHIFT+${k}`);
        if (!z(c).shift) verstoesse.push(`${ort} SHIFT+${k} schaltet SHIFT aus (darf nur SHIFT)`);
        if (EBENEN[k][1] && z(c).padMode !== EBENEN[k][1]) verstoesse.push(`${ort} SHIFT+${k} soll ${EBENEN[k][1]} sein, ist ${z(c).padMode}`);
      }

      // Pads, Rad, SET, SEITE — mit und ohne SHIFT; nichts darf SHIFT ausschalten oder abstürzen.
      for (const sh of [false, true]) {
        const c = frisch(view, mode, sh, playing, rec, sel);
        try {
          const n = c.renderVals().pads.length;
          for (let i = 0; i < n; i++) { c.renderVals().pads[i].down(); c.renderVals().pads[i]?.up(); }
          c.renderVals().next(); c.renderVals().prev();
          c.renderVals().onPageSlide({ target: { value: '3' } }); c.renderVals().onPageSlide({ target: { value: '5' } });
          c.renderVals().toggle();
          regeln(c, c.renderVals(), ort + (sh ? ' SHIFT+' : ' ') + 'Pads/Rad/Schieber/SET');
          // Bewusste Ausnahme (Lauf 9, Willi): In TRACK wählt ein Pad die Spur und springt nach PLAY, SHIFT geht aus.
          if (sh && !z(c).shift && mode !== 'spuren') verstoesse.push(ort + ' Pads/Rad/SET schalten SHIFT aus');
        } catch (e) { verstoesse.push(`${ort} Absturz: ${(e as Error).message}`); }
      }

      // VIEW-Schieber: Jede Stellung setzt die Ansicht und blendet Listen aus.
      ANSICHTEN.forEach((w, wi) => {
        const c = frisch(view, mode, false, playing, rec, sel);
        c.renderVals().onViewSlide({ target: { value: String(wi) } });
        const v = c.renderVals();
        regeln(c, v, `${ort} Schieber ${w}`);
        const zeigt = w === 'projekt' ? v.showList && String(v.ctxLeft).startsWith('PROJECT')
          : w === 'setup' ? v.showList && String(v.ctxLeft).startsWith('SETUP')
          : v.showSeq || v.showAll || v.showSong || v.showWelle || v.showMix;
        if (z(c).view !== w || !zeigt) verstoesse.push(`${ort} VIEW-Schieber ${w} zeigt die Ansicht nicht`);
      });

      // Spurwahl in ALL: Das Rad wandert durch die Spuren, SET öffnet die Spur.
      if (view === 'alle' && !LISTEN.includes(mode)) {
        const c = frisch(view, mode, false, playing, rec, sel);
        c.renderVals().next();
        if (z(c).sel !== Math.min(15, sel + 1)) verstoesse.push(ort + ' Rad in ALL wählt nicht die nächste Spur');
        c.renderVals().toggle();
        if (z(c).view !== 'spur') verstoesse.push(ort + ' SET in ALL öffnet die Spur nicht');
      }

      // Transport: PLAY schaltet um (auch mit SHIFT, Lauf 8, B2), REC schaltet um; SHIFT bleibt an.
      for (const [name, sh] of [['PLAY', false], ['PLAY', true], ['REC', false], ['REC', true]] as const) {
        const c = frisch(view, mode, sh, playing, rec, sel);
        try {
          if (name === 'PLAY') c.renderVals().togglePlay(); else c.renderVals().recTaste();
          regeln(c, c.renderVals(), `${ort} ${sh ? 'SHIFT+' : ''}${name}`);
          if (sh && !z(c).shift) verstoesse.push(`${ort} SHIFT+${name} schaltet SHIFT aus`);
          if (name === 'PLAY' && z(c).playing === playing) verstoesse.push(`${ort}${sh ? ' SHIFT+' : ' '}PLAY schaltet nicht um`);
          if (name === 'REC' && !sh && z(c).rec === rec) verstoesse.push(ort + ' REC schaltet nicht um');
        } catch (e) { verstoesse.push(`${ort} ${name} Absturz: ${(e as Error).message}`); }
      }
    }

    const arten = [...new Set(verstoesse.map((p) => p.replace(/\[[^\]]*\]/, '[…]').replace(/ \| LEDs=.*$/, '')))];
    expect(arten.slice(0, 40)).toEqual([]);
    expect(pruefungen).toBeGreaterThan(10_000);
  }, 120_000); // lokal rund 4 s, auf dem GitHub-Rechner 12 s
});
