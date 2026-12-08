import { useContext, useEffect, useReducer, useRef } from 'react';
import { Maschine } from './Maschine';
import { Maschine as Logik } from './logik/maschine';
import { befehleAus, mitMithoeren, einstimmig, kennung, klangWahl, takeWahl, ORDNER, SOUNDS, spurFxListe, spurKennung, spurTon, ton, wachBleiben, type SampleInfo, type Zustand } from './logik/musik';
import { abfrageFaellig, MotorVerbindung } from './motor';
import { haptik, protokoll as haptikProtokoll, staerken as haptikStaerken } from './haptik';
import { ablageWaehlen, neueId, werkseinstellung } from './logik/projekt';
import { Speicherung } from './logik/speicherung';
import { seasonKontoVerbinden } from './logik/season-konto';
import { Bewertungen, type Anlass } from './logik/bewertung';
import { SkinWahl } from './Rahmen';
import type { Rueckrufe } from './logik/rueckrufe';
import { hintergrundSpiel, pufferFrames, VERSION } from './logik/setup';

// Hält die Bedienlogik (aus dem Mockup) und den Motor zusammen: Jede Zustandsänderung wird zu Befehlen an den
// Motor; der Motor gibt die gehörte Position zurück (L9), die Logik bekommt sie über `tick`.
export function App() {
  const [, neuZeichnen] = useReducer((x: number) => x + 1, 0);
  const ref = useRef<{ logik: Logik; motor: MotorVerbindung; speicherung: Speicherung | null; bewertungen: Bewertungen | null } | null>(null);
  if (!ref.current) {
    const motor = new MotorVerbindung();
    let exportLaeuft = false;
    let speicherung: Speicherung | null = null;
    let bewertungen: Bewertungen | null = null;
    // Zustand einer frischen Maschine: Standardwerte für Laden und Werkseinstellung für NEU.
    const vorlage = new Logik({}).state as Record<string, unknown>;
    // FORMEN · SAMPLE (seit Lauf 8, B12): Wellenformen je Kennung, einmal vom Motor geholt; bis dahin zeigt das Display nur Marken.
    const wellen = new Map<string, { punkte: number[]; sekunden: number; schleife: [number, number] | null } | null>();
    const logik: Logik = new Logik({
      welle: (spur: number) => {
        const k = spurKennung(logik.state.tracks[spur], spur);
        if (!k || !motor.verbunden) return null;
        if (!wellen.has(k)) {
          wellen.set(k, null);
          void motor.wellenform(k, 48).then((w) => {
            wellen.set(k, w);
            logik.setState({ welleGeladen: k });
          });
        }
        return wellen.get(k) ?? null;
      },
      werk: () => werkseinstellung(vorlage),
      // Lauf 10 (B25): Motorfader — je überfahrener Stellung eine Raste.
      raste: () => haptik.stellung(),
      // Lauf 13 (B40, Regel B9): während der Fahrt surrt ein Autofokus-Motor.
      motor: (an: boolean) => haptik.motor(an),
      // Lauf 13 (B8): SHIFT-Hebel umgelegt.
      hebel: (an: boolean) => haptik.hebel(an),
      // Projekte behalten (Lauf 4): SPEICHERN, LADEN und NEU gehen über die Ablage.
      speichern: () => void speicherung?.speichern(),
      // B59 (P1): Kopie unter neuem Namen; die Takes gehen mit (nur mit Motor, im Browser gibt es keine).
      speichernAls: (name: string) => void speicherung?.speichernAls(name, motor.verbunden ? (von, nach) => motor.takesKopieren(von, nach) : undefined),
      laden: (p: { id?: string; name: string }) => void speicherung?.laden(p),
      // PROJEKT › LÖSCHEN (Willi 2026-10-25): Projektdatei und seine Takes; die Takes nimmt die Ablage der App mit.
      projektLoeschen: (p: { id?: string; name: string }) => void speicherung?.loeschen(p),
      neueId: () => neueId(),
      // Spur-Effekte (Lauf 5): Presets passend zum Klang der Spur.
      spurFx: (spur: number) => spurFxListe(logik.state.tracks[spur].sound, spur, logik.state.tracks[spur].chain ?? []),
      spielen: (spur: number, m: number, oct: number, gleiten = 0, velo = 100) => {
        const t = logik.state.tracks[spur];
        motor.befehle([{ art: 'noteAn', spur, ton: spurTon(t, spur, m, oct), velo, gleiten }]);
      },
      // Live-Aufnahme (Lauf 7, T9): Abspielstelle aus dem Motor, Glide auf einstimmigen Spuren.
      lage: (spur: number) => (motor.verbunden ? motor.hoerlage(spur) : logik.lageOhneMotor(spur)),
      einstimmig: (spur: number) => einstimmig(logik.state.tracks[spur].sound, spur),
      // Export (Lauf 7, G6): ganzer Stand an einen eigenen Motor; „RECHNET …“ bleibt stehen, bis er fertig ist, dann die
      // Auswahl im Display (Lauf 12, B41).
      exportieren: (art: 'wav' | 'stems') => {
        if (!motor.verbunden || exportLaeuft) return;
        exportLaeuft = true;
        const titel = art === 'wav' ? 'EXPORT WAV' : 'EXPORT STEMS';
        logik.setState({ toast: { l: titel, v: 'RENDERING …' } });
        const st = logik.state;
        motor
          .exportieren(befehleAus(null, st), art, st.projName, st.interpret ?? '', st.tracks.map((_, i) => logik.spurName(i)))
          .then(
            (pfade) => logik.exportGespeichert(titel, pfade.length),
            (e) => {
              console.error('Export:', e);
              logik.say(String(e).includes('NO TRACK') ? 'NO TRACK' : 'FAILED', titel);
            },
          )
          .finally(() => (exportLaeuft = false));
      },
      // Lauf 15 (B33): IMPORTIEREN über die Dateien-App, AUFNEHMEN über das Mikro (nur mit Motor; im Browser sagt die
      // Bedienung „NUR AM IPHONE“). Name, Art, Grundton eines Samples schreibt die Bedienung sofort in die Ablage (E14).
      sampleImportieren: motor.verbunden ? () => motor.sampleImportieren() : undefined,
      resample: motor.verbunden ? (teil: number, name: string) => motor.resample(befehleAus(null, logik.state), teil, name) : undefined,
      aufnahmeStarten: motor.verbunden ? (schwelle: number, nr: number) => motor.aufnahmeStarten(schwelle, nr) : undefined,
      aufnahmeSchwelle: (schwelle: number) => motor.aufnahmeSchwelle(schwelle),
      aufnahmeBeenden: (behalten: boolean, name: string, nr: number) => motor.aufnahmeBeenden(behalten, name, nr),
      // Lauf 16 (B34): Take-Aufnahme einer Vocals-Spur.
      takeAufnahmeStarten: motor.verbunden ? (projekt: string, teil: number, spur: number, nr: number, korrektur: number[]) => motor.takeAufnahmeStarten(projekt, teil, spur, nr, korrektur) : undefined,
      takeAufnahmeBeenden: (nr: number, behalten?: boolean) => motor.takeAufnahmeBeenden(nr, behalten),
      takeSpitzen: motor.verbunden ? (projekt: string, id: string) => motor.takeSpitzen(projekt, id) : undefined,
      takeLoeschen: (projekt: string, id: string) => motor.takeLoeschen(projekt, id),
      sampleSchreiben: (x: SampleInfo) => void speicherung?.sampleSchreiben(x),
      sampleNutzung: (id: string) => speicherung?.sampleNutzung(id) ?? Promise.resolve(0),
      sampleLoeschen: (id: string) => void speicherung?.sampleLoeschen(id),
      // Lauf 12 (B41): IN DATEIEN SICHERN bzw. TEILEN für die Dateien des letzten Exports.
      exportZeigen: (weg: 'dateien' | 'teilen') => motor.exportZeigen(weg),
      // F5: Bewertungsdialog nach Export oder Speichern (Zähler und Regeln in `bewertung.ts`) und SETUP › RATE TAKTKERN.
      bewertung: motor.verbunden ? (anlass: Anlass) => void bewertungen?.anlass(anlass) : undefined,
      bewertungOeffnen: motor.verbunden ? () => motor.bewertungOeffnen() : undefined,
      handbuchZeigen: motor.verbunden ? () => motor.handbuchZeigen() : undefined,
      // Vorhören aus den Listen (Lauf 10, B19): der markierte Klang neutral auf der Vorhör-Stimme, wie ein Pad-Ton (A3,
      // Bass eine Oktave tiefer, Schläge in Originalhöhe); Melodie 0,6 s, Schläge höchstens 2 s.
      klangVorhoeren: (name: string, spur: number) => {
        const k = kennung(name, spur);
        if (k) motor.vorhoeren(k, ton(57, 0, k), 100, k.includes('/') ? 2 : 0.6);
      },
      vorhoeren: (spur: number, m: number, oct: number, steps: number) => {
        const t = logik.state.tracks[spur];
        motor.befehle([{ art: 'vorhoeren', spur, ton: spurTon(t, spur, m, oct), velo: 100, steps }]);
      },
      loslassen: (spur: number, m: number, oct: number) => {
        const t = logik.state.tracks[spur];
        motor.befehle([{ art: 'noteAus', spur, ton: spurTon(t, spur, m, oct) }]);
      },
    } satisfies Record<keyof Rueckrufe, unknown>);
    // Die Platzhalter-Projekte des Mockups gibt es nicht; die echte Liste kommt aus der Ablage.
    logik.state = { ...logik.state, projects: [] };
    const ablage = ablageWaehlen();
    if (ablage) speicherung = new Speicherung(logik, ablage, vorlage);
    if (ablage && motor.verbunden) bewertungen = new Bewertungen(ablage, VERSION, () => motor.bewertungFragen());
    ref.current = { logik, motor, speicherung, bewertungen };
    // Nur im Entwicklungsserver: Browser-Tests stellen Zustände direkt her (gehaeuse-fest.spec.ts).
    if (import.meta.env.DEV) Object.assign(globalThis, { __groovebox: logik, __groovebox_sounds: SOUNDS, __groovebox_ordner: ORDNER, __haptik: haptikProtokoll, __haptikStaerken: haptikStaerken });
  }
  const { logik, motor, speicherung } = ref.current;

  useEffect(() => {
    let letzter: Zustand | null = null;
    let geplant = false;
    let puffer = 0;
    const abgleichen = () => {
      geplant = false;
      // F17: Beim Mithören spielt die Spur schon den markierten Klang (nur hier, nicht im Projekt).
      const jetzt = mitMithoeren(logik.state);
      // SETUP → AUDIO-PUFFER (Lauf 7, T16): nur bei einer Änderung; der Motor baut dann den Strom neu auf.
      const f = pufferFrames(jetzt.setup);
      if (f !== puffer) {
        puffer = f;
        void motor.audioPuffer(f);
      }
      // Solange gespielt oder aufgenommen wird, sperrt das iPhone nicht von selbst.
      motor.wachBleiben(wachBleiben(jetzt));
      // B75: SETUP › BACKGROUND PLAY — ob der Beat beim Sperren und App-Wechsel weiterläuft.
      motor.hintergrundSpiel(hintergrundSpiel(jetzt.setup));
      // B75 (Regel 5): was auf dem Sperrbildschirm steht.
      const kopf = jetzt;
      motor.jetztLaeuft(kopf.projName ?? '', kopf.interpret ?? '');
      // Lauf 16 (B34): dazu der aktive Take je Teil und Vocals-Spur (nur aktive Takes liegen im Speicher, Regel 2).
      const klaenge = [...klangWahl(letzter, jetzt), ...takeWahl(letzter, jetzt)];
      // L12: Ladezustand sichtbar, bis wirklich geladen ist (Meldungsfeld des Mockups, ohne Ablaufzeit).
      if (klaenge.some((k) => k.kennung) && motor.verbunden && !logik.state.mithoer /* F17: Blättern verdeckt die Liste nicht */) logik.setState({ toast: { l: 'LOADING SOUNDS', v: 'PLEASE WAIT' } });
      motor.abgleich(klaenge, befehleAus(letzter, jetzt), () => {
        const toast = logik.state.toast;
        if (!motor.ladend && toast?.l === 'LOADING SOUNDS') logik.setState({ toast: null });
      });
      letzter = jetzt;
    };
    logik.beiAenderung = () => {
      speicherung?.beobachten();
      if (!geplant) {
        geplant = true;
        queueMicrotask(abgleichen);
      }
      neuZeichnen();
    };
    abgleichen();
    // Der Motor konnte Befehle nicht lesen: Das Projekt klingt nicht ganz wie gespeichert, und das Display sagt es.
    motor.beiAbgelehnt = () => logik.say('BAD VALUES', 'PROJECT');
    // F19: Ein Link `taktkern://tour` bietet die Tour an — beim Kaltstart erst, wenn das Projekt geladen ist.
    const link = () => void motor.linkAbholen().then((l) => { if (l) logik.linkOeffnen(l); });
    // Season (Regeln 7–10): nach dem Start das iCloud-Konto lesen, später Geliefertes übernehmen, Freischaltung merken.
    let konto: { pruefen: () => void } | null = null, aktiv = true;
    void Promise.resolve(speicherung?.starten()).then(() => {
      if (!aktiv) return; // StrictMode: Der erste, schon abgebaute Durchlauf verbindet nichts.
      link();
      const k = motor.seasonKonto;
      if (k && speicherung) konto = seasonKontoVerbinden(logik, k, () => void speicherung.weihnachtssongNachreichen());
    });
    motor.beiLink(link);
    void ref.current?.bewertungen?.starten();
    // Regel 1: beim Wechsel in den Hintergrund sofort speichern (danach kann iOS die App jederzeit beenden).
    // RÜCKGÄNGIG (Lauf 8, B4): Jede neue Berührung beginnt eine neue Stufe — gemeldet vor allen Bedienstücken.
    const geste = () => logik.geste();
    document.addEventListener('pointerdown', geste, true);
    const verstecken = () => {
      if (document.visibilityState !== 'hidden') { konto?.pruefen(); return; }
      void speicherung?.jetzt();
      // B75 (Willi 2026-11-17): Eine laufende Aufnahme (AUFNEHMEN, Take) läuft beim Sperren und App-Wechsel weiter —
      // Text aus den Notizen ablesen und dabei einsingen. Der Motor nimmt ohne die Oberfläche zu Ende auf; ihr Stand
      // kommt mit der nächsten Abfrage nach der Rückkehr.
      // Lauf 10 (B25, FEHLER 72): Geht die App weg, während ein Finger auf dem SEITE-Schieber liegt, kommt dessen
      // Loslassen nie — der Motorfader soll danach nicht für immer festgehalten bleiben.
      if ((logik.state as { seiteGehalten?: boolean }).seiteGehalten) logik.setState({ seiteGehalten: false });
      // Ebenso alles andere, was ein Finger hält: Töne, PUNCH-IN, das SPIEL-Pad, eine Funktionstaste.
      logik.allesLoslassen();
      // Lauf 13 (Gegenprüfung Befund 3): ein Schieber, dessen Loslassen nie kommt, gleitet nicht weiter.
      haptik.gleiten(0);
    };
    document.addEventListener('visibilitychange', verstecken);
    window.addEventListener('pagehide', verstecken);
    // Abschluss-Prüfung Lauf 10, Befund 6: Verliert die Seite den Fokus (Systemgeste, Kontrollzentrum), kommt das Ende
    // eines Fingers auf dem SEITE-Schieber womöglich nie — das Halten des Motorfaders endet dann auch.
    const fokusWeg = () => {
      if ((logik.state as { seiteGehalten?: boolean }).seiteGehalten) logik.setState({ seiteGehalten: false });
      logik.allesLoslassen();
      haptik.gleiten(0);
    };
    window.addEventListener('blur', fokusWeg);
    let lauf = true;
    let neustarts = 0;
    let zuletzt = 0;
    // B75: Zähler für PLAY und STOP vom Sperrbildschirm; `null`, bis der erste Stand da ist.
    let fern: number | null = null;
    // Zähler der Störungen des Motors; jede neue steht im Display.
    let fehlerNr = 0;
    // Nach einem Neuaufbau des Stroms oder verlorenen Befehlen kennt der Motor den Stand nicht mehr (ganz): Die Anzeige
    // steht, und er bekommt alles neu.
    const neuAbgleichen = () => {
      motor.gestoert = false;
      letzter = null;
      // Neuer Motor kennt keine Vormerkung (Prüfbefund 11): die Anzeige auch nicht.
      if (logik.state.playing || logik.state.queued !== null) logik.setState({ playing: false, queued: null });
      abgleichen();
    };
    // Läuft der Sequencer: jedes zweite Bild (Anzeige auf Hörzeit, L9; `ABFRAGE_MS`). Sonst einmal pro Sekunde, um einen
    // Neuaufbau des Audio-Stroms zu bemerken (L13): Dann hat der Motor alles verloren und bekommt den ganzen Stand neu.
    const abfragen = async () => {
      if (!lauf) return;
      // Gegenprüfung Lauf 9, Befund 1: Ein Fehler in einem Durchgang darf die Abfrage nicht für immer beenden.
      try {
        await einmal();
      } catch (e) {
        console.error('Abfrage:', e);
      }
      requestAnimationFrame(abfragen);
    };
    let abgefragt: number | null = null;
    const einmal = async () => {
      const jetzt = performance.now();
      // Nicht in jedem Bild fragen (`ABFRAGE_MS`): gilt für Stand, AUFNEHMEN und Take-Aufnahme. Die Notbremse der
      // Aufnahme braucht ein Lebenszeichen alle 3 s, das bleibt weit darunter.
      if (!abfrageFaellig(jetzt, abgefragt)) return;
      abgefragt = jetzt;
      // Lauf 15 (Regel 3): Während AUFNEHMEN bei jeder Abfrage Pegel und Zeit — zugleich das Lebenszeichen für die Notbremse.
      const aufn = (logik.state as { aufnahme?: { phase: string } | null }).aufnahme;
      if (aufn && (aufn.phase === 'bereit' || aufn.phase === 'laeuft') && motor.verbunden) {
        logik.aufnahmeStand(await motor.aufnahmeStand());
      }
      // Lauf 16 (B34): Während einer Take-Aufnahme bei jeder Abfrage Stand und Ende — zugleich das Lebenszeichen (Notbremse).
      const take = (logik.state as { takeAufn?: { phase: string } | null }).takeAufn;
      if (take && (take.phase === 'wartet' || take.phase === 'laeuft' || take.phase === 'endet') && motor.verbunden) {
        logik.takeStand(await motor.takeAufnahmeStand());
      }
      // Lauf 12, T6: In MIX und MASTER laufen die Pegel bei jeder Abfrage mit, auch gestoppt (Pads spielen live).
      const pegelZeigen = logik.state.padMode === 'mix' || logik.state.padMode === 'master';
      if (logik.state.playing || pegelZeigen || jetzt - zuletzt > 1000) {
        zuletzt = jetzt;
        const s = await motor.stand();
        if (s && pegelZeigen && s.pegel) logik.pegelSetzen(s.pegel, s.summe, s.eingriff_db, jetzt);
        // Was das System wirklich liefert (iOS: Puffer der Audio-Sitzung, Mac: Frames je Callback; Backlog T1).
        const ist = s ? s.sitzung_puffer || s.puffer : 0;
        if (ist && ist !== (logik.state as { pufferIst?: number }).pufferIst) logik.setState({ pufferIst: ist });
        // B75 (Regel 5): PLAY oder STOP kam vom Sperrbildschirm — der Motor läuft bzw. steht schon, die Anzeige zieht nach.
        if (s && s.fern !== fern) {
          if (fern !== null) logik.fernbedient(s.laeuft);
          fern = s.fern;
        }
        if (s && s.fehler_nr !== fehlerNr) {
          fehlerNr = s.fehler_nr;
          if (s.fehler_kurz) logik.say(s.fehler_kurz, 'ERROR');
        }
        if (s && s.neustarts !== neustarts) {
          neustarts = s.neustarts;
          neuAbgleichen();
        } else if (s && motor.gestoert && s.ausgang) neuAbgleichen(); // ohne Ausgang wartet das auf den Neuaufbau (`neustarts`)
        else if (s && s.laeuft && logik.state.playing) logik.tick(Math.floor(s.pos), s.steps, s.teil, s.start);
      }
    };
    requestAnimationFrame(abfragen);
    return () => {
      lauf = false;
      aktiv = false;
      logik.beiAenderung = null;
      motor.beiAbgelehnt = null;
      document.removeEventListener('pointerdown', geste, true);
      document.removeEventListener('visibilitychange', verstecken);
      window.removeEventListener('pagehide', verstecken);
      window.removeEventListener('blur', fokusWeg);
    };
  }, [logik, motor, speicherung]);

  // Skins (S2): der Rahmen tauscht Bilder und Live-Farben, sobald die Bilder des neuen Skins dekodiert sind.
  const skinWahl = useContext(SkinWahl);
  // Lässt sich ein Zustand nicht zeichnen, wird er auch nicht gespeichert: Der Auffang (Auffang.tsx) baut die App neu
  // auf, und sie lädt den letzten Stand, der noch zu zeichnen war.
  let v: ReturnType<typeof logik.renderVals>;
  try {
    v = logik.renderVals();
  } catch (e) {
    speicherung?.verwerfen();
    throw e;
  }
  useEffect(() => skinWahl(v.skin), [skinWahl, v.skin]);
  return <Maschine v={v} />;
}
