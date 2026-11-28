//! 808 beim Bass (Lauf 12, B39; FEHLER 105): Die langen 808er aus den Kits sind spielbare Bass-Instrumente. Ihr
//! Grundton steht im Verzeichnis (`notes[0].midi`) und ist hier gemessen, nicht aus dem Namen abgelesen — sonst klingt
//! ein C auf dem Pad nicht als C.
//!
//! Messung: dieselbe Dekodierung wie die App (`dekodieren`, Vorlauf geschnitten), Mono, Median der Tonhöhe über den
//! Körper des Klangs (siehe `grundton`), Grundfrequenz je Fenster nach YIN
//! (`motor::tonhoehe`, seit Lauf 15 im Motor, weil die Art-Erkennung eigener Samples dieselbe Messung nutzt).

use std::path::PathBuf;

use motor::bibliothek::Bibliothek;
use motor::dekoder::dekodieren;
use motor::tonhoehe::{midi, yin};

fn ordner() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente")
}

/// Die Klänge aus der Liste B39 (11 lange 808er — die Tabelle hat 10 Zeilen, „Kick verzerrt (C1) / (F1)“ sind zwei
/// Dateien; der „Reverse Bass“ von Harha ist seit Runde 26 entfernt): Kit-Datei → Bass-Instrument.
const LISTE: [(&str, &str); 11] = [
    ("jh-808-trap-kit/jh-808-1s.m4a", "808-jh-1s"),
    ("jh-808-trap-kit/jh-808-3s.m4a", "808-jh-3s"),
    ("jh-808-trap-kit/jh-808-drill.m4a", "808-jh-drill"),
    ("mb-trap-drill-kit/td-kick-808.m4a", "808-td-kick-c1"),
    ("mb-trap-drill-kit/td-kick-808-hi.m4a", "808-td-kick-f1"),
    ("mb-trap-drill-kit/td-808-stab.m4a", "808-td-stab"),
    ("mb-trap-drill-kit/td-808-stab-sat.m4a", "808-td-stab-sat"),
    ("mb-trap-drill-kit/td-808-dist.m4a", "808-td-dist"),
    ("mb-trap-drill-kit/td-kick-dist.m4a", "808-td-kick-dist-c1"),
    (
        "mb-trap-drill-kit/td-kick-dist-hi.m4a",
        "808-td-kick-dist-f1",
    ),
    ("fischer-tr808-kit/r808-kick-long.m4a", "808-fischer-lang"),
];

/// Gemessener Grundton (MIDI mit Bruchteil) einer Datei: Median der Tonhöhe über den Körper des Klangs — Fenster von
/// 0,15 s alle 0,05 s, ab 0,1 s (der Pitch-Drop des Anschlags ist vorbei), nur solange der Pegel höchstens 30 dB unter
/// dem lautesten Fenster liegt. Ein verzerrter 808 fällt in der ersten halben Sekunde noch um einen Halbton
/// (td-808-dist: 23 → 22) und steht dann 2 s — der Median nimmt den Ton, der klingt.
fn grundton(datei: &str) -> f32 {
    let a = dekodieren(&ordner().join(datei), true).expect("dekodierbar");
    let mono: Vec<f32> = a.daten.chunks(2).map(|f| 0.5 * (f[0] + f[1])).collect();
    let rate = a.rate as f32;
    let (breite, schritt) = ((0.15 * rate) as usize, (0.05 * rate) as usize);
    let fenster: Vec<(f32, &[f32])> = (((0.1 * rate) as usize)..mono.len().saturating_sub(breite))
        .step_by(schritt)
        .map(|i| {
            let f = &mono[i..i + breite];
            let rms = (f.iter().map(|x| x * x).sum::<f32>() / breite as f32).sqrt();
            (20.0 * rms.max(1e-9).log10(), f)
        })
        .collect();
    let lautest = fenster.iter().map(|f| f.0).fold(f32::MIN, f32::max);
    let mut toene: Vec<f32> = fenster
        .iter()
        .filter(|f| f.0 >= lautest - 30.0)
        .filter_map(|f| yin(f.1, rate, 25.0, 200.0))
        .map(midi)
        .collect();
    assert!(toene.len() >= 3, "{datei}: zu wenig Tonhöhe gefunden");
    toene.sort_by(f32::total_cmp);
    toene[toene.len() / 2]
}

#[test]
fn grundton_jeder_808_gemessen_und_im_verzeichnis() {
    let b = Bibliothek::oeffnen(&ordner()).expect("Verzeichnis");
    let mut bericht = Vec::new();
    for (datei, id) in LISTE {
        let gemessen = grundton(datei);
        let ins = b.instrument(id);
        let eingetragen = ins.and_then(|i| i.notes.first()).map(|n| n.midi as f32);
        bericht.push(format!(
            "{datei} → {id}: gemessen {gemessen:.2}, eingetragen {eingetragen:?}"
        ));
        let Some(ins) = ins else { continue };
        // Dieselbe Datei (nicht neu kodiert, Lehre L6), einstimmig mit Glide wie ss-808-bass-punch.
        assert_eq!(ins.notes.len(), 1, "{id}");
        assert_eq!(ins.notes[0].file, datei, "{id}: dieselbe .m4a wie im Kit");
        let v = ins.defaults.as_ref().expect("Vorgaben");
        assert!(v.monophonic && v.glide, "{id}: einstimmig mit Glide");
        assert_eq!(ins.category, "Synth Bass", "{id}");
        // Der Motor lädt sie als spielbaren Klang: Tonhöhe folgt der Note, Notenlänge zählt (kein Einmal-Schlag), kein
        // künstlicher 808-Anschlag (den haben die Aufnahmen schon), Lage bis E3 wie der 808-Bass.
        let k = b.laden(id).expect("ladbar");
        assert!(k.einstimmig && !k.perkussiv && !k.schlag_808, "{id}");
        assert_eq!(k.oberster_ton, Some(52), "{id}");
        // Höchstens ein Viertelton daneben: ein C auf dem Pad klingt als C.
        assert!(
            (gemessen - ins.notes[0].midi as f32).abs() <= 0.5,
            "{id}: gemessen {gemessen:.2}, eingetragen {}",
            ins.notes[0].midi
        );
    }
    assert!(
        LISTE.iter().all(|(_, id)| b.instrument(id).is_some()),
        "{}",
        bericht.join("\n")
    );
}

#[test]
fn lange_808er_stehen_nicht_mehr_unter_den_kicks() {
    let b = Bibliothek::oeffnen(&ordner()).expect("Verzeichnis");
    for (datei, _) in LISTE {
        let (kit, _) = datei.split_once('/').expect("Kit/Datei");
        let kit = b.instrument(kit).expect("Kit");
        assert!(
            !kit.pieces.iter().any(|t| t.file == datei),
            "{datei} steht noch im Kit {}",
            kit.id
        );
    }
    // Die kurzen Kicks und die Hardstyle-/Hardcore-Kicks bleiben (Willi 2026-10-17; Hardstyle-Kit seit Runde 26 aus CC0).
    for (kit, teil) in [
        ("fischer-tr808-kit", "r808-kick"),
        ("jh-808-trap-kit", "jh-kick"),
        ("mb-trap-drill-kit", "td-808-deep"),
        ("mb-trap-drill-kit", "td-808-kick-ez"),
        ("ck-rumble-hard", "ck-hardcore"),
        ("htk-hardtekk-kit", "htk-kick-acer"),
        ("hsk-hardstyle-kit", "hsk-kick-e"),
    ] {
        assert!(b.laden(&format!("{kit}/{teil}")).is_ok(), "{kit}/{teil}");
    }
}
