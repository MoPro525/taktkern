//! Beschädigte Audiodateien (IMPORTIEREN, eigene Samples, Takes) dürfen nur einen Fehler oder ein kürzeres Ergebnis
//! liefern, nie eine Panik: Das Release-Profil hat `panic = "abort"`, eine Panik im Dekoder beendete die App. Hier
//! werden die echten Import-Dateien (`daten/import/`) abgeschnitten und mit festen Mustern überschrieben; dazu MP4-Kästen
//! mit unsinnigen Größen. Im Test-Profil sind Überlaufprüfungen an, ein ungeprüftes Rechnen fiele hier auf.

use std::path::PathBuf;

use motor::dekoder::{dekodieren_bis, editliste, itunes_schnitt};

const DATEIEN: [&str; 9] = [
    "piano-stereo-44k.wav",
    "piano-mono-48k.wav",
    "piano-stereo-44k.aiff",
    "piano-mono-48k.aiff",
    "piano-stereo-44k.mp3",
    "piano-mono-48k.mp3",
    "piano-stereo-44k.m4a",
    "piano-stereo-44k.flac",
    "piano-mono-48k.flac",
];

fn original(n: &str) -> Vec<u8> {
    let pfad = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests/daten/import")
        .join(n);
    std::fs::read(&pfad).unwrap_or_else(|e| panic!("{}: {e}", pfad.display()))
}

