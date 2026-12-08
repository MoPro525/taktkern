// Zentrale Design-Datei der Groovebox: außerhalb von hier steht keine Farbe, kein Schatten und keine Stil-Angabe
// (geprüft in `design.test.ts`).
//
// Zwei Quellen (Willi 2026-10-17): Das Aussehen des Geräts kommt seit Lauf 14 (B32) aus der Blender-Materialstudie —
// Gehäuse, Regler, Schieber, Rad, SHIFT, Tasten und Pads sind gerenderte Bilder (`geraet.ts`, `Front.tsx`). Hier
// stehen nur noch die Displays (Inhalt, Schrift und Farben wie Mockup v10, Glas und Rahmen im Gehäusebild), die
// Bedienflächen über den Bildern (Maße wie Mockup v10, unsichtbar) und die Live-Ebenen: Leuchten, Pad-Schrift
// (Gravur), Pad-Rahmen.
//
// Aufbau:
//   F    = Farben, nach Rolle benannt
//   SKIN_FARBEN = Live-Farben je Gehäuse-Skin (CSS-Variablen, die F.akzent, F.led und GRAVUR lesen)
//   PAD  = Pad-Farben = Bildzustände der Pads
//   S    = zusammengesetzte Werte, die die Bedienlogik setzt
//   STIL = Stilangaben; `{{…}}` sind Platzhalter, die `css()` aus den Werten der Bedienlogik füllt
//   GRAVUR = Pad-Schrift je Pad-Farbe, wie eingraviert (Prüfseite `docs/design/app-bilder/index.html`)

export const F = {
  // Skins (Regel S4): Signalfarbe im Display (Cursor, Locks, aktive Einträge) und Pad-Rahmen, Wert je Skin in SKIN_FARBEN.
  akzent: 'var(--akzent)',
  displayGrund: '#191B19',
  displayHell: '#ECE7DA',
  displayGrau: '#8F8D85',
  displayLinie: '#33352F',
  meldungLabel: '#5A5C57',
  zelleTakt: '#383934',
  zelle: '#2E302B',
  zelleStumm: '#5E605A',
  alleWahlLeer: '#C9C4B7',
  alleMelo: '#B9B4A8',
  leerSchrift: '#6A6B64',
  // Lauf 14: Rand um das Gerät = Tastenmulden im Gehäusebild (gemessen 36/38/38).
  graphit: '#242626',
  // Lauf 14 (C10): Leuchten über den Linsen, wie auf der Prüfseite der App-Bilder.
  led: 'var(--led)',
  ledRot: '#FF3D12',
} as const;

/** Lauf 14 (C11): vier Pad-Farben aus Blender. `grau` (v10: hellgraue Funktions-Pads) hat kein eigenes Bild und
 * erscheint hell (Willi 2026-10-18: vier Farbzustände). F10 (Willi 2026-11-27: „Ja, Farben passen“): dazu `gruen` und
 * `rot` für DONE und DELETE der Namenseingabe, in allen Skins dieselben Signalfarben. */
export const PAD = { dunkel: 'dunkel', hell: 'hell', grau: 'hell', hellorange: 'hellorange', orange: 'orange', gruen: 'gruen', rot: 'rot' } as const;

export const S = {
  /** Cursor-Zelle in den Taktzeilen. */
  cursorRahmen: `inset 0 0 0 2px ${F.akzent}`,
  /** Abspielposition in den Taktzeilen bzw. in der Ansicht ALLE. */
  laufStrich: (farbe: string) => `inset 0 -2px 0 ${farbe}`,
  /** Ratchet-Striche auf einer Note: n = 2, 3 oder 4 Wiederholungen. */
  ratchet: (farbe: string, n: number) =>
    `repeating-linear-gradient(90deg, ${farbe} 0 2px, transparent 2px ${n === 2 ? 5 : n === 3 ? 4 : 3}px)`,
  keiner: 'none',
} as const;

