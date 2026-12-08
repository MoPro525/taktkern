// Was die Oberfläche zeichnet: aus dem Zustand der Maschine werden Display (Raster, Listen, Bilder), Regler, Tasten
// und Pads samt dem, was ein Tipp oder Dreh auslöst. Jedes Bild ruft `anzeige` neu; sie hält selbst nichts fest.
import { F, PAD, S, SKINS } from '../design';
import type { Formbild, Liste, Pad, ReglerDef, Wertereignis, Zeilenzusatz, Zelle } from './anzeige-typen';
import { CATS, ORDNER_PADS, gruppeVon, eigenVon, eintragKlang, ersterKlang, genreUmschalten, istKlang, istWerkKit, kitSampleListe, kitVonZeile, kitZeilen, ordnerVon, waehlbar, zeileVonEigenemKit } from './klanglisten';
import { setupWahl } from './season';
import { LOCK_SEITEN } from './konstanten';
import { keyOfMode, ALPH, ARP_TEMPI, CONDS, COND_MARK, EDIT_ACTIONS, EDIT_PAD, EXPORT_WAHL, FILTER_TYPEN, FORM_AB, GRUNDTON_MAX, GRUNDTON_MIN, HELP_TOPICS, KEYS_BOTTOM, KEYS_TOP, KEY_MODES, KIT_ACTIONS, KIT_SPUREN, LAGE, LEERER_NAME, LFO_FORMEN, LFO_TEMPI_N, LFO_ZIELE, MODUS_OF, NAME_PADS, OR, PAD_NAMES, PAGES_FIXED, PEGEL_MIN, PFX, REC_LEN, ROOTS, SAMPLE_AKTIONEN, SCALES, SCHWELLE_MAX, SCHWELLE_MIN, SETUP_VORZ, SFX, SPIELARTEN, TEMPO_F, VIEWS, VIEW_NAMES, aufnahmeZeilen, counterpart, hzText, padStyle, pegelHoehe, tickTop, zeitText } from './konstanten';
import { formbild, raumbild } from './formbild';
import type { Maschine } from './maschine';
import type { AkkordWahl, Eintrag, Lk, Note, Spur, StimmFx, TeilSpur } from './musik';
import { decaySek, lfoTiefe, AKKORD_GRUND, BRUECHE, CREDITS, ECHO_GRUND, ECHO_ZEITEN, FORM_GRUND, PEDALE, mitDrumPedalen, mitPedalen, pedalDrums, pedalPreset, pedalSumme, pedalVon, pedalWerte, pedalLock, drumMixLock, summeMenge, INTERVALLE, INTERVALLE_KURZ, LOCK_SCHLUESSEL, MASTER_FX, MASTER_PLAETZE, OPEN_SOURCE, RAUM_GRUND, SCHLEIFE_ARTEN, SLOT_ORDNER, STIMMEN_NAMEN, STIMMUNG_MAX, VERSATZ_MS, VORSCHUB_NAMEN, akkordGrundton, akkordName, akkordToene, dreiklangToene, fehlendeSamples, formEinsetzen, frequenzHz, glideSek, harmonieQuelle, istStimmFx, istVocals, kategorieVon, kornJeSek, kornSek, lizenzZeilen, miniBruch, nachhallSek, padTon, releaseSek, slotName, stimmFxAnzeige, stimmWerte, takeVersatz, takesVon, taktSteps, teilName, toeneRuecken, tonBereich, tonName, tonZeitSek, vocoderKandidaten, vocoderQuelle, vorSek, weiterAkkorde, zeitQuadrat, zuschlaegeEinrechnen } from './musik';
import { OKT_MAX, akkordWerte, kitSlot, lockSicht, locksAn, mitTon, oktaveVon, owners, sichtbareNoten, slotSetzen, stepGrenze, teilNameVon } from './noten';
import { AUDIO_PUFFER, BEWERTEN, HANDBUCH, HELL, HELLIGKEIT, HILFE, INFO, SETUP_ITEMS, SKIN, TASTEN_LICHT, TOUR, INFO_KOPF, WERKSEINSTELLUNG } from './setup';
import { imKapitel, istZeigen, sollVon, zieleVon } from './tour';
import { TOUREN } from './touren';
import type { Aenderung, Klangzeile, NameEingabe } from './typen';

