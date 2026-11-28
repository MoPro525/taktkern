//! Werkzeug: Last des Motors im schlimmsten Fall (Lauf 7; Lauf 9: Steps mit acht Tönen, FORMEN). Jede der 16 Spuren
//! spielt einen Step mit acht Tönen und UNISON 4 (512 Stimmen verlangt → der Vorrat von 64 ist voll, die ältesten werden
//! geklaut), FORMEN-Filter mit Resonanz, Hüllkurve und LFO auf dem Filter, SUSTAIN, DRIVE; jede Spur mit drei
//! Effekten, Hall, Drums zusammenkleben, und ein Filter, der in jedem Block wandert (Glättung je Sample, T1).
//! Lauf 12 (T5–T8): die drei teuersten Spur-Effekte auf jeder Spur (RÜCKWÄRTS-HALL, SCHWEBEN, JET), vier Summen-Effekte
//! (BREITER, TAPE, LUFT, KLEBEN), größter Hall mit Vorverzögerung, Echo mit Ping-Pong und Pegelmessung.
//! Lauf 13 (B35): dazu FORMEN Reihe 3 auf jeder Stimme — GRANULAR mit den größten Körnern bei höchster Dichte (alle 8
//! Körner je Stimme klingen), Tonhöhen-Hüllkurve, eigene Schleife mit größter Überblende, Zufall in allen vier Werten.
//! Aufruf: `cargo run -p groovebox-engine --release --example last` — Ausgabe: Rechenzeit in % der Echtzeit.

use std::path::PathBuf;
use std::time::Instant;

use motor::bibliothek::{Bibliothek, alle_laden};
use motor::motor::{Befehl, neu};
use motor::sequencer::{STEP_TOENE, Step, Toene};

fn main() {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids = vec!["ms-jx8p-dark-pad".to_string()];
    let k = alle_laden(&bib, &ids).expect("ladbar");
    let (mut st, mut m) = neu(48_000);
    for spur in 0..16 {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(k[&ids[0]].clone()),
        })
        .ok();
        st.senden(Befehl::Kette {
            teil: None,
            spur,
            // Nummern in `assets/effekte.json`: 24 Rückwärts-Hall, 19 Schweben, 20 Jet.
            plaetze: [(Some(24), 1.0), (Some(19), 1.0), (Some(20), 1.0)],
        })
        .ok();
        st.senden(Befehl::Form {
            teil: None,
            spur,
            form: motor::formen::Form {
                frequenz: 0.5,
                resonanz: 0.8,
                filter_huelle: 0.6,
                lfo_ziel: motor::formen::LfoZiel::Filter,
                lfo_tempo: 5,
                lfo_tiefe: 0.7,
                sustain: 0.5,
                drive: 0.3,
                unison: 4,
                korn_pos: 0.4,
                korn_groesse_s: motor::formen::KORN_MAX_S,
                korn_dichte: motor::formen::KORN_DICHTE_MAX,
                korn_streuung: 1.0,
                ton_start: 12.0,
                ton_zeit_s: 2.0,
                ton_kurve: 0.5,
                schleife: motor::formen::SchleifeArt::An,
                schleife_start: 0.2,
                schleife_laenge: 0.3,
                schleife_blende: 1.0,
                zufall_ton: 1.0,
                zufall_lautst: 1.0,
                zufall_start: 1.0,
                zufall_filter: 1.0,
                ..Default::default()
            },
        })
        .ok();
        let toene: Vec<u8> = (0..STEP_TOENE as u8).map(|n| 48 + n * 3).collect();
        st.senden(Befehl::Step {
            teil: 0,
            spur,
            index: 0,
            step: Some(Step {
                toene: Toene::neu(&toene),
                laenge: 128,
                velo: 100,
                chance: 100,
                ..Default::default()
            }),
        })
        .ok();
        st.senden(Befehl::SpurLaenge {
            teil: 0,
            spur,
            laenge: 128,
        })
        .ok();
    }
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    st.senden(Befehl::DrumKleber(1.0)).ok();
    // MASTER: BREITER, TAPE, LUFT, KLEBEN (Nummern in `master`), größter Hall, Echo mit Ping-Pong und Anteilen.
    st.senden(Befehl::Summe([
        (Some(4), 1.0),
        (Some(7), 1.0),
        (Some(8), 1.0),
        (Some(0), 1.0),
    ]))
    .ok();
    st.senden(Befehl::Raum(motor::formung::RaumWerte {
        groesse: 100.0,
        daempfung: 50.0,
        vor: 100.0,
        pegel: 100.0,
    }))
    .ok();
    st.senden(Befehl::EchoWerte(motor::effekte::EchoWerte {
        zeit: 4,
        rueck: 90.0,
        filter: 30.0,
        ping_pong: true,
    }))
    .ok();
    for spur in 0..16 {
        st.senden(Befehl::Echo {
            teil: None,
            spur,
            anteil: 0.5,
        })
        .ok();
    }
    st.senden(Befehl::Start).ok();
    let block = 256;
    let mut out = vec![0.0f32; block * 2];
    let bloecke = 48_000 * 8 / block;
    let start = Instant::now();
    for b in 0..bloecke {
        for spur in 0..16 {
            st.senden(Befehl::Klangformung {
                teil: None,
                spur,
                filter: if b % 2 == 0 { 10.0 } else { 90.0 },
                decay: 100.0,
                hall: 40.0,
            })
            .ok();
        }
        m.rendern(&mut out);
        st.aufraeumen();
        let _ = st.status.pegel_abholen();
    }
    let dauer = start.elapsed().as_secs_f64();
    println!(
        "8 s Audio in {:.3} s gerechnet = {:.1} % Echtzeit ({} Stimmen klingen)",
        dauer,
        dauer / 8.0 * 100.0,
        m.klingend()
    );
}
