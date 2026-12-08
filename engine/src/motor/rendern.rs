//! Das Rechnen eines Audio-Blocks: Stimmen, Kanalzug je Spur, Busse, Summe, Limiter, Status. Derselbe Code für den
//! Audio-Callback und den Offline-Render; er fordert keinen Speicher an.

use super::*;

impl Motor {
    /// Rechnet Stereo-Frames (verschachtelt) addierend in `out`, in Abschnitten der Zwischenpuffer-Größe.
    /// `beginn` = Frame-Versatz von `out` im laufenden Block (für die Takt-Lage des Pumpens).
    pub(super) fn rendern_stimmen(&mut self, out: &mut [f32], beginn: usize) {
        for (k, teil) in out.chunks_mut(ABSCHNITT * 2).enumerate() {
            self.rendern_abschnitt(teil, beginn + k * ABSCHNITT);
        }
    }

    /// Jede Stimme rechnet in den Zwischenpuffer; dann Decay und DJ-Filter (Spur-Wert oder LOCK des Steps),
    /// Summe in `out`, Hall-Anteil in den gemeinsamen Raum. In Grundstellung wird nichts davon gerechnet: Der Puffer
    /// enthält genau die Werte, die die Stimme sonst direkt addiert hätte (0 + x = x), darum bleibt es bitgleich.
    /// Spuren mit aktiver Effekt-Kette (Lauf 5) sammeln ihre Stimmen in einem eigenen Bus, der nach den Stimmen durch
    /// die Kette läuft; alle anderen addieren wie bisher direkt (gleiche Reihenfolge der Summe, bitgleich).
    pub(super) fn rendern_abschnitt(&mut self, out: &mut [f32], beginn: usize) {
        let n = out.len();
        let rate = self.rate as f32;
        self.hall_ein[..n].fill(0.0);
        self.echo_ein[..n].fill(0.0);
        let mut echo_send = false;
        // Über einen Bus laufen Spuren mit aktiver Kette (Lauf 5) und — bei aktivem „Drums zusammenkleben“ — die
        // Drum-Spuren 1–8 (Lauf 6, K6). Alle anderen addieren direkt (bitgleich zum Stand ohne Effekte).
        let kleber = self.drum_kleber > 0.0;
        // Pedale auf allen Drums zusammen (F11) brauchen den Drum-Bus ebenso; nicht im Stem.
        self.drum_pedale.iter_mut().for_each(Platz::anfangen);
        let drum_fuzz = self.summe && self.drum_pedale.iter().any(Platz::aktiv);
        let drum_bus = kleber || drum_fuzz;
        let mut mit_kette = [false; SPUREN];
        let mut ueber_bus = [false; SPUREN];
        for (spur, ps) in self.plaetze.iter_mut().enumerate() {
            ps.iter_mut().for_each(Platz::anfangen);
            mit_kette[spur] = ps.iter().any(Platz::aktiv);
            ueber_bus[spur] = mit_kette[spur] || (drum_bus && spur < DRUM_SPUREN);
            // Lauf 12, T6: Spuren ohne Bus nutzen ihren Abschnitt als Zwischensumme für die Pegelanzeige (der Ausgang
            // wird weiter direkt addiert — bitgleich).
            self.spur_bus[spur * ABSCHNITT * 2..][..n].fill(0.0);
        }
        // Lautstärke je Spur: steht sie, rechnet die Stimme wie bisher mit dem festen Wert (bitgleich); wandert sie
        // (Regler, Rückgängig), folgt sie je Sample in ~10 ms (gegen Knackser, unabhängig von Blockgrenzen).
        // Die Stimme rechnet dann mit dem Zielwert und jeder Frame wird mit Ist/Ziel multipliziert: Ist der Wert
        // angekommen, ist der Faktor genau 1 — so klingt es gleich, ob der Rest des Abschnitts oder erst der nächste
        // Abschnitt den festen Wert nimmt (T1: Export = Echtzeit).
        let mut bewegt = [false; SPUREN];
        let mut basis = [0.0f32; SPUREN];
        for (spur, b) in bewegt.iter_mut().enumerate() {
            let soll = self.werte[spur].pegel;
            basis[spur] = soll;
            let ist = &mut self.pegel_ist[spur];
            if ist.is_nan() {
                *ist = soll;
            }
            if *ist == soll {
                continue;
            }
            *b = true;
            if soll == 0.0 {
                basis[spur] = 1.0;
            }
            for x in self.pegel_lauf[spur * ABSCHNITT..][..n / 2].iter_mut() {
                *ist = naeher(*ist, soll, self.glaettung, 1e-5);
                *x = if soll == 0.0 { *ist } else { *ist / soll };
            }
        }
        // K1: MASTER (einer für alle), PAN, REVERB- und ECHO-Anteil je Spur.
        let glaettung = self.glaettung;
        let mengen_schritt = 1.0 - (1.0 - glaettung).powi(MENGEN_RASTER as i32);
        // B8 (Effekt-Prüfung, Willi 2026-11-30): MASTER ist die Lautstärke am Ende, nach Summen-Effekten und PUNCH-IN
        // (`rendern`); hier rechnet der Mix mit 1, damit GLUE, TAPE, LOUDER und MAXIMIZER nicht an MASTER hängen.
        let master_soll = 1.0f32;
        let master_bewegt = false;
        // Auf dem direkten Weg steckt MASTER in der Stimme: Sie rechnet mit dem Ziel (bei Ziel 0 mit 1), und am Ende
        // wird jeder Frame mit Ist/Ziel (bzw. Ist) multipliziert — angekommen ist das genau 1.
        let master_basis = if master_bewegt && master_soll == 0.0 {
            1.0
        } else {
            master_soll
        };
        let mut pan_bewegt = [false; SPUREN];
        let mut hall_bewegt = [false; SPUREN];
        let mut echo_bewegt = [false; SPUREN];
        for spur in 0..SPUREN {
            let bereich = spur * ABSCHNITT..spur * ABSCHNITT + n / 2;
            pan_bewegt[spur] = gleiten(
                &mut self.pan_ist[spur],
                self.spuren[spur].pan,
                glaettung,
                &mut self.pan_lauf[bereich.clone()],
            );
            hall_bewegt[spur] = gleiten(
                &mut self.hall_ist[spur],
                hall_anteil(self.werte[spur].hall),
                glaettung,
                &mut self.hall_lauf[bereich.clone()],
            );
            echo_bewegt[spur] = gleiten(
                &mut self.echo_ist[spur],
                self.werte[spur].echo,
                glaettung,
                &mut self.echo_lauf[bereich],
            );
        }
        for i in 0..self.stimmen.len() {
            if !self.stimmen[i].aktiv() {
                continue;
            }
            let spur = self.stimmen[i].spur;
            if spur >= SPUREN {
                continue;
            }
            let sz = self.werte[spur];
            // Automation L1: LAUTST. eines Steps ersetzt für seinen Ton die Lautstärke der Spur (ohne deren Gleitung).
            let lautst = self.stimmen[i]
                .locks
                .wert(crate::formung::LockZiel::Lautst)
                .map(|p| p.clamp(0.0, 1.0));
            let spur_pegel = lautst.unwrap_or(basis[spur]);
            // Über den Bus: Master erst nach Kette/Drum-Bus (Prüfbefund 2 Lauf 5: sonst bestimmte Master, wie hart
            // der Kompressor arbeitet). Der Hall-Anteil der Stimme bekommt Master dann eigens (Lauf 6: vorher fehlte
            // er, Master 0 klang über den Hall weiter). Direkter Weg unverändert (bitgleich).
            let (pegel, hall_master) = if ueber_bus[spur] {
                (spur_pegel, master_soll)
            } else {
                (spur_pegel * master_basis, 1.0)
            };
            let form = self.spuren[spur].form;
            let fjs = self.seq.frames_je_step();
            let st = &mut self.stimmen[i];
            // Automation L1: FORMEN-Locks des Tons (bzw. eines leeren Steps danach) gelten beim Rechnen.
            let form = form.mit_locks(&st.locks);
            // BEWEGUNG (T10): Schritt je Frame aus Tempo und LFO-TEMPO; auf die Tonhöhe rechnet ihn die Stimme selbst.
            if form.lfo_tiefe > 0.0 {
                let periode = crate::formen::lfo_periode(form.lfo_tempo, fjs, self.rate as f64);
                let f = st.frames;
                st.lfo.schritt_ab(f, 1.0 / periode.max(1.0));
                st.lfo.tiefe = form.lfo_tiefe;
                st.lfo.form = form.lfo_form;
                st.lfo.ton = form.lfo_ziel == crate::formen::LfoZiel::Tonhoehe;
                // Willi 2026-11-30: nur Melodie-Klänge blenden das Vibrato ein; Drum- und FX-Teile (`perkussiv`) bewegen
                // ihre Tonhöhe sofort in voller Tiefe wie vor F27. Am Klang entschieden, nicht an der Spur (wie CHOKE).
                st.lfo.einblende = if st.klang.as_ref().is_some_and(|k| k.perkussiv) {
                    0
                } else {
                    form.lfo_einblende_ms as u64 * self.rate as u64 / 1000
                };
            } else {
                st.lfo.ton = false;
            }
            let frames_vorher = st.frames;
            let filter_soll = st.locks.filter.map_or(sz.filter, f32::from);
            let decay = st.locks.decay.map_or(sz.decay, f32::from);
            let hall = hall_anteil(st.locks.hall.map_or(sz.hall, f32::from));
            let puffer = &mut self.stimme_puffer[..n];
            puffer.fill(0.0);
            // Endet die Stimme in diesem Abschnitt, gehören ihr nur die Frames bis zum Ende: Filter-Nachklingen und
            // Summe enden genau dort (Lauf 7, T1 — vorher am Abschnittsende, dann hing der Klang davon ab, wo ein
            // Block aufhört).
            let eingang = self
                .stimm_lagen
                .get(spur)
                .map(|l| crate::stimmfx::StimmEingang {
                    lage: l,
                    traeger: l.werte.von.and_then(|v| self.traeger.get(v)),
                    harm_traeger: l.werte.harm_von.and_then(|v| self.traeger.get(v)),
                    frame: self.seq.frame + beginn as u64,
                });
            let ende = st.rendern_mit(puffer, pegel, eingang);
            let mut lebt = ende.is_none();
            let mut frames = ende.unwrap_or(n / 2);
            if bewegt[spur] && lautst.is_none() {
                let lauf = &self.pegel_lauf[spur * ABSCHNITT..][..frames];
                for (frame, g) in puffer.as_chunks_mut::<2>().0.iter_mut().zip(lauf) {
                    frame[0] *= *g;
                    frame[1] *= *g;
                }
            }
            let sustain = form.sustain;
            if let Some(t60) = decay_t60(decay) {
                // −60 dB nach t60: Faktor je Frame. Ohne SUSTAIN endet die Stimme unter −80 dB genau an diesem Frame; mit
                // SUSTAIN (T10) klingt sie auf diesem Pegel weiter (HÜLLKURVE · DECAY = KLANG-DECAY, eine Quelle).
                let m = (-6.907_755 / (t60 * rate)).exp();
                // HÜLLKURVE wie an Digitakt/Digitone: DECAY beginnt nach der Einblende (Gegenprüfung Lauf 9, Zwischenhalt
                // 2, Befund 1 — vorher liefen beide ab dem Anschlag, ATTACK + kurzes DECAY blieb fast stumm).
                let einblende = st.einblende();
                for (k, frame) in puffer[..frames * 2]
                    .as_chunks_mut::<2>()
                    .0
                    .iter_mut()
                    .enumerate()
                {
                    if frames_vorher + (k as u64) < einblende {
                        continue;
                    }
                    if st.abkling < ABKLING_ENDE {
                        if sustain <= 0.0 {
                            frames = k;
                            lebt = false;
                            break;
                        }
                        st.abkling = 0.0;
                    }
                    let g = if sustain > 0.0 {
                        sustain + (1.0 - sustain) * st.abkling
                    } else {
                        st.abkling
                    };
                    frame[0] *= g;
                    frame[1] *= g;
                    st.abkling *= m;
                }
                if st.abkling < ABKLING_ENDE && sustain <= 0.0 {
                    lebt = false;
                }
            } else if st.abkling < 1.0 {
                // DECAY wurde auf „natürlich“ gedreht, während der Ton schon abklang: Er bleibt auf dem Pegel, den er
                // erreicht hat, und fällt von dort nur noch wie der Klang selbst. Vorher sprang er auf volle Lautstärke
                // zurück (Knack). Ohne je abgeklungen zu sein (`abkling` 1) wird nichts gerechnet (bitgleich).
                let g = if sustain > 0.0 {
                    sustain + (1.0 - sustain) * st.abkling
                } else {
                    st.abkling
                };
                for x in puffer[..frames * 2].iter_mut() {
                    *x *= g;
                }
            }
            let puffer = &mut puffer[..frames * 2];
            // FORMEN · DRECK (Lauf 8 Kit-Editor, seit Lauf 9 für alle Klänge): DRIVE, dann BITCRUSH je Stimme — in Grundstellung nicht gerechnet (bitgleich).
            // DRIVE sitzt vor Spur-Lautstärke und Master (wie am Gerät vor dem Fader): durch den Pegel teilen, sättigen,
            // wieder mal Pegel — sonst bestimmte der Master, wie stark es zerrt (vgl. Prüfbefund 2, Lauf 5).
            // C1 (Effekt-Prüfung, Willi 2026-11-30): vierfach überabgetastet (Halbband-Stufen aus `fuzz.rs`), damit keine
            // gespiegelten Obertöne entstehen; nur gerechnet, wenn DRIVE in dieser Note einmal über 0 stand.
            if st.drive > 0.0 && !st.drive_an {
                st.drive_an = true;
                // Am Frame vor diesem Abschnitt gemessen: der Anschlag selbst (Frame 0) läuft gleich verzögert.
                if frames_vorher > 0 {
                    st.drive_einlauf = Some(crate::effekte::Einlauf::default());
                }
            }
            if st.drive_an && pegel > 0.0 {
                let (vor, nach) = crate::formen::drive_werte(st.drive);
                let an = st.drive > 0.0;
                for frame in puffer.as_chunks_mut::<2>().0 {
                    let gew = match st.drive_einlauf.as_mut() {
                        Some(e) => e.gewicht(crate::fuzz::TROCKEN as u32, rate, 1.0),
                        None => 1.0,
                    };
                    let ein = *frame;
                    for (k, x) in frame.iter_mut().enumerate() {
                        *x = st.drive_vierfach[k].rechnen(*x / pegel, |y| {
                            // DRIVE per Lock wieder auf 0: der Weg bleibt (keine Zeitverschiebung), ohne Sättigung.
                            if an {
                                crate::formen::drive(y, vor, nach)
                            } else {
                                y
                            }
                        }) * pegel;
                        *x = ein[k] + gew * (*x - ein[k]);
                    }
                }
            }
            // BITCRUSH ebenso vor dem Pegel (Abschluss-Gegenprüfung Lauf 8, Befund 1: sonst quantisierte er bei leisem
            // Master oder leiser Spur alles auf null — die Spur verstummte).
            if st.bitcrush > 0.0 && pegel > 0.0 {
                let (stufen, halten) = crate::formen::crush_werte(st.bitcrush);
                for x in puffer.iter_mut() {
                    *x /= pegel;
                }
                st.crush
                    .rechnen(puffer, stufen, crate::formen::halten_bei(halten, rate));
                for x in puffer.iter_mut() {
                    *x *= pegel;
                }
            }
            // FORMEN (T10): LFO auf die Lautstärke (Tremolo bis Stille), dann der FORMEN-Filter vor dem DJ-Filter —
            // Eckfrequenz mit Hüllkurve (bis 6 Oktaven) und LFO (±4 Oktaven), Koeffizienten alle 16 Frames ab dem
            // Anschlag (nicht am Block — Export = Echtzeit). In Grundstellung nichts davon.
            let lfo = st.lfo;
            if form.lfo_auf(crate::formen::LfoZiel::Lautstaerke) {
                for (k, frame) in puffer.as_chunks_mut::<2>().0.iter_mut().enumerate() {
                    let g = 1.0 - form.lfo_tiefe * 0.5 + lfo.wert(frames_vorher + k as u64) * 0.5;
                    frame[0] *= g;
                    frame[1] *= g;
                }
            }
            // ZUFALL · FILTER (Lauf 13): der Schlag ist um `zufall_okt` dunkler — der FORMEN-Filter rechnet dann auch in
            // Grundstellung (ganz offen minus die gewürfelten Oktaven).
            let zufall_okt = st.zufall_okt;
            // K1: Frequenz und Resonanz gleiten zum Regler. Solange sie wandern, rechnet der Zweig darunter; stehen
            // sie, der bisherige (bitgleich).
            if st.form_freq_ist.is_nan() {
                st.form_freq_ist = form.frequenz;
                st.form_reso_ist = form.resonanz;
            }
            let form_wandert =
                st.form_freq_ist != form.frequenz || st.form_reso_ist != form.resonanz;
            if form_wandert {
                // Wie der feste Zweig alle 16 Frames ab dem Anschlag neue Koeffizienten; an denselben Stellen rücken
                // Frequenz und Resonanz ein Stück zum Ziel (also unabhängig von Blockgrenzen). Der Pegelausgleich der
                // Resonanz gleitet mit.
                let schritt = 1.0 - (1.0 - glaettung).powi(16);
                let t60 = decay_t60(decay);
                let bandpass = form.filter == crate::formen::FilterTyp::Bandpass;
                let mut koef = Koef::mit_guete(20.0, rate, 0.7);
                let mut ausgleich = 1.0;
                for (k, frame) in puffer.as_chunks_mut::<2>().0.iter_mut().enumerate() {
                    let f = frames_vorher + k as u64;
                    let raster = f.is_multiple_of(16);
                    if raster {
                        st.form_freq_ist = naeher(st.form_freq_ist, form.frequenz, schritt, 1e-4);
                        st.form_reso_ist = naeher(st.form_reso_ist, form.resonanz, schritt, 1e-4);
                    }
                    if raster || k == 0 {
                        let fc = f - f % 16;
                        let huelle =
                            crate::formen::huelle(fc as f32 / rate, form.attack_s, t60, sustain);
                        let mut okt = form.filter_huelle * 6.0 * huelle;
                        if form.lfo_auf(crate::formen::LfoZiel::Filter) {
                            okt += lfo.wert(fc) * 4.0;
                        }
                        okt += zufall_okt;
                        koef = Koef::mit_guete(
                            crate::formen::filter_hz(st.form_freq_ist, okt),
                            rate,
                            crate::formen::guete(st.form_reso_ist),
                        );
                        ausgleich = if bandpass {
                            1.0
                        } else {
                            crate::formen::resonanz_ausgleich(st.form_reso_ist)
                        };
                    }
                    *frame = st.form_filter.frame_typ(*frame, &koef, form.filter);
                    frame[0] *= ausgleich;
                    frame[1] *= ausgleich;
                }
            } else if form.filter_an() || zufall_okt != 0.0 {
                let q = crate::formen::guete(form.resonanz);
                let t60 = decay_t60(decay);
                let mut koef = Koef::mit_guete(20.0, rate, q);
                for (k, frame) in puffer.as_chunks_mut::<2>().0.iter_mut().enumerate() {
                    let f = frames_vorher + k as u64;
                    if f.is_multiple_of(16) || k == 0 {
                        let fc = f - f % 16;
                        let huelle =
                            crate::formen::huelle(fc as f32 / rate, form.attack_s, t60, sustain);
                        let mut okt = form.filter_huelle * 6.0 * huelle;
                        if form.lfo_auf(crate::formen::LfoZiel::Filter) {
                            okt += lfo.wert(fc) * 4.0;
                        }
                        okt += zufall_okt;
                        koef =
                            Koef::mit_guete(crate::formen::filter_hz(form.frequenz, okt), rate, q);
                    }
                    *frame = st.form_filter.frame_typ(*frame, &koef, form.filter);
                }
                // Ausgleich nur für Tief- und Hochpass; der Bandpass ist schon auf 0 dB in der Mitte normiert (Gegenprüfung
                // Lauf 9, Zwischenhalt 2, Befund 11).
                let g = if form.filter == crate::formen::FilterTyp::Bandpass {
                    1.0
                } else {
                    crate::formen::resonanz_ausgleich(form.resonanz)
                };
                if g != 1.0 {
                    for x in puffer.iter_mut() {
                        *x *= g;
                    }
                }
            }
            // PAN (T15): Balance — zur Seite hin wird die andere leiser, die Mitte bleibt unverändert (bitgleich).
            // UNISON (T10) verteilt die Stimmen dazu im Panorama.
            if pan_bewegt[spur] {
                let lauf = &self.pan_lauf[spur * ABSCHNITT..][..frames];
                for (f, spur_pan) in puffer.as_chunks_mut::<2>().0.iter_mut().zip(lauf) {
                    let pan = (spur_pan + st.pan).clamp(-1.0, 1.0);
                    f[0] *= (1.0 - pan).min(1.0);
                    f[1] *= (1.0 + pan).min(1.0);
                }
            } else {
                let pan = (self.spuren[spur].pan + st.pan).clamp(-1.0, 1.0);
                if pan != 0.0 {
                    let (l, r) = ((1.0 - pan).min(1.0), (1.0 + pan).min(1.0));
                    for f in puffer.as_chunks_mut::<2>().0 {
                        f[0] *= l;
                        f[1] *= r;
                    }
                }
            }
            // Reglerbewegung je Sample geglättet (gegen Treppenstufen im Klang; Lauf 7, T1 — vorher je Abschnitt, dann
            // klangen Echtzeit und Export verschieden). Eine neue Note startet direkt beim Sollwert. Koeffizienten werden
            // nur neu gerechnet, solange der Wert wandert.
            if st.filter_ist.is_nan() {
                st.filter_ist = filter_soll;
            }
            if st.filter_ist == filter_soll {
                if let Some((hochpass, hz)) = filter_ecke(st.filter_ist) {
                    st.filter.rechnen(puffer, hochpass, hz, rate);
                }
            } else {
                for frame in puffer.as_chunks_mut::<2>().0 {
                    let rest = filter_soll - st.filter_ist;
                    st.filter_ist = if rest.abs() < 0.05 {
                        filter_soll
                    } else {
                        st.filter_ist + rest * self.glaettung
                    };
                    if let Some((hochpass, hz)) = filter_ecke(st.filter_ist) {
                        *frame = st.filter.frame(*frame, &Koef::neu(hz, rate), hochpass);
                    }
                }
            }
            // K1: MASTER auf dem direkten Weg, nach allem, was mit dem festen Pegel rechnet (DRIVE, BITCRUSH).
            if master_bewegt && !ueber_bus[spur] {
                let lauf = &self.master_lauf[..frames];
                for (f, m) in puffer.as_chunks_mut::<2>().0.iter_mut().zip(lauf) {
                    let g = if master_soll == 0.0 {
                        *m
                    } else {
                        *m / master_soll
                    };
                    f[0] *= g;
                    f[1] *= g;
                }
            }
            let ziel: &mut [f32] = if ueber_bus[spur] {
                &mut self.spur_bus[spur * ABSCHNITT * 2..][..n]
            } else {
                &mut *out
            };
            for (o, x) in ziel.iter_mut().zip(puffer.iter()) {
                *o += *x;
            }
            if !ueber_bus[spur] {
                for (m, x) in self.spur_bus[spur * ABSCHNITT * 2..][..puffer.len()]
                    .iter_mut()
                    .zip(puffer.iter())
                {
                    *m += *x;
                }
            }
            // Über den Bus kommt MASTER eigens an die Anteile; wandert er, je Frame (auf dem direkten Weg steckt er
            // schon im Puffer).
            let master_anteil = if master_bewegt && ueber_bus[spur] {
                Wert::Lauf(&self.master_lauf[..frames])
            } else {
                Wert::Fest(hall_master)
            };
            // Ein LOCK des Steps gilt für seinen Ton sofort (ohne Gleitung, wie LAUTST.).
            let hall_wert = if hall_bewegt[spur] && st.locks.hall.is_none() {
                Wert::Lauf(&self.hall_lauf[spur * ABSCHNITT..][..frames])
            } else {
                Wert::Fest(hall)
            };
            if hall > 0.0 || hall_wert.wandert() {
                anteil_dazu(
                    &mut self.hall_ein[..puffer.len()],
                    puffer,
                    hall_wert,
                    master_anteil,
                );
            }
            // MIX · ECHO (T12): wie HALL ein Anteil am gemeinsamen Raum, Master eigens.
            let echo_wert = if echo_bewegt[spur] {
                Wert::Lauf(&self.echo_lauf[spur * ABSCHNITT..][..frames])
            } else {
                Wert::Fest(sz.echo)
            };
            if sz.echo > 0.0 || echo_wert.wandert() {
                echo_send = true;
                anteil_dazu(
                    &mut self.echo_ein[..puffer.len()],
                    puffer,
                    echo_wert,
                    master_anteil,
                );
            }
            if !lebt {
                let k = self.stimmen[i].freigeben();
                self.wegwerfen(k);
            }
        }
        // Busse: Kette, dann in den Ausgang bzw. in den Drum-Bus; Hall-/Echo-Anteile der Presets in die Räume.
        if ueber_bus.iter().any(|&k| k) {
            let (anker_frame, anker_pos) = self.seq.anker();
            let takt = Takt {
                anker_frame,
                anker_pos,
                frames_je_step: self.seq.frames_je_step(),
                laeuft: self.seq.laeuft,
                frame: self.seq.frame + beginn as u64,
                kick: (self.kick_maske[self.teil] != 0).then_some(self.kicks),
                takt_steps: self.seq.taktart.takt(),
            };
            if drum_bus {
                self.drum_bus[..n].fill(0.0);
            }
            for (spur, _) in ueber_bus.iter().enumerate().filter(|(_, k)| **k) {
                let bus = &mut self.spur_bus[spur * ABSCHNITT * 2..][..n];
                let rh = &mut self.rueck_hall[spur];
                // K1: Wandert die Menge eines Effekts (Regler, Lock, Ein- und Ausschalten), rechnet die Kette in Stücken
                // bis zum nächsten Rasterpunkt (alle 16 Frames ab Frame 0 des Motors, also unabhängig von Blockgrenzen),
                // und an jedem Rasterpunkt rücken die Mengen näher. Steht alles: ein Stück wie zuvor (bitgleich).
                let wandert = self.plaetze[spur].iter().any(Platz::wandert);
                let mut von = 0;
                while von < n / 2 {
                    let frame = takt.frame + von as u64;
                    let bis = if wandert {
                        if frame.is_multiple_of(MENGEN_RASTER) {
                            for platz in self.plaetze[spur].iter_mut() {
                                platz.naeher(mengen_schritt);
                            }
                        }
                        (von + (MENGEN_RASTER - frame % MENGEN_RASTER) as usize).min(n / 2)
                    } else {
                        n / 2
                    };
                    let stueck = &mut bus[von * 2..bis * 2];
                    let takt = Takt { frame, ..takt };
                    let (mut hall, mut echo) = (0.0, 0.0);
                    for platz in self.plaetze[spur].iter_mut() {
                        let (h, e) =
                            platz.rechnen(&self.presets, stueck, rate, takt, Some(&mut *rh));
                        hall += h;
                        echo += e;
                    }
                    let master = if master_bewegt {
                        Wert::Lauf(&self.master_lauf[von..bis])
                    } else {
                        Wert::Fest(master_soll)
                    };
                    if hall > 0.0 {
                        let ziel = &mut self.hall_ein[von * 2..bis * 2];
                        anteil_dazu(ziel, stueck, Wert::Fest(hall), master);
                    }
                    if echo > 0.0 {
                        let ziel = &mut self.echo_ein[von * 2..bis * 2];
                        anteil_dazu(ziel, stueck, Wert::Fest(echo), master);
                    }
                    von = bis;
                }
                let master = if master_bewegt {
                    Wert::Lauf(&self.master_lauf[..n / 2])
                } else {
                    Wert::Fest(master_soll)
                };
                if drum_bus && spur < DRUM_SPUREN {
                    for (d, x) in self.drum_bus[..n].iter_mut().zip(bus.iter()) {
                        *d += *x;
                    }
                } else {
                    anteil_dazu(out, bus, Wert::Fest(1.0), master);
                }
            }
            if drum_fuzz {
                // Pedale auf allen Drums gemeinsam, vor GLUE (der Kompressor fasst danach zusammen). Die Mengen wandern
                // wie bei den Spur-Ketten in Stücken bis zum Rasterpunkt (K1).
                let wandert = self.drum_pedale.iter().any(Platz::wandert);
                let mut von = 0;
                while von < n / 2 {
                    let frame = takt.frame + von as u64;
                    let bis = if wandert {
                        if frame.is_multiple_of(MENGEN_RASTER) {
                            for platz in self.drum_pedale.iter_mut() {
                                platz.naeher(mengen_schritt);
                            }
                        }
                        (von + (MENGEN_RASTER - frame % MENGEN_RASTER) as usize).min(n / 2)
                    } else {
                        n / 2
                    };
                    for platz in self.drum_pedale.iter_mut() {
                        platz.rechnen(
                            &self.presets,
                            &mut self.drum_bus[von * 2..bis * 2],
                            rate,
                            Takt { frame, ..takt },
                            None,
                        );
                    }
                    von = bis;
                }
            }
            if drum_bus {
                if kleber {
                    // „Drums zusammenkleben“ (K6, Vorbild Analog Rytm: Kompressor im Kit, auf allen Drums gemeinsam):
                    // Werte aus `assets/effekte.json`, Menge wie bei den Spur-Presets.
                    let (staerke, zu, los) = self.kleber_werte;
                    kompressor(
                        &mut self.kleber_zustand,
                        &mut self.drum_bus[..n],
                        staerke * self.drum_kleber,
                        zu,
                        los,
                        rate,
                    );
                }
                let master = if master_bewegt {
                    Wert::Lauf(&self.master_lauf[..n / 2])
                } else {
                    Wert::Fest(master_soll)
                };
                anteil_dazu(out, &self.drum_bus[..n], Wert::Fest(1.0), master);
            }
        }
        // Pegel je Spur (Lauf 12, T6): Spitze des Abschnitts, vor Master — auf dem direkten Weg steckt Master schon in der
        // Stimme und wird herausgerechnet (bei Master 0 ist dort nichts zu messen); ein Bus misst nach seiner Kette.
        for (spur, spitze) in self.spitzen.iter_mut().enumerate() {
            let p = self.spur_bus[spur * ABSCHNITT * 2..][..n]
                .iter()
                .fold(0.0f32, |a, x| a.max(x.abs()));
            // B8: MASTER kommt erst am Ende, die Spitze der Spur ist schon die ohne MASTER.
            *spitze = spitze.max(p);
        }
        // Echo: mit Kette, ECHO-Anteil einer Spur oder Nachklang.
        if ueber_bus.iter().any(|&k| k) || echo_send || !self.echo.leer() {
            self.echo
                .rechnen(&self.echo_ein[..n], out, self.seq.frames_je_step());
        }
        self.hall.rechnen(&self.hall_ein[..n], out);
        // MASTER (T12): Summen-Effekte nach Hall und Echo, vor dem Metronom; nicht in Stems.
        self.master_plaetze.iter_mut().for_each(Platz::anfangen);
        if self.summe && self.master_plaetze.iter().any(Platz::aktiv) {
            let (anker_frame, anker_pos) = self.seq.anker();
            let takt = Takt {
                anker_frame,
                anker_pos,
                frames_je_step: self.seq.frames_je_step(),
                laeuft: self.seq.laeuft,
                frame: self.seq.frame + beginn as u64,
                kick: None,
                takt_steps: self.seq.taktart.takt(),
            };
            // K1: wandernde Mengen der Summen-Effekte wie bei den Spur-Ketten in Stücken bis zum Rasterpunkt.
            let wandert = self.master_plaetze.iter().any(Platz::wandert);
            let mut von = 0;
            while von < n / 2 {
                let frame = takt.frame + von as u64;
                let bis = if wandert {
                    if frame.is_multiple_of(MENGEN_RASTER) {
                        for platz in self.master_plaetze.iter_mut() {
                            platz.naeher(mengen_schritt);
                        }
                    }
                    (von + (MENGEN_RASTER - frame % MENGEN_RASTER) as usize).min(n / 2)
                } else {
                    n / 2
                };
                let takt = Takt { frame, ..takt };
                for platz in self.master_plaetze.iter_mut() {
                    platz.rechnen(
                        &self.master_presets,
                        &mut out[von * 2..bis * 2],
                        rate,
                        takt,
                        None,
                    );
                }
                von = bis;
            }
        }
        // B8: MASTER wirkt am Ende auf alles, auch auf das Metronom.
        self.metronom.rechnen(out, 1.0);
    }