// Leuchte: Linse im Bild, Licht live (C10). Glühen wie die Prüfseite; HELL = TASTEN-LICHT HELL.
const LED = 'position:absolute; width:4.6px; height:4.6px; margin:-2.3px 0 0 -2.3px; border-radius:50%';
const LED_AN = `background:${F.led}; box-shadow:0 0 3px 1px var(--led-a), 0 0 9px 3px var(--led-b)`;
const LED_HELL = `background:${F.led}; box-shadow:0 0 4px 2px var(--led-hell-a), 0 0 14px 5px var(--led-hell-b)`;
// Bedienfläche über einem Bild: Maße wie Mockup v10, selbst unsichtbar.
const FLAECHE = 'border:none; padding:0; margin:0; background:transparent; -webkit-tap-highlight-color:transparent';

export const STIL = {
  // Gehäuse: Maße und Aufteilung wie Mockup v10; das Bild liegt darunter (Front.tsx).
  // `touch-action:none` am ganzen Gehäuse: Rutscht ein Finger auf einer Taste ein paar Pixel, beginnt WebKit sonst eine
  // Wischgeste und bricht den Druck ab (`pointercancel`).
  gehaeuse: `box-sizing:border-box; position:relative; font-family:'Martian Mono', monospace; overflow:hidden; touch-action:none`,
  front: 'position:absolute; left:0; top:0; pointer-events:none',
  bild: 'position:absolute; display:block; pointer-events:none; -webkit-user-drag:none',
  ledOrt: 'position:absolute; left:0; top:0; pointer-events:none',
  ledAn: `${LED}; ${LED_AN}`,
  ledHell: `${LED}; ${LED_HELL}`,
  ledRot: `${LED}; background:${F.ledRot}; box-shadow:0 0 3px 1px rgba(255,61,18,0.85), 0 0 9px 3px rgba(255,40,10,0.4)`,
  /** PLAY läuft: das eingravierte Dreieck leuchtet. */
  playLeuchte: `fill:${F.led}; filter:drop-shadow(0 0 2px var(--led-a))`,
  // Bedienflächen (unsichtbar) in den Maßen von Mockup v10
  transportTasteFest: `width:44px; height:42px; flex:none; ${FLAECHE}`,
  pfeilTaste: `width:38px; height:40px; flex:none; ${FLAECHE}`,
  setTasteFest: `width:46px; height:40px; flex:none; ${FLAECHE}`,
  shiftTasteFest: `width:52px; flex:none; height:100%; ${FLAECHE}`,
  funktionsTaste: `height:100%; ${FLAECHE}`,
  ansichtBahnFest: 'position:relative; width:260px; height:20px; flex:none',
  radMulde: 'flex:1; height:46px; position:relative',
  gitterFest: 'width:30px; height:42px; flex:none',
  // Displays: Inhalt wie Mockup v10; Glas und Rahmen sind im Gehäusebild (A3).
  kopfRahmenFest: 'flex:1; height:46px; box-sizing:border-box; padding:3px; min-width:0',
  kopfDisplayFest: `height:100%; box-sizing:border-box; border-radius:4px; display:flex; align-items:center; justify-content:space-between; gap:3px; padding:0 4px; color:${F.displayHell}; overflow:hidden`, // Lauf 7: enger (Befund 4); Lauf 9: Rand 4 px
  displayRahmen: 'position:relative; height:250px; box-sizing:border-box; padding:4px',
  display: `height:100%; box-sizing:border-box; border-radius:5px; padding:7px 8px 7px 6px; display:flex; flex-direction:column; gap:4px; color:${F.displayHell}`,
  // Pads: Wanne und Kappen im Bild; Schrift live, eingraviert (A2), Rahmen live (C11).
  padFest: `${FLAECHE}; border-radius:7px; display:flex; flex-direction:column; justify-content:space-between; align-items:flex-start; padding:6px 7px; text-align:left; position:relative; touch-action:none; user-select:none; -webkit-user-select:none; min-height:0; min-width:0; overflow:hidden; line-height:1.15`,
  padRahmen: `box-shadow:inset 0 0 0 3px ${F.akzent}`,
  padOhneRahmen: 'box-shadow:none',
  padLed: `${LED}; top:8.3px; right:6px; margin:0; ${LED_AN}`,
  padLedHell: `${LED}; top:8.3px; right:6px; margin:0; ${LED_HELL}`,
  padLedAus: 'display:none',
  padTagFest: 'font-size:7px; letter-spacing:1px; font-weight:600; max-width:100%; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; overflow-wrap:break-word',
  padHauptFest: 'font-size:{{pad.size}}px; font-weight:600; max-width:100%; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; overflow-wrap:break-word',
  /** Nicht belegte Pads („—“, leere Spur): Gravur blasser. */
  gravurLeer: 'opacity:0.55',
  klein9: `font-size:9px; letter-spacing:1px; color:${F.displayGrau}`,
  zeilenhoehe: 'line-height:1.2',
  mittel11Umbruchfrei: 'font-size:11px; font-weight:600; white-space:nowrap',
  titelLinks: `justify-self:start; color:${F.displayGrau}; font-size:9px; letter-spacing:1px`,
  titelRechts: `justify-self:end; font-size:9px; letter-spacing:1px; color:${F.displayGrau}`,
  hell: `color:${F.displayHell}`,
  kontextzeile: `height:12px; flex:none; display:flex; justify-content:space-between; align-items:center; font-size:9px; letter-spacing:1px; color:${F.displayGrau}; white-space:nowrap`,
  inhalt: 'flex:1; position:relative; display:flex; flex-direction:column; min-height:0',
  taktNummer: 'width:12px; font-size:9px; letter-spacing:1px; letter-spacing:0; text-align:right; color:{{row.numColor}}',
  viererGruppe: 'flex:1; display:flex; gap:2px; height:100%',
  zelle: 'flex:1; min-width:0; position:relative; border:none; padding:0; border-radius:1px; background:{{cell.bg}}; box-shadow:{{cell.shadow}}',
  zelleNote: 'position:absolute; left:{{cell.tl}}px; right:{{cell.tr}}px; height:4px; top:{{cell.tickTop}}px; background:{{cell.tickBg}}; transform:translateX({{cell.mx}}px); display:{{cell.tickDisplay}}; width:{{cell.tb}}',
  zelleLock: `position:absolute; right:1px; top:1px; width:3px; height:3px; background:${F.akzent}; display:{{cell.lockD}}`,
  // Lauf 16 (Regel 10): Wellenform des aktiven Takes auf einer Vocals-Spur, zwei Balken je Step.
  zelleWelleA: `position:absolute; left:22%; width:2px; top:calc(50% - {{cell.waH}}px); height:{{cell.wa}}px; background:${F.displayHell}; display:{{cell.wd}}`,
  zelleWelleB: `position:absolute; left:62%; width:2px; top:calc(50% - {{cell.wbH}}px); height:{{cell.wb}}px; background:${F.displayHell}; display:{{cell.wd}}`,
  zelleBedingung: `position:absolute; left:1px; bottom:0; font-size:9px; line-height:1; color:${F.displayGrau}`,
  zelleGlide: 'position:absolute; left:0; width:10px; height:2px; top:{{cell.gTop}}px; background:{{cell.tickColor}}; transform-origin:0 50%; transform:rotate({{cell.gAng}}deg); display:{{cell.gDisplay}}',
  alleFlagge: 'width:9px; flex:none; font-size:9px; font-weight:600',
  alleZelle: 'flex:1; height:7px; margin-left:{{ac.ml}}px; background:{{ac.bg}}; box-shadow:{{ac.shadow}}; display:block',
  songListe: 'flex:1; display:flex; flex-direction:column; gap:3px; min-height:0; overflow:hidden',
  teilZeile: 'height:22px; flex:none; display:flex; align-items:center; gap:8px; padding:0 6px; border:none; position:relative; background:{{bl.bg}}; color:{{bl.fg}}; font-size:11px; text-align:left',
  songFortschritt: 'position:absolute; left:0; top:0; bottom:0; width:{{bl.prog}}%; background:rgba(236,231,218,0.16); display:block',
  songNummer: 'width:14px; font-size:9px; letter-spacing:1px; letter-spacing:0; opacity:0.7; position:relative',
  songName: 'flex:1; position:relative',
  songWiederh: 'width:30px; text-align:right; position:relative',
  liste: 'flex:1; display:flex; flex-direction:column; gap:2px; min-height:0; overflow:hidden',
  /** Mit dem Feld der Tour: vier engere Zeilen über dem Feld statt drei (Willi, Build 58: die Auswahl verlor man beim
   * Scrollen); vier passen in jedem Layout ganz über das Feld. */
  listenZeileEng: 'height:14px; gap:6px',
  listenZeile: 'height:20px; flex:none; display:flex; align-items:center; gap:8px; padding:0 6px; font-size:11px; background:{{li.bg}}; color:{{li.fg}}',
  listenMarke: 'width:10px; font-size:9px; letter-spacing:1px',
  listenTag: 'font-size:9px; letter-spacing:1px; opacity:0.75',
  nameRaster: 'display:grid; grid-template-columns:repeat(12, minmax(0, 1fr)); gap:3px; width:100%',
  nameZeichen: 'height:34px; display:flex; align-items:center; justify-content:center; font-size:16px; font-weight:600; background:{{nc.bg}}; color:{{nc.fg}}',
  welleFeld: 'flex:1; display:flex; align-items:stretch; padding:6px 0 4px; min-height:0',
  meldung: `position:absolute; left:50%; top:50%; transform:translate(-50%, -50%); min-width:120px; max-width:90%; padding:8px 12px; background:${F.displayHell}; color:${F.displayGrund}; text-align:center; box-shadow:0 0 0 2px ${F.displayGrund}`,
  meldungLabel: `font-size:9px; letter-spacing:1px; color:${F.meldungLabel}`,
  meldungWert: 'font-size:16px; font-weight:600; line-height:1.2',
  // F12 · Rundgang: helles Feld am unteren Rand des Display-Inhalts (wie die Meldung: helle Fläche, dunkle Schrift) —
  // Kapitel und Schritt, zwei Tippflächen, zwei Zeilen Anweisung. Die Reglerzeile darunter bleibt frei.
  tourFeld: `flex:none; position:relative; margin-top:auto; padding:4px 6px 5px; background:${F.displayHell}; color:${F.displayGrund}; box-shadow:0 0 0 2px ${F.displayGrund}; display:flex; flex-direction:column; gap:2px`,
  tourKopf: 'height:28px; display:flex; align-items:center; justify-content:space-between; gap:4px',
  tourKapitel: `font-size:9px; letter-spacing:1px; color:${F.meldungLabel}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0`,
  tourKnoepfe: 'display:flex; gap:4px; flex:none',
  // Verkleinert (Willi 2026-11-28): nur die Kopfzeile, damit das Feld nichts verdeckt; „+“ öffnet es wieder.
  tourFeldKlein: `flex:none; position:relative; margin-top:auto; padding:2px 6px; background:${F.displayHell}; color:${F.displayGrund}; box-shadow:0 0 0 2px ${F.displayGrund}`,
  // Rahmen um das Bedienteil, das der Rundgang verlangt (Schieber, Rad, Regler, SET, ▶, REC, SHIFT, Funktionstasten).
  tourSchatten: 'position:absolute; inset:0; width:100%; height:100%; pointer-events:none',
  tourRahmen: 'position:absolute; box-sizing:border-box; border-radius:7px; pointer-events:none',
  tourKnopf: `height:28px; min-width:30px; padding:0 7px; border:none; border-radius:0; background:${F.displayGrund}; color:${F.displayHell}; font-size:9px; font-weight:600; letter-spacing:1px; touch-action:manipulation`,
  tourZeile: 'font-size:10px; font-weight:600; line-height:1.3; white-space:nowrap; overflow:hidden',
  tourZeile2: 'font-size:10px; line-height:1.3; white-space:nowrap; overflow:hidden',
  reglerzeile: `height:32px; flex:none; border-top:1px solid ${F.displayLinie}; padding-top:3px; display:flex; gap:6px`,
  seitenName: 'width:62px; flex:none; display:flex; align-items:center',
  seitenNameText: `font-size:9px; letter-spacing:0.5px; color:${F.displayHell}; line-height:1.2`,
  reglerWerte: 'flex:1; display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:6px',
  reglerWert: 'display:flex; flex-direction:column; justify-content:center; gap:2px; min-width:0',
  seiteFeld: 'width:62px; flex:none; position:relative; display:flex; flex-direction:column; justify-content:center',
  seiteEingabe: 'position:absolute; inset:0; margin:0; opacity:0; cursor:grab',
  reglerFeld: 'display:flex; align-items:center; justify-content:center; gap:4px; position:relative',
  masterFeld: 'width:40px; height:46px; flex:none; position:relative; display:flex; align-items:center; justify-content:center',
  greifen: 'cursor:grab',
  padSub: 'font-size:8px; font-weight:400',
  kopfFeldFest: 'line-height:1.2; min-width:0',
  bpmGruppeFest: 'display:flex; flex-direction:column; line-height:1.1',
  bpmZahlFest: 'font-size:18px; font-weight:600',
  klein9UmbruchfreiFest: `font-size:9px; letter-spacing:1px; color:${F.displayGrau}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis`,
  // T4 (Willi 2026-10-25): Name des Teils über der Nummer — so breit wie die Spalte (die Nummer bestimmt sie), längere
  // Namen enden mit „…“ (ganz stehen sie auf dem Teil-Pad und in SONG); sonst drückte ein Name die Tonart zusammen.
  teilSpalteFest: 'line-height:1.2; flex:1 0 auto; text-align:center',
  teilKopfFest: `font-size:9px; letter-spacing:0.5px; color:${F.displayGrau}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:0; min-width:100%`,
  mittel11UmbruchfreiFest: 'font-size:11px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis',
  nameFeldFest: 'flex:1; display:flex; flex-direction:column; align-items:stretch; justify-content:center; gap:14px; min-height:0',
  nameLeisteFest: 'display:grid; grid-template-columns:repeat(41, minmax(0, 1fr)); width:100%',
  nameLeisteZeichenFest: 'height:16px; display:flex; align-items:center; justify-content:center; font-size:9px; font-weight:600; overflow:hidden; background:{{lz.bg}}; color:{{lz.fg}}',
  titelzeileFest: `height:18px; flex:none; display:grid; grid-template-columns:minmax(0, 1fr) auto minmax(0, 1fr); column-gap:14px; align-items:center; border-bottom:1px solid ${F.displayLinie}; padding-bottom:3px`,
  titelKlangFest: `justify-self:end; max-width:100%; min-width:0; font-size:9px; letter-spacing:1px; color:${F.displayGrau}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis`,
  spalteVerteiltFest: 'flex:1; display:flex; flex-direction:column; justify-content:space-between; min-height:0; overflow:hidden',
  rasterPfeil: 'flex:none; height:14px; display:flex; align-items:center; justify-content:center; font-size:9px; font-weight:600; letter-spacing:1px',
  taktzeileFest: 'display:flex; align-items:center; gap:5px; height:19px; opacity:{{row.opacity}}; min-height:0',
  alleZeileFest: 'height:10px; display:flex; align-items:center; gap:4px; border:none; padding:0 2px; background:{{ar.bg}}; opacity:{{ar.opacity}}; color:{{ar.fg}}; min-height:0',
  alleLaengeFest: `width:24px; flex:none; font-size:8px; letter-spacing:0; text-align:left; white-space:nowrap; color:${F.displayGrau}`,
  // Der Name nimmt den Platz der Längen-Spalte mit, solange die Spur keine eigene Länge zeigt (`alleKopfFest` ist so breit
  // wie bisher Name + Länge); mit Länge steht alles wie zuvor.
  alleKopfFest: 'width:116px; flex:none; display:flex; align-items:center; gap:4px; min-width:0',
  alleNameFest: 'flex:1; min-width:0; font-size:9px; letter-spacing:0; text-align:left; white-space:nowrap; overflow:hidden; text-overflow:ellipsis',
  alleLaengeLeer: 'width:0; margin-left:-4px',
  listenNameFest: 'flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis',
  // Ohne Sperrung: „DJ FILTER“ und „METRONOME“ füllten ihre Spalte sonst bis auf 2 px und liefen mit dem Nachbarn zusammen.
  reglerLabelFest: `font-size:9px; letter-spacing:0; color:${F.displayGrau}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis`,
  summe: 'display:flex; align-items:center; gap:6px',
  summeLaut: `color:${F.akzent}`,
  // Bilder im Display: `currentColor` der Marken (SVG.welleMarke) = Akzent des Skins.
  svgAkzent: `color:${F.akzent}`,
} as const;

