//! Eigene Samples der App (Lauf 15, B33): Ordner `samples` der Ablage, je Sample Audiodatei (Motor,
//! `motor::samples`) und Beschreibung `<id>.json` (`Info`). Die Oberfläche liest und ändert die Beschreibungen über die
//! Ablage (`ablage_liste`/`ablage_schreiben` mit Bereich `samples`); hier entstehen neue Samples (IMPORTIEREN,
//! AUFNEHMEN, RESAMPLE) — sofort auf der Platte, bevor die Oberfläche davon erfährt (FEHLER E14).

use std::path::Path;

use serde::Serialize;

/// Beschreibung eines Samples, wie die Oberfläche sie liest (`sampleEinsetzen` in `projekt.ts`).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Info {
    pub id: String,
    pub name: String,
    /// `schlag` oder `melodie` (Regel 11, Vorschlag der App).
    pub art: &'static str,
    /// MIDI-Grundton (bei SCHLAG 60, ohne Wirkung, bis ART auf MELODIE wechselt).
    pub grundton: u8,
    /// Länge in Sekunden.
    pub laenge: f64,
    /// Entstehung in ms seit 1970 (Reihenfolge der Liste: neueste zuerst).
    pub zeit: u64,
}

/// Was IMPORTIEREN zurückgibt: das neue Sample und ob es nach 30 s abgeschnitten wurde (Regel 9).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Import {
    pub info: Info,
    pub abgeschnitten: bool,
}

fn jetzt_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Neue, freie ID `s-<ms zur Basis 36>` (bei Gleichstand mit Zähler).
fn neue_id(ordner: &Path, zeit: u64) -> String {
    let basis = crate::take::radix36(zeit);
    (0..)
        .map(|k| {
            if k == 0 {
                format!("s-{basis}")
            } else {
                format!("s-{basis}-{k}")
            }
        })
        .find(|id| {
            !motor::samples::datei(ordner, id).exists()
                && !ordner.join(format!("{id}.json")).exists()
        })
        .unwrap_or_else(|| format!("s-{basis}")) // unendliche Folge: findet immer eine freie
}

// Nur am iPhone gebraucht (Dateien-Dialog) und im Test.
#[cfg(any(target_os = "ios", test))]
/// Zeichen der Namenseingabe (`ALPH` in `maschine.js`): Großbuchstaben, Umlaute, Ziffern, `-`, Leerzeichen; 12 Stellen.
pub fn name_aus_datei(stamm: &str) -> String {
    let mut n = String::new();
    for c in stamm.chars().flat_map(char::to_uppercase) {
        match c {
            'A'..='Z' | 'Ä' | 'Ö' | 'Ü' | '0'..='9' | '-' => n.push(c),
            'ß' => n.push_str("SS"),
            ' ' | '_' | '.' => n.push(' '),
            _ => {}
        }
    }
    let n: String = n.split_whitespace().collect::<Vec<_>>().join(" ");
    let n: String = n.chars().take(12).collect();
    let n = n.trim_end().to_string();
    if n.is_empty() { "IMPORT".into() } else { n }
}

/// Legt ein Sample an: Audiodatei, Art-Vorschlag (YIN, Regel 11), Beschreibung — beides atomar geschrieben.
pub fn anlegen(ordner: &Path, name: &str, rate: u32, daten: &[f32]) -> Result<Info, String> {
    let zeit = jetzt_ms();
    let id = neue_id(ordner, zeit);
    motor::samples::schreiben(ordner, &id, rate, daten)?;
    let (art, grundton) = match motor::samples::art_vorschlagen(daten, rate) {
        motor::samples::Art::Schlag => ("schlag", 60),
        motor::samples::Art::Melodie(t) => ("melodie", t),
    };
    let info = Info {
        id,
        name: name.chars().take(12).collect(),
        art,
        grundton,
        laenge: (daten.len() / 2) as f64 / rate.max(1) as f64,
        zeit,
    };
    let text = serde_json::to_string(&info).map_err(|e| e.to_string())?;
    crate::ablage::schreiben(ordner, &info.id, &text)?;
    Ok(info)
}

