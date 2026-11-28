//! Export WAV und Stems (Lauf 7, G6): rechnet mit einem eigenen Motor auf einem Hintergrund-Faden (nie im
//! Audio-Thread; der laufende Motor spielt weiter), legt die Dateien in den Dokumente-Ordner der App — am iPhone in
//! der Dateien-App unter „Auf meinem iPhone › Groovebox“ (`UIFileSharingEnabled` in `Info.ios.plist`). Lauf 12 (B41):
//! Danach wählt man im Display IN DATEIEN SICHERN (Ordnerwahl der Dateien-App, bildschirmfüllend) oder TEILEN (Blatt
//! von unten); kein Fenster öffnet sich mehr von selbst.

use std::io::{BufWriter, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use motor::bibliothek::Klang;
use motor::export::{self, RATE};
use motor::motor::{Befehl, neu};

/// Dateiname ohne Zeichen, die in Pfaden stören; leer → „Groovebox“.
pub fn sauber(name: &str) -> String {
    let n: String = name
        .chars()
        .map(|c| {
            if matches!(c, '/' | '\\' | ':' | '\0') {
                '-'
            } else {
                c
            }
        })
        .collect();
    let n = n.trim().trim_start_matches('.').to_string();
    if n.is_empty() { "Groovebox".into() } else { n }
}

/// Freier Pfad: `name.wav`, sonst `name 2.wav`, `name 3.wav` … — ein Export überschreibt nie einen älteren.
pub fn frei(ordner: &Path, name: &str, endung: &str) -> PathBuf {
    let erst = ordner.join(format!("{name}{endung}"));
    if !erst.exists() {
        return erst;
    }
    (2..)
        .map(|k| ordner.join(format!("{name} {k}{endung}")))
        .find(|p| !p.exists())
        .unwrap_or(erst) // unendliche Folge: findet immer einen freien Namen
}

/// Rechnet und schreibt Stück für Stück in die Datei (Prüfbefund 5: nichts liegt ganz im Speicher); der Kopf bekommt
/// am Ende die Länge. `angaben` = Titel und Interpret (`export::wav_angaben`, B60).
fn schreiben(
    pfad: &Path,
    st: &mut motor::motor::Steuerung,
    m: &mut motor::motor::Motor,
    angaben: &[u8],
) -> Result<(), String> {
    let datei = std::fs::File::create(pfad).map_err(|e| format!("{}: {e}", pfad.display()))?;
    let mut w = BufWriter::new(datei);
    w.write_all(&export::wav24_kopf(0, RATE, angaben))
        .map_err(|e| e.to_string())?;
    let mut fehler: Option<String> = None;
    let mut puffer = Vec::with_capacity(4096 * 6);
    let frames = export::rendern_in(st, m, &mut |x| {
        if fehler.is_some() {
            return;
        }
        puffer.clear();
        export::pcm24(x, &mut puffer);
        if let Err(e) = w.write_all(&puffer) {
            fehler = Some(e.to_string());
        }
    });
    if let Some(e) = fehler {
        return Err(e);
    }
    w.seek(SeekFrom::Start(0)).map_err(|e| e.to_string())?;
    w.write_all(&export::wav24_kopf(frames, RATE, angaben))
        .map_err(|e| e.to_string())?;
    w.flush().map_err(|e| e.to_string())
}

/// Was exportiert wird.
#[derive(Debug, Clone, Copy, PartialEq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Art {
    Wav,
    Stems,
}

/// Klang je Spur.
pub type SpurKlaenge = [Option<Arc<Klang>>; 16];
/// Teile-Umbau (T1): Klang je Teil und Spur (wie `Zustand::spur_klang` der App).
pub type TeilKlaenge = [SpurKlaenge; 16];

/// Derselbe Klang je Spur in allen Teilen (Stände vor dem Teile-Umbau).
#[cfg(test)]
pub fn alle_teile(k: SpurKlaenge) -> TeilKlaenge {
    std::array::from_fn(|_| k.clone())
}
/// Lauf 16 (B34): aktiver Take je Teil und Vocals-Spur (wie `Zustand::take_klang` der App).
pub type Takes = [SpurKlaenge; 16];

