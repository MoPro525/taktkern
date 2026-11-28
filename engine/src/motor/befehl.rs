//! Die Befehle der Bedienung an den Motor (`Befehl`) und wie der Motor sie ausführt (`Motor::befehl`).

use super::*;

/// Wo ein Pedal sitzt.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum PedalOrt {
    /// Auf einer Spur; `teil` = der Teil, für den die Einstellung gilt (`None` = alle Teile).
    Spur {
        teil: Option<u8>,
        spur: usize,
    },
    Drums,
    Summe,
}

#[derive(Debug, Clone)]
pub enum Befehl {
    /// Klang einer Spur setzen (`None` = leer). Der alte geht in den Müll.
    ///
    /// Klang, Kette, Stimme, Klangformung, Lautstärke, Echo, Form und Pan gelten seit dem Teile-Umbau (T1) je Teil: der
    /// Motor merkt sie für jeden Teil und übernimmt sie, sobald dieser Teil klingt.
    Klang {
        /// Teil, für den die Einstellung gilt (Willi 2026-10-25, T1: jeder Teil hat eigene); `None` = alle Teile.
        teil: Option<u8>,
        spur: usize,
        klang: Option<Arc<Klang>>,
    },
    /// Note anschlagen. `gleiten_s > 0` auf einer einstimmigen Spur: an die laufende Note anschließen (P-8).
    NoteAn {
        a: Anschlag,
        gleiten_s: f32,
    },
    /// Note einmal in ihrer Länge vorhören (Step gesetzt, Lauf 2 F4). Länge in Steps der Spur; der Motor rechnet
    /// sie mit Tempo und Spur-Tempo in Frames um.
    Vorhoeren {
        spur: usize,
        ton: u8,
        velo: u8,
        steps: f64,
    },
    /// Lauf 10 (B19): einen Klang aus einer Liste vorhören, der (noch) keiner Spur gehört — auf einer eigenen
    /// Vorhör-Stimme, neutral (ohne FORMEN, Spur-Regler und Effekte), so laut wie eine Spur in Grundstellung, mit
    /// Master und Schutz-Limiter. Ein neuer Klang blendet den vorigen kurz aus. `dauer_s` kappt lange Klänge.
    VorhoerKlang {
        klang: Arc<Klang>,
        ton: u8,
        velo: u8,
        dauer_s: f32,
    },
    /// Note loslassen (Pad losgelassen).
    NoteAus {
        spur: usize,
        ton: u8,
    },
    /// Alle Stimmen in 10 ms ausblenden und beenden (L7).
    Stopp,
    /// PUNCH-IN (Lauf 5, K2): Maske der gehaltenen/eingerasteten Effekte (Bit = Pad wie im Mockup).
    PunchIn(u16),
    /// „Drums zusammenkleben“ (Lauf 6, K6): Menge 0–1 auf dem gemeinsamen Drum-Bus der Spuren 1–8; 0 = aus.
    DrumKleber(f32),
    /// Ein Pedal auf allen Drums zusammen (F11): MIX 0–1 auf dem Drum-Bus, vor GLUE; 0 = aus.
    DrumPedal {
        pedal: crate::pedale::Pedal,
        menge: f32,
    },
    /// Die drei Regler eines Pedals (F11, je 0–1) für eine Spur in einem Teil, die Drums zusammen oder die Summe. Ob
    /// es läuft und sein MIX, bestimmen `Kette`, `DrumPedal` und `Summe`.
    Pedal {
        ort: PedalOrt,
        pedal: crate::pedale::Pedal,
        werte: crate::pedale::PedalWerte,
    },
    /// Spuren mit Kick-Klang (Lauf 6, K7): Pumpen duckt auf ihre Anschläge.
    /// je Teil (Prüfbefund 12, Lauf 7: verschiedene Teile haben verschiedene Kick-Spuren).
    KickSpuren {
        teil: usize,
        maske: u16,
    },
    /// Spur-Effekte (Lauf 5, K1): je Platz Preset-Nummer in `effekte::presets()` (oder keins) und Menge 0–1.
    Kette {
        /// Teil, für den die Einstellung gilt (Willi 2026-10-25, T1: jeder Teil hat eigene); `None` = alle Teile.
        teil: Option<u8>,
        spur: usize,
        plaetze: [(Option<u8>, f32); PLAETZE],
    },
    /// MASTER (Lauf 9, T12): bis zu vier Summen-Effekte (Index in `master_presets`, Menge 0–1). Nur auf der Summe —
    /// im WAV-Export, nicht in Stems.
    Summe([(Option<u8>, f32); crate::effekte::MASTER_PLAETZE]),
    /// TAKTART des Projekts (Lauf 9, T14): 0 = 4/4, 1 = 3/4, 2 = 6/8.
    Taktart(u8),
    /// MASTER · HALL (Lauf 12, T5): GRÖSSE, DÄMPFUNG, VORVERZÖGERUNG, PEGEL des gemeinsamen Halls (im ganzen Song).
    Raum(crate::formung::RaumWerte),
    /// MASTER · ECHO (Lauf 12, T5): ZEIT, RÜCKKOPPLUNG, FILTER, PING-PONG des gemeinsamen Echos.
    EchoWerte(crate::effekte::EchoWerte),
    /// MIX · ECHO je Spur (Lauf 9, T12): Anteil 0–1 am gemeinsamen Echo (wie HALL am Hall).
    Echo {
        /// Teil, für den die Einstellung gilt (Willi 2026-10-25, T1: jeder Teil hat eigene); `None` = alle Teile.
        teil: Option<u8>,
        spur: usize,
        anteil: f32,
    },
    /// Seite KLANG je Spur (Lauf 4; seit T1 je Teil): FILTER (50 offen), DECAY (100 natürlich), HALL (0 aus),
    /// je 0–100.
    Klangformung {
        /// Teil, für den die Einstellung gilt (Willi 2026-10-25, T1: jeder Teil hat eigene); `None` = alle Teile.
        teil: Option<u8>,
        spur: usize,
        filter: f32,
        decay: f32,
        hall: f32,
    },
    /// Spur-Lautstärke als Verstärkung (0–1).
    Lautstaerke {
        /// Teil, für den die Einstellung gilt (Willi 2026-10-25, T1: jeder Teil hat eigene); `None` = alle Teile.
        teil: Option<u8>,
        spur: usize,
        wert: f32,
    },
    /// Master-Lautstärke als Verstärkung (0–1).
    Master(f32),
    /// Step setzen oder löschen (`None`) — in Teil `teil` (Lauf 9: jeder Teil hat eigene Noten).
    Step {
        teil: usize,
        spur: usize,
        index: usize,
        step: Option<Step>,
    },
    /// Lauf 16 (B34): aktiver Take einer Vocals-Spur in Teil `teil` (`None` = keiner). Er ersetzt dort den Klang der
    /// Spur; nur aktive Takes liegen im Speicher (Regel 2).
    Take {
        teil: usize,
        spur: usize,
        klang: Option<Arc<Klang>>,
    },
    /// V2 (Willi 2026-11-16, OFFSET): Versatz des aktiven Takes einer Vocals-Spur in Teil `teil` — `sechzehntel` Steps der
    /// Spur (mit ihrem Tempo) plus `ms`; positiv = später. Gilt ab sofort, auch für den klingenden Take.
    TakeVersatz {
        teil: usize,
        spur: usize,
        sechzehntel: f32,
        ms: f32,
    },
    /// Lauf 17 (B46): Einstellungen von KORRIGIEREN, HARMONIE, VOCODER einer Spur samt TONART (ihre Mengen kommen aus der
    /// Kette). Die Oberfläche schickt sie nur für Spuren mit einem Stimm-Effekt.
    Stimme {
        /// Teil, für den die Einstellung gilt (Willi 2026-10-25, T1: jeder Teil hat eigene); `None` = alle Teile.
        teil: Option<u8>,
        spur: usize,
        werte: crate::stimmfx::StimmWerte,
    },
    /// Spurlänge 1–128 Steps (G4), je Teil.
    SpurLaenge {
        teil: usize,
        spur: usize,
        laenge: usize,
    },
    /// Swing einer Spur als Anteil am vollen Ausschlag 0–1 (S4, T-2), je Teil (Willi 2026-10-26).
    Swing {
        /// Teil, für den er gilt; `None` = alle Teile.
        teil: Option<u8>,
        spur: usize,
        anteil: f64,
    },
    /// Spur-Tempo: Stufe 0 = ½×, 1 = 1×, 2 = 2×, je Teil (Willi 2026-10-26).
    SpurTempo {
        /// Teil, für den es gilt; `None` = alle Teile.
        teil: Option<u8>,
        spur: usize,
        stufe: usize,
    },
    /// Welche Spuren in Teil `teil` klingen (Stumm/Solo bereits verrechnet, G7). Bit i = Spur i.
    Hoerbar {
        teil: usize,
        maske: u16,
    },
    /// Teil wählen (Lauf 9): im Stand sofort, bei laufendem Beat am Taktende.
    TeilWahl(usize),
    /// Anzahl der Teile (1–16).
    TeilAnzahl(usize),
    /// Länge eines Teils in Sechzehnteln (ganze Takte; die Oberfläche rechnet sie aus der längsten Spur).
    TeilLaenge {
        teil: usize,
        sechzehntel: f64,
    },
    /// KETTE an: am Ende eines Teils folgt der nächste (nach dem letzten wieder Teil 1); aus: der Teil wiederholt sich.
    TeilKette(bool),
    /// Metronom (Lauf 7, T8): an = es wird aufgenommen; Lautstärke 0–1; Klang 0 KLICK, 1 HOLZ, 2 BEEP.
    Metronom {
        an: bool,
        pegel: f32,
        art: u8,
    },
    /// PLAY mit Vorzähler (REC im Stand an): `takte` Takte nur Metronom, dann Wiedergabe.
    StartMitVorzaehler(u8),
    /// Lauf 16 (B34): Take-Aufnahme der Vocals-Spur `ziel = (teil, spur)` vormerken (`None` = Aufnahme `nr` beenden; eine
    /// andere läuft weiter, Gegenprüfung B11). `nr` zählt die Aufnahmen der App; Anfang und Ende stehen danach im `Status`
    /// (`take_stand`).
    TakeAufnahme {
        nr: u32,
        ziel: Option<(usize, usize)>,
    },
    /// FORMEN einer Spur (Lauf 9, T10; vorher Kit-Editor eines Drum-Slots). RÜCKWÄRTS ist ein eigener, umgedrehter
    /// Klang. Gilt ab dem nächsten Anschlag; Filter, LFO und Lautstärke wirken auch auf klingende Noten.
    Form {
        /// Teil, für den die Einstellung gilt (Willi 2026-10-25, T1: jeder Teil hat eigene); `None` = alle Teile.
        teil: Option<u8>,
        spur: usize,
        form: crate::formen::Form,
    },
    /// PAN einer Spur (Lauf 7, T15, KIT-Seite): −1 links … 0 Mitte … +1 rechts (Balance).
    Pan {
        /// Teil, für den die Einstellung gilt (Willi 2026-10-25, T1: jeder Teil hat eigene); `None` = alle Teile.
        teil: Option<u8>,
        spur: usize,
        wert: f32,
    },
    Tempo(f64),
    /// Sequencer ab der aktuellen Position starten.
    Start,
    /// Sequencer anhalten; die Position bleibt, alle Stimmen enden (L7).
    Halt,
    /// Position setzen (Sechzehntel), z. B. 0 = zurück an den Anfang.
    Springen(f64),
    /// Position mitten im Teil setzen (T2): Der Teil hat bei `start` begonnen, gespielt wird ab `pos`.
    SpringenImTeil {
        pos: f64,
        start: f64,
    },
    /// Projekt-Seed für die Chance (B-9).
    Seed(u32),
    /// Lauf 13 (B40): Bediengeräusche — die vorab geladenen Aufnahmen (einmal nach dem Start des Stroms), ein Ereignis
    /// der Bedienung, der Gesamtpegel aus SETUP (0 = aus).
    GeraeuschBank(Arc<crate::geraeusche::Bank>),
    Geraeusch(crate::geraeusche::Ereignis),
    GeraeuschPegel(f32),
    /// Alles leeren: Muster, Position, Stimmen (L11, Projektwechsel).
    Leeren,
}

