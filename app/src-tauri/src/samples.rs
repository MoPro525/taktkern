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
    /// Gruppe in der Liste (F21, Regel 12): `RECORDINGS` (RECORD, RESAMPLE), `IMPORTS` (einzelne Dateien) oder der Name
    /// des importierten Ordners. Ältere Beschreibungen haben keine; die Oberfläche ordnet sie dann selbst ein.
    pub gruppe: String,
    /// Der längere Name aus dem Dateinamen (bis 48 Stellen; F18: läuft in der Liste durch), wenn er nicht in zwölf passt.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub datei: Option<String>,
}

/// Gruppe der Aufnahmen (RECORD, RESAMPLE) und der einzeln importierten Dateien (F21, Regel 12).
pub const GRUPPE_AUFNAHMEN: &str = "RECORDINGS";
#[cfg(any(target_os = "ios", test))]
pub const GRUPPE_IMPORTE: &str = "IMPORTS";
/// Höchstens so viele Dateien nimmt ein IMPORT (F21), damit eine große Sammlung die App nicht minutenlang beschäftigt.
#[cfg(any(target_os = "ios", test))]
pub const MAX_IMPORT: usize = 200;
/// Länge des langen Namens (F18), wie er in der Liste durchläuft.
#[cfg(any(target_os = "ios", test))]
const LANG: usize = 48;

#[cfg(any(target_os = "ios", test))]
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
    name_mit(stamm, 12)
}

#[cfg(any(target_os = "ios", test))]
/// Derselbe Name mit höchstens `max` Zeichen (F18: der lange Name für die Liste, F21: Name eines Ordners).
fn name_mit(stamm: &str, max: usize) -> String {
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
    let n: String = n.chars().take(max).collect();
    let n = n.trim_end().to_string();
    if n.is_empty() { "IMPORT".into() } else { n }
}

/// Legt eine Aufnahme an (RECORD, RESAMPLE): Gruppe RECORDINGS.
pub fn anlegen(ordner: &Path, name: &str, rate: u32, daten: &[f32]) -> Result<Info, String> {
    anlegen_in(ordner, name, GRUPPE_AUFNAHMEN, None, rate, daten)
}

/// Legt ein Sample an: Audiodatei, Art-Vorschlag (YIN, Regel 11), Beschreibung — beides atomar geschrieben.
fn anlegen_in(
    ordner: &Path,
    name: &str,
    gruppe: &str,
    datei: Option<String>,
    rate: u32,
    daten: &[f32],
) -> Result<Info, String> {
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
        gruppe: gruppe.into(),
        datei,
    };
    let text = serde_json::to_string(&info).map_err(|e| e.to_string())?;
    crate::ablage::schreiben(ordner, &info.id, &text)?;
    Ok(info)
}

// Nur am iPhone gebraucht (Dateien-Dialog) und im Test.
#[cfg(any(target_os = "ios", test))]
/// IMPORTIEREN aus einer Datei: dekodieren, nach 30 s abschneiden, in `gruppe` anlegen. Der Name kommt aus dem
/// Dateinamen (zwölf Stellen; ist er länger, steht er bis 48 Stellen in `datei`).
pub fn aus_datei(ordner: &Path, pfad: &Path, gruppe: &str) -> Result<Import, String> {
    let (rate, daten, abgeschnitten) =
        motor::samples::importieren(pfad).map_err(|e| e.to_string())?;
    let stamm = pfad.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    let (kurz, lang) = (name_aus_datei(stamm), name_mit(stamm, LANG));
    let datei = (lang.chars().count() > kurz.chars().count()).then_some(lang);
    let info = anlegen_in(ordner, &kurz, gruppe, datei, rate, &daten)?;
    Ok(Import {
        info,
        abgeschnitten,
    })
}

/// Was ein IMPORT mit mehreren Dateien oder Ordnern ergibt (F21, Regel 11): die neuen Samples (in der Reihenfolge der
/// Wahl), wie viele nach 30 s abgeschnitten wurden, wie viele sich nicht lesen ließen, ob die Grenze `MAX_IMPORT` griff.
#[derive(Debug, Clone, Serialize, PartialEq, Default)]
pub struct Sammlung {
    pub infos: Vec<Info>,
    pub abgeschnitten: usize,
    pub fehler: usize,
    pub zuviel: bool,
}

