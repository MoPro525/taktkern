//! Befehle der Oberfläche (`JsBefehl`, JSON) und ihre Umwandlung in die Befehle des Motors.

use super::*;

/// Grundwerte der FORMEN, wenn ein Feld fehlt (LÄNGE und FREQUENZ ganz, LFO-TEMPO 1 Takt, eine Stimme).
pub(super) fn korn_groesse_grund() -> f32 {
    motor::formen::Form::default().korn_groesse_s
}
pub(super) fn ton_zeit_grund() -> f32 {
    motor::formen::Form::default().ton_zeit_s
}
pub(super) fn ton_kurve_grund() -> f32 {
    motor::formen::Form::default().ton_kurve
}
pub(super) fn eins() -> f32 {
    1.0
}

pub(super) fn lfo_tempo_grund() -> u8 {
    2
}

pub(super) fn unison_grund() -> u8 {
    1
}

pub(super) fn unison_cent_grund() -> u8 {
    motor::formen::UNISON_CENT as u8
}

pub(super) fn lfo_einblende_grund() -> u16 {
    motor::formen::LFO_EINBLENDE_MS
}

/// Wo ein Pedal sitzt (Feld `ort` des Befehls `pedal`).
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum PedalOrtJs {
    Spur,
    Drums,
    Summe,
}

/// Welches Pedal (Feld `pedal`; Namen wie `PEDALE` in `musik.ts`). Ein unbekannter Name macht den Befehl unlesbar.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum PedalJs {
    Fuzz,
    Ring,
    Huellfilter,
    Hart,
    Schwell,
}

impl From<PedalJs> for motor::pedale::Pedal {
    fn from(p: PedalJs) -> Self {
        match p {
            PedalJs::Fuzz => Self::Fuzz,
            PedalJs::Ring => Self::Ring,
            PedalJs::Huellfilter => Self::Huellfilter,
            PedalJs::Hart => Self::Hart,
            PedalJs::Schwell => Self::Schwell,
        }
    }
}