    /// Takt am Anfang des Blocks für PUNCH-IN (ganzer Mix, mit den Kicks des Teils).
    pub(super) fn takt_jetzt(&self) -> Takt {
        let (anker_frame, anker_pos) = self.seq.anker();
        Takt {
            anker_frame,
            anker_pos,
            frames_je_step: self.seq.frames_je_step(),
            laeuft: self.seq.laeuft,
            frame: self.seq.frame,
            kick: (self.kick_maske[self.teil] != 0).then_some(self.kicks),
            takt_steps: self.seq.taktart.takt(),
        }
    }

    /// Ein Audio-Block (Stereo, verschachtelt, wird überschrieben): Befehle abholen, Termine des Sequencers
    /// sample-genau anschlagen, Stimmen rechnen, Status veröffentlichen.
    pub fn rendern(&mut self, out: &mut [f32]) {
        self.befehle_abholen();
        out.fill(0.0);
        // Band-Modell des PUNCH-IN (Willi 2026-10-30): Hält ein Zeit-Effekt, rechnet der Motor nur so viele Frames
        // weiter, wie der Effekt abspielt — Sequencer, Stimmen und Räume stehen und laufen beim Loslassen dort weiter.
        let frames = if self.summe {
            let takt = self.takt_jetzt();
            self.punchin.bedarf(out.len() / 2, takt)
        } else {
            out.len() / 2
        };
        let (quelle, _) = out.split_at_mut(frames * 2);
        let pos = self.seq.position();
        let anzahl = self.seq.termine(frames, &mut self.termine);
        // Termine des Sequencers und Arp-Töne (T12) der Reihe nach, jeweils sample-genau: bis zum nächsten rechnen,
        // dann ausführen. Ein Termin, der ein Arpeggio startet, kann im selben Block weitere Arp-Töne auslösen.
        let anfang = self.seq.frame;
        let (mut i, mut von) = (0, 0);
        loop {
            let tv = if i < anzahl {
                self.termine[i].versatz
            } else {
                usize::MAX
            };
            let (av, arp_spur) = self.naechster_arp(anfang, frames);
            let n = tv.min(av);
            if n == usize::MAX {
                break;
            }
            if n > von {
                self.rendern_stimmen(&mut quelle[von * 2..n * 2], von);
                von = n;
            }
            if tv <= av {
                let t = self.termine[i];
                self.termin_ausfuehren(t);
                i += 1;
            } else {
                self.arp_schlag(arp_spur, anfang, av);
            }
        }
        self.rendern_stimmen(&mut quelle[von * 2..], von);
        // PUNCH-IN auf dem ganzen Mix (nimmt immer auf; rechnet nur, wenn etwas an ist oder nachklingt).
        if self.summe {
            let takt = self.takt_jetzt();
            self.punchin.rechnen(out, frames, takt);
        }
        // B8 (Effekt-Prüfung, Willi 2026-11-30): MASTER nach Summen-Effekten und PUNCH-IN, vor dem Schutz-Limiter; gleitet
        // wie bisher (K1). Auch in Stems (dort steckte MASTER vorher auf dem direkten Weg).
        let soll = self.master;
        let glaettung = self.glaettung;
        if self.master_ist.is_nan() {
            // Nach dem Leeren (Laden, Export) gilt MASTER sofort, ohne Gleiten.
            self.master_ist = soll;
        }
        if self.master_ist == soll {
            if soll != 1.0 {
                for x in out.iter_mut() {
                    *x *= soll;
                }
            }
        } else {
            for frame in out.as_chunks_mut::<2>().0 {
                self.master_ist = naeher(self.master_ist, soll, glaettung, 1e-5);
                frame[0] *= self.master_ist;
                frame[1] *= self.master_ist;
            }
        }
        // Vorhören (Lauf 10, B19): nach PUNCH-IN (das gehört zum Stück), vor dem Schutz-Limiter; ohne Vorhör-Stimme wird nichts gerechnet
        // (Grundstellung bitgleich).
        let pegel = VORHOER_PEGEL * self.master;
        for i in 0..self.vorhoer.len() {
            if self.vorhoer[i].aktiv() && self.vorhoer[i].rendern(out, pegel).is_some() {
                let k = self.vorhoer[i].freigeben();
                self.wegwerfen(k);
            }
        }
        // K8: Schutz-Limiter am Ende (019 „fester Schutz-Limiter“, wie der Ausgangs-Limiter an Grooveboxen): greift
        // sofort ab −0,3 dBFS, gibt in 100 ms wieder frei. Darunter wird mit genau 1 multipliziert (bitgleich).
        let frei = (-1.0 / (0.1 * self.rate as f32)).exp();
        // Lauf 12, T6 (Regel E17): Summenpegel links/rechts vor dem Limiter und sein kleinster Faktor im Block.
        let (mut summe_l, mut summe_r, mut tiefster) = (0.0f32, 0.0f32, 1.0f32);
        for frame in out.as_chunks_mut::<2>().0 {
            if !self.summe {
                break;
            }
            summe_l = summe_l.max(frame[0].abs());
            summe_r = summe_r.max(frame[1].abs());
            let spitze = frame[0].abs().max(frame[1].abs());
            // Nicht-endliche Werte (Programmierfehler) nicht in den Limiter-Zustand lassen; die Klemme fängt sie.
            let soll = if spitze.is_finite() && spitze > LIMIT {
                LIMIT / spitze
            } else {
                1.0
            };
            self.limiter = if soll < self.limiter {
                soll
            } else {
                let g = soll + frei * (self.limiter - soll);
                if g > 0.999_99 { 1.0 } else { g }
            };
            if self.limiter != 1.0 {
                frame[0] *= self.limiter;
                frame[1] *= self.limiter;
                tiefster = tiefster.min(self.limiter);
            }
            // Letzte Sicherung (der Limiter hält schon unter 1).
            frame[0] = frame[0].clamp(-1.0, 1.0);
            frame[1] = frame[1].clamp(-1.0, 1.0);
        }
        // Bediengeräusche (Lauf 13, B40): hinter Limiter und Pegelmessung, unabhängig vom Master; nie im Export.
        if self.geraeusche_hoerbar {
            self.geraeusche.rendern(out);
            for x in out.iter_mut() {
                *x = x.clamp(-1.0, 1.0);
            }
        }
        for (a, s) in self.status.spur_pegel.iter().zip(self.spitzen.iter_mut()) {
            Status::pegel_melden(a, *s);
            *s = 0.0;
        }
        Status::pegel_melden(&self.status.summe_pegel[0], summe_l);
        Status::pegel_melden(&self.status.summe_pegel[1], summe_r);
        Status::pegel_melden(&self.status.eingriff_db, -20.0 * tiefster.log10());
        self.status.pos.store(pos.to_bits(), Ordering::Release);
        self.status
            .frames_je_step
            .store(self.seq.frames_je_step().to_bits(), Ordering::Release);
        self.status.frame.store(self.seq.frame, Ordering::Release);
        self.status.laeuft.store(self.seq.laeuft, Ordering::Release);
        if let Some(l) = self.seq.take_lauf {
            self.status
                .take_start
                .store(l.start.map_or(0, |f| f + 1), Ordering::Release);
            self.status
                .take_ende
                .store(l.ende.map_or(0, |f| f + 1), Ordering::Release);
        }
        self.status
            .teil
            .store(self.seq.teil as u64, Ordering::Release);
        self.status
            .start
            .store(self.seq.start.to_bits(), Ordering::Release);
        self.seq.frame += frames as u64;
    }
}

