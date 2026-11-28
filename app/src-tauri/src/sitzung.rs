//! Audio-Sitzung des iPhones (Lehre L13): Kategorie „Wiedergabe“ (spielt trotz Stummschalter), kleiner Puffer,
//! Meldungen über Unterbrechungen (Anruf, Siri, andere App) und Routenwechsel (Kopfhörer, AirPods).
//!
//! Die Meldungen setzen nur Merker. Was danach passiert, entscheidet der Wächter in `lib.rs` am echten Zustand:
//! Läuft der Strom (Herzschlag des Callbacks) nicht mehr, wird die Sitzung neu aktiviert und der Strom notfalls
//! neu aufgebaut — „Fortsetzen meldet Erfolg, der Zustand bleibt tot“ war genau die Falle in 019.

use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::time::Instant;

/// Merker, die die Systemmeldungen setzen (aus beliebigem Faden).
#[derive(Debug, Default)]
pub struct Meldungen {
    /// Etwas ist passiert, der Wächter soll den echten Zustand prüfen.
    pub pruefen: AtomicBool,
    pub unterbrechungen: AtomicU32,
    pub routenwechsel: AtomicU32,
}

// Fix nach Build 23 („AUSGANG WEG“, Willi 2026-10-25): iOS meldet jede Umschaltung der Kategorie (Aufnahme an und aus)
// als Routenwechsel, cpal daraufhin den Ausgang als ungültig, auch wenn er weiterläuft. Der Wächter fragt hier, ob die
// App gerade selbst umgeschaltet hat, und baut den Ausgang dann nur neu auf, wenn er wirklich steht.
static ANFANG: OnceLock<Instant> = OnceLock::new();
/// Zeitpunkt der letzten eigenen Umschaltung in ms seit `ANFANG`, plus 1 (0 = nie).
static UMGESCHALTET_MS: AtomicU64 = AtomicU64::new(0);

fn jetzt_ms() -> u64 {
    ANFANG.get_or_init(Instant::now).elapsed().as_millis() as u64 + 1
}

/// Vor jeder eigenen Umschaltung der Kategorie aufrufen (die Meldung kommt danach, aus einem anderen Faden). Der Mac
/// hat keine Sitzung und schaltet nie um.
#[cfg(target_os = "ios")]
fn umgeschaltet() {
    UMGESCHALTET_MS.store(jetzt_ms(), Ordering::Release);
}

/// Millisekunden seit der letzten eigenen Umschaltung; `None` = die App hat nie umgeschaltet.
pub fn umgeschaltet_vor_ms() -> Option<u64> {
    let t = UMGESCHALTET_MS.load(Ordering::Acquire);
    (t > 0).then(|| jetzt_ms().saturating_sub(t))
}

#[cfg(target_os = "ios")]
mod ios {
    use std::ptr::NonNull;
    use std::sync::Arc;
    use std::sync::atomic::Ordering;

    use objc2_avf_audio::{
        AVAudioSession, AVAudioSessionCategoryPlayback, AVAudioSessionInterruptionNotification,
        AVAudioSessionRouteChangeNotification,
    };
    use objc2_foundation::{NSNotification, NSNotificationCenter};

    use super::Meldungen;

    /// Kategorie „Wiedergabe“, 48 kHz und 128 Frames anfordern, dann aktivieren. Fehler sind nicht tödlich: dann
    /// gilt die Systemvorgabe. (Aus dem Latenz-Spike übernommen; Puffer und Rate vor der Aktivierung, Backlog T1.)
    pub fn einrichten() {
        // SAFETY: sharedInstance liefert das globale Session-Objekt; die Setter sind threadsicher laut Apple.
        unsafe {
            let session = AVAudioSession::sharedInstance();
            if let Some(category) = AVAudioSessionCategoryPlayback
                && let Err(e) = session.setCategory_error(category)
            {
                eprintln!("Audio-Kategorie nicht gesetzt: {e:?}");
            }
            let _ = session.setPreferredSampleRate_error(48_000.0);
            let _ = session.setPreferredIOBufferDuration_error(128.0 / 48_000.0);
        }
        aktivieren();
    }

    /// SETUP → AUDIO-PUFFER (Lauf 7, T16): Wunsch an die Sitzung; was iOS daraus macht, zeigt `puffer()`.
    pub fn puffer_wuenschen(frames: u32) {
        // SAFETY: wie oben.
        unsafe {
            let _ = AVAudioSession::sharedInstance()
                .setPreferredIOBufferDuration_error(frames as f64 / 48_000.0);
        }
    }

