//! Lauf 15 (B33, Regel 9; FEHLER K7): IMPORTIEREN dekodiert WAV, AIFF, MP3, M4A und FLAC. Je Format echte Dateien
//! (`daten/import/`, aus dem Salamander-Flügel A3 der Bibliothek mit ffmpeg/lame/afconvert erzeugt), Mono und Stereo,
//! 44,1 und 48 kHz. Die Frame-Zahl jeder Datei ist mit `afinfo` gemessen („valid frames“ bzw. bei PCM die Pakete; die
//! Mono-MP3 ohne LAME-Kopf in afinfo mit `ffprobe` duration_ts) — Vorlauf und Auffüllen des Kodierers zählen nicht.

use std::path::PathBuf;

use motor::dekoder::dekodieren;

fn datei(n: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests/daten/import")
        .join(n)
}

/// Datei, Abtastrate, Frames laut afinfo/ffprobe, Mono.
const DATEIEN: [(&str, u32, usize, bool); 9] = [
    ("piano-stereo-44k.wav", 44_100, 52_920, false),
    ("piano-mono-48k.wav", 48_000, 48_000, true),
    ("piano-stereo-44k.aiff", 44_100, 48_510, false),
    ("piano-mono-48k.aiff", 48_000, 48_000, true),
    ("piano-stereo-44k.mp3", 44_100, 57_330, false),
    ("piano-mono-48k.mp3", 48_000, 48_000, true),
    ("piano-stereo-44k.m4a", 44_100, 52_920, false),
    ("piano-stereo-44k.flac", 44_100, 48_510, false),
    ("piano-mono-48k.flac", 48_000, 57_600, true),
];

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn jedes_format_mit_der_frame_zahl_von_afinfo() {
    let mut bericht = Vec::new();
    for (n, rate, frames, mono) in DATEIEN {
        let a = dekodieren(&datei(n), true).unwrap_or_else(|e| panic!("{n}: {e}"));
        bericht.push(format!(
            "{n}: {} Hz, {} Frames (afinfo {frames})",
            a.rate,
            a.frames()
        ));
        assert_eq!(a.rate, rate, "{n}");
        assert_eq!(a.frames(), frames, "{}", bericht.join("\n"));
        // Mono wird Stereo mit zwei gleichen Kanälen; Stereo-Dateien aus derselben Quelle sind auch fast gleich, aber
        // nicht bitgleich (Kodierer) — darum nur Mono streng.
        if mono {
            assert!(
                a.daten.chunks(2).all(|f| f[0] == f[1]),
                "{n}: Kanäle ungleich"
            );
        }
        // Der Flügel ist zu hören: Spitze zwischen −30 und 0 dBFS.
        let spitze = a.daten.iter().fold(0.0f32, |m, x| m.max(x.abs()));
        assert!((0.03..=1.0).contains(&spitze), "{n}: Spitze {spitze}");
    }
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn verschiedene_formate_derselben_quelle_klingen_gleich() {
    // Gleicher Anfang: WAV, AIFF und FLAC sind verlustfrei aus derselben Quelle (16 bzw. 24 bit) — die ersten 0,9 s
    // stimmen bis auf die Rundung überein (C2: Grenze kleiner als jeder Formatfehler, z. B. vertauschte Bytes).
    let wav = dekodieren(&datei("piano-stereo-44k.wav"), true).unwrap();
    for n in ["piano-stereo-44k.aiff", "piano-stereo-44k.flac"] {
        let b = dekodieren(&datei(n), true).unwrap();
        let n_cmp = 44_100 * 9 / 10 * 2;
        let abw = wav.daten[..n_cmp]
            .iter()
            .zip(&b.daten[..n_cmp])
            .fold(0.0f32, |m, (x, y)| m.max((x - y).abs()));
        assert!(abw < 2.0 / 32_768.0, "{n}: Abweichung {abw}");
    }
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn laengere_datei_wird_nach_30_s_abgeschnitten_kuerzere_bleibt_ganz() {
    use motor::samples::{MAX_S, importieren};
    // 32 s MP3, 22,05 kHz Mono (afinfo: 31,97 s; ffprobe duration 32,0 s).
    let (rate, daten, ab) = importieren(&datei("lang-32s.mp3")).expect("lesbar");
    assert!(ab);
    assert_eq!(rate, 22_050);
    assert_eq!(daten.len() / 2, (MAX_S * 22_050.0) as usize);
    // Ausgeblendet: der letzte Frame ist still.
    assert_eq!(daten[daten.len() - 1], 0.0);
    let (rate, daten, ab) = importieren(&datei("piano-stereo-44k.mp3")).expect("lesbar");
    assert!(!ab && rate == 44_100 && daten.len() / 2 == 57_330);
    // Keine Audiodatei → Fehler statt Absturz.
    assert!(importieren(&datei("../../import.rs")).is_err());
}

/// Gegenprüfung Lauf 15, Befund 5: Von einer langen Datei liest der Import nur die ersten 30 s (plus höchstens ein
/// Paket), statt sie ganz in den Speicher zu dekodieren.
#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn import_liest_nur_so_viel_wie_gebraucht() {
    use motor::dekoder::dekodieren_bis;
    let ganz = dekodieren(&datei("lang-32s.mp3"), true).unwrap();
    let teil = dekodieren_bis(&datei("lang-32s.mp3"), true, Some(2.0)).unwrap();
    assert!(ganz.frames() > 30 * 22_050, "{}", ganz.frames());
    assert!(
        (2 * 22_050..=2 * 22_050 + 1152).contains(&teil.frames()),
        "{}",
        teil.frames()
    );
    // Der gelesene Anfang ist derselbe.
    assert_eq!(teil.daten[..2 * 22_050 * 2], ganz.daten[..2 * 22_050 * 2]);
}