/// Endungen, die IMPORT in einem Ordner mitnimmt (dieselben Formate wie im Dateien-Dialog).
#[cfg(any(target_os = "ios", test))]
const ENDUNGEN: [&str; 7] = ["wav", "aif", "aiff", "aifc", "mp3", "m4a", "flac"];

/// Audiodateien in einem Ordner und seinen Unterordnern, nach Pfad sortiert (versteckte Dateien ausgelassen).
#[cfg(any(target_os = "ios", test))]
fn audio_in(wurzel: &Path, aus: &mut Vec<std::path::PathBuf>, tiefe: usize) {
    let Ok(rd) = std::fs::read_dir(wurzel) else {
        return;
    };
    let mut eintraege: Vec<_> = rd.filter_map(|e| e.ok().map(|e| e.path())).collect();
    eintraege.sort();
    for p in eintraege {
        let versteckt = p
            .file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.starts_with('.'));
        if versteckt {
            continue;
        }
        if p.is_dir() {
            // Tiefer als acht Ebenen ist eher ein Verweis im Kreis als eine Sammlung.
            if tiefe < 8 {
                audio_in(&p, aus, tiefe + 1);
            }
        } else if p
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| ENDUNGEN.contains(&e.to_ascii_lowercase().as_str()))
        {
            aus.push(p);
        }
    }
}