/// Ein eigener Motor mit dem ganzen Stand (Export und RESAMPLE, eine Stelle): Befehle, volle Bezugslautstärke, Klänge
/// je Teil und Spur (T1) und, seit Lauf 16, die aktiven Takes der Vocals-Spuren (Regel 16: im Export wie jede Spur); mit
/// `stem` nur diese Spur.
fn motor_mit_stand(
    befehle: &[Befehl],
    klaenge: &TeilKlaenge,
    takes: &Takes,
    stem: Option<usize>,
) -> (motor::motor::Steuerung, motor::motor::Motor) {
    let (mut st, mut m) = neu(RATE);
    let mut b: Vec<Befehl> = Vec::with_capacity(befehle.len() + 16);
    b.extend(befehle.iter().cloned());
    // Export mit voller Bezugslautstärke: Der Master-Regler ist die Abhörlautstärke des Geräts (Prüfbefund 4;
    // Vorbilder DAW-Export und Elektron-USB-Ausgang: unabhängig vom Lautstärkeregler).
    b.push(Befehl::Master(1.0));
    // Klänge nach `Leeren` (das am Anfang der Liste steht).
    for (teil, t) in klaenge.iter().enumerate() {
        b.extend(t.iter().enumerate().map(|(spur, k)| Befehl::Klang {
            teil: Some(teil as u8), // höchstens 16 Teile
            spur,
            klang: k.clone(),
        }));
    }
    for (teil, t) in takes.iter().enumerate() {
        for (spur, k) in t.iter().enumerate() {
            if k.is_some() {
                b.push(Befehl::Take {
                    teil,
                    spur,
                    klang: k.clone(),
                });
            }
        }
    }
    export::befehle_geben(&mut st, &mut m, b);
    if let Some(s) = stem {
        m.als_stem(s);
    }
    (st, m)
}

/// RESAMPLE (Lauf 15, B33, Regel 10): ein Durchlauf von Teil `teil` über den Export-Weg (gleicher Motor-Aufbau, gleiche
/// Länge, Ausklang, ohne Bediengeräusche), Stereo 48 kHz. `Err("SILENT")`, wenn nichts zu hören ist.
pub fn resample(
    befehle: Vec<Befehl>,
    klaenge: TeilKlaenge,
    takes: &Takes,
    teil: usize,
) -> Result<Vec<f32>, String> {
    let (mut st, mut m) = motor_mit_stand(&befehle, &klaenge, takes, None);
    let mut daten = Vec::new();
    export::rendern_teil_in(&mut st, &mut m, teil, &mut |x| daten.extend_from_slice(x));
    if daten.iter().all(|x| x.abs() < 0.5 / 8_388_608.0) {
        return Err("SILENT".into());
    }
    Ok(daten)
}

/// Projektname (Dateiname und Titel in der Datei) und Interpret des Projekts (B60, P2).
pub struct Angaben<'a> {
    pub name: &'a str,
    pub interpret: &'a str,
}

/// Rechnet und schreibt. `befehle` = ganzer Stand (wie beim Neuaufbau des Audio-Stroms), `klaenge` = Klang je Teil und
/// Spur. Titel in der Datei ist der Projektname (Stems: „Name · 01 KICK“), dazu der Interpret des Projekts (B60, P2).
/// Gibt die geschriebenen Dateien zurück.
pub fn exportieren(
    befehle: Vec<Befehl>,
    klaenge: TeilKlaenge,
    takes: &Takes,
    art: Art,
    angaben: &Angaben,
    spurnamen: &[String],
    ordner: &Path,
) -> Result<Vec<PathBuf>, String> {
    let Angaben { name, interpret } = *angaben;
    std::fs::create_dir_all(ordner).map_err(|e| format!("Ordner {}: {e}", ordner.display()))?;
    let stand = |stem: Option<usize>| motor_mit_stand(&befehle, &klaenge, takes, stem);
    let titel = name.trim();
    let name = sauber(name);
    match art {
        Art::Wav => {
            let (mut st, mut m) = stand(None);
            let pfad = frei(ordner, &name, ".wav");
            schreiben(
                &pfad,
                &mut st,
                &mut m,
                &export::wav_angaben(titel, interpret),
            )?;
            Ok(vec![pfad])
        }
        Art::Stems => {
            let (_, m) = stand(None);
            let spuren = export::hoerbare_spuren(&m.seq);
            drop(m);
            // Prüfbefund 15: ohne hörbare Spur kein leerer Ordner und kein leeres Teilen-Menü.
            if spuren.is_empty() {
                return Err("NO TRACK".into());
            }
            let unter = frei(ordner, &format!("{name} Stems"), "");
            std::fs::create_dir_all(&unter).map_err(|e| e.to_string())?;
            let mut pfade = Vec::with_capacity(spuren.len());
            for spur in spuren {
                let (mut st, mut m) = stand(Some(spur));
                let spurname = spurnamen.get(spur).map(String::as_str).unwrap_or("");
                let stem = format!("{:02} {spurname}", spur + 1);
                let datei = sauber(&stem);
                let pfad = frei(&unter, &datei, ".wav");
                let angaben = export::wav_angaben(&format!("{titel} · {}", stem.trim()), interpret);
                schreiben(&pfad, &mut st, &mut m, &angaben)?;
                pfade.push(pfad);
            }
            Ok(pfade)
        }
    }
}