    /// Sitzung (wieder) aktivieren. `false`, wenn das System ablehnt (z. B. während eines Anrufs).
    pub fn aktivieren() -> bool {
        // SAFETY: wie oben.
        unsafe {
            AVAudioSession::sharedInstance()
                .setActive_error(true)
                .is_ok()
        }
    }

    /// Tatsächliche Puffergröße und Ausgabelatenz der Sitzung in Sekunden.
    pub fn puffer() -> (f64, f64) {
        // SAFETY: reine Abfragen am globalen Session-Objekt.
        unsafe {
            let s = AVAudioSession::sharedInstance();
            (s.IOBufferDuration(), s.outputLatency())
        }
    }

    /// Abtastrate der Sitzung (Hz), mit der ein neuer Ausgang gebaut würde.
    pub fn rate() -> Option<f64> {
        // SAFETY: reine Abfrage am globalen Session-Objekt.
        unsafe { Some(AVAudioSession::sharedInstance().sampleRate()) }
    }

    /// Meldet Unterbrechungen und Routenwechsel als Merker.
    pub fn beobachten(m: Arc<Meldungen>) {
        let zentrale = NSNotificationCenter::defaultCenter();
        let melden = |m: Arc<Meldungen>, unterbrechung: bool| {
            block2::RcBlock::new(move |_n: NonNull<NSNotification>| {
                if unterbrechung {
                    m.unterbrechungen.fetch_add(1, Ordering::Relaxed);
                } else {
                    m.routenwechsel.fetch_add(1, Ordering::Relaxed);
                }
                m.pruefen.store(true, Ordering::Release);
            })
        };
        // SAFETY: Die Namen sind die globalen Konstanten von AVFoundation; der Block greift nur auf Atomics zu
        // und ist damit von jedem Faden aus aufrufbar. Die Beobachter leben so lange wie die App.
        unsafe {
            for (name, unterbrechung) in [
                (AVAudioSessionInterruptionNotification, true),
                (AVAudioSessionRouteChangeNotification, false),
            ] {
                if let Some(name) = name {
                    let block = melden(m.clone(), unterbrechung);
                    let marke = zentrale.addObserverForName_object_queue_usingBlock(
                        Some(name),
                        None,
                        None,
                        &block,
                    );
                    std::mem::forget(marke);
                }
            }
        }
    }
}

/// Lauf 15 (B33, Regeln 3, 6, 8): Audio-Sitzung für AUFNEHMEN und zurück.
#[cfg(target_os = "ios")]
mod aufnahme {
    use objc2_avf_audio::{
        AVAudioSession, AVAudioSessionCategoryOptions, AVAudioSessionCategoryPlayAndRecord,
        AVAudioSessionCategoryPlayback, AVAudioSessionModeDefault, AVAudioSessionPortBuiltInMic,
        AVAudioSessionPortBuiltInReceiver, AVAudioSessionPortBuiltInSpeaker,
        AVAudioSessionPortHeadsetMic, AVAudioSessionPortLineIn, AVAudioSessionPortUSBAudio,
        AVAudioSessionRecordPermission,
    };
    use objc2_foundation::NSString;

    /// Darf die App das Mikro benutzen? Beim ersten Mal fragt iOS (Regel 8); die Antwort kommt über `fertig`.
    /// Die Mindestversion ist iOS 16, `AVAudioApplication` gibt es erst ab 17 — darum die (veraltete, weiter gültige)
    /// Abfrage an der Sitzung.
    #[allow(deprecated)]
    pub fn mikro_erlaubt() -> bool {
        // SAFETY: Abfragen und Anfrage am globalen Session-Objekt; der Block greift nur auf einen Sender zu.
        unsafe {
            let s = AVAudioSession::sharedInstance();
            match s.recordPermission() {
                AVAudioSessionRecordPermission::Granted => true,
                AVAudioSessionRecordPermission::Denied => false,
                _ => {
                    let (tx, rx) = std::sync::mpsc::channel();
                    let block = block2::RcBlock::new(move |ja: objc2::runtime::Bool| {
                        let _ = tx.send(ja.as_bool());
                    });
                    s.requestRecordPermission(&block);
                    rx.recv().unwrap_or(false)
                }
            }
        }
    }

    fn gleich(a: &NSString, b: Option<&NSString>) -> bool {
        b.is_some_and(|b| a.isEqualToString(b))
    }

