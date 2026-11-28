//! Lauf 10, T5 · Vorhören aus den Listen (B19): ein Klang, der keiner Spur gehört, auf der eigenen Vorhör-Stimme.
//! Drei Messungen wie für jeden neuen Klang-Baustein (FEHLER.md Nr. 59, 74, 80): Pegel (Ober- und Untergrenze, gegen
//! denselben Klang auf einer Spur in Grundstellung), Dauer und Stopp (gekappt, Ausklang, PLAY-Stopp), still (Master 0,
//! nach dem Ende genau 0, ohne Vorhören bitgleich).

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, alle_laden};
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::stimme::Anschlag;

const RATE: u32 = 48_000;

fn klaenge() -> HashMap<String, Arc<Klang>> {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = [
        "fischer-tr808-kit/r808-kick",
        "ms-jx8p-dark-pad",
        "ms-sh2-acid-bass",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    alle_laden(&bib, &ids).expect("ladbar")
}

fn laufen(m: &mut Motor, frames: usize) -> Vec<f32> {
    let mut alles = Vec::with_capacity(frames * 2);
    let mut out = vec![0.0f32; 256 * 2];
    while alles.len() < frames * 2 {
        m.rendern(&mut out);
        alles.extend_from_slice(&out);
    }
    alles.truncate(frames * 2);
    alles
}

fn spitze(x: &[f32]) -> f32 {
    x.iter().fold(0.0f32, |a, v| a.max(v.abs()))
}

fn db(a: f32, b: f32) -> f32 {
    20.0 * (a / b).log10()
}

fn vorhoeren(st: &mut Steuerung, k: &Arc<Klang>, ton: u8, dauer_s: f32) {
    st.senden(Befehl::VorhoerKlang {
        klang: k.clone(),
        ton,
        velo: 100,
        dauer_s,
    })
    .ok();
}

/// Derselbe Klang auf Spur 0 in Grundstellung der App (LAUTST. 80 → 0,64), gleich lang angeschlagen.
fn auf_spur(k: &Arc<Klang>, ton: u8, dauer_s: f32, frames: usize) -> Vec<f32> {
    let (mut st, mut m) = neu(RATE);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(k.clone()),
    })
    .ok();
    st.senden(Befehl::Lautstaerke {
        teil: None,
        spur: 0,
        wert: 0.64,
    })
    .ok();
    st.senden(Befehl::NoteAn {
        a: Anschlag {
            spur: 0,
            ton,
            velo: 100,
            dauer: Some((dauer_s * RATE as f32) as u64),
        },
        gleiten_s: 0.0,
    })
    .ok();
    laufen(&mut m, frames)
}

#[test]
fn vorhoeren_pegel_wie_eine_spur_in_grundstellung_fuer_schlag_und_melodie() {
    let k = klaenge();
    for (id, ton, dauer) in [
        ("fischer-tr808-kit/r808-kick", 60, 2.0),
        ("ms-jx8p-dark-pad", 57, 0.6),
        ("ms-sh2-acid-bass", 45, 0.6),
    ] {
        let (mut st, mut m) = neu(RATE);
        vorhoeren(&mut st, &k[id], ton, dauer);
        let vor = laufen(&mut m, RATE as usize);
        let spur = auf_spur(&k[id], ton, dauer, RATE as usize);
        let (a, b) = (spitze(&vor), spitze(&spur));
        // Untergrenze: es klingt überhaupt (FEHLER 80); Obergrenze und Nähe: so laut wie die Spur (±1 dB).
        assert!(a > 0.05, "{id}: Vorhören zu leise ({a})");
        assert!(
            db(a, b).abs() < 1.0,
            "{id}: Vorhören {a} gegen Spur {b} ({:.2} dB)",
            db(a, b)
        );
        // Master wirkt: 25 % und 10 % verhalten sich proportional (FEHLER 74).
        for master in [0.25f32, 0.1] {
            let (mut st, mut m) = neu(RATE);
            st.senden(Befehl::Master(master)).ok();
            vorhoeren(&mut st, &k[id], ton, dauer);
            let c = spitze(&laufen(&mut m, RATE as usize));
            assert!(
                (c / a / master - 1.0).abs() < 0.02,
                "{id}: Master {master} → {c} statt {}",
                a * master
            );
        }
    }
}

