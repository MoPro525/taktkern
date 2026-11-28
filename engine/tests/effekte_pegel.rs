//! Lauf 12 (Gegenprüfung, Befund 13; FEHLER 59): Klang-Gate der pegelabhängigen neuen Effekte mit echten Klängen der
//! Bibliothek bei 100 %, 25 % und 10 % Lautstärke — nichts übersteuert, leise bleibt leiser, Stopp wird still.

use std::path::PathBuf;

use motor::bibliothek::{Bibliothek, alle_laden};
use motor::motor::{Befehl, neu};
use motor::sequencer::Step;

fn spitze(d: &[f32]) -> f32 {
    d.iter().fold(0.0, |a, x| a.max(x.abs()))
}

#[test]
fn tape_telefon_rueckwaerts_hall_bei_drei_pegeln() {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = [
        "fischer-tr808-kit/r808-snare",
        "ms-jx8p-dark-pad",
        "ms-sh2-acid-bass",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    let k = alle_laden(&bib, &ids).expect("ladbar");
    let presets = motor::effekte::presets();
    let nr = |n: &str| presets.iter().position(|p| p.name == n).expect(n) as u8;
    for (preset, klang, ton) in [
        ("Tape", "ms-sh2-acid-bass", 36u8),
        ("Phone", "ms-jx8p-dark-pad", 60),
        ("Reverse Reverb", "fischer-tr808-kit/r808-snare", 60),
    ] {
        let mut spitzen = Vec::new();
        for pegel in [1.0f32, 0.25, 0.1] {
            let (mut st, mut m) = neu(48_000);
            st.senden(Befehl::Tempo(120.0)).ok();
            st.senden(Befehl::Klang {
                teil: None,
                spur: 1,
                klang: Some(k[klang].clone()),
            })
            .ok();
            st.senden(Befehl::Lautstaerke {
                teil: None,
                spur: 1,
                wert: pegel,
            })
            .ok();
            st.senden(Befehl::Kette {
                teil: None,
                spur: 1,
                plaetze: [(Some(nr(preset)), 1.0), (None, 1.0), (None, 1.0)],
            })
            .ok();
            for i in [4usize, 12] {
                let s = Step {
                    toene: ton.into(),
                    laenge: 4,
                    velo: 127,
                    chance: 100,
                    ..Default::default()
                };
                st.senden(Befehl::Step {
                    teil: 0,
                    spur: 1,
                    index: i,
                    step: Some(s),
                })
                .ok();
            }
            st.senden(Befehl::Hoerbar {
                teil: 0,
                maske: 0xFFFF,
            })
            .ok();
            st.senden(Befehl::Start).ok();
            let mut s = 0f32;
            let mut out = vec![0.0f32; 512 * 2];
            for _ in 0..(6 * 48_000 / 512) {
                m.rendern(&mut out);
                s = s.max(spitze(&out));
            }
            st.senden(Befehl::Halt).ok();
            let mut nach = 0f32;
            for b in 0..(12 * 48_000 / 512) {
                m.rendern(&mut out);
                if b > 10 * 48_000 / 512 {
                    nach = nach.max(spitze(&out));
                }
            }
            assert!(s <= 1.0 && s > 0.0, "{preset} bei {pegel}: {s}");
            assert!(nach < 1e-4, "{preset} bei {pegel}: nach Stopp noch {nach}");
            spitzen.push(s);
        }
        assert!(
            spitzen[0] > spitzen[1] && spitzen[1] > spitzen[2],
            "{preset}: {spitzen:?}"
        );
    }
}
