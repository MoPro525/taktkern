//! Take-Aufnahme einer Vocals-Spur (Lauf 16, B34, Regeln 3–7) und die Dateien der Takes.

use super::*;

/// Was der Take-Faden vom laufenden Ausgang liest: Stand der Aufnahme im Motor und wann ein Motor-Frame zu hören ist.
/// `versatz_ns` = Anfang der Uhr dieses Ausgangs minus Zeitbezug der Mikro-Marken (ein neu gebauter Ausgang hat eine
/// eigene Uhr).
pub(super) struct AusgangQuelle {
    pub(super) status: Arc<motor::motor::Status>,
    pub(super) uhr: Arc<audio::Uhr>,
    pub(super) versatz_ns: f64,
}

impl AusgangQuelle {
    fn neu(a: &Ausgang, basis: std::time::Instant) -> Self {
        let start = a.uhr.start();
        let versatz_ns = start.saturating_duration_since(basis).as_nanos() as f64
            - basis.saturating_duration_since(start).as_nanos() as f64;
        Self {
            status: a.steuerung.status.clone(),
            uhr: a.uhr.clone(),
            versatz_ns,
        }
    }
}

impl mikro::TakeQuelle for AusgangQuelle {
    fn stand(&self) -> (u32, Option<u64>, Option<u64>) {
        self.status.take_stand()
    }
    /// Callback-Zeit des Ausgangs + Abstand in Frames, dazu Ausgangslatenz und Puffer (iPhone: wie die Sitzung sie
    /// meldet, Regel 7; Mac: cpal `playback − callback`).
    fn hoerzeit_ns(&self, frame: u64) -> Option<f64> {
        let (ns, f0) = self.uhr.bezug()?;
        let aus = if cfg!(target_os = "ios") {
            let (_, aus, puffer) = sitzung::latenzen();
            (aus + puffer) * 1e9
        } else {
            self.uhr.latenz_us.load(Ordering::Relaxed) as f64 * 1e3
        };
        Some(self.versatz_ns + ns + (frame as f64 - f0 as f64) * 1e9 / self.rate() + aus)
    }
    fn frame(&self) -> u64 {
        self.status.frame()
    }
    fn rate(&self) -> f64 {
        self.uhr.rate.load(Ordering::Relaxed).max(1) as f64
    }
    fn still_ms(&self) -> u64 {
        self.uhr.still_seit_ms()
    }
}

/// Fix nach Build 23: So lange muss der Ausgang ruhig laufen, bevor eine Take-Aufnahme vorgemerkt wird (ms), und so
/// lange wird höchstens darauf gewartet. Die Meldung der Umschaltung kommt nach einigen ms aus einem anderen Faden, der
/// Wächter reagiert binnen 800 ms.
pub(super) const RUHE_MS: u64 = 400;
pub(super) const RUHE_FRIST_MS: u64 = 3_000;

/// Ob der Ausgang ruhig läuft: seit `RUHE_MS` ohne Unterbrechung ruhig und dabei nicht neu aufgebaut.
#[derive(Debug, Default)]
pub(super) struct Ruhe {
    pub(super) seit_ms: Option<u64>,
    pub(super) neustarts: Option<u32>,
}

impl Ruhe {
    /// Ein Blick: `ruhig` = Herzschlag, keine Störung, keine offene Meldung. `true`, sobald es lange genug so ist.
    pub(super) fn schritt(&mut self, jetzt_ms: u64, ruhig: bool, neustarts: u32) -> bool {
        if !ruhig || self.neustarts != Some(neustarts) {
            self.neustarts = Some(neustarts);
            self.seit_ms = None;
        }
        if !ruhig {
            return false;
        }
        let seit = *self.seit_ms.get_or_insert(jetzt_ms);
        jetzt_ms.saturating_sub(seit) >= RUHE_MS
    }
}