    /// Welches Mikro aufnimmt, fürs Display (Regel 3): KABEL, IPHONE oder AIRPODS (jedes Bluetooth-Mikro).
    fn mikro_name(s: &AVAudioSession) -> &'static str {
        // SAFETY: reine Abfragen der aktuellen Route.
        unsafe {
            let route = s.currentRoute();
            let Some(ein) = route.inputs().firstObject() else {
                return "IPHONE";
            };
            let art = ein.portType();
            if [
                AVAudioSessionPortHeadsetMic,
                AVAudioSessionPortUSBAudio,
                AVAudioSessionPortLineIn,
            ]
            .into_iter()
            .any(|k| gleich(&art, k))
            {
                "WIRED"
            } else if gleich(&art, AVAudioSessionPortBuiltInMic) {
                "IPHONE"
            } else if art.to_string().to_ascii_lowercase().contains("bluetooth") {
                "AIRPODS"
            } else {
                "IPHONE"
            }
        }
    }

    /// Für die Aufnahme: „Wiedergabe und Aufnahme“, Ton aus dem Lautsprecher statt der Hörmuschel
    /// (`defaultToSpeaker`), AirPods spielen in voller Qualität weiter (`allowBluetoothA2DP`); wo sie es können
    /// (iOS 26), nimmt ihr Mikro in voller Bandbreite auf (`bluetoothHighQualityRecording`, nur mit Modus `default`).
    /// Ohne `allowBluetoothHFP`: sonst wäre der Rückfall Telefonqualität (Regel 6 will dann das iPhone-Mikro). Ein
    /// Kabel-Headset geht vor. Gibt das Mikro zurück.
    pub fn an() -> Result<&'static str, String> {
        // SAFETY: Setter und Abfragen am globalen Session-Objekt (threadsicher laut Apple).
        unsafe {
            let s = AVAudioSession::sharedInstance();
            let (Some(kat), Some(modus)) = (
                AVAudioSessionCategoryPlayAndRecord,
                AVAudioSessionModeDefault,
            ) else {
                return Err("Kategorie fehlt".into());
            };
            let grund = AVAudioSessionCategoryOptions::DefaultToSpeaker
                | AVAudioSessionCategoryOptions::AllowBluetoothA2DP;
            super::umgeschaltet();
            // Vor iOS 26 kennt das System die Option nicht und lehnt ab: dann ohne.
            if s.setCategory_mode_options_error(
                kat,
                modus,
                grund | AVAudioSessionCategoryOptions::BluetoothHighQualityRecording,
            )
            .is_err()
            {
                s.setCategory_mode_options_error(kat, modus, grund)
                    .map_err(|e| format!("AUDIO SESSION: {e:?}"))?;
            }
            if let Some(eingaenge) = s.availableInputs() {
                let kabel = eingaenge.iter().find(|p| {
                    let art = p.portType();
                    [
                        AVAudioSessionPortHeadsetMic,
                        AVAudioSessionPortUSBAudio,
                        AVAudioSessionPortLineIn,
                    ]
                    .into_iter()
                    .any(|k| gleich(&art, k))
                });
                if let Some(k) = kabel {
                    let _ = s.setPreferredInput_error(Some(&k));
                }
            }
            s.setActive_error(true)
                .map_err(|e| format!("Audio-Sitzung: {e:?}"))?;
            Ok(mikro_name(&s))
        }
    }

    /// Lauf 16 (B34, Regel 7): Eingangs- und Ausgangslatenz und Puffer der Sitzung in Sekunden, wie iOS sie meldet
    /// (`inputLatency`, `outputLatency`, `IOBufferDuration`) — nach `an`, für die aktuelle Route.
    pub fn latenzen() -> (f64, f64, f64) {
        // SAFETY: reine Abfragen am globalen Session-Objekt.
        unsafe {
            let s = AVAudioSession::sharedInstance();
            (s.inputLatency(), s.outputLatency(), s.IOBufferDuration())
        }
    }

    /// Lauf 16 (Regel 5): Hört man über Kopfhörer (Kabel, AirPods, USB …)? `false`, wenn der Ton aus dem Lautsprecher
    /// oder der Hörmuschel kommt — dann zeigt das Display „OHNE KOPFHÖRER“.
    pub fn kopfhoerer() -> bool {
        // SAFETY: reine Abfragen der aktuellen Route.
        unsafe {
            let route = AVAudioSession::sharedInstance().currentRoute();
            route.outputs().iter().any(|p| {
                let art = p.portType();
                ![
                    AVAudioSessionPortBuiltInSpeaker,
                    AVAudioSessionPortBuiltInReceiver,
                ]
                .into_iter()
                .any(|k| gleich(&art, k))
            })
        }
    }

    /// Zurück auf „Wiedergabe“ (wie `einrichten`), nach jeder Aufnahme und jedem Abbruch.
    pub fn aus() {
        // SAFETY: wie oben.
        unsafe {
            let s = AVAudioSession::sharedInstance();
            super::umgeschaltet();
            let _ = s.setPreferredInput_error(None);
            if let Some(k) = AVAudioSessionCategoryPlayback {
                let _ = s.setCategory_error(k);
            }
            let _ = s.setActive_error(true);
        }
    }
}