// Nur am iPhone gebraucht (Dateien-Dialog) und im Test.
#[cfg(any(target_os = "ios", test))]
/// IMPORTIEREN aus einer Datei (vom Dateien-Dialog kopiert): dekodieren, nach 30 s abschneiden, anlegen. Der Name
/// kommt aus dem Dateinamen.
pub fn aus_datei(ordner: &Path, pfad: &Path) -> Result<Import, String> {
    let (rate, daten, abgeschnitten) =
        motor::samples::importieren(pfad).map_err(|e| e.to_string())?;
    let stamm = pfad.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    let info = anlegen(ordner, &name_aus_datei(stamm), rate, &daten)?;
    Ok(Import {
        info,
        abgeschnitten,
    })
}

/// Audiodatei eines Samples löschen (fehlt sie, ist nichts zu tun).
pub fn audio_loeschen(ordner: &Path, id: &str) -> Result<(), String> {
    if !motor::samples::id_gueltig(id) {
        return Err(format!("ungültige Sample-ID: {id}"));
    }
    match std::fs::remove_file(motor::samples::datei(ordner, id)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// Dateien-App zum Importieren (Regel 9): WAV, AIFF, MP3, M4A, FLAC, als Kopie. Liefert den Pfad der Kopie oder
/// `None` bei Abbruch über `fertig` (einmal, vom Hauptfaden).
#[cfg(target_os = "ios")]
pub mod dialog {
    use std::cell::RefCell;
    use std::path::PathBuf;
    use std::sync::mpsc::Sender;

    use objc2::rc::Retained;
    use objc2::runtime::ProtocolObject;
    use objc2::{DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send};
    use objc2_foundation::{NSArray, NSObject, NSObjectProtocol, NSString, NSURL};
    use objc2_ui_kit::{
        UIDocumentPickerDelegate, UIDocumentPickerViewController, UIModalPresentationStyle,
        UIViewController,
    };
    use objc2_uniform_type_identifiers::UTType;

    /// UTIs der erlaubten Formate (Apple „System-declared uniform type identifiers“).
    const ARTEN: [&str; 6] = [
        "com.microsoft.waveform-audio",
        "public.aiff-audio",
        "public.aifc-audio",
        "public.mp3",
        "com.apple.m4a-audio",
        "org.xiph.flac",
    ];

    pub struct Ivars {
        fertig: RefCell<Option<Sender<Option<PathBuf>>>>,
    }

    define_class!(
        // SAFETY: NSObject hat keine Anforderungen an Unterklassen; `ImportWahl` lebt nur auf dem Hauptfaden.
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[ivars = Ivars]
        struct ImportWahl;

        unsafe impl NSObjectProtocol for ImportWahl {}

        unsafe impl UIDocumentPickerDelegate for ImportWahl {
            #[unsafe(method(documentPicker:didPickDocumentsAtURLs:))]
            fn gewaehlt(&self, _c: &UIDocumentPickerViewController, urls: &NSArray<NSURL>) {
                let pfad = urls
                    .firstObject()
                    .and_then(|u| u.path())
                    .map(|p| PathBuf::from(p.to_string()));
                self.melden(pfad);
            }

            #[unsafe(method(documentPickerWasCancelled:))]
            fn abgebrochen(&self, _c: &UIDocumentPickerViewController) {
                self.melden(None);
            }
        }
    );

    impl ImportWahl {
        fn neu(mtm: MainThreadMarker, fertig: Sender<Option<PathBuf>>) -> Retained<Self> {
            let this = Self::alloc(mtm).set_ivars(Ivars {
                fertig: RefCell::new(Some(fertig)),
            });
            // SAFETY: `init` von NSObject auf einem frisch angelegten Objekt.
            unsafe { msg_send![super(this), init] }
        }

        fn melden(&self, pfad: Option<PathBuf>) {
            if let Some(f) = self.ivars().fertig.borrow_mut().take() {
                let _ = f.send(pfad);
            }
            AKTIV.with(|a| a.borrow_mut().take());
        }
    }

    thread_local! {
        /// Der Dialog hält seinen Delegaten nur schwach; hier lebt er, bis gewählt oder abgebrochen ist.
        static AKTIV: RefCell<Option<Retained<ImportWahl>>> = const { RefCell::new(None) };
    }

    /// Zeigt die Dateien-App vom View-Controller der WebView aus (Hauptfaden, Tauri `with_webview`).
    pub fn zeigen(
        fenster: &tauri::WebviewWindow,
        fertig: Sender<Option<PathBuf>>,
    ) -> Result<(), String> {
        fenster
            .with_webview(move |wv| {
                let Some(mtm) = MainThreadMarker::new() else {
                    let _ = fertig.send(None);
                    return;
                };
                // SAFETY: Tauri gibt hier den lebenden UIViewController der WebView heraus (oder null).
                let Some(vc) =
                    (unsafe { (wv.view_controller() as *const UIViewController).as_ref() })
                else {
                    let _ = fertig.send(None);
                    return;
                };
                let arten: Vec<Retained<UTType>> = ARTEN
                    .iter()
                    .filter_map(|a| UTType::typeWithIdentifier(&NSString::from_str(a)))
                    .collect();
                let liste = NSArray::from_retained_slice(&arten);
                let wahl = UIDocumentPickerViewController::initForOpeningContentTypes_asCopy(
                    UIDocumentPickerViewController::alloc(mtm),
                    &liste,
                    true,
                );
                wahl.setAllowsMultipleSelection(false);
                wahl.setModalPresentationStyle(UIModalPresentationStyle::FullScreen);
                let delegat = ImportWahl::neu(mtm, fertig);
                wahl.setDelegate(Some(ProtocolObject::from_ref(&*delegat)));
                // Ein älterer, nie beendeter Dialog meldet „abgebrochen“, bevor der neue ihn ersetzt.
                if let Some(alt) = AKTIV.with(|a| a.borrow_mut().replace(delegat))
                    && let Some(f) = alt.ivars().fertig.borrow_mut().take()
                {
                    let _ = f.send(None);
                }
                vc.presentViewController_animated_completion(&wahl, true, None);
            })
            .map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn ordner(t: &str) -> PathBuf {
        let o =
            std::env::temp_dir().join(format!("groovebox-app-samples-{t}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&o);
        o
    }

    fn import(n: &str) -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../engine/tests/daten/import")
            .join(n)
    }

    #[test]
    fn audio_loeschen_nur_im_ordner() {
        let o = ordner("loeschen");
        motor::samples::schreiben(&o, "s-1", 48_000, &[0.0; 4]).unwrap();
        assert!(motor::samples::datei(&o, "s-1").exists());
        audio_loeschen(&o, "s-1").unwrap();
        audio_loeschen(&o, "s-1").unwrap();
        assert!(!motor::samples::datei(&o, "s-1").exists());
        assert!(audio_loeschen(&o, "../x").is_err());
        let _ = std::fs::remove_dir_all(&o);
    }

    #[test]
    fn namen_aus_dateinamen_passen_in_die_namenseingabe() {
        for (stamm, name) in [
            ("piano-stereo-44k", "PIANO-STEREO"),
            ("Gruß_aus Köln", "GRUSS AUS KÖ"),
            ("  ", "IMPORT"),
            ("Ä🎵b", "ÄB"),
            ("loop 01.final", "LOOP 01 FINA"),
        ] {
            assert_eq!(name_aus_datei(stamm), name, "{stamm}");
        }
    }

    #[test]
    #[ignore = "test audio not published, see LICENSING.md"]
    fn import_legt_audio_und_beschreibung_an_der_motor_laedt_es() {
        let o = ordner("import");
        let a = aus_datei(&o, &import("piano-mono-48k.flac")).expect("Import");
        assert!(!a.abgeschnitten);
        assert_eq!(a.info.name, "PIANO-MONO-4");
        assert!((a.info.laenge - 1.2).abs() < 1e-9, "{}", a.info.laenge);
        // Der Flügel A3 ist ein Ton: MELODIE mit Grundton A3 (57).
        assert_eq!((a.info.art, a.info.grundton), ("melodie", 57));
        let text = crate::ablage::lesen(&o, &a.info.id)
            .unwrap()
            .expect("Beschreibung");
        assert!(text.contains("\"art\":\"melodie\""), "{text}");
        let k = motor::samples::laden(&o, &a.info.id, motor::samples::Art::Melodie(57)).unwrap();
        assert_eq!(k.zonen[0].frames(), 57_600);
        assert_eq!(k.zonen[0].rate, 48_000);
        // Zweimal dieselbe Datei: zwei Samples, keins überschreibt das andere.
        let b = aus_datei(&o, &import("piano-mono-48k.flac")).unwrap();
        assert_ne!(a.info.id, b.info.id);
        let lang = aus_datei(&o, &import("lang-32s.mp3")).unwrap();
        assert!(lang.abgeschnitten && (lang.info.laenge - 30.0).abs() < 1e-9);
        assert!(aus_datei(&o, &import("fehlt.wav")).is_err());
        let _ = std::fs::remove_dir_all(&o);
    }
}