/// Wartet, bis der Ausgang ruhig läuft (`Ruhe`); nach `RUHE_FRIST_MS` „KEIN AUSGANG“.
pub(super) fn ausgang_ruhig_abwarten(z: &Zustand) -> Result<(), String> {
    let anfang = std::time::Instant::now();
    let mut ruhe = Ruhe::default();
    loop {
        let ausgang_ruhig = z.ausgang.lock().is_ok_and(|a| {
            a.as_ref().is_some_and(|a| {
                a.uhr.still_seit_ms() < 100 && !a.uhr.gestoert.load(Ordering::Acquire)
            })
        });
        let ruhig = ausgang_ruhig && !z.meldungen.pruefen.load(Ordering::Acquire);
        let jetzt = anfang.elapsed().as_millis() as u64;
        if ruhe.schritt(jetzt, ruhig, z.neustarts.load(Ordering::Acquire)) {
            return Ok(());
        }
        if jetzt > RUHE_FRIST_MS {
            return Err("NO OUTPUT".into());
        }
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
}

#[derive(Debug, Serialize)]
pub(super) struct TakeStart {
    pub(super) mikro: String,
    pub(super) kopfhoerer: bool,
    pub(super) id: String,
}

/// REC auf einer Vocals-Spur: Mikro öffnen, dann die Aufnahme im Motor vormerken (Spur `spur` in Teil `teil`). `nr`
/// zählt die Aufnahmen der Oberfläche; `korrektur` = SETUP › LATENZ in ms je AIRPODS, IPHONE, KABEL.
#[tauri::command]
pub(super) async fn take_aufnahme_starten(
    app: tauri::AppHandle,
    projekt: String,
    teil: usize,
    spur: usize,
    nr: u32,
    korrektur: [f64; 3],
) -> Result<TakeStart, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let z = app.state::<Zustand>();
        let _riegel = z.take_riegel.lock().map_err(|_| "gesperrt")?;
        if !motor::takes::id_gueltig(&projekt) || teil >= 16 || spur >= 16 || nr == 0 {
            return Err("ungültig".into());
        }
        if z.aufnahme.lock().map_err(|_| "gesperrt")?.is_some() {
            return Err("MIC BUSY".into());
        }
        // Eine ältere Take-Aufnahme endet zuerst (verworfen).
        let alt = z.take_aufnahme.lock().map_err(|_| "gesperrt")?.take();
        if let Some(alt) = alt {
            let _ = alt.ende(true);
        }
        let basis = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let id = format!(
            "t-{}{}",
            radix36(
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map_or(0, |d| d.as_millis() as u64)
            ),
            radix36(nr as u64)
        );
        let ziel = mikro::TakeZiel {
            basis: basis.join("takes"),
            projekt,
            id: id.clone(),
        };
        let basis = std::time::Instant::now();
        let app2 = app.clone();
        // Fix nach Build 23 („AUSGANG WEG“): erst vormerken, wenn der Ausgang nach dem Umschalten der Sitzung ruhig
        // läuft, und genau diesen beobachten — Vormerkung und Quelle unter derselben Sperre.
        let scharf = move || -> Result<Box<dyn mikro::TakeQuelle + Send>, String> {
            let z = app2.state::<Zustand>();
            ausgang_ruhig_abwarten(&z)?;
            let mut a = z.ausgang.lock().map_err(|_| "gesperrt")?;
            let a = a.as_mut().ok_or("NO OUTPUT")?;
            let quelle = AusgangQuelle::neu(a, basis);
            senden_an(
                &mut a.steuerung,
                Befehl::TakeAufnahme {
                    nr,
                    ziel: Some((teil, spur)),
                },
            )?;
            Ok(Box::new(quelle))
        };
        let lauf = match mikro::take_starten(nr, korrektur, basis, ziel, z.hinten.clone(), scharf) {
            Ok(l) => l,
            Err(e) => {
                // Gegenprüfung B11: War sie schon vorgemerkt (Zeitüberschreitung), vergisst der Motor sie wieder — sonst
                // bliebe die Vocals-Spur bis zum Stopp stumm.
                let _ = senden(&z, Befehl::TakeAufnahme { nr, ziel: None });
                return Err(e);
            }
        };
        let antwort = TakeStart {
            mikro: lauf.mikro.to_string(),
            kopfhoerer: lauf.kopfhoerer,
            id,
        };
        *z.take_aufnahme.lock().map_err(|_| "gesperrt")? = Some(lauf);
        Ok(antwort)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Zahl zur Basis 36 (Ziffern, dann Kleinbuchstaben): kurze IDs für Takes (`t-…`) und Samples (`s-…`).
pub(super) fn radix36(mut x: u64) -> String {
    let mut s = Vec::new();
    loop {
        s.push(b"0123456789abcdefghijklmnopqrstuvwxyz"[(x % 36) as usize]);
        x /= 36;
        if x == 0 {
            break;
        }
    }
    s.reverse();
    String::from_utf8(s).unwrap_or_default()
}

#[derive(Debug, Serialize)]
pub(super) struct TakeStand {
    /// `wartet` (auf den Anfang der Spur), `laeuft`, `fertig` (mit `take`) oder `verworfen` (mit `fehler`).
    pub(super) phase: &'static str,
    pub(super) nr: u32,
    pub(super) sekunden: f32,
    pub(super) fehler: Option<String>,
    pub(super) take: Option<mikro::TakeFertig>,
}

/// Stand der Take-Aufnahme (jedes Bild, zugleich das Lebenszeichen für die Notbremse). Ist der Faden fertig, gibt es
/// den Take (schon geschrieben) bzw. den Grund des Abbruchs; der Motor vergisst die Aufnahme.
#[tauri::command]
pub(super) fn take_aufnahme_stand(
    z: tauri::State<'_, Zustand>,
) -> Result<Option<TakeStand>, String> {
    let mut a = z.take_aufnahme.lock().map_err(|_| "gesperrt")?;
    let Some(lauf) = a.as_ref() else {
        return Ok(None);
    };
    if !lauf.fertig() {
        let (phase, sekunden) = lauf.status.abfragen();
        return Ok(Some(TakeStand {
            phase: if phase == mikro::TAKE_LAEUFT {
                "laeuft"
            } else {
                "wartet"
            },
            nr: lauf.nr,
            sekunden,
            fehler: None,
            take: None,
        }));
    }
    let Some(lauf) = a.take() else {
        return Ok(None);
    };
    drop(a);
    let nr = lauf.nr;
    let fehler = lauf.status.fehler.lock().ok().and_then(|f| f.clone());
    let ergebnis = lauf.ende(false);
    // Der Take liegt jetzt auf der Platte. Kommt die Abmeldung beim Motor nicht an (kein Ausgang, volle Warteschlange),
    // darf das den fertigen Take nicht als Fehler melden — die Oberfläche verwürfe ihn sonst („DISCARDED“).
    let _ = senden(&z, Befehl::TakeAufnahme { nr, ziel: None });
    Ok(Some(match ergebnis {
        Ok(Some(take)) => TakeStand {
            phase: "fertig",
            nr,
            sekunden: take.sekunden,
            fehler: None,
            take: Some(take),
        },
        Ok(None) => TakeStand {
            phase: "verworfen",
            nr,
            sekunden: 0.0,
            fehler,
            take: None,
        },
        Err(e) => TakeStand {
            phase: "verworfen",
            nr,
            sekunden: 0.0,
            fehler: Some(e),
            take: None,
        },
    }))
}

/// Take-Aufnahme `nr` beenden. `behalten` (V1, Willi 2026-11-16: Stopp, REC aus, Funktions-, Teilwechsel): Was bis
/// jetzt gesungen ist, wird der Take; das Ergebnis holt die Oberfläche wie sonst über `take_aufnahme_stand`. Sonst
/// verwerfen (Projekt-, App-Wechsel). Trifft nur die Aufnahme `nr`.
#[tauri::command]
pub(super) async fn take_aufnahme_beenden(
    app: tauri::AppHandle,
    nr: u32,
    behalten: Option<bool>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let z = app.state::<Zustand>();
        if behalten == Some(true) {
            let a = z.take_aufnahme.lock().map_err(|_| "gesperrt")?;
            if let Some(l) = a.as_ref().filter(|l| l.nr == nr) {
                l.status.behalten.store(true, Ordering::Release);
            }
            return Ok(());
        }
        let _riegel = z.take_riegel.lock().map_err(|_| "gesperrt")?;
        let lauf = {
            let mut a = z.take_aufnahme.lock().map_err(|_| "gesperrt")?;
            if a.as_ref().is_none_or(|l| l.nr != nr) {
                return Ok(());
            }
            a.take()
        };
        if let Some(lauf) = lauf {
            let _ = lauf.ende(true);
        }
        senden(&z, Befehl::TakeAufnahme { nr, ziel: None })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Debug, Serialize)]