/// Befehle, wie die Oberfläche sie schickt (JSON, Feld `art`).
#[derive(Debug, Deserialize)]
#[serde(tag = "art", rename_all = "camelCase")]
pub(super) enum JsBefehl {
    /// Lauf 9: Steps, Längen und Hörmaske gehören zu einem Teil (fehlt = Teil 1).
    Step {
        #[serde(default)]
        teil: usize,
        spur: usize,
        index: usize,
        /// Lauf 9: alle Töne des Steps (MIDI), der erste ist der Grundton.
        toene: Vec<u8>,
        laenge: u8,
        velo: u8,
        chance: u8,
        gleiten: u8,
        #[serde(default)]
        ratchet: u8,
        #[serde(default)]
        mikro: i8,
        #[serde(default)]
        bedingung: u8,
        /// Seite LOCK (Lauf 4): Filter, Decay, Hall nur für diesen Step (fehlt = folgt der Spur).
        #[serde(default, rename = "lockFilter")]
        lock_filter: Option<u8>,
        #[serde(default, rename = "lockDecay")]
        lock_decay: Option<u8>,
        #[serde(default, rename = "lockHall")]
        lock_hall: Option<u8>,
        /// Lauf 9, T8: Spielart 0 ZUSAMMEN, 1 ARP ↑, 2 ARP ↓, 3 ARP ↑↓; ARP-TEMPO 0 = 1/8, 1 = 1/16, 2 = 1/32.
        #[serde(default)]
        spielart: u8,
        #[serde(default, rename = "arpTempo")]
        arp_tempo: u8,
        /// Lauf 16 (B45): Mini-Note 2, 4, 8 = 1/2, 1/4, 1/8 Step (fehlt = normale Länge).
        #[serde(default)]
        bruchteil: u8,
        /// Automation L1: weitere Locks als (Ziel, Wert in Motor-Einheiten), Ziel = `motor::formung::LockZiel`.
        #[serde(default)]
        locks: Vec<(u8, f32)>,
        /// Automation L3: leerer Step, der nur Locks trägt.
        #[serde(default, rename = "ohneTon")]
        ohne_ton: bool,
    },
    StepLoeschen {
        #[serde(default)]
        teil: usize,
        spur: usize,
        index: usize,
    },
    SpurLaenge {
        #[serde(default)]
        teil: usize,
        spur: usize,
        laenge: usize,
    },
    Swing {
        /// Spur-Tempo und Swing je Teil (Willi 2026-10-26); fehlt = alle Teile.
        #[serde(default)]
        teil: Option<u8>,
        spur: usize,
        anteil: f64,
    },
    SpurTempo {
        #[serde(default)]
        teil: Option<u8>,
        spur: usize,
        stufe: usize,
    },
    /// V2 (Willi 2026-11-16): Versatz des aktiven Takes einer Vocals-Spur (Sechzehntel der Spur, ms).
    TakeVersatz {
        teil: usize,
        spur: usize,
        sechzehntel: f32,
        ms: f32,
    },
    Hoerbar {
        #[serde(default)]
        teil: usize,
        maske: u16,
    },
    /// Teile (Lauf 9): wählen (im Stand sofort, laufend am Taktende), Anzahl, Länge in Sechzehnteln, KETTE.
    TeilWahl {
        teil: usize,
    },
    TeilAnzahl {
        anzahl: usize,
    },
    TeilLaenge {
        teil: usize,
        sechzehntel: f64,
    },
    TeilKette {
        an: bool,
    },
    /// Metronom (Lauf 7, T8): an = Aufnahme läuft; Pegel 0–1; `klang` 0 KLICK, 1 HOLZ, 2 BEEP.
    Metronom {
        an: bool,
        pegel: f32,
        klang: u8,
    },
    /// PLAY mit Vorzähler (Takte).
    StartVorzaehler {
        takte: u8,
    },
    /// FORMEN einer Spur (Lauf 9, T10; vorher Kit-Editor): Anteile 0–1, Zeiten in Sekunden, Auswahl als Zahl. Fehlt
    /// ein Feld, gilt die Grundstellung.
    Form {
        /// Teile-Umbau (T1): Teil, für den die Einstellung gilt; fehlt = alle Teile (Stände vor dem Umbau).
        #[serde(default)]
        teil: Option<u8>,
        spur: usize,
        #[serde(default)]
        start: f32,
        #[serde(default = "eins")]
        laenge: f32,
        #[serde(default)]
        attack: f32,
        #[serde(default)]
        sustain: f32,
        /// RELEASE in Sekunden; fehlt = Ausklang des Klangs.
        #[serde(default)]
        release: Option<f32>,
        /// 0 Tiefpass, 1 Hochpass, 2 Bandpass.
        #[serde(default)]
        filter: u8,
        #[serde(default = "eins")]
        frequenz: f32,
        #[serde(default)]
        resonanz: f32,
        #[serde(default, rename = "filterHuelle")]
        filter_huelle: f32,
        /// 0 Tonhöhe, 1 Filter, 2 Lautstärke.
        #[serde(default, rename = "lfoZiel")]
        lfo_ziel: u8,
        #[serde(default = "lfo_tempo_grund", rename = "lfoTempo")]
        lfo_tempo: u8,
        #[serde(default, rename = "lfoTiefe")]
        lfo_tiefe: f32,
        /// 0 Sinus, 1 Dreieck, 2 Rechteck, 3 Säge.
        #[serde(default, rename = "lfoForm")]
        lfo_form: u8,
        #[serde(default)]
        drive: f32,
        #[serde(default)]
        bitcrush: f32,
        /// 0 vom Klang, 1 MONO, 2 POLY.
        #[serde(default)]
        stimmen: u8,
        #[serde(default)]
        glide: f32,
        #[serde(default = "unison_grund")]
        unison: u8,
        #[serde(default)]
        choke: u8,
        /// Lauf 13 (B35): GRANULAR, TONHÖHE, SCHLEIFE (0 wie Klang, 1 an, 2 aus), ZUFALL; fehlt = Grundstellung.
        #[serde(default, rename = "kornPos")]
        korn_pos: f32,
        #[serde(default = "korn_groesse_grund", rename = "kornGroesse")]
        korn_groesse: f32,
        #[serde(default, rename = "kornDichte")]
        korn_dichte: f32,
        #[serde(default, rename = "kornStreuung")]
        korn_streuung: f32,
        #[serde(default, rename = "tonStart")]
        ton_start: f32,
        #[serde(default = "ton_zeit_grund", rename = "tonZeit")]
        ton_zeit: f32,
        #[serde(default = "ton_kurve_grund", rename = "tonKurve")]
        ton_kurve: f32,
        #[serde(default)]
        schleife: u8,
        #[serde(default, rename = "schleifeStart")]
        schleife_start: f32,
        #[serde(default = "eins", rename = "schleifeLaenge")]
        schleife_laenge: f32,
        #[serde(default, rename = "schleifeBlende")]
        schleife_blende: f32,
        #[serde(default, rename = "zufallTon")]
        zufall_ton: f32,
        #[serde(default, rename = "zufallLautst")]
        zufall_lautst: f32,
        #[serde(default, rename = "zufallStart")]
        zufall_start: f32,
        #[serde(default, rename = "zufallFilter")]
        zufall_filter: f32,
        /// F27: UNISON-Verstimmung in Cent und Einblende des Vibratos in Sekunden; fehlt = wie vor F27.
        #[serde(default = "unison_cent_grund", rename = "unisonCent")]
        unison_cent: u8,
        /// Millisekunden.
        #[serde(default = "lfo_einblende_grund", rename = "lfoEinblende")]
        lfo_einblende: u16,
    },
    /// PAN einer Spur −1…+1 (Lauf 7, T15).
    Pan {
        /// Teile-Umbau (T1): Teil, für den die Einstellung gilt; fehlt = alle Teile (Stände vor dem Umbau).
        #[serde(default)]
        teil: Option<u8>,
        spur: usize,
        wert: f32,
    },
    /// Lauf 13 (B40): Gesamtpegel der Bediengeräusche aus SETUP (0 = aus).
    GeraeuschPegel {
        pegel: f32,
    },
    Tempo {
        bpm: f64,
    },
    Start,
    Halt,
    Springen {
        pos: f64,
        /// T2: Anfang des laufenden Teils, wenn mitten im Teil begonnen wird; fehlt = der Teil beginnt bei `pos` neu.
        #[serde(default)]
        start: Option<f64>,
    },
    Seed {
        seed: u32,
    },
    /// PUNCH-IN (Lauf 5): Maske der gehaltenen/eingerasteten Effekte.
    PunchIn {
        maske: u16,
    },
    /// Spuren mit Kick-Klang (Lauf 6, K7).
    KickSpuren {
        #[serde(default)]
        teil: usize,
        maske: u16,
    },
    /// „Drums zusammenkleben“ (Lauf 6, K6): Menge 0–1.
    DrumKleber {
        menge: f32,
    },
    /// Ein Pedal auf allen Drums zusammen (F11): MIX 0–1; 0 = aus.
    DrumPedal {
        pedal: PedalJs,
        menge: f32,
    },
    /// Die drei Regler eines Pedals (F11), je 0–1 — `ort` „spur“ (mit `spur`; `teil` fehlt = alle Teile), „drums“
    /// oder „summe“.
    Pedal {
        pedal: PedalJs,
        ort: PedalOrtJs,
        #[serde(default)]
        teil: Option<u8>,
        #[serde(default)]
        spur: usize,
        werte: [f32; 3],
    },
    /// Spur-Effekte (Lauf 5): je Platz [Preset-Nummer oder null, Menge 0–1].
    Kette {
        /// Teile-Umbau (T1): Teil, für den die Einstellung gilt; fehlt = alle Teile (Stände vor dem Umbau).
        #[serde(default)]
        teil: Option<u8>,
        spur: usize,
        plaetze: [(Option<u8>, f32); 3],
    },
    /// Lauf 17 (B46): KORRIGIEREN · TEMPO, HARMONIE · INTERVALL und TÖNE VON (`hvon`, H3; fehlt = TONART), VOCODER · TÖNE
    /// VON (fehlt = keine Spur), KLANG, MISCHUNG (je 0–1) und die TONART als Tonklassen (Bit 0 = C).
    Stimme {
        /// Teile-Umbau (T1): Teil, für den die Einstellung gilt; fehlt = alle Teile (Stände vor dem Umbau).
        #[serde(default)]
        teil: Option<u8>,
        spur: usize,
        tempo: f32,
        intervall: u8,
        #[serde(default)]
        hvon: Option<usize>,
        #[serde(default)]
        von: Option<usize>,
        klang: f32,
        mischung: f32,
        skala: u16,
        skala7: u16,
    },
    /// MASTER · HALL (Lauf 12, T5): je 0–100.
    Raum {
        groesse: f32,
        daempfung: f32,
        vor: f32,
        pegel: f32,
    },
    /// MASTER · ECHO (Lauf 12, T5): ZEIT 0–4, RÜCKKOPPLUNG und FILTER 0–90, PING-PONG.
    EchoWerte {
        zeit: u8,
        rueck: f32,
        filter: f32,
        #[serde(rename = "pingPong")]
        ping_pong: bool,
    },
    /// MASTER (Lauf 9, T12): vier Plätze der Summe — Index in den MASTER-Presets (`null` = leer), Menge 0–1.
    Summe {
        plaetze: [(Option<u8>, f32); 4],
    },
    /// TAKTART (Lauf 9, T14): 0 = 4/4, 1 = 3/4, 2 = 6/8.
    Taktart {
        wert: u8,
    },
    /// MIX · ECHO je Spur (Lauf 9, T12): Anteil 0–1.
    Echo {
        /// Teile-Umbau (T1): Teil, für den die Einstellung gilt; fehlt = alle Teile (Stände vor dem Umbau).
        #[serde(default)]
        teil: Option<u8>,
        spur: usize,
        anteil: f32,
    },
    Klangformung {
        /// Teile-Umbau (T1): Teil, für den die Einstellung gilt; fehlt = alle Teile (Stände vor dem Umbau).
        #[serde(default)]
        teil: Option<u8>,
        spur: usize,
        filter: f32,
        decay: f32,
        hall: f32,
    },
    Lautstaerke {
        /// Teile-Umbau (T1): Teil, für den die Einstellung gilt; fehlt = alle Teile (Stände vor dem Umbau).
        #[serde(default)]
        teil: Option<u8>,
        spur: usize,
        wert: f32,
    },
    Master {
        wert: f32,
    },
    NoteAn {
        spur: usize,
        ton: u8,
        velo: u8,
        /// Gleiten in Sekunden (Lauf 7, T9: zweites Pad auf einer einstimmigen Spur), fehlt = 0.
        #[serde(default)]
        gleiten: f32,
    },
    NoteAus {
        spur: usize,
        ton: u8,
    },
    Vorhoeren {
        spur: usize,
        ton: u8,
        velo: u8,
        steps: f64,
    },
    Leeren,
}