#[cfg(target_os = "ios")]
pub use aufnahme::{an as aufnahme_an, aus as aufnahme_aus, kopfhoerer, latenzen, mikro_erlaubt};

/// Auf dem Mac gibt es keine Audio-Sitzung: Latenzen misst der Mikro- bzw. Ausgangs-Strom (cpal); Kopfhörer unbekannt.
#[cfg(not(target_os = "ios"))]
pub fn latenzen() -> (f64, f64, f64) {
    (0.0, 0.0, 0.0)
}
#[cfg(not(target_os = "ios"))]
pub fn kopfhoerer() -> bool {
    true
}

/// Auf dem Mac gibt es keine Audio-Sitzung: das Standard-Mikro nimmt auf.
#[cfg(not(target_os = "ios"))]
pub fn aufnahme_an() -> Result<&'static str, String> {
    Ok("MIC")
}
#[cfg(not(target_os = "ios"))]
pub fn aufnahme_aus() {}
#[cfg(not(target_os = "ios"))]
pub fn mikro_erlaubt() -> bool {
    true
}

#[cfg(target_os = "ios")]
pub use ios::{aktivieren, beobachten, einrichten, puffer, puffer_wuenschen, rate};

/// B75: Meldet, wenn die App in den Hintergrund geht (`true`: gesperrt oder gewechselt) und wenn sie zurückkommt
/// (`false`). iOS ruft auf dem Hauptfaden; der Beobachter lebt so lange wie die App.
#[cfg(target_os = "ios")]
pub fn hintergrund_beobachten(f: impl Fn(bool) + Send + Sync + 'static) {
    use objc2_foundation::{NSNotification, NSNotificationCenter};
    use objc2_ui_kit::{
        UIApplicationDidEnterBackgroundNotification, UIApplicationWillEnterForegroundNotification,
    };
    let f = std::sync::Arc::new(f);
    let zentrale = NSNotificationCenter::defaultCenter();
    // SAFETY: Die Namen sind die globalen Konstanten von UIKit; der Block ruft nur `f` (Send + Sync) auf.
    unsafe {
        for (name, hinten) in [
            (UIApplicationDidEnterBackgroundNotification, true),
            (UIApplicationWillEnterForegroundNotification, false),
        ] {
            let f = f.clone();
            let block =
                block2::RcBlock::new(move |_n: std::ptr::NonNull<NSNotification>| f(hinten));
            let marke =
                zentrale.addObserverForName_object_queue_usingBlock(Some(name), None, None, &block);
            std::mem::forget(marke);
        }
    }
}

/// Bildschirmsperre aussetzen (`an`) bzw. wieder zulassen. Ohne das sperrt das iPhone nach der eingestellten Zeit ohne
/// Berührung, die App wird angehalten und der Beat verstummt — auch mitten in einer Aufnahme (Analyse 2026-11-17). Die
/// Oberfläche hält die Sperre nur aus, solange gespielt oder aufgenommen wird; im Stand gilt die Einstellung des
/// iPhones. UIKit gehört dem Hauptfaden: von dort aufrufen (synchroner Tauri-Befehl), sonst geschieht nichts.
#[cfg(target_os = "ios")]
pub fn wach_bleiben(an: bool) {
    if let Some(mtm) = objc2::MainThreadMarker::new() {
        objc2_ui_kit::UIApplication::sharedApplication(mtm).setIdleTimerDisabled(an);
    }
}
/// Der Mac sperrt den Bildschirm nicht mitten im Spielen.
#[cfg(not(target_os = "ios"))]
pub fn wach_bleiben(_an: bool) {}

/// Auf dem Mac gibt es keine Audio-Sitzung; der Wächter prüft dort nur den Herzschlag.
#[cfg(not(target_os = "ios"))]
pub fn aktivieren() -> bool {
    true
}
#[cfg(not(target_os = "ios"))]
pub fn rate() -> Option<f64> {
    None
}
