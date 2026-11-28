//! Lauf 15 (B33, Regel 11; FEHLER C4, K8): Der Art-Vorschlag eigener Samples (`samples::art_vorschlagen`) über die
//! ganze Bibliothek gemessen — jede Zone jedes Instruments (Ton bekannt: `notes[].midi`) und jedes Kit- und FX-Teil —,
//! dazu gesprochenes Wort (`daten/art/sprache*.m4a`: macOS-Sprachausgabe „Anna“ und „Eddy“, `say` → `afconvert`; eine
//! echte Mikro-Aufnahme gibt es im Repo nicht, die prüft Willi am iPhone). Erwartung: Instrumente MELODIE mit dem
//! Grundton der Zone (±1 Halbton), Schläge (Kick, Snare, Hat, Clap, Perc, FX) und Sprache SCHLAG.
//!
//! Gemessen (Lauf 15, T6): Schläge 225/251 (Hat, Clap, FX bis auf einen Boom 100 %, Snare 45/46, Kick 36/45 — die
//! tonalen Hardstyle-Kicks werden MELODIE, Perc 67/82 — Conga, Agogo, Triangel klingen auf einem Ton), Instrumente
//! 1267/1413 Zonen mit Grundton ±1 (Bass 166/172, Tasten 107/124); Fehler vor allem kurze Plucks, tiefste Töne und
//! Oktavfehler bei Flächen mit Unterton. Die Grenzen unten liegen knapp unter dem gemessenen Stand: ein Rückschritt
//! fällt auf.

use std::collections::BTreeMap;
use std::path::PathBuf;

use motor::bibliothek::Bibliothek;
use motor::dekoder::dekodieren;
use motor::samples::{Art, art_vorschlagen};

fn ordner() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente")
}

/// (Gruppe, Datei, erwarteter Grundton oder `None` für SCHLAG)
fn faelle() -> Vec<(String, PathBuf, Option<u8>)> {
    let b = Bibliothek::oeffnen(&ordner()).expect("Verzeichnis");
    let mut v = Vec::new();
    for i in &b.verzeichnis.instruments {
        for n in &i.notes {
            v.push((
                format!("MELODIE {}", i.category),
                ordner().join(&n.file),
                Some(n.midi),
            ));
        }
        for t in &i.pieces {
            v.push((
                format!("SCHLAG {} {}", i.category, t.category),
                ordner().join(&t.file),
                None,
            ));
        }
    }
    v
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn art_vorschlag_ueber_die_ganze_bibliothek() {
    let f = faelle();
    let ergebnisse: Vec<Art> = std::thread::scope(|s| {
        let teile: Vec<_> = f
            .chunks(f.len().div_ceil(8))
            .map(|c| {
                s.spawn(move || {
                    c.iter()
                        .map(|(_, p, _)| {
                            let a = dekodieren(p, true).expect("dekodierbar");
                            art_vorschlagen(&a.daten, a.rate)
                        })
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        teile
            .into_iter()
            .flat_map(|t| t.join().expect("Faden"))
            .collect()
    });
    // Je Gruppe: Anzahl, richtig erkannt (Art und bei MELODIE der Grundton ±1).
    let mut gruppen: BTreeMap<String, (usize, usize, Vec<String>)> = BTreeMap::new();
    for ((g, p, ton), art) in f.iter().zip(&ergebnisse) {
        let e = gruppen.entry(g.clone()).or_default();
        e.0 += 1;
        let ok = match (ton, art) {
            (None, Art::Schlag) => true,
            (Some(t), Art::Melodie(m)) => m.abs_diff(*t) <= 1,
            _ => false,
        };
        if ok {
            e.1 += 1;
        } else if e.2.len() < 4 {
            e.2.push(format!(
                "{} → {art:?}",
                p.file_name().unwrap().to_string_lossy()
            ));
        }
    }
    let bericht: Vec<String> = gruppen
        .iter()
        .map(|(g, (n, ok, bsp))| format!("{g}: {ok}/{n} {bsp:?}"))
        .collect();
    println!("{}", bericht.join("\n"));
    let anteil = |praefix: &str| {
        let (n, ok) = gruppen
            .iter()
            .filter(|(g, _)| g.starts_with(praefix))
            .fold((0, 0), |a, (_, e)| (a.0 + e.0, a.1 + e.1));
        assert!(n > 0, "{praefix}: keine Fälle");
        ok as f32 / n as f32
    };
    // Willis Stichproben (Prompt T6): Kick, Snare, Bass, Piano, Sprache — und die ganze Menge (C4).
    for (gruppe, mindestens) in [
        ("SCHLAG Drums Kick", 0.75),
        ("SCHLAG Drums Snare", 0.95),
        ("SCHLAG Drums Hat", 0.95),
        ("SCHLAG Drums Clap", 0.95),
        ("MELODIE Bass", 0.92),
        ("MELODIE Synth Bass", 0.75),
        ("MELODIE Keys", 0.82),
        ("SCHLAG", 0.88),
        ("MELODIE", 0.88),
    ] {
        let a = anteil(gruppe);
        assert!(
            a >= mindestens,
            "{gruppe}: {a:.3} < {mindestens}\n{}",
            bericht.join("\n")
        );
    }
    for n in ["sprache.m4a", "sprache-2.m4a"] {
        let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("tests/daten/art")
            .join(n);
        let a = dekodieren(&p, true).expect("dekodierbar");
        assert_eq!(
            art_vorschlagen(&a.daten, a.rate),
            Art::Schlag,
            "{n}: Sprache ist kein Ton"
        );
    }
}