/** Pad-Schrift wie eingraviert: Füllung dunkelt die Kappe ab, dunkle Kante oben links, helle Lippe unten rechts
 * (Prüfseite der App-Bilder, `.s-hell` usw.). Je Pad-Farbe eine CSS-Variable, weil dieselbe Pad-Farbe je Skin hell oder
 * dunkel sein kann (S4: in XMAS sind die normalen Pads weiß, die Akzent-Pads rot, die Tasten tannengrün). */
const GRAVUR_DUNKEL = 'rgba(38,24,16,0.34)|-0.34px -0.34px 0 rgba(0,0,0,0.30), 0.34px 0.42px 0 rgba(255,255,255,0.50)';
const GRAVUR_ORANGE = 'rgba(60,18,0,0.40)|-0.34px -0.34px 0 rgba(40,8,0,0.35), 0.34px 0.42px 0 rgba(255,220,190,0.45)';
// Dunkle Kappe: helle Füllung wie die eingravierte Schrift der Funktionstasten im Blender-Bild (dort ≈ 140 auf 80 von
// 255); die dunkle Füllung der Prüfseite war auf Graphit kaum lesbar (die Prüfseite zeigte dunkle Pads nur leer).
const GRAVUR_HELL = 'rgba(205,207,202,0.55)|-0.34px -0.34px 0 rgba(0,0,0,0.55), 0.34px 0.42px 0 rgba(255,255,255,0.10)';
// Farbige Kappe (Grün, Rot): mittelhell, die halbdurchsichtige Füllung von GRAVUR_HELL verschwände darauf; deckender
// und heller.
const GRAVUR_AKZENT = 'rgba(236,240,236,0.82)|-0.34px -0.34px 0 rgba(0,0,0,0.45), 0.34px 0.42px 0 rgba(255,255,255,0.12)';
// Tannengrüne Kappe (XMAS): goldene Füllung wie die Schrift der Funktionstasten im Blender-Bild.
const GRAVUR_GOLD = 'rgba(226,190,118,0.85)|-0.34px -0.34px 0 rgba(0,0,0,0.55), 0.34px 0.42px 0 rgba(255,236,190,0.12)';
// Rote Kappe (XMAS): cremefarben wie SET im Blender-Bild; Gold war auf Rot kaum lesbar.
const GRAVUR_CREME = 'rgba(250,240,216,0.92)|-0.34px -0.34px 0 rgba(70,0,6,0.45), 0.34px 0.42px 0 rgba(255,255,255,0.14)';
// Grüne und rote Kappe (DONE, DELETE): in jedem Skin dieselbe dunkle Signalfarbe, darum überall die helle, deckende
// Schrift der Akzent-Kappen.
const SIGNAL = { gruen: GRAVUR_AKZENT, rot: GRAVUR_AKZENT };
const gravur = (farbe: string) => `color:var(--gravur-${farbe}); text-shadow:var(--gravur-${farbe}-kante)`;
export const GRAVUR = {
  hell: gravur('hell'),
  hellorange: gravur('hellorange'),
  orange: gravur('orange'),
  dunkel: gravur('dunkel'),
  gruen: gravur('gruen'),
  rot: gravur('rot'),
} as const;