impl Motor {
    pub(super) fn befehl(&mut self, b: Befehl) {
        match b {
            Befehl::Klang { teil, spur, klang } => {
                if spur < SPUREN {
                    for t in teile_von(teil) {
                        let alt =
                            std::mem::replace(&mut self.je_teil[t][spur].klang, klang.clone());
                        self.wegwerfen(alt);
                    }
                    if teile_von(teil).contains(&self.teil) {
                        let alt = std::mem::replace(&mut self.spuren[spur].klang, klang.clone());
                        self.wegwerfen(alt);
                    }
                }
                self.wegwerfen(klang);
            }
            Befehl::NoteAn { a, gleiten_s } => {
                self.note_an(a, gleiten_s);
            }
            Befehl::Vorhoeren {
                spur,
                ton,
                velo,
                steps,
            } => {
                let faktor = self.seq.faktor[self.seq.teil]
                    .get(spur)
                    .copied()
                    .unwrap_or(1.0);
                let dauer = (steps.max(0.0) * self.seq.frames_je_step() / faktor)
                    .round()
                    .max(1.0) as u64;
                // Länge 0 auf einem Drum-Teil = voll ausklingen, wie der Sequencer es spielt (Lauf 2, F5).
                let voll = steps <= 0.0 && self.spur_klang(spur).is_some_and(|k| k.perkussiv);
                let a = Anschlag {
                    spur,
                    ton,
                    velo,
                    dauer: if voll { None } else { Some(dauer) },
                };
                self.note_an(a, 0.0);
            }
            Befehl::VorhoerKlang {
                klang,
                ton,
                velo,
                dauer_s,
            } => self.vorhoeren_klang(klang, ton, velo, dauer_s),
            Befehl::NoteAus { spur, ton } => self.note_aus(spur, ton),
            Befehl::Stopp => self.stopp(),
            // Stem-Export: keine Summen-Teile.
            Befehl::DrumKleber(_) | Befehl::DrumPedal { .. } | Befehl::PunchIn(_)
                if !self.summe => {}
            Befehl::DrumPedal { pedal, menge } => {
                self.drum_mix_grund[pedal as usize] = if menge.is_finite() {
                    menge.clamp(0.0, 1.0)
                } else {
                    0.0
                };
                // Ein stehender Lock der Summen-Bahn gilt weiter, bis der nächste kommt (B3).
                self.summe_pedale_setzen();
            }
            Befehl::Pedal { ort, pedal, werte } => match ort {
                PedalOrt::Spur { teil, spur } if spur < SPUREN => {
                    for t in teile_von(teil) {
                        self.je_teil[t][spur].pedale.setzen(pedal, werte);
                    }
                    // Ein stehender Lock gilt weiter, bis der nächste kommt (B3).
                    if teile_von(teil).contains(&self.teil) {
                        self.spur_regler_setzen(spur);
                    }
                }
                PedalOrt::Spur { .. } => {}
                PedalOrt::Drums => {
                    self.drum_pedal_grund.setzen(pedal, werte);
                    self.summe_pedale_setzen();
                }
                PedalOrt::Summe => {
                    self.summe_pedal_grund.setzen(pedal, werte);
                    self.summe_pedale_setzen();
                }
            },
            Befehl::PunchIn(maske) => self.punchin.setzen(maske),
            Befehl::KickSpuren { teil, maske } => {
                if let Some(k) = self.kick_maske.get_mut(teil) {
                    *k = maske;
                }
            }
            Befehl::DrumKleber(menge) => {
                self.kleber_grund = menge.clamp(0.0, 1.0);
                // Ein stehender Lock der Summen-Bahn gilt weiter, bis der nächste kommt (B4).
                self.kleber_setzen(self.summe_lock[SUMME_KLEBER].unwrap_or(self.kleber_grund));
            }
            Befehl::Kette {
                teil,
                spur,
                plaetze,
            } => {
                if spur < SPUREN {
                    for t in teile_von(teil) {
                        self.je_teil[t][spur].kette = plaetze;
                    }
                    if teile_von(teil).contains(&self.teil) {
                        self.kette_anwenden(spur, plaetze);
                    }
                }
            }
            Befehl::Stimme { teil, spur, werte } => {
                if spur < SPUREN {
                    for t in teile_von(teil) {
                        self.je_teil[t][spur].stimme = werte;
                    }
                    if teile_von(teil).contains(&self.teil) {
                        self.stimm_werte[spur] = werte;
                        self.stimm_lage_neu(spur);
                        // Ein stehender Lock (TEMPO, KLANG, MISCHUNG) gilt weiter, bis der nächste kommt (B3).
                        self.spur_regler_setzen(spur);
                    }
                }
            }
            Befehl::Klangformung {
                teil,
                spur,
                filter,
                decay,
                hall,
            } => self.werte_setzen(teil, spur, |w| {
                w.filter = filter.clamp(0.0, 100.0);
                w.decay = decay.clamp(0.0, 100.0);
                w.hall = hall.clamp(0.0, 100.0);
            }),
            Befehl::Lautstaerke { teil, spur, wert } => {
                self.werte_setzen(teil, spur, |w| w.pegel = wert.clamp(0.0, 1.0))
            }
            Befehl::Master(w) => self.master = w.clamp(0.0, 1.0),
            Befehl::Summe(plaetze) => {
                let anzahl = self.master_presets.len();
                for (i, (platz, (preset, menge))) in
                    self.master_plaetze.iter_mut().zip(plaetze).enumerate()
                {
                    platz.setzen(preset.map(usize::from).filter(|&i| i < anzahl), menge);
                    self.summe_grund[i] = menge.clamp(0.0, 1.0);
                    // Ein stehender Lock der Summen-Bahn gilt weiter, bis der nächste kommt (B4).
                    if let Some(l) = self.summe_lock[i] {
                        platz.menge_sofort(l);
                    }
                }
            }
            Befehl::Taktart(t) => self.seq.taktart = crate::sequencer::Taktart::aus_zahl(t),
            Befehl::Raum(w) => {
                self.raum_grund = w;
                self.raum_echo_setzen();
            }
            Befehl::EchoWerte(w) => {
                self.echo_grund = w;
                self.raum_echo_setzen();
            }
            Befehl::Echo { teil, spur, anteil } => {
                self.werte_setzen(teil, spur, |w| w.echo = anteil.clamp(0.0, 1.0));
                // Ein stehender ECHO-Lock gilt weiter, bis der nächste kommt (B3).
                if spur < SPUREN
                    && let Some(l) = self.fx_lock[spur][STEHEND_ECHO]
                {
                    self.werte[spur].echo = l;
                }
            }
            Befehl::Step {
                teil,
                spur,
                index,
                step,
            } => {
                // Auch die Summen-Bahn (B4): ihre Steps tragen nur Locks.
                if teil < TEILE && spur < crate::sequencer::BAHNEN && index < STEPS {
                    self.seq.muster[teil][spur].steps[index] = step;
                }
            }
            Befehl::SpurLaenge { teil, spur, laenge } => {
                if let Some(m) = self.seq.muster.get_mut(teil).and_then(|m| m.get_mut(spur)) {
                    m.laenge = laenge.clamp(1, STEPS);
                }
            }
            Befehl::Swing { teil, spur, anteil } => {
                for t in teile_von(teil) {
                    if let Some(x) = self.seq.swing[t].get_mut(spur) {
                        *x = anteil.clamp(0.0, 1.0);
                    }
                }
            }
            Befehl::SpurTempo { teil, spur, stufe } => {
                for t in teile_von(teil) {
                    self.seq.spur_tempo(t, spur, FAKTOREN[stufe.min(2)]);
                }
            }
            Befehl::Hoerbar { teil, maske } => {
                if teil < TEILE {
                    for spur in 0..SPUREN {
                        let an = maske & (1 << spur) != 0;
                        // Stummschalten im klingenden Teil blendet die Stimmen der Spur aus.
                        if teil == self.teil && self.seq.muster[teil][spur].hoerbar && !an {
                            self.spur_ausblenden(spur);
                        }
                        self.seq.muster[teil][spur].hoerbar = an;
                    }
                }
            }
            Befehl::TeilWahl(teil) => {
                self.seq.teil_waehlen(teil);
                // Im Stand sofort: die Stummschaltung des neuen Teils gilt ab jetzt.
                if !self.seq.laeuft {
                    self.teil_klingt(self.seq.teil);
                }
            }
            Befehl::TeilAnzahl(n) => {
                self.seq.teil_anzahl(n);
                if !self.seq.laeuft {
                    self.teil_klingt(self.seq.teil);
                }
            }
            Befehl::TeilLaenge { teil, sechzehntel } => self.seq.teil_laenge(teil, sechzehntel),
            Befehl::TeilKette(an) => self.seq.kette = an,
            Befehl::Metronom { an, pegel, art } => {
                self.seq.metronom = an;
                self.metronom.pegel = pegel.clamp(0.0, 1.0);
                self.metronom.art = crate::metronom::Art::aus_zahl(art);
            }
            Befehl::StartMitVorzaehler(takte) => {
                self.kicks = Kicks::default();
                self.seq.starten_mit_vorzaehler(takte.min(8));
                self.fx_stehend(false);
                self.fx_phasen();
            }
            Befehl::Form { teil, spur, form } => {
                let form = form.begrenzt();
                if spur < SPUREN {
                    for t in teile_von(teil) {
                        self.je_teil[t][spur].form = form;
                    }
                    if teile_von(teil).contains(&self.teil) {
                        self.spuren[spur].form = form;
                    }
                }
            }
            Befehl::Take { teil, spur, klang } => {
                if teil < TEILE && spur < SPUREN {
                    let alt = std::mem::replace(&mut self.takes[teil][spur], klang);
                    self.take_wechseln(teil, spur, alt.as_ref());
                    self.wegwerfen(alt);
                } else {
                    self.wegwerfen(klang);
                }
            }
            Befehl::TakeVersatz {
                teil,
                spur,
                sechzehntel,
                ms,
            } => {
                if teil < TEILE && spur < SPUREN {
                    let neu = (
                        if sechzehntel.is_finite() {
                            sechzehntel.clamp(-128.0, 128.0)
                        } else {
                            0.0
                        },
                        if ms.is_finite() {
                            ms.clamp(-1000.0, 1000.0)
                        } else {
                            0.0
                        },
                    );
                    if self.take_versatz[teil][spur] != neu {
                        self.take_versatz[teil][spur] = neu;
                        // Ab sofort: der klingende Take springt an die neue Stelle (wie ein Take-Wechsel).
                        if let Some(k) = self.takes[teil][spur].clone() {
                            self.take_wechseln(teil, spur, Some(&k));
                        }
                    }
                }
            }
            Befehl::Pan { teil, spur, wert } => {
                let wert = wert.clamp(-1.0, 1.0);
                if spur < SPUREN {
                    for t in teile_von(teil) {
                        self.je_teil[t][spur].pan = wert;
                    }
                    if teile_von(teil).contains(&self.teil) {
                        // Ein stehender PAN-Lock gilt weiter, bis der nächste kommt (B3).
                        self.spuren[spur].pan = self.fx_lock[spur][STEHEND_PAN].unwrap_or(wert);
                    }
                }
            }
            Befehl::Tempo(bpm) => self.seq.tempo(bpm),
            Befehl::Start => {
                // Kick-Historie gilt nur für diesen Lauf (Prüfbefund 2: alte Lücke ließ den 2. Kick klicken).
                self.kicks = Kicks::default();
                self.seq.starten();
                self.fx_stehend(false);
                self.fx_phasen();
            }
            Befehl::Halt => {
                self.seq.halten();
                // Lauf 16: Stopp bricht die Take-Aufnahme ab; Nummer 0 sagt der App, dass keine mehr läuft.
                self.seq.take_lauf = None;
                self.status.take_nr.store(0, Ordering::Release);
                self.anschlag = [None; SPUREN];
                self.stopp();
                // L2: Im Stand gelten die Mengen der Kette.
                for spur in 0..SPUREN {
                    if self.fx_lock[spur] != [None; STEHEND] {
                        self.fx_lock[spur] = [None; STEHEND];
                        self.fx_mengen_setzen(spur);
                    }
                }
                // B4: ebenso die Grundwerte der Summe.
                if self.summe_lock != [None; SUMME_STEHEND] {
                    self.summe_lock = [None; SUMME_STEHEND];
                    self.summe_setzen();
                }
            }
            Befehl::TakeAufnahme { nr, ziel: None }
                if self.status.take_nr.load(Ordering::Acquire) != nr => {}
            Befehl::TakeAufnahme { nr, ziel } => {
                let nr = if ziel.is_some() { nr } else { 0 };
                self.seq.take_lauf = ziel.map(|(teil, spur)| crate::sequencer::TakeLauf {
                    teil,
                    spur,
                    start: None,
                    ende: None,
                });
                self.status.take_start.store(0, Ordering::Release);
                self.status.take_ende.store(0, Ordering::Release);
                self.status.take_nr.store(nr, Ordering::Release);
            }
            Befehl::Springen(pos) => self.gesprungen(pos, pos),
            Befehl::SpringenImTeil { pos, start } => self.gesprungen(pos, start),
            Befehl::Seed(s) => self.seq.seed = s,
            Befehl::GeraeuschBank(b) => self.geraeusche.bank(b),
            Befehl::Geraeusch(e) => self.geraeusche.ereignis(e),
            Befehl::GeraeuschPegel(p) => self.geraeusche.pegel(p),
            Befehl::Leeren => {
                self.seq.leeren();
                self.take_versatz = [[(0.0, 0.0); SPUREN]; TEILE];
                for t in 0..TEILE {
                    for spur in 0..SPUREN {
                        let alt = self.takes[t][spur].take();
                        self.wegwerfen(alt);
                    }
                }
                // Nichts überlebt das Leeren (Analyse 2026-11-17; Lehre Nr. 109, 127, 133): Einstellungen und Klänge
                // aller Teile, die klingenden Klänge, stehende Lock-Mengen, Kick-Erkennung, Take-Bezug, Limiter. Die
                // Klänge gehen über die Müll-Schlange (keine Freigabe im Audio-Thread).
                for t in 0..TEILE {
                    for spur in 0..SPUREN {
                        let alt = self.je_teil[t][spur].klang.take();
                        self.wegwerfen(alt);
                        self.je_teil[t][spur] = SpurImTeil::default();
                    }
                }
                for spur in 0..SPUREN {
                    let alt = self.spuren[spur].klang.take();
                    self.wegwerfen(alt);
                }
                self.fx_lock = [[None; STEHEND]; SPUREN];
                self.summe_lock = [None; SUMME_STEHEND];
                self.kleber_grund = 0.0;
                self.summe_setzen();
                // Pedale: überall Grundstellung, auf den Drums aus.
                let grund = crate::pedale::PedalSatz::default();
                for p in self.plaetze.iter_mut().flatten() {
                    p.pedale = grund;
                }
                self.drum_pedal_grund = grund;
                self.summe_pedal_grund = grund;
                self.drum_mix_grund = [0.0; crate::pedale::PEDALE];
                for p in self.drum_pedale.iter_mut() {
                    p.sofort(None, 0.0);
                }
                self.summe_pedale_setzen();
                self.kick_maske = [0; TEILE];
                self.kicks = Kicks::default();
                self.anschlag = [None; SPUREN];
                self.drum_kleber = 0.0;
                self.limiter = 1.0;
                self.status.take_nr.store(0, Ordering::Release);
                self.werte = [Klangwerte::default(); SPUREN];
                self.teil = 0;
                self.pegel_ist = [f32::NAN; SPUREN];
                self.master_ist = f32::NAN;
                self.pan_ist = [f32::NAN; SPUREN];
                self.hall_ist = [f32::NAN; SPUREN];
                self.echo_ist = [f32::NAN; SPUREN];
                self.metronom.leeren();
                self.arp_lauf = [crate::arp::Lauf::default(); SPUREN];
                for p in self.master_plaetze.iter_mut() {
                    p.sofort(None, 1.0);
                }
                for s in self.spuren.iter_mut() {
                    s.pan = 0.0;
                    s.form = crate::formen::Form::default();
                }
                self.stopp();
                self.hall.leeren();
                self.echo.leeren();
                self.hall.einstellen(Default::default(), self.rate);
                self.echo.einstellen(Default::default(), self.rate);
                self.punchin.leeren();
                for ps in self.plaetze.iter_mut() {
                    for p in ps.iter_mut() {
                        p.sofort(None, 1.0);
                    }
                }
                for r in self.rueck_hall.iter_mut() {
                    r.leeren();
                }
                self.stimm_werte = [crate::stimmfx::StimmWerte::default(); SPUREN];
                self.traeger = [crate::stimmfx::Traeger::default(); SPUREN];
                for spur in 0..SPUREN {
                    self.stimm_lage_neu(spur);
                }
            }
        }
    }