pub(super) struct TakeBild {
    pub(super) sekunden: f32,
    pub(super) spitzen: Vec<f32>,
}

/// Lauf 16 (Regel 10): Wellenform eines Takes fürs Display (256 Spitzen) und seine Länge in Sekunden.
#[tauri::command]
pub(super) async fn take_spitzen(
    app: tauri::AppHandle,
    projekt: String,
    id: String,
) -> Result<TakeBild, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let basis = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let (rate, daten) =
            motor::takes::lesen(&basis.join("takes"), &projekt, &id).map_err(|e| e.to_string())?;
        Ok(TakeBild {
            sekunden: (daten.len() / 2) as f32 / rate.max(1) as f32,
            spitzen: motor::takes::spitzen(&daten, 256),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// TAKE LÖSCHEN (Regel 9, nur nach der Nachfrage, E5): die Audiodatei. Die Oberfläche ruft es erst, wenn kein Teil und
/// keine Rückgängig-Stufe mehr auf den Take verweist.
#[tauri::command(async)]
pub(super) fn take_loeschen(
    app: tauri::AppHandle,
    projekt: String,
    id: String,
) -> Result<(), String> {
    let basis = app.path().app_data_dir().map_err(|e| e.to_string())?;
    motor::takes::loeschen(&basis.join("takes"), &projekt, &id)
}

/// SPEICHERN ALS (B59, P1): die Takes des Originals in die Kopie, bevor die Oberfläche auf die neue Kennung wechselt.
#[tauri::command(async)]
pub(super) fn takes_kopieren(
    app: tauri::AppHandle,
    von: String,
    nach: String,
) -> Result<(), String> {
    let basis = app.path().app_data_dir().map_err(|e| e.to_string())?;
    motor::takes::projekt_kopieren(&basis.join("takes"), &von, &nach)
}
