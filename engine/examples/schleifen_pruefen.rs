//! Naht-Nachweis der Bibliotheks-Schleifen am Dekoder der App (Übernahme-Liste L6): lädt die genannten Klänge (ohne
//! Angabe alle mit Schleifen) genau so, wie der Motor sie lädt, und misst je Stützstelle, wie stark der Übergang
//! Schleifenende → Schleifenanfang von einem ungeschnittenen Verlauf abweicht. Schlechter als −20 dB gilt als Fehler
//! (Exit-Code ≠ 0). Ohne Angabe nur zur Übersicht: Die Schleifen aus 019 wurden dort per Rendern gemessen und sind
//! hier nicht nachgemessen freigegeben; der Exit-Code bewertet dann nichts.
//!
//! Aufruf: `cargo run -p groovebox-engine --example schleifen_pruefen -- [kennung …]`

use std::path::PathBuf;
use std::process::ExitCode;

use motor::bibliothek::{Bibliothek, Zone};

const GRENZE_DB: f64 = -20.0;
const K: usize = 64;

fn naht_db(z: &Zone, s: usize, e: usize) -> Option<f64> {
    let n = z.frames();
    if e + K >= n || s < K || e <= s {
        return None;
    }
    let wert = |i: usize, k: usize| z.daten[i * 2 + k] as f64;
    let (mut fehler_ende, mut fehler_anfang, mut energie) = (0.0, 0.0, 0.0);
    for k in 0..2 {
        for j in 0..2 * K {
            // gespielt: bis zum Ende, dann ab dem Schleifenanfang weiter
            let gespielt = if j < K {
                wert(e - K + j, k)
            } else {
                wert(s + j - K, k)
            };
            fehler_ende += (gespielt - wert(e - K + j, k)).powi(2);
            fehler_anfang += (gespielt - wert(s - K + j, k)).powi(2);
        }
        for i in s..e {
            energie += wert(i, k).powi(2);
        }
    }
    let sig = (energie / (2 * (e - s)) as f64).sqrt() + 1e-12;
    let besser = (fehler_ende.min(fehler_anfang) / (4 * K) as f64).sqrt();
    Some(20.0 * (besser / sig + 1e-12).log10())
}

fn main() -> ExitCode {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = match Bibliothek::oeffnen(&ordner) {
        Ok(b) => b,
        Err(e) => {
            eprintln!("Verzeichnis nicht lesbar: {e:?}");
            return ExitCode::FAILURE;
        }
    };
    let mut ids: Vec<String> = std::env::args().skip(1).collect();
    let uebersicht = ids.is_empty();
    if uebersicht {
        ids = bib
            .verzeichnis
            .instruments
            .iter()
            .filter(|i| i.notes.iter().any(|n| n.loop_start.is_some()))
            .map(|i| i.id.clone())
            .collect();
    }
    let mut schlecht = 0;
    for id in &ids {
        let klang = match bib.laden(id) {
            Ok(k) => k,
            Err(e) => {
                println!("{id}: nicht ladbar ({e:?})");
                schlecht += 1;
                continue;
            }
        };
        let mut schlechteste: Option<(u8, f64)> = None;
        let mut anzahl = 0;
        for z in &klang.zonen {
            let Some((s, e)) = z.schleife else { continue };
            anzahl += 1;
            match naht_db(z, s, e) {
                Some(db) => {
                    if schlechteste.is_none_or(|(_, b)| db > b) {
                        schlechteste = Some((z.midi, db));
                    }
                }
                None => {
                    println!(
                        "{id} Ton {}: Schleife außerhalb der Datei ({s}–{e} von {})",
                        z.midi,
                        z.frames()
                    );
                    schlecht += 1;
                }
            }
        }
        if let Some((ton, db)) = schlechteste {
            let ok = db < GRENZE_DB;
            if !ok {
                schlecht += 1;
            }
            println!(
                "{id}: {anzahl} Schleifen, schlechteste Naht {db:.1} dB bei Ton {ton}{}",
                if ok { "" } else { "  ← zu laut" }
            );
        } else {
            println!("{id}: keine Schleifen");
        }
    }
    if schlecht > 0 && !uebersicht {
        ExitCode::FAILURE
    } else {
        ExitCode::SUCCESS
    }
}