/// IMPORT aus der Wahl im Dateien-Dialog (F21, Regeln 11, 12): einzelne Dateien landen in IMPORTS, jeder Ordner (mit
/// Unterordnern) in einer Gruppe mit seinem Namen. Höchstens `MAX_IMPORT` Dateien; was sich nicht lesen lässt, wird
/// gezählt und übersprungen.
#[cfg(any(target_os = "ios", test))]
pub fn importieren(ordner: &Path, wahl: &[std::path::PathBuf]) -> Sammlung {
    let mut auftraege: Vec<(std::path::PathBuf, String)> = Vec::new();
    for p in wahl {
        if p.is_dir() {
            let stamm = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
            let g = name_mit(stamm, LANG);
            let g = if g == "IMPORT" {
                "FOLDER".to_string()
            } else {
                g
            };
            let mut dateien = Vec::new();
            audio_in(p, &mut dateien, 0);
            auftraege.extend(dateien.into_iter().map(|d| (d, g.clone())));
        } else {
            auftraege.push((p.clone(), GRUPPE_IMPORTE.into()));
        }
    }
    let mut s = Sammlung {
        zuviel: auftraege.len() > MAX_IMPORT,
        ..Default::default()
    };
    for (pfad, gruppe) in auftraege.into_iter().take(MAX_IMPORT) {
        match aus_datei(ordner, &pfad, &gruppe) {
            Ok(i) => {
                s.abgeschnitten += usize::from(i.abgeschnitten);
                s.infos.push(i.info);
            }
            Err(_) => s.fehler += 1,
        }
    }
    s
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

/// Dateien-App zum Importieren (Regel 9; F21: mehrere Dateien und Ordner): WAV, AIFF, MP3, M4A, FLAC und Ordner, ohne
/// Kopie (ein Ordner lässt sich nicht kopieren). Liefert die gewählten Orte mit geöffnetem Zugriff oder `None` bei
/// Abbruch über `fertig` (einmal, vom Hauptfaden).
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
    const ARTEN: [&str; 7] = [
        "com.microsoft.waveform-audio",
        "public.aiff-audio",
        "public.aifc-audio",
        "public.mp3",
        "com.apple.m4a-audio",
        "org.xiph.flac",
        // F21: ganze Ordner (Unterordner werden mitgelesen).
        "public.folder",
    ];

    /// Ein gewählter Ort der Dateien-App mit geöffnetem Zugriff (security-scoped); der Zugriff endet, wenn er fällt.
    pub struct Zugriff {
        url: Retained<NSURL>,
        offen: bool,
        pub pfad: PathBuf,
    }
    // SAFETY: NSURL ist unveränderlich und laut Apple („Thread Safety Summary“, Foundation) zwischen Fäden teilbar;
    // `Zugriff` liest nur den Pfad und beendet den Zugriff einmal beim Fallen.
    unsafe impl Send for Zugriff {}
    impl Drop for Zugriff {
        fn drop(&mut self) {
            if self.offen {
                // SAFETY: gehört zu dem `startAccessingSecurityScopedResource`, das `offen` gesetzt hat.
                unsafe { self.url.stopAccessingSecurityScopedResource() };
            }
        }
    }

    pub struct Ivars {
        fertig: RefCell<Option<Sender<Option<Vec<Zugriff>>>>>,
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
                let wahl = urls
                    .iter()
                    .filter_map(|u| {
                        let pfad = PathBuf::from(u.path()?.to_string());
                        // SAFETY: Orte aus dem Dateien-Dialog ohne Kopie brauchen diesen Aufruf vor dem Lesen.
                        let offen = unsafe { u.startAccessingSecurityScopedResource() };
                        Some(Zugriff {
                            url: u,
                            offen,
                            pfad,
                        })
                    })
                    .collect();
                self.melden(Some(wahl));
            }

            #[unsafe(method(documentPickerWasCancelled:))]
            fn abgebrochen(&self, _c: &UIDocumentPickerViewController) {
                self.melden(None);
            }
        }
    );

    impl ImportWahl {
        fn neu(mtm: MainThreadMarker, fertig: Sender<Option<Vec<Zugriff>>>) -> Retained<Self> {
            let this = Self::alloc(mtm).set_ivars(Ivars {
                fertig: RefCell::new(Some(fertig)),
            });
            // SAFETY: `init` von NSObject auf einem frisch angelegten Objekt.
            unsafe { msg_send![super(this), init] }
        }

        fn melden(&self, wahl: Option<Vec<Zugriff>>) {
            if let Some(f) = self.ivars().fertig.borrow_mut().take() {
                let _ = f.send(wahl);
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
        fertig: Sender<Option<Vec<Zugriff>>>,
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
                    false,
                );
                wahl.setAllowsMultipleSelection(true);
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
        let a = aus_datei(&o, &import("piano-mono-48k.flac"), GRUPPE_IMPORTE).expect("Import");
        assert!(!a.abgeschnitten);
        assert_eq!(a.info.name, "PIANO-MONO-4");
        // F18: der lange Name aus dem Dateinamen für die Liste; F21: einzelne Datei = Gruppe IMPORTS.
        assert_eq!(a.info.datei.as_deref(), Some("PIANO-MONO-48K"));
        assert_eq!(a.info.gruppe, "IMPORTS");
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
        let b = aus_datei(&o, &import("piano-mono-48k.flac"), GRUPPE_IMPORTE).unwrap();
        assert_ne!(a.info.id, b.info.id);
        let lang = aus_datei(&o, &import("lang-32s.mp3"), GRUPPE_IMPORTE).unwrap();
        assert!(lang.abgeschnitten && (lang.info.laenge - 30.0).abs() < 1e-9);
        assert!(aus_datei(&o, &import("fehlt.wav"), GRUPPE_IMPORTE).is_err());
        let _ = std::fs::remove_dir_all(&o);
    }

    #[test]
    #[ignore = "test audio not published, see LICENSING.md"]
    fn import_nimmt_mehrere_dateien_und_ordner_mit_unterordnern() {
        // F21 (Regeln 11, 12): ein Ordner mit Unterordner wird eine Gruppe mit seinem Namen, eine einzelne Datei landet in
        // IMPORTS; Fremdes und Verstecktes bleibt draußen, Unlesbares zählt als Fehler.
        let o = ordner("sammlung");
        let quelle = ordner("sammlung-quelle").join("My Kicks");
        std::fs::create_dir_all(quelle.join("tief")).unwrap();
        std::fs::copy(import("piano-mono-48k.flac"), quelle.join("a.flac")).unwrap();
        std::fs::copy(import("piano-mono-48k.flac"), quelle.join("tief/b.FLAC")).unwrap();
        std::fs::write(quelle.join("liesmich.txt"), b"x").unwrap();
        std::fs::copy(
            import("piano-mono-48k.flac"),
            quelle.join(".versteckt.flac"),
        )
        .unwrap();
        std::fs::write(quelle.join("kaputt.wav"), b"kein wav").unwrap();
        let s = importieren(&o, &[quelle.clone(), import("piano-mono-48k.flac")]);
        assert_eq!(s.infos.len(), 3, "{s:?}");
        assert_eq!(s.fehler, 1);
        assert!(!s.zuviel);
        let gruppen: Vec<&str> = s.infos.iter().map(|i| i.gruppe.as_str()).collect();
        assert_eq!(gruppen, ["MY KICKS", "MY KICKS", "IMPORTS"]);
        assert_eq!(s.infos[0].name, "A");
        assert_eq!(s.infos[1].name, "B");
        let _ = std::fs::remove_dir_all(&o);
        let _ = std::fs::remove_dir_all(quelle.parent().unwrap());
    }
}