    /// Lauf 17 (B46): Mengen von KORRIGIEREN, HARMONIE, VOCODER aus der Kette der Spur (eine Quelle mit MODUS, Regel 16)
    /// und ihre Einstellungen → was die Take-Stimmen der Spur bekommen.
    /// Klangwerte (KLANG-Regler, Lautstärke, Echo) einer Spur in den Teilen `teil` setzen, im klingenden auch sofort.
    pub(super) fn werte_setzen(
        &mut self,
        teil: Option<u8>,
        spur: usize,
        setzen: impl Fn(&mut Klangwerte),
    ) {
        if spur >= SPUREN {
            return;
        }
        for t in teile_von(teil) {
            setzen(&mut self.je_teil[t][spur].werte);
        }
        if teile_von(teil).contains(&self.teil) {
            setzen(&mut self.werte[spur]);
        }
    }

    pub(super) fn stimm_lage_neu(&mut self, spur: usize) {
        let Some(ps) = self.plaetze.get(spur) else {
            return;
        };
        let mut mengen = (0.0, 0.0, 0.0);
        for p in ps.iter() {
            let Some(b) = p
                .preset
                .and_then(|i| self.presets.get(i))
                .and_then(|x| x.kette.first())
            else {
                continue;
            };
            match b {
                Baustein::Korrigieren {} => mengen.0 = p.menge,
                Baustein::Harmonie {} => mengen.1 = p.menge,
                Baustein::Vocoder {} => mengen.2 = p.menge,
                _ => {}
            }
        }
        self.stimm_lagen[spur] =
            crate::stimmfx::StimmLage::neu(self.stimm_werte[spur], mengen, self.rate);
        // Spuren, die einem VOCODER oder der HARMONIE ihre Töne geben, planen ihre Steps auch stumm (Regel 10, H3).
        self.seq.traeger = (0..SPUREN)
            .flat_map(|s| {
                let (l, w) = (&self.stimm_lagen[s], &self.stimm_werte[s]);
                [
                    w.von.filter(|_| l.voc > 0.0),
                    w.harm_von.filter(|_| l.harm > 0.0),
                ]
            })
            .flatten()
            .filter(|&v| v < SPUREN)
            .fold(0, |m, v| m | 1 << v);
    }

    /// Abspielstelle setzen: Der laufende Teil hat bei `start` begonnen (`start` = `pos`: er beginnt dort neu).
    fn gesprungen(&mut self, pos: f64, start: f64) {
        self.anschlag = [None; SPUREN];
        self.seq.springen_im_teil(pos, start);
        self.teil_klingt(self.seq.teil);
        if self.seq.laeuft {
            self.fx_stehend(false);
        }
    }

    /// Holt alle wartenden Befehle ab.
    pub fn befehle_abholen(&mut self) {
        while let Ok(b) = self.rx.pop() {
            self.befehl(b);
        }
    }
}