#[test]
fn vorhoeren_dauer_gekappt_ausklang_und_stopp() {
    let k = klaenge();
    let pad = &k["ms-jx8p-dark-pad"];
    // Melodie: 0,6 s, dann der Ausklang des Klangs — nach 0,6 s + Ausklang + Rand ist es still, nicht nach 5 s.
    let (mut st, mut m) = neu(RATE);
    vorhoeren(&mut st, pad, 57, 0.6);
    let a = laufen(&mut m, 4 * RATE as usize);
    let ende = 0.6 + pad.ausklang + 0.05;
    let nach = &a[(ende * RATE as f32) as usize * 2..];
    assert!(
        spitze(&a[..RATE as usize * 2]) > 0.05,
        "klingt in der ersten Sekunde"
    );
    assert!(nach.iter().all(|x| *x == 0.0), "nach {ende:.2} s still");
    // Dauerbetrieb: viele Vorhör-Wechsel hintereinander (schnelles Weiterdrehen, nur der letzte klingt) — die beiden
    // Stimmen reichen, nichts wächst, am Ende klingt nur der letzte Klang aus.
    let (mut st, mut m) = neu(RATE);
    for i in 0..200 {
        vorhoeren(
            &mut st,
            if i % 2 == 0 {
                pad
            } else {
                &k["ms-sh2-acid-bass"]
            },
            45 + (i % 12) as u8,
            0.6,
        );
        laufen(&mut m, 512);
        // Müll abholen wie die App (Wächter).
        st.aufraeumen();
    }
    let rest = laufen(&mut m, 3 * RATE as usize);
    assert!(
        spitze(&rest[..RATE as usize / 4]) > 0.01,
        "der letzte klingt"
    );
    assert!(
        rest[2 * RATE as usize * 2..].iter().all(|x| *x == 0.0),
        "danach still"
    );
    // PLAY-Stopp blendet auch das Vorhören aus.
    let (mut st, mut m) = neu(RATE);
    vorhoeren(&mut st, &k["fischer-tr808-kit/r808-kick"], 60, 2.0);
    laufen(&mut m, 2_048);
    st.senden(Befehl::Stopp).ok();
    let b = laufen(&mut m, RATE as usize / 2);
    assert!(
        b[(RATE as usize / 20) * 2..].iter().all(|x| *x == 0.0),
        "50 ms nach Stopp still"
    );
}

#[test]
fn vorhoeren_still_bei_master_null_und_ohne_vorhoeren_unveraendert() {
    let k = klaenge();
    let (mut st, mut m) = neu(RATE);
    st.senden(Befehl::Master(0.0)).ok();
    vorhoeren(&mut st, &k["fischer-tr808-kit/r808-kick"], 60, 2.0);
    assert!(
        laufen(&mut m, RATE as usize).iter().all(|x| *x == 0.0),
        "Master 0 = still"
    );
    // Ein Vorhören, das vorbei ist, ändert am Stück kein Bit: dieselbe Note danach klingt wie ohne Vorhören.
    let bass = &k["ms-sh2-acid-bass"];
    let danach = |mit_vorhoeren: bool| {
        let (mut st, mut m) = neu(RATE);
        st.senden(Befehl::Klang {
            teil: None,
            spur: 0,
            klang: Some(bass.clone()),
        })
        .ok();
        st.senden(Befehl::Lautstaerke {
            teil: None,
            spur: 0,
            wert: 0.64,
        })
        .ok();
        if mit_vorhoeren {
            vorhoeren(&mut st, &k["fischer-tr808-kit/r808-kick"], 60, 0.3);
        }
        let vorher = laufen(&mut m, 3 * RATE as usize);
        st.aufraeumen();
        st.senden(Befehl::NoteAn {
            a: Anschlag {
                spur: 0,
                ton: 45,
                velo: 100,
                dauer: Some(RATE as u64 / 2),
            },
            gleiten_s: 0.0,
        })
        .ok();
        (spitze(&vorher), laufen(&mut m, RATE as usize))
    };
    let (still, ohne) = danach(false);
    let (vor, mit) = danach(true);
    assert_eq!(still, 0.0);
    assert!(vor > 0.05, "das Vorhören hat geklungen");
    assert!(spitze(&ohne) > 0.05);
    assert_eq!(mit, ohne);
}