/** Gehäuse-Skins (Willi 2026-10-30, Regeln S1–S6), Reihenfolge wie SETUP › SKIN. Die Bilder kommen je Skin aus Blender
 * (`docs/design/produktbibel/farbvarianten.py`); hier die Live-Farben darüber, als CSS-Variablen auf dem Rahmen
 * (Rahmen.tsx). Akzent = derselbe Farbton wie die Walze im Release-Film (`docs/release-film/scripts/geraet.py`, RAUM).
 * Gravur je Pad-Farbe nach der Helligkeit der Kappe im jeweiligen Skin. */
// BUTTER und SAGE sind entfallen (Willi 2026-11-29, XMAS-Update 1.2.0: „die hat wahrscheinlich bisher noch nicht mal
// jemand bemerkt“); eine gespeicherte Wahl fällt auf SILVER zurück (`setupEinsetzen`). XMAS (Willi 2026-11-30, Entwurf
// „Tannenbaum“): Bilder aus `docs/design/xmas-skin/xmas_tanne.py`.
export const SKINS = ['silver', 'xmas'] as const;
export type Skin = (typeof SKINS)[number];
function skinFarben(akzent: string, led: string, glut: [string, string, string, string], gravuren: Record<keyof typeof GRAVUR, string>) {
  const werte: Record<string, string> = {
    '--akzent': akzent, '--led': led, '--led-a': glut[0], '--led-b': glut[1], '--led-hell-a': glut[2], '--led-hell-b': glut[3],
  };
  for (const [farbe, g] of Object.entries(gravuren)) {
    const [fuellung, kante] = g.split('|');
    werte[`--gravur-${farbe}`] = fuellung;
    werte[`--gravur-${farbe}-kante`] = kante;
  }
  return werte;
}
export const SKIN_FARBEN: Record<Skin, Record<string, string>> = {
  // SILVER: Silber/Graphit/Cognac, Signalorange (v10-Orange; Leuchten wie Lauf 14, C10)
  silver: skinFarben('#FF5A1F', '#FF7A3A', ['rgba(255,110,40,0.85)', 'rgba(255,90,31,0.35)', 'rgba(255,120,50,0.95)', 'rgba(255,90,31,0.55)'],
    { hell: GRAVUR_DUNKEL, hellorange: GRAVUR_DUNKEL, orange: GRAVUR_ORANGE, dunkel: GRAVUR_HELL, ...SIGNAL }),
  // XMAS: Tannengrün/Gold/Rot — Signalfarbe Weihnachtsrot wie Reglerkappen und SET, Leuchten warm wie eine Lichterkette;
  // Pads weiß (dunkle Schrift), Champagner (dunkle Schrift), Rot (Creme), Tannengrün (Gold).
  xmas: skinFarben('#F2363D', '#FFC24D', ['rgba(255,196,84,0.85)', 'rgba(255,170,50,0.35)', 'rgba(255,210,110,0.95)', 'rgba(255,180,60,0.55)'],
    { hell: GRAVUR_DUNKEL, hellorange: GRAVUR_DUNKEL, orange: GRAVUR_CREME, dunkel: GRAVUR_GOLD, ...SIGNAL }),
};

