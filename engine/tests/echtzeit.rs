//! Projekt-Risiko-Gate 029: Der Render-Pfad (= Audio-Callback) fordert keinen Speicher an und gibt keinen frei.
//! `assert_no_alloc` ersetzt in diesem Testprogramm den Speicher-Verwalter und bricht ab, sobald innerhalb von
//! `assert_no_alloc(|| …)` angefordert oder freigegeben wird.

use std::path::PathBuf;
use std::sync::Arc;

use assert_no_alloc::{AllocDisabler, assert_no_alloc};
use motor::bibliothek::{Bibliothek, alle_laden};
use motor::motor::{Befehl, neu};
use motor::sequencer::{Step, Toene};
use motor::stimme::Anschlag;

#[global_allocator]
static SPEICHER: AllocDisabler = AllocDisabler;

#[test]
fn rendern_ohne_speicheranforderung_auch_bei_klangwechsel_stopp_stimmenklau_und_sequencer() {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = [
        "ms-jx8p-dark-pad",
        "ms-sh2-acid-bass",
        "fischer-tr808-kit/r808-kick",
        "ss-808-bass-punch",
        "fischer-tr808-kit/r808-snare#rueckwaerts", // Lauf 8, T7: RÜCKWÄRTS wird beim Laden umgedreht
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    let k = alle_laden(&bib, &ids).expect("ladbar");
    // Lauf 13 (B40): Bediengeräusche — die App hält die Bank, der Motor bekommt nur einen weiteren Zähler.
    let bank = std::sync::Arc::new(
        motor::geraeusche::Bank::laden(
            &PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/bediengeraeusche"),
        )
        .expect("Bediengeräusche"),
    );
    let (mut st, mut m) = neu(48_000);
    let mut out = vec![0.0f32; 256 * 2];

    let befehle: Vec<Vec<Befehl>> = (0..40)
        .map(|i| {
            let mut b = vec![];
            // Klang wechseln: der alte geht über die Müll-Warteschlange zurück.
            b.push(Befehl::Klang {
                teil: None,
                spur: i % 4,
                klang: Some(Arc::clone(&k[&ids[i % ids.len()]])),
            });
            for n in 0..5u8 {
                let a = Anschlag {
                    spur: (i + n as usize) % 4,
                    ton: 36 + n * 3,
                    velo: 100,
                    dauer: Some(2_000),
                };
                b.push(Befehl::NoteAn {
                    a,
                    gleiten_s: if n % 2 == 1 { 0.1 } else { 0.0 },
                });
            }
            b.push(Befehl::NoteAus { spur: 0, ton: 36 });
            b.push(Befehl::Lautstaerke {
                teil: None,
                spur: 1,
                wert: 0.5,
            });
            if i % 10 == 9 {
                b.push(Befehl::Stopp);
            }
            // Sequencer-Pfad (seit T3): Steps, Längen, Swing, Spur-Tempo, Hörmaske, Tempo, Start/Halt/Springen,
            // Leeren — alles wird im Audio-Thread verarbeitet und muss ohne Speicheranforderung gehen.
            for k in 0..8 {
                // Lauf 9: Steps mit bis zu acht Tönen (Akkorde) — alle klingen zugleich, ohne Speicheranforderung.
                let akkord: [u8; 8] = std::array::from_fn(|j| 36 + k as u8 + 3 * j as u8);
                let step = Step {
                    toene: Toene::neu(&akkord[..1 + (k * 3) % 8]),
                    laenge: 2,
                    velo: 90,
                    chance: 60,
                    gleiten: 4,
                    // Seite TIMING (Lauf 4): Ratchets, Mikro und Bedingungen laufen ebenfalls im Audio-Thread.
                    ratchet: 1 + (k % 4) as u8,
                    mikro: (k as i8 - 4) * 12,
                    bedingung: (k % 5) as u8,
                    locks: {
                        let mut l = motor::formung::Locks::default();
                        l.filter = (k % 3 == 0).then_some(20);
                        l.decay = (k % 2 == 0).then_some(40);
                        l.hall = (k % 4 == 1).then_some(80);
                        l
                    },
                    // Lauf 9, T8: Spielart ARP ↑/↓/↑↓ mit allen drei ARP-TEMPI.
                    art: ((i + k) % 4) as u8,
                    arp_tempo: (k % 3) as u8,
                    bruchteil: 0,
                    ohne_ton: false,
                };
                b.push(Befehl::Step {
                    teil: i % 8,
                    spur: (i + k) % 4,
                    index: (i * 3 + k) % 128,
                    step: Some(step),
                });
            }
            b.push(Befehl::Step {
                teil: i % 8,
                spur: 1,
                index: i % 16,
                step: None,
            });
            b.push(Befehl::SpurLaenge {
                teil: i % 8,
                spur: i % 4,
                laenge: 1 + (i * 7) % 128,
            });
            b.push(Befehl::Swing {
                teil: None,
                spur: 0,
                anteil: (i % 4) as f64 / 3.0,
            });
            b.push(Befehl::SpurTempo {
                teil: None,
                spur: 2,
                stufe: i % 3,
            });
            b.push(Befehl::Hoerbar {
                teil: i % 8,
                maske: if i % 5 == 0 { 0b0101 } else { 0xFFFF },
            });
            // Lauf 12 (Gegenprüfung, Befund 1; FEHLER K6): Tempo springt auch nach unten.
            b.push(Befehl::Tempo(60.0 + ((i * 37) % 140) as f64));
            // Lauf 6: Drums zusammenkleben an/aus, Kick-Spuren wechseln.
            b.push(Befehl::DrumKleber(if i % 4 == 0 { 0.0 } else { 0.7 }));
            b.push(Befehl::KickSpuren {
                teil: i % 8,
                maske: (i % 3) as u16,
            });
            // PUNCH-IN (Lauf 5): wechselnde Masken, jeder Effekt mehrmals an und aus.
            b.push(Befehl::PunchIn(((i as u64 * 2_654_435_761) >> 7) as u16));
            // Spur-Effekte (Lauf 5; seit Lauf 12 26 Presets): jedes kommt in eine Kette, Mengen wechseln.
            b.push(Befehl::Kette {
                teil: None,
                spur: i % 4,
                plaetze: [
                    (Some((i % 26) as u8), 1.0),
                    (Some(((i + 7) % 26) as u8), 0.5),
                    (
                        if i % 3 == 0 {
                            None
                        } else {
                            Some(((i + 13) % 26) as u8)
                        },
                        0.8,
                    ),
                ],
            });
            // Seite KLANG (Lauf 4): Filter, Decay und Hall rechnen im Audio-Thread ohne Speicheranforderung.
            b.push(Befehl::Klangformung {
                teil: None,
                spur: i % 4,
                filter: (i * 13 % 101) as f32,
                decay: (i * 7 % 101) as f32,
                hall: (i * 11 % 101) as f32,
            });
            b.push(Befehl::Seed(i as u32));
            // Lauf 13 (B40): Bediengeräusche jeder Art, mehr als Stimmen da sind, Dauerklänge an und aus, Pegel, die Bank
            // erneut (wie nach einem Neustart des Stroms).
            {
                use motor::geraeusche::{Einzel, Ereignis};
                let arten = [
                    Einzel::Taste,
                    Einzel::Regler,
                    Einzel::Rad,
                    Einzel::Schieber,
                    Einzel::HebelAn,
                    Einzel::HebelAus,
                    Einzel::Pad,
                ];
                for n in 0..12 {
                    b.push(Befehl::Geraeusch(Ereignis::Einzel(
                        arten[(i + n) % arten.len()],
                    )));
                }
                b.push(Befehl::Geraeusch(Ereignis::Gleiten((i % 5) as f32 / 4.0)));
                b.push(Befehl::Geraeusch(Ereignis::Motor(i % 2 == 0)));
                b.push(Befehl::GeraeuschPegel((i % 4) as f32 / 3.0));
                if i % 7 == 0 {
                    b.push(Befehl::GeraeuschBank(bank.clone()));
                }
            }
            // Lauf 9: Teile wählen (im Stand sofort, laufend am Taktende), Hörmaske je Teil, Anzahl, Länge, KETTE.
            b.push(Befehl::TeilAnzahl(1 + i % 16));
            b.push(Befehl::TeilWahl((i * 3) % 16));
            b.push(Befehl::Hoerbar {
                teil: (i + 1) % 16,
                maske: 0x0F0F,
            });
            b.push(Befehl::TeilLaenge {
                teil: i % 16,
                sechzehntel: 16.0 * (1 + i % 3) as f64,
            });
            b.push(Befehl::TeilKette(i % 6 != 5));
            // FORMEN (Lauf 9, T10; vorher Kit-Editor): Ausschnitt, Hüllkurve mit SUSTAIN/RELEASE, Filter aller Typen mit
            // Hüllkurve und LFO, LFO auf Tonhöhe/Filter/Lautstärke in allen Formen und Tempi, DRIVE, BITCRUSH, MONO/POLY,
            // GLIDE, UNISON 1–4, CHOKE — wechselt laufend.
            // Lauf 13 (B35): GRANULAR, TONHÖHE, SCHLEIFE (alle drei Arten), ZUFALL — wechseln ebenso.
            use motor::formen::{FilterTyp, LfoForm, LfoZiel, SchleifeArt, Stimmen};
            b.push(Befehl::Form {
                teil: None,
                spur: i % 4,
                form: motor::formen::Form {
                    start: (i % 3) as f32 * 0.2,
                    laenge: 1.0 - (i % 4) as f32 * 0.2,
                    attack_s: (i % 2) as f32 * 0.05,
                    sustain: (i % 3) as f32 / 2.0,
                    release_s: (i % 2 == 0).then_some(0.05 + (i % 5) as f32 * 0.3),
                    filter: [
                        FilterTyp::Tiefpass,
                        FilterTyp::Hochpass,
                        FilterTyp::Bandpass,
                    ][i % 3],
                    frequenz: (i % 7) as f32 / 6.0,
                    resonanz: (i % 4) as f32 / 3.0,
                    filter_huelle: (i % 3) as f32 / 2.0,
                    lfo_ziel: [LfoZiel::Tonhoehe, LfoZiel::Filter, LfoZiel::Lautstaerke][i % 3],
                    lfo_tempo: (i % 7) as u8,
                    lfo_tiefe: (i % 4) as f32 / 3.0,
                    lfo_form: [
                        LfoForm::Sinus,
                        LfoForm::Dreieck,
                        LfoForm::Rechteck,
                        LfoForm::Saege,
                    ][i % 4],
                    drive: (i % 5) as f32 / 4.0,
                    bitcrush: (i % 3) as f32 / 2.0,
                    stimmen: [Stimmen::VomKlang, Stimmen::Mono, Stimmen::Poly][i % 3],
                    glide_s: (i % 2) as f32 * 0.1,
                    unison: 1 + (i % 4) as u8,
                    choke: (i % 3) as u8,
                    korn_pos: (i % 5) as f32 / 4.0,
                    korn_groesse_s: [0.005, 0.04, 0.25][i % 3],
                    korn_dichte: [0.0, 4.0, 30.0, 100.0][i % 4],
                    korn_streuung: (i % 3) as f32 / 2.0,
                    ton_start: [0.0, 24.0, -24.0, 7.0][i % 4],
                    ton_zeit_s: [0.005, 0.1, 2.0][i % 3],
                    ton_kurve: (i % 3) as f32 / 2.0,
                    schleife: [SchleifeArt::WieKlang, SchleifeArt::An, SchleifeArt::Aus][i % 3],
                    schleife_start: (i % 4) as f32 * 0.24,
                    schleife_laenge: [0.01, 0.3, 1.0][i % 3],
                    schleife_blende: (i % 3) as f32 / 2.0,
                    zufall_ton: (i % 2) as f32,
                    zufall_lautst: (i % 3) as f32 / 2.0,
                    zufall_start: (i % 4) as f32 / 3.0,
                    zufall_filter: (i % 5) as f32 / 4.0,
                    unison_cent: 8,
                    lfo_einblende_ms: 350,
                },
            });
            // Lauf 9, T14: TAKTART wechselt (Taktenden, Metronom, Teilwechsel).
            b.push(Befehl::Taktart((i % 3) as u8));
            // Lauf 12, T5: HALL- und ECHO-Werte wechseln mitten im Spiel (größter Raum, längste Vorverzögerung, Ping-Pong).
            b.push(Befehl::Raum(motor::formung::RaumWerte {
                groesse: (i * 37 % 101) as f32,
                daempfung: (i * 13 % 101) as f32,
                vor: (i * 29 % 101) as f32,
                pegel: (i * 17 % 101) as f32,
            }));
            b.push(Befehl::EchoWerte(motor::effekte::EchoWerte {
                zeit: (i % 5) as u8,
                rueck: (i * 11 % 91) as f32,
                filter: (i * 7 % 91) as f32,
                ping_pong: i % 2 == 0,
            }));
            // Lauf 9, T12: MASTER (Summen-Effekte wechseln, bis zu vier) und ECHO je Spur.
            b.push(Befehl::Summe(std::array::from_fn(|p| {
                (
                    ((i + p) % 7 < 6).then_some(((i + p) % 6) as u8),
                    (i % 4) as f32 / 3.0,
                )
            })));
            b.push(Befehl::Echo {
                teil: None,
                spur: i % 4,
                anteil: (i % 3) as f32 / 2.0,
            });
            // Lauf 7, T15: PAN je Spur.
            b.push(Befehl::Pan {
                teil: None,
                spur: i % 4,
                wert: (i % 5) as f32 / 2.0 - 1.0,
            });
            // Lauf 7, T8: Metronom an/aus, Klangart, Start mit Vorzähler.
            b.push(Befehl::Metronom {
                an: i % 2 == 0,
                pegel: 0.4,
                art: (i % 3) as u8,
            });
            if i % 7 == 2 {
                b.push(Befehl::Halt);
                b.push(Befehl::StartMitVorzaehler(1 + (i % 2) as u8));
            }
            b.push(Befehl::Vorhoeren {
                spur: i % 4,
                ton: 40 + i as u8 % 12,
                velo: 90,
                steps: (i % 3) as f64,
            });
            // Lauf 10, T5 (B19): Vorhören aus der Liste — Klangwechsel auf den beiden Vorhör-Stimmen, der alte Klang
            // geht über die Müll-Warteschlange zurück.
            // Abschluss-Prüfung Lauf 10, Befund 4: ein frisch geladener Klang, den nur der Motor hält (wie aus
            // `vorhoeren_klang`) — gibt der Callback ihn selbst frei statt über den Müll, bricht `assert_no_alloc` ab.
            b.push(Befehl::VorhoerKlang {
                klang: Arc::new(bib.laden(&ids[(i + 2) % 4]).expect("ladbar")),
                ton: 45 + (i % 12) as u8,
                velo: 100,
                dauer_s: if i % 3 == 0 { 0.6 } else { 0.01 },
            });
            b.push(match i % 7 {
                0 => Befehl::Halt,
                3 => Befehl::Springen(0.0),
                6 if i > 20 => Befehl::Leeren,
                _ => Befehl::Start,
            });
            b
        })
        .collect();

    for runde in befehle {
        for b in runde {
            // Senden gehört zur Bedienung (UI-Thread), darum außerhalb der Prüfung.
            assert!(st.senden(b).is_ok());
        }
        assert_no_alloc(|| {
            for _ in 0..40 {
                m.rendern(&mut out);
            }
        });
        // Abgelöste Klänge (auch die Vorhör-Klänge) gibt die Bedienung frei, wie der Wächter der App.
        st.aufraeumen();
    }
    // Prüfbefund 8 (Zwischenhalt Lauf 7): Taktgrenzen müssen wirklich erreicht werden — KETTE mit Ein-Takt-Teilen,
    // dazu ein vorgemerkter Teil: Wechsel-Termine, Teilende, `teil_klingt` laufen im Callback.
    let mut wechsel = Vec::new();
    for b in [
        Befehl::Leeren,
        Befehl::Tempo(240.0),
        Befehl::Klang {
            teil: None,
            spur: 0,
            klang: Some(Arc::clone(&k[&ids[2]])),
        },
        Befehl::Metronom {
            an: true,
            pegel: 0.5,
            art: 0,
        },
    ] {
        assert!(st.senden(b).is_ok());
    }
    assert!(st.senden(Befehl::TeilAnzahl(6)).is_ok());
    for teil in 0..6 {
        assert!(
            st.senden(Befehl::Hoerbar {
                teil,
                maske: if teil % 2 == 0 { 0xFFFF } else { 0xFFFE },
            })
            .is_ok()
        );
        assert!(
            st.senden(Befehl::Step {
                teil,
                spur: 0,
                index: 0,
                step: Some(Step {
                    toene: 36.into(),
                    laenge: 1,
                    velo: 100,
                    chance: 100,
                    gleiten: 0,
                    ratchet: 1,
                    mikro: 0,
                    bedingung: 1,
                    locks: Default::default(),
                    art: 0,
                    arp_tempo: 0,
                    bruchteil: 0,
                    ohne_ton: false,
                }),
            })
            .is_ok()
        );
        assert!(
            st.senden(Befehl::TeilLaenge {
                teil,
                sechzehntel: 16.0,
            })
            .is_ok()
        );
    }
    assert!(st.senden(Befehl::TeilKette(true)).is_ok());
    assert!(st.senden(Befehl::Start).is_ok());
    for runde in 0..10 {
        if runde == 6 {
            assert!(st.senden(Befehl::TeilWahl(5)).is_ok());
        }
        assert_no_alloc(|| {
            // 240 BPM: ein Takt = 48 000 Frames ≈ 188 Blöcke.
            for _ in 0..100 {
                m.rendern(&mut out);
            }
        });
        wechsel.push(st.status.teil());
    }
    wechsel.dedup();
    assert!(
        wechsel.len() >= 4,
        "Taktgrenzen im Callback erreicht: {wechsel:?}"
    );
    assert!(wechsel.contains(&5), "vorgemerkter Teil: {wechsel:?}");
    st.aufraeumen();
}

/// Lauf 15 (B33, Regel T4): Der Mikro-Strom gelangt ohne Speicheranforderung in den vorab angelegten Puffer — der
/// Arbeitsfaden der App holt ihn in Stücken, wie hier, über 30 s hinaus (bis der Rekorder von selbst endet).
#[test]
fn aufnahme_zufuehren_ohne_speicheranforderung_bis_zum_ende() {
    use motor::aufnahme::{Phase, Rekorder};
    let rate = 48_000;
    let block: Vec<f32> = (0..512)
        .map(|i| 0.9 * (std::f32::consts::TAU * 440.0 * i as f32 / rate as f32).sin())
        .collect();
    let mut r = Rekorder::neu(rate, -40.0);
    let leise = vec![0.001f32; 512];
    for _ in 0..100 {
        assert_no_alloc(|| r.zufuehren(&leise));
    }
    assert_eq!(r.phase(), Phase::Bereit);
    for _ in 0..(31 * rate as usize / 512) {
        assert_no_alloc(|| {
            r.zufuehren(&block);
            let _ = r.spitze_abholen();
            let _ = r.sekunden();
        });
    }
    assert_eq!(r.phase(), Phase::Fertig);
}

/// Lauf 16 (B34, B45): Vocals und Mini-Noten im Callback ohne Speicheranforderung — Takes je Teil, Take-Wechsel während
/// der Wiedergabe (neue Stimme an derselben Stelle), Take-Aufnahme vormerken bis zum Ende, Vocals-Effekte (ENTZISCHEN,
/// RADIO, DOPPLER, VORNE, ECHO-WURF, HALL), Mini-Noten mit RATCHET, Stopp.
#[test]
fn vocals_und_mini_noten_ohne_speicheranforderung() {
    use motor::bibliothek::{Klang, Zone};
    let take = |n: usize, f: f32| {
        Arc::new(Klang {
            id: format!("take:p:t-{n}"),
            zonen: vec![Zone {
                mono: false,
                midi: 60,
                rate: 48_000,
                daten: (0..n * 2).map(|i| 0.3 * (i as f32 * f).sin()).collect(),
                schleife: None,
            }],
            ausklang: 0.01,
            einstimmig: false,
            perkussiv: true,
            schlag_808: false,
            oberster_ton: None,
            tonspur: None,
        })
    };
    let (a, b, c) = (take(96_000, 0.01), take(40_000, 0.03), take(150_000, 0.05));
    let preset = |n: &str| {
        motor::effekte::presets()
            .iter()
            .position(|p| p.name == n)
            .expect(n) as u8
    };
    let (mut st, mut m) = neu(48_000);
    let mut out = vec![0.0f32; 256 * 2];
    let vocals_step = Step {
        toene: 60.into(),
        laenge: 0,
        velo: 127,
        chance: 100,
        ..Default::default()
    };
    let mini = Step {
        toene: 60.into(),
        laenge: 1,
        velo: 100,
        chance: 100,
        ratchet: 4,
        bruchteil: 8,
        ..Default::default()
    };
    let mut b0 = vec![
        Befehl::Tempo(120.0),
        Befehl::TeilAnzahl(2),
        Befehl::TeilKette(true),
    ];
    for teil in 0..2 {
        for spur in [5, 6] {
            b0.push(Befehl::Step {
                teil,
                spur,
                index: 0,
                step: Some(vocals_step),
            });
        }
        b0.push(Befehl::Step {
            teil,
            spur: 7,
            index: 2,
            step: Some(mini),
        });
        b0.push(Befehl::Hoerbar {
            teil,
            maske: 0xFFFF,
        });
        b0.push(Befehl::TeilLaenge {
            teil,
            sechzehntel: 16.0,
        });
    }
    b0.push(Befehl::Klang {
        teil: None,
        spur: 7,
        klang: Some(Arc::clone(&a)),
    });
    for (teil, spur, k) in [(0, 5, &a), (1, 5, &b), (0, 6, &c)] {
        b0.push(Befehl::Take {
            teil,
            spur,
            klang: Some(Arc::clone(k)),
        });
    }
    for (spur, kette) in [
        (5, ["De-Ess", "Radio", "Double"]),
        (6, ["Presence", "Echo Throw", "Reverb"]),
    ] {
        b0.push(Befehl::Kette {
            teil: None,
            spur,
            plaetze: kette.map(|n| (Some(preset(n)), 1.0)),
        });
    }
    b0.push(Befehl::Start);
    for b in b0 {
        assert!(st.senden(b).is_ok());
    }
    for runde in 0..12 {
        match runde {
            2 => {
                // Take-Wechsel während der Take spielt
                assert!(
                    st.senden(Befehl::Take {
                        teil: 0,
                        spur: 5,
                        klang: Some(Arc::clone(&c)),
                    })
                    .is_ok()
                );
            }
            4 => {
                assert!(
                    st.senden(Befehl::TakeAufnahme {
                        nr: 3,
                        ziel: Some((0, 6)),
                    })
                    .is_ok()
                );
            }
            9 => assert!(st.senden(Befehl::Halt).is_ok()),
            10 => assert!(st.senden(Befehl::Start).is_ok()),
            _ => {}
        }
        assert_no_alloc(|| {
            for _ in 0..100 {
                m.rendern(&mut out);
            }
        });
        st.aufraeumen();
    }
    assert!(out.iter().all(|x| x.is_finite()));
}

/// Lauf 17 (B46): KORRIGIEREN, HARMONIE und VOCODER rechnen ohne Speicheranforderung — Tonspur beim Laden, Körner,
/// Bänder und Träger in festen Plätzen; dazu ein Akkord und ein ARP als Träger, die Träger-Spur stumm, Einstellungen,
/// Mengen, TÖNE VON und An/Aus wechseln während des Laufs, Halt und Start.
#[test]
fn stimm_effekte_ohne_speicheranforderung() {
    let take = |f: f32| {
        // Ein gesungener Ton mit Obertönen (Tonspur stimmhaft), 3 s.
        let daten: Vec<f32> = (0..144_000)
            .flat_map(|i| {
                let t = i as f32 / 48_000.0;
                let v = (1..12)
                    .map(|k| (std::f32::consts::TAU * f * k as f32 * t).sin() / k as f32)
                    .sum::<f32>()
                    * 0.2;
                [v, v]
            })
            .collect();
        Arc::new(motor::takes::als_klang(
            format!("take:p:t-{}", f as u32),
            48_000,
            daten,
        ))
    };
    let (a, b) = (take(220.0), take(196.0));
    let preset = |n: &str| {
        motor::effekte::presets()
            .iter()
            .position(|p| p.name == n)
            .map(|i| i as u8)
    };
    let werte = |intervall: u8, von: Option<usize>| motor::stimmfx::StimmWerte {
        tempo: 0.8,
        intervall,
        // H3: die HARMONIE nimmt den Akkord derselben Spur wie der VOCODER.
        harm_von: von,
        von,
        klang: 0.5,
        mischung: 0.2,
        skala: 0b1010_1011_0101,
        skala7: 0b1010_1011_0101,
    };
    let (mut st, mut m) = neu(48_000);
    let mut out = vec![0.0f32; 256 * 2];
    let schritt = |toene: &[u8], art: u8| Step {
        toene: motor::sequencer::Toene::neu(toene),
        laenge: 6,
        velo: 100,
        chance: 100,
        art,
        ..Default::default()
    };
    let mut b0 = vec![Befehl::Tempo(120.0)];
    for spur in [5, 6] {
        b0.push(Befehl::Step {
            teil: 0,
            spur,
            index: 0,
            step: Some(Step {
                toene: 60.into(),
                laenge: 0,
                velo: 127,
                chance: 100,
                ..Default::default()
            }),
        });
    }
    b0.push(Befehl::Klang {
        teil: None,
        spur: 9,
        klang: Some(Arc::clone(&a)),
    });
    b0.push(Befehl::Step {
        teil: 0,
        spur: 9,
        index: 0,
        step: Some(schritt(&[57, 60, 64, 67, 71, 74, 76, 79], 0)),
    });
    b0.push(Befehl::Step {
        teil: 0,
        spur: 9,
        index: 8,
        step: Some(schritt(&[55, 59, 62], 1)),
    });
    b0.push(Befehl::Hoerbar {
        teil: 0,
        maske: !(1 << 9),
    });
    for (spur, k) in [(5, &a), (6, &b)] {
        b0.push(Befehl::Take {
            teil: 0,
            spur,
            klang: Some(Arc::clone(k)),
        });
        b0.push(Befehl::Kette {
            teil: None,
            spur,
            plaetze: [
                (preset("Tune"), 1.0),
                (preset("Harmony"), 0.8),
                (preset("Vocoder"), 0.7),
            ],
        });
        b0.push(Befehl::Stimme {
            teil: None,
            spur,
            werte: werte(2, Some(9)),
        });
    }
    b0.push(Befehl::Start);
    for b in b0 {
        assert!(st.senden(b).is_ok());
    }
    let mut energie = 0f64;
    for runde in 0..12 {
        match runde {
            2 => assert!(
                st.senden(Befehl::Stimme {
                    teil: None,
                    spur: 5,
                    werte: werte(3, None),
                })
                .is_ok()
            ),
            4 => assert!(
                st.senden(Befehl::Kette {
                    teil: None,
                    spur: 6,
                    plaetze: [(None, 1.0), (preset("Harmony"), 0.3), (None, 1.0)],
                })
                .is_ok()
            ),
            6 => assert!(
                st.senden(Befehl::Kette {
                    teil: None,
                    spur: 6,
                    plaetze: [(preset("Vocoder"), 1.0), (preset("Tune"), 0.5), (None, 1.0)],
                })
                .is_ok()
            ),
            9 => assert!(st.senden(Befehl::Halt).is_ok()),
            10 => assert!(st.senden(Befehl::Start).is_ok()),
            _ => {}
        }
        assert_no_alloc(|| {
            for _ in 0..100 {
                m.rendern(&mut out);
                energie += out.iter().map(|x| (x * x) as f64).sum::<f64>();
            }
        });
        st.aufraeumen();
    }
    assert!(out.iter().all(|x| x.is_finite()));
    assert!(energie > 1.0, "es klang: {energie}");
}