/// K1: Lässt `ist` je Frame in ~10 ms (`glaettung`) zu `soll` laufen und schreibt den Verlauf nach `lauf`. `false`,
/// wenn der Wert steht: Dann bleibt `lauf` unberührt und der Aufrufer rechnet mit dem festen Wert wie zuvor
/// (bitgleich). Je Frame, nie je Block, damit Echtzeit und Export gleich klingen (Lehre Nr. 108, 113).
pub(super) fn gleiten(ist: &mut f32, soll: f32, glaettung: f32, lauf: &mut [f32]) -> bool {
    if ist.is_nan() {
        *ist = soll;
    }
    if *ist == soll {
        return false;
    }
    for x in lauf.iter_mut() {
        *ist = naeher(*ist, soll, glaettung, 1e-5);
        *x = *ist;
    }
    true
}

/// Ein Schritt von `ist` zu `soll`: um den Anteil `schritt` des Rests, unter `nah` genau aufs Ziel. Reicht der Schritt
/// nicht mehr für die nächste darstellbare Zahl (nahe 1 ab einem Rest von etwa 1,4 · 10⁻⁵), ebenfalls aufs Ziel — sonst
/// bliebe der Wert kurz davor für immer stehen und gälte weiter als wandernd.
pub(super) fn naeher(ist: f32, soll: f32, schritt: f32, nah: f32) -> f32 {
    let rest = soll - ist;
    let neu = ist + rest * schritt;
    if rest.abs() < nah || neu == ist {
        soll
    } else {
        neu
    }
}