// SVG-Attribute der Bilder im Display.
export const SVG = {
  // Lauf 8 (B12), seit Lauf 9 FORMEN: Bild im Display — gespielter Ausschnitt hell, Rest gedämpft, Marken und Hüllkurve
  // in der Akzentfarbe. SVG-Attribute lesen keine CSS-Variablen, darum `currentColor` und STIL.svgAkzent am <svg>.
  // F12: Schatten des Rundgangs über allem außer dem Ziel (Schwarz, gut halb deckend: das Gerät bleibt erkennbar).
  tourSchatten: 'rgba(0,0,0,0.58)',
  welleAn: F.displayHell,
  welleAus: F.zelle,
  welleMarke: 'currentColor',
  // Lauf 12, T6: Stellung des LAUTST.-Reglers über der Pegelsäule in MIX.
  welleStrich: F.displayGrau,
} as const;

// `<helmet><style>`-Block des Mockups (Zeilen 13–16), dazu die Schrift aus der App selbst statt aus dem Netz
// (Martian Mono 400/600 über @fontsource, weil das iPhone offline starten muss).
export const GLOBAL_CSS = `
body{margin:0}
button{font:inherit; color:inherit; cursor:pointer}
a{color:inherit}a:hover{color:inherit}
.gbx3-wheel-input{position:absolute; inset:0; width:100%; height:100%; margin:0; opacity:0; cursor:ew-resize}
`;

