//! Render-Nachweis für den Kodier-Vorlauf an den Schleifennähten (Übernahme-Liste L6 und Gegenlese).
//!
//! 1. Lage der Schleifenpunkte: Für jede geschleifte Stützstelle wird gemessen, wie gut die Umgebung von
//!    `loopEnd` zu der von `loopStart` passt (±16 Frames, Fehler relativ zum Signal in dB) — und zwar nicht nur an
//!    den angegebenen Punkten, sondern für jeden gemeinsamen Versatz δ von −3000 bis +3000 Frames. Gemittelt über
//!    alle Stützstellen hat diese Kurve ihr Minimum genau dort, wo die Punkte im Klang liegen. Mit entferntem
//!    Vorlauf (so lädt die App) liegt es bei δ ≈ 0; mit stehengelassenem bei δ ≈ +2112. Die einzelne Stützstelle
//!    sagt wenig (stationäre Klänge passen an vielen Stellen), der Mittelwert über alle ist eindeutig.
//! 2. Wiedergabe: Die echte Sampler-Stimme springt an `loopEnd` genau auf `loopStart` (Sample für Sample).
//!
//! Der Test kippt, wenn der Schnitt fehlt (Minimum wandert nach +2112) oder die Stimme falsch springt.

use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang};
use motor::dekoder::dekodieren;
use motor::stimme::{Anschlag, Stimme};

const W: i64 = 16;
const BEREICH: i64 = 3000;

fn naht(d: &[f32], ls: i64, le: i64) -> f64 {
    let (mut e, mut r) = (0f64, 0f64);
    for k in -W..W {
        for c in 0..2 {
            let x = d[((le + k) * 2) as usize + c] as f64;
            let y = d[((ls + k) * 2) as usize + c] as f64;
            e += (x - y).powi(2);
            r += x * x;
        }
    }
    10.0 * (e / r.max(1e-20)).log10()
}

/// Mittlere Naht-Kennzahl je Versatz δ über alle Stützstellen; Rückgabe: (δ des Minimums, Mittel bei δ=0,
/// Anzahl, schlechteste einzelne Naht bei δ=0).
fn kurve(zonen: &[(Vec<f32>, usize, usize)]) -> (i64, f64, usize, f64) {
    let mut summe = vec![0f64; (2 * BEREICH + 1) as usize];
    let mut n = 0;
    let mut schlechteste = f64::MIN;
    for (d, ls, le) in zonen {
        let frames = (d.len() / 2) as i64;
        let (ls, le) = (*ls as i64, *le as i64);
        if ls - BEREICH - W < 0 || le + BEREICH + W >= frames {
            continue;
        }
        n += 1;
        schlechteste = schlechteste.max(naht(d, ls, le));
        for (i, s) in summe.iter_mut().enumerate() {
            let delta = i as i64 - BEREICH;
            *s += naht(d, ls + delta, le + delta);
        }
    }
    let min = (0..summe.len())
        .min_by(|a, b| summe[*a].total_cmp(&summe[*b]))
        .unwrap_or(0);
    (
        min as i64 - BEREICH,
        summe[BEREICH as usize] / n as f64,
        n,
        schlechteste,
    )
}

#[test]
fn schleifenpunkte_liegen_nur_mit_entferntem_vorlauf_richtig() {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let (mut mit, mut ohne) = (Vec::new(), Vec::new());
    for ins in &bib.verzeichnis.instruments {
        if !ins.notes.iter().any(|n| n.loop_start.is_some()) {
            continue;
        }
        let klang = bib.laden(&ins.id).expect("ladbar");
        for (zone, n) in klang.zonen.iter().zip(&ins.notes) {
            let Some((ls, le)) = zone.schleife else {
                continue;
            };
            mit.push((zone.stereo().into_owned(), ls, le));
            let roh = dekodieren(&bib.ordner.join(&n.file), false).expect("lesbar");
            ohne.push((roh.daten, ls, le));
        }
    }
    // 348 aus 019, Runde 23: 102 dazu (Wow-Bass, Wobble-Bass, drei Flächen, zwei Leads); XMAS-Update 1.2.0: 36 dazu
    // (Okarina 11, Piccolo 5, Weingläser 5, Chor 2, Mundharmonika 13)
    assert_eq!(
        mit.len(),
        486,
        "alle geschleiften Stützstellen der Bibliothek"
    );
    let (min_mit, wert_mit, n, schlechteste) = kurve(&mit);
    let (min_ohne, wert_ohne, _, _) = kurve(&ohne);
    println!(
        "{n} Nähte · Minimum mit Schnitt bei δ={min_mit} ({wert_mit:.1} dB an den Punkten), \
         ohne Schnitt bei δ={min_ohne} ({wert_ohne:.1} dB an den Punkten); schlechteste einzelne Naht mit Schnitt \
         {schlechteste:.1} dB (eigenes Maß: ±16 Frames Umgebung, nicht vergleichbar mit dem 019-Wert)"
    );
    assert!(
        min_mit.abs() <= 2,
        "mit Schnitt passen die Punkte, wo sie stehen (δ={min_mit})"
    );
    assert!(
        (min_ohne - 2112).abs() <= 2,
        "ohne Schnitt sitzen sie 2112 Frames daneben (δ={min_ohne})"
    );
    assert!(
        wert_ohne - wert_mit > 3.0,
        "{wert_mit:.1} gegen {wert_ohne:.1} dB"
    );
}

#[test]
fn die_stimme_springt_an_loopend_genau_auf_loopstart() {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let klang = bib.laden("ms-jx8p-dark-pad").expect("ladbar");
    let zone = klang.zonen[0].clone();
    let (ls, le) = zone.schleife.expect("geschleift");
    let mut s = Stimme::default();
    let a = Anschlag {
        spur: 0,
        ton: zone.midi,
        velo: 127,
        dauer: None,
    };
    s.anschlagen(
        Arc::new(Klang {
            zonen: vec![zone.clone()],
            ..klang.clone()
        }),
        a,
        zone.rate,
        1,
    );
    let mut out = vec![0.0f32; (le + 64) * 2];
    s.rendern(&mut out, 1.0);
    assert_eq!(
        &out[(le - 64) * 2..le * 2],
        &zone.stereo()[(le - 64) * 2..le * 2],
        "vor der Naht: die Datei"
    );
    assert_eq!(
        &out[le * 2..(le + 64) * 2],
        &zone.stereo()[ls * 2..(ls + 64) * 2],
        "nach der Naht: ab loopStart"
    );
}