/// Lauf 17: Anteil 0–1 aus der Oberfläche; eine Zahl, die keine ist, gilt als 0 (FEHLER E7: nur endliche Zahlen an den
/// Motor).
pub(super) fn anteil(x: f32) -> f32 {
    if x.is_finite() {
        x.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

impl From<JsBefehl> for Befehl {
    fn from(b: JsBefehl) -> Self {
        match b {
            JsBefehl::Step {
                teil,
                spur,
                index,
                toene,
                laenge,
                velo,
                chance,
                gleiten,
                ratchet,
                mikro,
                bedingung,
                lock_filter,
                lock_decay,
                lock_hall,
                spielart,
                arp_tempo,
                bruchteil,
                locks,
                ohne_ton,
            } => Befehl::Step {
                teil,
                spur,
                index,
                step: Some(Step {
                    toene: Toene::neu(&toene),
                    laenge,
                    velo,
                    chance,
                    gleiten,
                    ratchet,
                    mikro,
                    bedingung,
                    locks: {
                        let mut l = motor::formung::Locks::default();
                        (l.filter, l.decay, l.hall) = (lock_filter, lock_decay, lock_hall);
                        // Auch die Ziele ohne eigenen Namen (Pedale, Stimm-Effekte); eine unbekannte Nummer bleibt weg.
                        for (z, w) in locks {
                            l.setzen_nr(z, w);
                        }
                        l
                    },
                    art: spielart,
                    arp_tempo,
                    bruchteil,
                    ohne_ton,
                }),
            },
            JsBefehl::StepLoeschen { teil, spur, index } => Befehl::Step {
                teil,
                spur,
                index,
                step: None,
            },
            JsBefehl::SpurLaenge { teil, spur, laenge } => {
                Befehl::SpurLaenge { teil, spur, laenge }
            }
            JsBefehl::Swing { teil, spur, anteil } => Befehl::Swing { teil, spur, anteil },
            JsBefehl::SpurTempo { teil, spur, stufe } => Befehl::SpurTempo { teil, spur, stufe },
            JsBefehl::TakeVersatz {
                teil,
                spur,
                sechzehntel,
                ms,
            } => Befehl::TakeVersatz {
                teil,
                spur,
                sechzehntel,
                ms,
            },
            JsBefehl::Hoerbar { teil, maske } => Befehl::Hoerbar { teil, maske },
            JsBefehl::TeilWahl { teil } => Befehl::TeilWahl(teil),
            JsBefehl::TeilAnzahl { anzahl } => Befehl::TeilAnzahl(anzahl),
            JsBefehl::TeilLaenge { teil, sechzehntel } => Befehl::TeilLaenge { teil, sechzehntel },
            JsBefehl::TeilKette { an } => Befehl::TeilKette(an),
            JsBefehl::Metronom { an, pegel, klang } => Befehl::Metronom {
                an,
                pegel,
                art: klang,
            },
            JsBefehl::StartVorzaehler { takte } => Befehl::StartMitVorzaehler(takte),
            JsBefehl::Pan { teil, spur, wert } => Befehl::Pan { teil, spur, wert },
            JsBefehl::GeraeuschPegel { pegel } => Befehl::GeraeuschPegel(pegel),
            JsBefehl::Form {
                teil,
                spur,
                start,
                laenge,
                attack,
                sustain,
                release,
                filter,
                frequenz,
                resonanz,
                filter_huelle,
                lfo_ziel,
                lfo_tempo,
                lfo_tiefe,
                lfo_form,
                drive,
                bitcrush,
                stimmen,
                glide,
                unison,
                choke,
                korn_pos,
                korn_groesse,
                korn_dichte,
                korn_streuung,
                ton_start,
                ton_zeit,
                ton_kurve,
                schleife,
                schleife_start,
                schleife_laenge,
                schleife_blende,
                zufall_ton,
                zufall_lautst,
                zufall_start,
                zufall_filter,
                unison_cent,
                lfo_einblende,
            } => {
                use motor::formen::{FilterTyp, LfoForm, LfoZiel, SchleifeArt, Stimmen};
                Befehl::Form {
                    teil,
                    spur,
                    form: motor::formen::Form {
                        start,
                        laenge,
                        attack_s: attack,
                        sustain,
                        release_s: release,
                        filter: match filter {
                            1 => FilterTyp::Hochpass,
                            2 => FilterTyp::Bandpass,
                            _ => FilterTyp::Tiefpass,
                        },
                        frequenz,
                        resonanz,
                        filter_huelle,
                        lfo_ziel: match lfo_ziel {
                            1 => LfoZiel::Filter,
                            2 => LfoZiel::Lautstaerke,
                            _ => LfoZiel::Tonhoehe,
                        },
                        lfo_tempo,
                        lfo_tiefe,
                        lfo_form: match lfo_form {
                            1 => LfoForm::Dreieck,
                            2 => LfoForm::Rechteck,
                            3 => LfoForm::Saege,
                            4 => LfoForm::SaegeAb,
                            _ => LfoForm::Sinus,
                        },
                        drive,
                        bitcrush,
                        stimmen: match stimmen {
                            1 => Stimmen::Mono,
                            2 => Stimmen::Poly,
                            _ => Stimmen::VomKlang,
                        },
                        glide_s: glide,
                        unison,
                        choke,
                        korn_pos,
                        korn_groesse_s: korn_groesse,
                        korn_dichte,
                        korn_streuung,
                        ton_start,
                        ton_zeit_s: ton_zeit,
                        ton_kurve,
                        schleife: match schleife {
                            1 => SchleifeArt::An,
                            2 => SchleifeArt::Aus,
                            _ => SchleifeArt::WieKlang,
                        },
                        schleife_start,
                        schleife_laenge,
                        schleife_blende,
                        zufall_ton,
                        zufall_lautst,
                        zufall_start,
                        zufall_filter,
                        unison_cent,
                        lfo_einblende_ms: lfo_einblende,
                    },
                }
            }
            JsBefehl::Tempo { bpm } => Befehl::Tempo(bpm),
            JsBefehl::Start => Befehl::Start,
            JsBefehl::Halt => Befehl::Halt,
            JsBefehl::Springen { pos, start: None } => Befehl::Springen(pos),
            JsBefehl::Springen {
                pos,
                start: Some(start),
            } => Befehl::SpringenImTeil { pos, start },
            JsBefehl::Seed { seed } => Befehl::Seed(seed),
            JsBefehl::Summe { plaetze } => Befehl::Summe(plaetze),
            JsBefehl::Raum {
                groesse,
                daempfung,
                vor,
                pegel,
            } => Befehl::Raum(motor::formung::RaumWerte {
                groesse,
                daempfung,
                vor,
                pegel,
            }),
            JsBefehl::EchoWerte {
                zeit,
                rueck,
                filter,
                ping_pong,
            } => Befehl::EchoWerte(motor::effekte::EchoWerte {
                zeit,
                rueck,
                filter,
                ping_pong,
            }),
            JsBefehl::Echo { teil, spur, anteil } => Befehl::Echo { teil, spur, anteil },
            JsBefehl::Taktart { wert } => Befehl::Taktart(wert),
            JsBefehl::Kette {
                teil,
                spur,
                plaetze,
            } => Befehl::Kette {
                teil,
                spur,
                plaetze,
            },
            JsBefehl::Stimme {
                teil,
                spur,
                tempo,
                intervall,
                hvon,
                von,
                klang,
                mischung,
                skala,
                skala7,
            } => Befehl::Stimme {
                teil,
                spur,
                werte: motor::stimmfx::StimmWerte {
                    tempo: anteil(tempo),
                    intervall: intervall.min(3),
                    harm_von: hvon.filter(|&v| v < 16),
                    von: von.filter(|&v| v < 16),
                    klang: anteil(klang),
                    mischung: anteil(mischung),
                    skala: skala & 0xFFF,
                    skala7: skala7 & 0xFFF,
                },
            },
            JsBefehl::PunchIn { maske } => Befehl::PunchIn(maske),
            JsBefehl::KickSpuren { teil, maske } => Befehl::KickSpuren { teil, maske },
            JsBefehl::DrumKleber { menge } => Befehl::DrumKleber(menge),
            JsBefehl::DrumPedal { pedal, menge } => Befehl::DrumPedal {
                pedal: pedal.into(),
                menge,
            },
            JsBefehl::Pedal {
                pedal,
                ort,
                teil,
                spur,
                werte,
            } => Befehl::Pedal {
                ort: match ort {
                    PedalOrtJs::Spur => motor::motor::PedalOrt::Spur { teil, spur },
                    PedalOrtJs::Drums => motor::motor::PedalOrt::Drums,
                    PedalOrtJs::Summe => motor::motor::PedalOrt::Summe,
                },
                pedal: pedal.into(),
                werte,
            },
            JsBefehl::Klangformung {
                teil,
                spur,
                filter,
                decay,
                hall,
            } => Befehl::Klangformung {
                teil,
                spur,
                filter,
                decay,
                hall,
            },
            JsBefehl::Lautstaerke { teil, spur, wert } => Befehl::Lautstaerke { teil, spur, wert },
            JsBefehl::Master { wert } => Befehl::Master(wert),
            JsBefehl::NoteAn {
                spur,
                ton,
                velo,
                gleiten,
            } => Befehl::NoteAn {
                a: Anschlag {
                    spur,
                    ton,
                    velo,
                    dauer: None,
                },
                gleiten_s: gleiten.clamp(0.0, 2.0),
            },
            JsBefehl::NoteAus { spur, ton } => Befehl::NoteAus { spur, ton },
            JsBefehl::Vorhoeren {
                spur,
                ton,
                velo,
                steps,
            } => Befehl::Vorhoeren {
                spur,
                ton,
                velo,
                steps,
            },
            JsBefehl::Leeren => Befehl::Leeren,
        }
    }
}

/// Befehle der Oberfläche einzeln lesen: Ein unlesbarer (etwa eine Nicht-Zahl aus einer beschädigten Projektdatei)
/// fällt allein weg. Als `Vec<JsBefehl>` gelesen machte er den ganzen Stapel ungültig, und das Projekt blieb ohne
/// Meldung stumm. Zurück kommen die lesbaren in ihrer Reihenfolge und die Zahl der abgelehnten.
pub(super) fn befehle_lesen(liste: Vec<serde_json::Value>) -> (Vec<Befehl>, u32) {
    let mut gut = Vec::with_capacity(liste.len());
    let mut abgelehnt = 0;
    for roh in liste {
        match serde_json::from_value::<JsBefehl>(roh) {
            Ok(b) => gut.push(b.into()),
            Err(_) => abgelehnt += 1,
        }
    }
    (gut, abgelehnt)
}