// App (Lauf 3, Willi): Langes Drücken startete auf dem iPhone die Textauswahl („Kopieren · Nachschlagen“); iOS bricht
// dabei die Berührung ab, das Loslassen eines gehaltenen Pads (oder von SHIFT) kam nie an. Ein Gerät hat keinen Text
// zum Markieren. Steht nicht im Mockup, darum getrennt von GLOBAL_CSS.
export const APP_CSS = `
body{-webkit-user-select:none; user-select:none; -webkit-touch-callout:none}
/* F12: Was der Rundgang verlangt, blinkt mit einem Rahmen in der Signalfarbe (Pads, Bedienteile, Steps, NEXT); Steps,
   auf die noch ein Schlag soll, tragen einen ruhigen Rahmen. */
.tour-soll{box-shadow:inset 0 0 0 1px var(--akzent) !important}
@keyframes tour-schatten{from{opacity:0}to{opacity:1}}
.tour-schatten{animation:tour-schatten .25s ease-out}
@keyframes tour-blinken{0%,55%{box-shadow:inset 0 0 0 3px var(--akzent)}56%,100%{box-shadow:inset 0 0 0 3px transparent}}
.tour-ziel{animation:tour-blinken 1s steps(1) infinite}
@media (prefers-reduced-motion: reduce){.tour-schatten{animation:none}.tour-ziel{animation:none;box-shadow:inset 0 0 0 3px var(--akzent) !important}}
`;

