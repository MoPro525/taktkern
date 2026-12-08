use super::*;

/// Lauf 16 (Regel 15): Projekt löschen → seine Takes weg, die anderer Projekte bleiben; Samples löschen wie bisher.
#[test]
fn projekt_loeschen_nimmt_seine_takes_mit() {
    let basis = std::env::temp_dir().join(format!("groovebox-loeschen-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&basis);
    let takes = basis.join("takes");
    motor::takes::schreiben(&takes, "p-a", "t-1", 48_000, &[0.1; 96]).expect("Take");
    motor::takes::schreiben(&takes, "p-b", "t-1", 48_000, &[0.1; 96]).expect("Take");
    ablage::schreiben(&basis.join("projekte"), "p-a", "{}").expect("Projekt");
    loeschen_in(&basis, "projekte", "p-a").expect("gelöscht");
    assert!(!takes.join("p-a").exists(), "Takes des Projekts weg");
    assert!(
        takes.join("p-b").join("t-1.wav").exists(),
        "anderes Projekt bleibt"
    );
    assert_eq!(ablage::lesen(&basis.join("projekte"), "p-a"), Ok(None));
    // Ein Projekt ohne Takes löschen ist kein Fehler.
    loeschen_in(&basis, "projekte", "p-c").expect("ohne Takes");
    // Scheitern nur die Takes (hier: an ihrer Stelle liegt eine Datei statt eines Ordners), ist das Projekt trotzdem weg.
    ablage::schreiben(&basis.join("projekte"), "p-d", "{}").expect("Projekt");
    std::fs::write(takes.join("p-d"), b"kein Ordner").expect("Datei");
    loeschen_in(&basis, "projekte", "p-d").expect("Projekt gelöscht, Takes gemeldet");
    assert_eq!(ablage::lesen(&basis.join("projekte"), "p-d"), Ok(None));
    assert!(takes.join("p-d").exists(), "der Rest bleibt liegen");
    // Ein ungültiger Name löscht nichts, auch keine Takes.
    assert!(loeschen_in(&basis, "projekte", "../p-b").is_err());
    assert!(takes.join("p-b").join("t-1.wav").exists());
    let _ = std::fs::remove_dir_all(&basis);
}

/// Lauf 16 (Risiko-Gate 029): Ein Projekt, das Build 19 gespeichert hat (`testdaten/projekt-build19.json`), klingt im
/// WAV-Export Byte für Byte wie in Build 19. `build19-stand.json` = Befehle und Klänge, die Build 19 aus dieser Datei an
/// den Motor gab; Länge und Prüfsumme (FNV-1a) des Exports entstanden am Tag `v0.1.16-deploy` (Worktree). Bitgleich nur
/// auf der Plattform, auf der die Referenz entstand (FEHLER H3). Prüfsumme neu seit `bc8af50` (NOTE › OKTAVE rückt
/// Drum-Schläge, die Datei trägt sie seitdem eine Oktave höher); der Motor blieb dabei unverändert.
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
#[test]
fn bestand_build19_export_bitgleich() {
    #[derive(Deserialize)]
    struct Stand {
        befehle: Vec<JsBefehl>,
        klaenge: Vec<KlangWahl>,
    }
    let wurzel = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let text = std::fs::read_to_string(wurzel.join("../src/logik/testdaten/build19-stand.json"))
        .expect("lesbar");
    let stand: Stand = serde_json::from_str(&text).expect("Stand");
    let bib =
        motor::bibliothek::Bibliothek::oeffnen(&wurzel.join("../../assets/klaenge/instrumente"))
            .expect("Bibliothek");
    let ids: Vec<String> = stand
        .klaenge
        .iter()
        .filter_map(|k| k.kennung.clone())
        .collect();
    let k = motor::bibliothek::alle_laden(&bib, &ids).expect("ladbar");
    let mut klaenge: [Option<Arc<Klang>>; 16] = std::array::from_fn(|_| None);
    for w in &stand.klaenge {
        if let Some(id) = &w.kennung {
            klaenge[w.spur] = Some(k[id].clone());
        }
    }
    let ordner = std::env::temp_dir().join(format!("groovebox-bestand-{}", std::process::id()));
    let klaenge = export::alle_teile(klaenge);
    let pfade = export::exportieren(
        stand.befehle.into_iter().map(Into::into).collect(),
        klaenge,
        &std::array::from_fn(|_| std::array::from_fn(|_| None)),
        export::Art::Wav,
        // ohne Titel und Interpret keine Angaben im Kopf (B60): die Datei bleibt Byte für Byte die alte
        &export::Angaben {
            name: "",
            interpret: "",
        },
        &[],
        &ordner,
    )
    .expect("Export");
    let d = std::fs::read(&pfade[0]).expect("WAV");
    std::fs::remove_dir_all(&ordner).ok();
    let fnv = d.iter().fold(0xcbf2_9ce4_8422_2325u64, |h, b| {
        (h ^ *b as u64).wrapping_mul(0x0100_0000_01b3)
    });
    eprintln!("bestand build19: {} Byte, fnv {fnv:#018x}", d.len());
    // Runde 27: Prüfsumme neu, die Wurlitzer-Spur spielt das selbst synthetisierte Reed E-Piano; der Motor blieb unverändert.
    // D1 (Effekt-Prüfung, Willi 2026-11-30): SWING verschiebt jedes zweite Sechzehntel statt den Achtel-Offbeat, auch in
    // alten Projekten — Prüfsumme mit Absicht neu.
    assert_eq!((d.len(), fnv), (12_773_318, 0x86bb_178b_d695_0b31));
}

/// Lauf 17 (Risiko-Gate): ein Projekt aus Build 20 mit Vocals-Spur (Takes in zwei Teilen, VORNE + HALL, KETTE) — Befehle
/// und Klänge hat der Build-20-Code geschrieben (`build20-stand.json`, Tag `v0.1.17-deploy`), die Takes sind die
/// Sprachaufnahmen aus `engine/tests/daten/art`. Derselbe Code rechnete den WAV-Export: 12 011 288 Byte, FNV-1a
/// `0x6618003652d03db8` (die Vocals-Spur ist hörbar — die Demo hat Spur 6 stumm; eine erste Referenz mit stummer Spur
/// bewies nichts, die Gegenprobe fand es). Der aktuelle Stand (Takes mit Tonspur, Stimm-Effekte vorhanden, aber nicht auf der Spur) muss
/// Byte für Byte gleich exportieren. Nur macOS/aarch64 wie die Klangreferenzen (FEHLER H3).
#[test]
#[ignore = "test audio not published, see LICENSING.md"]
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
fn bestand_build20_vocals_export_bitgleich() {
    #[derive(Deserialize)]
    struct Wahl {
        teil: usize,
        spur: usize,
        kennung: Option<String>,
    }
    #[derive(Deserialize)]
    struct Stand {
        befehle: Vec<JsBefehl>,
        klaenge: Vec<KlangWahl>,
        takes: Vec<Wahl>,
    }
    let wurzel = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let text = std::fs::read_to_string(wurzel.join("../src/logik/testdaten/build20-stand.json"))
        .expect("lesbar");
    let stand: Stand = serde_json::from_str(&text).expect("Stand");
    let bib =
        motor::bibliothek::Bibliothek::oeffnen(&wurzel.join("../../assets/klaenge/instrumente"))
            .expect("Bibliothek");
    let ids: Vec<String> = stand
        .klaenge
        .iter()
        .filter_map(|k| k.kennung.clone())
        .collect();
    let k = motor::bibliothek::alle_laden(&bib, &ids).expect("ladbar");
    let mut klaenge: [Option<Arc<Klang>>; 16] = std::array::from_fn(|_| None);
    for w in &stand.klaenge {
        if let Some(id) = &w.kennung {
            klaenge[w.spur] = Some(k[id].clone());
        }
    }
    let mut takes: export::Takes = std::array::from_fn(|_| std::array::from_fn(|_| None));
    for w in &stand.takes {
        let Some(kennung) = &w.kennung else { continue };
        let datei = if kennung.ends_with("t-a") {
            "sprache.m4a"
        } else {
            "vokal-gehalten.m4a"
        };
        let a = motor::dekoder::dekodieren(
            &wurzel.join("../../engine/tests/daten/art").join(datei),
            false,
        )
        .expect("Take");
        takes[w.teil][w.spur] = Some(Arc::new(motor::takes::als_klang(
            kennung.clone(),
            a.rate,
            a.daten,
        )));
    }
    assert!(takes[0][5].is_some() && takes[1][5].is_some());
    let ordner = std::env::temp_dir().join(format!("groovebox-bestand20-{}", std::process::id()));
    let klaenge = export::alle_teile(klaenge);
    let pfade = export::exportieren(
        stand.befehle.into_iter().map(Into::into).collect(),
        klaenge,
        &takes,
        export::Art::Wav,
        // ohne Titel und Interpret keine Angaben im Kopf (B60): die Datei bleibt Byte für Byte die alte
        &export::Angaben {
            name: "",
            interpret: "",
        },
        &[],
        &ordner,
    )
    .expect("Export");
    let d = std::fs::read(&pfade[0]).expect("WAV");
    std::fs::remove_dir_all(&ordner).ok();
    let fnv = d.iter().fold(0xcbf2_9ce4_8422_2325u64, |h, b| {
        (h ^ *b as u64).wrapping_mul(0x0100_0000_01b3)
    });
    eprintln!("bestand build20: {} Byte, fnv {fnv:#018x}", d.len());
    // Runde 27: Prüfsumme neu, die Wurlitzer-Spur spielt das selbst synthetisierte Reed E-Piano; der Motor blieb unverändert.
    // B6 (Effekt-Prüfung, Willi 2026-11-30): Raum 6 dB lauter, auch in alten Projekten — Prüfsumme mit Absicht neu.
    // D1 (Effekt-Prüfung, Willi 2026-11-30): SWING verschiebt jedes zweite Sechzehntel statt den Achtel-Offbeat, auch in
    // alten Projekten — Prüfsumme mit Absicht neu.
    assert_eq!((d.len(), fnv), (12_011_288, 0x133f_1936_760e_f607));
}

/// Fixes nach Build 21 (Risiko-Gate): ein Projekt aus Build 21 mit Vocals-Spur und Stimm-Effekten (HALL 60 %,
/// KORRIGIEREN 70 %, HARMONIE QUINTE 50 %; Takes in zwei Teilen) — Befehle und Klänge hat der Build-21-Code geschrieben
/// (`build21-stand.json`, Tag `v0.1.18-deploy`), derselbe Code rechnete den Export: 12 011 288 Byte, FNV-1a
/// `0xebd13186879012fe`. Mit den eigenen Take-Stimmen (F1) blieb er Byte für Byte gleich. Fixes nach Build 30 (B68,
/// K1/K2, H1–H3) ändern mit Absicht, wie KORRIGIEREN und HARMONIE klingen (Korrektur auf allem Stimmhaften, zweite
/// Stimme in Stereo); seither gilt FNV-1a `0x5d53e9ca040426ca` — Projekte ohne diese beiden bleiben bitgleich
/// (`bestand_build20_…`).
#[test]
#[ignore = "test audio not published, see LICENSING.md"]
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
fn bestand_build21_stimm_fx_export_bitgleich() {
    #[derive(Deserialize)]
    struct Wahl {
        teil: usize,
        spur: usize,
        kennung: Option<String>,
    }
    #[derive(Deserialize)]
    struct Stand {
        befehle: Vec<JsBefehl>,
        klaenge: Vec<KlangWahl>,
        takes: Vec<Wahl>,
    }
    let wurzel = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let text = std::fs::read_to_string(wurzel.join("../src/logik/testdaten/build21-stand.json"))
        .expect("lesbar");
    let stand: Stand = serde_json::from_str(&text).expect("Stand");
    let bib =
        motor::bibliothek::Bibliothek::oeffnen(&wurzel.join("../../assets/klaenge/instrumente"))
            .expect("Bibliothek");
    let ids: Vec<String> = stand
        .klaenge
        .iter()
        .filter_map(|k| k.kennung.clone())
        .collect();
    let k = motor::bibliothek::alle_laden(&bib, &ids).expect("ladbar");
    let mut klaenge: [Option<Arc<Klang>>; 16] = std::array::from_fn(|_| None);
    for w in &stand.klaenge {
        if let Some(id) = &w.kennung {
            klaenge[w.spur] = Some(k[id].clone());
        }
    }
    let mut takes: export::Takes = std::array::from_fn(|_| std::array::from_fn(|_| None));
    for w in &stand.takes {
        let Some(kennung) = &w.kennung else { continue };
        let datei = if kennung.ends_with("t-a") {
            "sprache.m4a"
        } else {
            "vokal-gehalten.m4a"
        };
        let a = motor::dekoder::dekodieren(
            &wurzel.join("../../engine/tests/daten/art").join(datei),
            false,
        )
        .expect("Take");
        takes[w.teil][w.spur] = Some(Arc::new(motor::takes::als_klang(
            kennung.clone(),
            a.rate,
            a.daten,
        )));
    }
    assert!(takes[0][5].is_some() && takes[1][5].is_some());
    let ordner = std::env::temp_dir().join(format!("groovebox-bestand21-{}", std::process::id()));
    let klaenge = export::alle_teile(klaenge);
    let pfade = export::exportieren(
        stand.befehle.into_iter().map(Into::into).collect(),
        klaenge,
        &takes,
        export::Art::Wav,
        // ohne Titel und Interpret keine Angaben im Kopf (B60): die Datei bleibt Byte für Byte die alte
        &export::Angaben {
            name: "",
            interpret: "",
        },
        &[],
        &ordner,
    )
    .expect("Export");
    let d = std::fs::read(&pfade[0]).expect("WAV");
    std::fs::remove_dir_all(&ordner).ok();
    let fnv = d.iter().fold(0xcbf2_9ce4_8422_2325u64, |h, b| {
        (h ^ *b as u64).wrapping_mul(0x0100_0000_01b3)
    });
    eprintln!("bestand build21: {} Byte, fnv {fnv:#018x}", d.len());
    // Runde 27: Prüfsumme neu, die Wurlitzer-Spur spielt das selbst synthetisierte Reed E-Piano; der Motor blieb unverändert.
    // B6 (Effekt-Prüfung, Willi 2026-11-30): Raum 6 dB lauter, auch in alten Projekten — Prüfsumme mit Absicht neu.
    // D1 (Effekt-Prüfung, Willi 2026-11-30): SWING verschiebt jedes zweite Sechzehntel statt den Achtel-Offbeat, auch in
    // alten Projekten — Prüfsumme mit Absicht neu.
    assert_eq!((d.len(), fnv), (12_011_288, 0xbff0_5175_59a9_b1a3));
}

#[test]
fn master_und_echo_aus_json() {
    let b: Befehl = serde_json::from_str::<JsBefehl>(
        r#"{"art":"summe","plaetze":[[0,1.0],[null,1.0],[5,0.5],[null,1.0]]}"#,
    )
    .expect("lesbar")
    .into();
    assert!(matches!(
        b,
        Befehl::Summe([(Some(0), 1.0), (None, _), (Some(5), 0.5), (None, _)])
    ));
    let e: Befehl = serde_json::from_str::<JsBefehl>(r#"{"art":"echo","spur":8,"anteil":0.25}"#)
        .expect("lesbar")
        .into();
    assert!(matches!(e, Befehl::Echo { teil: None, spur: 8, anteil } if anteil == 0.25));
}

#[test]
fn taktart_aus_json() {
    // Abschluss-Prüfung Lauf 9: dieselbe Form, die `musik.ts` schickt.
    let b: Befehl = serde_json::from_str::<JsBefehl>(r#"{"art":"taktart","wert":2}"#)
        .expect("lesbar")
        .into();
    assert!(matches!(b, Befehl::Taktart(2)));
}

/// Gegenprüfung Lauf 13, Befund 7: Jedes der 15 Felder der Reihe 3 kommt unter seinem Namen aus der Oberfläche an
/// (ein Tippfehler im `rename` fiele sonst still auf die Grundstellung).
#[test]
fn formen_reihe3_aus_json() {
    use motor::formen::SchleifeArt;
    let b: Befehl = serde_json::from_str::<JsBefehl>(
            r#"{"art":"form","spur":3,"kornPos":0.4,"kornGroesse":0.1,"kornDichte":50,"kornStreuung":0.3,
                "tonStart":-12,"tonZeit":0.5,"tonKurve":0.9,"schleife":1,"schleifeStart":0.2,"schleifeLaenge":0.4,
                "schleifeBlende":0.6,"zufallTon":0.1,"zufallLautst":0.2,"zufallStart":0.3,"zufallFilter":0.4}"#,
        )
        .expect("lesbar")
        .into();
    let Befehl::Form {
        spur: 3, form: f, ..
    } = b
    else {
        panic!("kein FORMEN-Befehl")
    };
    assert_eq!(
        (f.korn_pos, f.korn_groesse_s, f.korn_dichte, f.korn_streuung),
        (0.4, 0.1, 50.0, 0.3)
    );
    assert_eq!((f.ton_start, f.ton_zeit_s, f.ton_kurve), (-12.0, 0.5, 0.9));
    assert_eq!(
        (
            f.schleife,
            f.schleife_start,
            f.schleife_laenge,
            f.schleife_blende
        ),
        (SchleifeArt::An, 0.2, 0.4, 0.6)
    );
    assert_eq!(
        (
            f.zufall_ton,
            f.zufall_lautst,
            f.zufall_start,
            f.zufall_filter
        ),
        (0.1, 0.2, 0.3, 0.4)
    );
    let aus: Befehl = serde_json::from_str::<JsBefehl>(r#"{"art":"form","spur":0,"schleife":2}"#)
        .expect("lesbar")
        .into();
    assert!(matches!(aus, Befehl::Form { form, .. } if form.schleife == SchleifeArt::Aus));
}

#[test]
fn formen_aus_json_mit_grundwerten() {
    // Lauf 9, T10: fehlende Felder = Grundstellung (LÄNGE/FREQUENZ ganz, LFO-TEMPO 1 Takt, eine Stimme).
    let b: Befehl = serde_json::from_str::<JsBefehl>(
            r#"{"art":"form","spur":11,"filter":2,"resonanz":0.5,"lfoZiel":1,"lfoTiefe":0.3,"stimmen":1,"unison":3}"#,
        )
        .expect("lesbar")
        .into();
    let Befehl::Form { spur, form, .. } = b else {
        panic!("Form erwartet");
    };
    assert_eq!(spur, 11);
    assert_eq!(form.filter, motor::formen::FilterTyp::Bandpass);
    assert_eq!(form.lfo_ziel, motor::formen::LfoZiel::Filter);
    assert_eq!(form.stimmen, motor::formen::Stimmen::Mono);
    assert_eq!(
        (form.laenge, form.frequenz, form.lfo_tempo, form.unison),
        (1.0, 1.0, 2, 3)
    );
    assert_eq!(form.release_s, None);
    let leer: Befehl = serde_json::from_str::<JsBefehl>(r#"{"art":"form","spur":0}"#)
        .expect("lesbar")
        .into();
    assert!(matches!(leer, Befehl::Form { form, .. } if form == motor::formen::Form::default()));
}

fn zustand_ohne_tauri() -> Zustand {
    Zustand {
        ausgang: Mutex::new(Some(ausgang_starten(None).expect("Audio-Ausgang"))),
        neustarts: AtomicU32::new(0),
        meldungen: Arc::new(sitzung::Meldungen::default()),
        bib: None,
        klaenge: Mutex::new(HashMap::new()),
        spur_klang: Mutex::new(Default::default()),
        take_klang: Mutex::new(Default::default()),
        take_aufnahme: Mutex::new(None),
        take_riegel: Mutex::new(()),
        fehler: Mutex::new(Stoerungen::default()),
        vorhoer_nr: AtomicU64::new(0),
        vorhoer_klang: Mutex::new(None),
        letzter_export: Mutex::new(Vec::new()),
        geraeusche: None,
        aufnahme: Mutex::new(None),
        hinten: Arc::new(AtomicBool::new(false)),
        hintergrund_spiel: AtomicBool::new(true),
        ruht: AtomicBool::new(false),
        fern: AtomicU32::new(0),
        jetzt: Mutex::new(Default::default()),
    }
}

/// Lauf 10, T5: Eine ältere Vorhör-Anfrage (weitergedreht) wird nicht mehr geladen und klingt nicht; die jüngste
/// zählt auch, wenn sie vor einer älteren ankommt.
#[test]
fn vorhoeren_nur_die_juengste_anfrage() {
    let z = Zustand {
        ausgang: Mutex::new(None),
        neustarts: AtomicU32::new(0),
        meldungen: Arc::new(sitzung::Meldungen::default()),
        bib: None,
        klaenge: Mutex::new(HashMap::new()),
        spur_klang: Mutex::new(Default::default()),
        take_klang: Mutex::new(Default::default()),
        take_aufnahme: Mutex::new(None),
        take_riegel: Mutex::new(()),
        fehler: Mutex::new(Stoerungen::default()),
        vorhoer_nr: AtomicU64::new(0),
        vorhoer_klang: Mutex::new(None),
        letzter_export: Mutex::new(Vec::new()),
        geraeusche: None,
        aufnahme: Mutex::new(None),
        hinten: Arc::new(AtomicBool::new(false)),
        hintergrund_spiel: AtomicBool::new(true),
        ruht: AtomicBool::new(false),
        fern: AtomicU32::new(0),
        jetzt: Mutex::new(Default::default()),
    };
    // Jüngste (Nr. 7) kommt zuerst: sie wird geladen (hier ohne Bibliothek → Fehler statt Klang).
    assert!(vorhoeren_laden(&z, "ms-sh2-acid-bass", 45, 100, 0.6, 7).is_err());
    // Die ältere (Nr. 6) kommt danach: nichts laden, nichts spielen.
    assert_eq!(
        vorhoeren_laden(&z, "ms-sh2-acid-bass", 45, 100, 0.6, 6),
        Ok(false)
    );
    assert_eq!(z.vorhoer_nr.load(Ordering::Acquire), 7);
}

/// L13 am Mac (braucht ein Ausgabegerät: `cargo test -p groovebox -- --ignored`): Ein toter Strom wird am
/// Herzschlag erkannt und neu aufgebaut; eine Meldung allein baut nichts neu, solange der Strom lebt.
#[test]
#[ignore]
fn waechter_baut_einen_toten_strom_neu_auf() {
    let z = zustand_ohne_tauri();
    std::thread::sleep(std::time::Duration::from_millis(300));
    assert_eq!(pruefen(&z), Pruefung::InOrdnung);
    z.meldungen.pruefen.store(true, Ordering::Release);
    assert_eq!(
        pruefen(&z),
        Pruefung::Belebt,
        "Meldung, aber der Strom lebt: nur neu aktivieren"
    );
    // Strom abwürgen: Der Audio-Faden gibt den cpal-Strom frei, der Herzschlag steht.
    z.ausgang
        .lock()
        .expect("frei")
        .as_mut()
        .expect("da")
        .strom_beenden();
    std::thread::sleep(std::time::Duration::from_millis(800));
    assert_eq!(pruefen(&z), Pruefung::NeuGestartet);
    assert_eq!(z.neustarts.load(Ordering::Acquire), 1);
    std::thread::sleep(std::time::Duration::from_millis(300));
    assert_eq!(pruefen(&z), Pruefung::InOrdnung, "der neue Strom lebt");
}

/// B75, Regeln 1–3: was im Hintergrund klingen darf.
#[test]
fn im_hintergrund_klingt_nur_was_die_regeln_erlauben() {
    // (Aufnahme, Beat läuft, BACKGROUND PLAY) → weiter?
    assert!(hintergrund_weiter(false, true, true), "Beat mit ON");
    assert!(
        !hintergrund_weiter(false, true, false),
        "Beat mit OFF: still"
    );
    assert!(
        !hintergrund_weiter(false, false, true),
        "im Stand: still, auch mit ON"
    );
    assert!(
        hintergrund_weiter(true, true, false),
        "Aufnahme läuft immer weiter, auch mit OFF"
    );
    assert!(
        hintergrund_weiter(true, false, false),
        "AUFNEHMEN im Stand ebenso"
    );
}

/// B75, Regel 5: Tasten des Sperrbildschirms. (Taste, läuft, Aufnahme, hinten, Schalter) → starten/stoppen/nichts.
#[test]
fn sperrbildschirm_tasten() {
    assert_eq!(
        fern_wirkung(Fern::Stopp, true, false, true, true),
        Some(false)
    );
    assert_eq!(
        fern_wirkung(Fern::Start, false, false, true, true),
        Some(true)
    );
    assert_eq!(
        fern_wirkung(Fern::Wechsel, true, false, true, true),
        Some(false)
    );
    assert_eq!(
        fern_wirkung(Fern::Wechsel, false, false, true, true),
        Some(true)
    );
    assert_eq!(
        fern_wirkung(Fern::Start, true, false, true, true),
        None,
        "läuft schon"
    );
    assert_eq!(
        fern_wirkung(Fern::Stopp, false, false, true, true),
        None,
        "steht schon"
    );
    for f in [Fern::Start, Fern::Stopp, Fern::Wechsel] {
        assert_eq!(
            fern_wirkung(f, true, true, true, true),
            None,
            "während einer Aufnahme entscheidet nur die Oberfläche"
        );
    }
    assert_eq!(
        fern_wirkung(Fern::Start, false, false, true, false),
        None,
        "mit OFF startet im Hintergrund nichts"
    );
    assert_eq!(
        fern_wirkung(Fern::Stopp, true, false, true, false),
        Some(false),
        "stoppen geht immer"
    );
    assert_eq!(
        fern_wirkung(Fern::Start, false, false, false, false),
        Some(true),
        "im Vordergrund startet es auch mit OFF"
    );
}

/// B75 am Mac (braucht ein Ausgabegerät: `cargo test -p groovebox -- --ignored`): Im Hintergrund ohne Beat ruht der
/// Ausgang; der Wächter belebt ihn nicht und baut ihn nicht neu. Zurück im Vordergrund läuft derselbe Ausgang weiter.
#[test]
#[ignore]
fn im_hintergrund_ruht_der_ausgang_und_kommt_wieder() {
    let z = zustand_ohne_tauri();
    std::thread::sleep(std::time::Duration::from_millis(300));
    assert_eq!(pruefen(&z), Pruefung::InOrdnung);
    hintergrund_wechsel(&z, true);
    assert!(z.ruht.load(Ordering::Acquire), "im Stand ruht der Ausgang");
    std::thread::sleep(std::time::Duration::from_millis(900));
    let still = z
        .ausgang
        .lock()
        .expect("frei")
        .as_ref()
        .expect("da")
        .uhr
        .still_seit_ms();
    assert!(still > 600, "kein Callback mehr: {still} ms");
    assert_eq!(pruefen(&z), Pruefung::InOrdnung, "ruht: nichts zu beleben");
    assert_eq!(z.neustarts.load(Ordering::Acquire), 0);
    hintergrund_wechsel(&z, false);
    assert!(!z.ruht.load(Ordering::Acquire));
    std::thread::sleep(std::time::Duration::from_millis(400));
    assert_ne!(
        pruefen(&z),
        Pruefung::NeuGestartet,
        "derselbe Ausgang läuft weiter"
    );
    assert_eq!(z.neustarts.load(Ordering::Acquire), 0);
    let still = z
        .ausgang
        .lock()
        .expect("frei")
        .as_ref()
        .expect("da")
        .uhr
        .still_seit_ms();
    assert!(still < 300, "der Herzschlag ist zurück: {still} ms");
}

/// B75: Läuft der Beat und steht BACKGROUND PLAY auf ON, bleibt der Ausgang im Hintergrund an; mit OFF ruht er. STOP
/// vom Sperrbildschirm lässt ihn danach ruhen (der Wächter merkt es).
#[test]
#[ignore]
fn im_hintergrund_laeuft_der_beat_nur_mit_schalter() {
    let z = zustand_ohne_tauri();
    std::thread::sleep(std::time::Duration::from_millis(300));
    senden(&z, Befehl::Start).expect("gesendet");
    std::thread::sleep(std::time::Duration::from_millis(300));
    assert!(beat_laeuft(&z));
    hintergrund_wechsel(&z, true);
    assert!(!z.ruht.load(Ordering::Acquire), "ON: der Beat läuft weiter");
    assert!(fernbedienen(&z, Fern::Stopp), "STOP vom Sperrbildschirm");
    assert_eq!(z.fern.load(Ordering::Acquire), 1);
    std::thread::sleep(std::time::Duration::from_millis(300));
    assert!(!beat_laeuft(&z));
    pruefen(&z);
    assert!(
        z.ruht.load(Ordering::Acquire),
        "gestoppt im Hintergrund: der Ausgang ruht"
    );
    assert!(
        fernbedienen(&z, Fern::Start),
        "PLAY vom Sperrbildschirm weckt ihn"
    );
    assert!(!z.ruht.load(Ordering::Acquire));
    std::thread::sleep(std::time::Duration::from_millis(400));
    assert!(beat_laeuft(&z));
    hintergrund_wechsel(&z, false);
    // Jetzt mit OFF: Der laufende Beat verstummt im Hintergrund.
    z.hintergrund_spiel.store(false, Ordering::Release);
    hintergrund_wechsel(&z, true);
    assert!(z.ruht.load(Ordering::Acquire), "OFF: Ton weg");
    assert!(
        !fernbedienen(&z, Fern::Start),
        "mit OFF startet dort nichts"
    );
}

/// Fix nach Build 23 („AUSGANG WEG“): Die Meldung der eigenen Umschaltung baut einen laufenden Ausgang nicht neu
/// auf; ein stehender Strom, eine fremde Störung oder eine neue Rate der Sitzung schon.
#[test]
fn eigene_umschaltung_baut_den_ausgang_nicht_neu_auf() {
    assert!(stoerung_nur_umschaltung(
        5,
        Some(400),
        48_000,
        Some(48_000.0)
    ));
    assert!(
        stoerung_nur_umschaltung(5, Some(400), 48_000, None),
        "Mac: keine Sitzung"
    );
    assert!(
        !stoerung_nur_umschaltung(900, Some(400), 48_000, Some(48_000.0)),
        "Strom steht"
    );
    assert!(
        !stoerung_nur_umschaltung(5, None, 48_000, Some(48_000.0)),
        "nie umgeschaltet"
    );
    assert!(
        !stoerung_nur_umschaltung(5, Some(UMSCHALT_FENSTER_MS), 48_000, Some(48_000.0)),
        "Umschaltung zu lange her"
    );
    assert!(
        !stoerung_nur_umschaltung(5, Some(400), 48_000, Some(44_100.0)),
        "neue Rate: der Strom muss neu gebaut werden"
    );
}

/// Fix nach Build 23: Vorgemerkt wird erst, wenn der Ausgang `RUHE_MS` am Stück ruhig lief; eine Störung oder ein
/// Neuaufbau dazwischen beginnt die Wartezeit von vorn.
#[test]
fn take_wartet_auf_einen_ruhigen_ausgang() {
    let mut r = Ruhe::default();
    assert!(!r.schritt(0, true, 0));
    assert!(!r.schritt(RUHE_MS - 20, true, 0));
    assert!(!r.schritt(RUHE_MS, false, 0), "Störung (Routenwechsel)");
    assert!(!r.schritt(RUHE_MS + 20, true, 0));
    assert!(!r.schritt(2 * RUHE_MS, true, 1), "neu aufgebaut: von vorn");
    assert!(!r.schritt(3 * RUHE_MS - 20, true, 1));
    assert!(r.schritt(3 * RUHE_MS, true, 1));
}

/// Ein unlesbarer Befehl (Nicht-Zahl wird in JSON zu `null`, falsche Art, unbekannter Name) fällt allein weg; die
/// übrigen bleiben in ihrer Reihenfolge.
#[test]
fn ein_unlesbarer_befehl_macht_den_stapel_nicht_ungueltig() {
    let liste: Vec<serde_json::Value> = serde_json::from_str(
        r#"[
              {"art":"tempo","bpm":128},
              {"art":"lautstaerke","spur":1,"wert":null},
              {"art":"spurTempo","spur":3,"stufe":-1},
              {"art":"swing","spur":8,"anteil":"viel"},
              {"art":"gibtEsNicht"},
              42,
              {"art":"start"}
            ]"#,
    )
    .expect("gültiges JSON");
    let (gut, abgelehnt) = befehle_lesen(liste);
    assert_eq!(abgelehnt, 5);
    assert_eq!(gut.len(), 2);
    assert!(matches!(gut[0], Befehl::Tempo(b) if b == 128.0));
    assert!(matches!(gut[1], Befehl::Start));
}

/// Vertrag mit `app/src/logik/musik.ts` (`JsBefehl`): jede Befehlsart so, wie die Oberfläche sie schickt.
#[test]
fn befehle_aus_der_oberflaeche_werden_gelesen() {
    let json = r#"[
          {"art":"step","spur":8,"index":66,"toene":[33,36,40],"spielart":2,"arpTempo":1,"laenge":1,"velo":100,"chance":100,"gleiten":0},
          {"art":"stepLoeschen","spur":8,"index":66},
          {"art":"spurLaenge","spur":8,"laenge":48},
          {"art":"swing","spur":8,"anteil":0.66},
          {"art":"spurTempo","spur":3,"stufe":2},
          {"art":"hoerbar","maske":4095},
          {"art":"tempo","bpm":128},
          {"art":"start"},{"art":"halt"},{"art":"springen","pos":0},
          {"art":"seed","seed":123},
          {"art":"lautstaerke","spur":1,"wert":0.64},
          {"art":"master","wert":0.64},
          {"art":"noteAn","spur":0,"ton":60,"velo":100},
          {"art":"noteAus","spur":0,"ton":60},
          {"art":"vorhoeren","spur":8,"ton":33,"velo":100,"steps":1},
          {"art":"leeren"}
        ]"#;
    let liste: Vec<JsBefehl> = serde_json::from_str(json).expect("lesbar");
    assert_eq!(liste.len(), 17);
    let b: Vec<Befehl> = liste.into_iter().map(Into::into).collect();
    assert!(matches!(
        b[0],
        Befehl::Step {
            teil: 0,
            spur: 8,
            index: 66,
            step: Some(Step {
                laenge: 1,
                velo: 100,
                chance: 100,
                gleiten: 0,
                ratchet: 0,
                mikro: 0,
                bedingung: 0,
                ..
            })
        }
    ));
    // Lauf 9: alle Töne des Steps kommen an, der erste ist der Grundton.
    if let Befehl::Step { step: Some(st), .. } = b[0] {
        assert_eq!(st.toene.alle(), &[33, 36, 40]);
        assert_eq!((st.art, st.arp_tempo), (2, 1));
    }
    assert!(matches!(b[1], Befehl::Step { step: None, .. }));
    assert!(matches!(
        b[13],
        Befehl::NoteAn {
            a: Anschlag {
                spur: 0,
                ton: 60,
                velo: 100,
                dauer: None
            },
            ..
        }
    ));
    let w: Vec<KlangWahl> = serde_json::from_str(
        r#"[{"spur":0,"kennung":"fischer-tr808-kit/r808-kick"},{"spur":13,"kennung":null}]"#,
    )
    .expect("lesbar");
    assert_eq!(w[1].kennung, None);
}

/// B4: Die Summen-Bahn kommt als Step auf Bahn 17 an — genau so, wie `befehleAus` ihn schickt (`musik.ts`,
/// `SUMMEN_BAHN`, `SUMMEN_ZIELE`): ein leerer Step mit Locks für MASTER.
#[test]
fn summen_bahn_aus_json() {
    use motor::formung::LockZiel;
    let json = r#"[
          {"art":"spurLaenge","teil":1,"spur":16,"laenge":96},
          {"art":"spurTempo","teil":1,"spur":16,"stufe":0},
          {"art":"step","teil":1,"spur":16,"index":4,"toene":[60],"laenge":1,"velo":100,"chance":100,"gleiten":0,"ratchet":1,"mikro":0,"bedingung":0,"ohneTon":true,
           "locks":[[32,0.25],[35,1],[36,45],[37,12],[38,70],[39,5],[40,33],[41,100],[42,0.8]]},
          {"art":"stepLoeschen","teil":1,"spur":16,"index":4}
        ]"#;
    let (b, abgelehnt) = befehle_lesen(serde_json::from_str(json).expect("lesbar"));
    assert_eq!(abgelehnt, 0);
    assert!(matches!(
        b[0],
        Befehl::SpurLaenge {
            teil: 1,
            spur: motor::sequencer::SUMMEN_BAHN,
            laenge: 96
        }
    ));
    assert!(matches!(
        b[1],
        Befehl::SpurTempo {
            teil: Some(1),
            spur: motor::sequencer::SUMMEN_BAHN,
            stufe: 0
        }
    ));
    let Befehl::Step {
        teil: 1,
        spur: motor::sequencer::SUMMEN_BAHN,
        index: 4,
        step: Some(st),
    } = b[2]
    else {
        panic!("Step der Summen-Bahn erwartet");
    };
    assert!(st.ohne_ton);
    let locks: Vec<(LockZiel, f32)> = st.locks.zusatz().collect();
    assert_eq!(
        locks,
        vec![
            (LockZiel::Summe1, 0.25),
            (LockZiel::Summe4, 1.0),
            (LockZiel::EchoRueck, 45.0),
            (LockZiel::EchoFilter, 12.0),
            (LockZiel::RaumGroesse, 70.0),
            (LockZiel::RaumDaempfung, 5.0),
            (LockZiel::RaumVor, 33.0),
            (LockZiel::RaumPegel, 100.0),
            (LockZiel::Kleber, 0.8),
        ]
    );
    assert!(matches!(
        b[3],
        Befehl::Step {
            teil: 1,
            spur: motor::sequencer::SUMMEN_BAHN,
            index: 4,
            step: None
        }
    ));
}

/// F11: Befehle für die Pedale, wie `befehleAus` sie schickt (`musik.ts`).
#[test]
fn pedale_aus_json() {
    use motor::motor::PedalOrt;
    use motor::pedale::Pedal;
    let json = r#"[
          {"art":"pedal","pedal":"fuzz","ort":"spur","teil":2,"spur":8,"werte":[0.9,0.25,1]},
          {"art":"pedal","pedal":"ring","ort":"spur","spur":3,"werte":[0,0.5,0.5]},
          {"art":"pedal","pedal":"huellfilter","ort":"drums","werte":[0.4,0.8,0.3]},
          {"art":"pedal","pedal":"hart","ort":"summe","werte":[0.3,0.5,0]},
          {"art":"drumPedal","pedal":"schwell","menge":0.6},
          {"art":"pedal","pedal":"wah","ort":"summe","werte":[0.3,0.5,0]}
        ]"#;
    let (b, abgelehnt) = befehle_lesen(serde_json::from_str(json).expect("lesbar"));
    assert_eq!(abgelehnt, 1, "ein unbekanntes Pedal fällt allein weg");
    let pedal = |i: usize| match b[i] {
        Befehl::Pedal { ort, pedal, werte } => (ort, pedal, werte),
        _ => panic!("Befehl {i}: Pedal erwartet"),
    };
    assert_eq!(
        pedal(0),
        (
            PedalOrt::Spur {
                teil: Some(2),
                spur: 8
            },
            Pedal::Fuzz,
            [0.9, 0.25, 1.0]
        )
    );
    assert_eq!(
        pedal(1),
        (
            PedalOrt::Spur {
                teil: None,
                spur: 3
            },
            Pedal::Ring,
            [0.0, 0.5, 0.5]
        )
    );
    assert_eq!(
        (pedal(2).0, pedal(2).1),
        (PedalOrt::Drums, Pedal::Huellfilter)
    );
    assert_eq!((pedal(3).0, pedal(3).1), (PedalOrt::Summe, Pedal::Hart));
    assert!(matches!(
        b[4],
        Befehl::DrumPedal {
            pedal: Pedal::Schwell,
            menge
        } if menge == 0.6
    ));
}

/// B3 (Rest): Locks auf die Regler der Pedale und der Stimm-Effekte kommen mit ihrer Nummer an (`musik.ts`:
/// `STIMM_LOCKS`, `pedalLockNr`) — auf Steps der Spur und der Summen-Bahn; eine unbekannte Nummer bleibt weg.
#[test]
fn regler_locks_aus_json() {
    use motor::formung::{
        ZIEL_DRUM_MIX, ZIEL_PEDAL_DRUMS, ZIEL_PEDAL_SPUR, ZIEL_PEDAL_SUMME, ZIEL_STIMM, ZIELE,
    };
    assert_eq!(
        (
            ZIEL_STIMM,
            ZIEL_PEDAL_SPUR,
            ZIEL_PEDAL_DRUMS,
            ZIEL_PEDAL_SUMME,
            ZIEL_DRUM_MIX,
            ZIELE
        ),
        (43, 46, 61, 76, 91, 96),
        "die Nummern stehen so auch in musik.ts"
    );
    let json = r#"[
          {"art":"step","teil":0,"spur":5,"index":2,"toene":[60],"laenge":1,"velo":100,"chance":100,"gleiten":0,"ratchet":1,"mikro":0,"bedingung":0,"ohneTon":true,
           "locks":[[43,0.5],[45,0.25],[46,0.9],[60,0.1]]},
          {"art":"step","teil":0,"spur":16,"index":7,"toene":[60],"laenge":1,"velo":100,"chance":100,"gleiten":0,"ratchet":1,"mikro":0,"bedingung":0,"ohneTon":true,
           "locks":[[61,0.3],[76,0.4],[95,0.2],[96,1]]}
        ]"#;
    let (b, abgelehnt) = befehle_lesen(serde_json::from_str(json).expect("lesbar"));
    assert_eq!(abgelehnt, 0);
    let locks = |i: usize| match b[i] {
        Befehl::Step { step: Some(s), .. } => s.locks.roh().collect::<Vec<_>>(),
        _ => panic!("Step erwartet"),
    };
    assert_eq!(locks(0), vec![(43, 0.5), (45, 0.25), (46, 0.9), (60, 0.1)]);
    assert_eq!(locks(1), vec![(61, 0.3), (76, 0.4), (95, 0.2)]);
}

