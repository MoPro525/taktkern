//! Risiko-Gate 029 („ändert sich der Klang eines gespeicherten Projekts?“) als fester Vergleich mit v0.1.3
//! (Build 6): Dieselbe Szene, im alten Stand gerendert, ergab diese Prüfsumme. Wird der Test rot, hat sich der Klang
//! in Grundstellung geändert — gewollt nur mit Begründung im Protokoll, dann Prüfsumme neu festschreiben.
//! (Prüfbefund 6, Lauf 4: der vorherige Bitgleich-Test verglich nur den neuen Motor mit sich selbst.)
//! Nur dort gültig, wo die Referenz gerendert wurde (siehe `REFERENZ_V013`).
#![cfg(all(target_os = "macos", target_arch = "aarch64"))]

// Feste Szene für die Klang-Referenz (Risiko-Gate 029): synthetische Klänge, Swing, Chance, Glide, Spur-Tempo,
// Lautstärke, mehrere Blockgrößen. Prüfsumme = FNV-1a 64 über die Bits aller Samples.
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

fn referenz_pruefsumme(neutral: impl Fn(u8, u8, u8, u8, u8) -> Step) -> u64 {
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

/// Gerendert mit `v0.1.3-deploy` (Commit 054f3db) am 2026-10-11 auf macOS/Apple Silicon, Szene wie oben.
/// Bitgenau gilt sie nur dort: `sin`, `powf` und `exp` kommen aus der Mathematik-Bibliothek der Plattform und
/// unterscheiden sich in den letzten Bits (GitHub-Prüfung auf Linux x86: andere Summe). Für eine andere Plattform
/// die Szene im Arbeitsbaum von `v0.1.3-deploy` dort rendern und eine eigene Konstante ergänzen.
///
/// Gewollte Änderungen seitdem (je mit neuer Prüfsumme):
/// - Build 6 / `v0.1.3-deploy`: `0x5ba2_231e_d37f_691c`.
/// - Lauf 5, K5 (Willi 2026-10-11): Drum-Spuren einstimmig — in der Szene schneidet der Drum-Schlag auf Step 12 den
///   noch klingenden von Step 11 ab. Nachgeprüft: ohne diese eine Änderung ergibt sich wieder die Build-6-Summe.
const REFERENZ_V013: u64 = 0xaeae_e37c_8427_71dc;

#[test]
fn grundstellung_klingt_wie_festgeschrieben() {
    let h = referenz_pruefsumme(|ton, laenge, velo, chance, gleiten| Step {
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
        h, REFERENZ_V013,
        "Klang in Grundstellung weicht von der festgeschriebenen Referenz ab: {h:#018x}"
    );
}

/// Ein Projekt ohne Vocals, in dem 16 Spuren mit Akkorden aus acht Tönen mehr Stimmen brauchen, als es gibt — jeder
/// Step verdrängt die ältesten. Festgeschrieben am 2026-11-19 auf macOS/Apple Silicon mit K3 (Willi: verdrängte Noten
/// blenden in 5 ms aus, statt abzubrechen). Bis dahin galt der Stand vor F1 (Commit 5859a17, Build 21,
/// `0xb7c5_f954_0e39_f843`), in dem die verdrängte Note sofort wegfiel; die eigenen Take-Stimmen (F1, B48) hatten daran
/// nichts geändert.
const REFERENZ_VOLL: u64 = 0xf4fb_7c8f_5ed2_d3af;

#[test]
fn volle_akkorde_ohne_vocals_klingen_wie_festgeschrieben() {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let (mut st, mut m) = neu(RATE);
    st.senden(Befehl::Tempo(128.0)).ok();
    st.senden(Befehl::Seed(4711)).ok();
    let flaeche = klang("flaeche", 220.0, 48_000, true, false, false);
    for spur in 0..16 {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(flaeche.clone()),
        })
        .ok();
        for index in (spur % 2..16).step_by(2) {
            let grund = 36 + (spur as u8 * 5 + index as u8) % 24;
            let toene: [u8; 8] = std::array::from_fn(|j| grund + 3 * j as u8 + (j as u8 % 2));
            st.senden(Befehl::Step {
                teil: 0,
                spur,
                index,
                step: Some(Step {
                    toene: motor::sequencer::Toene::neu(&toene),
                    laenge: 6,
                    velo: 90,
                    chance: 100,
                    gleiten: 0,
                    ratchet: 1,
                    mikro: 0,
                    bedingung: 0,
                    locks: Default::default(),
                    art: 0,
                    arp_tempo: 0,
                    bruchteil: 0,
                    ohne_ton: false,
                }),
            })
            .ok();
        }
        st.senden(Befehl::Lautstaerke {
            teil: None,
            spur,
            wert: 0.05,
        })
        .ok();
    }
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let mut out = vec![0.0f32; 512];
    for _ in 0..(6 * RATE as usize / 256) {
        m.rendern(&mut out);
        for x in &out {
            for b in x.to_bits().to_le_bytes() {
                h ^= b as u64;
                h = h.wrapping_mul(0x100_0000_01b3);
            }
        }
    }
    assert!(m.klingend() >= 64, "die Szene braucht alle Stimmen");
    assert_eq!(
        h, REFERENZ_VOLL,
        "volle Akkorde klingen anders als festgeschrieben: {h:#018x}"
    );
}
