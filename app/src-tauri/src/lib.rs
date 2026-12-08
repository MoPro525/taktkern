//! Groovebox-App (Projekt 029): Tauri-Oberfläche vor dem Klangmotor `motor` (Crate `groovebox-engine`).
//!
//! Die Oberfläche hält den Bedien-Zustand (wörtlich aus dem Mockup) und schickt jede musikalische Änderung als
//! Befehl hierher; hier wird sie an den Audio-Thread weitergereicht. Termine plant nur der Sequencer im Motor
//! (L11); die Oberfläche fragt mit `stand` nur ab, was gerade zu hören ist (L9).

mod ablage;
mod audio;
mod befehle;
mod bewertung;
mod export;
mod handbuch;
mod haptik;
mod icloud;
mod jetzt_laeuft;
mod mikro;
mod samples;
mod sitzung;
mod take;
mod waechter;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use motor::bibliothek::{Bibliothek, Klang, einzeln_laden};
use motor::motor::{Befehl, Steuerung};
use motor::sequencer::{Step, Toene};
use motor::stimme::Anschlag;
use serde::{Deserialize, Serialize};
use tauri::Manager;

// Die Teile dieser Datei in eigenen Modulen (Analyse 2026-11-17, Abschnitt 4); ihre Namen gelten hier weiter.
use befehle::*;
use take::*;
use waechter::*;

/// Im Debug-Build bricht jede Speicheranforderung im Audio-Callback ab (Projekt-Risiko-Gate 029).
#[cfg(debug_assertions)]
#[global_allocator]
static SPEICHER: assert_no_alloc::AllocDisabler = assert_no_alloc::AllocDisabler;

/// Der laufende Audio-Ausgang. Wird bei einem toten Strom als Ganzes ersetzt (L13).
struct Ausgang {
    steuerung: Steuerung,
    uhr: Arc<audio::Uhr>,
    strom: Option<audio::Strom>,
}

impl Ausgang {
    /// Nur für den Wächter-Test: den Strom beenden, ohne den Ausgang aufzuräumen.
    #[cfg(test)]
    fn strom_beenden(&mut self) {
        self.strom.take();
    }
}

struct Zustand {
    ausgang: Mutex<Option<Ausgang>>,
    /// Wie oft der Strom neu aufgebaut wurde; die Oberfläche schickt danach ihren ganzen Stand neu.
    neustarts: AtomicU32,
    meldungen: Arc<sitzung::Meldungen>,
    bib: Option<Bibliothek>,
    /// Geladene Klänge (Kennung → Klang). Nur was eine Spur nutzt, bleibt hier.
    klaenge: Mutex<HashMap<String, Arc<Klang>>>,
    /// Teile-Umbau (T1): Kennung des Klangs je Teil und Spur (was der Motor spielt; für Export und Cache).
    spur_klang: Mutex<[[Option<String>; 16]; 16]>,
    /// Lauf 16 (B34): Kennung des aktiven Takes je Teil und Vocals-Spur (was der Motor spielt; für Export und Cache).
    take_klang: Mutex<[[Option<String>; 16]; 16]>,
    fehler: Mutex<Stoerungen>,
    /// Vorhören (Lauf 10, B19): Nummer der jüngsten Anfrage der Oberfläche — nur sie klingt.
    vorhoer_nr: AtomicU64,
    /// Der zuletzt vorgehörte Klang: lädt SET ihn danach, kommt er von hier statt noch einmal von der Platte
    /// (Abschluss-Prüfung Lauf 10, Befund 13).
    vorhoer_klang: Mutex<Option<(String, Arc<Klang>)>>,
    /// Dateien des letzten Exports (Lauf 12, B41): IN DATEIEN SICHERN und TEILEN zeigen genau diese — die Oberfläche
    /// schickt keine Pfade.
    letzter_export: Mutex<Vec<PathBuf>>,
    /// Lauf 13 (B40): Bediengeräusche, einmal geladen; jeder neue Audio-Strom bekommt sie (die App hält sie, der Motor
    /// nur einen weiteren Zähler). `None`: Dateien fehlen — die App läuft ohne Geräusche.
    geraeusche: Option<Arc<motor::geraeusche::Bank>>,
    /// Lauf 15 (B33): die laufende Aufnahme (AUFNEHMEN), höchstens eine.
    aufnahme: Mutex<Option<mikro::Lauf>>,
    /// Lauf 16 (B34): die laufende Take-Aufnahme einer Vocals-Spur, höchstens eine.
    take_aufnahme: Mutex<Option<mikro::TakeLauf>>,
    /// Gegenprüfung B11: Starten und Beenden einer Take-Aufnahme laufen nacheinander (sonst schaltete das Ende einer alten
    /// die Sitzung der neuen zurück).
    take_riegel: Mutex<()>,
    /// B75 (BACKGROUND PLAY): Die App ist im Hintergrund (gesperrt oder gewechselt). Die Aufnahme-Fäden lesen denselben
    /// Merker: Dort schweigt die Oberfläche, ohne dass die Notbremse zieht.
    hinten: Arc<AtomicBool>,
    /// SETUP › BACKGROUND PLAY: Der Beat läuft im Hintergrund weiter (ab Werk an; die Oberfläche schickt den Wert).
    hintergrund_spiel: AtomicBool,
    /// Der Ausgang ruht, weil im Hintergrund nichts klingen soll (`ruhen`); der Wächter belebt ihn dann nicht.
    ruht: AtomicBool,
    /// Zählt PLAY und STOP vom Sperrbildschirm; die Oberfläche zieht ihre Anzeige nach, wenn sich die Zahl ändert.
    fern: AtomicU32,
    /// Projektname und Interpret für das Feld auf dem Sperrbildschirm (von der Oberfläche).
    jetzt: Mutex<(String, String)>,
}

/// B75, Regeln 1–3: Darf im Hintergrund etwas klingen? Eine laufende Aufnahme immer (samt Beat), der Beat allein nur mit
/// BACKGROUND PLAY; im Stand ohne Aufnahme nichts.
fn hintergrund_weiter(aufnahme: bool, beat_laeuft: bool, schalter: bool) -> bool {
    aufnahme || (beat_laeuft && schalter)
}