/// Werkzeug, kein Prüf-Test (XMAS-Songs, 2026-12-01): rechnet einen ganzen Stand über den Export-Weg der App, mit den
/// Klängen je Teil. `SONG_STAND` = JSON `{befehle, klaenge}` (schreibt `app/src/logik/xmas-songs.test.ts` mit
/// `SONG_STAND_ZIEL`), `SONG_ZIEL` = Ordner für die WAV, `SONG_NAME` = Dateiname, `SONG_STEMS=1` = dazu je Spur eine
/// Datei. Aufruf: `cargo test -p groovebox song_rendern -- --ignored --nocapture`.
#[test]
#[ignore = "Werkzeug: SONG_STAND=<json> SONG_ZIEL=<ordner> [SONG_NAME=<name>] [SONG_STEMS=1]"]
fn song_rendern() {
    #[derive(Deserialize)]
    struct Stand {
        befehle: Vec<JsBefehl>,
        klaenge: Vec<KlangWahl>,
    }
    let stand_pfad = std::env::var("SONG_STAND").expect("SONG_STAND fehlt");
    let ziel = std::path::PathBuf::from(std::env::var("SONG_ZIEL").expect("SONG_ZIEL fehlt"));
    let name = std::env::var("SONG_NAME").unwrap_or_else(|_| "song".into());
    let wurzel = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let text = std::fs::read_to_string(&stand_pfad).expect("lesbar");
    let stand: Stand = serde_json::from_str(&text).expect("Stand");
    let bib =
        motor::bibliothek::Bibliothek::oeffnen(&wurzel.join("../../assets/klaenge/instrumente"))
            .expect("Bibliothek");
    let ids: Vec<String> = stand
        .klaenge
        .iter()
        .filter_map(|k| k.kennung.clone())
        .collect();
    let k = motor::bibliothek::alle_laden(&bib, &ids).expect("ladbar");
    let mut klaenge: export::TeilKlaenge = std::array::from_fn(|_| std::array::from_fn(|_| None));
    for w in &stand.klaenge {
        let (Some(id), Some(teil)) = (&w.kennung, w.teil) else {
            continue;
        };
        klaenge[teil as usize][w.spur] = Some(k[id].clone());
    }
    let befehle: Vec<Befehl> = stand.befehle.into_iter().map(Into::into).collect();
    let keine_takes = std::array::from_fn(|_| std::array::from_fn(|_| None));
    let angaben = export::Angaben {
        name: &name,
        interpret: "",
    };
    let namen: Vec<String> = (0..16).map(|_| String::new()).collect();
    let pfade = export::exportieren(
        befehle.clone(),
        klaenge.clone(),
        &keine_takes,
        export::Art::Wav,
        &angaben,
        &namen,
        &ziel,
    )
    .expect("Export");
    eprintln!("WAV: {}", pfade[0].display());
    if std::env::var("SONG_STEMS").is_ok() {
        let pfade = export::exportieren(
            befehle,
            klaenge,
            &keine_takes,
            export::Art::Stems,
            &angaben,
            &namen,
            &ziel,
        )
        .expect("Stems");
        eprintln!("Stems: {}", pfade.len());
    }
}
