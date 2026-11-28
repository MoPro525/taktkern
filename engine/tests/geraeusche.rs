//! Lauf 13 (B40, Regeln B8–B12) · Bediengeräusche im Motor: echte Aufnahmen aus `assets/klaenge/bediengeraeusche/`,
//! eigener Bus hinter dem Limiter, unabhängig vom Master, nie im Export, nicht in der Pegelanzeige.

use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, alle_laden};
use motor::export;
use motor::geraeusche::{Bank, Einzel, Ereignis, SAETZE};
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::sequencer::Step;

const RATE: u32 = 48_000;

fn bank() -> Arc<Bank> {
    let ordner =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/bediengeraeusche");
    Arc::new(Bank::laden(&ordner).expect("Bediengeräusche ladbar"))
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

fn spitze(d: &[f32]) -> f32 {
    d.iter().fold(0.0f32, |a, &b| a.max(b.abs()))
}

#[test]
fn willis_auswahl_ist_vollstaendig_geladen() {
    let b = bank();
    // taste 1, regler 4, rad 4, schieber 3, hebel 3, pad 3, gleiten 1, motor 2 (auswahl.json)
    let anzahl: Vec<usize> = (0..SAETZE.len()).map(|i| b.satz(i).len()).collect();
    assert_eq!(anzahl, vec![1, 4, 4, 3, 3, 3, 1, 2]);
    for (i, name) in SAETZE.iter().enumerate() {
        for a in b.satz(i) {
            assert!(
                a.len() > 1_000 && spitze(a) > 0.01 && spitze(a) < 1.0,
                "{name}"
            );
        }
    }
}

fn mit_bank() -> (Steuerung, Motor) {
    let (mut st, m) = neu(RATE);
    st.senden(Befehl::GeraeuschBank(bank())).ok();
    st.senden(Befehl::GeraeuschPegel(0.3)).ok();
    (st, m)
}

#[test]
fn jedes_ereignis_klingt_unabhaengig_vom_master_und_nicht_in_der_pegelanzeige() {
    for e in [
        Ereignis::Einzel(Einzel::Taste),
        Ereignis::Einzel(Einzel::Regler),
        Ereignis::Einzel(Einzel::Rad),
        Ereignis::Einzel(Einzel::Schieber),
        Ereignis::Einzel(Einzel::HebelAn),
        Ereignis::Einzel(Einzel::HebelAus),
        Ereignis::Einzel(Einzel::Pad),
        Ereignis::Gleiten(1.0),
        Ereignis::Motor(true),
    ] {
        let (mut st, mut m) = mit_bank();
        // Master-Regler ganz zu: die Musik schweigt, die Mechanik nicht (Regel B11).
        st.senden(Befehl::Master(0.0)).ok();
        st.senden(Befehl::Geraeusch(e)).ok();
        let d = laufen(&mut m, 9_600);
        assert!(
            spitze(&d) > 0.002,
            "{e:?} klingt bei Master 0: {}",
            spitze(&d)
        );
        assert!(spitze(&d) < 0.5, "{e:?} leise ab Werk: {}", spitze(&d));
        let p = st.status.pegel_abholen();
        assert_eq!(
            (p.links, p.rechts),
            (0.0, 0.0),
            "{e:?}: nicht in der Summenanzeige"
        );
    }
}

#[test]
fn setup_aus_ist_still_lauter_ist_lauter() {
    let (mut st, mut m) = mit_bank();
    st.senden(Befehl::GeraeuschPegel(0.0)).ok();
    st.senden(Befehl::Geraeusch(Ereignis::Einzel(Einzel::Regler)))
        .ok();
    assert_eq!(spitze(&laufen(&mut m, 4_800)), 0.0, "AUS");
    let laut = |p: f32| {
        let (mut st, mut m) = mit_bank();
        st.senden(Befehl::GeraeuschPegel(p)).ok();
        st.senden(Befehl::Geraeusch(Ereignis::Einzel(Einzel::Regler)))
            .ok();
        spitze(&laufen(&mut m, 4_800))
    };
    assert!(laut(0.9) > 2.5 * laut(0.3));
}

#[test]
fn gleiten_und_motor_enden_wenn_der_schieber_steht() {
    let (mut st, mut m) = mit_bank();
    st.senden(Befehl::Geraeusch(Ereignis::Gleiten(0.8))).ok();
    st.senden(Befehl::Geraeusch(Ereignis::Motor(true))).ok();
    let lauf = laufen(&mut m, 48_000);
    assert!(
        spitze(&lauf[2 * 40_000..]) > 0.001,
        "klingt nach 1 s noch (Schleife)"
    );
    st.senden(Befehl::Geraeusch(Ereignis::Gleiten(0.0))).ok();
    st.senden(Befehl::Geraeusch(Ereignis::Motor(false))).ok();
    let nach = laufen(&mut m, 24_000);
    assert!(spitze(&nach[2 * 12_000..]) < 1e-4, "steht = still");
}

#[test]
fn export_ist_bitgleich_mit_und_ohne_bediengeraeusche() {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids = vec!["fischer-tr808-kit/r808-kick".to_string()];
    let k = alle_laden(&bib, &ids).expect("ladbar");
    let lied = |geraeusche: bool| {
        let (mut st, mut m) = neu(RATE);
        let mut b = vec![
            Befehl::Klang {
                teil: None,
                spur: 0,
                klang: Some(k[&ids[0]].clone()),
            },
            Befehl::TeilLaenge {
                teil: 0,
                sechzehntel: 16.0,
            },
        ];
        for i in (0..16).step_by(4) {
            b.push(Befehl::Step {
                teil: 0,
                spur: 0,
                index: i,
                step: Some(Step {
                    toene: 60.into(),
                    velo: 110,
                    chance: 100,
                    ratchet: 1,
                    ..Default::default()
                }),
            });
        }
        b.push(Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        });
        if geraeusche {
            // Jemand bedient während des Exports: alle Arten, auch Dauerklänge.
            b.push(Befehl::GeraeuschBank(bank()));
            b.push(Befehl::GeraeuschPegel(1.0));
            b.push(Befehl::Geraeusch(Ereignis::Einzel(Einzel::Taste)));
            b.push(Befehl::Geraeusch(Ereignis::Einzel(Einzel::Pad)));
            b.push(Befehl::Geraeusch(Ereignis::Gleiten(1.0)));
            b.push(Befehl::Geraeusch(Ereignis::Motor(true)));
        }
        export::befehle_geben(&mut st, &mut m, b);
        export::rendern(&mut st, &mut m)
    };
    let ohne = lied(false);
    assert!(spitze(&ohne) > 0.1, "die Musik klingt");
    assert_eq!(
        ohne,
        lied(true),
        "Export bitgleich mit und ohne Bediengeräusche (Regel B12)"
    );
}