/// Nimmt gerade ein Mikro auf (AUFNEHMEN oder Take)? Ist der Stand gerade gesperrt (Start oder Ende unterwegs), gilt
/// vorsichtshalber ja — der Wächter fragt eine halbe Sekunde später wieder.
fn aufnahme_aktiv(z: &Zustand) -> bool {
    let sample = match z.aufnahme.try_lock() {
        Ok(a) => a
            .as_ref()
            .is_some_and(|l| l.status.phase.load(Ordering::Acquire) != mikro::FERTIG),
        Err(_) => true,
    };
    let take = match z.take_aufnahme.try_lock() {
        Ok(a) => a
            .as_ref()
            .is_some_and(|l| l.status.phase.load(Ordering::Acquire) != mikro::TAKE_FERTIG),
        Err(_) => true,
    };
    sample || take
}

fn beat_laeuft(z: &Zustand) -> bool {
    z.ausgang
        .lock()
        .ok()
        .and_then(|a| a.as_ref().map(|a| a.steuerung.status.laeuft()))
        .unwrap_or(false)
}

/// Im Hintergrund und nichts soll klingen: Der Ausgang ruht, iOS hält die App dann an wie vor B75.
fn ruhen(z: &Zustand) {
    if let Ok(a) = z.ausgang.lock()
        && let Some(strom) = a.as_ref().and_then(|a| a.strom.as_ref())
    {
        strom.ruhen();
        z.ruht.store(true, Ordering::Release);
    }
}

/// Der ruhende Ausgang läuft wieder; der Wächter prüft danach am Herzschlag, ob er wirklich lebt.
fn wecken(z: &Zustand) {
    if z.ruht.swap(false, Ordering::AcqRel) {
        if let Ok(a) = z.ausgang.lock()
            && let Some(strom) = a.as_ref().and_then(|a| a.strom.as_ref())
        {
            strom.weiter();
        }
        z.meldungen.pruefen.store(true, Ordering::Release);
    }
}

/// B75: Die App geht in den Hintergrund oder kommt zurück (Meldung von iOS, auf dem Hauptfaden).
#[cfg_attr(not(target_os = "ios"), allow(dead_code))] // nur iOS meldet den Wechsel; die Regel ist überall getestet
fn hintergrund_wechsel(z: &Zustand, hinten: bool) {
    z.hinten.store(hinten, Ordering::Release);
    if !hinten {
        wecken(z);
    } else if !hintergrund_weiter(
        aufnahme_aktiv(z),
        beat_laeuft(z),
        z.hintergrund_spiel.load(Ordering::Acquire),
    ) {
        ruhen(z);
    }
}

/// PLAY und STOP vom Sperrbildschirm (B75, Regel 5).
#[cfg_attr(not(target_os = "ios"), allow(dead_code))] // nur das iPhone hat das Feld; die Regel ist überall getestet
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Fern {
    Start,
    Stopp,
    Wechsel,
}

/// Was eine Taste des Sperrbildschirms bewirkt: `Some(true)` starten, `Some(false)` stoppen, `None` nichts. Während einer
/// Aufnahme nichts (ihr Ende entscheidet die Oberfläche); starten im Hintergrund nur mit BACKGROUND PLAY.
#[cfg_attr(not(target_os = "ios"), allow(dead_code))]
fn fern_wirkung(
    f: Fern,
    laeuft: bool,
    aufnahme: bool,
    hinten: bool,
    schalter: bool,
) -> Option<bool> {
    if aufnahme {
        return None;
    }
    let soll = match f {
        Fern::Start => true,
        Fern::Stopp => false,
        Fern::Wechsel => !laeuft,
    };
    if soll == laeuft || (soll && hinten && !schalter) {
        return None;
    }
    Some(soll)
}

/// Führt eine Taste des Sperrbildschirms aus; `false` = nichts getan (iOS zeigt dann keinen Wechsel).
#[cfg_attr(not(target_os = "ios"), allow(dead_code))]
fn fernbedienen(z: &Zustand, f: Fern) -> bool {
    let Some(soll) = fern_wirkung(
        f,
        beat_laeuft(z),
        aufnahme_aktiv(z),
        z.hinten.load(Ordering::Acquire),
        z.hintergrund_spiel.load(Ordering::Acquire),
    ) else {
        return false;
    };
    if soll {
        wecken(z);
    }
    let gesendet = z
        .ausgang
        .lock()
        .ok()
        .and_then(|mut a| {
            a.as_mut().map(|a| {
                a.steuerung
                    .senden(if soll { Befehl::Start } else { Befehl::Halt })
                    .is_ok()
            })
        })
        .unwrap_or(false);
    if gesendet {
        z.fern.fetch_add(1, Ordering::AcqRel);
    }
    gesendet
}

/// Störungen, die der Motor nicht selbst behebt (Klangbibliothek fehlt, ein Klang lädt nicht, kein Audio-Ausgang): die
/// letzten Texte für die Diagnose und was das Display dazu sagt. `nr` zählt jede neue; daran sieht die Oberfläche, dass
/// etwas dazukam, und zeigt `kurz` (englisch wie alle Display-Texte). Vorher las `Stand.fehler` niemand.
#[derive(Default)]
struct Stoerungen {
    texte: Vec<String>,
    nr: u32,
    kurz: &'static str,
}

/// Display-Texte der Störungen.
const KEINE_KLAENGE: &str = "NO SOUND LIBRARY";
const KEINE_GERAEUSCHE: &str = "NO UI SOUNDS";
const KLANG_FEHLT: &str = "SOUND NOT LOADED";
const KEIN_AUSGANG: &str = "NO AUDIO OUTPUT";

impl Stoerungen {
    fn merken(&mut self, kurz: &'static str, text: String) {
        self.texte.push(text);
        let n = self.texte.len();
        if n > 5 {
            self.texte.drain(..n - 5);
        }
        self.nr = self.nr.wrapping_add(1);
        self.kurz = kurz;
    }
}

fn senden(z: &Zustand, b: Befehl) -> Result<(), String> {
    let mut a = z.ausgang.lock().map_err(|_| "Steuerung gesperrt")?;
    senden_an(&mut a.as_mut().ok_or("NO OUTPUT")?.steuerung, b)
}

fn senden_an(s: &mut Steuerung, b: Befehl) -> Result<(), String> {
    let mut b = b;
    // Volle Warteschlange: kurz warten, bis der Audio-Thread abgeholt hat (4096 Plätze, praktisch nie voll).
    for _ in 0..100 {
        match s.senden(b) {
            Ok(()) => return Ok(()),
            Err(zurueck) => {
                b = zurueck;
                std::thread::sleep(std::time::Duration::from_millis(2));
            }
        }
    }
    Err("Befehls-Warteschlange voll".into())
}