/// Ein Faktor, der über den Abschnitt fest ist oder je Frame wandert (`gleiten`).
#[derive(Clone, Copy)]
pub(super) enum Wert<'a> {
    Fest(f32),
    Lauf(&'a [f32]),
}

impl Wert<'_> {
    fn wandert(&self) -> bool {
        matches!(self, Wert::Lauf(_))
    }
    fn bei(&self, frame: usize) -> f32 {
        match self {
            Wert::Fest(x) => *x,
            Wert::Lauf(l) => l[frame],
        }
    }
}

/// `ziel += quelle · a · b` (Stereo, verschachtelt). Sind beide Faktoren fest, wird wie zuvor mit einem einzigen
/// Produkt gerechnet (bitgleich); ist `a · b` genau 1, ohne Multiplikation.
pub(super) fn anteil_dazu(ziel: &mut [f32], quelle: &[f32], a: Wert, b: Wert) {
    if let (Wert::Fest(a), Wert::Fest(b)) = (a, b) {
        let g = a * b;
        for (z, x) in ziel.iter_mut().zip(quelle.iter()) {
            *z += *x * g;
        }
        return;
    }
    let (z, q) = (ziel.as_chunks_mut::<2>().0, quelle.as_chunks::<2>().0);
    for (k, (z, x)) in z.iter_mut().zip(q.iter()).enumerate() {
        let g = a.bei(k) * b.bei(k);
        z[0] += x[0] * g;
        z[1] += x[1] * g;
    }
}
