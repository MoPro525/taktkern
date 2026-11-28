//! Klangmotor der Groovebox (Projekt 029). Reines Rust ohne Oberfläche und ohne Tauri, damit er unverändert auf
//! iPhone, Mac und später einem Raspberry Pi läuft.

pub mod arp;
pub mod aufnahme;
pub mod bibliothek;
pub mod dekoder;
pub mod effekte;
pub mod export;
pub mod formen;
pub mod formung;
pub mod fuzz;
pub mod geraeusche;
pub mod korn;
pub mod metronom;
pub mod motor;
pub mod pedale;
pub mod punchin;
pub mod samples;
pub mod sequencer;
pub mod stimme;
pub mod stimmfx;
pub mod takes;
pub mod tonhoehe;

/// Abtastrate, in der die Klangbibliothek vorliegt (AAC, 44,1 kHz).
pub const BIBLIOTHEK_RATE: u32 = 44_100;

/// Fehler beim Laden von Klängen. Alles, was von außen kommt (Dateien, Verzeichnis), endet hier statt im Absturz.
#[derive(Debug, Clone, PartialEq)]
pub enum Fehler {
    Datei(String, String),
    Dekodieren(String, String),
    Verzeichnis(String),
    Unbekannt(String),
}

impl std::fmt::Display for Fehler {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Fehler::Datei(p, e) => write!(f, "Datei {p}: {e}"),
            Fehler::Dekodieren(p, e) => write!(f, "Dekodieren {p}: {e}"),
            Fehler::Verzeichnis(e) => write!(f, "Klangverzeichnis: {e}"),
            Fehler::Unbekannt(id) => write!(f, "unbekannter Klang {id}"),
        }
    }
}

impl std::error::Error for Fehler {}

#[cfg(test)]
pub(crate) mod testhilfe {
    use std::path::PathBuf;

    /// Ordner der Klangbibliothek im Repo.
    pub fn klaenge() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vorlauf_wird_entfernt() {
        // afinfo: 253971 gültige Frames + 2112 Vorlauf + 941 Rest = 257024.
        let pfad = testhilfe::klaenge().join("fp-lately-bass/24.m4a");
        let mit = dekoder::dekodieren(&pfad, true).expect("lesbar");
        let ohne = dekoder::dekodieren(&pfad, false).expect("lesbar");
        println!("lückenlos {} roh {}", mit.frames(), ohne.frames());
        assert_eq!(mit.rate, BIBLIOTHEK_RATE);
        assert_eq!(ohne.frames(), 257_024);
        // Edit-List: 5759 ms bei Film-Zeitbasis 1000 → 253 972 Frames (afinfo zählt 253 971, Rundung in der Datei).
        assert!(
            (253_971..=253_972).contains(&mit.frames()),
            "{}",
            mit.frames()
        );
        // Der Anfang der lückenlosen Aufnahme ist Frame 2112 der rohen.
        assert_eq!(&mit.daten[..64], &ohne.daten[2112 * 2..2112 * 2 + 64]);
    }
}