export function anzeige(self: Maschine) {
  // Lauf 9, T14: B = Steps je Takt (TAKTART), eine Taktzeile = ein Takt.
  const st = self.state, cur = st.cursor, B = taktSteps(st.meter), curBar = Math.floor(cur / B);
  const T = st.tracks; let tr = T[st.sel]; const vocals = istVocals(tr.sound), notes = sichtbareNoten(tr), own = owners(notes);
  // Lauf 10 (B24): Name und Art jeder Spur aus ihrem Klang, einmal je Bild.
  const NAMEN = T.map(function (_t, i) { return self.spurName(i); }), ART = T.map(function (_t, i) { return self.spurArt(i); }), trName = NAMEN[st.sel];
  const curStart = own[cur] !== undefined ? own[cur] : null, curNote = curStart !== null ? notes[curStart] : null;
  // Die Note am Cursor ändern (nur aufgerufen, wo es sie gibt).
  const notePatch = function (p: Partial<Note>) { self.putNote(st.sel, curStart as number, p); };
  // Zwischenhalt Lauf 10, Befund 11: ein Ordner-Index hinter dem letzten Ordner zeigt den letzten (bzw. eine leere Liste), statt die Anzeige abzustürzen.
  const ordnerListe = ordnerVon(st, st.cat), ordnerNr = Math.max(0, Math.min(st.ordner || 0, ordnerListe.length - 1)), ordnerJetzt = ordnerListe[ordnerNr] || { name: '—', eintraege: [] };
  const list = ordnerJetzt.eintraege; // App (Lauf 8, B13): der gewählte Unterordner, Zwischenzeilen (Genre) inklusive
  const smpListe = kitSampleListe(st); // Lauf 15 (B33): KIT › SAMPLE WÄHLEN mit den eigenen Samples
  const kitListe = kitZeilen(st); // F25: KIT › LOAD KIT, fertige Kits oben, eigene darunter
  const anySolo = Object.keys(st.solo).length > 0;
  // App (Lauf 9): Der Motor meldet den laufenden Teil und seinen Anfang (`tStart`); `tracks` zeigt immer ihn.
  const TL = st.teile[st.teil], tLaenge = self.teilLaenge(st.teil), tPos = Math.max(0, st.g - (st.tStart || 0));
  // App: gehörter Step je Spur aus dem Motor (Swing, Spur-Tempo, L9); gestoppt wie im Mockup.
  function pos(t: Spur) { const i = T.indexOf(t); return ((st.playing && st.steps) ? st.steps[i] : tPos /* Lauf 9: ab Teilanfang */) % t.len; }
  function audible(i: number) { return !TL.mute[i] && (!anySolo || !!st.solo[i]); }
  function active(i: number) { if (!st.playing || !audible(i)) return false; return !!T[i].notes[pos(T[i])]; }
  // Listen von SOUND/SPUR-FX liegen über dem Display, bis ANSICHT gedrückt wird (ANSICHT bestimmt immer das Display).
  const overlay = st.aufnahme ? 'aufnahme' /* Lauf 15: BEREIT/LÄUFT steht vor allem anderen im Display */ : st.overlay ? st.overlay : st.view === 'projekt' ? 'projekt' /* App: Ansicht PROJEKT zeigt die Projekt-Liste (Lauf 6) */ : st.view === 'setup' ? 'setup' /* Lauf 9: Stellung SETUP */ : (!st.ovHide && st.padMode === 'sound' ? 'sound' : (!st.ovHide && st.padMode === 'spurfx' ? 'spurfx' : (!st.ovHide && st.padMode === 'master' && (!st.masterSeite || (st.masterSeite !== 'hall' && st.masterSeite !== 'echo') /* F11: bei einem Pedal bleibt die Liste der Summen-Effekte stehen */) ? 'master' : null)));
  const playPos = pos(tr);
  const keyRoot = ROOTS[st.root];
  // Lauf 9, T6: Pad-Töne aus der Tonart des Projekts.
  const padM = function (i: number) { return padTon(i, st.root, st.scale); };
  // Lichtsprache (Willi 2026-10-31, gilt für SPIEL und AKKORD; Vorbild Push „In Key“ und Scaler): orange = liegt auf dem
  // Step am Cursor, blassorange = beste Wahl, Rahmen = geht auch, hell = passt zur Tonart. In SPIEL ist die beste Wahl
  // der Akkord, der gerade auf einer anderen Spur des Teils klingt (laufend an der Abspielstelle, gestoppt am Cursor;
  // je Spur mit ihrem Tempo-Faktor); ROOT ist sein Grundton (Bass-Vorschlag, Willi 2026-10-29). Ohne Akkord gilt der
  // Dreiklang der Tonart mit ihrem Grundton.
  const FAK = [0.5, 1, 2]; let lichtAkk = null as { c: number; w: AkkordWahl; tune: number } | null;
  const jetztG = st.playing ? tPos : cur / FAK[tr.tf === undefined ? 1 : tr.tf] /* ½× ist tf 0 (Befund 7) */;
  T.forEach(function (t, i) {
    if (lichtAkk || i === st.sel || ART[i] === 'schlag' || ART[i] === 'vocals' || !audible(i)) return;
    const o = owners(t.notes), k = st.playing && st.steps ? st.steps[i] : Math.floor(jetztG * FAK[t.tf === undefined ? 1 : t.tf] + 1e-9);
    const j = o[((k % t.len) + t.len) % t.len], n = j !== undefined ? t.notes[j] : null;
    // Die erste Akkord-Spur zählt (zwei verschiedene Akkorde an einer Stelle sind selten).
    if (n && n.akk) lichtAkk = { c: n.akk.c, w: akkordWerte(n, AKKORD_GRUND), tune: (t.form && t.form.tune) || 0 };
  });
  const pcVon = function (m: number, d?: number) { return ((m + (d || 0)) % 12 + 12) % 12; };
  const lichtGrund = lichtAkk ? pcVon(akkordGrundton(lichtAkk.c, AKKORD_GRUND, st.root, st.scale), lichtAkk.tune) : st.root % 12, lichtToene: Record<number, boolean> = {};
  (lichtAkk ? akkordToene(lichtAkk.c, lichtAkk.w, st.root, st.scale) : dreiklangToene(st.root, st.scale)).forEach(function (m) { lichtToene[pcVon(m, lichtAkk ? lichtAkk.tune : 0)] = true; });
  const lichtName = lichtAkk ? akkordName(lichtAkk.c, st.root, st.scale) : akkordName(0, st.root, st.scale);
  // Hotfix B44: Auf einer Melodie-Spur zeigen Raster und Display den Ton, der klingt (ein Restzuschlag nach Klangwechsel).
  const klingender = function (n: Note): Note { return ART[st.sel] === 'melodie' ? zuschlaegeEinrechnen(n) : n; };
  const role = function (m: number) {
    const hier = curNote && klingender(curNote).toene.indexOf(m) >= 0, pc = m % 12;
    if (hier) return 'hier';
    if (pc === lichtGrund) return 'root';
    return lichtToene[pc] ? 'best' : 'scale';
  };
  // ---------- Display: SPUR ----------
  // Lauf 16 (Regel 10): Auf einer Vocals-Spur zeigt das Raster die Wellenform des aktiven Takes — je Step zwei Balken
  // in der Zeit, in der die Spur läuft (ohne Dehnen: bei anderem Tempo endet ein Take früher bzw. reicht über das
  // Spurende hinaus und wird dort abgeschnitten). Die Abspielstelle ist der laufende Step wie bei jeder Spur.
  let vw = null as ((idx: number, haelfte: number) => number) | null;
  if (vocals) {
    const lv = takesVon(st, st.teil, st.sel), bild = lv.aktiv !== null && lv.ids[lv.aktiv] ? self.takeBild(lv.ids[lv.aktiv] as string) : null;
    if (bild && bild.sekunden > 0 && bild.spitzen && bild.spitzen.length) {
      const stepSek = 60 / st.bpm / 4 / FAK[tr.tf === undefined ? 1 : tr.tf], nSp = bild.spitzen.length;
      // V2: Die Wellenform steht dort, wo der Take mit OFFSET und FINE klingt.
      const tvw = takeVersatz(st, st.teil, st.sel), vSek = tvw[0] * stepSek + tvw[1] / 1000;
      vw = function (idx: number, haelfte: number) {
        const tRoh = (idx + haelfte / 2) * stepSek - vSek, t0 = Math.max(0, tRoh), t1 = Math.min(tRoh + stepSek / 2, bild.sekunden);
        if (idx >= tr.len || t0 >= bild.sekunden || t1 <= 0) return 0;
        const a = Math.floor(t0 / bild.sekunden * nSp), b = Math.max(a + 1, Math.ceil(t1 / bild.sekunden * nSp)); let m = 0;
        for (let k = a; k < b && k < nSp; k++) m = Math.max(m, bild.spitzen[k]);
        return m;
      };
    }
  }
  const rows = [];
  for (let r = 0; r < 8; r++) {
    const groups = [];
    for (let g = 0; g < B / 4; g++) {
      const cells: Zelle[] = [];
      for (let c = 0; c < 4; c++) {
        (function (idx, c) {
          const o = own[idx], isCur = idx === cur, isPlay = st.playing && idx === playPos, sh = [];
          if (isCur) sh.push(S.cursorRahmen);
          if (isPlay && !isCur) sh.push(S.laufStrich(F.displayHell));
          const w1 = vw ? vw(idx, 0) : 0, w2 = vw ? vw(idx, 1) : 0;
          const cell: Zelle = { label: 'Bar ' + (Math.floor(idx / B) + 1) + ' step ' + (idx % B + 1), bg: c === 0 ? F.zelleTakt : F.zelle, shadow: sh.length ? sh.join(', ') : 'none',
            tickDisplay: 'none', tickTop: 0, tl: 2, tr: 2, tb: 'auto', wd: 'none', wa: 0, wb: 0, waH: 0, wbH: 0, tickColor: F.displayHell, tickBg: F.displayHell, mx: 0, lockD: 'none', condT: '', gDisplay: 'none', gTop: 0, gAng: 0, pick: function () { self.setState({ cursor: idx }); } };
          if (w1 > 0.005 || w2 > 0.005) {
            cell.wd = 'block';
            cell.wa = Math.max(1, w1 * 15).toFixed(1); cell.waH = (Math.max(1, w1 * 15) / 2).toFixed(1);
            cell.wb = Math.max(1, w2 * 15).toFixed(1); cell.wbH = (Math.max(1, w2 * 15) / 2).toFixed(1);
          }
          // Automation L6: ein leerer Step mit Locks zeigt nur den Lock-Punkt.
          if (tr.tl && tr.tl[idx] && Object.keys(tr.tl[idx]).length) cell.lockD = 'block';
          if (o !== undefined) {
            const n = klingender(notes[o] as Note), last = idx === o + n.len - 1;
            cell.tickDisplay = 'block'; cell.tickTop = tickTop(n.toene[0], oktaveVon(st, st.sel)).toFixed(1); cell.tl = idx === o ? 2 : 0; cell.tr = last ? 2 : (c === 3 ? -5 : -2);
            cell.tickColor = o === curStart ? OR : F.displayHell;
            cell.tickBg = idx === o && (n.rat as number) > 1 ? S.ratchet(cell.tickColor, n.rat as number) : cell.tickColor;
            if (idx === o) { cell.mx = ((n.mik as number) / 100 * 8).toFixed(1); cell.lockD = Object.keys(locksAn(tr, idx)).length ? 'block' : 'none'; cell.condT = COND_MARK[n.cond || 0]; }
            // Lauf 16 (B45): eine Mini-Note zeichnet einen kurzen Strich (1/2, 1/4, 1/8 der Zelle).
            if (miniBruch(n, ART[st.sel] === 'schlag')) cell.tb = 'max(1px, calc((100% - 4px) / ' + miniBruch(n) + '))';
            // Hinter einer Mini-Note hält keine Stimme mehr: kein Gleiten, keine Schräge (Motor: nur gehaltene Stimmen gleiten).
            if (idx === o && n.g > 0 && own[o - 1] !== undefined && !miniBruch(notes[own[o - 1]] as Note, ART[st.sel] === 'schlag')) {
              const pt = tickTop(klingender(notes[own[o - 1]] as Note).toene[0], oktaveVon(st, st.sel)) + 1, ct = tickTop(n.toene[0], oktaveVon(st, st.sel)) + 1;
              cell.gDisplay = 'block'; cell.gTop = pt.toFixed(1); cell.gAng = (Math.atan2(ct - pt, 8) * 180 / Math.PI).toFixed(1); cell.tl = 7;
            }
          }
          cells.push(cell);
        })(r * B + g * 4 + c, c);
      }
      groups.push({ cells: cells });
    }
    rows.push({ takt: r, num: String(r + 1), numColor: r === curBar ? OR : F.displayGrau, opacity: r * B >= tr.len ? 0.3 : 1, groups: groups });
  }
  // ---------- Display: Bild der FORMEN (Lauf 9, T11; Wellenform seit Lauf 8, B12; Vorbild Digitakt/MPC/Digitone) ----------
  // SAMPLE: Wellenform mit Ausschnitt und Hüllkurve; HÜLLKURVE: ADSR; FILTER: Kurve über 20 Hz … 20 kHz; BEWEGUNG:
  // zwei LFO-Schritte. Die Kurven rechnen wie der Motor. Lauf 12 (B38, Willi): auch DRECK und STIMME haben ein Bild —
  // das Display bleibt in allen sechs Abschnitten beim Bild. Ohne Motor keine Balken.
  let welle = null as Formbild | null, fo = formEinsetzen(tr.form); const ab = st.formAb || 0;
  let dk = tr.knobs.DECAY === undefined ? 100 : tr.knobs.DECAY; const t60 = dk >= 100 ? null : 0.05 * Math.pow(120, dk / 100);
  if (st.padMode === 'formen' && !overlay && st.view === 'spur' && !vocals /* Lauf 16 (Regel 13): VOCALS · OHNE FORMEN */) welle = formbild(self, st, fo, t60, ab, ART);
  // ---------- Display: MASTER · HALL / ECHO (Lauf 12, T5, Regel D12; Vorbild Hall-/Delay-Seiten mit Kurve an Elektron und
  // TE) — HALL: Nachhall als Hüllkurve über die Zeit (VORVERZÖGERUNG als Lücke, PEGEL als Höhe), grau die Höhen, die mit
  // DÄMPFUNG schneller abklingen; ECHO: die Wiederholungen über zwei Takte, bei PING-PONG abwechselnd hell (links) und
  // grau (rechts).
  if (st.padMode === 'master' && (st.masterSeite === 'hall' || st.masterSeite === 'echo') && !overlay && st.view === 'spur') welle = raumbild(st);
  // ---------- Display: MIX (Lauf 9, T12; Lauf 12, T6, Regel E16): 16 Säulen = echter Pegel der Spur (dBFS, −48 … 0),
  // Strich = Stellung ihres LAUTST.-Reglers auf derselben Skala, kurzer Strich darüber = Spitzenwert; gewählte Spur
  // orange, stumm gedämpft ----------
  let mix = null;
  if (st.padMode === 'mix' && !overlay && st.view === 'spur') {
    const pegelSpuren = st.pegel ? st.pegel.spuren : [];
    mix = T.map(function (t, i) {
      const p = pegelSpuren[i], h = p ? pegelHoehe(p.a) : 0, fader = t.vol > 0 ? 39 - pegelHoehe(40 * Math.log10(t.vol / 100)) : 39;
      return { x: (i * 100 / 16 + 0.9).toFixed(2), b: (100 / 16 - 1.8).toFixed(2), y: (39 - h).toFixed(2), h: h.toFixed(2),
        strich: fader.toFixed(2), spitze: p && p.s > PEGEL_MIN ? (39 - pegelHoehe(p.s)).toFixed(2) : null,
        farbe: i === st.sel ? 'wahl' : (audible(i) ? 'an' : 'aus') };
    });
  }
  // MASTER (Regel E17): Summenpegel links/rechts oben im Display, Eingriff des Schutz-Limiters, „ZU LAUT“.
  let summe = null;
  if (st.padMode === 'master' && (overlay === 'master' || (st.masterSeite && !overlay && st.view === 'spur'))) {
    const ps2 = st.pegel || { l: PEGEL_MIN, r: PEGEL_MIN, sl: PEGEL_MIN, sr: PEGEL_MIN, eingriff: 0, zuLaut: false };
    const anteil = function (d: number) { return (pegelHoehe(d) / 36 * 100).toFixed(1); };
    // Links bleibt nur das Nötigste stehen, damit Pegel und Meldung in die Zeile passen (Nachweisbild master-zu-laut).
    const kurz = st.masterSeite === 'hall' ? 'REVERB ' + zeitText(nachhallSek(self.summeWert('rg', Object.assign({}, RAUM_GRUND, st.raum).g))) : st.masterSeite === 'echo' ? 'ECHO ' + ECHO_ZEITEN[Object.assign({}, ECHO_GRUND, st.echoW).z] : 'BUS ' + (st.masterFx || []).length + '/' + MASTER_PLAETZE;
    summe = { l: anteil(ps2.l), r: anteil(ps2.r), sl: anteil(ps2.sl), sr: anteil(ps2.sr), links: kurz,
      text: ps2.zuLaut ? 'TOO LOUD' : ps2.eingriff >= 0.5 ? 'LIMIT −' + ps2.eingriff.toFixed(1) + ' DB' : '', laut: !!ps2.zuLaut };
  }
  // F12: Solange das Feld des Rundgangs offen ist, zeigen Listen, ALL und SONG nur so viele Zeilen, wie über dem Feld
  // Platz haben, und die gewählte Zeile steht darin: Das Feld verdeckt nie, was gerade gewählt ist (Willi 2026-11-28).
  const tourOffen = !!st.tourFrage || !!st.xmasFrage || !!st.tourWeiterFrage || (!!st.tour && !st.tourKlein);
  // ---------- Display: ALLE ----------
  const alleRows = T.map(function (t, i) {
    const p = pos(t), barStart = Math.floor(p / B) * B, o2 = owners(sichtbareNoten(t)), cells = [];
    for (let k = 0; k < B; k++) {
      const idx = barStart + k, inLen = idx < t.len, on = inLen && o2[idx] !== undefined, isP = st.playing && idx === p;
      cells.push({ ml: k > 0 && k % 4 === 0 ? 3 : 0, bg: !inLen ? 'transparent' : (i === st.sel ? (on ? F.displayGrund : F.alleWahlLeer) : (on ? (ART[i] === 'schlag' ? F.displayHell : F.alleMelo) : (k % 4 === 0 ? F.zelleTakt : F.zelle))), shadow: isP && inLen ? S.laufStrich(i === st.sel ? F.displayGrund : F.displayHell) : S.keiner });
    }
    // Zwischenhalt Lauf 10, Befund 8: die Spurlänge in eigener Spalte, die nie gekürzt wird (lange Ordnernamen nur mit „…“).
    return { label: String(i + 1).padStart(2, '0') + ' ' + NAMEN[i], laenge: t.len % B ? '/' + t.len : '', flag: st.solo[i] ? 'S' : (TL.mute[i] ? 'M' : ''),
      aria: 'Open track ' + (i + 1), wahl: i === st.sel, cells: cells, opacity: audible(i) ? 1 : 0.35,
      bg: i === st.sel ? F.displayHell : 'transparent', fg: i === st.sel ? F.displayGrund : (ART[i] === 'leer' ? F.leerSchrift : F.displayHell),
      pick: function () { self.setState({ sel: i, view: 'spur', kitWahl: null }); } };
  });
  // Beim Vorhören in der Tour (Schritt mit `wandern`) blättert das Fenster mit jedem Takt weiter: 1–7, 8–14, 10–16
  // (Willi, Build 58: man sah nur die Spuren 1 bis 7).
  const tourJetzt = st.tour ? TOUREN[st.tour.t].schritte[st.tour.i] : null;
  const alleWandern = tourOffen && !!tourJetzt && !!tourJetzt.wandern && !!st.playing;
  const alleAb = !tourOffen ? 0 : alleWandern ? [0, 7, alleRows.length - 7][Math.floor(tPos / B) % 3] : Math.max(0, Math.min(st.sel - 3, alleRows.length - 7));
  const allRows = tourOffen ? alleRows.slice(alleAb, alleAb + 7) : alleRows;
  // ---------- Display: SONG (Lauf 9: Liste der Teile) ----------
  function teilWaehlen(i: number) {
    if (i < 0 || i >= st.teile.length) return;
    const nr = (st.teilNr || 0) + 1;
    if (st.playing) self.setState({ queued: i === st.teil ? null : i, teilNr: nr, tSel: i });
    else self.setState(Object.assign(self.teilPatch(i), { queued: null, teilNr: nr }));
  }
  const takteJe = st.teile.map(function (_x, i) { return self.teilLaenge(i) / B; }); let totalBars = 0;
  takteJe.forEach(function (n) { totalBars += n; });
  const tZeilen = tourOffen ? 3 : 6, tTop = Math.max(0, Math.min(st.tSel - (tourOffen ? 1 : 2), st.teile.length - tZeilen));
  const blocks = st.teile.slice(tTop, tTop + tZeilen).map(function (_x, k) {
    const j = tTop + k, isSel = j === st.tSel, isPlay = st.playing && j === st.teil;
    return { n: String(j + 1).padStart(2, '0'), name: teilNameVon(st, j) + (st.queued === j ? ' · NEXT' : ''), reps: takteJe[j] + ' B' /* Spalte so schmal wie „×64“ */,
      wahl: isSel, bg: isSel ? F.displayHell : 'transparent', fg: isSel ? F.displayGrund : F.displayHell, prog: isPlay ? ((tPos % tLaenge) / tLaenge * 100).toFixed(1) : 0,
      pick: function () { self.setState({ tSel: j }); } };
  });
  // ---------- Regler-Seiten ----------
  // App (Lauf 6): In der Ansicht PROJEKT zeigt MODUS die Projekt-Regler (in SETUP die Geräte-Regler), vor der Pad-Funktion.
  const modusPage = st.view === 'setup' ? 'setup' : st.view === 'projekt' ? 'projekt' : (MODUS_OF[st.padMode] || 'projekt' /* F15 (Willi 2026-11-27): Hat die Funktion keine eigene MODUS-Seite, stehen dort TEMPO · SWING · METRONOME · TIME SIG wie in PROJECT — MODUS ist nie mehr leer */);
  const slotPage = PAGES_FIXED.indexOf(st.page) >= 0 ? st.page : 'klang';
  // Lauf 17 (Regel 16), Lauf 18 (R1, R2): Die Regler-Seite eines Stimm-Effekts steht vor der SEITE, solange SPUR-FX auf
  // ihrer Spur läuft; die REC-Seite steht vor beiden.
  // F11: das Pedal, dessen Regler in MASTER offen sind.
  const masterPedal = st.masterSeite && st.masterSeite !== 'hall' && st.masterSeite !== 'echo' ? pedalVon(st.masterSeite) : null;
  // F11: ebenso die Regler-Seite eines Pedals (auf der Spur oder auf allen Drums zusammen).
  const fxSeite = st.fxSeite && st.fxSeite.spur === st.sel && st.padMode === 'spurfx' && (istVocals(st.tracks[st.sel].sound) || pedalPreset(st.fxSeite.name) || pedalDrums(st.fxSeite.name)) ? st.fxSeite : null;
  const page = st.recSeite ? 'rec' : fxSeite ? 'stimmfx' : (slotPage === 'modus' ? (modusPage || 'leer') : slotPage);
  // App (Lauf 8, B12, Willi): Im KIT-Modus bearbeiten KLANG und NOTE den gewählten Slot (MODUS = 'kit').
  // Automation L3/L4 (Willi 2026-10-25, Vorbild Elektron Live- und Grid-Aufnahme): Mit REC schreibt ein Dreh an einem
  // lockbaren Regler einen Lock auf den Step der gewählten Spur, der gerade spielt (PLAY) bzw. unter dem Cursor steht
  // (Stand). Die Regler zeigen die Werte dieses Steps; der Grundwert bleibt.
  const lockStep = self.lockStep(page, playPos), trGrund = tr, foGrund = fo, dkGrund = dk;
  // B5 (Willi 2026-11-27): Läuft der Beat ohne REC, zeigen dieselben Regler die aufgenommene Bewegung und laufen mit.
  const mitlauf = lockStep === null && st.playing && !st.rec && !st.takeAufn && !st.aufnahme && LOCK_SEITEN.indexOf(page) >= 0 ? playPos : null;
  const sichtStep = lockStep !== null ? lockStep : mitlauf;
  if (sichtStep !== null) { tr = lockSicht(tr, lockStep !== null ? self.lockWerte(tr, lockStep) : locksAn(tr, sichtStep)); fo = formEinsetzen(tr.form); dk = tr.knobs.DECAY === undefined ? 100 : tr.knobs.DECAY; }
  let encDefs: ReglerDef[]; const dash = function (ks: string[]): ReglerDef[] { return ks.map(function (k): ReglerDef { return [k, '—', 0, 0, 1, function () {}]; }); };
  // Menge des Effekts auf Platz `i` der gewählten Spur, 0–100 % (MODUS in SPUR-FX und MENGE der Stimm-Effekte, Lauf 17).
  const mengeRegler = function (label: string, i: number): ReglerDef {
    let m = (tr.chainMenge || [])[i];
    if (m === undefined) m = 100;
    return [label, m + '%', m, 0, 100, function (v: number) { self.updTrack(st.sel, function (t) { const mg = (t.chainMenge || []).slice(); while (mg.length < t.chain.length) mg.push(100); mg[i] = v; t.chainMenge = mg; }); }];
  };
  const einmalSchlag = ART[st.sel] === 'schlag'; // App (Prüfbefund 5): Kit-/FX-Teil auf der gewählten Spur
  // Hotfix B44 (H5): Oktave und TONHÖHE als Zuschlag auf jeder Spur, die keine Melodie spielt (Drum, FX, leer) — dieselbe
  // Frage wie `melodieOhneZuschlag` (Gegenprüfung, Befund 4).
  const zuschlagSpur = ART[st.sel] !== 'melodie';
  // Hotfix B44 (H3/H4, Willi 2026-10-20): Auf Melodie-Spuren rücken TONHÖHE (je Raste ein Halbton) und OKTAVE (je Raste
  // zwölf) die Töne des Steps selbst — gespeichert und angezeigt, als wären sie so gelegt; kein Zuschlag, kein Lock-Punkt.
  // Ein Akkord rückt mit allen Tönen und ist danach ein gewöhnlicher Step (sonst rechneten UMKEHRUNG/LAGE ihn zurück).
  // An den Grenzen des klingenden Bereichs (`tonBereich`) bleibt die Note stehen. Der Regler zeigt den tiefsten Ton.
  const rueckRegler = function (name: string): ReglerDef {
    const bereich = tonBereich(tr.sound, st.sel), lo = bereich[0], hi = bereich[1];
    // Trägt die Note noch einen Zuschlag (nach einem Klangwechsel), gilt der Ton, der klingt; die erste Drehung rechnet ihn ein.
    const basis = zuschlaegeEinrechnen(curNote as Note), tief = Math.min.apply(null, basis.toene), hoch = Math.max.apply(null, basis.toene);
    const frisch = function () { const n = self.state.tracks[st.sel].notes[curStart as number]; return n && zuschlaegeEinrechnen(n); };
    const jetzt = function () { const n = frisch(); return n ? Math.min.apply(null, n.toene) : tief; };
    const ruecken = function (d: number) {
      const n = frisch(), neu = n && toeneRuecken(n.toene, d, bereich);
      if (!n || !neu) return;
      notePatch({ toene: neu, akk: null, oct: 0, lk: n.lk });
    };
    const okt = function (m: number) { return Math.floor(m / 12) - 1; };
    if (name === 'OCTAVE') {
      const runter = tief >= lo ? Math.floor((tief - lo) / 12) : 0, rauf = hoch <= hi ? Math.floor((hi - hoch) / 12) : 0;
      return ['OCTAVE', tonName(tief).join(''), okt(tief), okt(tief) - runter, okt(tief) + rauf, function (v: number) { ruecken(12 * (v - okt(jetzt()))); }];
    }
    return ['PITCH', tonName(tief).join(''), tief, Math.min(lo, tief), Math.max(hi - (hoch - tief), tief), function (v: number) { ruecken(v - jetzt()); }];
  };
  // App (Lauf 2, F5 und Prüfbefund M4): Drum-/FX-Schlag klingt VOLL, bis LÄNGE gedreht wird; ganz links = wieder VOLL.
  // Lauf 16 (B45, M1–M3, Vorbild Digitone): unter 1 ST liegen 1/8, 1/4, 1/2 ST — Stufen Melodie 0–2 Mini, 3… = 1–32 ST;
  // Drums 0 = VOLL, 1–3 Mini, 4… = 1–32 ST. Gespeichert wird wie bisher `len` (+ `gekuerzt`), dazu `bruch` (musik.ts).
  const laengeRegler = function (n: Note): ReglerDef {
    const basis = einmalSchlag ? 1 : 0, m = BRUECHE.length, b = miniBruch(n, einmalSchlag), voll = einmalSchlag && !n.gekuerzt;
    const stufe = voll ? 0 : b ? basis + (BRUECHE as readonly number[]).indexOf(b) : basis + m + n.len - 1;
    return ['LENGTH', voll ? 'FULL' : b ? '1/' + b + ' STP' : n.len + ' STP', stufe, 0, basis + m + 31, function (v: number) {
      const k = v - basis, kurz = einmalSchlag ? { gekuerzt: true } : {};
      if (k < 0) notePatch({ len: 1, gekuerzt: false });
      else notePatch(Object.assign(k < m ? { len: 1, bruch: BRUECHE[k] } : { len: k - m + 1 }, kurz));
    }];
  };
  if (page === 'note') {
    encDefs = curNote ? [
      laengeRegler(curNote),
      ['GLIDE', curNote.g ? curNote.g + '' : 'OFF', curNote.g, 0, 10, function (v: number) { notePatch({ g: v }); }],
      ['VELO', curNote.v + '', curNote.v, 1, 127, function (v: number) { notePatch({ v: v }); }],
      zuschlagSpur
        ? ['OCTAVE', (curNote.oct > 0 ? '+' : '') + curNote.oct, curNote.oct, -2, 2, function (v: number) { notePatch({ oct: v }); }]
        : rueckRegler('OCTAVE')
    ] : dash(['LENGTH', 'GLIDE', 'VELO', 'OCTAVE']);
  } else if (page === 'timing' && vocals) {
    // V2 (Willi 2026-11-16; Vorbild MPC „Shift Timing“, Startpunkt eines Samples bei Elektron): OFFSET schiebt den
    // aktiven Take in Sechzehnteln der Spur früher oder später, FINE in ms; jeder Take hat seinen eigenen Versatz.
    const lt = takesVon(st, st.teil, st.sel), tid = lt.aktiv !== null ? lt.ids[lt.aktiv] : null, tv = takeVersatz(st, st.teil, st.sel);
    const versetzen = function (k: 0 | 1) { return function (v: number) { self.takeVersetzen(k, v); }; };
    encDefs = tid ? ([
      ['OFFSET', tv[0] ? (tv[0] > 0 ? '+' : '') + tv[0] + '/16' : '0', tv[0], -tr.len, tr.len, versetzen(0)],
      ['FINE', (tv[1] > 0 ? '+' : '') + tv[1] + ' MS', tv[1], -VERSATZ_MS, VERSATZ_MS, versetzen(1)]
    ] as ReglerDef[]).concat(dash(['—', '—'])) : dash(['OFFSET', 'FINE', '—', '—']);
  } else if (page === 'timing') {
    encDefs = curNote ? [
      ['RATCHET', curNote.rat + '×', curNote.rat as number, 1, 4, function (v: number) { notePatch({ rat: v }); }],
      ['MICRO', ((curNote.mik as number) > 0 ? '+' : '') + curNote.mik + '%', curNote.mik as number, -50, 50, function (v: number) { notePatch({ mik: v }); }],
      ['CONDITION', CONDS[curNote.cond as number], curNote.cond as number, 0, CONDS.length - 1, function (v: number) { notePatch({ cond: v }); }],
      ['CHANCE', curNote.prob + '%', curNote.prob, 0, 100, function (v: number) { notePatch({ prob: v }); }]
    ] : dash(['RATCHET', 'MICRO', 'CONDITION', 'CHANCE']);
  } else if (page === 'lock') {
    // Lock-Wert ganz links = kein Lock (Step folgt der Spur)
    const lockDef = function (n: Note, key: string, name: string, lo: number, hi: number, fmt: (v: number) => string): ReglerDef {
      const alt = (n.lk as Lk)[key], val = alt !== undefined ? alt : lo - 1;
      return [name, alt !== undefined ? fmt(val) : '—', val, lo - 1, hi, function (v: number) { const lk = Object.assign({}, n.lk); if (v < lo) delete lk[key]; else lk[key] = v; notePatch({ lk: lk }); }];
    };
    encDefs = curNote ? [
      lockDef(curNote, 'f', 'DJ FILTER', 0, 100, String), lockDef(curNote, 'd', 'DECAY', 0, 100, String), lockDef(curNote, 'h', 'REVERB', 0, 100, String),
      // H5: Auf Drum- und FX-Spuren bleibt TONHÖHE ein Lock für diesen Step (±12, oranger Punkt).
      zuschlagSpur ? lockDef(curNote, 't', 'PITCH', -12, 12, function (v: number) { return (v > 0 ? '+' : '') + v; }) : rueckRegler('PITCH')
    ] : dash(['DJ FILTER', 'DECAY', 'REVERB', 'PITCH']);
  } else if (page === 'rec') {
    encDefs = [
      ['QUANTIZE', st.korr + '%', st.korr, 0, 100, function (v: number) { self.setState({ korr: v }); }],
      ['MODE', st.recMode ? 'REPLACE' : 'OVERDUB', st.recMode, 0, 1, function (v: number) { self.setState({ recMode: v }); }],
      // App (Lauf 7, T8): ein Wert mit SETUP → VORZÄHLER.
      ['COUNT-IN', SETUP_ITEMS[SETUP_VORZ].v[st.setup[SETUP_VORZ]], st.setup[SETUP_VORZ], 0, 2, function (v: number) { const x = st.setup.slice(); x[SETUP_VORZ] = v; self.setState({ setup: x }); }],
      ['REC LENGTH', REC_LEN[st.recLen], st.recLen, 0, REC_LEN.length - 1, function (v: number) { self.setState({ recLen: v }); }]
    ];
  } else if (page === 'spur') {
    encDefs = [
      ['LENGTH', tr.len + ' STP', tr.len, 1, 8 * B /* höchstens 8 Takte (T14) */, function (v: number) { self.updTrack(st.sel, function (t) { t.len = v; }); }],
      ['SPEED', TEMPO_F[tr.tf], tr.tf, 0, 2, function (v: number) { self.updTrack(st.sel, function (t) { t.tf = v; }); }],
      ['LEVEL', tr.vol + '', tr.vol, 0, 100, function (v: number) { self.updTrack(st.sel, function (t) { t.vol = v; }); }],
      ['—', '', 0, 0, 1, noop] /* Lauf 9, T7: FOLGT AKK. entfällt (Akkorde sind echte Noten) */
    ];
  } else if (page === 'stimmfx') {
    // Lauf 17 (Regel 16): die Einstellungen des gewählten Stimm-Effekts. MENGE ist die Menge seines Platzes — derselbe
    // Wert wie auf MODUS (eine Quelle); ist der Effekt aus, zeigt sie „—“ (die übrigen Werte bleiben einstellbar).
    const fxs = fxSeite as { spur: number; name: string };
    const sw = stimmWerte(tr), ci = tr.chain.indexOf(fxs.name);
    const setz = function (k: keyof StimmFx) { return function (v: number) { self.updTrack(st.sel, function (t) { const x = Object.assign({}, t.stimmFx); x[k] = v; t.stimmFx = x; }); }; };
    const mengeR: ReglerDef = ci < 0 ? ['AMOUNT', '—', 0, 0, 100, noop] : mengeRegler('AMOUNT', ci);
    const strichR: ReglerDef = ['—', '', 0, 0, 1, noop];
    const ped = pedalPreset(fxs.name) || pedalDrums(fxs.name);
    if (ped) {
      // F11 (Regel P4): die drei Regler des Pedals und MIX. Auf der Spur ist MIX die Menge des Platzes (aus: „—“), auf
      // allen Drums zusammen der eigene MIX (0 = aus).
      // B3 (Rest): Auf der Spur nehmen die Regler wie jeder Spur-Regler auf (Locks auf ihren Steps). Auf allen Drums
      // zusammen gehören die Bewegungen zum Teil (Summen-Bahn, wie GLUE).
      const alle = !pedalPreset(fxs.name), pci = tr.chain.indexOf(ped.preset);
      const pw = alle ? pedalWerte(st.pedaleDrums, ped.id).map(function (g, k) { return self.summeWert(pedalLock(ped.id, k, 'drums'), g); }) : pedalWerte(tr.pedale, ped.id);
      const ps = function (k: number) {
        return function (v: number) {
          if (alle) self.summeDreh(pedalLock(ped.id, k, 'drums'), v, ped.regler[k] || '', function () { const satz = Object.assign({}, self.state.pedaleDrums), x = pedalWerte(satz, ped.id); x[k] = v; satz[ped.id] = x; self.setState({ pedaleDrums: satz }); });
          else self.updTrack(st.sel, function (t) { const satz = Object.assign({}, t.pedale), x = pedalWerte(satz, ped.id); x[k] = v; satz[ped.id] = x; t.pedale = satz; });
        };
      };
      const dm = self.summeWert(drumMixLock(ped.id), st.drumPedal[ped.id] || 0);
      const mixR: ReglerDef = alle
        ? ['MIX', dm ? dm + '%' : 'OFF', dm, 0, 100, function (v: number) { self.summeDreh(drumMixLock(ped.id), v, 'MIX', function () { const jetzt = self.state; self.setState(Object.assign({ drumPedal: Object.assign({}, jetzt.drumPedal, { [ped.id]: v }) }, v > 0 ? { drumPedalMerk: Object.assign({}, jetzt.drumPedalMerk, { [ped.id]: v }) } : null)); }); }]
        : pci < 0 ? ['MIX', '—', 0, 0, 100, noop] : mengeRegler('MIX', pci);
      encDefs = [0, 1, 2].map(function (k): ReglerDef { const n = ped.regler[k]; return n ? [n, ped.zeigen[k](pw[k]), pw[k], 0, 100, ps(k)] : strichR; }).concat([mixR]);
    } else if (fxs.name === 'Tune') {
      encDefs = [['SPEED', sw.tempo + '%', sw.tempo, 0, 100, setz('tempo')], mengeR, strichR, strichR];
    } else if (fxs.name === 'Harmony') {
      // H3 (Fixes nach Build 30): TÖNE VON — Stufe 0 = TONART, danach die Melodie-Spuren wie beim VOCODER.
      const hkand = vocoderKandidaten(st, st.sel), hq = harmonieQuelle(st, st.sel);
      const hvonR: ReglerDef = ['SOURCE', hq === null ? 'KEY' : 'TRACK ' + String(hq + 1).padStart(2, '0'), hq === null ? 0 : hkand.indexOf(hq) + 1, 0, hkand.length,
        function (v: number) { self.updTrack(st.sel, function (t) { const x = Object.assign({}, t.stimmFx); if (v > 0) x.hvon = hkand[v - 1]; else delete x.hvon; t.stimmFx = x; }); }];
      encDefs = [['INTERVAL', INTERVALLE_KURZ[sw.intervall], sw.intervall, 0, INTERVALLE.length - 1, setz('intervall')], mengeR, hvonR, strichR];
    } else {
      const kand = vocoderKandidaten(st, st.sel), vq = vocoderQuelle(st, st.sel);
      // Gegenprüfung V5: Ohne Spur mit Noten steht der Regler auf einer eigenen Stufe „—“ vor der ersten Melodie-Spur (die
      // erste Raste wählt sie, nicht die zweite).
      const vonR: ReglerDef = !kand.length ? ['SOURCE', '—', 0, 0, 1, noop]
        : vq === null ? ['SOURCE', '—', -1, -1, kand.length - 1, function (v: number) { if (v >= 0) setz('von')(kand[v]); }]
        : ['SOURCE', 'TRACK ' + String(vq + 1).padStart(2, '0'), kand.indexOf(vq), 0, kand.length - 1, function (v: number) { setz('von')(kand[v]); }];
      encDefs = [vonR, ['TONE', sw.klang + '%', sw.klang, 0, 100, setz('klang')], ['DRY', sw.mischung + '%', sw.mischung, 0, 100, setz('mischung')], mengeR];
    }
  } else if (page === 'spurfx') {
    // App (Willi, Lauf 5): Regler 1–3 = Menge von Effekt 1–3 der gewählten Spur, 0–100 %.
    encDefs = [0, 1, 2].map(function (i): ReglerDef {
      if (!tr.chain[i]) return ['FX ' + (i + 1), '—', 0, 0, 100, noop];
      return mengeRegler('FX ' + (i + 1), i);
    }).concat(st.sel < 8 && self.props.spurFx ? [(function (): ReglerDef {
      // B4: GLUE gilt für alle Drums zusammen — seine Bewegung gehört zum Teil (Summen-Bahn), nicht zur Spur.
      const kl = self.summeWert('kl', st.drumKleber);
      return ['GLUE', kl ? kl + '%' : 'OFF', kl, 0, 100, function (v: number) { self.summeDreh('kl', v, 'GLUE', function () { self.setState(v > 0 ? { drumKleber: v, kleberMerk: v } : { drumKleber: 0 }); }); }];
    })()] /* App: Regler 4 = Drums zusammenkleben (Lauf 6); die Menge merkt sich das Pad (Lauf 7) */ : dash(['—']));
  } else if (page === 'formen' && vocals) {
    encDefs = dash(['SHAPE', 'SHAPE', 'SHAPE', 'SHAPE']); // Lauf 16 (Regel 13): eine Vocals-Spur hat keine FORMEN
  } else if (page === 'formen') {
    // Lauf 9, T11 (Willi): die vier Werte des gewählten Abschnitts. DECAY ist der KLANG-DECAY (eine Quelle).
    // Ein Regler bricht die GRUNDSTELLUNG-Nachfrage ab (Zwischenhalt 2, Befund 10).
    const fw = fo, fs = function (k: string) { return function (v: number) { self.updTrack(st.sel, function (t) { const x = formEinsetzen(t.form); x[k] = v; t.form = x; }); if (st.formFrage) self.setState({ formFrage: false }); }; };
    const strich = function (n: string): ReglerDef { return [n, '—', 0, 0, 1, noop]; };
    const formSeiten: ReglerDef[][] = [
      [['START', fw.start + '%', fw.start, 0, 99, fs('start')], ['LENGTH', fw.laenge + '%', fw.laenge, 1, 100, fs('laenge')],
        ['TUNE', (fw.tune > 0 ? '+' : '') + fw.tune, fw.tune, -STIMMUNG_MAX, STIMMUNG_MAX, fs('tune')] /* Hotfix B43 (H2): ±24 */,
        ['REVERSE', fw.rev ? 'ON' : 'OFF', fw.rev, 0, 1, fs('rev')] /* für alle Klänge (Befund 14) */],
      [['ATTACK', zeitText(zeitQuadrat(fw.att)), fw.att, 0, 100, fs('att')],
        // B13 (Effekt-Prüfung, Willi 2026-11-30): DECAY zeigt die Zeit bis zur Stille wie ATTACK und RELEASE.
        ['DECAY', dk >= 100 ? 'NATURAL' : zeitText(decaySek(dk)), dk, 0, 100, function (v: number) { self.updTrack(st.sel, function (t) { t.knobs = Object.assign({}, t.knobs, { DECAY: v }); }); }],
        ['SUSTAIN', dk >= 100 ? '—' /* B13: wirkt erst mit DECAY unter NATURAL */ : fw.sus + '%', fw.sus, 0, 100, fs('sus')], ['RELEASE', fw.rel >= 100 ? 'NATURAL' : zeitText(releaseSek(fw.rel) as number), fw.rel, 0, 100, fs('rel')]],
      [['TYPE', FILTER_TYPEN[fw.typ], fw.typ, 0, 2, fs('typ')], ['CUTOFF', hzText(frequenzHz(fw.freq)), fw.freq, 0, 100, fs('freq')],
        ['RESONANCE', fw.reso + '%', fw.reso, 0, 100, fs('reso')], ['ENV AMT', fw.fenv + '%', fw.fenv, 0, 100, fs('fenv')]],
      [['TARGET', LFO_ZIELE[fw.lziel], fw.lziel, 0, 2, fs('lziel')], ['RATE', st.meter && fw.ltempo < 3 ? ['64 STEPS', '32 STEPS', '16 STEPS'][fw.ltempo] /* B13: in 3/4 und 6/8 ist das kein Takt */ : LFO_TEMPI_N[fw.ltempo], fw.ltempo, 0, LFO_TEMPI_N.length - 1, fs('ltempo')],
        ['DEPTH', fw.ltiefe ? (fw.lziel === 0 ? '±' + Math.round(1200 * lfoTiefe(fw.ltiefe)) + ' CT' /* F27: Vibrato in Cent */ : Math.max(1, Math.round(100 * lfoTiefe(fw.ltiefe))) + '%') : 'OFF', fw.ltiefe, 0, 100, fs('ltiefe')], ['WAVE', LFO_FORMEN[fw.lform], fw.lform, 0, LFO_FORMEN.length - 1, fs('lform')]],
      [['DRIVE', fw.drive ? fw.drive + '%' : 'OFF', fw.drive, 0, 100, fs('drive')], ['BITCRUSH', fw.crush ? fw.crush + '%' : 'OFF', fw.crush, 0, 100, fs('crush')], strich('—'), strich('—')],
      [einmalSchlag ? strich('MONO/POLY') : ['MONO/POLY', ['SOUND', 'MONO', 'POLY'][fw.mono], fw.mono, 0, 2, fs('mono')],
        // GLIDE wirkt nur einstimmig (Befund 16).
        self.einstimmig(st.sel) && !einmalSchlag ? ['GLIDE', fw.glide ? zeitText(glideSek(fw.glide)) : 'OFF', fw.glide, 0, 100, fs('glide')] : strich('GLIDE'),
        ['UNISON', fw.unison > 1 ? fw.unison + '×' : 'OFF', fw.unison, 1, 4, fs('unison')],
        einmalSchlag ? ['CHOKE', ['OFF', 'A', 'B'][fw.choke], fw.choke, 0, 2, fs('choke')] : strich('CHOKE')],
      // Lauf 13 (B35, Regeln A3–A6): Reihe 3. Vorbilder: Granular-Seiten (Tasty Chips GR-1, Torso S-4: POSITION, SIZE,
      // DENSITY, SPRAY), Tonhöhen-Hüllkurve (Digitakt/Syntakt „Pitch EG“, Kick-Synthese), Schleife eines Samplers (MPC,
      // Digitakt LOOP mit Crossfade), Zufall je Schlag (Elektron „Random“).
      [['POSITION', fw.gpos + '%', fw.gpos, 0, 100, fs('gpos')], ['SIZE' /* KORNGRÖSSE, gekürzt über dem Regler */, zeitText(kornSek(fw.ggroesse)), fw.ggroesse, 0, 100, fs('ggroesse')],
        ['DENSITY', fw.gdichte ? Math.round(kornJeSek(fw.gdichte)) + '/S' : 'OFF', fw.gdichte, 0, 100, fs('gdichte')], ['SPREAD', fw.gstreu ? fw.gstreu + '%' : 'OFF', fw.gstreu, 0, 100, fs('gstreu')]],
      [['START', fw.pstart ? (fw.pstart > 0 ? '+' : '') + fw.pstart + ' HT' : 'OFF', fw.pstart, -24, 24, fs('pstart')], ['TIME', zeitText(tonZeitSek(fw.pzeit)), fw.pzeit, 0, 100, fs('pzeit')],
        ['CURVE', fw.pkurve ? fw.pkurve + '%' : 'LINEAR', fw.pkurve, 0, 100, fs('pkurve')], strich('—')],
      [['MODE', SCHLEIFE_ARTEN[fw.sart], fw.sart, 0, 2, fs('sart')], ['START', fw.sstart + '%', fw.sstart, 0, 99, fs('sstart')],
        ['LENGTH', fw.slaenge + '%', fw.slaenge, 1, 100, fs('slaenge')], ['X-FADE' /* ÜBERBLENDEN */, fw.sblende ? fw.sblende + '%' : 'OFF', fw.sblende, 0, 100, fs('sblende')]],
      [['PITCH', fw.zton ? (lfoTiefe(fw.zton) < 1 / 12 ? '±' + Math.max(1, Math.round(1200 * lfoTiefe(fw.zton))) + ' CT' : '±' + (12 * lfoTiefe(fw.zton)).toFixed(1) + ' ST') /* B9: quadratisch, Cent bzw. Halbtöne */ : 'OFF', fw.zton, 0, 100, fs('zton')], ['LEVEL', fw.zlaut ? fw.zlaut + '%' : 'OFF', fw.zlaut, 0, 100, fs('zlaut')],
        ['START', fw.zstart ? fw.zstart + '%' : 'OFF', fw.zstart, 0, 100, fs('zstart')], ['FILTER', fw.zfilter ? fw.zfilter + '%' : 'OFF', fw.zfilter, 0, 100, fs('zfilter')]]
    ];
    encDefs = formSeiten[ab];
  } else if (page === 'mix') {
    // LAUTST. und HALL sind dieselben Werte wie auf SPUR und KLANG (eine Quelle).
    encDefs = [
      ['LEVEL', tr.vol + '', tr.vol, 0, 100, function (v: number) { self.updTrack(st.sel, function (t) { t.vol = v; }); }],
      ['PAN', !tr.pan ? 'CENTER' : (tr.pan < 0 ? 'L' + (-tr.pan) : 'R' + tr.pan), tr.pan || 0, -50, 50, function (v: number) { self.updTrack(st.sel, function (t) { t.pan = v; }); }],
      ['REVERB', (tr.knobs.HALL || 0) + '', tr.knobs.HALL || 0, 0, 100, function (v: number) { self.updTrack(st.sel, function (t) { t.knobs = Object.assign({}, t.knobs, { HALL: v }); }); }],
      ['ECHO', tr.echo ? tr.echo + '' : 'OFF', tr.echo || 0, 0, 100, function (v: number) { self.updTrack(st.sel, function (t) { t.echo = v; }); }]
    ];
  } else if (page === 'master' && st.masterSeite === 'hall') {
    // Lauf 12, T5 (Regel D12): HALL — GRÖSSE (angezeigt als Nachhallzeit), DÄMPFUNG, VORVERZÖGERUNG, PEGEL.
    // B4: Die Regler zeigen bei laufendem Beat eine aufgenommene Bewegung (Summen-Bahn des Teils) und nehmen mit REC auf.
    const rg = Object.assign({}, RAUM_GRUND, st.raum), rr = { g: self.summeWert('rg', rg.g), d: self.summeWert('rd', rg.d), v: self.summeWert('rv', rg.v), p: self.summeWert('rp', rg.p) };
    const rs = function (k: 'g' | 'd' | 'v' | 'p', name: string) { return function (v: number) { self.summeDreh('r' + k, v, name, function () { const x = Object.assign({}, RAUM_GRUND, self.state.raum); x[k] = v; self.setState({ raum: x }); }); }; };
    encDefs = [
      ['SIZE', zeitText(nachhallSek(rr.g)), rr.g, 0, 100, rs('g', 'SIZE')],
      ['DAMPING', rr.d + '%', rr.d, 0, 100, rs('d', 'DAMPING')],
      ['PRE-DELAY', rr.v ? Math.round(vorSek(rr.v) * 1000) + ' MS' : 'OFF', rr.v, 0, 100, rs('v', 'PRE-DELAY')],
      ['LEVEL', rr.p ? (rr.p >= 50 ? '+' : '') + (20 * Math.log10(rr.p / 50)).toFixed(1) + ' DB' : 'OFF', rr.p, 0, 100, rs('p', 'LEVEL')]
    ];
  } else if (page === 'master' && st.masterSeite === 'echo') {
    // Lauf 12, T5 (Regel D13): ECHO — ZEIT immer im Tempo, RÜCKKOPPLUNG, FILTER (dumpfere Wiederholungen), PING-PONG.
    const eg = Object.assign({}, ECHO_GRUND, st.echoW), ee = Object.assign({}, eg, { r: self.summeWert('er', eg.r), f: self.summeWert('ef', eg.f) });
    const eGrund = function (k: 'z' | 'r' | 'f' | 'pp', v: number) { const x = Object.assign({}, ECHO_GRUND, self.state.echoW); x[k] = v; self.setState({ echoW: x }); };
    // TIME und PING-PONG sind Auswahl-Regler: keine Bewegung (wie TYPE bei den Spuren). FEEDBACK und FILTER: B4.
    const es = function (k: 'z' | 'r' | 'f' | 'pp', name?: string) { return function (v: number) { if (name) self.summeDreh('e' + k, v, name, function () { eGrund(k, v); }); else eGrund(k, v); }; };
    encDefs = [
      ['TIME', ECHO_ZEITEN[ee.z], ee.z, 0, 4, es('z')],
      ['FEEDBACK', ee.r + '%', ee.r, 0, 90, es('r', 'FEEDBACK')] /* RÜCKKOPPLUNG; „RÜCKKOPPL.“ passte nicht über den Regler */,
      ['FILTER', ee.f + '%', ee.f, 0, 90, es('f', 'FILTER')],
      ['PING-PONG', ee.pp ? 'ON' : 'OFF', ee.pp, 0, 1, es('pp')]
    ];
  } else if (page === 'master' && masterPedal) {
    // F11: ein Pedal in MASTER — seine drei Regler und MIX (= Menge des Summen-Effekts, nimmt wie sie auf, B4).
    // B3 (Rest): auch die drei Regler nehmen auf (Summen-Bahn).
    const mp = masterPedal, mw = pedalWerte(st.pedaleMaster, mp.id).map(function (g, k) { return self.summeWert(pedalLock(mp.id, k, 'summe'), g); }), mi = (st.masterFx || []).findIndex(function (x) { return x.n === mp.summe; });
    const ms = function (k: number) { return function (v: number) { self.summeDreh(pedalLock(mp.id, k, 'summe'), v, mp.regler[k] || '', function () { const satz = Object.assign({}, self.state.pedaleMaster), x = pedalWerte(satz, mp.id); x[k] = v; satz[mp.id] = x; self.setState({ pedaleMaster: satz }); }); }; };
    const mm = mi < 0 ? 0 : self.summeWert(summeMenge(mp.summe), (st.masterFx || [])[mi].m);
    encDefs = [0, 1, 2].map(function (k): ReglerDef { const n = mp.regler[k]; return n ? [n, mp.zeigen[k](mw[k]), mw[k], 0, 100, ms(k)] : ['—', '', 0, 0, 1, noop]; }).concat([
      mi < 0 ? ['MIX', '—', 0, 0, 100, noop] : ['MIX', mm + '%', mm, 0, 100, function (v: number) { self.summeDreh(summeMenge(mp.summe), v, 'MIX', function () { const l = (self.state.masterFx || []).slice(), j = l.findIndex(function (x) { return x.n === mp.summe; }); if (j < 0) return; l[j] = Object.assign({}, l[j], { m: v }); self.setState({ masterFx: l }); }); }]]);
  } else if (page === 'master') {
    // Regler 1–4 = Menge der eingeschalteten Summen-Effekte, in der Reihenfolge des Einschaltens (wie SPUR-FX).
    encDefs = [0, 1, 2, 3].map(function (i): ReglerDef {
      const x = (st.masterFx || [])[i];
      if (!x) return ['MASTER ' + (i + 1), '—', 0, 0, 100, noop];
      const key = summeMenge(x.n), m = self.summeWert(key, x.m); // B4: Bewegung je Effekt (Name), nicht je Platz
      return [x.n, m + '%', m, 0, 100, function (v: number) { self.summeDreh(key, v, x.n, function () { const l = (self.state.masterFx || []).slice(); l[i] = Object.assign({}, l[i], { m: v }); self.setState({ masterFx: l }); }); }];
    });
  } else if (page === 'akkord') {
    // „Akkorde neu“ (A6): STIMMEN (Dreiklang, 7er, 9er), UMKEHRUNG, LAGE, ARP-TEMPO für den nächsten Akkord und den unter
    // dem Cursor; die Länge ergibt sich aus dem nächsten Akkord (A5).
    // ARP-TEMPO zeigt wie die SPIELART den Step unter dem Cursor (Befund 17).
    // Willi 2026-10-29: Über einem Akkord zeigen STIMMEN/UMKEHRUNG/LAGE seine Werte, sonst die für den nächsten.
    const ak = curNote && curNote.akk && ART[st.sel] !== 'schlag' && ART[st.sel] !== 'vocals' ? akkordWerte(curNote, st.akk) : st.akk, akT = curNote && ART[st.sel] !== 'schlag' && ART[st.sel] !== 'vocals' ? (curNote.arpT === undefined ? 1 : curNote.arpT) : ak.arpT;
    encDefs = [
      ['TYPE', STIMMEN_NAMEN[ak.st], ak.st, 3, 5, function (v: number) { self.akkordWahl({ st: v }); }],
      ['INVERSION', ak.inv ? ak.inv + '.' : 'ROOT', ak.inv, 0, 2, function (v: number) { self.akkordWahl({ inv: v }); }],
      ['RANGE', LAGE[ak.lage], ak.lage, 0, 2, function (v: number) { self.akkordWahl({ lage: v }); }],
      ['ARP RATE', ARP_TEMPI[akT], akT, 0, ARP_TEMPI.length - 1, function (v: number) { self.akkordWahl({ arpT: v }); }]
    ];
  } else if (page === 'setup') {
    const si0 = SETUP_ITEMS[st.setupSel], sv = st.setup[st.setupSel];
    const sn = setupWahl(st, st.setupSel); /* Season: ohne Freischaltung kein XMAS unter SKIN */
    encDefs = ([['VALUE', si0.v[sv], sv, 0, Math.max(1, sn - 1), function (v: number) { const x = st.setup.slice(); x[st.setupSel] = Math.min(v, sn - 1); self.setState({ setup: x }); }, 'VALUE · ' + si0.n]] as ReglerDef[]).concat(dash(['—', '—', '—']));
  } else if (page === 'leer') {
    encDefs = dash(['—', '—', '—', '—']);
  } else if (page === 'projekt') {
    encDefs = [
      ['TEMPO', st.bpm + ' BPM', st.bpm, 60, 200, function (v: number) { self.setState({ bpm: v }); }],
      // App (Lauf 7, T8): PROJEKT-SWING setzt beim Drehen alle Spuren in allen Teilen; die Spurwerte bleiben die Quelle
      // (seit 2026-10-26 trägt jeder Teil seinen SWING).
      ['SWING', st.gswing + '%', st.gswing, 0, 60, function (v: number) {
        const mit = function <S extends TeilSpur>(t: S) { return Object.assign({}, t, { knobs: Object.assign({}, t.knobs, { SWING: v }) }); };
        const s0 = self.state;
        self.setState({ gswing: v, tracks: s0.tracks.map(mit), teile: s0.teile.map(function (x) { return x.pat ? Object.assign({}, x, { pat: x.pat.map(function (p, i) { return mit(Object.assign({ knobs: s0.tracks[i].knobs }, p)); }) }) : x; }) });
      }],
      ['METRONOME', st.metro ? st.metro + '' : 'OFF', st.metro, 0, 100, function (v: number) { self.setState({ metro: v }); }],
      ['TIME SIG', ['4/4', '3/4', '6/8'][st.meter || 0], st.meter || 0, 0, 2, function (v: number) { self.taktartSetzen(v); }] /* Lauf 9, T14 (G10) */
    ];
  } else {
    encDefs = (['FILTER', 'DECAY', 'SWING', 'HALL'] as const).map(function (k): ReglerDef {
      // Lauf 16 (E13): Auf einer Vocals-Spur wirken DECAY und SWING nicht (ein Anschlag je Durchlauf, voll ausklingend).
      if (vocals && (k === 'DECAY' || k === 'SWING')) return [k, '—', 0, 0, 1, noop];
      // Lauf 9, T11 (Willi): Der KLANG-Filter ist der schnelle DJ-Filter (der FORMEN-Filter sitzt davor) und heißt so.
      return [({ FILTER: 'DJ FILTER', HALL: 'REVERB' } as Record<string, string>)[k] || k, tr.knobs[k] + (k === 'SWING' ? '%' : ''), tr.knobs[k] as number, 0, 100, function (v: number) { self.updTrack(st.sel, function (t) { const kn = Object.assign({}, t.knobs); kn[k] = v; t.knobs = kn; }); }];
    });
  }
  if (lockStep !== null) encDefs = encDefs.map(function (e): ReglerDef { const f = e[5]; return [e[0], e[1], e[2], e[3], e[4], function (v: number) { self.lockDreh(f, v, lockStep); }]; });
  else if (mitlauf !== null) encDefs = encDefs.map(function (e): ReglerDef { const f = e[5]; return [e[0], e[1], e[2], e[3], e[4], function (v: number) { self.mitlaufDreh(f, v, mitlauf, e[0]); }]; });
  if (sichtStep !== null) { tr = trGrund; fo = foGrund; dk = dkGrund; }
  // Lauf 15 (Regel 11): In SOUND › SAMPLE stellt Regler 1 den Grundton des markierten Samples (MELODIE), auf jeder Seite.
  const mSmp = (st.padMode === 'sound' && CATS[st.cat] === 'SAMPLE' && list[st.sel2] && list[st.sel2].sample) || null;
  if (mSmp && !st.aufnahme) encDefs = ([mSmp.art === 'melodie'
    ? ['ROOT', tonName(mSmp.grundton).join(''), mSmp.grundton, GRUNDTON_MIN, GRUNDTON_MAX, function (v: number) { const x = (self.state.samples || []).find(function (y) { return y.id === mSmp.id; }); if (x && x.grundton !== v) self.sampleAendern(Object.assign({}, x, { grundton: v })); }]
    : ['ROOT', 'ONE-SHOT', 0, 0, 1, noop]] as ReglerDef[]).concat(encDefs.slice(1));
  // Lauf 15 (Regel 3): Während AUFNEHMEN stellt Regler 1 die Schwelle, auf jeder Seite.
  if (st.aufnahme) encDefs = ([['THRESHOLD', st.schwelle + ' DB', st.schwelle, SCHWELLE_MIN, SCHWELLE_MAX, function (v: number) { self.setState({ schwelle: v }); if (self.props.aufnahmeSchwelle) self.props.aufnahmeSchwelle(v); }]] as ReglerDef[]).concat(encDefs.slice(1));
  const encs = encDefs.map(function (e) {
    const pct = (e[2] - e[3]) / ((e[4] - e[3]) || 1);
    const ki = encDefs.indexOf(e);
    return { num: String(ki + 1), aria: 'Knob ' + (ki + 1) + ': ' + (e[6] || e[0]) /* SETUP: Vorlesetext mit dem Namen der Einstellung, im Display nur „VALUE“ */, label: e[0], val: e[1], v: e[2], min: e[3], max: e[4], pct: Math.round(pct * 100),
      labColor: page === 'klang' ? F.displayHell : OR, rot: st.krot[ki],
      // App (Lauf 13, C13): Das Bild dreht mit dem Finger, 15° je Raste (Endlosregler wie bei Elektron) — nicht mehr
      // über den Wertebereich; beim schnellen Drehen springt der Wert, das Bild nicht. Der Master-Regler bleibt Zeiger.
      raste: function (n: number) {
        const kr = self.state.krot.slice();
        kr[ki] = (((kr[ki] + n * 15) % 360) + 360) % 360; self.setState({ krot: kr });
      },
      change: function (ev: Wertereignis) {
        const nv = Number(ev.target.value);
        e[5](nv);
        self.hinweis(e[0]); // App (Lauf 8, B4): „ZURÜCK · FILTER“
        // Automation: Die Meldung „HÖCHSTENS 12“ bleibt stehen, statt vom Reglernamen verdeckt zu werden.
        if (self._lockVoll) { self._lockVoll = false; return; }
        // B6: ebenso die Frage „… HAS A MOVE · SET CLEARS IT“ (sonst sähe man sie nie).
        if (self._frageGestellt) { self._frageGestellt = false; return; }
        const tt = { l: e[0], k: ki }; self.setState({ toast: tt }); clearTimeout(self._nT); self._nT = setTimeout(function () { if (self.state.toast === tt) self.setState({ toast: null }); }, 1200);
      } };
  });
  const PAGE_NAMES: Record<string, string> = { mix: 'MIX', master: st.masterSeite === 'hall' ? 'MASTER · REVERB' : st.masterSeite === 'echo' ? 'MASTER · ECHO' : masterPedal ? masterPedal.summe /* F11 */ : 'MASTER' /* Lauf 9, T12; Lauf 12, T5 */, spurfx: 'TRACK FX' /* App */, formen: vocals ? 'VOCALS' /* Lauf 16 */ : 'SHAPE · ' + FORM_AB[st.formAb || 0] /* Lauf 9, T11 */, klang: 'TONE', note: 'NOTE', timing: 'TIMING', lock: 'LOCK', spur: 'TRACK', kit: 'KIT', akkord: 'CHORD', projekt: 'PROJECT', setup: 'DEVICE', leer: '—', song: 'SONG', rec: 'REC' };
  // ---------- Tasten ----------
  function setMode(m: string) {
    // Lauf 15 (Regel 4): Ein Funktionswechsel verwirft die Aufnahme.
    if (st.aufnahme) self.aufnahmeEnde(false);
    // Gegenprüfung Lauf 9, Befund 3 (FEHLER 72): Das Loslassen eines Pads aus dem alten Modus kommt nie an —
    // gehaltene Pads und offene Aufnahmen enden mit dem Wechsel.
    self.allesVerklingen(); self._aufnahme = {}; self._offen = {}; self.stepHaltEnde() /* F22: ein liegendes Step-Pad endet */;
    // Lauf 10 (B25): die Seite der alten Funktion merken, dann fährt der Schieber zur Seite der neuen.
    const seiten = Object.assign({}, st.seiten), alt = self.seiteDerFunktion(st);
    if (alt) seiten[st.padMode] = alt;
    const ziel = self.seiteFuer(m, seiten, alt);
    // In PROJEKT/SETUP fährt der Schieber nicht; die neue Funktion bekommt ihre Seite für die Rückkehr gemerkt.
    if ((st.view === 'projekt' || st.view === 'setup') && !seiten[m]) seiten[m] = ziel;
    const p: Aenderung = { seiten: seiten, padMode: m, masterSeite: null /* Lauf 12, T5 */, overlay: null, ovHide: false, nameEd: null, newConfirm: false, projFrage: null, teilFrage: false, formFrage: false, eigenFrage: null, kitLoesch: null, sampleLoesch: null /* Lauf 15 */, takeLoesch: null /* Lauf 16 */, held: {} /* App: gehaltene PUNCH-IN-Pads lassen beim Moduswechsel los (Prüfbefund 1, Lauf 5) */, hold: null /* App (Lauf 8, Gegenprüfung Befund 2): ein gehaltenes SPIEL-Pad endet mit dem Moduswechsel — sonst blieb `hold` und jede weitere Bedienung verschmolz zu einer Rückgängig-Stufe */ };
    // Regel 2: die Funktion der ersten Ebene merken (dorthin kehrt die Spurwahl über TRACK zurück, wenn es STEP war).
    const k1 = keyOfMode(m); if (k1 && KEY_MODES[k1][0] === m) p.ebene1 = m;
    self.setState(p);
    if (st.view !== 'projekt' && st.view !== 'setup') self.seiteFahren(ziel);
  }
  // ---- F12 · Rundgang ----
  const tourDef = st.tour ? TOUREN[st.tour.t] : null, tourSchritt = st.tour && tourDef ? tourDef.schritte[st.tour.i] : null;
  // NEXT statt SKIP: Tipps, die nur erklären, und Tipps zum Umschauen. Umrandet ist NEXT bei einem Erklär-Tipp nach
  // 5 Sekunden, beim Umschauen, sobald das Ziel erreicht ist, spätestens nach 10 (`tourReif`; Willi 2026-11-28). Ist
  // NEXT umrandet, ist es das einzige gezeigte Ziel; sonst sind es die Bedienteile, die der Schritt verlangt.
  const tourNext = !!tourSchritt && !!st.tour && (istZeigen(tourSchritt) || !!tourSchritt.vonHand);
  const tourFertig = tourNext && !!st.tour && (!!st.tourReif || (!!tourSchritt && !!tourSchritt.vonHand && !!st.tour.ok));
  const tourVerlangt = tourSchritt ? zieleVon(tourSchritt, st) : [];
  const tourZiele = !tourSchritt ? [] : tourFertig ? [{ teil: 'next' as const }] : tourVerlangt;
  // Einrasten (Willi 2026-11-28): Läuft der Rundgang, wirkt nur, was der Tipp verlangt (`tourVerlangt`, dazu `darf`).
  // Die Bedienwege, die SKIP und BACK selbst gehen (`_tourIn`), bleiben frei.
  const tourAn = !!tourSchritt && !self._tourIn;
  const tourDarf = tourSchritt && tourSchritt.darf ? tourSchritt.darf : [];
  const tourTeil = function (t: string) { return tourVerlangt.some(function (z) { return z.teil === t; }) || tourDarf.some(function (d) { return d === t || (d === 'regler' && t.indexOf('regler') === 0); }); };
  // Das Rad gehört auch dann dazu, wenn gerade SET dran ist (wer zu weit gedreht hat, dreht zurück).
  // Bei einem Step, der gehalten wird, nennt der Schritt das Rad erst, wenn er liegt (sonst wechselte es in STEP die Spur).
  const tourRad = tourTeil('rad') || tourTeil('set');
  const tourPad = function (i: number, name: string) { return tourVerlangt.some(function (z) { return z.pad === i || (typeof z.pad === 'string' && z.pad === name); }); };
  /** Ein Step-Pad, das gehalten wird (STEP): Halten wählt den Step, ein kurzer Tipp setzt oder löscht dann nichts. */
  const tourStepHalten = function (i: number) { return st.padMode === 'step' && tourVerlangt.some(function (z) { return z.pad === i && (!!z.halten || !!z.los); }); };
  /** Im Rundgang: `fn` wirkt nur, wenn der Tipp dieses Bedienteil verlangt; sonst kommt der Schatten. */
  function nur<A extends unknown[]>(frei: boolean, fn: (...a: A) => void): (...a: A) => void {
    if (!tourAn) return fn;
    return frei ? function (...a: A) { fn(...a); self.tourRege(); } : function () { self.tourFalsch(); };
  }
  const tourSteps = tourZiele.filter(function (z) { return z.step !== undefined; }).map(function (z) { return z.step as number; });
  const tourSoll = tourSchritt ? sollVon(tourSchritt, st) : [];
  // Die Zeilen des Rundgangs im Display: Kapitel und Schritt, zwei Zeilen Anweisung, Tippflächen (Ausnahme von „alles
  // ohne Display“). `ziel` = diese Tippfläche blinkt.
  // Weihnachts-Fenster (season.ts, Regeln 2–3): einmal beim ersten Start mit 1.2.0 in der Season.
  const tourAnzeige = st.xmasFrage
    ? { kopf: 'XMAS UPDATE', klein: false, dunkel: false, zeilen: ['THE XMAS SKIN IS ON', 'TOUR: BUILD A CHRISTMAS SONG'],
      knoepfe: [{ label: 'START', ziel: false, tun: function () { self.xmasStarten(); } }, { label: 'SWITCH SKIN', ziel: false, tun: function () { self.xmasSkinWechseln(); } }, { label: 'DISMISS', ziel: false, tun: function () { self.xmasAblehnen(); } }] }
    : st.tourWeiterFrage && st.tourStand.stelle
    // Weitermachen (Regel 3 bei `tourWaehlen` in maschine.ts): das Kapitel, in dem man war, beim Namen.
    ? { kopf: 'XMAS TOUR', klein: false, dunkel: false, zeilen: ['YOU STOPPED IN ' + TOUREN[st.tourStand.stelle.tour].kapitel[st.tourStand.stelle.kap], 'CONTINUE THERE OR START OVER?'],
      knoepfe: [{ label: 'CONTINUE', ziel: false, tun: function () { self.tourFortsetzen(); } }, { label: 'RESTART', ziel: false, tun: function () { self.tourVonVorn(); } }, { label: 'DISMISS', ziel: false, tun: function () { self.tourWeiterAblehnen(); } }] }
    : st.tourFrage
    ? { kopf: 'TOUR', klein: false, dunkel: false, zeilen: ['GUIDED TOUR: BUILD YOUR FIRST OWN BEAT', 'NEW TO DEVICES LIKE THIS? START HERE'],
      knoepfe: [{ label: 'START', ziel: false, tun: function () { self.tourAnnehmen(); } }, { label: 'DISMISS', ziel: false, tun: function () { self.tourAblehnen(); } }] }
    : tourSchritt && tourDef && st.tour
      ? { kopf: tourDef.kapitel[tourSchritt.kap] + ' ' + imKapitel(tourDef, st.tour.i).join('/'), klein: !!st.tourKlein, dunkel: !!st.tourDunkel, zeilen: tourSchritt.zeilen,
        knoepfe: [
          { label: 'BACK', ziel: false, tun: function () { self.tourZurueck(); } },
          { label: tourNext ? 'NEXT' : 'SKIP', ziel: tourFertig, tun: function () { self.tourWeiter(); } },
          { label: 'END', ziel: false, tun: function () { self.tourEnde(); } },
          { label: st.tourKlein ? '+' : '–', ziel: false, tun: function () { self.setState({ tourKlein: !st.tourKlein }); } }] }
      : null;
  function keyOn(k: string) {
    if (k === 'SHIFT') return st.shift;
    if (overlay === 'name') return false; // Namenseingabe: keine Pad-Taste aktiv (Pads nur LEER, LÖSCHEN, FERTIG)
    return !!KEY_MODES[k] && KEY_MODES[k].indexOf(st.padMode) >= 0;
  }
  function mkKey(def: string[]) {
    // App (Lauf 7, T16): TASTEN-LICHT — AUS lässt die LEDs dunkel, HELL leuchtet stärker.
    const k = def[0], licht = st.setup[TASTEN_LICHT], on = keyOn(k) && licht > 0, down = st.pressed === k;
    return { label: k, shiftLabel: def[1], slash: def[1] ? ' / ' + def[1] : '', aria: k + (def[1] ? ' (Shift: ' + def[1] + ')' : ''),
      led: on ? licht : 0 /* Lauf 14: LED-Stufe 0 aus, 1 an, 2 hell */, gedrueckt: down,
      down: function () {
        self.setState({ pressed: k });
      },
      up: function () {
        self.setState({ pressed: null });
        if (k === 'SHIFT') {
          const ns = !st.shift, nm = counterpart(st.padMode, ns);
          // Erst SHIFT, dann die Funktion: Wer auf die neue Funktion wartet (ein Tipp der Tour merkt sich dann den Stand
          // für BACK und fürs Ergänzen), sieht SHIFT und Funktion zusammenpassend, nie die neue Funktion mit altem SHIFT.
          self.setState({ shift: ns });
          if (nm !== st.padMode) setMode(nm);
          // Lauf 13 (B8; Gegenprüfung Befund 5): der Hebel klingt, wenn er umlegt — an und aus verschieden.
          if (self.props.hebel) self.props.hebel(ns);
          return;
        }
        const m = KEY_MODES[k] && KEY_MODES[k][st.shift ? 1 : 0];
        if (m) setMode(m);
      },
      leave: function () { if (st.pressed === k) self.setState({ pressed: null }); }
    };
  }
  // F12: Im Rundgang wirkt eine Funktionstaste nur, wenn der Tipp sie nennt (ihr Name ohne SHIFT); SHIFT ebenso.
  const tourTaste = function (def: string[]) {
    const k = mkKey(def), frei = k.label === 'SHIFT' ? tourTeil('shift') : tourVerlangt.some(function (z) { return z.taste === k.label; });
    return tourAn ? Object.assign(k, { down: nur(frei, k.down), up: frei ? k.up : function () { /* gesperrt */ } }) : k;
  };
  const fkTop = KEYS_TOP.map(tourTaste), fkBottom = KEYS_BOTTOM.map(tourTaste), fkShift = tourTaste(['SHIFT', '']); // Lauf 9: SHIFT eigene Taste
  // ---------- STEP (XMAS-Update 1.2.0, F22, Regeln 3–9; Vorbild Step-Tasten von Roland TR, Elektron, Novation Circuit) ----------
  // Die 16 Pads sind die Steps des Takts am Cursor. F28 (Regeln 2, 3; Willi 2026-12-01): Das Rad wählt die Spur, alle 16
  // (Vorbild Roland TR: Instrument wählen, Steps tippen); auf einer melodischen Spur setzt ein Tipp den zuletzt gewählten
  // der 14 Töne der PLAY-Pads (mit ihrer Oktave), gewählt mit dem Rad bei gehaltenem Step (`stepTonDrehen`).
  const istStepDrum = function (i: number) { return (ART[i] !== 'melodie' && i < 8) || ART[i] === 'schlag'; };
  const stepDrum = istStepDrum(st.sel);
  const tonIdxVon = function (i: number) { return Math.max(0, Math.min(13, (st.stepTon || {})[i] || 0)); };
  const tonVon = function (i: number, k: number) { return Math.max(0, Math.min(127, padTon(k, st.root, st.scale) + 12 * oktaveVon(st, i))); };
  const stepTonIdx = tonIdxVon(st.sel), stepTon = tonVon(st.sel, stepTonIdx);
  const stepTakte = Math.max(1, Math.ceil(tr.len / B));
  /** Der Takt, den Pads und Raster zeigen: der am Cursor, auf einer kürzeren Spur ihr letzter. */
  const sichtTakt = Math.min(curBar, stepTakte - 1);
  // Willi, Build 58 (7, 11, 13, 21): Mit offenem Tour-Feld passen vier Takte über das Feld (eingeklappt sechs). Das
  // Raster folgt dann dem Cursor wie sonst auch; liegt das Ziel des Schritts (der umrandete Step, sonst die leicht
  // leuchtenden) nah genug, sind beide zu sehen. Sonst zeigt eine Zeile am Rand in seine Richtung (▼ BAR 7).
  const rasterSicht = tourOffen ? 4 : st.tour && st.tourKlein ? 6 : 8;
  const zielTakt = !st.tour ? null : tourSteps.length ? Math.floor(tourSteps[0] / B) : tourSoll.length ? Math.floor(tourSoll[0] / B) : null;
  let rasterAb = 0, rasterZeilen = 8, rasterPfeil: { unten: boolean; text: string } | null = null;
  if (rasterSicht < 8) {
    const c = sichtTakt, lo = zielTakt === null ? c : Math.min(c, zielTakt), hi = zielTakt === null ? c : Math.max(c, zielTakt);
    const klemmen = function (w: number, n: number) { return Math.max(0, Math.min(w, 8 - n)); };
    if (hi - lo < rasterSicht) {
      rasterZeilen = rasterSicht;
      // Ein Takt Luft über dem oberen der beiden, wenn er noch Platz hat.
      rasterAb = klemmen(hi - lo <= rasterSicht - 2 && lo > 0 ? lo - 1 : lo, rasterSicht);
    } else {
      rasterZeilen = rasterSicht - 1;
      const unten = (zielTakt as number) > c;
      rasterAb = klemmen(unten ? c : c - rasterZeilen + 1, rasterZeilen);
      rasterPfeil = { unten: unten, text: (unten ? '▼' : '▲') + ' BAR ' + ((zielTakt as number) + 1) };
    }
  }
  const stepWahl = stepDrum ? String(st.sel + 1).padStart(2, '0') + ' ' + trName : tonName(stepTon).join('');
  // ---------- Pads ----------
  let drumSpur = false, akVor = null as number | null; // nur in AKKORD gesetzt (Pads und Kontextzeile)
  const pads: Pad[] = []; // Lauf 13 (D15): immer 16 Pads in vier Reihen, eine Pad-Geometrie
  function noop() {}
  // Lauf 13 (B10): `ton` = das Pad spielt einen Ton (dann ist der Ton die Rückmeldung); sonst klickt es leise.
  // Lauf 14 (B32): bg = Pad-Farbe (Bild), rahmen = markiert (px), leer = nicht belegt (Schrift blass), led = Leuchtpunkt
  // 0/1/2, gedrueckt = von der Logik gehalten.
  function base(o: Partial<Pad> & Pick<Pad, 'down' | 'tag' | 'main'>): Pad { return Object.assign({ bg: PAD.hell, rahmen: 0, leer: false, led: 0, gedrueckt: false, sub: '', size: 18, up: noop, ton: false }, o); }
  const drumIdx = KIT_SPUREN;
  function trackPad(i: number, tag: string, bg: string, leer: boolean, onDown: () => void) { return base({ bg: bg, leer: leer, rahmen: i === st.sel ? 3 : 0, tag: tag, main: NAMEN[i], size: 9, led: active(i) ? 1 : 0, down: onDown }); }
  // Lauf 13 (Regeln D15–D16, Willi-Entscheidung 2): 16 normale Pads statt 8 großer — ein echtes Gerät baut seine Pads
  // nicht um. Reihe 1–2 = Kit-Spuren 1–8 wie bisher; Reihe 3–4 = Spuren 9–16: ein Schlag-Klang (Percussion, FX) dort
  // spielt und wählt sich genauso, Melodie- und leere Spuren bleiben dunkel (Vorbild MPC: 16 Pads eines Drum-Programms).
  // Lauf 16 (B34, Regel 8): SPIEL auf einer Vocals-Spur — Pads 1–8 = Takes dieses Teils (T5).
  function takePads() {
    const l = takesVon(st, st.teil, st.sel);
    for (let tp = 0; tp < 8; tp++) (function (p) {
      const id = l.ids[p], an = !!id && l.aktiv === p;
      pads.push(base({ bg: an ? PAD.orange : id ? PAD.hell : PAD.dunkel, leer: !id, tag: an ? 'PLAYING' : 'TAKE', main: String(p + 1), size: 18,
        down: function () { if (!id) { self.say('EMPTY · REC RECORDS', 'TAKE ' + (p + 1)); return; } self.takeWaehlen(p); } }));
    })(tp);
    // Reihe 3, erstes Pad: TAKE LÖSCHEN (Regel 9); orange, solange die Frage steht.
    const hatTake = l.aktiv !== null;
    pads.push(base({ bg: st.takeLoesch ? PAD.orange : hatTake ? PAD.hell : PAD.dunkel, leer: !hatTake, tag: 'VOCALS', main: 'DELETE TAKE', size: 9,
      down: function () { self.takeLoeschFrage(); } }));
    for (let tr0 = 9; tr0 < 16; tr0++) pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '', size: 9, down: noop }));
  }
  // Lauf 11 (B29, Willi): VORHÖREN spielt den markierten Eintrag (wie das Rad, nur auf Knopfdruck).
  function vorhoerPad(): Pad {
    const hv = st.hit === 800;
    return base({ ton: true /* Gegenprüfung Lauf 13, Befund 6 */, bg: hv ? PAD.orange : PAD.grau, gedrueckt: hv, tag: 'SOUND', main: 'PREVIEW', size: 9,
      down: function () {
        // Gegenprüfung Lauf 11, Befund 8: auch bei verdeckter Liste — sie geht wieder auf, der markierte Eintrag klingt.
        self.flash(800); clearTimeout(self._vT);
        const e = list[st.sel2], n = istKlang(e) ? eintragKlang(e) : null;
        if (st.ovHide) self.setState({ ovHide: false });
        if (st.sampleLoesch) self.setState({ sampleLoesch: null }); // Lauf 15 (Gegenprüfung Befund 1)
        if (n && self.props.klangVorhoeren) self.props.klangVorhoeren(n, st.sel);
        self.say(istKlang(e) ? e.name : '—', 'PREVIEW');
      } });
  }
  function kitPads(writeCursor: boolean) {
    for (let ti = 0; ti < 16; ti++) (function (ti) {
      const j = ti, kit = ti < 8, spielbar = (kit && ART[ti] !== 'vocals') || ART[ti] === 'schlag'; // Lauf 16: Vocals spielt keine Pads
      if (!spielbar) {
        pads.push(base({ bg: PAD.dunkel, leer: true, tag: 'TRACK ' + (ti + 1), main: ART[ti] === 'leer' ? '—' : NAMEN[ti], size: 9, down: noop }));
        return;
      }
      const h = st.hit === j, isSel = ti === st.sel && writeCursor;
      pads.push(base({ ton: true /* Lauf 13 (B10): spielt einen Ton — kein Klick */, bg: h ? PAD.orange : (isSel ? PAD.hellorange : (j < 2 ? PAD.dunkel : PAD.grau)), gedrueckt: h,
        tag: writeCursor ? 'PLAY · KIT' : 'LIVE' /* Lauf 9: „DRUMS · LIVE“ brach um (Gegenprüfung Zwischenhalt 1) */, main: NAMEN[ti], size: 9, led: active(ti) ? 1 : 0,
        down: function () {
          self.flash(j);
          self.klingen('drum:' + ti, ti, [57], 0); // App: Pad klingt
          // Fix nach Build 23 (Willi 2026-10-25): Gestoppt setzt nur das Pad der schon gewählten Spur eine Note auf den
          // Cursor; das Pad einer anderen Spur wechselt nur dorthin (Vorbild Elektron: TRK + Pad wählt, setzt nichts).
          const gewaehlt = self.state.sel === ti;
          // Lauf 13: Ein Kit-Pad wählt „im Kit“ — auch ein Schlag auf Spur 9–16 behält dann die 16 Kit-Pads (sonst
          // sprängen die Pads unter dem Finger auf die 16 Lautstärken, Lauf 10 B24).
          if (writeCursor) self.setState({ sel: ti, kitWahl: ti });
          const how = self.playNote(ti, 57, false);
          if (how === 'step' && writeCursor && gewaehlt && !T[ti].notes[cur]) self.putNote(ti, cur, { toene: [57], len: 1 });
        },
        up: function () { self.verklingen('drum:' + ti); } /* App: Loslassen beendet gehaltene Klänge */ }));
    })(ti);
  }
  // Lauf 10 (B24, B19): derselbe Schlag in n Lautstärken (Vorbild MPC „16 Levels“), der leiseste links unten, der
  // lauteste rechts oben. `setzen`: gestoppt setzt ein Tipp den Schlag mit dieser Lautstärke auf den Cursor-Step (wie
  // die Kit-Pads in SPIEL), laufend spielt er, mit REC wird er aufgenommen; sonst nur anhören (FORMEN).
  function stufenPads(n: number, setzen: boolean) {
    unten(n).forEach(function (k) {
      const velo = Math.round((k + 1) * 127 / n), h = st.hit === 700 + k;
      pads.push(base({ ton: true /* Lauf 13 (B10): spielt einen Ton — kein Klick */, bg: h ? PAD.orange : PAD.hell, gedrueckt: h, tag: 'VELO', main: String(velo), size: 15,
        down: function () {
          self.flash(700 + k);
          if (!setzen && st.formFrage) self.setState({ formFrage: false });
          self.klingen('stufe:' + k, st.sel, [57], 0, velo);
          if (!setzen) return;
          const how = self.playNote(st.sel, 57, false, { v: velo });
          if (how === 'step' && !notes[cur]) self.putNote(st.sel, cur, { toene: [57], len: 1, v: velo });
        },
        up: function () { self.verklingen('stufe:' + k); } }));
    });
  }
  // STEP (Regeln 3–8): Reihe für Reihe von oben links die Steps des Takts am Cursor; jede Reihe ist ein Viertel (in 3/4
  // und 6/8 bleibt die letzte Reihe dunkel). Gesetzt = orange, das Ende einer langen Note blassorange, leer = dunkel, die
  // Abspielstelle hell. Ein Tipp setzt oder löscht, Halten wählt den Step (Cursor) für TIMING, LOCK und NOTE.
  function stepPads() {
    const takt = Math.min(curBar, stepTakte - 1), ohne = vocals;
    // Ein Schlag hat die Steps, die die Taktart ihm gibt (Willi 2026-12-01): vier in 4/4 und 3/4, drei in 6/8 (zwölf
    // Steps = vier Schläge). In 6/8 steht BEAT 2, 3, 4 also über Pad 4, 7 und 10.
    const schlag = st.meter === 2 ? 3 : 4;
    for (let p = 0; p < 16; p++) (function (p) {
      const idx = takt * B + p;
      if (ohne || p >= B || idx >= tr.len) { pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '', size: 9, down: noop })); return; }
      const o = own[idx], gesetzt = o === idx, rest = o !== undefined && !gesetzt, lauf = st.playing && idx === playPos;
      const n = gesetzt ? klingender(notes[idx] as Note) : null;
      const name = n && !stepDrum ? (n.akk ? akkordName(n.akk.c, st.root, st.scale) : tonName(n.toene[0]).join('')) : String(p + 1);
      pads.push(base({ bg: lauf ? PAD.hell : gesetzt ? PAD.orange : rest ? PAD.hellorange : PAD.dunkel, rahmen: idx === cur ? 3 : 0, leer: !gesetzt && !rest && !lauf,
        tag: p === 0 ? 'BAR ' + (takt + 1) : p % schlag === 0 ? 'BEAT ' + (p / schlag + 1) : '' /* das erste Pad nennt den Takt, jeder Schlag seine Zählzeit */, main: name, size: name.length > 3 ? 12 : 16, led: lauf ? 1 : 0,
        down: function () { self.stepDruck(idx); },
        up: function () { self.stepLos(idx, stepDrum ? 57 : stepTon); } }));
    })(p);
  }
  // Reihenfolge von n Pads, Index 0 links unten (wie die SPIEL-Pads): oberste Reihe zuerst.
  function unten(n: number) { const f: number[] = []; for (let r = n / 4 - 1; r >= 0; r--) for (let c = 0; c < 4; c++) f.push(r * 4 + c); return f; }
  // Lauf 10 (B19, Willi), Lauf 13 (A2): FORMEN anspielen — Grundton, Terz, Quinte, Oktave der Tonart (Vorbild Elektron:
  // Trig-Tasten spielen beim Klangbearbeiten); nur anhören, nichts wird gesetzt oder aufgenommen.
  function anspielPads() {
    dreiklangToene(st.root, st.scale).forEach(function (m, k) {
      const n = tonName(m), d = padStyle(k === 0 || k === 3 ? 'root' : 'scale'), h = st.hit === 720 + k;
      pads.push(base({ ton: true /* Lauf 13 (B10): spielt einen Ton — kein Klick */, bg: h ? PAD.orange : d[0], rahmen: d[1], gedrueckt: h, tag: ['ROOT', '3RD', '5TH', 'OCTAVE'][k], main: n[0], sub: n[1],
        down: function () { self.flash(720 + k); if (st.formFrage) self.setState({ formFrage: false }); self.klingen('form:' + k, st.sel, [m], 0); },
        up: function () { self.verklingen('form:' + k); } }));
    });
  }
  function nameSet(chars: string[], pos: number) { self.setState({ nameEd: Object.assign({}, st.nameEd, { chars: chars, pos: pos }) }); }
  function nameDone() {
    const ed = st.nameEd;
    if (!ed) return;
    // B60 (P2, Willi 2026-10-25): Interpret je Projekt; leer = kein Interpret in der Datei.
    if (ed.mode === 'interpret') { const ip = ed.chars.join('').trim(); self.setState({ interpret: ip, nameEd: null, overlay: 'projekt' }); self.say(ip || 'NONE', 'ARTIST'); return; }
    const nm = ed.chars.join('').trim() || 'NO NAME';
    if (ed.mode === 'als') {
      // B59 (P1, Willi 2026-10-25): Kopie unter neuem Namen, danach geht es in der Kopie weiter. Der eigene Name wäre
      // keine Kopie; trägt ein anderes Projekt den Namen, ersetzt erst das zweite FERTIG es (wie SPEICHERN, B26).
      if (nm === st.projName) { self.say('OTHER NAME', 'SAVE AS'); return; }
      const gleichAls = (st.projects || []).filter(function (p) { return p.name === nm && p.id !== st.projId; }).length;
      if (gleichAls && st.projFrage !== 'AS:' + nm) { self.setState({ projFrage: 'AS:' + nm }); self.say('PRESS DONE AGAIN', 'REPLACE ' + (gleichAls > 1 ? gleichAls + '× ' : '') + nm + '?'); return; }
      self.setState({ nameEd: null, overlay: 'projekt', projFrage: null });
      if (self.props.speichernAls) { self.props.speichernAls(nm); return; }
      // Ohne Ablage (Mockup): die Liste im Zustand.
      const pa = st.projects.filter(function (p) { return p.name !== nm; }); pa.unshift({ name: nm, bpm: st.bpm });
      self.setState({ projects: pa, projName: nm, seedVon: st.seedVon || st.projId, projId: self.props.neueId ? self.props.neueId() : st.projId + '-kopie' }); self.say(nm, 'SAVED AS'); return;
    }
    if (ed.mode === 'kit') {
      // F25: der Name eines fertigen Kits ist vergeben (fertige Kits bleiben, wie sie ab Werk sind).
      if (istWerkKit(nm)) { self.say('NAME TAKEN', 'SAVE KIT'); return; }
      const gleich = st.kits.findIndex(function (k) { return k.name === nm; });
      if (gleich < 0 && st.kits.length >= 99) { self.say('99 KITS', 'STORAGE FULL'); return; } // Grenze der Geräte-Datei
      if (gleich >= 0 && st.kitFrage !== nm) { self.setState({ kitFrage: nm }); self.say('PRESS DONE AGAIN', 'REPLACE KIT ' + nm + '?'); return; }
      const kit = { name: nm, slots: drumIdx.map(function (ti) { return kitSlot(T[ti]); }) };
      const kits = st.kits.slice(); if (gleich >= 0) kits[gleich] = kit; else kits.push(kit);
      // Der Verlauf kennt das gespeicherte Kit: Rückgängig danach zeigt nicht das alte als geladen (Befund 5).
      (self._verlauf || []).forEach(function (v) { v.stand.kitName = nm; });
      self.setState({ kits: kits, kitName: nm, nameEd: null, overlay: null, kitFrage: null }); self.say(nm, gleich >= 0 ? 'REPLACED' : 'SAVED'); return;
    }
    if (ed.mode === 'form') {
      // Lauf 9, T11: eigener Klang = Klang + FORMEN + DECAY der Spur, auf dem Gerät (wie eigene Kits), unter SOUND → EIGENE
      // der Kategorie des Klangs. Gleicher Name ersetzt (mit Nachfrage). Lauf 10 (B20): Die Meldung nennt den Ort.
      const gl = st.eigene.findIndex(function (e) { return e.name === nm; });
      if (gl < 0 && st.eigene.length >= 99) { self.say('99 SOUNDS', 'STORAGE FULL'); return; }
      if (gl >= 0 && st.eigenFrage !== nm) { self.setState({ eigenFrage: nm }); self.say('PRESS DONE AGAIN', 'REPLACE ' + nm + '?'); return; }
      const eig = { name: nm, sound: tr.sound, form: formEinsetzen(tr.form), decay: dk };
      const eigene = st.eigene.slice(); if (gl >= 0) eigene[gl] = eig; else eigene.push(eig);
      self.setState({ eigene: eigene, nameEd: null, overlay: null, eigenFrage: null }); self.say(nm, (kategorieVon(tr.sound) || 'SOUND') + ' · USER'); return;
    }
    if (ed.mode === 'sample') {
      // Lauf 15 (Regeln 5, 13): Name eines Samples — die ID bleibt, Spuren und Kits klingen gleich (Regel 14).
      const sid = ed.sample, sx = (st.samples || []).find(function (x) { return x.id === sid; });
      if (!sx) { self.setState({ nameEd: null, overlay: null }); return; }
      self.setState({ nameEd: null, overlay: null });
      self.sampleAendern(Object.assign({}, sx, { name: nm }));
      self.say(nm, 'SAMPLE'); return;
    }
    if (ed.mode === 'kitname') {
      // Lauf 9, T13 (D17): eigenes Kit umbenennen; ein Name, den ein anderes Kit trägt, geht nicht.
      const ki = ed.kit as number, alt = st.kits[ki];
      if (!alt) { self.setState({ nameEd: null, overlay: null }); return; }
      if (istWerkKit(nm) || st.kits.some(function (k, i) { return i !== ki && k.name === nm; })) { self.say('NAME TAKEN', 'RENAME'); return; }
      const kn = st.kits.slice(); kn[ki] = Object.assign({}, alt, { name: nm });
      self.setState({ kits: kn, kitName: st.kitName === alt.name ? nm : st.kitName, nameEd: null, overlay: 'kits', kitSel: zeileVonEigenemKit(st, ki) });
      self.say(nm, 'RENAMED'); return;
    }
    if (ed.mode === 'teil') {
      // T4 (Willi 2026-10-25): leer = kein Name (der Teil heißt wieder „TEIL n“).
      const tix = ed.teil as number, tname = ed.chars.join('').trim(), tt = st.teile.slice();
      if (!tt[tix]) { self.setState({ nameEd: null, overlay: null }); return; }
      tt[tix] = Object.assign({}, tt[tix]); if (tname) tt[tix].name = tname; else delete tt[tix].name;
      self.setState({ teile: tt, nameEd: null, overlay: null });
      self.hinweis('NAME PART');
      self.say(tname || 'NO NAME', 'PART ' + (tix + 1)); return;
    }
    if (ed.mode === 'rename') { self.setState({ projName: nm, nameEd: null, overlay: 'projekt' }); self.say(nm, 'RENAMED'); }
    else self.neuesProjekt(nm); // Lauf 9: NEU fragt nur Name und Tempo
  }
  if (overlay === 'name') {
    for (let ni = 0; ni < 16; ni++) (function (gi, grp) {
      if (!grp) { pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '', size: 9, down: noop })); return; }
      const h = st.hit === 900 + gi;
      // F10: DONE grün, DELETE rot — die Farbe bleibt auch beim Druck (das Pad senkt sich).
      pads.push(base({ bg: grp === 'DONE' ? PAD.gruen : grp === 'DELETE' ? PAD.rot : h ? PAD.orange : PAD.hell, gedrueckt: h, tag: 'NAME', main: grp, size: 9,
        down: function () {
          self.flash(900 + gi);
          const ed = st.nameEd as NameEingabe, ch = ed.chars.slice(); let p = ed.pos;
          if (grp === 'DONE') { nameDone(); return; }
          // Rückweg ohne Änderung (Willi 2026-11-27): zurück dorthin, wo die Eingabe geöffnet wurde.
          if (grp === 'CANCEL') { self.setState({ nameEd: null, overlay: ({ new: 'projekt', rename: 'projekt', interpret: 'projekt', als: 'projekt', kitname: 'kits' } as Record<string, string>)[ed.mode] || null, kitFrage: null, eigenFrage: null, projFrage: null }); self.say('CANCELLED', 'NAME'); return; }
          if (grp === 'SPACE') { ch[p] = ' '; nameSet(ch, Math.min(11, p + 1)); return; }
          if (ch[p] === ' ' && p > 0) p--; ch[p] = ' '; nameSet(ch, p); // LÖSCHEN
        } }));
    })(ni, NAME_PADS[ni]);
  } else if (overlay === 'kits') {
    // Lauf 9, T13 (D17, Willi): Solange die Liste der eigenen Kits offen ist: SET lädt, UMBENENNEN, LÖSCHEN (★ mit
    // Nachfrage — eigene Kits liegen auf dem Gerät, Rückgängig erreicht sie nicht).
    // F25 (Willi 2026-11-30): fertige Kits lassen sich nicht umbenennen oder löschen — das Display sagt PRESET KIT.
    const zAkt = kitZeilen(st)[st.kitSel], kAkt = zAkt && !zAkt.werk ? kitVonZeile(st, zAkt) : null, frage = kAkt && st.kitLoesch === kAkt.name;
    const werkGewaehlt = !!(zAkt && zAkt.werk);
    pads.push(base({ bg: PAD.hell, tag: 'KIT', main: 'RENAME', size: 9,
      down: function () { if (werkGewaehlt) { self.say('PRESET KIT', zAkt.name); return; } if (!kAkt || !zAkt || zAkt.i === undefined) return; self.setState({ overlay: 'name', kitLoesch: null, nameEd: { chars: (kAkt.name + LEERER_NAME).slice(0, 12).split(''), pos: Math.min(11, kAkt.name.length), mode: 'kitname', kit: zAkt.i } }); } }));
    pads.push(base({ bg: frage ? PAD.orange : PAD.dunkel, tag: 'KIT', main: 'DELETE', size: 9,
      down: function () {
        if (werkGewaehlt) { self.say('PRESET KIT', zAkt.name); return; }
        if (!kAkt) return;
        if (!frage) { self.setState({ kitLoesch: kAkt.name }); self.say('TAP AGAIN', 'DELETE ' + kAkt.name + '?'); return; }
        const rest = st.kits.filter(function (k) { return k.name !== kAkt.name; });
        const neu = kitZeilen(Object.assign({}, st, { kits: rest }));
        self.setState({ kits: rest, kitLoesch: null, kitSel: waehlbar(neu, Math.min(st.kitSel, neu.length - 1), -1), overlay: 'kits' });
        self.say('DELETED', kAkt.name);
      } }));
    for (let ki0 = 2; ki0 < 16; ki0++) pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '', size: 9, down: noop }));
  } else if (st.padMode === 'spuren') {
    // App (Willi, Lauf 6): 16 Pads = 16 Spuren; Tipp wählt ohne Ton, die Ansicht bleibt. Gewählte orange, LED = spielt.
    // Lauf 9 (Willi, bewusste Ausnahme der SHIFT-Regel): der Tipp springt zurück nach SPIEL, SHIFT geht aus.
    T.forEach(function (t, ti) {
      const on = ti === st.sel, own = owners(sichtbareNoten(t)), spielt = st.playing && audible(ti) && own[pos(t)] !== undefined; /* Prüfbefund 7: stumme Spuren leuchten nicht */
      const leer = ART[ti] === 'leer';
      pads.push(base({ bg: on ? PAD.orange : (leer ? PAD.dunkel : PAD.hell), leer: !on && leer, tag: String(ti + 1).padStart(2, '0'), main: NAMEN[ti], size: 9,
        // XMAS-Update 1.2.0 (Regel 2): zurück nach STEP, wenn ich aus STEP kam, sonst nach PLAY.
        led: spielt ? 1 : 0, down: function () { setMode(st.ebene1 === 'step' ? 'step' : 'spiel'); self.setState({ sel: ti, shift: false, kitWahl: null }); } }));
    });
  } else if (st.padMode === 'bearbeiten') {
    // App (Willi, Lauf 9): Teil-Aktionen, dann Spur und Takt — gewählte Spur im laufenden Teil, Takt unter dem Cursor,
    // egal in welcher Ansicht. KETTE leuchtet, solange sie an ist; TEIL LÖSCHEN, solange es auf das zweite Tippen wartet.
    for (let ei = 0; ei < 16; ei++) (function (a, ai) {
      if (!a) { pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '—', size: 9, down: noop })); return; }
      const h = st.hit === 1200 + ai, an = (a === 'CHAIN' && st.kette) || (a === 'DELETE PART' && st.teilFrage);
      pads.push(base({ bg: h || an ? PAD.orange : (ai < 4 ? PAD.grau : PAD.hell), gedrueckt: h, tag: EDIT_PAD[a][0], main: EDIT_PAD[a][1], size: 9,
        down: function () { self.flash(1200 + ai); self.bearbeiten(a); } }));
    })(EDIT_ACTIONS[ei], ei);
  } else if (st.padMode === 'stumm') {
    T.forEach(function (_t, i) {
      const m = !!TL.mute[i];
      pads.push(trackPad(i, m ? 'MUTE' /* Lauf 9: der Teil steht in der Kopfzeile; „STUMM · TEIL 1“ brach um */ : 'ON', m ? PAD.dunkel : PAD.hell, m, function () {
        const tl = st.teile.slice(), x = Object.assign({}, tl[st.teil]), mu = Object.assign({}, x.mute);
        if (mu[i]) delete mu[i]; else mu[i] = true; x.mute = mu; tl[st.teil] = x; self.setState({ teile: tl });
      }));
    });
  } else if (st.padMode === 'solo') {
    T.forEach(function (_t, i) {
      const so = !!st.solo[i];
      pads.push(trackPad(i, so ? 'SOLO' : (anySolo ? '—' : 'SOLO?'), so ? PAD.orange : PAD.hell, false, function () {
        const x = Object.assign({}, st.solo); if (x[i]) delete x[i]; else x[i] = true; self.setState({ solo: x });
      }));
    });
  } else if (st.padMode === 'teil') {
    // App (Lauf 9, Willi): 16 Pads = 16 Teile — vorhandene hell, laufender orange, nicht angelegte dunkel. Tipp
    // gestoppt = sofort, laufend = am Ende des Takts (wie bisher bei Szenen; Vorbild Elektron-Pattern).
    for (let ti = 0; ti < 16; ti++) (function (i) {
      const da = i < st.teile.length, isNow = i === st.teil, isQ = st.queued === i;
      // T4: Ein benannter Teil zeigt groß seinen Namen statt der Takte (die stehen in der Ansicht SONG).
      const tn = da && st.teile[i].name;
      pads.push(base({ bg: isNow ? PAD.orange : (da ? PAD.hell : PAD.dunkel), leer: !da, rahmen: isQ ? 3 : 0, tag: (isQ ? '→ ' : '') + 'PART ' + (i + 1) /* Gegenprüfung Lauf 9, Befund 11: „· NÄCHSTER“ brach bei 16 um */, main: tn ? tn : da ? takteJe[i] + (takteJe[i] === 1 ? ' BAR' : ' BARS') : '—', size: tn ? 9 : 10,
        down: function () { if (!da) { self.say('EDIT · NEW PART', 'PART ' + (i + 1) + ' MISSING'); return; } teilWaehlen(i); } }));
    })(ti);
  } else if (st.padMode === 'step') {
    stepPads();
  } else if (st.padMode === 'spiel' && vocals) {
    takePads();
  } else if (st.padMode === 'spiel' && ((ART[st.sel] !== 'melodie' && st.sel < 8) || (ART[st.sel] === 'schlag' && st.kitWahl === st.sel))) {
    // Kit-Spur 1–8 mit Schlag oder leer (Zwischenhalt Lauf 10, Befund 10: nach SLOT LEEREN keine Klaviatur; Vorbild
    // TR-8S, die Kit-Spuren bleiben Kit-Spuren). Nur ein Melodie-Klang dort spielt Töne. Lauf 13: auch ein Schlag auf
    // Spur 9–16, der über ein Kit-Pad gewählt wurde.
    kitPads(true);
  } else if (st.padMode === 'spiel' && ART[st.sel] === 'schlag') {
    // Lauf 10 (B24): ein Schlag auf Spur 9–16, anders gewählt als über ein Kit-Pad (SPUR, Taktzeilen, Rad) — die 16
    // Pads spielen ihn in 16 Lautstärken (Vorbild MPC „16 Levels“), gestoppt setzen sie ihn auf den Cursor-Step.
    stufenPads(16, true);
  } else if (st.padMode === 'spiel') {
    // Lauf 11 (B28, Willi): oben rechts OKT ↓ / OKT ↑ statt zweier Töne — 14 Töne = zwei Oktaven der Tonart, je Spur
    // um −2 … +2 Oktaven verschoben (Vorbild Push/Launchpad „Octave“). Gilt live, beim Einspielen und im Step.
    const okt = oktaveVon(st, st.sel);
    ([12, 13, 'ab', 'auf', 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3] as const).forEach(function (i) {
      if (i === 'ab' || i === 'auf') {
        const r = i === 'ab' ? -1 : 1, geht = Math.abs(okt + r) <= OKT_MAX;
        pads.push(base({ bg: geht ? PAD.grau : PAD.dunkel, tag: 'OCTAVE ' + (okt > 0 ? '+' : '') + okt, main: r < 0 ? 'OCT ↓' : 'OCT ↑', size: 12,
          down: function () {
            if (!geht) { self.say('LIMIT', 'OCTAVE ' + (okt > 0 ? '+' : '') + okt); return; }
            const o = Object.assign({}, st.okt); o[st.sel] = okt + r; self.setState({ okt: o }); self.say((okt + r > 0 ? '+' : '') + (okt + r), 'OCTAVE');
          } }));
        return;
      }
      const m = Math.max(0, Math.min(127, padM(i) + 12 * okt)), d = padStyle(role(m)), n = tonName(m), gehalten = st.hold !== null ? notes[st.hold] : null, dn = (!!gehalten && gehalten.toene.indexOf(m) >= 0) || st.hit === 500 + i;
      pads.push(base({ ton: true /* Lauf 13 (B10): spielt einen Ton — kein Klick */, bg: d[0], rahmen: d[1], gedrueckt: dn, tag: d[2], main: n[0], sub: n[1],
        down: function () {
          // App (Lauf 7, T9): zweites Pad auf einer einstimmigen Spur, während das erste gehalten ist = Glide.
          const glide = self.spielGehalten() > 0 && self.einstimmig(st.sel);
          self.klingen('spiel:' + i, st.sel, [m], glide ? 0.06 : 0); // App: Pad klingt, solange es gehalten wird
          const how = self.playNote(st.sel, m, glide);
          if (how !== 'step') { self.flash(500 + i); return; }
          // Lauf 9 (Willi): Ein Pad halten und weitere tippen = alle Töne auf denselben Step (mehrstimmige Spur).
          const h0 = self.state.hold, hn = h0 !== null ? self.state.tracks[st.sel].notes[h0] : null;
          if (hn && self.mehrstimmig(st.sel)) { self.putNote(st.sel, h0 as number, { toene: mitTon(hn.toene, m), akk: null }); return; }
          // Willi 2026-10-29 (wie bei Akkorden): Mitten in einer langen Note ist das ein neuer Anschlag — die alte endet hier,
          // die neue klingt bis dahin, wo die alte geendet hätte. Auf ihrem Anfang ersetzt der Ton wie bisher.
          if (curStart !== null && curStart !== cur) { self.putNote(st.sel, cur, { toene: [m], akk: null, len: curStart + (self.state.tracks[st.sel].notes[curStart] as Note).len - cur }); self.setState({ hold: cur }); return; }
          const start = curStart !== null ? curStart : cur; self.putNote(st.sel, start, { toene: [m], akk: null }); self.setState({ hold: start });
        },
        up: function () {
          // Nur ein Pad, das hier gedrückt wurde (nach einem Moduswechsel ist es schon losgelassen, Befund 3).
          if (!self.verklingen('spiel:' + i)) return;
          // Der Cursor springt weiter, wenn das letzte gehaltene Pad losgelassen ist.
          if (self.state.hold === null || self.spielGehalten() > 0) return;
          const h = self.state.hold, nn = self.state.tracks[self.state.sel].notes[h]; self.setState({ hold: null, cursor: Math.min(stepGrenze(self.state.meter) - 1, h + (nn ? nn.len : 1)) });
        } }));
    });
  } else if (st.padMode === 'formen' && vocals) {
    // Lauf 16 (Regel 13): FORMEN gibt es auf einer Vocals-Spur nicht — alle Pads dunkel, das Display sagt es.
    for (let vf = 0; vf < 16; vf++) pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '', size: 9, down: noop }));
  } else if (st.padMode === 'formen') {
    // Lauf 9, T11 (Willi): Pads = Abschnitte (Tipp legt ihre vier Werte auf die Seite MODUS), GRUNDSTELLUNG, SPEICHERN
    // (Name per Rad, landet unter SOUND → EIGENE). Im KIT gewählte Drum-Spur wird ebenso geformt.
    // Lauf 13 (B35, A1–A2): Reihe 1 SAMPLE … BEWEGUNG, Reihe 2 DRECK, STIMME, GRUNDSTELLUNG, SPEICHERN, Reihe 3 GRANULAR,
    // TONHÖHE, SCHLEIFE, ZUFALL, Reihe 4 spielt an.
    const abPad = function (j: number) {
      const on = j === (st.formAb || 0);
      pads.push(base({ bg: on ? PAD.orange : PAD.hell, tag: 'SHAPE', main: FORM_AB[j], size: 10,
        down: function () { self.setState({ formAb: j, formFrage: false }); } }));
    };
    [0, 1, 2, 3, 4, 5].forEach(abPad);
    const hg = st.hit === 300;
    pads.push(base({ bg: hg ? PAD.orange : (st.formFrage ? PAD.orange : PAD.dunkel), gedrueckt: hg, tag: 'SHAPE', main: 'INIT', size: 9,
      down: function () {
        self.flash(300);
        // Mit Nachfrage (wie TEIL LÖSCHEN): alle FORMEN-Werte und DECAY der Spur zurück.
        if (!st.formFrage) { self.setState({ formFrage: true }); self.say('TAP AGAIN', 'INIT?'); return; }
        self.updTrack(st.sel, function (t) { t.form = Object.assign({}, FORM_GRUND); t.knobs = Object.assign({}, t.knobs, { DECAY: 100 }); });
        self.setState({ formFrage: false }); self.hinweis('INIT'); self.say(trName, 'INIT');
      } }));
    pads.push(base({ bg: PAD.dunkel, tag: 'SHAPE', main: 'SAVE', size: 9,
      down: function () { if (ART[st.sel] === 'leer') { self.say('NO SOUND', 'SAVE'); return; } self.setState({ overlay: 'name', nameEd: { chars: LEERER_NAME.split(''), pos: 0, mode: 'form' }, formFrage: false, eigenFrage: null }); } }));
    [6, 7, 8, 9].forEach(abPad);
    // Lauf 10 (B19), Lauf 13 (A2): Reihe 4 spielt die gewählte Spur, damit man beim Formen hört, was man tut — Schlag in
    // vier Lautstärken (Vorbild MPC 16 Levels), Melodie als Grundton, Terz, Quinte, Oktave der Tonart. Ohne Klang dunkel.
    if (ART[st.sel] === 'schlag') stufenPads(4, false);
    else if (ART[st.sel] === 'melodie') anspielPads();
    else for (let fx0 = 0; fx0 < 4; fx0++) pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '', size: 9, down: noop }));
  } else if (st.padMode === 'mix') {
    // Lauf 9, T12 (Willi; Nicht-Liste für die Pad-Ansicht MIX gelockert): Pads = 16 Spuren, Tipp wählt; die Regler auf
    // MODUS stellen LAUTST., PAN, HALL, ECHO der gewählten Spur. Stumm/Solo des Teils dunkel, LED = spielt gerade.
    for (let mi = 0; mi < 16; mi++) (function (i) {
      const isSel = i === st.sel, an = audible(i);
      pads.push(base({ bg: isSel ? PAD.orange : (an ? PAD.hell : PAD.dunkel),
        tag: String(i + 1).padStart(2, '0') + ' · ' + T[i].vol, main: NAMEN[i], size: 9, led: active(i) ? 1 : 0,
        down: function () { self.setState({ sel: i, kitWahl: null }); } }));
    })(mi);
  } else if (st.padMode === 'master') {
    // Lauf 9, T12 (Willi): Summen-Effekte nach Ergebnis; tippen = an/aus, ★ höchstens 4 zugleich, Regler = Menge.
    // Lauf 12, T5 (Regel D12–D14): Reihe 4 = HALL und ECHO — tippen legt ihre Werte auf die Regler (leuchtet), noch
    // einmal tippen zeigt wieder die Mengen der Summen-Effekte.
    // F11 (Willi: „Ja, eigene Seite“): Das Pad unten rechts führt zu den Pedalen; dort stehen die fünf Pedale für die
    // Summe, unten rechts geht es zurück. Ein Pedal wählt beim Tipp seine Regler-Seite (Rahmen), der zweite schaltet.
    const mfx = st.masterFx || [], haupt = MASTER_FX.filter(function (n) { return !pedalSumme(n); });
    for (let xi = 0; xi < 16; xi++) (function (n, xi) {
      if (xi === 15) {
        pads.push(base({ bg: PAD.grau, tag: st.pedalPads ? 'BACK' : 'MORE', main: st.pedalPads ? '‹ MASTER' : 'PEDALS ▸', size: 10,
          down: function () { self.setState({ pedalPads: !st.pedalPads }); } }));
        return;
      }
      if (st.pedalPads) {
        const mp = PEDALE[xi];
        if (!mp) { pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '', size: 9, down: noop })); return; }
        const an = mfx.some(function (x) { return x.n === mp.summe; });
        pads.push(base({ bg: an ? PAD.orange : PAD.hell, rahmen: st.masterSeite === mp.id ? 3 : 0, tag: an ? 'ON' : 'MASTER', main: mp.summe, size: 10, down: function () { self.pedalMasterTipp(mp); } }));
        return;
      }
      if (n === 'HALL' || n === 'ECHO') {
        const seite: 'hall' | 'echo' = n === 'HALL' ? 'hall' : 'echo', offen = st.masterSeite === seite;
        pads.push(base({ bg: offen ? PAD.orange : PAD.grau, tag: offen ? 'KNOBS' : 'ROOM', main: n === 'HALL' ? 'REVERB' : n, size: 10,
          down: function () { self.setState({ masterSeite: offen ? null : seite, ovHide: false }); self.say(offen ? 'BUS AMOUNTS' : 'KNOBS', n === 'HALL' ? 'REVERB' : n); } }));
        return;
      }
      if (!n) { pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '', size: 9, down: noop })); return; }
      const on = mfx.some(function (x) { return x.n === n; });
      pads.push(base({ bg: on ? PAD.orange : PAD.hell, tag: on ? 'ON' : 'MASTER', main: n, size: 10,
        down: function () {
          const jetzt = self.state.masterFx || [];
          if (on) { self.setState({ masterFx: jetzt.filter(function (x) { return x.n !== n; }) }); self.say('OFF', n); return; }
          if (jetzt.length >= MASTER_PLAETZE) { self.say('MAX ' + MASTER_PLAETZE, 'MASTER'); return; }
          self.setState({ masterFx: jetzt.concat([{ n: n, m: 100 }]) }); self.say('ON', n);
        } }));
    })(xi < 12 ? haupt[xi] : ['HALL', 'ECHO', null, null][xi - 12], xi);
  } else if (st.padMode === 'kit') {
    drumIdx.forEach(function (ti) {
      const isSel = ti === st.sel;
      pads.push(base({ bg: isSel ? PAD.orange : PAD.hell, tag: String(ti + 1).padStart(2, '0') /* Lauf 10 (B24): Spurnummer wie auf den SPUR-Pads — der Spurname folgt dem Klang und brach als Etikett um („STREICHER SOLO“); der Klang steht groß darunter */, main: slotName(T[ti].sound, ti) || '—' /* App: Teil- und Kitname */, size: 9,
        down: function () { self.setState({ sel: ti, kitWahl: null }); } }));
    });
    KIT_ACTIONS.forEach(function (a, ai) {
      if (!a) { pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '—', size: 9, down: noop })); return; }
      const h = st.hit === 600 + ai;
      pads.push(base({ ton: a === 'PREVIEW' /* Gegenprüfung Lauf 13, Befund 6: spielt einen Ton */, bg: h ? PAD.orange : PAD.dunkel, gedrueckt: h, tag: 'KIT', main: a, size: 9,
        down: function () {
          self.flash(600 + ai);
          const slot = st.sel < 8 ? st.sel : drumIdx[0]; // Lauf 10 (B24): Kit-Slot = Spur 1–8, welcher Klang auch darauf liegt
          // App (Lauf 7, T15): echte Kit-Teile der Rolle des Slots statt Mockup-Platzhaltern ohne Klang.
          // App (Lauf 8, B13): alle Kit-Teile in der Ordnung der SOUND-Ordner; Start beim Teil des Slots, sonst beim
          // Unterordner seiner Rolle.
          if (a === 'PICK SAMPLE') {
            const sl0 = kitSampleListe(st); let si0 = sl0.findIndex(function (e) { return !e.kopf && (e.sample ? eintragKlang(e) === T[slot].sound : e.name === teilName(T[slot].sound, slot)); });
            if (si0 < 0) si0 = waehlbar(sl0, sl0.findIndex(function (e) { return e.kopf === 'ordner' && e.name === SLOT_ORDNER[slot]; }), 1);
            self.setState({ sel: slot, overlay: 'samples', smpSel: si0 });
          }
          // Lauf 10 (B19, Willi): Bei offener SAMPLE-Liste spielt VORHÖREN den markierten Eintrag, nicht den geladenen.
          else if (a === 'PREVIEW' && vorhoerName) { clearTimeout(self._vT) /* Befund 8: nicht zweimal */; if (self.props.klangVorhoeren) self.props.klangVorhoeren(vorhoerName, slot); self.say(vorhoerName, 'PREVIEW'); }
          // Zwischenhalt Lauf 10, Befund 6: ein Melodie-Klang im Slot klingt 4 Steps (Länge 0 hieße dort einen Frame).
          else if (a === 'PREVIEW') { if (self.props.vorhoeren && ART[slot] !== 'leer' && ART[slot] !== 'vocals') self.props.vorhoeren(slot, 57, 0, ART[slot] === 'schlag' ? 0 : 4); /* App: klingt */ self.say(T[slot].sound ? slotName(T[slot].sound, slot) : '—', 'PREVIEW'); }
          // App (Lauf 8, B12/B5, Willi): KIT SPEICHERN fragt nach einem Namen (Rad = Buchstabe, FERTIG = fertig, Lauf 11), leer
          // beginnend; die 8 Slots samt FORMEN gerätweit. Gleicher Name ersetzt erst nach Nachfrage.
          else if (a === 'SAVE KIT') self.setState({ overlay: 'name', nameEd: { chars: LEERER_NAME.split(''), pos: 0, mode: 'kit' }, kitFrage: null });
          else if (a === 'LOAD KIT') { const kz = kitZeilen(st), gel = kz.findIndex(function (z) { return !z.kopf && z.name === st.kitName; }); self.setState({ overlay: 'kits', kitLoesch: null, kitSel: gel >= 0 ? gel : 1 }); } /* F25: öffnet immer, die fertigen Kits stehen oben */
          else if (a === 'COPY SLOT') { self.setState({ slotClip: kitSlot(T[slot]) }); self.say(NAMEN[slot], 'SLOT COPIED'); }
          else if (a === 'PASTE SLOT') { const clip = st.slotClip; if (clip) { self.updTrack(slot, function (t) { slotSetzen(t, clip); }); self.say(NAMEN[slot], 'PASTED'); } else self.say('EMPTY', 'CLIPBOARD'); }
          else if (a === 'CLEAR SLOT') { self.updTrack(slot, function (t) { t.sound = ''; }); self.say(NAMEN[slot], 'SLOT CLEARED'); }
        } }));
    });
  } else if (st.padMode === 'tonart') {
    ROOTS.forEach(function (r, ri) { const on = ri === st.root; pads.push(base({ bg: on ? PAD.orange : PAD.hell, tag: 'ROOT', main: r, size: 16, down: function () { self.setState({ root: ri }); self.say(r + ' ' + SCALES[st.scale], 'KEY'); /* Lauf 9, T6 */ } })); });
    SCALES.forEach(function (sc, si) { const on = si === st.scale; pads.push(base({ bg: on ? PAD.orange : PAD.dunkel, tag: 'SCALE', main: sc, size: 10, down: function () { self.setState({ scale: si }); self.say(ROOTS[st.root] + ' ' + sc, 'KEY'); } })); });
  } else if (st.padMode === 'fx') {
    PFX.forEach(function (f, j) {
      const held = !!st.held[j], lat = !!st.latch[j], on = held || lat;
      pads.push(base({ bg: on ? PAD.orange : PAD.dunkel, gedrueckt: held, tag: lat ? 'LATCH' : 'HOLD', main: f, size: 9,
        down: function () { const now = Date.now(), h = Object.assign({}, self.state.held); h[j] = true; const l = Object.assign({}, self.state.latch); if (now - (self._tap[j] || 0) < 320) l[j] = !l[j]; self._tap[j] = now; self.setState({ held: h, latch: l }); },
        up: function () { const h = Object.assign({}, self.state.held); delete h[j]; self.setState({ held: h }); } }));
    });
  } else if (st.padMode === 'spurfx') {
    // App (Willi, Lauf 5): Pads zeigen die 019-Presets, deren Ziel zum Klang der Spur passt; freie Pads leer.
    const sfxListe = self.props.spurFx ? self.props.spurFx(st.sel) : SFX;
    // F11 (Willi: „Ja, eigene Seite“): Auf jeder Spur außer VOCALS führt das Pad unten rechts zu den Pedalen. Dort stehen
    // oben die fünf Pedale dieser Spur, auf einer Drum-Spur ab der dritten Reihe dieselben für alle Drums zusammen (sie
    // belegen wie GLUE DRUMS keinen Platz der Spur); unten rechts geht es zurück. Ein Pedal wählt beim Tipp seine
    // Regler-Seite (Rahmen), der zweite Tipp schaltet (`stimmFxTipp`, `pedalDrumsTipp`).
    const mitPed = mitPedalen(tr.sound), alleDrums = mitDrumPedalen(tr.sound, st.sel), leeresPad = function () {
      pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '—', size: 9, down: function () { if (self.state.fxSeite) self.setState({ fxSeite: null }); } }));
    };
    if (mitPed && st.pedalPads) for (let pi = 0; pi < 16; pi++) (function (pi) {
      if (pi === 15) { pads.push(base({ bg: PAD.grau, tag: 'BACK', main: '‹ EFFECTS', size: 9, down: function () { self.setState({ pedalPads: false, fxSeite: null }); } })); return; }
      const drums = pi >= 8, pp = PEDALE[drums ? pi - 8 : pi];
      if (!pp || (drums && !alleDrums)) { leeresPad(); return; }
      const rahmen = fxSeite && fxSeite.name === (drums ? pp.drums : pp.preset) && !st.recSeite ? 3 : 0;
      if (drums) {
        pads.push(base({ bg: (st.drumPedal[pp.id] || 0) > 0 ? PAD.dunkel : PAD.hell, rahmen: rahmen, tag: 'ALL DRUMS', main: pp.drums, size: 9, down: function () { self.pedalDrumsTipp(pp); } }));
        return;
      }
      const an = tr.chain.indexOf(pp.preset) >= 0;
      pads.push(base({ bg: an ? PAD.dunkel : PAD.hell, rahmen: rahmen, tag: an ? 'ON' : 'TRACK', main: pp.summe, size: 9, down: function () { self.stimmFxTipp(pp.preset); } }));
    })(pi);
    else for (let si = 0; si < 16; si++) (function (f, si) {
      if (mitPed && si === 15) { pads.push(base({ bg: PAD.grau, tag: 'MORE', main: 'PEDALS ▸', size: 9, down: function () { self.setState({ pedalPads: true, fxSeite: null }); } })); return; }
      // Gegenprüfung V4: Auch ein leeres Pad ist „ein anderes Pad“ — es beendet die Regler-Seite eines Stimm-Effekts.
      if (!f) { pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '—', size: 9, down: function () { if (self.state.fxSeite) self.setState({ fxSeite: null }); } })); return; }
      // App (Willi, Lauf 6): „Drums zusammenkleben“ ist eine Kit-Einstellung — wirkt auf alle Drum-Spuren, belegt
      // keinen der drei Plätze der Spur.
      if (f === 'Glue Drums') {
        const kOn = st.drumKleber > 0;
        pads.push(base({ bg: kOn ? PAD.dunkel : PAD.hell, tag: 'ALL DRUMS', main: f.toUpperCase(), size: 9,
          // App (Lauf 7): Ausschalten merkt sich die Menge, Einschalten stellt sie wieder her (wie ein Bypass).
          down: function () { const k = self.state.drumKleber; self.setState(k > 0 ? { drumKleber: 0, kleberMerk: k, fxSeite: null } : { drumKleber: self.state.kleberMerk || 100, fxSeite: null }); } }));
        return;
      }
      const on = tr.chain.indexOf(f) >= 0;
      // Lauf 18 (R2): Die drei Stimm-Effekte wählen beim Tipp ihre Regler-Seite (`stimmFxTipp`); ihr Pad trägt den Rahmen,
      // solange seine Regler zu sehen sind.
      if (istStimmFx(f)) {
        pads.push(base({ bg: on ? PAD.dunkel : PAD.hell, rahmen: fxSeite && fxSeite.name === f && !st.recSeite ? 3 : 0, tag: on ? 'ON' : 'VOICE', main: stimmFxAnzeige(f), size: 9,
          down: function () { self.stimmFxTipp(f); } }));
        return;
      }
      pads.push(base({ bg: on ? PAD.dunkel : PAD.hell, tag: on ? 'ON' : 'TRACK', main: f.toUpperCase(), size: 9,
        down: function () { self.fxUmschalten(f); } }));
    })(sfxListe[si], si);
  } else if (st.padMode === 'akkord') {
    // „Akkorde neu“ (Willi 2026-10-27): Reihen 1–2 = die 7 Akkorde der Tonart + SPIELART (A2), Reihe 3 = 4 Akkorde
    // außerhalb der Tonart (A3), Reihe 4 = VORSCHUB (A5). Lichtsprache wie SPIEL (Willi 2026-10-31): orange = liegt auf
    // dem Step am Cursor, blassorange BEST = folgt oft auf den Akkord vor dem Cursor, Rahmen ALSO = folgt seltener (A4),
    // hell = in der Tonart, dunkel = außerhalb. Drum- und Vocals-Spuren: „—“.
    drumSpur = ART[st.sel] === 'schlag' || ART[st.sel] === 'vocals'; // Lauf 16: Vocals-Spur ohne Akkorde
    const akCur = curNote && curNote.akk ? curNote.akk.c : -1, akArt = curNote && !drumSpur ? (curNote.art || 0) : st.akk.art;
    const akNotes = notes;
    for (let ak0 = st.cursor - 1; ak0 >= 0 && akVor === null; ak0--) { const akN = akNotes[ak0]; if (akN && akN.akk) akVor = akN.akk.c; }
    const weiter = weiterAkkorde(akVor, st.scale);
    const akkordPadVon = function (j: number) {
      const h = st.hit === 100 + j, on = akCur === j && !drumSpur, oft = !drumSpur && weiter.oft.indexOf(j) >= 0, geht = !drumSpur && weiter.moeglich.indexOf(j) >= 0;
      pads.push(base({ ton: !drumSpur /* Lauf 13 (B10): der Akkord klingt — kein Klick */, bg: h || on ? PAD.orange : oft ? PAD.hellorange : j >= 7 ? PAD.dunkel : PAD.hell, rahmen: geht && !on ? 3 : 0, gedrueckt: h,
        tag: on ? 'ON STEP' : oft ? 'BEST' : geht ? 'ALSO' : j >= 7 ? 'BORROWED' : 'CHORD', main: drumSpur ? '—' : akkordName(j, st.root, st.scale), size: 16,
        down: function () { if (drumSpur) return; self.flash(100 + j); self.akkordPad(j, true); },
        up: function () { if (!drumSpur) self.akkordPad(j, false); } }));
    };
    for (let cj = 0; cj < 7; cj++) akkordPadVon(cj);
    const hs = st.hit === 107;
    pads.push(base({ bg: hs ? PAD.orange : PAD.dunkel, gedrueckt: hs, tag: 'ARP', main: SPIELARTEN[akArt], size: 10,
      down: function () { self.flash(107); const n = (akArt + 1) % SPIELARTEN.length; self.akkordWahl({ art: n }); self.say(SPIELARTEN[n], 'ARP'); } }));
    for (let gj = 7; gj < 11; gj++) akkordPadVon(gj);
    VORSCHUB_NAMEN.forEach(function (vn, j) {
      const on = st.akk.vor === j;
      pads.push(base({ bg: on ? PAD.orange : PAD.grau, tag: 'ADVANCE', main: vn, size: 10,
        down: function () { self.akkordWahl({ vor: j }); self.say(vn, 'ADVANCE'); } }));
    });
  } else if (st.padMode === 'sound') {
    // Lauf 10 (B20, Willi): Eine Kategorie ohne Ordner ist dunkel und ohne Wirkung (seit Lauf 15 hat jede einen).
    CATS.forEach(function (cname, ci) {
      if (!ordnerVon(st, ci).length) { pads.push(base({ bg: PAD.dunkel, leer: true, tag: 'CATEGORY', main: cname, size: 10, down: noop })); return; }
      const on = ci === st.cat; pads.push(base({ bg: on ? PAD.orange : PAD.dunkel, tag: 'CATEGORY', main: cname, size: 10, down: function () { if (st.aufnahme && !on) self.aufnahmeEnde(false) /* Lauf 15: SAMPLE verlassen verwirft */; self.setState({ cat: ci, ordner: 0, sel2: ersterKlang(ordnerVon(st, ci)[0].eintraege), ovHide: false }); } }));
    });
    // App (Lauf 8, B13, Willi): untere Pads = Unterordner der Kategorie; Lauf 11 (B29): das letzte Pad ist VORHÖREN.
    // XMAS-Update 1.2.0 (Regel 10, wie in 1.0.0): in SAMPLE liegen dort RECORD · IMPORT · RESAMPLE · TYPE · NAME · DELETE ·
    // VOCALS · PREVIEW; die Gruppen der Samples klappen in der Liste auf (Regel 12).
    const mehr = ordnerListe.length > ORDNER_PADS, inSample = CATS[st.cat] === 'SAMPLE';
    if (inSample) SAMPLE_AKTIONEN.forEach(function (a, ai) {
      const h = st.hit === 820 + ai;
      // „RESAMPLE“ ist das längste Wort ohne Trennstelle: eine Stufe kleiner, sonst bricht es mitten im Wort um.
      pads.push(base({ bg: h ? PAD.orange : PAD.hell, gedrueckt: h, tag: 'SAMPLE', main: a, size: a.length > 7 ? 8 : 9,
        down: function () { self.flash(820 + ai); self.sampleAktion(a, list[st.sel2]); } }));
    });
    else for (let oi = 0; oi < ORDNER_PADS; oi++) (function (o) {
      // Letztes Ordner-Pad bei mehr Ordnern: zeigt den gewählten der übrigen, ein Tipp darauf schaltet weiter.
      const bank = mehr && o === ORDNER_PADS - 1, z = bank && ordnerNr >= o ? ordnerNr : o, ord = ordnerListe[z];
      if (!ord) { pads.push(base({ bg: PAD.dunkel, leer: true, tag: '', main: '', size: 9, down: noop })); return; }
      const on = z === ordnerNr;
      pads.push(base({ bg: on ? PAD.orange : PAD.hell, tag: bank ? 'FOLDER ▸' : 'FOLDER', main: ord.name, size: 9,
        down: function () {
          const ziel = bank && on ? (z + 1 < ordnerListe.length ? z + 1 : o) : z, oz = ordnerListe[ziel];
          self.setState({ ordner: ziel, sel2: ersterKlang(oz.eintraege), ovHide: false });
        } }));
    })(oi);
    pads.push(vorhoerPad());
  }
  // ---------- Listen ----------
  const chain = [0, 1, 2].map(function (i) { const f = tr.chain[i], m = (tr.chainMenge || [])[i]; return { mark: String(i + 1), name: f ? f.toUpperCase() : '— empty —', tag: f ? (m === undefined ? 100 : m) + '%' : '' /* App: echte Menge (Lauf 5) */, bg: 'transparent', fg: f ? F.displayHell : F.leerSchrift }; });
  const PROJ = ['NAME: ' + st.projName, 'ARTIST: ' + (st.interpret || '—') /* B60 (P2) */, 'SAVE', 'SAVE AS' /* B59 (P1) */, 'LOAD', 'DELETE' /* Willi 2026-10-25: wie LADEN */, 'NEW PROJECT', 'EXPORT WAV', 'EXPORT STEMS', 'TAP TEMPO' /* KEY liegt seit F15 auf SHIFT + CHORD */] /* Lauf 9: SETUP ist eine Stellung des ANSICHT-Schiebers */;
  function win(items: string[], sel: number, mk?: Liste['mk'], zeilen = tourOffen ? 4 : 6, markiert = true) { const t0 = Math.max(0, Math.min(sel - (!tourOffen ? 2 : zeilen >= 3 ? 1 : 0 /* unter ‹ BACK: die gewählte Zeile und die nächste */), items.length - zeilen)); return items.slice(t0, t0 + zeilen).map(function (it, k) { const i = t0 + k, on = markiert && i === sel, m: Zeilenzusatz = mk ? mk(it, i) : {}; return { mark: m.mark || '', name: m.name || it, tag: m.tag || '', bg: on ? F.displayHell : 'transparent', fg: on ? F.displayGrund : (m.kopf === 'genre' ? F.displayGrau : F.displayHell) }; }); }
  function projAction(a: string) {
    if (a === 'NAME' || a === 'ARTIST' || a === 'SAVE AS') {
      // B59/B60: Namenseingabe mit dem jetzigen Wert (SPEICHERN ALS: dem Projektnamen), Stelle hinter dem letzten Zeichen.
      const w0 = a === 'ARTIST' ? st.interpret || '' : st.projName, nm0 = (w0 + LEERER_NAME).slice(0, 12).split('');
      self.setState({ overlay: 'name', projFrage: null, nameEd: { chars: nm0, pos: Math.min(11, w0.length), mode: a === 'NAME' ? 'rename' : a === 'ARTIST' ? 'interpret' : 'als' } }); return;
    }
    // Lauf 11 (B26, Willi): Trägt ein anderes Projekt denselben Namen, ersetzt SPEICHERN es erst nach Nachfrage
    // (zweites SET, wie beim Kit) — vorher löschte es das andere still.
    if (a === 'SAVE') {
      // Gegenprüfung Lauf 11, Befund 3: ersetzt werden alle anderen dieses Namens — die Nachfrage nennt ihre Zahl.
      const gleich = (st.projects || []).filter(function (p) { return p.name === st.projName && p.id !== undefined && p.id !== st.projId; }).length;
      if (gleich && st.projFrage !== st.projName) { self.setState({ projFrage: st.projName }); self.say('PRESS SET AGAIN', 'REPLACE ' + (gleich > 1 ? gleich + '× ' : '') + st.projName + '?'); return; }
      self.setState({ projFrage: null });
      if (self.props.speichern) { self.props.speichern(); return; } /* App: in die Ablage (Lauf 4) */ const pl = st.projects.filter(function (p) { return p.name !== st.projName; }); pl.unshift({ name: st.projName, bpm: st.bpm }); self.setState({ projects: pl }); self.say(st.projName, 'SAVED'); return; }
    if (a === 'LOAD') { self.setState({ overlay: 'projekte', plSel: 0 }); return; }
    // Willi 2026-10-25: PROJEKT › LÖSCHEN öffnet die Projektliste wie LADEN; SET fragt, das zweite SET löscht.
    if (a === 'DELETE') { self.setState({ overlay: 'projLoeschen', plSel: 0, projLoesch: null }); return; }
    if (a === 'NEW') {
      if (!st.newConfirm) { self.setState({ newConfirm: true }); self.say('AGAIN', 'NEW PROJECT?'); return; }
      self.setState({ newConfirm: false, overlay: 'name', nameEd: { chars: LEERER_NAME.split(''), pos: 0, mode: 'new' } }); return;
    }
    if (a === 'TAP TEMPO') { const now = Date.now(), last = self._tap0 || 0; self._tap0 = now; if (now - last > 200 && now - last < 1500) { const b = Math.round(60000 / (now - last)); self.setState({ bpm: b }); self.say(b + ' BPM', 'TAP TEMPO'); } else self.say('KEEP TAPPING', 'TAP TEMPO'); return; }
    // App (Lauf 7, G6): Export über den Motor (eigener Faden); danach die Auswahl im Display (Lauf 12, B41).
    if ((a === 'EXPORT WAV' || a === 'EXPORT STEMS') && self.props.exportieren) { self.props.exportieren(a === 'EXPORT WAV' ? 'wav' : 'stems'); return; }
    self.say(st.projName + (a === 'EXPORT WAV' ? '.WAV' : ' · 16 TRACKS'), a + ' · SHARE');
  }
  // App (Lauf 8, B13): Klang-Listen mit Zwischenzeilen — Unterordner hell mit ■, Genre grau; nie wählbar.
  // F18: Ein Sample zeigt seinen langen Namen aus dem Dateinamen (in der markierten Zeile läuft er durch, Maschine.tsx).
  const mkKlang = function (e: Klangzeile): Zeilenzusatz { if (e.sample) return Object.assign({ name: e.sample.datei || e.sample.name }, eintragKlang(e) === tr.sound ? { mark: '●', tag: 'LOADED' } : { tag: e.sample.art === 'melodie' ? tonName(e.sample.grundton).join('') : 'ONE-SHOT' }) /* Lauf 15: Art bzw. Grundton */; if (e.eigen) return eigenVon(st, tr) === e.eigen ? { mark: '●', tag: 'LOADED' } : { tag: e.werk ? 'PRESET' : 'USER' } /* F26 */; if (e.klapp) return { mark: e.offen ? '−' : '+', name: e.name, tag: e.offen ? '' : 'SET OPENS' } /* D2 */; if (e.kopf) return { kopf: e.kopf, mark: e.kopf === 'ordner' ? '■' : '', name: e.kopf === 'genre' ? '· ' + e.name : e.name }; return e.name === teilName(tr.sound, st.sel) /* ganze Kits (ältere Projekte): ihr Teil */ ? { mark: '●', tag: 'LOADED' } : {}; };
  const namenVon = function (es: Eintrag[]) { return es.map(function (e) { return e.name; }); };
  const ossZeilen = overlay === 'osstext' ? lizenzZeilen(st.ossSel || 0) : [];
  const LISTS: Record<string, Liste> = {
    sound: { items: namenVon(list), eintraege: list, sel: st.sel2, key: 'sel2', left: CATS[st.cat] + ' · ' + ordnerJetzt.name, mk: function (_n, i) { return mkKlang(list[i]); },
      set: function () {
        const e = list[st.sel2]; if (!e || e.kopf) return;
        if (e.klapp) { genreUmschalten(self, e, 'sel2', function (s2) { const os2 = ordnerVon(s2, s2.cat); return os2[Math.max(0, Math.min(s2.ordner || 0, os2.length - 1))].eintraege; }); return; }
        if (e.genre) self.setState({ drumGenre: e.genre }); // D1: das zuletzt gewählte Genre
        // Lauf 15 (Regel 13): Steht die LÖSCHEN-Nachfrage für dieses Sample, löscht SET es.
        // Gegenprüfung Befund 2: erst, wenn die Frage im Display stand (die Zahl der Projekte ist da).
        // Davor ist SET ohne Wirkung (kein Laden, kein Löschen).
        if (st.sampleLoesch && e.sample && e.sample.id === st.sampleLoesch.id) { if (st.sampleLoesch.n) self.sampleLoeschen(e.sample); return; }
        // Lauf 15 (B33): ein Sample liegt danach mit seiner ID auf der Spur (Regel 1, SET lädt es wie jeden Klang).
        if (e.sample) { self.updTrack(st.sel, function (t) { t.sound = eintragKlang(e); }); self.setState({ sampleGruppe: gruppeVon(e.sample) } /* F21: zuletzt benutzte Gruppe */); self.say(e.name, 'LOADED'); return; }
        // Lauf 9, T11: ein eigener Klang bringt Klang, FORMEN und DECAY mit.
        const eigen = e.eigen;
        if (eigen) {
          self.updTrack(st.sel, function (t) { t.sound = eigen.sound; t.form = formEinsetzen(eigen.form); t.knobs = Object.assign({}, t.knobs, { DECAY: eigen.decay }); });
          self.say(e.name, 'LOADED'); return;
        }
        self.updTrack(st.sel, function (t) { t.sound = e.name; }); self.say(e.name, 'LOADED');
      } },
    projekt: { items: PROJ, sel: Math.min(st.projSel, PROJ.length - 1) /* ein gemerkter Platz hinter dem Ende (früher KEY) */, key: 'projSel', left: 'PROJECT · ' + st.projName, set: function () { projAction(['NAME', 'ARTIST', 'SAVE', 'SAVE AS', 'LOAD', 'DELETE', 'NEW', 'EXPORT WAV', 'EXPORT STEMS', 'TAP TEMPO'][Math.min(st.projSel, PROJ.length - 1)]); } },
    setup: { items: SETUP_ITEMS.map(function (x) { return x.n; }), sel: st.setupSel, key: 'setupSel', left: 'SETUP',
      // App (Lauf 7, T16): AUDIO-PUFFER zeigt dazu, was das System wirklich liefert (Backlog T1); INFO öffnet die Credits.
      mk: function (_n, i) { return { tag: i === AUDIO_PUFFER && st.pufferIst && String(st.pufferIst) !== SETUP_ITEMS[i].v[st.setup[i]] ? SETUP_ITEMS[i].v[st.setup[i]] + ' · ACTUAL ' + st.pufferIst : i === INFO || i === BEWERTEN || i === HANDBUCH ? '▸' : i === TOUR ? SETUP_ITEMS[i].v[Math.min(st.setup[i], setupWahl(st, i) - 1)] + ' ▸' : SETUP_ITEMS[i].v[st.setup[i]] }; },
      set: function () {
        if (st.setupSel === INFO) { self.setState({ overlay: 'info', infoSel: 0 }); return; }
        // F12: SET startet die gewählte Tour von vorn, nach einer Nachfrage, weil sie ein neues Projekt anlegt (Willi
        // 2026-11-29: keine Kapitel zur Auswahl; 2026-12-01: VALUE wählt zwischen BASICS und XMAS).
        if (st.setupSel === TOUR) { self.tourStarten(); return; }
        // F5 (W6): Bewertungsseite im App Store; außerhalb der App (Browser) gibt es sie nicht.
        if (st.setupSel === BEWERTEN) { if (self.props.bewertungOeffnen) { self.props.bewertungOeffnen(); self.say('APP STORE', 'RATE TAKTKERN'); } else self.say('ONLY ON IPHONE', 'RATE TAKTKERN'); return; }
        // F13: die Anleitung als PDF (Apples PDF-Ansicht, Teilen-Knopf); außerhalb der App (Browser) gibt es sie nicht.
        if (st.setupSel === HANDBUCH) { if (self.props.handbuchZeigen) { self.props.handbuchZeigen(); self.say('PDF', 'MANUAL'); } else self.say('ONLY ON IPHONE', 'MANUAL'); return; }
        // Lauf 9 (Willi): HILFE in der Stellung SETUP; sie beginnt beim Thema der gerade benutzten Funktion.
        if (st.setupSel === HILFE) { self.setState({ overlay: 'hilfe', helpIdx: Math.max(0, HELP_TOPICS.indexOf(st.padMode === 'sound' && CATS[st.cat] === 'SAMPLE' ? 'sample' : st.padMode === 'spiel' && vocals ? 'vocals' /* Lauf 16 */ : st.padMode) /* Lauf 15 */) }); return; }
        if (st.setupSel === WERKSEINSTELLUNG) { if (!st.resetConfirm) { self.setState({ resetConfirm: true }); self.say('PRESS SET AGAIN', 'FACTORY RESET?'); return; } self.setState({ setup: SETUP_ITEMS.map(function (x) { return x.d; }), resetConfirm: false }) /* App (T16): nur die SETUP-Werte; Projekte und eigene Kits bleiben */; self.say('RESET', 'SETUP'); return; }
        const x = st.setup.slice(); x[st.setupSel] = (x[st.setupSel] + 1) % setupWahl(st, st.setupSel); self.setState({ setup: x });
        if (st.setupSel === SKIN) self.say('SKIN · ' + SETUP_ITEMS[SKIN].v[x[SKIN]], 'SETUP'); /* Skins (S2) */
      } },
    samples: { items: namenVon(smpListe), eintraege: smpListe, sel: st.smpSel, key: 'smpSel', left: 'SAMPLE · ' + trName, mk: function (_n, i) { return mkKlang(smpListe[i]); },
      set: function () {
        const e = smpListe[st.smpSel]; if (!e || e.kopf) return;
        if (e.klapp) { genreUmschalten(self, e, 'smpSel', kitSampleListe); return; }
        if (e.genre) self.setState({ drumGenre: e.genre });
        if (e.sample) self.setState({ sampleGruppe: gruppeVon(e.sample) }); // F21: zuletzt benutzte Gruppe
        self.updTrack(st.sel, function (t) { t.sound = eintragKlang(e); }); self.say(e.name, 'IN SLOT ' + trName);
      } },
    // App (Lauf 7, T16, O3): Credits aus dem Klangverzeichnis (alle CC0 oder gemeinfrei, Runde 26); SET zeigt den Titel.
    // Lauf 9: HILFE — Rad wählt das Thema, das Display zeigt seinen Text, SET führt zurück zur Liste.
    hilfe: { items: HELP_TOPICS.map(function (t) { return PAD_NAMES[t]; }), sel: st.helpIdx || 0, key: 'helpIdx', left: 'HELP · ' + PAD_NAMES[HELP_TOPICS[st.helpIdx || 0]],
      set: function () { self.setState({ overlay: null }); } },
    // Willi 2026-10-30: als letzte Zeile SOFTWARE LICENSES (erst OPEN SOURCE, Willi: „klingt komisch“) — SET öffnet die Bibliotheken der App, SET auf einer den vollen
    // Lizenztext (Rad blättert), SET dort führt zurück zur Liste.
    info: { items: CREDITS.map(function (c) { return c.name; }).concat('SOFTWARE LICENSES'), sel: st.infoSel || 0, key: 'infoSel', left: INFO_KOPF /* Lauf 14 (D14): Name und Version der App; die Liste sind die Credits */, mk: function (_n, i) { return { tag: i < CREDITS.length ? CREDITS[i].lizenz : '▸' }; },
      set: function () { const c = CREDITS[st.infoSel || 0]; if (c) self.say(c.titel, c.lizenz); else self.setState({ overlay: 'oss', ossSel: 0 }); } },
    oss: { items: OPEN_SOURCE.map(function (b) { return b.name; }), sel: st.ossSel || 0, key: 'ossSel', left: 'SOFTWARE LICENSES', mk: function (_n, i) { return { tag: OPEN_SOURCE[i].lizenz }; },
      set: function () { self.setState({ overlay: 'osstext', ossZeile: 0 }); } },
    // Rad = erste sichtbare Zeile; es hält an, wenn die letzte Zeile unten steht.
    osstext: { items: ossZeilen.slice(0, Math.max(1, ossZeilen.length - 5)), sel: st.ossZeile || 0, key: 'ossZeile', left: (OPEN_SOURCE[st.ossSel || 0] || {}).name,
      set: function () { self.setState({ overlay: 'oss' }); } },
    kits: { items: kitListe.map(function (z) { return z.name; }), eintraege: kitListe, sel: st.kitSel, key: 'kitSel', left: 'KITS',
      mk: function (n, i) { const z = kitListe[i]; if (z.kopf) return { kopf: 'ordner', mark: '■', name: n }; return n === st.kitName ? { mark: '●', tag: 'LOADED' } : { tag: z.werk ? 'PRESET' : 'USER' }; },
      // App (Lauf 7, T15; Lauf 8): Laden setzt die 8 Drum-Spuren (Klang, Stimmung, Pan, Lautstärke, Decay, Filter und
      // die FORMEN-Werte) — erst mit SET.
      set: function () {
        const kit = kitVonZeile(st, kitListe[st.kitSel]); if (!kit) return;
        const tracks = st.tracks.slice();
        drumIdx.forEach(function (ti, j) { const slot = kit.slots[j]; if (!slot) return; const t = Object.assign({}, tracks[ti]); slotSetzen(t, slot); tracks[ti] = t; });
        // Lauf 9, T13: Laden schließt die Liste (auf den Pads liegen sonst UMBENENNEN/LÖSCHEN statt der Slots).
        self.setState({ tracks: tracks, kitName: kit.name, overlay: null, kitLoesch: null });
        // Lauf 15 (Gegenprüfung Befund 12): ein Slot mit gelöschtem Sample bleibt still — das Display sagt es.
        const still = fehlendeSamples(drumIdx.map(function (ti) { return tracks[ti]; }));
        if (still) self.say(still + (still === 1 ? ' SLOT SILENT' : ' SLOTS SILENT'), 'SAMPLE MISSING'); else self.say(kit.name, 'KIT LOADED');
      } },
    // Lauf 12 (B41): Auswahl nach dem Export. IN DATEIEN SICHERN und TEILEN lassen die Liste offen (danach geht auch das
    // andere), FERTIG schließt; die Datei bleibt im Ordner der App.
    export: { items: namenVon(EXPORT_WAHL), eintraege: EXPORT_WAHL, sel: st.exportSel || 0, key: 'exportSel',
      left: st.exportFertig ? st.exportFertig.titel + ' · ' + (st.exportFertig.n === 1 ? 'SAVED' : st.exportFertig.n + ' FILES') : 'EXPORT',
      mk: function (n, i) { return EXPORT_WAHL[i].kopf ? { kopf: 'genre', name: n } : {}; },
      set: function () {
        const a = EXPORT_WAHL[st.exportSel || 0].name;
        if (a === 'DONE') { self.setState({ overlay: null, exportFertig: null }); return; }
        if (self.props.exportZeigen) self.props.exportZeigen(a === 'SHARE' ? 'teilen' : 'dateien');
      } },
    projekte: { items: st.projects.map(function (p) { return p.name; }), sel: st.plSel, key: 'plSel', left: 'LOAD PROJECT', mk: function (n, i) { return { tag: st.projects[i].bpm + ' BPM', mark: (st.projects[i].id !== undefined ? st.projects[i].id === st.projId : n === st.projName) ? '●' : '' /* Gegenprüfung Lauf 11, Befund 4: nach Kennung */ }; },
      set: function () { const p = st.projects[st.plSel]; if (!p) return; if (self.props.laden) { self.setState({ overlay: 'projekt' }); self.props.laden(p); return; } /* App: aus der Ablage (Lauf 4) */ self.setState({ projName: p.name, bpm: p.bpm, overlay: 'projekt' }); self.say(p.name, 'LOADED'); } },
    // Willi 2026-10-25 (Vorbild Elektron PROJECT › DELETE, Kit- und Sample-LÖSCHEN dieser App): dieselbe Liste wie LADEN.
    // SET fragt „NOCHMAL SET · NAME LÖSCHEN?“, das zweite SET auf demselben Projekt löscht es samt seinen Takes. Das
    // geladene Projekt bleibt geschützt, damit nie kein Projekt da ist. Rad, Liste verlassen oder Ansicht beenden die Frage.
    projLoeschen: { items: st.projects.map(function (p) { return p.name; }), sel: st.plSel, key: 'plSel', left: 'DELETE PROJECT', mk: function (n, i) { const geladen = st.projects[i].id !== undefined ? st.projects[i].id === st.projId : n === st.projName; return { tag: geladen ? 'LOADED' : st.projects[i].bpm + ' BPM', mark: geladen ? '●' : '' }; },
      set: function () {
        const p = st.projects[st.plSel]; if (!p) return;
        const geladen = p.id !== undefined ? p.id === st.projId : p.name === st.projName, kenn = p.id !== undefined ? p.id : p.name;
        if (geladen) { self.say('LOAD ANOTHER FIRST', p.name + ' LOADED'); return; }
        if (st.projLoesch !== kenn) { self.setState({ projLoesch: kenn }); self.say('PRESS SET AGAIN', 'DELETE ' + p.name + '?'); return; }
        self.setState({ projLoesch: null });
        if (self.props.projektLoeschen) { self.props.projektLoeschen(p); return; } /* App: aus der Ablage, samt Takes */
        const rest = st.projects.filter(function (q) { return q !== p; });
        self.setState({ projects: rest, plSel: Math.max(0, Math.min(st.plSel, rest.length - 1)) }); self.say('DELETED', p.name);
      } },
    // Willi 2026-10-29: Das Projekt steht schon (nach dem Namen); hier wird nur noch sein Tempo eingestellt, SET schließt.
    wizTempo: { items: ['NAME: ' + st.projName, 'TEMPO: ' + st.bpm + ' BPM'], sel: 1, key: null, left: 'NEW PROJECT · 2/2 TEMPO', val: st.bpm - 60, max: 140, setVal: function (v: number) { self.setState({ bpm: 60 + v }); },
      set: function () { self.setState({ overlay: null }); self.say(st.bpm + ' BPM', st.projName); } }
  };
  const LC = (overlay && LISTS[overlay]) || null;
  // Rückweg aus Listen (Willi 2026-11-27, Reddit-Feedback: „no obvious way to back out“): Jede Liste, die SET aus einer
  // anderen geöffnet hat, zeigt als feste erste Zeile „‹ BACK“ (immer sichtbar, auch in langen Listen). Rad und ◀ fahren
  // über die erste Zeile hinaus dorthin, SET führt zurück.
  const RUECK: Record<string, Aenderung> = {
    projekte: { overlay: 'projekt' }, projLoeschen: { overlay: 'projekt', projLoesch: null }, info: { overlay: null }, oss: { overlay: 'info' },
    kits: { overlay: null, kitLoesch: null }, samples: { overlay: null, sampleLoesch: null }
  };
  const rueck = (overlay && LC && RUECK[overlay]) || null, aufRueck = !!rueck && !!st.zurueckZeile;
  const nachRueck = function () { self.setState({ zurueckZeile: true, newConfirm: false, resetConfirm: false, projFrage: null, projLoesch: null, kitLoesch: null, sampleLoesch: null }); };
  // Lauf 10 (B19): der markierte Klang der Liste SOUND bzw. SAMPLE WÄHLEN (ein eigener Klang: sein Grundklang).
  const markiert = overlay === 'sound' ? list[st.sel2] : overlay === 'samples' ? smpListe[st.smpSel] : null;
  const vorhoerName = istKlang(markiert) ? eintragKlang(markiert) : null;
  // F28: In STEP wählt das Rad die Spur ('step'); liegt ein Step einer melodischen Spur, dessen Ton ('stepTon'); bei
  // gehaltenem SET fährt es den Cursor und löscht (F23, 'cursor').
  const stepHalt = st.stepHalt != null && !vocals ? st.stepHalt : null;
  const wheelCtx = overlay === 'name' ? 'name' : LC ? 'list' : (!overlay && st.view === 'song' ? 'song' : (!overlay && st.view === 'alle' ? 'track' : (!overlay && st.padMode === 'step' && st.view === 'spur' && st.setZug == null ? (stepHalt === null ? 'step' : stepDrum ? 'stepFest' : 'stepTon') : 'cursor')));
  // Ton des gehaltenen Steps als Platz 0–13 (ein Ton außerhalb der 14: der nächste), sonst der Ton für den nächsten Tipp.
  const haltNote = stepHalt !== null ? notes[stepHalt] : null;
  let stepTonRad = stepTonIdx;
  if (haltNote && haltNote.toene.length) { let best = Infinity; for (let k = 0; k < 14; k++) { const d = Math.abs(tonVon(st.sel, k) - haltNote.toene[0]); if (d < best) { best = d; stepTonRad = k; } } }
  const stepWaehlen = function (v: number) {
    const ti = Math.max(0, Math.min(15, v));
    if (ti === st.sel) return;
    // Der Takt bleibt, solange es ihn auf der neuen Spur gibt; sonst ihr letzter.
    const nt = Math.max(1, Math.ceil(T[ti].len / B)), c = Math.min(cur, (nt - 1) * B + cur % B), drum = istStepDrum(ti);
    self.setState({ sel: ti, kitWahl: drum ? ti : null, cursor: c });
    // Die Spur klingt an, mit dem Schlag bzw. dem Ton, den ein Tipp setzt (Vorbild Novation Circuit); leer und Vocals nicht.
    if (self.props.vorhoeren && ART[ti] !== 'leer' && ART[ti] !== 'vocals') self.props.vorhoeren(ti, drum ? 57 : tonVon(ti, tonIdxVon(ti)), 0, drum ? 0 : 1);
  };
  const radWert = wheelCtx === 'name' && st.nameEd ? ALPH.indexOf(st.nameEd.chars[st.nameEd.pos]) : LC ? (LC.setVal ? LC.val : LC.sel) : (wheelCtx === 'song' ? st.tSel : (wheelCtx === 'track' || wheelCtx === 'step' || wheelCtx === 'stepFest' ? st.sel : wheelCtx === 'stepTon' ? stepTonRad : cur)); // Lauf 14: Die Rillen des Rads folgen dem Finger (Maschine.tsx), nicht dem Wert.
  // ---------- Statuszeile ----------
  // Lauf 9: alle Töne des Steps (ab drei: Grundton + Anzahl).
  const curKlingt = curNote && klingender(curNote), nameEd = st.nameEd;
  const noteTxt = curNote && curKlingt ? (ART[st.sel] === 'schlag' ? 'ONE-SHOT' : curKlingt.akk ? akkordName((curNote.akk as { c: number }).c, st.root, st.scale) + (curNote.len > 1 ? '  ×' + curNote.len : '') /* T7 */ : (curKlingt.toene.length > 2 ? tonName(curKlingt.toene[0]).join('') + ' +' + (curKlingt.toene.length - 1) : curKlingt.toene.map(function (x) { return tonName(x).join(''); }).join(' ')) + (curNote.len > 1 ? '  ×' + curNote.len : '')) : '—';
  const nMute = Object.keys(TL.mute).length, nSolo = Object.keys(st.solo).length;
  let ctxLeft: string | undefined, ctxRight: string;
  if (overlay === 'aufnahme' && st.aufnahme) { ctxLeft = 'RECORD · ' + ({ start: 'MIC …', bereit: 'READY', laeuft: 'RECORDING', rechnet: 'RENDERING …' } as Record<string, string>)[st.aufnahme.phase]; ctxRight = st.aufnahme.mikro || '…'; }
  else if (overlay === 'name' && nameEd) { ctxLeft = nameEd.mode === 'new' ? 'NEW PROJECT · 1/2 NAME' : (nameEd.mode === 'kit' ? 'SAVE KIT · NAME' : nameEd.mode === 'form' ? 'SAVE SOUND · NAME' : nameEd.mode === 'kitname' ? 'RENAME KIT · NAME' : nameEd.mode === 'sample' ? 'SAMPLE · NAME' : nameEd.mode === 'teil' ? 'PART ' + ((nameEd.teil as number) + 1) + ' · NAME' : nameEd.mode === 'als' ? 'SAVE AS · NAME' : nameEd.mode === 'interpret' ? 'ARTIST' : 'RENAME'); ctxRight = 'POS ' + (nameEd.pos + 1); }
  else if (LC && LC.eintraege) { const wl = LC.eintraege.filter(istKlang).length, davor = LC.eintraege.slice(0, LC.sel + 1).filter(istKlang).length; ctxLeft = LC.left; ctxRight = davor + '/' + wl; } // App (Lauf 8): Zwischenzeilen zählen nicht
  else if (LC) { ctxLeft = LC.left; ctxRight = LC.key ? (LC.sel + 1) + '/' + LC.items.length : ''; }
  // Lauf 17 (Regel 16): Auf der Regler-Seite eines Stimm-Effekts nennt die Kontextzeile, was er tut — auf welche TONART
  // KORRIGIEREN zieht, das ganze INTERVALL, welche Spur dem VOCODER die Töne gibt —, rechts AN/AUS.
  else if (overlay === 'spurfx' && fxSeite && (pedalPreset(fxSeite.name) || pedalDrums(fxSeite.name))) {
    // F11: was das Pedal tut, rechts AN/AUS.
    const kp = pedalPreset(fxSeite.name), kd = pedalDrums(fxSeite.name);
    ctxLeft = (kp || kd)!.hinweis;
    ctxRight = (kd ? (st.drumPedal[kd.id] || 0) > 0 : tr.chain.indexOf(fxSeite.name) >= 0) ? 'ON' : 'OFF';
  }
  else if (overlay === 'spurfx' && fxSeite) {
    const fsw = stimmWerte(tr), fq = vocoderQuelle(st, st.sel), fh = harmonieQuelle(st, st.sel);
    // H3: HARMONIE nennt, wonach sie die Töne wählt (OKTAVE TIEFER ist immer eine Oktave).
    const harmText = INTERVALLE[fsw.intervall] + (fsw.intervall === 3 ? '' : fh === null ? ' · KEY' : ' · CHORD ' + String(fh + 1).padStart(2, '0'));
    ctxLeft = fxSeite.name === 'Tune' ? 'TO ' + keyRoot + ' ' + SCALES[st.scale] : fxSeite.name === 'Harmony' ? harmText : fq !== null ? 'NOTES FROM ' + String(fq + 1).padStart(2, '0') + ' ' + NAMEN[fq] : vocoderKandidaten(st, st.sel).length ? 'NOTES FROM — · NO NOTES' : 'NO MELODIC TRACK';
    ctxRight = tr.chain.indexOf(fxSeite.name) >= 0 ? 'ON' : 'OFF';
  }
  else if (overlay === 'spurfx') { ctxLeft = 'TRACK EFFECTS'; ctxRight = tr.chain.length + '/3'; }
  else if (overlay === 'master' && masterPedal) { const km = masterPedal; ctxLeft = km.hinweis; ctxRight = (st.masterFx || []).some(function (x) { return x.n === km.summe; }) ? 'ON' : 'OFF'; }
  else if (overlay === 'master') { ctxLeft = 'MASTER · BUS'; ctxRight = (st.masterFx || []).length + '/' + MASTER_PLAETZE; }
  else if (st.padMode === 'master' && st.masterSeite === 'hall' && st.view === 'spur') { ctxLeft = 'MASTER · REVERB'; ctxRight = 'DECAY ' + zeitText(nachhallSek(self.summeWert('rg', Object.assign({}, RAUM_GRUND, st.raum).g))); }
  else if (st.padMode === 'master' && st.masterSeite === 'echo' && st.view === 'spur') { const ec = Object.assign({}, ECHO_GRUND, st.echoW); ctxLeft = 'MASTER · ECHO'; ctxRight = ECHO_ZEITEN[ec.z] + (ec.pp ? ' · PING-PONG' : ''); }
  else if (st.padMode === 'mix' && st.view === 'spur') { ctxLeft = 'MIX · ' + String(st.sel + 1).padStart(2, '0') + ' ' + trName; ctxRight = 'PAN ' + (!tr.pan ? 'CENTER' : (tr.pan < 0 ? 'L' + (-tr.pan) : 'R' + tr.pan)); }
  else if (st.setZug != null && wheelCtx === 'cursor') { ctxLeft = 'HOLD SET · WHEEL CLEARS'; ctxRight = st.setZug ? 'CLEARED ' + st.setZug : ''; } // F23
  else if (st.takeLoesch) { ctxLeft = 'PRESS SET AGAIN · DELETE TAKE?'; ctxRight = 'TAKE ' + (st.takeLoesch.platz + 1); }
  else if (st.takeAufn && st.view === 'spur') {
    // Lauf 16 (Regeln 3, 5): Was die Aufnahme gerade tut; rechts das Mikro bzw. „OHNE KOPFHÖRER“.
    const ta = st.takeAufn, tn = 'TAKE ' + (takesVon(st, ta.teil, ta.spur).ids.indexOf(null) + 1);
    ctxLeft = ta.phase === 'start' ? 'VOCALS · MIC …' : ta.phase === 'laeuft' ? tn + ' · RECORDING ' + ta.sek.toFixed(1) + ' S' : ta.phase === 'endet' ? tn + ' · SAVING' : tn + ' · WAITING FOR ' + (st.playing ? 'TRACK START' : 'START');
    ctxRight = ta.kopfhoerer ? ta.mikro : 'NO HEADPHONES';
  }
  else if (st.padMode === 'formen' && vocals && st.view === 'spur') { ctxLeft = 'VOCALS · NO SHAPE'; ctxRight = ''; }
  else if (st.padMode === 'step' && st.view === 'spur') {
    // F22 (Regeln 6, 7): Takt und Step am Cursor, rechts, was ein Tipp setzt.
    ctxLeft = vocals ? 'VOCALS · NO STEPS' : 'BAR ' + (Math.min(curBar, stepTakte - 1) + 1) + '/' + stepTakte + ' · STEP ' + (cur % B + 1); ctxRight = vocals ? '' : 'SETS ' + stepWahl;
  }
  else if (st.view === 'alle') { ctxLeft = 'PART ' + (st.teil + 1) + ' · ' + nMute + ' MUTED'; ctxRight = nSolo ? nSolo + ' SOLO' : ''; }
  else if (st.view === 'song') { ctxLeft = st.teile.length + (st.teile.length === 1 ? ' PART · ' : ' PARTS · ') + totalBars + ' BARS'; ctxRight = st.kette ? 'CHAIN' : 'LOOP'; }
  else {
    // Lichtsprache (Willi 2026-10-31): In SPIEL und AKKORD steht statt der Länge, worauf sich das Licht bezieht.
    const bezug = st.padMode === 'akkord' && !drumSpur ? (akVor === null ? 'FIRST CHORD' : 'AFTER ' + akkordName(akVor, st.root, st.scale))
      : st.padMode === 'spiel' && ART[st.sel] === 'melodie' ? 'FITS ' + lichtName : 'LENGTH ' + tr.len;
    ctxLeft = 'BAR ' + (curBar + 1) + ' · STEP ' + (cur % B + 1) + ' · ' + bezug; ctxRight = noteTxt;
    // Automation L4: Auf LOCK steht, wie viele weitere Locks (LAUTST., Effekt-Mengen, FORMEN) der Cursor-Step trägt.
    const weitere = page === 'lock' ? Object.keys(locksAn(tr, cur)).filter(function (k) { return LOCK_SCHLUESSEL.has(k); }).length : 0;
    if (weitere) ctxRight = '+' + weitere + (weitere === 1 ? ' LOCK' : ' LOCKS');
  }
  // Lauf 9, T16 (Willi): HILFE für jede Funktion, je Zeile „Stichwort · Satz“ (Lauf 10: SPIEL, KIT, SOUND, FORMEN,
  // BEDIENUNG nachgezogen; Lauf 11: OKTAVE, VORHÖREN-Pad; Lauf 12: PROJEKT/Export, SPUR-FX, FORMEN-Bilder, MIX-Pegel,
  // MASTER HALL/ECHO/Pegel) (höchstens 6 Zeilen, ≤ 34 Zeichen —
  // prüft `projekt-und-setup.test.ts`). Beginnt beim Thema der Funktion auf den Pads (SETUP → HILFE).
  const HILFE_TEXTE: Record<string, string[][]> = {
    bedienung: [['VIEW', 'TRACK … SETUP: display'], ['PAGE', 'knob page, motor fader'], ['NAME', 'SET next, DONE ends'], ['WHEEL', 'selects · SET runs it'], ['SHIFT', 'second label · +SET undo'] /* Lauf 14: im Blender-Bild nicht mehr orange; Lauf 18: ZURÜCK hierher */, ['REC', 'on while stopped: REC page'] /* Lauf 18 (R1) */],
    spiel: [['PADS', '14 notes, top OCT ↓ ↑'], ['TRACK 1–8', 'drums: 16 kit pads'], ['TRACK 9–16', 'drums: 16 velocities'], ['HOLD', '+ pads = chord in step'], ['PLAYING', 'play, REC records'], ['LIGHT', 'orange on step, BEST fits']],
    step: [['TAP', 'sets or clears a step'], ['HOLD', 'selects: TIMING LOCK NOTE'], ['HOLD + WHEEL', 'note of the step'], ['WHEEL', 'picks the track, all 16'], ['SET + WHEEL', 'clears steps'], ['◀ ▶', 'previous / next bar']] /* F22, F28 */,
    spuren: [['PADS', '16 tracks: tap selects'], ['THEN', 'back to PLAY or STEP'], ['LIGHT', 'track is playing']],
    akkord: [['ROW 1–2', '7 chords, ARP'], ['ROW 3', '4 borrowed chords (dark)'], ['ROW 4', 'cursor advance'], ['BEST', 'often follows, ALSO less'], ['STOPPED', 'lasts until the next'], ['MODE', 'type, range, arp']],
    tonart: [['PADS', '12 roots, 4 scales'], ['OPEN', 'SHIFT + CHORD'], ['MODE', 'tempo, swing, time sig'], ['APPLIES', 'PLAY, CHORD, light'], ['NOTES', 'stay as they are']],
    teil: [['PADS', 'select part (up to 16)'], ['PLAYING', 'switch at bar end'], ['NAME', 'large on the pad'], ['NO SHIFT', 'EDIT'], ['START', 'at cursor · SHIFT: top'] /* T1–T3 */],
    bearbeiten: [['ROW 1', 'copy/paste part …'], ['ROW 2', 'copy track …, with sound'], ['ROW 3', 'copy bar …'], ['ROW 4', '← →, new part, chain'], ['PASTE', 'into the current part'], ['CLEAR', 'hold SET, turn the wheel'] /* F23 */],
    song: [['LIST', 'parts with their bars'], ['WHEEL', 'selects · SET jumps'], ['CHAIN', 'parts in a row'], ['START', 'at cursor · SHIFT: top'] /* T1–T3 */],
    projekt: [['LIST', 'wheel selects · SET runs it'], ['SAVE', 'same name: asks first'], ['EXPORT', 'render WAV or stems'], ['THEN', 'save to files, share'], ['DONE', 'file stays in the app'], ['MODE', 'tempo, swing, time sig']],
    stumm: [['PADS', 'track muted in part'], ['SHIFT', 'SOLO']],
    solo: [['PADS', 'hear only these tracks'], ['APPLIES', 'in the whole song']],
    kit: [['ROW 1–2', 'slot = track 1–8'], ['ROW 3–4', 'sample, kit, slot'], ['PREVIEW', 'the marked entry'], ['LIST', 'rename, delete'], ['SHAPE', 'SHIFT + SOUND shapes'], ['OPEN', 'SHIFT + STEP']],
    spurfx: [['PADS', 'add / remove effect'], ['LIMIT', 'max 3 per track'], ['MODE', 'amount per effect'], ['PEDALS', 'tap: knobs · again: off'] /* F11; wich „MATCHING“ */, ['IN TIME', 'Chopped, Wander'], ['REVERSE', 'reverb swells to hit']],
    fx: [['HOLD', 'effect on'], ['2× TAP', 'latch on / off'], ['APPLIES', 'on the whole mix']],
    sound: [['TOP', 'category'], ['BOTTOM', 'folders; ▸ pages on'], ['WHEEL', 'marked sound plays'], ['PREVIEW', 'bottom right pad'], ['SET', 'loads it onto the track'], ['NAME', 'track is named after folder']],
    // Lauf 15 (B33): SAMPLE — Aufnehmen mit Schwelle, Ende, Import-Formate, Resample, Art/Grundton, Löschen.
    sample: [['OPEN', 'SOUND, category SAMPLE'], ['REC', 'threshold K1 · SET ends'], ['IMPORT', 'many files or a folder'] /* F21 */, ['RESAMPLE', 'the part as a sample'], ['TYPE', 'one-shot/melodic, K1 root'], ['VOCALS', 'makes a vocal track']],
    // Lauf 16 (B34): VOCALS — anlegen, Aufnahme, Takes, Löschen, Latenz, kein Dehnen.
    // Lauf 17 (B46): die drei Stimm-Effekte; REC und Takes in einer Zeile. Lauf 18 (R2): Tipp statt Halten.
    // V1/V2 (Willi 2026-11-16): STOP behält, OFFSET verschiebt; ANLEGEN fällt weg (die Hilfe erscheint nur auf einer
    // Vocals-Spur, man ist also schon dort).
    vocals: [['REC', 'one pass · STOP keeps it'], ['OFFSET', 'TIMING: shift the take'], ['DELETE', 'row 3 · SET confirms'], ['LATENCY', 'SETUP › per mic in ms'], ['FX', 'TUNE HARMONY VOCODER'], ['TAP', 'effect on · knobs · off']],
    // Lauf 16 (B45): Regler-Seite NOTE mit den Mini-Längen.
    note: [['LENGTH', '1/8 1/4 1/2 STP, 1–32'], ['DRUMS', 'FULL, then 1/8 … shortened'], ['GLIDE', 'glides into the note'], ['VELO', 'velocity of the note'], ['OCTAVE', 'melodic: moves the note'], ['REC', 'records from 1 STP']],
    // Lauf 13 (B35): Reihe 3 — GRANULAR und ZUFALL brauchen je einen Satz; BILD und GRUND. erklären sich am Gerät selbst.
    formen: [['ROW 1–3', 'section: values on MODE'], ['ROW 4', 'audition: notes/levels'], ['DIRT', 'round: drive, steps: crush'], ['GRANULAR', 'grains, DENSITY 0 off'], ['RANDOM', 'per hit, same in export'], ['SAVE', 'category → USER']],
    mix: [['PADS', 'select track'], ['MODE', 'level, pan, reverb, echo'], ['DISPLAY', 'real level per track'], ['LINE', 'where LEVEL is set'], ['TOP', 'peak holds briefly'], ['REC', 'records knob moves'] /* B2 */],
    master: [['PADS', 'bus effect on / off'], ['LIMIT', 'max 4 · MODE amount'], ['REVERB/ECHO', 'knobs for the room'], ['PEDALS', 'tap: knobs · again: off'] /* F11; wich „FEEDBACK“ */, ['TOP', 'level L/R, TOO LOUD'], ['EXPORT', 'in the WAV, not in stems']]
  };
  const topic = HELP_TOPICS[st.helpIdx || 0];
  const hilfeRows = HILFE_TEXTE[topic].map(function (r) { return { mark: '', name: r[0] + ' · ' + r[1], tag: '', bg: 'transparent', fg: F.displayHell }; });
  const masterRows = [0, 1, 2, 3].map(function (i) { const x = (st.masterFx || [])[i]; return { mark: String(i + 1), name: x ? x.n : '— empty —', tag: x ? self.summeWert(summeMenge(x.n), x.m) /* B4: wie der Regler */ + '%' : '', bg: 'transparent', fg: x ? F.displayHell : F.leerSchrift }; });
  const ossRows = ossZeilen.slice(st.ossZeile || 0, (st.ossZeile || 0) + 6).map(function (t) { return { mark: '', name: t, tag: '', bg: 'transparent', fg: F.displayHell }; });
  const listRows = overlay === 'aufnahme' && st.aufnahme ? aufnahmeZeilen(st.aufnahme, st.schwelle) : overlay === 'hilfe' ? hilfeRows : overlay === 'osstext' ? ossRows : LC && rueck ? win(['‹ BACK'], aufRueck ? 0 : -1).concat(win(LC.items, LC.sel, LC.mk, tourOffen ? 3 : 5, !aufRueck)) : LC ? win(LC.items, LC.sel, LC.mk) : overlay === 'spurfx' ? chain : overlay === 'master' ? masterRows : [];
  const nameChars = nameEd ? nameEd.chars.map(function (c, i) { const on = i === nameEd.pos; return { ch: c === ' ' ? '·' : c, bg: on ? F.displayHell : F.zelle, fg: on ? F.displayGrund : (c === ' ' ? F.zelleStumm : F.displayHell) }; }) : [];
  // Lauf 10 (B16, Willi): Zeichenleiste unter dem Namensfeld — alle Zeichen des Rads in Reihe (Leerzeichen als „·“),
  // das Zeichen an der Stelle hervorgehoben. So sieht man, was als Nächstes kommt, und findet die Zahlen.
  const nameLeiste = nameEd ? ALPH.split('').map(function (c) { const on = c === nameEd.chars[nameEd.pos]; return { ch: c === ' ' ? '·' : c, an: on, bg: on ? F.displayHell : 'transparent', fg: on ? F.displayGrund : F.displayGrau }; }) : [];
  let toastLabel: string | undefined = '', toastVal: string | undefined = '';
  if (st.toast) { if (st.toast.k !== undefined) { toastLabel = encs[st.toast.k].label; toastVal = encs[st.toast.k].val; } else { toastLabel = st.toast.l; toastVal = st.toast.v; } }
  function setView(v: string) {
    if (st.aufnahme) self.aufnahmeEnde(false); // Lauf 15 (Regel 4)
    // Lauf 10 (B25): PROJEKT und SETUP → MODUS (deren Regler); zurück in SPUR, ALLE, SONG → die Seite von vorher.
    const lang = function (w: string) { return w === 'projekt' || w === 'setup'; };
    if (lang(v) && !lang(st.view)) { const sn = Object.assign({}, st.seiten); sn[st.padMode] = self.seiteDerFunktion(st) as string; self.setState({ seiten: sn }); self.seiteFahren('modus'); }
    else if (!lang(v) && lang(st.view)) self.seiteFahren(self.seiteFuer(st.padMode, st.seiten || {}, null));
    self.setState({ view: v, overlay: null, ovHide: true, nameEd: null, newConfirm: false, projFrage: null, resetConfirm: false, formFrage: false, eigenFrage: null, teilFrage: false, kitLoesch: null, sampleLoesch: null });
  }
  function mv(d: number) {
    if (st.aufnahme) return; // Lauf 15: während AUFNEHMEN ohne Wirkung (die Liste darunter bleibt stehen)
    if (wheelCtx === 'name') { if (nameEd) self.setState({ nameEd: Object.assign({}, nameEd, { pos: Math.max(0, Math.min(11, nameEd.pos + d)) }) }); }
    else if (LC) { if (LC.setVal) LC.setVal(Math.max(0, Math.min(LC.max as number, (LC.val as number) + d))); else if (LC.key) { const o: Aenderung = {}, ziel = Math.max(0, Math.min(LC.items.length - 1, LC.sel + d)); o[LC.key] = LC.eintraege ? waehlbar(LC.eintraege, ziel, d) : ziel;
      if (rueck) { if (aufRueck) { if (d < 0) return; o[LC.key] = LC.eintraege ? waehlbar(LC.eintraege, 0, 1) : 0; o.zurueckZeile = false; } else if (d < 0 && (LC.sel + d < 0 || o[LC.key] === LC.sel)) { nachRueck(); return; } } o.newConfirm = false; o.projFrage = null; o.kitLoesch = null; o.sampleLoesch = null; self.setState(o); if (overlay === 'sound' || overlay === 'samples') self.vorhoerenPlanen(); } }
    else if (wheelCtx === 'song') self.setState({ tSel: Math.max(0, Math.min(st.teile.length - 1, st.tSel + d)) });
    else if (wheelCtx === 'track') self.setState({ sel: Math.max(0, Math.min(15, st.sel + d)), kitWahl: null });
    // F22, Regel 6: ◀ ▶ blättern in STEP einen Takt weiter; am ersten und letzten Takt bleiben sie stehen.
    else if (st.padMode === 'step' && st.view === 'spur' && !overlay) {
      const takt = Math.min(curBar, stepTakte - 1) + d;
      if (takt < 0 || takt >= stepTakte) { self.say('BAR ' + (takt < 0 ? 1 : stepTakte) + '/' + stepTakte, takt < 0 ? 'FIRST BAR' : 'LAST BAR'); return; }
      self.setState({ cursor: takt * B + cur % B });
    }
    else self.setCursor(cur + d);
  }
  const ergebnis = {
    // T1–T3 (Willi 2026-11-27): PLAY im Stand spielt am Cursor los, mit SHIFT am Anfang des Teils; läuft der Beat, hält
    // PLAY an (auch mit SHIFT).
    // ▶ wirkt im Rundgang immer: Wer spontan reinhören will, kann das (Willi 2026-11-29).
    // Willi, Build 58 (6, 12, 23): Fordert die Tour zum Anhören auf (`vonVorn`), spielt ▶ vom Anfang des Teils.
    togglePlay: nur(true, function () { self.play(!st.playing && (!!st.shift || !!(tourSchritt && tourSchritt.vonVorn))); }),
    spielt: !!st.playing /* Lauf 14: PLAY leuchtet */, bpm: st.bpm,
    keyLabel: keyRoot + ' ' + SCALES[st.scale],
    masterV: st.master,
    onMaster: function (e: Wertereignis) { const v = Number(e.target.value); self.setState({ master: v }); self.say(v + '', 'MASTER'); },
    showName: overlay === 'name', nameChars: nameChars, nameLeiste: nameLeiste, vorhoerName: vorhoerName,
    rec: !!st.rec, shiftAn: !!st.shift /* Lauf 14: REC-LED, SHIFT-Hebel */,
    // Lauf 18 (R1, B50): REC schaltet beim Drücken wie jede Taste; SHIFT + REC = Capture. Kein Halten.
    // SHIFT bleibt eingerastet, und FORMEN liegt selbst auf SHIFT (SOUND): dort heißt REC immer Aufnahme, sonst wurde
    // aus der Automation-Aufnahme ein CAPTURE (Willi 2026-10-26, „CAPTURE 0 NOTEN“). Vorbild Elektron: FUNC + REC ist
    // ein gehaltener Griff, kein Zustand der Seite.
    // SHIFT + REC = CAPTURE. Ausnahme, wo SHIFT zwangsläufig leuchtet und REC gebraucht wird, um Reglerbewegungen
    // aufzunehmen: SHAPE (SHIFT + SOUND) und, seit B4, MASTER (SHIFT + MIX; dort spielt man keine Noten, die CAPTURE holen könnte).
    recTaste: nur(tourTeil('rec'), function () { if (st.shift && st.padMode !== 'formen' && st.padMode !== 'master') { self.capture(); return; } self.recSchalten(); }),
    teilKopf: st.teile[st.teil] && st.teile[st.teil].name ? st.teile[st.teil].name : 'PART' /* T4: Name des laufenden Teils über der Nummer */,
    teilLabel: st.queued !== null ? (st.teil + 1) + ' → ' + (st.queued + 1) : (st.teil + 1) + '/' + st.teile.length /* Lauf 9: Kopfzeile TEIL n/N; vorgemerkt „n → m“ (Vorbild Elektron „A01 > A05“) */,
    pageName: st.recSeite ? 'REC' : fxSeite ? (lockStep !== null && !pedalDrums(fxSeite.name) ? 'LOCK ' + (lockStep + 1) + ' · ' : '') + stimmFxAnzeige(fxSeite.name) /* Lauf 17 (Regel 16); B3 (Rest): Ziel-Step */
      : lockStep !== null ? 'LOCK ' + (lockStep + 1) + ' · ' + PAGE_NAMES[page] /* Automation L3/L4: Ziel-Step */
      : (slotPage === 'modus' ? 'MODE · ' + PAGE_NAMES[page] : PAGE_NAMES[page]),
    viewThumb: VIEWS.indexOf(st.view), pageThumb: PAGES_FIXED.indexOf(slotPage),
    onViewSlide: nur(tourTeil('ansicht'), function (e: Wertereignis) { setView(VIEWS[Number(e.target.value)]); }),
    onPageSlide: nur(tourTeil('seite'), function (e: Wertereignis) { self.seiteVonHand(PAGES_FIXED[Number(e.target.value)]); }),
    // Lauf 10 (B25): Finger auf dem SEITE-Schieber hält den Motorfader fest.
    onSeiteHalten: function (an: boolean) { if (!!st.seiteGehalten !== !!an) self.setState({ seiteGehalten: !!an }); },
    // App (Lauf 8, B12): KIT-Modus, Ansicht SPUR = Wellenform des Slots statt der Steps.
    // Willi, Build 58 (21): Soll der Cursor auf einen Step, während das Display SHAPE oder MIX zeigt, zeigt es für diesen
    // Schritt der Tour das Raster: Man sieht, wo der Cursor steht und wohin er soll.
    showSeq: !overlay && st.view === 'spur' && ((!welle && !mix) || tourSteps.length > 0), showWelle: !!welle && !tourSteps.length, welle: tourSteps.length ? null : welle, showMix: !!mix && !tourSteps.length, mix: tourSteps.length ? null : mix, summe: summe /* Lauf 12, T6 */, showAll: !overlay && st.view === 'alle', showSong: !overlay && st.view === 'song',
    showList: !!overlay && overlay !== 'name', listRows: listRows, showToast: !!st.toast, toastLabel: toastLabel, toastVal: toastVal,
    viewName: VIEW_NAMES[st.view],
    // Lauf 10 (B23, Willi): rechts in der Titelzeile der Klang der gewählten Spur (statt „PADS …“).
    trackLabel: String(st.sel + 1).padStart(2, '0') + ' ' + trName, klangLabel: vocals ? 'MICRO' /* Lauf 16 */ : ART[st.sel] === 'leer' ? '—' : teilName(tr.sound, st.sel) /* Befund 12: ein Klang, den es nicht gibt, ist leer */, ctxLeft: ctxLeft, ctxRight: ctxRight,
    // F12: Der Ziel-Step blinkt, die übrigen Soll-Steps leuchten; antippen lässt sich im Rundgang nur der Ziel-Step.
    // Mit dem Feld der Tour zeigt das Raster nur die Takte, die darüber Platz haben (`rasterAb`, `rasterZeilen`).
    rasterPfeil: rasterPfeil,
    rows: rows.slice(rasterAb, rasterAb + rasterZeilen).map(function (row) {
      if (!tourSchritt) return row;
      let n = 0;
      return Object.assign({}, row, { groups: row.groups.map(function (grp) { return { cells: grp.cells.map(function (cell) {
        const k = row.takt * B + n++;
        const c = tourSteps.indexOf(k) >= 0 ? Object.assign({}, cell, { tour: true }) : tourSoll.indexOf(k) >= 0 ? Object.assign({}, cell, { soll: true }) : cell;
        return tourAn ? Object.assign({}, c, { pick: nur(tourVerlangt.some(function (z) { return z.step === k; }), c.pick) }) : c;
      }) }; }) });
    }),
    // F12: Zeilen in ALL und SONG antippen ist im Rundgang gesperrt (der Weg dort ist Rad und SET); ein Regler wirkt nur,
    // wenn der Tipp ihn verlangt, und dreht sonst auch sein Bild nicht.
    allRows: !tourAn ? allRows : allRows.map(function (ar) { return Object.assign({}, ar, { pick: nur(false, ar.pick) }); }),
    blocks: !tourAn ? blocks : blocks.map(function (bl) { return Object.assign({}, bl, { pick: nur(false, bl.pick) }); }),
    encs: !tourAn ? encs : encs.map(function (e, ki) { const frei = tourTeil('regler' + ki); return Object.assign({}, e, { change: nur(frei, e.change), raste: frei ? e.raste : function () { /* gesperrt */ } }); }),
    fkShift: fkShift, fkTop: fkTop, fkBottom: fkBottom,
    // App (Lauf 7, T16): Pad-LEDs folgen TASTEN-LICHT; HELLIGKEIT dimmt bzw. hellt beide Displays (Stufe 4 = unverändert).
    // F12: Das Pad, das der Rundgang verlangt, trägt den Rahmen; sein Druck zählt für Schritte ohne eigene Bedingung.
    // Einrasten: Das Ziel-Pad wirkt (im freien Einspielen alle Pads). Jedes andere klingt in PLAY und CHORD nur
    // (`tourProbe` stellt Inhalt und Ort sofort zurück) und ist sonst gesperrt.
    pads: pads.map(function (p, i) {
      const q = p.led ? Object.assign({}, p, { led: st.setup[TASTEN_LICHT] }) : p, down = q.down, up = q.up;
      const marke = tourZiele.some(function (z) { return z.pad === i || (typeof z.pad === 'string' && z.pad === q.main); });
      if (!tourAn) return marke ? Object.assign({}, q, { tour: true, down: function () { down(); self.tourTipp(); } }) : q;
      // `steht`: Das Ziel-Pad schreibt nur im Stand (Akkorde, Teile). Läuft der Beat gerade (▶ ist immer frei), hält der
      // Druck ihn an und gilt dann wie im Stand.
      if (tourPad(i, q.main) && tourSchritt && tourSchritt.steht && st.playing) return Object.assign({}, q, { tour: marke, down: function () { self.play(); (self.renderVals().pads as Pad[])[i].down(); } });
      // `halten`: Der Step soll gehalten werden; wer ihn nur antippt, setzt oder löscht damit nichts.
      if (tourStepHalten(i)) return Object.assign({}, q, { tour: marke, down: function () { down(); self.tourRege(); }, up: function () { const h = self._stepHalt; if (h && !h.gewaehlt) self.stepHaltEnde(); else up(); } });
      if (tourPad(i, q.main) || tourDarf.indexOf('pads') >= 0) return Object.assign({}, q, { tour: marke, hell: tourDarf.indexOf('pads') >= 0, down: function () { down(); self.tourRege(); self.tourTipp(); } });
      // Pads, die nur klingen: in PLAY und CHORD, und in SHAPE (dort spielen sie den Klang, an dem man gerade dreht).
      if (((st.padMode === 'spiel' || st.padMode === 'akkord') && !st.shift) || st.padMode === 'formen') return Object.assign({}, q, { down: function () { self.tourProbe(down); }, up: function () { self.tourProbe(up); } });
      return Object.assign({}, q, { down: function () { self.tourFalsch(); }, up: function () { /* gesperrt */ } });
    }),
    tour: tourAnzeige,
    // Umrandete Bedienteile (Schieber mit Zielstellung, Rad, Regler, SET, ▶, REC, SHIFT, Funktionstasten); Pads, Steps
    // und NEXT tragen ihre Marke selbst.
    tourZiele: tourZiele.filter(function (z) { return (z.teil && z.teil !== 'next') || z.taste; }),
    // Im Schatten bleibt hell, was in diesem Schritt noch wirkt, auch ohne Rahmen (Willi 2026-11-29): die Bedienteile
    // des Tipps, wenn schon NEXT umrandet ist, dazu REC und die Regler, die er zusätzlich freigibt.
    tourHell: !tourSchritt ? [] : tourVerlangt.filter(function (z) { return tourFertig && ((z.teil && z.teil !== 'next') || z.taste); })
      .concat(tourDarf.indexOf('rec') >= 0 ? [{ teil: 'rec' as const }] : [])
      .concat(tourDarf.indexOf('regler') >= 0 ? [{ teil: 'regler0' as const }, { teil: 'regler1' as const }, { teil: 'regler2' as const }, { teil: 'regler3' as const }] : [])
      .filter(function (z, i, alle) { return !tourZiele.some(function (y) { return y.teil === z.teil && y.taste === z.taste; }) && alle.findIndex(function (y) { return y.teil === z.teil && y.taste === z.taste; }) === i; }),
    // Skins (S3, S4): Gehäusefarbe; Rahmen.tsx tauscht Bilder und Live-Farben.
    skin: SKINS[st.setup[SKIN]] || SKINS[0],
    dispFilter: HELL[st.setup[HELLIGKEIT]] === 1 ? 'none' : 'brightness(' + HELL[st.setup[HELLIGKEIT]] + ')',
    chain: chain,
    trackName: trName,
    wheelMax: wheelCtx === 'name' ? ALPH.length - 1 : LC ? (LC.setVal ? LC.max : Math.max(0, LC.items.length - 1) + (rueck ? 1 : 0)) : (wheelCtx === 'song' ? Math.max(0, st.teile.length - 1) : (wheelCtx === 'track' || wheelCtx === 'step' || wheelCtx === 'stepFest' ? 15 : wheelCtx === 'stepTon' ? 13 : stepGrenze(st.meter) - 1)), wheelVal: rueck ? (aufRueck ? 0 : (radWert as number) + 1) : radWert,
    onWheel: function (e: Wertereignis) { const v = Number(e.target.value); if (st.aufnahme) return; if (wheelCtx === 'name') { if (!nameEd) return; const ch = nameEd.chars.slice(); ch[nameEd.pos] = ALPH.charAt(v); self.setState({ nameEd: Object.assign({}, nameEd, { chars: ch }) }); return; } if (LC) { if (LC.setVal) { LC.setVal(v); return; } if (LC.key) { const o: Aenderung = {}, w = rueck ? v - 1 : v; if (rueck && w < 0) { nachRueck(); return; } o[LC.key] = LC.eintraege ? waehlbar(LC.eintraege, w, w < LC.sel ? -1 : 1) : w; if (rueck) { if (!aufRueck && w < LC.sel && o[LC.key] === LC.sel) { nachRueck(); return; } o.zurueckZeile = false; } o.newConfirm = false; o.resetConfirm = false; o.projFrage = null; o.kitLoesch = null; o.sampleLoesch = null; self.setState(o); if (overlay === 'sound' || overlay === 'samples') self.vorhoerenPlanen(); } return; } if (wheelCtx === 'song') self.setState({ tSel: v }); else if (wheelCtx === 'track') self.setState({ sel: v, kitWahl: null }); else if (wheelCtx === 'step') stepWaehlen(v); else if (wheelCtx === 'stepTon') self.stepTonDrehen(v); else if (wheelCtx === 'stepFest') { /* F28: ein gehaltener Drum-Step hält die Spur */ } else if (st.setZug != null) self.setZugDrehen(v); else self.setCursor(v); },
    prev: nur(tourRad || tourTeil('zurueck'), function () { mv(-1); }), next: nur(tourRad || tourTeil('vor'), function () { mv(1); }),
    toggle: function () {
      // Lauf 15 (Regel 4): SET beendet die Aufnahme (auch mit SHIFT — sie ist dann das Einzige, was SET meint).
      if (st.aufnahme) { if (st.aufnahme.phase === 'bereit' || st.aufnahme.phase === 'laeuft') self.aufnahmeEnde(true); return; }
      // B6: SET nach „… HAS A MOVE · SET CLEARS IT“ löscht die aufgenommene Bewegung dieses Reglers — auch mit SHIFT, weil
      // SHIFT in SHAPE und MASTER immer leuchtet (die Frage ist dann das Einzige, was SET meint; ZURÜCK holt sie wieder).
      if (st.moveFrage) { const mf = st.moveFrage; self.setState({ moveFrage: null }); self.bewegungLoeschen(mf.spur, mf.keys); self.say('MOVE CLEARED', mf.name); return; }
      // App (Lauf 8, B4, Willi): SHIFT + SET = ZURÜCK. Ausnahme nur, wo SHIFT zwangsläufig leuchtet und SET gebraucht
      // wird: die KIT-Listen SAMPLE WÄHLEN und KIT LADEN (KIT = SHIFT + STEP) und die Namenseingabe (B5; seit Lauf 11 geht SET dort
      // eine Stelle weiter, auch bei KIT SPEICHERN). In allen anderen Listen nimmt SHIFT + SET zurück (Gegenprüfung, Befund 1).
      if (st.shift && wheelCtx !== 'name' && overlay !== 'samples' && overlay !== 'kits') { if (st.sampleLoesch) self.setState({ sampleLoesch: null }); if (st.takeLoesch) self.setState({ takeLoesch: null }); self.zurueck(); return; }
      // Rückweg aus Listen: SET auf „‹ BACK“ führt in die Liste davor.
      if (aufRueck && rueck) { self.setState(Object.assign({ zurueckZeile: false }, rueck)); return; }
      // Lauf 16 (Regel 9): SET nach „NOCHMAL SET · TAKE LÖSCHEN?“ löscht den Take.
      if (st.takeLoesch) { self.takeLoeschen(); return; }
      // F23: Kam das Loslassen des letzten SET nie an (iOS), endet dieser Löschzug hier, bevor ein neuer beginnt.
      if (st.setZug != null) self.setLos();
      self._setZugKann = null;
      // Lauf 11 (B27, Willi): SET bestätigt das Zeichen und geht eine Stelle weiter (wie ▶); fertig nur mit FERTIG.
      if (wheelCtx === 'name') { mv(1); return; }
      if (LC) { LC.set(); return; }
      if (wheelCtx === 'track') { self.setState({ view: 'spur' }); self.say(String(st.sel + 1).padStart(2, '0') + ' ' + trName, 'TRACK OPENED'); return; }
      // App (Lauf 9, Willi): Ansicht SONG — SET springt zum gewählten Teil (laufend am Ende des Takts, im Stand sofort).
      if (wheelCtx === 'song') { teilWaehlen(st.tSel); self.say('PART ' + (st.tSel + 1), st.playing && st.tSel !== st.teil ? 'AT BAR END' : 'JUMP'); return; }
      // Lauf 16: Eine Vocals-Spur hat keine Noten (REC nimmt dort die Stimme auf).
      if (vocals) { self.say('NO NOTES · REC RECORDS', 'VOCALS'); return; }
      if (curStart !== null) self.delNote(st.sel, curStart); else {
        // F28: In STEP setzt SET auf einer melodischen Spur denselben Ton wie ein Tipp (Anzeige SETS …).
        const sm = ART[st.sel] === 'schlag' ? 57 : wheelCtx === 'step' && !stepDrum ? stepTon : 45;
        self.putNote(st.sel, cur, { toene: [sm], len: 1 });
        // App (Lauf 2, F4; Lauf 3, Willi: „immer, auch bei laufendem Beat“): die gesetzte Note erklingt einmal in ihrer Länge.
        if (self.props.vorhoeren) self.props.vorhoeren(st.sel, sm, 0, ART[st.sel] === 'schlag' ? 0 : 1);
      }
      // F23: Bleibt SET gehalten, löscht das Rad ab hier jede Note, über die der Cursor fährt (`setZugDrehen`).
      // Gezählt wird, was am Ende weg ist: die Note, die SET hier gelöscht hat, ja; eine, die SET hier gesetzt hat, nicht.
      // Der Zug selbst beginnt erst mit `setHalten`, das nur die Taste ruft (der Finger liegt dann noch auf SET).
      if (wheelCtx === 'cursor' || wheelCtx === 'step') self._setZugKann = { neu: curStart === null ? cur : null, weg: curStart !== null ? 1 : 0 };
    },
    setHalten: function () { self.setHalten(); },
    setLos: function () { self.setLos(); },
  };
  // F12 · Einrasten: Rad und SET wirken im Rundgang nur, wenn der Tipp sie verlangt.
  if (tourAn) { ergebnis.onWheel = nur(tourRad, ergebnis.onWheel); ergebnis.toggle = nur(tourTeil('set'), ergebnis.toggle); }
  return ergebnis;
}