/// Gibt zurück, wie viele Befehle unlesbar waren (die Oberfläche meldet es). Ein Fehler heißt: nicht alles kam beim
/// Motor an (kein Ausgang, Warteschlange voll); die Oberfläche gleicht dann den ganzen Stand neu ab.
#[tauri::command]
fn befehle(z: tauri::State<'_, Zustand>, liste: Vec<serde_json::Value>) -> Result<u32, String> {
    let (gut, abgelehnt) = befehle_lesen(liste);
    for b in gut {
        senden(&z, b)?;
    }
    Ok(abgelehnt)
}

/// Bildschirmsperre aussetzen, solange gespielt oder aufgenommen wird (`sitzung::wach_bleiben`). Synchron, damit Tauri
/// ihn auf dem Hauptfaden ausführt (UIKit verlangt das).
#[tauri::command]
fn wach_bleiben(an: bool) {
    sitzung::wach_bleiben(an);
}

/// Haptik (Lauf 2, F3). Synchron, damit Tauri ihn auf dem Hauptfaden ausführt (UIKit verlangt das). Seit Lauf 13
/// (B40, Regel B8) spielt dasselbe Ereignis das Bediengeräusch im Motor (`staerke` für Gleiten und Motorfader).
#[tauri::command]
fn haptik(z: tauri::State<'_, Zustand>, art: haptik::Art, staerke: Option<f32>) {
    haptik::fuehlen(art);
    if let Some(e) = haptik::geraeusch(art, staerke) {
        // Kein Audio-Ausgang (z. B. während eines Anrufs): dann eben kein Geräusch.
        let _ = senden(&z, Befehl::Geraeusch(e));
    }
}

/// Ordner der Ablage (`projekte`, `geraet`, seit Lauf 15 `samples`) im App-Datenverzeichnis (Lauf 4, G6).
fn ablage_ordner(app: &tauri::AppHandle, bereich: &str) -> Result<PathBuf, String> {
    if !matches!(bereich, "projekte" | "geraet" | "samples") {
        return Err(format!("unbekannter Bereich: {bereich}"));
    }
    let basis = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(basis.join(bereich))
}

// Alles mit Platte läuft neben dem Hauptfaden (`command(async)`): Ein `sync_all` beim Speichern hielt sonst die
// Pad-Anschläge auf, die als `befehle` in derselben Schlange warten. Die Reihenfolge hält die Oberfläche (`tauriAblage`
// und die Kette der Speicherung rufen nacheinander auf).
#[tauri::command(async)]
fn ablage_liste(app: tauri::AppHandle, bereich: String) -> Result<Vec<String>, String> {
    ablage::liste(&ablage_ordner(&app, &bereich)?)
}

#[tauri::command(async)]
fn ablage_lesen(
    app: tauri::AppHandle,
    bereich: String,
    name: String,
) -> Result<Option<String>, String> {
    ablage::lesen(&ablage_ordner(&app, &bereich)?, &name)
}

#[tauri::command(async)]
fn ablage_schreiben(
    app: tauri::AppHandle,
    bereich: String,
    name: String,
    inhalt: String,
) -> Result<(), String> {
    ablage::schreiben(&ablage_ordner(&app, &bereich)?, &name, &inhalt)
}

/// Lauf 15 (B33): Ein Sample löschen heißt Beschreibung und Audiodatei löschen (nur nach LÖSCHEN mit Nachfrage, E5).
#[tauri::command(async)]
fn ablage_loeschen(app: tauri::AppHandle, bereich: String, name: String) -> Result<(), String> {
    let basis = app.path().app_data_dir().map_err(|e| e.to_string())?;
    ablage_ordner(&app, &bereich)?;
    loeschen_in(&basis, &bereich, &name)
}

/// Löschen in der Ablage unter `basis` (App-Datenverzeichnis). Lauf 16 (B34, Regel 15): Ein Projekt löschen löscht seine
/// Takes mit — eine Stelle für jeden Weg, der ein Projekt löscht (heute SPEICHERN mit gleichem Namen).
fn loeschen_in(basis: &std::path::Path, bereich: &str, name: &str) -> Result<(), String> {
    let ordner = basis.join(bereich);
    if bereich == "samples" {
        samples::audio_loeschen(&ordner, name)?;
    }
    ablage::loeschen(&ordner, name)?;
    // PROJEKT › LÖSCHEN (Willi 2026-10-25, Regel 15 von Lauf 16): erst die Projektdatei, dann ihre Takes. Scheitert die
    // Datei, bleiben auch die Takes (sonst stünde ein Projekt ohne seine Aufnahmen da). Scheitern nur die Takes, ist das
    // Projekt trotzdem weg; die Reste stören nicht.
    if bereich == "projekte"
        && let Err(e) = motor::takes::projekt_loeschen(&basis.join("takes"), name)
    {
        eprintln!("Takes von {name} nicht gelöscht: {e}");
    }
    Ok(())
}

#[derive(Debug, Deserialize)]
struct KlangWahl {
    spur: usize,
    kennung: Option<String>,
    /// Teile-Umbau (T1): Teil, in dem die Spur diesen Klang hat; fehlt = alle Teile (Stände vor dem Umbau).
    #[serde(default)]
    teil: Option<u8>,
    /// Lauf 16 (B34): aktiver Take der Spur in Teil `teil` (`Befehl::Take`) statt ihres Klangs.
    #[serde(default)]
    take: bool,
}

