//! Lauf 12, T5 (B37, Regel D15; FEHLER 58): Hall und Echo sind jetzt einstellbar — ihre **Grundstellung** klingt genau
//! wie vorher. Die Szene von `klang_referenz.rs` mit Hall- und Echo-Anteilen und KLEBEN auf der Summe, gerendert mit dem
//! Stand vor dem Umbau (Commit d4d86b6, 2026-10-17, macOS/Apple Silicon). Nur dort bitgenau (siehe `klang_referenz.rs`).
#![cfg(all(target_os = "macos", target_arch = "aarch64"))]

use motor::bibliothek::{Klang, Zone};
use motor::motor::{Befehl, neu};
use motor::sequencer::Step;

use std::sync::Arc;

const RATE: u32 = 48_000;

fn klang(
    id: &str,
    hz: f32,
    frames: usize,
    schleife: bool,
    perkussiv: bool,
    einstimmig: bool,
) -> Arc<Klang> {
    let mut daten = Vec::with_capacity(frames * 2);
    let mut z: u32 = 12345;
    for i in 0..frames {
        z = z.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let rausch = (z >> 9) as f32 / (1u32 << 23) as f32 - 0.5;
        let s = 0.4 * (i as f32 * hz * std::f32::consts::TAU / RATE as f32).sin() + 0.1 * rausch;
        let h = if perkussiv {
            (-(i as f32) / 3000.0).exp()
        } else {
            1.0
        };
        daten.extend_from_slice(&[s * h, s * h * 0.9]);
    }
    Arc::new(Klang {
        id: id.into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten,
            schleife: schleife.then_some((0, frames)),
        }],
        ausklang: 0.05,
        einstimmig,
        perkussiv,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    })
}

fn raum_pruefsumme(neutral: impl Fn(u8, u8, u8, u8, u8) -> Step) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for block in [256usize, 333] {
        let (mut st, mut m) = neu(RATE);
        st.senden(Befehl::Tempo(97.0)).ok();
        st.senden(Befehl::Seed(4711)).ok();
        st.senden(Befehl::Klang {
            teil: None,
            spur: 0,
            klang: Some(klang("drum", 180.0, 9000, false, true, false)),
        })
        .ok();
        st.senden(Befehl::Klang {
            teil: None,
            spur: 1,
            klang: Some(klang("bass", 55.0, 48_000, true, false, true)),
        })
        .ok();
        st.senden(Befehl::Klang {
            teil: None,
            spur: 2,
            klang: Some(klang("flaeche", 330.0, 48_000, true, false, false)),
        })
        .ok();
        for i in [0, 4, 8, 11, 12] {
            st.senden(Befehl::Step {
                teil: 0,
                spur: 0,
                index: i,
                step: Some(neutral(60, 0, 120, 100, 0)),
            })
            .ok();
        }
        for (i, ton, len, g) in [
            (0, 36, 3, 0),
            (3, 38, 2, 6),
            (6, 41, 4, 10),
            (10, 36, 1, 0),
            (12, 43, 3, 4),
        ] {
            st.senden(Befehl::Step {
                teil: 0,
                spur: 1,
                index: i,
                step: Some(neutral(ton, len, 100, 100, g)),
            })
            .ok();
        }
        for (i, ton) in [(0, 60), (2, 64), (5, 67), (9, 71), (13, 64)] {
            st.senden(Befehl::Step {
                teil: 0,
                spur: 2,
                index: i,
                step: Some(neutral(ton, 2, 90, 60, 0)),
            })
            .ok();
        }
        st.senden(Befehl::SpurLaenge {
            teil: 0,
            spur: 1,
            laenge: 14,
        })
        .ok();
        st.senden(Befehl::Swing {
            teil: None,
            spur: 0,
            anteil: 0.6,
        })
        .ok();
        st.senden(Befehl::SpurTempo {
            teil: None,
            spur: 2,
            stufe: 2,
        })
        .ok();
        st.senden(Befehl::Lautstaerke {
            teil: None,
            spur: 2,
            wert: 0.5,
        })
        .ok();
        st.senden(Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        })
        .ok();
        // Hall und Echo in Grundstellung: Hall-Anteil auf Spur 2 (KLANG · HALL), Echo-Anteil auf Spur 0 (MIX · ECHO),
        // ein Spur-Preset mit Echo-Anteil („Perc mit Echo“, Nr. 6) und KLEBEN auf der Summe.
        st.senden(Befehl::Klangformung {
            teil: None,
            spur: 2,
            filter: 50.0,
            decay: 100.0,
            hall: 60.0,
        })
        .ok();
        st.senden(Befehl::Echo {
            teil: None,
            spur: 0,
            anteil: 0.4,
        })
        .ok();
        st.senden(Befehl::Kette {
            teil: None,
            spur: 1,
            plaetze: [(Some(6), 1.0), (None, 1.0), (None, 1.0)],
        })
        .ok();
        st.senden(Befehl::Summe([
            (Some(0), 0.7),
            (None, 1.0),
            (None, 1.0),
            (None, 1.0),
        ]))
        .ok();
        // Die App schickt beim Start immer beide Grundstellungen (Gegenprüfung Befund 12): bitgleich.
        st.senden(Befehl::Raum(Default::default())).ok();
        st.senden(Befehl::EchoWerte(Default::default())).ok();
        st.senden(Befehl::Start).ok();
        let mut out = vec![0.0f32; block * 2];
        for _ in 0..(5 * RATE as usize / block) {
            m.rendern(&mut out);
            for x in &out {
                for b in x.to_bits().to_le_bytes() {
                    h ^= b as u64;
                    h = h.wrapping_mul(0x100_0000_01b3);
                }
            }
        }
    }
    h
}

/// Gerendert mit Commit d4d86b6 (vor Lauf 12, T5) — fester Hall (Rückkopplung 0,84, Dämpfung 0,25) und Achtel-Echo
/// (Rückkopplung 0,3, Dämpfung 0,3). B6 (Effekt-Prüfung, Willi 2026-11-30): der Raum ist mit Absicht 6 dB lauter, die
/// Prüfsumme deshalb neu (vorher `0x89cf_44b3_240c_ca7f`).
const RAUM_VOR_LAUF12: u64 = 0x9b13_2e37_7bb9_d288;

#[test]
fn hall_und_echo_in_grundstellung_wie_vor_lauf_12() {
    let h = raum_pruefsumme(|ton, laenge, velo, chance, gleiten| Step {
        toene: ton.into(),
        laenge,
        velo,
        chance,
        gleiten,
        ratchet: 1,
        mikro: 0,
        bedingung: 0,
        locks: Default::default(),
        art: 0,
        arp_tempo: 0,
        bruchteil: 0,
        ohne_ton: false,
    });
    assert_eq!(
        h, RAUM_VOR_LAUF12,
        "Hall/Echo in Grundstellung weichen ab: {h:#018x}"
    );
}