// Außerhalb der Front (Ränder, wenn das Fenster ein anderes Seitenverhältnis hat als das Layout) dunkles Graphit wie hinter der Studie (Lauf 14,
// Regel A4) — derselbe Ton wie der Startbildschirm (`LaunchScreen.storyboard`), `index.html` und das Tauri-Fenster.
export const RAHMEN = { hintergrund: F.graphit } as const;

// ---------------------------------------------------------------------------------------------------------------
// Umsetzung einer Mockup-Stilangabe in ein React-Stilobjekt.

export type Stilobjekt = Record<string, string | number>;

const cache = new Map<string, Stilobjekt>();

function lies(pfad: string, werte: Record<string, unknown>): unknown {
  let x: unknown = werte;
  for (const teil of pfad.split('.')) {
    if (x === null || x === undefined) return undefined;
    x = (x as Record<string, unknown>)[teil];
  }
  return x;
}

/** Füllt die `{{…}}`-Platzhalter einer Stilangabe und wandelt sie in ein React-Stilobjekt. */
export function css(vorlage: string, werte: Record<string, unknown> = {}): Stilobjekt {
  const text = vorlage.includes('{{')
    ? vorlage.replace(/{{\s*([\w.]+)\s*}}/g, (_, pfad: string) => String(lies(pfad, werte) ?? ''))
    : vorlage;
  const fertig = cache.get(text);
  if (fertig) return fertig;
  const stil: Stilobjekt = {};
  for (const teil of text.split(';')) {
    const i = teil.indexOf(':');
    if (i < 0) continue;
    const name = teil.slice(0, i).trim();
    const wert = teil.slice(i + 1).trim();
    if (!name) continue;
    // -webkit-user-select → WebkitUserSelect, border-radius → borderRadius
    const kamel = (x: string) => x.replace(/-(\w)/g, (_, b: string) => b.toUpperCase());
    const schluessel = name.startsWith('-webkit-') ? 'Webkit' + kamel('-' + name.slice(8)) : kamel(name);
    stil[schluessel] = wert;
  }
  if (cache.size > 4000) cache.clear();
  cache.set(text, stil);
  return stil;
}