/// Lädt die gewünschten Klänge (alle, bevor sie spielen, L12) und setzt sie den Spuren.
#[tauri::command]
async fn klaenge(app: tauri::AppHandle, liste: Vec<KlangWahl>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let z = app.state::<Zustand>();
        let bib = z.bib.as_ref().ok_or("Klangbibliothek nicht gefunden")?;
        let fehlend: Vec<String> = {
            let cache = z.klaenge.lock().map_err(|_| "gesperrt")?;
            liste
                .iter()
                .filter_map(|w| w.kennung.clone())
                .filter(|k| !cache.contains_key(k))
                .collect()
        };
        let vorgehoert = z.vorhoer_klang.lock().map_err(|_| "gesperrt")?.clone();
        let (schon, fehlend): (Vec<String>, Vec<String>) = fehlend
            .into_iter()
            .partition(|k| vorgehoert.as_ref().is_some_and(|(v, _)| v == k));
        // Gegenprüfung Lauf 15, Befund 6: Ein unlesbares Sample macht nur seine Spur still (`klang: None`), die anderen
        // Spuren bekommen ihren Klang; der Fehler steht in `stand.fehler`.
        let mut probleme = Vec::new();
        let mut neu = HashMap::new();
        for (k, e) in einzeln_laden(bib, &fehlend) {
            match e {
                Ok(kl) => {
                    neu.insert(k, kl);
                }
                Err(e) => probleme.push(e.to_string()),
            }
        }
        if !probleme.is_empty()
            && let Ok(mut f) = z.fehler.lock()
        {
            for p in probleme {
                f.merken(KLANG_FEHLT, p);
            }
        }
        let mut cache = z.klaenge.lock().map_err(|_| "gesperrt")?;
        cache.extend(neu);
        if let Some((v, k)) = vorgehoert.filter(|_| !schon.is_empty()) {
            cache.insert(v, k);
        }
        let mut belegt = z.spur_klang.lock().map_err(|_| "gesperrt")?;
        let mut takes = z.take_klang.lock().map_err(|_| "gesperrt")?;
        for w in &liste {
            if w.spur >= 16 {
                continue;
            }
            let klang = w.kennung.as_ref().and_then(|k| cache.get(k).cloned());
            match (w.take, w.teil.map(usize::from)) {
                (true, Some(teil)) if teil < 16 => {
                    senden(
                        &z,
                        Befehl::Take {
                            teil,
                            spur: w.spur,
                            klang,
                        },
                    )?;
                    takes[teil][w.spur] = w.kennung.clone();
                }
                (true, _) => {}
                (false, teil) => {
                    if teil.is_some_and(|t| t >= 16) {
                        continue;
                    }
                    senden(
                        &z,
                        Befehl::Klang {
                            teil: w.teil,
                            spur: w.spur,
                            klang,
                        },
                    )?;
                    for t in teil.map_or(0..16, |t| t..t + 1) {
                        belegt[t][w.spur] = w.kennung.clone();
                    }
                }
            }
        }
        // Nur behalten, was eine Spur oder ein aktiver Take nutzt (Regel 2: nur aktive Takes im Speicher); der Motor
        // hält seine eigene Referenz.
        cache.retain(|k, _| {
            belegt.iter().flatten().any(|b| b.as_deref() == Some(k))
                || takes.iter().flatten().any(|b| b.as_deref() == Some(k))
        });
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Vorhören aus den Listen (Lauf 10, B19): Klang laden (aus dem Speicher der Spuren, sonst aus der Bibliothek) und
/// auf der Vorhör-Stimme spielen. Läuft auf einem Hintergrund-Faden, nie im Audio-Callback. `nr` zählt die Anfragen der
/// Oberfläche; ist inzwischen eine neuere da (weitergedreht), klingt diese nicht mehr — nur der zuletzt angesteuerte
/// Eintrag. Gibt zurück, ob gespielt wurde.
fn vorhoeren_laden(
    z: &Zustand,
    kennung: &str,
    ton: u8,
    velo: u8,
    dauer_s: f32,
    nr: u64,
) -> Result<bool, String> {
    z.vorhoer_nr.fetch_max(nr, Ordering::AcqRel);
    let aktuell = || z.vorhoer_nr.load(Ordering::Acquire) == nr;
    if !aktuell() {
        return Ok(false);
    }
    let geladen = z
        .klaenge
        .lock()
        .map_err(|_| "gesperrt")?
        .get(kennung)
        .cloned();
    let klang = match geladen {
        Some(k) => k,
        None => {
            let bib = z.bib.as_ref().ok_or("Klangbibliothek nicht gefunden")?;
            Arc::new(bib.laden(kennung).map_err(|e| e.to_string())?)
        }
    };
    if !aktuell() {
        return Ok(false);
    }
    *z.vorhoer_klang.lock().map_err(|_| "gesperrt")? = Some((kennung.to_string(), klang.clone()));
    senden(
        z,
        Befehl::VorhoerKlang {
            klang,
            ton,
            velo: velo.clamp(1, 127),
            dauer_s: dauer_s.clamp(0.0, 4.0),
        },
    )?;
    Ok(true)
}

#[tauri::command]
async fn vorhoeren_klang(
    app: tauri::AppHandle,
    kennung: String,
    ton: u8,
    velo: u8,
    dauer: f32,
    nr: u64,
) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        vorhoeren_laden(&app.state::<Zustand>(), &kennung, ton, velo, dauer, nr)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Wellenform eines Klangs fürs Display (Lauf 8, B12, Kit-Editor): Spitzenwerte und Dauer in Sekunden; aus dem
/// Speicher, sonst aus der Bibliothek geladen.
#[derive(serde::Serialize)]
struct Welle {
    punkte: Vec<f32>,
    sekunden: f32,
    /// Lauf 13 (A5): Schleife des Instruments (erste Zone) als Anteile der Länge; `None` = keine.
    schleife: Option<[f32; 2]>,
}

#[tauri::command]
async fn wellenform(
    app: tauri::AppHandle,
    kennung: String,
    punkte: usize,
) -> Result<Welle, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let z = app.state::<Zustand>();
        let geladen = z
            .klaenge
            .lock()
            .map_err(|_| "gesperrt")?
            .get(&kennung)
            .cloned();
        let klang = match geladen {
            Some(k) => k,
            None => {
                let bib = z.bib.as_ref().ok_or("Klangbibliothek nicht gefunden")?;
                Arc::new(bib.laden(&kennung).map_err(|e| e.to_string())?)
            }
        };
        let sekunden = klang
            .zonen
            .first()
            .map_or(0.0, |z| z.frames() as f32 / z.rate.max(1) as f32);
        let schleife = klang.zonen.first().and_then(|z| {
            let n = z.frames().max(1) as f32;
            z.schleife.map(|(a, e)| [a as f32 / n, e as f32 / n])
        });
        Ok(Welle {
            punkte: motor::formen::wellenform(&klang, punkte.clamp(1, 256)),
            sekunden,
            schleife,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// IMPORTIEREN (Lauf 15, B33, Regel 9; F21): Dateien-App mit WAV, AIFF, MP3, M4A, FLAC und Ordnern, mehrere auf
/// einmal; jede Datei wird dekodiert, nach 30 s abgeschnitten und als Sample angelegt (Audiodatei und Beschreibung,
/// bevor die Oberfläche davon erfährt). `None` = abgebrochen. Außerhalb des iPhones gibt es keinen Dateien-Dialog.
#[tauri::command]
async fn sample_importieren(app: tauri::AppHandle) -> Result<Option<samples::Sammlung>, String> {
    let ordner = ablage_ordner(&app, "samples")?;
    #[cfg(target_os = "ios")]
    {
        let fenster = app.get_webview_window("main").ok_or("kein Fenster")?;
        let (tx, rx) = std::sync::mpsc::channel();
        samples::dialog::zeigen(&fenster, tx)?;
        let Some(wahl) = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
            .await
            .map_err(|e| e.to_string())?
        else {
            return Ok(None);
        };
        let erg = tauri::async_runtime::spawn_blocking(move || {
            let pfade: Vec<std::path::PathBuf> = wahl.iter().map(|z| z.pfad.clone()).collect();
            // Der Zugriff auf die gewählten Orte endet mit `wahl` nach dem Lesen.
            let s = samples::importieren(&ordner, &pfade);
            drop(wahl);
            s
        })
        .await
        .map_err(|e| e.to_string())?;
        Ok(Some(erg))
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = ordner;
        Err("IPHONE ONLY".into())
    }
}

/// RESAMPLE (Lauf 15, B33, Regel 10): ein Durchlauf von Teil `teil` des ganzen Stands (`liste`, wie beim Export) mit den
/// Klängen der Spuren, als Sample `name` angelegt (48 kHz, 24 bit wie der Export).
#[tauri::command]
async fn sample_resample(
    app: tauri::AppHandle,
    liste: Vec<serde_json::Value>,
    teil: usize,
    name: String,
) -> Result<samples::Info, String> {
    let ordner = ablage_ordner(&app, "samples")?;
    tauri::async_runtime::spawn_blocking(move || {
        let z = app.state::<Zustand>();
        let (klaenge, takes) = klaenge_im_speicher(&z)?;
        let daten = export::resample(befehle_lesen(liste).0, klaenge, &takes, teil)?;
        samples::anlegen(&ordner, &name, motor::export::RATE, &daten)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// AUFNEHMEN (Lauf 15, B33, Regeln 3–8): startet die Aufnahme (beim ersten Mal fragt iOS nach dem Mikro) und gibt
/// zurück, welches Mikro aufnimmt. Eine noch laufende wird vorher verworfen. `Err("MIC OFF")` = abgelehnt.
#[tauri::command]
async fn aufnahme_starten(app: tauri::AppHandle, schwelle: f32, nr: u64) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let z = app.state::<Zustand>();
        // Ein verspäteter Start (die Oberfläche hat schon eine neuere begonnen) ersetzt nichts (Gegenprüfung Befund 9).
        let alt = {
            let mut a = z.aufnahme.lock().map_err(|_| "gesperrt")?;
            if !mikro::juenger(nr, a.as_ref().map(|l| l.nr)) {
                return Err("OUTDATED".into());
            }
            a.take()
        };
        if let Some(alt) = alt {
            let _ = alt.ende(false);
        }
        let lauf = mikro::starten(schwelle, nr, z.hinten.clone())?;
        let name = lauf.mikro.to_string();
        let mut a = z.aufnahme.lock().map_err(|_| "gesperrt")?;
        if !mikro::juenger(nr, a.as_ref().map(|l| l.nr)) {
            drop(a);
            let _ = lauf.ende(false);
            return Err("OUTDATED".into());
        }
        if let Some(alt) = a.replace(lauf) {
            let _ = alt.ende(false);
        }
        Ok(name)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Regler 1 während der Aufnahme: Schwelle in dBFS.
#[tauri::command]
fn aufnahme_schwelle(z: tauri::State<'_, Zustand>, schwelle: f32) -> Result<(), String> {
    if let Some(l) = z.aufnahme.lock().map_err(|_| "gesperrt")?.as_ref() {
        l.status.schwelle_setzen(schwelle);
    }
    Ok(())
}

#[derive(Debug, Serialize)]
struct AufnahmeStand {
    /// `bereit`, `laeuft`, `fertig` (30 s erreicht, Notbremse oder Fehler).
    phase: &'static str,
    pegel_db: f32,
    sekunden: f32,
    mikro: &'static str,
    fehler: Option<String>,
}

/// Stand der Aufnahme fürs Display (jedes Bild, solange sie läuft); zugleich das Lebenszeichen der Oberfläche.
#[tauri::command]
fn aufnahme_stand(z: tauri::State<'_, Zustand>) -> Result<Option<AufnahmeStand>, String> {
    let a = z.aufnahme.lock().map_err(|_| "gesperrt")?;
    Ok(a.as_ref().map(|l| {
        let (phase, pegel_db, sekunden) = l.status.abfragen();
        AufnahmeStand {
            phase: match phase {
                mikro::BEREIT => "bereit",
                mikro::LAEUFT => "laeuft",
                _ => "fertig",
            },
            pegel_db,
            sekunden,
            mikro: l.mikro,
            fehler: l.status.fehler.lock().ok().and_then(|f| f.clone()),
        }
    }))
}

/// Beendet die Aufnahme. `behalten`: Stille am Anfang und Ende weg, normalisieren (Regel 5), als Sample `name`
/// anlegen; `None`, wenn die Schwelle nie kam. `behalten = false` (Funktionswechsel, App-Wechsel) verwirft.
#[tauri::command]
async fn aufnahme_beenden(
    app: tauri::AppHandle,
    behalten: bool,
    name: String,
    nr: u64,
) -> Result<Option<samples::Info>, String> {
    let ordner = ablage_ordner(&app, "samples")?;
    tauri::async_runtime::spawn_blocking(move || {
        let z = app.state::<Zustand>();
        // Nur die Aufnahme mit dieser Nummer (Gegenprüfung Befund 9).
        let lauf = {
            let mut a = z.aufnahme.lock().map_err(|_| "gesperrt")?;
            if a.as_ref().is_some_and(|l| l.nr == nr) {
                a.take()
            } else {
                None
            }
        };
        let Some(lauf) = lauf else {
            return Ok(None);
        };
        let Some((rate, daten)) = lauf.ende(behalten) else {
            return Ok(None);
        };
        if daten.is_empty() {
            return Ok(None);
        }
        let fertig = motor::samples::nachbearbeiten(&daten, rate).ok_or("TOO QUIET")?;
        samples::anlegen(&ordner, &name, rate, &fertig).map(Some)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Ordner für Exporte: am iPhone der Dokumente-Ordner der App (in der Dateien-App „Groovebox“), sonst
/// `Dokumente/Groovebox`.
fn export_ordner(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let doku = app.path().document_dir().map_err(|e| e.to_string())?;
    if cfg!(target_os = "ios") {
        Ok(doku)
    } else {
        Ok(doku.join("Groovebox"))
    }
}

/// Klänge, die gerade spielen (Export und RESAMPLE, eine Stelle): je Teil und Spur und, seit Lauf 16, der aktive Take je Teil
/// und Vocals-Spur — beide liegen schon im Speicher, nichts wird neu geladen.
fn klaenge_im_speicher(z: &Zustand) -> Result<(export::TeilKlaenge, export::Takes), String> {
    let cache = z.klaenge.lock().map_err(|_| "gesperrt")?;
    let belegt = z.spur_klang.lock().map_err(|_| "gesperrt")?;
    let takes = z.take_klang.lock().map_err(|_| "gesperrt")?;
    let hol = |k: &Option<String>| k.as_ref().and_then(|k| cache.get(k).cloned());
    Ok((
        std::array::from_fn(|t| std::array::from_fn(|i| hol(&belegt[t][i]))),
        std::array::from_fn(|t| std::array::from_fn(|i| hol(&takes[t][i]))),
    ))
}

/// Export WAV oder Stems (Lauf 7, G6). `liste` = der ganze Stand als Befehle; die Klänge kommen aus dem Speicher
/// (sie spielen schon). Rechnet auf einem Hintergrund-Faden und merkt sich die Dateien für `export_zeigen`.
#[tauri::command]
async fn exportieren(
    app: tauri::AppHandle,
    liste: Vec<serde_json::Value>,
    art: export::Art,
    name: String,
    interpret: String,
    spurnamen: Vec<String>,
) -> Result<Vec<String>, String> {
    let hinter = app.clone();
    let pfade = tauri::async_runtime::spawn_blocking(move || {
        let z = hinter.state::<Zustand>();
        let (klaenge, takes) = klaenge_im_speicher(&z)?;
        let ordner = export_ordner(&hinter)?;
        export::exportieren(
            befehle_lesen(liste).0,
            klaenge,
            &takes,
            art,
            &export::Angaben {
                name: &name,
                interpret: &interpret,
            },
            &spurnamen,
            &ordner,
        )
    })
    .await
    .map_err(|e| e.to_string())??;
    *app.state::<Zustand>()
        .letzter_export
        .lock()
        .map_err(|_| "gesperrt")? = pfade.clone();
    Ok(pfade.iter().map(|p| p.display().to_string()).collect())
}

/// Nach dem Export (Lauf 12, B41): die Dateien des letzten Exports in die Ordnerwahl der Dateien-App oder ins
/// Teilen-Menü. Außerhalb des iPhones ohne Wirkung (die Datei liegt in `Dokumente/Groovebox`).
#[tauri::command]
fn export_zeigen(
    app: tauri::AppHandle,
    z: tauri::State<'_, Zustand>,
    weg: export::Weg,
) -> Result<(), String> {
    let pfade = z.letzter_export.lock().map_err(|_| "gesperrt")?.clone();
    if pfade.is_empty() {
        return Err("NO EXPORT".into());
    }
    #[cfg(target_os = "ios")]
    if let Some(f) = app.get_webview_window("main") {
        export::zeigen(&f, pfade, weg)?;
    }
    #[cfg(not(target_os = "ios"))]
    let _ = (app, weg);
    Ok(())
}

/// Bewertung (F5, W2/W3): bittet um Apples Bewertungsdialog. Außerhalb des iPhones ohne Wirkung.
#[tauri::command]
fn bewertung_fragen(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "ios")]
    if let Some(f) = app.get_webview_window("main") {
        bewertung::fragen(&f)?;
    }
    #[cfg(not(target_os = "ios"))]
    let _ = app;
    Ok(())
}

/// Bewertung (F5, W6): öffnet die Bewertungsseite im App Store. Synchron, damit Tauri ihn auf dem Hauptfaden ausführt
/// (UIKit verlangt das). Außerhalb des iPhones ohne Wirkung.
#[tauri::command]
fn bewertung_oeffnen() {
    #[cfg(target_os = "ios")]
    bewertung::oeffnen();
}

/// Season (XMAS-Update 1.2.0): Steht die Weihnachts-Freischaltung im iCloud-Konto? Außerhalb des iPhones `false`.
#[tauri::command]
fn season_icloud_lesen() -> bool {
    icloud::lesen()
}

/// Season: schreibt die Weihnachts-Freischaltung ins iCloud-Konto (ohne iCloud nur lokal, ohne Fehler).
#[tauri::command]
fn season_icloud_merken() {
    icloud::merken();
}

/// Anleitung (F13): SETUP › MANUAL zeigt das Handbuch-PDF aus den Ressourcen in Apples PDF-Ansicht. Außerhalb des
/// iPhones ohne Wirkung.
#[tauri::command]
fn handbuch_zeigen(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "ios")]
    {
        let pfad = app
            .path()
            .resolve(handbuch::DATEI, tauri::path::BaseDirectory::Resource)
            .map_err(|e| e.to_string())?;
        if let Some(f) = app.get_webview_window("main") {
            handbuch::zeigen(&f, pfad)?;
        }
    }
    #[cfg(not(target_os = "ios"))]
    let _ = app;
    Ok(())
}

/// Live-Aufnahme (Lauf 7, T9): Lage in Steps der Spur bei der Position, die gerade zu hören ist (Ausgabe-Latenz
/// eingerechnet); `null`, solange nichts läuft oder der Vorzähler zählt.
#[tauri::command]
fn hoerlage(z: tauri::State<'_, Zustand>, spur: usize) -> Result<Option<f64>, String> {
    let a = z.ausgang.lock().map_err(|_| "gesperrt")?;
    Ok(a.as_ref().and_then(|a| {
        let pos = a.uhr.gehoerte_position(&a.steuerung.status);
        a.steuerung.lage(spur, pos)
    }))
}

#[derive(Debug, Serialize)]
struct Stand {
    laeuft: bool,
    /// Gehörte Position in Sechzehnteln (L9).
    pos: f64,
    /// Gehörter Step je Spur seit dem Anfang des laufenden Teils (die Oberfläche rechnet `% Länge`).
    steps: Vec<u64>,
    /// Laufender Teil im Motor und Position seines Anfangs (Lauf 9: der Motor wechselt am Taktende und Teilende
    /// selbst).
    teil: usize,
    start: f64,
    rate: u32,
    puffer: u32,
    latenz_ms: f32,
    /// Zähler: Neuaufbauten des Stroms, Unterbrechungen, Routenwechsel (L13).
    neustarts: u32,
    unterbrechungen: u32,
    routenwechsel: u32,
    /// Puffer laut Audio-Sitzung (iOS) in Frames; 0 auf dem Mac (Backlog T1).
    sitzung_puffer: u32,
    fehler: Vec<String>,
    /// Zählt jede neue Störung; `fehler_kurz` ist, was das Display zur jüngsten sagt (`Stoerungen`).
    fehler_nr: u32,
    fehler_kurz: &'static str,
    /// Es gibt einen Audio-Ausgang (sonst kommen Befehle nicht an, bis der Wächter ihn neu aufgebaut hat).
    ausgang: bool,
    /// Lauf 12, T6: Spitzenpegel seit der letzten Abfrage — je Spur (linear, vor Master), Summe links/rechts vor dem
    /// Limiter, Eingriff des Limiters in dB.
    pegel: Vec<f32>,
    summe: [f32; 2],
    eingriff_db: f32,
    /// B75: zählt PLAY und STOP vom Sperrbildschirm; ändert sich die Zahl, gilt `laeuft` für die Anzeige.
    fern: u32,
}

/// B75 (Regel 5): Projektname und Interpret für das Feld auf dem Sperrbildschirm; der Wächter setzt es.
#[tauri::command]
fn jetzt_laeuft(titel: String, interpret: String, z: tauri::State<'_, Zustand>) {
    if let Ok(mut j) = z.jetzt.lock() {
        *j = (titel, interpret);
    }
}

/// SETUP › BACKGROUND PLAY (B75): ob der Beat beim Sperren und App-Wechsel weiterläuft.
#[tauri::command]
fn hintergrund_spiel(an: bool, z: tauri::State<'_, Zustand>) {
    z.hintergrund_spiel.store(an, Ordering::Release);
}

#[tauri::command]
fn stand(z: tauri::State<'_, Zustand>) -> Result<Stand, String> {
    let mut a = z.ausgang.lock().map_err(|_| "gesperrt")?;
    // Losgelassene Klänge freigeben, auch wenn gerade nichts gesendet wird (Prüfbefund B1).
    if let Some(a) = a.as_mut() {
        a.steuerung.aufraeumen();
    }
    let (fehler, fehler_nr, fehler_kurz) = z
        .fehler
        .lock()
        .map(|f| (f.texte.clone(), f.nr, f.kurz))
        .unwrap_or_default();
    #[cfg(target_os = "ios")]
    let sitzung_puffer = (sitzung::puffer().0 * 48_000.0).round() as u32;
    #[cfg(not(target_os = "ios"))]
    let sitzung_puffer = 0;
    let mut stand = Stand {
        laeuft: false,
        pos: 0.0,
        steps: vec![0; 16],
        teil: 0,
        start: 0.0,
        rate: 0,
        puffer: 0,
        latenz_ms: 0.0,
        neustarts: z.neustarts.load(Ordering::Acquire),
        unterbrechungen: z.meldungen.unterbrechungen.load(Ordering::Relaxed),
        routenwechsel: z.meldungen.routenwechsel.load(Ordering::Relaxed),
        sitzung_puffer,
        fehler,
        fehler_nr,
        fehler_kurz,
        ausgang: a.is_some(),
        pegel: vec![0.0; 16],
        summe: [0.0; 2],
        eingriff_db: 0.0,
        fern: z.fern.load(Ordering::Acquire),
    };
    if let Some(a) = a.as_ref() {
        let pos = a.uhr.gehoerte_position(&a.steuerung.status);
        stand.laeuft = a.steuerung.status.laeuft();
        stand.pos = pos;
        stand.steps = a.steuerung.steps_bei(pos).to_vec();
        stand.teil = a.steuerung.status.teil();
        stand.start = a.steuerung.status.start();
        stand.rate = a.uhr.rate.load(Ordering::Relaxed);
        stand.puffer = a.uhr.puffer_frames.load(Ordering::Relaxed);
        stand.latenz_ms = a.uhr.latenz_us.load(Ordering::Relaxed) as f32 / 1000.0;
        let p = a.steuerung.status.pegel_abholen();
        stand.pegel = p.spuren.to_vec();
        stand.summe = [p.links, p.rechts];
        stand.eingriff_db = p.eingriff_db;
    }
    Ok(stand)
}

/// SETUP → AUDIO-PUFFER (Lauf 7, T16; Backlog T1): neuer Wunsch → Sitzung (iOS) und Strom neu aufbauen. Die
/// Oberfläche sieht den Neuaufbau an `neustarts` und schickt ihren Stand neu. `false` = nichts zu tun.
#[tauri::command]
fn audio_puffer(frames: u32, z: tauri::State<'_, Zustand>) -> Result<bool, String> {
    let f = audio::puffer_gueltig(frames).ok_or("ungültiger Puffer")?;
    if audio::WUNSCH_PUFFER.swap(f, Ordering::AcqRel) == f {
        return Ok(false);
    }
    #[cfg(target_os = "ios")]
    sitzung::puffer_wuenschen(f);
    let mut a = z.ausgang.lock().map_err(|_| "gesperrt")?;
    a.take();
    *a = Some(ausgang_starten(z.geraeusche.clone())?);
    z.neustarts.fetch_add(1, Ordering::AcqRel);
    Ok(true)
}

/// Ordner der Bediengeräusche: gebündelt neben den Klängen, sonst (Mac, Entwicklung) im Repo.
fn geraeusch_ordner(app: &tauri::App) -> PathBuf {
    app.path()
        .resource_dir()
        .map(|d| d.join("bediengeraeusche"))
        .ok()
        .filter(|d| d.join("taste").exists())
        .unwrap_or_else(|| {
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../assets/klaenge/bediengeraeusche")
        })
}

fn klangordner(app: &tauri::App) -> PathBuf {
    let gebuendelt = app
        .path()
        .resource_dir()
        .map(|d| d.join("klaenge"))
        .ok()
        .filter(|d| d.join("instruments.json").exists());
    gebuendelt.unwrap_or_else(|| {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../assets/klaenge/instrumente")
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let meldungen = Arc::new(sitzung::Meldungen::default());
    #[cfg(target_os = "ios")]
    {
        sitzung::einrichten();
        sitzung::beobachten(meldungen.clone());
    }
    // Ohne laufende Tauri-Laufzeit gibt es keine App; ein Fehler hier ist ein Bau- oder Konfigurationsfehler.
    tauri::Builder::default()
        .manage(OffenerLink::default())
        .setup(|app| {
            let mut fehler = Stoerungen::default();
            let bib = match Bibliothek::oeffnen(&klangordner(app)) {
                // Lauf 15 (B33): eigene Samples aus der Ablage `samples` (dieselbe wie `ablage_ordner`).
                Ok(mut b) => {
                    b.samples = app.path().app_data_dir().ok().map(|d| d.join("samples"));
                    // Lauf 16 (B34): Takes der Vocals-Spuren (Ablage `takes`, je Projekt ein Ordner).
                    b.takes = app.path().app_data_dir().ok().map(|d| d.join("takes"));
                    Some(b)
                }
                Err(e) => {
                    fehler.merken(KEINE_KLAENGE, e.to_string());
                    None
                }
            };
            let geraeusche = match motor::geraeusche::Bank::laden(&geraeusch_ordner(app)) {
                Ok(b) => Some(Arc::new(b)),
                Err(e) => {
                    fehler.merken(KEINE_GERAEUSCHE, e);
                    None
                }
            };
            let ausgang = match ausgang_starten(geraeusche.clone()) {
                Ok(a) => Some(a),
                Err(e) => {
                    fehler.merken(KEIN_AUSGANG, format!("Audio: {e}"));
                    None
                }
            };
            app.manage(Zustand {
                ausgang: Mutex::new(ausgang),
                neustarts: AtomicU32::new(0),
                meldungen,
                bib,
                klaenge: Mutex::new(HashMap::new()),
                spur_klang: Mutex::new(Default::default()),
                take_klang: Mutex::new(Default::default()),
                take_aufnahme: Mutex::new(None),
                take_riegel: Mutex::new(()),
                fehler: Mutex::new(fehler),
                vorhoer_nr: AtomicU64::new(0),
                vorhoer_klang: Mutex::new(None),
                letzter_export: Mutex::new(Vec::new()),
                geraeusche,
                aufnahme: Mutex::new(None),
                hinten: Arc::new(AtomicBool::new(false)),
                hintergrund_spiel: AtomicBool::new(true),
                ruht: AtomicBool::new(false),
                fern: AtomicU32::new(0),
                jetzt: Mutex::new(Default::default()),
            });
            // B75: iOS meldet den Wechsel in den Hintergrund und zurück; was dort klingen darf, entscheidet
            // `hintergrund_wechsel`.
            #[cfg(target_os = "ios")]
            {
                let h = app.handle().clone();
                sitzung::hintergrund_beobachten(move |hinten| {
                    hintergrund_wechsel(&h.state::<Zustand>(), hinten);
                });
                // Regel 5: PLAY und STOP auf dem Sperrbildschirm, in der Dynamic Island und am Kopfhörer.
                let h = app.handle().clone();
                jetzt_laeuft::tasten(move |f| fernbedienen(&h.state::<Zustand>(), f));
                // Season: Liefert iCloud die Weihnachts-Freischaltung (auch Minuten nach dem Start), erfährt es die
                // Oberfläche sofort.
                let h = app.handle().clone();
                icloud::beobachten(move |frei| {
                    use tauri::Emitter;
                    let _ = h.emit(icloud::EREIGNIS, frei);
                });
            }
            waechter(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            befehle,
            audio_puffer,
            exportieren,
            export_zeigen,
            bewertung_fragen,
            bewertung_oeffnen,
            season_icloud_lesen,
            season_icloud_merken,
            handbuch_zeigen,
            sample_importieren,
            sample_resample,
            aufnahme_starten,
            aufnahme_schwelle,
            aufnahme_stand,
            aufnahme_beenden,
            take_aufnahme_starten,
            take_aufnahme_stand,
            take_aufnahme_beenden,
            take_spitzen,
            take_loeschen,
            takes_kopieren,
            hoerlage,
            klaenge,
            vorhoeren_klang,
            wellenform,
            stand,
            haptik,
            wach_bleiben,
            hintergrund_spiel,
            jetzt_laeuft,
            ablage_liste,
            ablage_lesen,
            ablage_schreiben,
            ablage_loeschen,
            link_abholen
        ])
        .build(tauri::generate_context!())
        .expect("Tauri-App konnte nicht starten")
        .run(|_app, _ereignis| {
            // F19: Ein Link `taktkern://…` öffnet die App (auch aus dem Kaltstart); die Oberfläche holt ihn ab.
            #[cfg(any(target_os = "ios", target_os = "macos"))]
            if let tauri::RunEvent::Opened { urls } = &_ereignis {
                link_merken(_app, urls);
            }
        });
}

/// F19 (Link für das In-App-Event): der zuletzt geöffnete Link `taktkern://…`, bis die Oberfläche ihn abholt.
#[derive(Default)]
struct OffenerLink(Mutex<Option<String>>);

/// Ein Link mit dem Schema der App wird gemerkt und der Oberfläche gemeldet (Ereignis `link`); andere bleiben liegen.
#[cfg(any(target_os = "ios", target_os = "macos"))]
fn link_merken(app: &tauri::AppHandle, urls: &[tauri::Url]) {
    use tauri::Emitter;
    let Some(u) = urls.iter().find(|u| u.scheme() == LINK_SCHEMA) else {
        return;
    };
    if let Ok(mut l) = app.state::<OffenerLink>().0.lock() {
        *l = Some(u.to_string());
    }
    let _ = app.emit("link", u.to_string());
}

/// Schema der Links in die App (`Info.plist`, `CFBundleURLSchemes`).
#[cfg(any(target_os = "ios", target_os = "macos"))]
const LINK_SCHEMA: &str = "taktkern";

/// F19: holt den gemerkten Link ab (einmal; danach `None`).
#[tauri::command]
fn link_abholen(link: tauri::State<'_, OffenerLink>) -> Option<String> {
    link.0.lock().ok().and_then(|mut l| l.take())
}

#[cfg(test)]
mod tests;
