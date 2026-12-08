// Nachweisbilder (Lauf 7): Die App ist die Referenz (Mockup v11 entfällt, Willi 2026-10-12). Jeder Eintrag stellt
// einen Zustand über die Bedienlogik her und fotografiert ihn nach `nachweisOrdner('nachweis')`/<name>.png
// (`hilfe.ts`). Beurteilt werden die Bilder im visuellen Gate, nicht maschinell.
// Einzelne Bilder: `NUR=teil-pads npx playwright test e2e/nachweis.spec.ts`.
import { type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { test, nachweisOrdner } from './hilfe';

const ZIEL = nachweisOrdner('nachweis');

type Schritt = (p: Page) => Promise<void>;
const zustand = (o: Record<string, unknown>): Schritt => async (p) => {
  await p.evaluate((x) => (globalThis as any).__groovebox.setState(x), o);
};
const logik = (f: string): Schritt => async (p) => {
  await p.evaluate((code) => new Function('l', code)((globalThis as any).__groovebox), f);
};

// Lauf 10, T4: Klänge, die Name und Art der Spuren 6, 12 und 14 ändern.
const FOLGT = "var S = globalThis.__groovebox_sounds, O = globalThis.__groovebox_ordner; var kick = O.DRUMS[0].eintraege.find(function (e) { return !e.kopf; }).name; l.updTrack(5, function (t) { t.sound = S.BASS[0]; }); l.updTrack(11, function (t) { t.sound = kick; }); l.updTrack(13, function (t) { t.sound = S.KEYS[0]; });";

// Lauf 13: Wellenform für FORMEN-Bilder ohne Motor (abklingender Klang mit Anschlag), 48 Punkte, 2,4 s.
const WELLE = "l.props.welle = function () { return { punkte: Array.from({ length: 48 }, function (_, i) { return Math.min(1, i / 3 + 0.2) * Math.exp(-i / 30) * (0.75 + 0.25 * Math.sin(i * 1.7)); }), sekunden: 2.4 }; };";

// Lauf 14 (T7, visuelles Gate): Finger auf Bedienstücke legen (pointerdown ohne Loslassen), damit das Druckbild im Foto steht.
const druecken = (...ziele: [string, number][]): Schritt => async (p) => {
  await p.evaluate((zs) => zs.forEach(([sel, n], k) => document.querySelectorAll(sel)[n].dispatchEvent(new PointerEvent('pointerdown', { pointerId: 50 + k, bubbles: true }))), ziele);
};
// Lauf 16: Vocals-Spur 6 mit Takes und einer nachgebildeten Wellenform (Silben mit Pausen, 9,5 s).
const VOCALS_TAKES = "l._spitzen = { 't-c': { sekunden: 9.5, spitzen: Array.from({ length: 256 }, function (_, i) { var silbe = Math.sin(i * 0.9) * Math.sin(i * 0.23); return i % 23 < 4 ? 0.02 : Math.min(1, 0.15 + Math.abs(silbe) * 0.8); }) } }; l.updTrack(5, function (t) { t.sound = 'vocals'; t.len = 128; }); var te = l.state.teile.slice(); te[0] = Object.assign({}, te[0], { takes: { 5: { ids: ['t-a', null, 't-c', 't-d', null, null, null, null], aktiv: 2 } } }); l.setState({ teile: te, sel: 5, view: 'spur', padMode: 'spiel', bpm: 92 });";
// Lauf 17: auf der Vocals-Spur KORRIGIEREN (70 %) und HARMONIE an, die Pads mit den drei Stimm-Effekten.
const STIMM_FX = "l.props.spurFx = function () { return ['Vorne', 'Entzischen', 'Telefon', 'Radio', 'Doppler', 'Echo-Wurf', 'Hall', 'Korrigieren', 'Harmonie', 'Vocoder']; }; l.updTrack(5, function (t) { t.chain = ['Korrigieren', 'Harmonie']; t.chainMenge = [70, 100]; });";
const HILFE_OFFEN = "l.setState({ view: 'setup', setupSel: 8 }); l.renderVals().toggle();";

const BILDER: { name: string; schritte: Schritt[] }[] = [
  // Lauf 17 (B46, Regeln 15, 16): SPUR-FX einer Vocals-Spur mit den drei Stimm-Effekten (KORRIGIEREN und HARMONIE an);
  // KORRIGIEREN mit dem Finger gehalten (echter pointerdown, 0,6 s) → TEMPO · MENGE; VOCODER-Seite mit TÖNE VON.
  { name: 'stimm-pads', schritte: [logik(VOCALS_TAKES + STIMM_FX + "l.setState({ padMode: 'spurfx', page: 'modus' });")] },
  { name: 'stimm-korrigieren-gehalten', schritte: [logik(VOCALS_TAKES + STIMM_FX + "l.setState({ padMode: 'spurfx', page: 'modus' });"), druecken(['[data-zone="pad"]', 7]), async (p) => { await p.waitForTimeout(600); }] },
  { name: 'stimm-vocoder', schritte: [logik(VOCALS_TAKES + STIMM_FX + "l.setState({ padMode: 'spurfx', page: 'modus', fxSeite: { spur: 5, name: 'Vocoder' } });")] },
  // Lauf 16 (B34, Regeln 1, 13): SOUND › SAMPLE mit dem Pad VOCALS (Spur 6 gerade zur Vocals-Spur gemacht); FORMEN darauf.
  { name: 'vocals-pad', schritte: [zustand({ sel: 5, padMode: 'sound', shift: false, cat: 7, ovHide: false }), logik("l.renderVals().pads.find(function (p) { return p.main === 'VOCALS'; }).down();")] },
  { name: 'vocals-formen', schritte: [logik("l.setState({ sel: 5 }); l.updTrack(5, function (t) { t.sound = 'vocals'; t.len = 128; }); l.setState({ padMode: 'formen', shift: true, page: 'modus' });")] },
  // Lauf 16 (B34, Regeln 8–10): SPIEL auf einer Vocals-Spur — Takes 1, 3, 4 (3 spielt), Wellenform des aktiven Takes im
  // Raster (9,5 s gesprochene Silben, im Browser nachgebildet — ohne Motor gibt es keine), Abspielstelle in Takt 3.
  { name: 'vocals-takes', schritte: [logik(VOCALS_TAKES + "l.setState({ playing: true, g: 37, steps: Array(16).fill(37) });")] },
  // Lauf 16 (B34, Regel 12): SPUR-FX auf einer Vocals-Spur — eigene Presets, VORNE und ENTZISCHEN aktiv.
  { name: 'vocals-spurfx', schritte: [logik(VOCALS_TAKES + "l.updTrack(5, function (t) { t.chain = ['Vorne', 'Entzischen']; t.chainMenge = [100, 70]; }); l.setState({ padMode: 'spurfx', page: 'modus' });")] },
  { name: 'vocals-loeschen-frage', schritte: [logik(VOCALS_TAKES + "l.renderVals().pads[8].down();")] },
  // Lauf 16 (B45, M2): Mini-Noten im Raster — Spur 10 mit 1 ST, 1/2, 1/4, 1/8 ST und 2 ST; Cursor auf 1/4 ST, Seite NOTE.
  { name: 'mini-noten', schritte: [logik("l.setState({ sel: 9, cursor: 4, view: 'spur' }); l.updTrack(9, function (t) { t.notes = Array(128).fill(null); }); [[0, 1, 0], [2, 1, 2], [4, 1, 4], [6, 1, 8], [8, 2, 0], [12, 1, 8], [13, 1, 8], [14, 1, 8], [15, 1, 8]].forEach(function (x) { l.putNote(9, x[0], Object.assign({ toene: [60 + x[0] % 5], len: x[1] }, x[2] ? { bruch: x[2] } : {})); }); l.renderVals().onPageSlide({ target: { value: '1' } });")] },
  // Hotfix B42 (H1): SHIFT aus = Hebel oben, an = Hebel unten (echter Tipp auf SHIFT, kein setState).
  { name: 'shift-aus', schritte: [] },
  { name: 'shift-an', schritte: [async (p) => { await p.getByRole('button', { name: /^SHIFT/ }).click(); }] },
  // Hotfix B44 (H3): Melodie-Note C3 auf Spur 10, LOCK › TONHÖHE zwei Rasten hoch = D3 (Regler, Raster, oben rechts).
  { name: 'tonhoehe-c-nach-d', schritte: [logik("l.setState({ sel: 9, cursor: 0, view: 'spur' }); l.putNote(9, 0, { toene: [48], len: 2, akk: null }); l.renderVals().onPageSlide({ target: { value: '3' } }); var e = l.renderVals().encs[3]; e.change({ target: { value: '50' } });")] },
  // Lauf 14, T7 · jede Ansicht im Blender-Aussehen
  { name: 'gate-spiel', schritte: [] },
  { name: 'gate-kit', schritte: [zustand({ padMode: 'kit' })] },
  { name: 'gate-sound', schritte: [zustand({ padMode: 'sound' })] },
  { name: 'gate-formen', schritte: [logik(WELLE + "l.setState({ padMode: 'formen', shift: true, sel: 8 });")] },
  { name: 'gate-fx', schritte: [zustand({ padMode: 'fx' })] },
  { name: 'gate-mix', schritte: [zustand({ padMode: 'mix' })] },
  { name: 'gate-master', schritte: [zustand({ padMode: 'master', shift: true, masterFx: [{ n: 'LOUDER', m: 80 }] })] },
  { name: 'gate-alle', schritte: [zustand({ view: 'alle', padMode: 'stumm', playing: true, g: 20 })] },
  { name: 'gate-song', schritte: [zustand({ view: 'song', padMode: 'teil', playing: true, queued: 1 })] },
  { name: 'gate-projekt', schritte: [zustand({ view: 'projekt' })] },
  { name: 'gate-setup', schritte: [zustand({ view: 'setup', page: 'modus' })] },
  { name: 'gate-hilfe', schritte: [logik(HILFE_OFFEN)] },
  // Lauf 14, T7 · Druckzustände: alle vier Pad-Farben, Tasten, SHIFT an, PLAY und REC an, Auswahlrahmen gedrückt
  { name: 'gate-druck-pads', schritte: [zustand({ padMode: 'teil', playing: true, queued: 1 }), druecken(['[data-zone="pad"]', 0], ['[data-zone="pad"]', 1], ['[data-zone="pad"]', 5])] },
  { name: 'gate-druck-pads-spiel', schritte: [druecken(['[data-zone="pad"]', 0], ['[data-zone="pad"]', 5], ['[data-zone="pad"]', 11])] },
  { name: 'gate-druck-dunkel', schritte: [zustand({ padMode: 'sound' }), druecken(['[data-zone="pad"]', 2], ['[data-zone="pad"]', 13])] },
  { name: 'gate-druck-tasten', schritte: [zustand({ playing: true, rec: true }), druecken(['[aria-label="Play / Stop"]', 0], ['[aria-label="Back"]', 0], ['[aria-label="Forward"]', 0], ['[aria-label^="Set"]', 0], ['[aria-label^="PLAY"]', 0], ['[aria-label^="FX"]', 0])] },
  { name: 'gate-druck-rec-shift', schritte: [zustand({ shift: true, rec: true }), druecken(['[aria-label="Record"]', 0], ['[aria-label^="MIX"]', 0])] },
  { name: 'gate-rahmen', schritte: [zustand({ padMode: 'stumm', sel: 2 })] },
  { name: 'gate-licht-hell', schritte: [zustand({ setup: [0, 0, 3, 2, 1, 1, 0, 0, 0, 0], padMode: 'spuren', playing: true, g: 4, steps: Array(16).fill(4) })] },
  // Lauf 13, T2 (D15–D16): 16 Pads in DRUMS — Reihe 1–2 Kit, Reihe 3–4 Spuren 9–16 (Schlag auf 14 spielbar, Rest dunkel);
  // SPIEL auf einer Kit-Spur mit über ein Kit-Pad gewählter Spur 14.
  { name: 'drums-16-pads', schritte: [logik("l.updTrack(13, function (t) { t.sound = globalThis.__groovebox_sounds.FX[0]; });"), zustand({ padMode: 'spiel', sel: 0 })] },
  // Lauf 13, T4 (A3): FORMEN · GRANULAR mit Körnern (Wellenform im Browser nachgebildet — ohne Motor gibt es keine).
  { name: 'formen-granular', schritte: [logik(WELLE + "l.updTrack(11, function (t) { t.form = Object.assign({}, t.form, { gpos: 35, ggroesse: 70, gdichte: 60, gstreu: 40 }); }); l.setState({ sel: 11, padMode: 'formen', shift: true, page: 'modus', formAb: 6 });")] },
  // Lauf 13, T5 (A4, A5): TONHÖHE (Kick, +19 Halbtöne, gebogen) und SCHLEIFE AN mit Überblende.
  { name: 'formen-tonhoehe', schritte: [logik("l.updTrack(0, function (t) { t.form = Object.assign({}, t.form, { pstart: 19, pzeit: 35, pkurve: 70 }); }); l.setState({ sel: 0, padMode: 'formen', shift: true, page: 'modus', formAb: 7 });")] },
  { name: 'formen-schleife', schritte: [logik(WELLE + "l.updTrack(11, function (t) { t.form = Object.assign({}, t.form, { sart: 1, sstart: 30, slaenge: 35, sblende: 60 }); }); l.setState({ sel: 11, padMode: 'formen', shift: true, page: 'modus', formAb: 8 });")] },
  // Lauf 13, T6 (A6): ZUFALL auf der Hi-Hat.
  { name: 'formen-zufall', schritte: [logik("l.updTrack(3, function (t) { t.form = Object.assign({}, t.form, { zton: 40, zlaut: 60, zstart: 30, zfilter: 70 }); }); l.setState({ sel: 3, padMode: 'formen', shift: true, page: 'modus', formAb: 9 });")] },
  // Lauf 13, T7 (B11): SETUP mit BEDIENGERÄUSCHE, Regler 1 = Stufe.
  { name: 'setup-bediengeraeusche', schritte: [zustand({ view: 'setup', page: 'modus', setupSel: 6 })] },
  { name: 'spiel-kit-16-pads', schritte: [logik("l.updTrack(13, function (t) { t.sound = globalThis.__groovebox_sounds.FX[0]; }); l.setState({ padMode: 'spiel', sel: 13, kitWahl: 13 });")] },
  // Lauf 9, T2 · Teile: TEIL-Pads (Teil 2 vorgemerkt), Ansicht SONG als Teil-Liste, Kopfzeile TEIL n/N → vorgemerkter.
  { name: 'teil-pads', schritte: [zustand({ padMode: 'teil', playing: true, queued: 1 })] },
  { name: 'song-teile', schritte: [zustand({ view: 'song', playing: true, g: 40, tSel: 1 })] },
  // T3 · BEARBEITEN (seit Willi 2026-10-25 ohne SHIFT): Teil-, Spur-, Takt-Aktionen, KETTE an, TEIL LÖSCHEN wartet auf das zweite Tippen.
  { name: 'bearbeiten-pads', schritte: [zustand({ padMode: 'bearbeiten', shift: false, kette: true, teilFrage: true })] },
  // Teile-Umbau (T4, Willi 2026-10-25): benannte Teile auf den TEIL-Pads, in der Kopfzeile und in SONG.
  { name: 'teil-namen', schritte: [logik("l.setState({ teile: l.state.teile.map(function (x, i) { return Object.assign({}, x, { name: ['STROPHE', 'REFRAIN'][i] }); }), padMode: 'teil', shift: true });")] },
  { name: 'song-teil-namen', schritte: [logik("l.setState({ teile: l.state.teile.map(function (x, i) { return Object.assign({}, x, { name: ['STROPHE', 'REFRAIN'][i] }); }), view: 'song', tSel: 1 });")] },
  // T4 · Gehäuse: Tastenfeld 2 × 4 + SHIFT (Variante A), SHIFT an in SPUR; SETUP mit HILFE und INFO.
  { name: 'tastenfeld', schritte: [zustand({ padMode: 'spiel' })] },
  { name: 'tastenfeld-spur-shift', schritte: [zustand({ padMode: 'spuren', shift: true, view: 'alle' })] },
  // Lauf 10, T1 · B17: Stellung SETUP, Schieber schmaler; Meldung nach FORMEN → SPEICHERN mit Ort.
  { name: 'setup', schritte: [zustand({ view: 'setup', page: 'modus', setupSel: 8 /* Lauf 13: HILFE eine Stelle weiter */ })] },
  // Lauf 15 (B33, Regel 3): AUFNEHMEN — BEREIT mit Mikro, Pegel unter der Schwelle; LÄUFT mit Zeit; Namenseingabe danach.
  { name: 'aufnahme-bereit', schritte: [zustand({ padMode: 'sound', cat: 7, ovHide: false, aufnahme: { phase: 'bereit', mikro: 'AIRPODS', pegel: -47, sek: 0 } })] },
  { name: 'aufnahme-laeuft', schritte: [zustand({ padMode: 'sound', cat: 7, ovHide: false, schwelle: -36, aufnahme: { phase: 'laeuft', mikro: 'IPHONE', pegel: -8, sek: 12.4 } })] },
  { name: 'sample-name', schritte: [zustand({ padMode: 'sound', cat: 7, samples: [{ id: 's-1', name: 'REC 01', art: 'melodie', grundton: 52, laenge: 2, zeit: 1 }], overlay: 'name', nameEd: { chars: 'REC 01     '.split(''), pos: 0, mode: 'sample', sample: 's-1' } })] },
  // Lauf 15 (B33, Regel 13): LÖSCHEN fragt nach und nennt, wo das Sample benutzt wird.
  { name: 'sample-loeschen-frage', schritte: [zustand({ padMode: 'sound', cat: 7, ordner: 0, sel2: 0, ovHide: false, samples: [{ id: 's-1', name: 'REC 01', art: 'melodie', grundton: 52, laenge: 2, zeit: 1 }], sampleLoesch: { id: 's-1', n: { p: 2, k: 1 } }, toast: { l: 'REC 01 · 2 PROJECTS · 1 KIT', v: 'PRESS SET AGAIN · DELETE?' } })] },
  // Lauf 15 (B33, Regel 1): Kategorie SAMPLE hell, unten AUFNEHMEN … VORHÖREN, Liste der eigenen Samples.
  { name: 'sound-sample', schritte: [zustand({ padMode: 'sound', cat: 7, ordner: 0, sel2: 1, ovHide: false, samples: [
    { id: 's-3', name: 'REC 03', art: 'melodie', grundton: 55, laenge: 2.1, zeit: 3 },
    { id: 's-2', name: 'BREAK 90', art: 'schlag', grundton: 60, laenge: 8, zeit: 2 },
    { id: 's-1', name: 'RESAMPLE 01', art: 'schlag', grundton: 60, laenge: 5.3, zeit: 1 },
  ] })] },
  {
    name: 'formen-gespeichert',
    schritte: [zustand({ padMode: 'formen', shift: true, page: 'modus' }), logik("l.renderVals().pads.find(function (p) { return p.main === 'SAVE'; }).down(); var A = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'; 'WUMMS'.split('').forEach(function (c, i) { if (i) l.renderVals().next(); l.renderVals().onWheel({ target: { value: String(A.indexOf(c)) } }); }); l.renderVals().pads.find(function (p) { return p.main === 'DONE'; }).down();")],
  },
  // Lauf 16: NOTE (Index 2) und VOCALS (18) dazu — die übrigen rücken nach.
  { name: 'hilfe', schritte: [zustand({ view: 'setup', overlay: 'hilfe', helpIdx: 8 })] },
  { name: 'hilfe-formen', schritte: [zustand({ view: 'setup', overlay: 'hilfe', helpIdx: 19 /* Lauf 12: PROJEKT davor, Lauf 15: SAMPLE, Lauf 16: NOTE, VOCALS; 1.2.0: STEP */ })] },
  { name: 'hilfe-sample', schritte: [zustand({ view: 'setup', overlay: 'hilfe', helpIdx: 17 /* Lauf 15 */ })] },
  { name: 'hilfe-projekt', schritte: [zustand({ view: 'setup', overlay: 'hilfe', helpIdx: 10 })] },
  { name: 'hilfe-master', schritte: [zustand({ view: 'setup', overlay: 'hilfe', helpIdx: 21 })] },
  { name: 'hilfe-step', schritte: [zustand({ view: 'setup', overlay: 'hilfe', helpIdx: 4 /* 1.2.0: STEP */ })] },
  // XMAS-Update 1.2.0 (F22): STEP auf der Kick, auf dem Bass (Ton gewählt) und auf einer zweitaktigen Spur im zweiten Takt.
  { name: 'step-kick', schritte: [zustand({ padMode: 'step', sel: 0, view: 'spur', cursor: 0, overlay: null })] },
  { name: 'step-bass', schritte: [zustand({ padMode: 'step', sel: 8, view: 'spur', cursor: 16, overlay: null, stepTon: { 8: 4 } })] },
  { name: 'step-takt2', schritte: [zustand({ padMode: 'step', sel: 2, view: 'spur', cursor: 21, overlay: null })] },
  // F21, F18: SOUND › SAMPLE mit Gruppen und einem langen Namen in der markierten Zeile.
  { name: 'sample-gruppen', schritte: [zustand({ padMode: 'sound', shift: false, cat: 7, ordner: 0, sel2: 1, ovHide: false, overlay: null, samples: [
    { id: 's-k2', name: 'KICK HARD', datei: 'KICK HARD FROM THE BASEMENT SESSION 2026 TAKE 03', art: 'schlag', grundton: 60, laenge: 0.5, zeit: 5, gruppe: 'MY KICKS' },
    { id: 's-k1', name: 'KICK SOFT', art: 'schlag', grundton: 60, laenge: 0.5, zeit: 4, gruppe: 'MY KICKS' },
    { id: 's-r', name: 'REC 01', art: 'melodie', grundton: 57, laenge: 2, zeit: 3, gruppe: 'RECORDINGS' },
    { id: 's-i', name: 'LOOP', art: 'schlag', grundton: 60, laenge: 3, zeit: 2, gruppe: 'IMPORTS' }] })] },
  { name: 'hilfe-note', schritte: [zustand({ view: 'setup', overlay: 'hilfe', helpIdx: 2 /* Lauf 16 */ })] },
  { name: 'hilfe-vocals', schritte: [zustand({ view: 'setup', overlay: 'hilfe', helpIdx: 18 /* Lauf 16 */ })] },
  // T5 · Step mit drei Tönen (A3 C4 E4) auf Spur 10 (E-PIANO): Display nennt „A3 +2“.
  { name: 'akkord-step', schritte: [zustand({ sel: 9, view: 'spur', cursor: 10 }), logik('l.putNote(9, 10, { toene: [57, 60, 64], len: 4 });')] },
  // T6 · TONART wirksam: F#-Dorisch — SPIEL-Pads ab F#2 in der Skala, GRUND auf jedem F#; Kopfzeile nennt die Tonart.
  { name: 'tonart-fis-dorisch', schritte: [zustand({ padMode: 'spiel', root: 6, scale: 2 })] },
  // Lauf 9, T12 · MIX: 16 Pegel, Spur 12 gewählt (orange), stumme Spuren gedämpft; MASTER: drei Summen-Effekte an.
  { name: 'mix-pegel', schritte: [zustand({ padMode: 'mix', page: 'modus', sel: 11 }), logik("l.updTrack(11, function (t) { t.vol = 60; t.pan = -20; t.echo = 30; }); l.updTrack(8, function (t) { t.vol = 95; }); l.pegelSetzen([0.5, 0.4, 0.05, 0.12, 0, 0.02, 0.2, 0.06, 0.7, 0.3, 0.1, 0.18, 0.25, 0, 0, 0], [0.8, 0.75], 0, 1000); l.pegelSetzen([0.3, 0.1, 0.02, 0.1, 0, 0.01, 0.05, 0.05, 0.5, 0.2, 0.08, 0.15, 0.2, 0, 0, 0], [0.6, 0.55], 0, 1300);")] },
  { name: 'master-liste', schritte: [zustand({ padMode: 'master', shift: true, page: 'modus', masterFx: [{ n: 'GLUE', m: 60 }, { n: 'WARMER', m: 100 }, { n: 'LOUDER', m: 40 }] })] },
  // Lauf 9, T14 · TAKTART 3/4: eine Taktzeile = 12 Steps (drei Vierergruppen), Cursor Takt 2 Step 1.
  { name: 'taktart-3-4', schritte: [logik('l.taktartSetzen(1);'), zustand({ cursor: 12, view: 'spur' })] },
  { name: 'kopf-lang', schritte: [zustand({ bpm: 200, queued: 1, playing: true, root: 1, scale: 2 })] },
  // „Akkorde neu“ (A2–A5): 7 Akkorde der Tonart + SPIELART, 4 außerhalb, VORSCHUB ¼ TAKT; Am F G C in einem Takt von
  // Spur 10 (E-PIANO), der Cursor auf F: G und C leuchten als Vorschlag.
  {
    name: 'akkord-pads',
    schritte: [zustand({ sel: 9, view: 'spur', cursor: 0 }), logik("l.setState({ padMode: 'akkord' }); l.renderVals().pads[12].down(); [0, 5, 6, 2].forEach(function (i) { var p = l.renderVals().pads[i]; p.down(); p.up(); }); l.setState({ cursor: 4 });")],
  },
  // Lauf 9, T9 · Coach-Licht in SPIEL auf Spur 10 (E-PIANO), Teil 2 (BASS und ARP hörbar), Cursor Takt 1 Step 7:
  // GRUND A, KLINGT = was BASS/ARP dort spielen, TIPP = was sie im nächsten Takt bringen.
  { name: 'coach-licht', schritte: [logik('l.setState(l.teilPatch(1));'), zustand({ padMode: 'spiel', sel: 9, cursor: 6 })] },
  // Lauf 9, T11 · FORMEN: SAMPLE der Snare (Ausschnitt, Attack, Decay; im Browser ohne Motor nur Marken und Hüllkurve),
  // HÜLLKURVE des Pads, FILTER (Bandpass mit Resonanz), BEWEGUNG (Dreieck), STIMME einer Drum-Spur.
  { name: 'formen-sample', schritte: [zustand({ padMode: 'formen', shift: true, page: 'modus', sel: 1, formAb: 0 }), logik("l.updTrack(1, function (t) { t.form = Object.assign({}, t.form, { start: 10, laenge: 60, att: 40 }); t.knobs = Object.assign({}, t.knobs, { DECAY: 55 }); });")] },
  { name: 'formen-huellkurve', schritte: [zustand({ padMode: 'formen', shift: true, page: 'modus', sel: 11, formAb: 1 }), logik("l.updTrack(11, function (t) { t.form = Object.assign({}, t.form, { att: 60, sus: 40, rel: 70 }); t.knobs = Object.assign({}, t.knobs, { DECAY: 50 }); });")] },
  { name: 'formen-filter', schritte: [zustand({ padMode: 'formen', shift: true, page: 'modus', sel: 11, formAb: 2 }), logik("l.updTrack(11, function (t) { t.form = Object.assign({}, t.form, { typ: 2, freq: 55, reso: 70, fenv: 30 }); });")] },
  { name: 'formen-bewegung', schritte: [zustand({ padMode: 'formen', shift: true, page: 'modus', sel: 11, formAb: 3 }), logik("l.updTrack(11, function (t) { t.form = Object.assign({}, t.form, { lziel: 1, ltempo: 4, ltiefe: 60, lform: 1 }); });")] },
  { name: 'formen-stimme-drum', schritte: [zustand({ padMode: 'formen', shift: true, page: 'modus', sel: 3, formAb: 5 }), logik("l.updTrack(3, function (t) { t.form = Object.assign({}, t.form, { choke: 1, unison: 2 }); });")] },
  {
    name: 'kit-speichern-name',
    schritte: [zustand({ padMode: 'kit', shift: true, sel: 0 }), logik("l.renderVals().pads.find(function (p) { return p.main === 'SAVE KIT'; }).down(); var A = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'; 'BOOM'.split('').forEach(function (c, i) { if (i) l.renderVals().next(); l.renderVals().onWheel({ target: { value: String(A.indexOf(c)) } }); });")],
  },
  // Lauf 8 · Klang-Ordner (B13), Namenseingabe (B5), Rückgängig (B4)
  { name: 'sound-drums-hihat', schritte: [zustand({ padMode: 'sound', cat: 0, ordner: 3, sel2: 6, sel: 3 })] },
  // D1/D2: Kicks mit offenem HOUSE/TECHNO (zuletzt gewählt), die anderen Genres je eine Zeile.
  { name: 'sound-drums-genre', schritte: [zustand({ padMode: 'sound', cat: 0, ordner: 0, sel2: 4, sel: 0, drumGenre: 'HOUSE/TECHNO' })] },
  { name: 'sound-keys-mallets', schritte: [zustand({ padMode: 'sound', cat: 2, ordner: 3, sel2: 1 })] },
  // Lauf 10, T3 (B23): rechts in der Titelzeile der Klang der Spur; ein langer Name wird mit „…“ gekürzt.
  { name: 'kopf-klang', schritte: [zustand({ padMode: 'spiel', sel: 8 })] },
  { name: 'kopf-klang-lang', schritte: [zustand({ padMode: 'spiel', sel: 0 }), logik("var n = Object.values(globalThis.__groovebox_sounds).flat().sort(function (a, b) { return b.length - a.length; })[0]; l.updTrack(0, function (t) { t.sound = n; });")] },
  // Lauf 10, T4 (B24): Spurname und -art folgen dem Klang — Bass auf Spur 6, Keys auf Spur 14, Kick auf Spur 12 (ALLE,
  // SPUR-Pads); SPIEL auf der Kick-Spur 12 = 16 Lautstärken (Vorbild MPC 16 Levels); KIT mit dem Bass im Slot 6.
  { name: 'alle-folgt-klang', schritte: [logik(FOLGT), zustand({ view: 'alle', sel: 5 })] },
  { name: 'spur-pads-folgt-klang', schritte: [logik(FOLGT), zustand({ padMode: 'spuren', shift: true, sel: 5 })] },
  { name: 'spiel-16-stufen', schritte: [logik(FOLGT), zustand({ padMode: 'spiel', sel: 11 })] },
  { name: 'kit-melodie-slot', schritte: [logik(FOLGT), zustand({ padMode: 'kit', shift: true, sel: 5 })] },
  // Lauf 10, T6 (B19): FORMEN — Reihen 3–4 spielen die Spur an (Melodie: Töne der Tonart; Schlag: 8 Lautstärken).
  { name: 'formen-anspielen-melodie', schritte: [zustand({ padMode: 'formen', shift: true, page: 'modus', sel: 8 })] },
  { name: 'formen-anspielen-schlag', schritte: [zustand({ padMode: 'formen', shift: true, page: 'modus', sel: 1 })] },
  // Lauf 11, T3 (B28): SPIEL mit OKT ↓ / OKT ↑ oben rechts, Spur 10 eine Oktave höher.
  { name: 'spiel-oktave', schritte: [zustand({ padMode: 'spiel', sel: 9, okt: { 9: 1 } })] },
  // Lauf 12 (B39): BASS › 808 mit den langen 808ern aus den Kits
  { name: 'sound-bass-808', schritte: [zustand({ padMode: 'sound', cat: 1, ordner: 1, sel2: 3 })] },
  // Lauf 12 (B36, T8): neue Spur-Effekte nach Rolle (Fläche, Snare)
  { name: 'spurfx-flaeche', schritte: [zustand({ padMode: 'spurfx', sel: 11, page: 'modus' }), logik("l.updTrack(11, function (t) { t.chain = ['Schweben', 'Zerhackt']; t.chainMenge = [100, 60]; });")] },
  { name: 'spurfx-snare', schritte: [zustand({ padMode: 'spurfx', sel: 1, page: 'modus' }), logik("l.updTrack(1, function (t) { t.chain = ['Rückwärts-Hall']; t.chainMenge = [80]; });")] },
  // Lauf 12 (B37, T6): Summenpegel mit Limiter-Eingriff bzw. ZU LAUT
  { name: 'master-limit', schritte: [zustand({ padMode: 'master', shift: true, page: 'modus', masterFx: [{ n: 'LOUDER', m: 80 }] }), logik("l.pegelSetzen(Array(16).fill(0), [1.3, 1.2], 2.6, 1000);")] },
  { name: 'master-zu-laut', schritte: [zustand({ padMode: 'master', shift: true, page: 'modus', masterSeite: 'hall' }), logik("l.pegelSetzen(Array(16).fill(0), [2.4, 2.1], 7.9, 1000);")] },
  // Lauf 12 (B37, T5): MASTER · HALL und ECHO
  { name: 'master-hall', schritte: [zustand({ padMode: 'master', shift: true, page: 'modus', masterSeite: 'hall', raum: { g: 70, d: 40, v: 30, p: 60 } })] },
  { name: 'master-echo', schritte: [zustand({ padMode: 'master', shift: true, page: 'modus', masterSeite: 'echo', echoW: { z: 2, r: 55, f: 30, pp: 1 } })] },
  // Lauf 12 (B38): Bilder für DRECK und STIMME
  { name: 'formen-dreck', schritte: [zustand({ padMode: 'formen', shift: true, page: 'modus', sel: 8, formAb: 4 }), logik("l.updTrack(8, function (t) { t.form = Object.assign({}, t.form, { drive: 70, crush: 45 }); });")] },
  { name: 'formen-stimme-melodie', schritte: [zustand({ padMode: 'formen', shift: true, page: 'modus', sel: 8, formAb: 5 }), logik("l.updTrack(8, function (t) { t.form = Object.assign({}, t.form, { mono: 1, glide: 60, unison: 3 }); });")] },
  // Lauf 11, T4 (B29): SOUND ohne ZULETZT, unten rechts VORHÖREN; DRUMS mit eigenem Klang: siebtes Pad schaltet weiter.
  { name: 'sound-vorhoeren', schritte: [zustand({ padMode: 'sound' })] },
  { name: 'sound-drums-eigene', schritte: [logik("l.setState({ eigene: [{ name: 'BUMM', sound: l.state.tracks[0].sound, form: Object.assign({}, l.state.tracks[0].form, { freq: 30 }), decay: 100 }] });"), zustand({ padMode: 'sound', cat: 0, ordner: 7, sel2: 0 })] },
  { name: 'name-neu', schritte: [zustand({ view: 'projekt', projSel: 3 }), logik("l.renderVals().toggle(); l.renderVals().toggle(); l.setState({ toast: null });")] },
  // Lauf 10, T2 (B16): Zeichenleiste — Projektname „BEAT 0“, das Rad steht auf der Ziffer 7.
  { name: 'name-zeichenleiste', schritte: [zustand({ view: 'projekt', projSel: 0 }), logik("l.renderVals().toggle(); l.renderVals().onWheel({ target: { value: '37' } });")] },
  { name: 'zurueck-meldung', schritte: [zustand({ cursor: 4 }), logik("l.geste(); l.renderVals().toggle(); l.setState({ shift: true }); l.geste(); l.renderVals().toggle();")] },
  { name: 'kit-samples', schritte: [zustand({ padMode: 'kit', sel: 1 }), logik("l.renderVals().pads.find(function (p) { return p.main === 'PICK SAMPLE'; }).down();")] },
  // T16 · SETUP: neue Liste mit AUDIO-PUFFER „IST“ (Systemwert weicht ab), INFO mit Credits; HELLIGKEIT 1 + TASTEN-LICHT HELL.
  { name: 'setup-liste', schritte: [zustand({ view: 'projekt', overlay: 'setup', page: 'modus', setupSel: 4, pufferIst: 256 })] },
  { name: 'setup-info', schritte: [zustand({ view: 'projekt', overlay: 'info', infoSel: 0 })] },
  { name: 'setup-hell-licht', schritte: [zustand({ setup: [0, 0, 0, 2, 1, 1, 0, 0], padMode: 'akkord', page: 'modus' })] },
  {
    name: 'kit-eigene',
    schritte: [zustand({ padMode: 'kit', sel: 0 }), logik("var p = function (n) { l.renderVals().pads.find(function (x) { return x.main === n; }).down(); }; var A = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'; var speichern = function (c) { p('SAVE KIT'); l.renderVals().onWheel({ target: { value: String(A.indexOf(c)) } }); l.renderVals().pads.find(function (p) { return p.main === 'DONE'; }).down(); }; speichern('A'); p('CLEAR SLOT'); speichern('B'); l.setState({ toast: null }); p('LOAD KIT');")],
  },
];

test('Nachweisbilder', async ({ page }) => {
  // Alle Bilder laufen in einem Test (je Bild Werkszustand + Wartezeiten, gut 3 s): Zeitlimit je Bild statt der
  // 60 s für den ganzen Test, die bei der vollen Runde nicht reichen (Lauf 9, T17).
  test.setTimeout(BILDER.length * 10_000);
  mkdirSync(ZIEL, { recursive: true });
  for (const b of BILDER) {
    if (process.env.NUR && !process.env.NUR.split(',').includes(b.name)) continue;
    // Jedes Bild ab Werkszustand: Auto-Speichern des vorigen Bildes würde sonst geladen (Teil, Tempo …).
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    // Die Bilder zeigen den Demo-Beat (bis F12 das erste Projekt; seitdem liegt er unter LOAD und offen ist das leere
    // FIRST BEAT mit der Frage „TOUR“): Frage weg, Demo-Beat laden, Spur 10 wie früher beim ersten Start.
    await page.waitForFunction(() => (globalThis as any).__groovebox?.state.projects?.length >= 2);
    await page.evaluate(() => { const l = (globalThis as any).__groovebox; l.setState({ tourFrage: false }); l.props.laden({ id: 'groovebox-projekt-1', name: 'BEAT 01' }); });
    await page.waitForFunction(() => (globalThis as any).__groovebox.state.projName === 'BEAT 01');
    await page.evaluate(() => (globalThis as any).__groovebox.setState({ sel: 9, cursor: 0 }));
    await page.waitForTimeout(1600); // Meldungen (1,4 s) abwarten
    for (const s of b.schritte) await s(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${ZIEL}/${b.name}.png` });
  }
});