/// Wohin die Dateien nach dem Export gehen (Lauf 12, B41).
#[derive(Debug, Clone, Copy, PartialEq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Weg {
    /// Ordnerwahl der Dateien-App (`UIDocumentPickerViewController` zum Exportieren, als Kopie), bildschirmfüllend.
    Dateien,
    /// Teilen-Menü (`UIActivityViewController`) als Blatt von unten.
    Teilen,
}

/// Zeigt die Dateien-Ordnerwahl bzw. das Teilen-Menü vom View-Controller der WebView aus. Läuft auf dem Hauptfaden
/// (Tauri `with_webview`).
///
/// Befund B41: Bis Build 14 hing das Teilen-Menü auch auf dem iPhone mit der ganzen WebView als Popover-Anker (ohne
/// Rechteck) — seit iOS 26 wächst ein verankertes Menü aus seinem Anker und erschien als Minifenster in der Ecke. Ein
/// Anker gehört nur aufs iPad (dort ist er Pflicht): die Mitte des unteren Rands.
#[cfg(target_os = "ios")]
pub fn zeigen(fenster: &tauri::WebviewWindow, pfade: Vec<PathBuf>, weg: Weg) -> Result<(), String> {
    fenster
        .with_webview(move |wv| {
            use objc2::MainThreadMarker;
            use objc2::MainThreadOnly;
            use objc2::rc::Retained;
            use objc2::runtime::AnyObject;
            use objc2_core_foundation::{CGPoint, CGRect, CGSize};
            use objc2_foundation::{NSArray, NSString, NSURL};
            use objc2_ui_kit::{
                UIActivityViewController, UIDevice, UIDocumentPickerViewController,
                UIModalPresentationStyle, UIUserInterfaceIdiom, UIViewController,
            };

            let Some(mtm) = MainThreadMarker::new() else {
                return;
            };
            // SAFETY: Tauri gibt hier den lebenden UIViewController der WebView heraus (oder null).
            let Some(vc) = (unsafe { (wv.view_controller() as *const UIViewController).as_ref() })
            else {
                return;
            };
            let urls: Vec<Retained<NSURL>> = pfade
                .iter()
                .map(|p| NSURL::fileURLWithPath(&NSString::from_str(&p.to_string_lossy())))
                .collect();
            let blatt: Retained<UIViewController> = match weg {
                Weg::Dateien => {
                    let liste = NSArray::from_retained_slice(&urls);
                    // Als Kopie: die Datei bleibt zusätzlich im Ordner der App (Regel A5).
                    let wahl = UIDocumentPickerViewController::initForExportingURLs_asCopy(
                        UIDocumentPickerViewController::alloc(mtm),
                        &liste,
                        true,
                    );
                    wahl.setModalPresentationStyle(UIModalPresentationStyle::FullScreen);
                    Retained::into_super(wahl)
                }
                Weg::Teilen => {
                    let objekte: Vec<&AnyObject> = urls.iter().map(|u| u.as_ref()).collect();
                    let liste = NSArray::from_slice(&objekte);
                    // SAFETY: Die Elemente sind NSURL-Objekte, wie UIActivityViewController sie als Dateien erwartet.
                    let teilen = unsafe {
                        UIActivityViewController::initWithActivityItems_applicationActivities(
                            UIActivityViewController::alloc(mtm),
                            &liste,
                            None,
                        )
                    };
                    let ipad = UIDevice::currentDevice(mtm).userInterfaceIdiom()
                        == UIUserInterfaceIdiom::Pad;
                    if ipad
                        && let (Some(pop), Some(view)) =
                            (teilen.popoverPresentationController(), vc.view())
                    {
                        let b = view.bounds();
                        pop.setSourceView(Some(&view));
                        pop.setSourceRect(CGRect::new(
                            CGPoint::new(b.size.width / 2.0, b.size.height - 1.0),
                            CGSize::new(1.0, 1.0),
                        ));
                    }
                    Retained::into_super(teilen)
                }
            };
            vc.presentViewController_animated_completion(&blatt, true, None);
        })
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn keine_takes() -> Takes {
        std::array::from_fn(|_| std::array::from_fn(|_| None))
    }

    #[test]
    fn dateinamen_sauber_und_nie_ueberschrieben() {
        assert_eq!(sauber("BEAT/01: A"), "BEAT-01- A");
        assert_eq!(sauber("  "), "Groovebox");
        assert_eq!(sauber("..versteckt"), "versteckt");
        let ordner = std::env::temp_dir().join(format!("groovebox-export-{}", std::process::id()));
        std::fs::create_dir_all(&ordner).expect("Ordner");
        let a = frei(&ordner, "Lied", ".wav");
        std::fs::write(&a, b"x").expect("schreibbar");
        let b = frei(&ordner, "Lied", ".wav");
        assert_eq!(b.file_name().and_then(|n| n.to_str()), Some("Lied 2.wav"));
        std::fs::remove_dir_all(&ordner).ok();
    }

    #[test]
    fn stueckweise_geschriebene_datei_gleich_wav24_und_ohne_spur_kein_ordner() {
        let ordner =
            std::env::temp_dir().join(format!("groovebox-export-b-{}", std::process::id()));
        let leer: TeilKlaenge = std::array::from_fn(|_| std::array::from_fn(|_| None));
        // Ohne Klänge/Noten: STEMS meldet „KEINE SPUR“, legt nichts an.
        let e = exportieren(
            vec![Befehl::Leeren],
            leer.clone(),
            &keine_takes(),
            Art::Stems,
            &Angaben {
                name: "X",
                interpret: "",
            },
            &[],
            &ordner,
        );
        assert_eq!(e, Err("NO TRACK".into()));
        assert!(!ordner.join("X Stems").exists());
        // WAV eines leeren Takts (die Oberfläche schickt die Teil-Länge): Kopf mit der echten Länge, Inhalt still.
        let leerer_takt = vec![
            Befehl::Leeren,
            Befehl::TeilLaenge {
                teil: 0,
                sechzehntel: 16.0,
            },
        ];
        // B60 (P2): Titel = Projektname, Interpret des Projekts im Kopf.
        let p = exportieren(
            leerer_takt,
            leer,
            &keine_takes(),
            Art::Wav,
            &Angaben {
                name: "LIED",
                interpret: "WILLI",
            },
            &[],
            &ordner,
        )
        .expect("schreibbar");
        let d = std::fs::read(&p[0]).expect("lesbar");
        let frames = (16.0 * 48_000.0 * 60.0 / (90.0 * 4.0)) as usize;
        let mut soll = export::wav24_kopf(frames, RATE, &export::wav_angaben("LIED", "WILLI"));
        export::pcm24(&vec![0.0; frames * 2], &mut soll);
        assert_eq!(d, soll);
        std::fs::remove_dir_all(&ordner).ok();
    }

    /// Lauf 16 (B34, Regel 16): Die Vocals-Spur ist in Export und Stems wie jede Spur — jeder Teil mit seinem aktiven
    /// Take; der Export klingt wie die Echtzeit (anderer Block, Motor vorher 62 417 Frames gestoppt, FEHLER 113).
    #[test]
    #[ignore = "test audio not published, see LICENSING.md"]
    fn vocals_in_export_und_stems_und_export_gleich_echtzeit() {
        use motor::sequencer::Step;
        let wurzel = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let bib = motor::bibliothek::Bibliothek::oeffnen(
            &wurzel.join("../../assets/klaenge/instrumente"),
        )
        .expect("Bibliothek");
        let kick = "fischer-tr808-kit/r808-kick".to_string();
        let k = motor::bibliothek::alle_laden(&bib, std::slice::from_ref(&kick)).expect("ladbar");
        let mut klaenge: [Option<Arc<Klang>>; 16] = std::array::from_fn(|_| None);
        klaenge[0] = Some(k[&kick].clone());
        let take = |datei: &str| {
            let a = motor::dekoder::dekodieren(
                &wurzel.join("../../engine/tests/daten/art").join(datei),
                false,
            )
            .expect("Sprache");
            Arc::new(Klang {
                id: format!("take:p:{datei}"),
                zonen: vec![motor::bibliothek::Zone {
                    mono: false,
                    midi: 60,
                    rate: a.rate,
                    daten: a.daten,
                    schleife: None,
                }],
                ausklang: 0.01,
                einstimmig: false,
                perkussiv: true,
                schlag_808: false,
                oberster_ton: None,
                tonspur: None,
            })
        };
        let mut takes = keine_takes();
        takes[0][5] = Some(take("sprache.m4a"));
        takes[1][5] = Some(take("sprache-2.m4a"));
        let mut b = vec![Befehl::Leeren, Befehl::Tempo(120.0), Befehl::TeilAnzahl(2)];
        for teil in 0..2 {
            for i in [0, 4, 8, 12] {
                b.push(Befehl::Step {
                    teil,
                    spur: 0,
                    index: i,
                    step: Some(Step {
                        toene: 60.into(),
                        velo: 100,
                        chance: 100,
                        ..Default::default()
                    }),
                });
            }
            b.push(Befehl::Step {
                teil,
                spur: 5,
                index: 0,
                step: Some(Step {
                    toene: 60.into(),
                    laenge: 0,
                    velo: 127,
                    chance: 100,
                    ..Default::default()
                }),
            });
            b.push(Befehl::Hoerbar {
                teil,
                maske: 0xFFFF,
            });
            b.push(Befehl::TeilLaenge {
                teil,
                sechzehntel: 16.0,
            });
        }
        // Export (beide Teile einmal) gegen Echtzeit mit KETTE.
        let klaenge = alle_teile(klaenge);
        let (mut st, mut m) = motor_mit_stand(&b, &klaenge, &takes, None);
        let datei = motor::export::rendern(&mut st, &mut m);
        let musik = 32 * 6000;
        let (mut st2, mut m2) = motor_mit_stand(&b, &klaenge, &takes, None);
        let mut out = vec![0.0f32; 333 * 2];
        for _ in 0..(62_417 / 333) {
            m2.rendern(&mut out);
        }
        motor::export::befehle_geben(&mut st2, &mut m2, [Befehl::TeilKette(true), Befehl::Start]);
        let mut echt = Vec::new();
        while echt.len() < musik * 2 {
            m2.rendern(&mut out);
            echt.extend_from_slice(&out);
        }
        let erster = (0..musik * 2).find(|&i| datei[i].to_bits() != echt[i].to_bits());
        assert_eq!(erster, None, "Export = Echtzeit mit Vocals");
        // Ohne Takes klingt es anders (sonst bewiese der Vergleich nichts über die Vocals).
        let (mut st3, mut m3) = motor_mit_stand(&b, &klaenge, &keine_takes(), None);
        let ohne = motor::export::rendern(&mut st3, &mut m3);
        assert_ne!(ohne[..musik * 2], datei[..musik * 2]);
        // Teil 2 spielt seinen eigenen Take: dort weicht er vom Export mit Take B = Take A ab.
        let mut gleich = takes.clone();
        gleich[1][5] = takes[0][5].clone();
        let (mut st4, mut m4) = motor_mit_stand(&b, &klaenge, &gleich, None);
        let a_a = motor::export::rendern(&mut st4, &mut m4);
        assert_eq!(
            a_a[..16 * 6000 * 2],
            datei[..16 * 6000 * 2],
            "Teil 1 gleich"
        );
        assert_ne!(
            a_a[16 * 6000 * 2..musik * 2],
            datei[16 * 6000 * 2..musik * 2],
            "Teil 2 mit eigenem Take"
        );
        // Stems: eine Datei je hörbarer Spur, die Vocals-Spur dabei und nicht still.
        let ordner =
            std::env::temp_dir().join(format!("groovebox-export-vocals-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&ordner);
        let mut namen = vec![String::new(); 16];
        namen[0] = "KICK".into();
        namen[5] = "VOCALS".into();
        let pfade = exportieren(
            b.clone(),
            klaenge.clone(),
            &takes,
            Art::Stems,
            &Angaben {
                name: "SONG",
                interpret: "",
            },
            &namen,
            &ordner,
        )
        .expect("Stems");
        let datei_namen: Vec<String> = pfade
            .iter()
            .map(|p| {
                p.file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned()
            })
            .collect();
        assert_eq!(datei_namen, ["01 KICK.wav", "06 VOCALS.wav"]);
        let stem = std::fs::read(&pfade[1]).expect("Stem");
        // B60 (P2): Titel „Projekt · Stem“ (INFO in UTF-8), danach der Datenblock.
        assert!(
            stem.windows(20)
                .any(|w| w == b"INAM\x12\0\0\0SONG \xc2\xb7 06 V")
        );
        let daten = stem.windows(4).position(|w| w == b"data").expect("data") + 8;
        assert!(
            stem[daten..].iter().any(|x| *x != 0),
            "Vocals-Stem nicht still"
        );
        let _ = std::fs::remove_dir_all(&ordner);
    }

    /// Lauf 17 (B46, Regel 13): KORRIGIEREN, HARMONIE und VOCODER klingen im Export wie beim Abspielen — zwei Teile in
    /// KETTE, jeder mit seinem Take; die Spur mit den Tönen des VOCODERs (Reed E-Piano, Spur 10) ist in Teil 2 stumm.
    /// Export = Echtzeit (anderer Block, Motor vorher 62 417 Frames gestoppt); Stems: im Vocals-Stem singt der VOCODER,
    /// obwohl die Spur mit den Tönen dort nicht klingt.
    #[test]
    #[ignore = "test audio not published, see LICENSING.md"]
    fn stimm_effekte_in_export_und_stems_gleich_echtzeit() {
        use motor::sequencer::Step;
        let wurzel = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let bib = motor::bibliothek::Bibliothek::oeffnen(
            &wurzel.join("../../assets/klaenge/instrumente"),
        )
        .expect("Bibliothek");
        let ids = ["fischer-tr808-kit/r808-kick", "tk-reed-epiano"].map(String::from);
        let k = motor::bibliothek::alle_laden(&bib, &ids).expect("ladbar");
        let mut klaenge: [Option<Arc<Klang>>; 16] = std::array::from_fn(|_| None);
        klaenge[0] = Some(k[&ids[0]].clone());
        klaenge[9] = Some(k[&ids[1]].clone());
        let take = |datei: &str| {
            let a = motor::dekoder::dekodieren(
                &wurzel.join("../../engine/tests/daten/art").join(datei),
                false,
            )
            .expect("Take");
            Arc::new(motor::takes::als_klang(
                format!("take:p:{}", datei.replace('.', "-")),
                a.rate,
                a.daten,
            ))
        };
        let mut takes = keine_takes();
        takes[0][5] = Some(take("vokal-gehalten.m4a"));
        takes[1][5] = Some(take("sprache-2.m4a"));
        let preset = |n: &str| {
            motor::effekte::presets()
                .iter()
                .position(|p| p.name == n)
                .map(|i| i as u8)
        };
        let mut b = vec![Befehl::Leeren, Befehl::Tempo(120.0), Befehl::TeilAnzahl(2)];
        for teil in 0..2 {
            for i in [0, 4, 8, 12] {
                b.push(Befehl::Step {
                    teil,
                    spur: 0,
                    index: i,
                    step: Some(Step {
                        toene: 60.into(),
                        velo: 100,
                        chance: 100,
                        ..Default::default()
                    }),
                });
            }
            b.push(Befehl::Step {
                teil,
                spur: 5,
                index: 0,
                step: Some(Step {
                    toene: 60.into(),
                    laenge: 0,
                    velo: 127,
                    chance: 100,
                    ..Default::default()
                }),
            });
            for (i, toene) in [(0usize, [57u8, 60, 64]), (8, [55, 59, 62])] {
                b.push(Befehl::Step {
                    teil,
                    spur: 9,
                    index: i,
                    step: Some(Step {
                        toene: motor::sequencer::Toene::neu(&toene),
                        laenge: 6,
                        velo: 100,
                        chance: 100,
                        ..Default::default()
                    }),
                });
            }
            b.push(Befehl::Hoerbar {
                teil,
                maske: if teil == 0 { 0xFFFF } else { !(1 << 9) },
            });
            b.push(Befehl::TeilLaenge {
                teil,
                sechzehntel: 16.0,
            });
        }
        b.push(Befehl::Kette {
            teil: None,
            spur: 5,
            plaetze: [
                (preset("Tune"), 0.8),
                (preset("Harmony"), 0.6),
                (preset("Vocoder"), 0.7),
            ],
        });
        b.push(Befehl::Stimme {
            teil: None,
            spur: 5,
            werte: motor::stimmfx::StimmWerte {
                tempo: 0.7,
                intervall: 2,
                harm_von: Some(9),
                von: Some(9),
                klang: 0.6,
                mischung: 0.3,
                skala: 0b1010_1011_0101,
                skala7: 0b1010_1011_0101,
            },
        });
        let klaenge = alle_teile(klaenge);
        let (mut st, mut m) = motor_mit_stand(&b, &klaenge, &takes, None);
        let datei = motor::export::rendern(&mut st, &mut m);
        let musik = 32 * 6000;
        let (mut st2, mut m2) = motor_mit_stand(&b, &klaenge, &takes, None);
        let mut out = vec![0.0f32; 333 * 2];
        for _ in 0..(62_417 / 333) {
            m2.rendern(&mut out);
        }
        motor::export::befehle_geben(&mut st2, &mut m2, [Befehl::TeilKette(true), Befehl::Start]);
        let mut echt = Vec::new();
        while echt.len() < musik * 2 {
            m2.rendern(&mut out);
            echt.extend_from_slice(&out);
        }
        let erster = (0..musik * 2).find(|&i| datei[i].to_bits() != echt[i].to_bits());
        assert_eq!(erster, None, "Export = Echtzeit mit Stimm-Effekten");
        // Ohne die Stimm-Effekte klingt es anders (sonst bewiese der Vergleich nichts über sie).
        let ohne: Vec<Befehl> = b
            .iter()
            .filter(|x| {
                !matches!(
                    x,
                    Befehl::Kette {
                        teil: None,
                        spur: 5,
                        ..
                    }
                )
            })
            .cloned()
            .collect();
        let (mut st3, mut m3) = motor_mit_stand(&ohne, &klaenge, &takes, None);
        assert_ne!(
            motor::export::rendern(&mut st3, &mut m3)[..musik * 2],
            datei[..musik * 2]
        );
        // Stems: im Vocals-Stem singt der VOCODER auch in Teil 2, wo die Spur mit den Tönen stumm ist.
        let ordner =
            std::env::temp_dir().join(format!("groovebox-export-stimme-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&ordner);
        let mut namen = vec![String::new(); 16];
        namen[0] = "KICK".into();
        namen[5] = "VOCALS".into();
        namen[9] = "REED E-PIANO".into();
        let pfade = exportieren(
            b.clone(),
            klaenge.clone(),
            &takes,
            Art::Stems,
            &Angaben {
                name: "SONG",
                interpret: "",
            },
            &namen,
            &ordner,
        )
        .expect("Stems");
        let vocals = pfade
            .iter()
            .find(|p| p.to_string_lossy().ends_with("06 VOCALS.wav"))
            .expect("Vocals-Stem");
        let stem = std::fs::read(vocals).expect("Stem");
        let ohne_voc: Vec<Befehl> = b
            .iter()
            .map(|x| match x {
                Befehl::Kette {
                    teil: None,
                    spur: 5,
                    plaetze,
                } => Befehl::Kette {
                    teil: None,
                    spur: 5,
                    plaetze: [plaetze[0], plaetze[1], (None, 1.0)],
                },
                _ => x.clone(),
            })
            .collect();
        let ordner2 = ordner.join("ohne");
        let pfade2 = exportieren(
            ohne_voc,
            klaenge.clone(),
            &takes,
            Art::Stems,
            &Angaben {
                name: "SONG",
                interpret: "",
            },
            &namen,
            &ordner2,
        )
        .expect("Stems");
        let stem2 = std::fs::read(
            pfade2
                .iter()
                .find(|p| p.to_string_lossy().ends_with("06 VOCALS.wav"))
                .expect("Vocals-Stem"),
        )
        .expect("Stem");
        // Teil 2 (zweite Hälfte der Datei, 24 bit): mit VOCODER anders als ohne.
        let mitte = 44 + 16 * 6000 * 2 * 3;
        assert_ne!(
            stem[mitte..mitte + 6000 * 2 * 3 * 8],
            stem2[mitte..mitte + 6000 * 2 * 3 * 8]
        );
        let _ = std::fs::remove_dir_all(&ordner);
    }

    /// Lauf 15 (B33, Regel 10, T5): RESAMPLE von Teil 2 eines Projekts mit zwei Teilen ist bitgleich mit dem WAV-Export
    /// eines Projekts, das nur aus diesem Teil besteht — mit Chance (Zufall je Schritt, FEHLER 113), Hall und Echo im
    /// Ausklang, einem Klang, der über das Teilende klingt. Gegenprobe: Teil 1 ist anders (C1).
    #[test]
    fn resample_eines_teils_bitgleich_mit_dem_export_dieses_teils() {
        use motor::sequencer::Step;
        let bib = motor::bibliothek::Bibliothek::oeffnen(
            &std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("../../assets/klaenge/instrumente"),
        )
        .expect("Bibliothek");
        let ids = [
            "fischer-tr808-kit/r808-kick",
            "fischer-tr808-kit/r808-hat-closed",
            "ms-sh2-acid-bass",
        ]
        .map(String::from);
        let k = motor::bibliothek::alle_laden(&bib, &ids).expect("ladbar");
        let mut klaenge: [Option<Arc<Klang>>; 16] = std::array::from_fn(|_| None);
        for (spur, id) in [(0, &ids[0]), (1, &ids[1]), (8, &ids[2])] {
            klaenge[spur] = Some(k[id].clone());
        }
        let step = |ton: u8, laenge: u8, chance: u8| Step {
            toene: ton.into(),
            laenge,
            velo: 100,
            chance,
            gleiten: 0,
            ratchet: 1,
            mikro: 0,
            bedingung: 0,
            locks: Default::default(),
            art: 0,
            arp_tempo: 0,
            bruchteil: 0,
            ohne_ton: false,
        };
        // Muster des Teils „B“ (2 Takte) bzw. „A“ (1 Takt) für die Teil-Nummer `teil`.
        let muster = |teil: usize, b: bool| -> Vec<Befehl> {
            let mut v = Vec::new();
            for i in if b {
                vec![0, 4, 8, 12, 16, 20, 24, 28]
            } else {
                vec![0, 8]
            } {
                v.push(Befehl::Step {
                    teil,
                    spur: 0,
                    index: i,
                    step: Some(step(60, 0, 100)),
                });
            }
            for i in (0..if b { 32 } else { 16 }).step_by(2) {
                v.push(Befehl::Step {
                    teil,
                    spur: 1,
                    index: i,
                    step: Some(step(60, 0, 50)),
                });
            }
            for (i, ton) in if b {
                vec![(0, 33u8), (6, 36), (28, 31)]
            } else {
                vec![(2, 40u8)]
            } {
                v.push(Befehl::Step {
                    teil,
                    spur: 8,
                    index: i,
                    step: Some(step(ton, 6, 100)),
                });
            }
            v.push(Befehl::SpurLaenge {
                teil,
                spur: 0,
                laenge: if b { 32 } else { 16 },
            });
            v.push(Befehl::SpurLaenge {
                teil,
                spur: 1,
                laenge: if b { 32 } else { 16 },
            });
            v.push(Befehl::SpurLaenge {
                teil,
                spur: 8,
                laenge: if b { 32 } else { 16 },
            });
            v.push(Befehl::Hoerbar {
                teil,
                maske: 0xFFFF,
            });
            v.push(Befehl::TeilLaenge {
                teil,
                sechzehntel: if b { 32.0 } else { 16.0 },
            });
            v
        };
        let kopf = |anzahl: usize| {
            vec![
                Befehl::Leeren,
                Befehl::Seed(4711),
                Befehl::Tempo(112.0),
                Befehl::TeilAnzahl(anzahl),
                Befehl::Klangformung {
                    teil: None,
                    spur: 8,
                    filter: 40.0,
                    decay: 90.0,
                    hall: 50.0,
                },
                Befehl::Echo {
                    teil: None,
                    spur: 1,
                    anteil: 0.4,
                },
            ]
        };
        // Projekt mit zwei Teilen: A, dann B.
        let mut zwei = kopf(2);
        zwei.extend(muster(0, false));
        zwei.extend(muster(1, true));
        // Projekt nur aus B.
        let mut nur_b = kopf(1);
        nur_b.extend(muster(0, true));
        let ordner =
            std::env::temp_dir().join(format!("groovebox-resample-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&ordner);
        let klaenge = alle_teile(klaenge);
        let export = exportieren(
            nur_b,
            klaenge.clone(),
            &keine_takes(),
            Art::Wav,
            // ohne Titel und Interpret keine Angaben im Kopf: Byte für Byte wie das Sample
            &Angaben {
                name: "",
                interpret: "",
            },
            &[],
            &ordner,
        )
        .expect("Export");
        let export = std::fs::read(&export[0]).expect("Datei");
        let daten = resample(zwei.clone(), klaenge.clone(), &keine_takes(), 1).expect("RESAMPLE");
        let info = crate::samples::anlegen(&ordner.join("samples"), "RESAMPLE 01", RATE, &daten)
            .expect("angelegt");
        let sample = std::fs::read(motor::samples::datei(&ordner.join("samples"), &info.id))
            .expect("Sample");
        assert!(export.len() > 44 + 6 * RATE as usize, "{}", export.len());
        assert!(
            sample == export,
            "RESAMPLE {} Byte, Export {} Byte",
            sample.len(),
            export.len()
        );
        // Gegenprobe: Teil 1 ist ein anderer Teil (kürzer, anders).
        let a = resample(zwei, klaenge.clone(), &keine_takes(), 0).expect("Teil 1");
        assert_ne!(motor::export::wav24(&a, RATE), export);
        // Nichts zu hören → STILL, kein Sample.
        let leer: TeilKlaenge = std::array::from_fn(|_| std::array::from_fn(|_| None));
        assert_eq!(
            resample(kopf(1), leer, &keine_takes(), 0),
            Err("SILENT".into())
        );
        let _ = std::fs::remove_dir_all(&ordner);
    }
}