/// Fester Zufall (für jede Datei und Runde dieselbe Folge), damit ein Befund wiederholbar ist.
struct Zufall(u64);
impl Zufall {
    fn naechste(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
}

/// Schreibt die Bytes unter der Endung der Datei in einen eigenen Ordner und dekodiert sie wie IMPORTIEREN (30 s).
/// Ob ein Fehler oder Audio herauskommt, ist gleich; es zählt, dass der Aufruf zurückkommt.
fn dekodiert_ohne_panik(ordner: &std::path::Path, name: &str, bytes: &[u8]) {
    let pfad = ordner.join(name);
    std::fs::write(&pfad, bytes).expect("Testdatei schreiben");
    if let Ok(a) = dekodieren_bis(&pfad, true, Some(30.0)) {
        assert_eq!(a.daten.len() % 2, 0, "{name}: Stereo bleibt verschachtelt");
    }
}

fn ordner(test: &str) -> PathBuf {
    let o = std::env::temp_dir().join(format!("groovebox-kaputt-{test}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&o);
    std::fs::create_dir_all(&o).expect("Testordner");
    o
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn abgeschnittene_dateien_ergeben_hoechstens_einen_fehler() {
    let o = ordner("schnitt");
    for n in DATEIEN {
        let d = original(n);
        // Kopf, Mitte, kurz vor dem Ende; dazu jede Länge der ersten 64 Bytes (dort stehen die Größenfelder).
        let mut laengen: Vec<usize> = (0..64.min(d.len())).collect();
        laengen.extend([100, 512, 4096, d.len() / 4, d.len() / 2, d.len() - 1]);
        for l in laengen {
            dekodiert_ohne_panik(&o, n, &d[..l.min(d.len())]);
        }
    }
    let _ = std::fs::remove_dir_all(&o);
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn ueberschriebene_dateien_ergeben_hoechstens_einen_fehler() {
    let o = ordner("muster");
    for (i, n) in DATEIEN.iter().enumerate() {
        let d = original(n);
        let mut z = Zufall(0x9E37_79B9_7F4A_7C15 ^ (i as u64 + 1));
        for runde in 0..40 {
            let mut k = d.clone();
            // Die ersten Runden treffen den Kopf (Kästen, Größen, Raten), die späteren die ganze Datei.
            let bereich = if runde < 20 {
                256.min(k.len())
            } else {
                k.len()
            };
            for _ in 0..1 + runde % 8 {
                let ort = (z.naechste() as usize) % bereich;
                let wert = [0x00, 0xFF, 0x7F, 0x80][(z.naechste() % 4) as usize];
                let breite = 1 + (z.naechste() as usize) % 8;
                for b in k.iter_mut().skip(ort).take(breite) {
                    *b = wert;
                }
            }
            dekodiert_ohne_panik(&o, n, &k);
        }
    }
    let _ = std::fs::remove_dir_all(&o);
}

#[test]
fn unsinn_unter_jeder_endung_ergibt_einen_fehler() {
    let o = ordner("unsinn");
    let mut z = Zufall(42);
    let rauschen: Vec<u8> = (0..4096).map(|_| z.naechste() as u8).collect();
    for endung in ["wav", "aiff", "mp3", "m4a", "flac", "txt"] {
        for (art, bytes) in [
            ("leer", &[][..]),
            ("rauschen", &rauschen[..]),
            ("einsen", &[0xFF; 512][..]),
        ] {
            let name = format!("{art}.{endung}");
            let pfad = o.join(&name);
            std::fs::write(&pfad, bytes).expect("Testdatei schreiben");
            let _ = dekodieren_bis(&pfad, true, Some(30.0));
        }
    }
    let _ = std::fs::remove_dir_all(&o);
}

/// Ein MP4-Kasten: Größe (4), Typ (4), Inhalt.
fn kasten(typ: &[u8; 4], inhalt: &[u8]) -> Vec<u8> {
    let mut k = ((inhalt.len() + 8) as u32).to_be_bytes().to_vec();
    k.extend_from_slice(typ);
    k.extend_from_slice(inhalt);
    k
}

#[test]
fn mp4_kaesten_mit_unsinnigen_groessen() {
    // 64-Bit-Größe nahe am Maximum: `o + groesse` liefe über.
    let mut riesig = 1u32.to_be_bytes().to_vec();
    riesig.extend_from_slice(b"moov");
    riesig.extend_from_slice(&u64::MAX.to_be_bytes());
    riesig.extend_from_slice(&[0; 32]);
    assert_eq!(editliste(&riesig), None);
    // Größe kleiner als der Kopf und Größe über das Ende hinaus.
    for groesse in [0u32, 1, 4, 7, 9999] {
        let mut k = groesse.to_be_bytes().to_vec();
        k.extend_from_slice(b"moov");
        k.extend_from_slice(&[0; 8]);
        let _ = editliste(&k);
    }
    // Edit-List (Version 1) mit einer Dauer, die mal Takt der Spur nicht in 64 Bit passt: kein Schnitt statt Überlauf.
    let mut mvhd = vec![0u8; 24];
    mvhd[12..16].copy_from_slice(&1000u32.to_be_bytes());
    let mut mdhd = vec![0u8; 24];
    mdhd[12..16].copy_from_slice(&48_000u32.to_be_bytes());
    let mut elst = vec![1u8, 0, 0, 0];
    elst.extend_from_slice(&1u32.to_be_bytes());
    elst.extend_from_slice(&u64::MAX.to_be_bytes());
    elst.extend_from_slice(&2112u64.to_be_bytes());
    let trak = [
        kasten(b"mdia", &kasten(b"mdhd", &mdhd)),
        kasten(b"edts", &kasten(b"elst", &elst)),
    ]
    .concat();
    let moov = kasten(
        b"moov",
        &[kasten(b"mvhd", &mvhd), kasten(b"trak", &trak)].concat(),
    );
    assert_eq!(editliste(&moov), None);
    // Dieselbe Liste mit vernünftiger Dauer wird gelesen (der Aufbau des Tests stimmt also).
    let mut gut = elst.clone();
    gut[8..16].copy_from_slice(&1000u64.to_be_bytes());
    let trak = [
        kasten(b"mdia", &kasten(b"mdhd", &mdhd)),
        kasten(b"edts", &kasten(b"elst", &gut)),
    ]
    .concat();
    let moov = kasten(
        b"moov",
        &[kasten(b"mvhd", &mvhd), kasten(b"trak", &trak)].concat(),
    );
    let schnitt = editliste(&moov).expect("lesbare Edit-List");
    assert_eq!((schnitt.vorlauf, schnitt.laenge), (2112, Some(48_000)));
}

#[test]
fn itunes_eintrag_mit_unsinn() {
    // Name ohne Kasten `data`, `data` am Anfang, Größe über das Ende hinaus, Text ohne Hex-Zahlen.
    assert_eq!(itunes_schnitt(b"iTunSMPB"), None);
    assert_eq!(itunes_schnitt(b"iTunSMPBdata"), None);
    let mut d = b"iTunSMPB".to_vec();
    d.extend_from_slice(&u32::MAX.to_be_bytes());
    d.extend_from_slice(b"data");
    d.extend_from_slice(&[0; 8]);
    d.extend_from_slice(b" 00000000 00000840 000001CA");
    assert_eq!(itunes_schnitt(&d), None);
    let mut d = b"iTunSMPB".to_vec();
    d.extend_from_slice(&28u32.to_be_bytes());
    d.extend_from_slice(b"data");
    d.extend_from_slice(&[0; 8]);
    d.extend_from_slice(b"kein hex!");
    assert_eq!(itunes_schnitt(&d), None);
}
