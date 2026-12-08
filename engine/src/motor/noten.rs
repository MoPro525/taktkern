//! Noten: Anschlagen, Stimmen belegen und verdrängen, Teilwechsel, Effekt-Ketten der Spur, Termine des Sequencers,
//! ARP, STOPP und Vorhören.

use super::*;

/// F27 (Effekt-Prüfung, Willi 2026-11-30): Verstärkung je UNISON-Stimme bei 1–4 Stimmen. `1/√n` rechnete das Panorama
/// nicht ein (2 Stimmen waren 2 dB leiser als eine); genau ist 1/√(Summe der Quadrate der Verstärkungen eines Kanals).
const UNISON_PEGEL: [f32; 4] = [1.0, 0.894, 0.667, 0.583];

impl Motor {
    /// Schlägt eine Note an; gibt die Stimme zurück, die sie spielt (für die LOCK-Werte des Steps).
    pub fn note_an(&mut self, a: Anschlag, gleiten_s: f32) -> Option<usize> {
        self.note_an_mit(a, gleiten_s, true, Locks::default())
    }

    /// Spielt die Spur einstimmig? FORMEN · STIMME MONO/POLY, in Grundstellung wie der Klang (Lauf 9, T10).
    pub(super) fn einstimmig(&self, spur: usize, klang: &Klang) -> bool {
        match self.spuren.get(spur).map(|s| s.form.stimmen) {
            Some(crate::formen::Stimmen::Mono) => true,
            Some(crate::formen::Stimmen::Poly) => false,
            _ => klang.einstimmig,
        }
    }

    /// Wie `note_an`; `abschneiden = false` lässt die laufenden Stimmen einer einstimmigen Spur klingen (Akkordtöne).
    /// `locks` = LOCK-Werte des Steps; sie gelten für jede Stimme des Tons (auch alle UNISON-Stimmen, Gegenprüfung
    /// Lauf 9, Zwischenhalt 2, Befund 5).
    pub(super) fn note_an_mit(
        &mut self,
        a: Anschlag,
        gleiten_s: f32,
        abschneiden: bool,
        locks: Locks,
    ) -> Option<usize> {
        let spur = self.spuren.get(a.spur)?;
        // Automation L1: FORMEN-Locks des Steps gelten für diesen Ton.
        let form = spur.form.mit_locks(&locks);
        let klang = self.spur_klang(a.spur)?.clone();
        let take = self
            .takes
            .get(self.teil)
            .and_then(|t| t.get(a.spur))
            .is_some_and(Option::is_some);
        let einstimmig = self.einstimmig(a.spur, &klang);
        // Lauf 17 (B46, Regeln 7, 10): jeder Ton einer Spur für einen VOCODER, der sie als TÖNE VON hat — ein neuer Ton
        // einer einstimmigen Spur beendet den vorigen. Ein Anschlag einer stummen Spur endet hier (kein Klang, kein Kick).
        if let Some(t) = self.traeger.get_mut(a.spur) {
            let jetzt = self.seq.frame + self.versatz as u64;
            // Ein Ton ohne Länge (Pad) endet spätestens wie seine Stimme (Gegenprüfung V3: kam das Loslassen nie, sang der
            // VOCODER sonst bis zum Stopp).
            let grenze = (crate::stimme::HALTE_GRENZE_S * self.rate as f32) as u64;
            t.anschlag(
                a.ton,
                jetzt,
                Some(a.dauer.unwrap_or(grenze)),
                abschneiden && (einstimmig || klang.perkussiv),
            );
        }
        if self.stumm_lauf {
            self.wegwerfen(Some(klang));
            return None;
        }
        // FORMEN · GLIDE (T10): auf einer einstimmigen Spur gleitet jede gebundene Note, auch ohne Glide im Step.
        let gleiten_s = if gleiten_s <= 0.0 && abschneiden && einstimmig {
            form.glide_s
        } else {
            gleiten_s
        };
        // Gleiten: alle gehaltenen Stimmen der Spur (mit UNISON mehrere) gleiten auf den neuen Ton.
        if einstimmig && gleiten_s > 0.0 {
            let mut erste = None;
            for i in 0..self.stimmen.len() {
                if self.stimmen[i].spur == a.spur && self.stimmen[i].haelt() {
                    self.stimmen[i].gleiten(a, gleiten_s);
                    self.stimmen[i].locks = locks;
                    if erste.is_none_or(|e: usize| self.stimmen[i].alter > self.stimmen[e].alter) {
                        erste = Some(i);
                    }
                }
            }
            if let Some(i) = erste {
                self.wegwerfen(Some(klang));
                return Some(i);
            }
        }
        // P-7: Auf einer einstimmigen Spur wird die überlappende Note am Anfang der nächsten abgeschnitten. Drum- und
        // FX-Teile ebenso (K5, Willi 2026-10-11): eine Stimme je Drum-Spur wie bei Elektron und Roland TR — jeder
        // neue Schlag (Step, Ratchet, Pad) beendet den vorigen. Der Hall klingt weiter.
        if (einstimmig || klang.perkussiv) && abschneiden {
            for s in self
                .stimmen
                .iter_mut()
                .filter(|s| s.spur == a.spur && s.aktiv())
            {
                s.ausblenden(ABSCHNEIDE_S);
            }
        }
        // CHOKE (Lauf 8, B12; Vorbild TR-808/909, MPC): Slots derselben Gruppe schneiden sich ab, mit derselben kurzen
        // Ausblende wie einstimmige Spuren. Werkskits haben keine Gruppe. Nur Einmal-Schläge, am Klang entschieden
        // (FEHLER 51; Abschluss-Gegenprüfung Befund 4): ein Bass auf einer Drum-Spur schneidet nicht und wird nicht geschnitten.
        let gruppe = if klang.perkussiv { form.choke } else { 0 };
        if gruppe != 0 {
            for s in self.stimmen.iter_mut().filter(|s| {
                s.spur != a.spur
                    && s.aktiv()
                    && s.klang.as_ref().is_some_and(|k| k.perkussiv)
                    && self
                        .spuren
                        .get(s.spur)
                        .is_some_and(|x| x.form.choke == gruppe)
            }) {
                s.ausblenden(ABSCHNEIDE_S);
            }
        }
        // K7: Anschlag einer Kick-Spur merken (Sequencer, Pads, Vorhören — wie ein Sidechain-Eingang).
        if a.spur < SPUREN && self.kick_maske[self.teil] & (1 << a.spur) != 0 {
            self.kicks.anschlag(self.seq.frame + self.versatz as u64);
        }
        // Stem-Export: andere Spuren laufen mit (Kick oben), klingen aber nicht.
        if self.stem.is_some_and(|s| s != a.spur) {
            self.wegwerfen(Some(klang));
            return None;
        }
        // UNISON (T10): 1–4 Stimmen, gleichmäßig um ±`unison_cent` (Grundstellung 15) verstimmt und im Panorama verteilt, zusammen so laut wie
        // eine (`UNISON_PEGEL`, mit Panorama gerechnet). Mit einer Stimme unverändert (bitgleich).
        let n = form.unison.clamp(1, 4) as usize;
        // Lauf 13 (B35): Zufall dieser Note für GRANULAR und ZUFALL — aus dem Seed des Projekts, Spur, Ton und der
        // Songposition des Anschlags in 1/64 Sechzehnteln (wie die Chance der Steps: gleich bei jedem Abspielen und im
        // Export; nicht der Frame seit Anlegen des Motors, der im Export bei 0 beginnt). Gestoppt steht die Position —
        // dort zählt jeder Schlag weiter, damit ein Pad nicht jedes Mal gleich klingt.
        let laeuft = self.seq.laeuft;
        if !laeuft {
            self.zufall_zaehler = self.zufall_zaehler.wrapping_add(1);
        }
        let stelle =
            (self.seq.position_bei(self.seq.frame + self.versatz as u64) * 64.0).round() as i64;
        let saat = crate::sequencer::fnv1a(&[
            self.seq.seed,
            a.spur as u32,
            a.ton as u32,
            stelle as u32,
            (stelle >> 32) as u32,
            if laeuft { 0 } else { self.zufall_zaehler },
        ]);
        // ZUFALL (A6): je Schlag einmal gewürfelt, für alle UNISON-Stimmen gleich.
        let zufall = crate::stimme::Zufall::wuerfeln(&form, saat);
        // Der Klang selbst geht an die letzte Stimme (eine Stimme: wie bisher, ohne Kopie des Zählers).
        let mut erste = None;
        // V2: Ein Take beginnt um seinen Versatz verschoben (OFFSET, FINE); ohne Versatz unberührt (bitgleich).
        let versatz = if take {
            self.take_versatz_frames(a.spur, self.take_rate(a.spur))
        } else {
            0.0
        };
        for u in 0..n - 1 {
            let f = self.stimme_belegen(
                (klang.clone(), take),
                a,
                &form,
                (u, n),
                locks,
                (saat, zufall),
            );
            if versatz != 0.0 {
                self.stimmen[f].beginn_bei(-versatz, ABSCHNEIDE_S);
            }
            erste.get_or_insert(f);
        }
        let letzte =
            self.stimme_belegen((klang, take), a, &form, (n - 1, n), locks, (saat, zufall));
        if versatz != 0.0 {
            self.stimmen[letzte].beginn_bei(-versatz, ABSCHNEIDE_S);
        }
        Some(erste.unwrap_or(letzte))
    }

    /// Eine freie (sonst die älteste) Stimme mit dem Klang anschlagen; `take` = der Klang ist der Take der Spur (F1:
    /// verdrängt wird nur eine Note, nie ein Take, `stimme_waehlen`). `platz` = (u, n): Stimme u von n im UNISON; `saat` = Zufall der Note (GRANULAR, ZUFALL).
    pub(super) fn stimme_belegen(
        &mut self,
        (klang, take): (Arc<Klang>, bool),
        a: Anschlag,
        form: &crate::formen::Form,
        (u, n): (usize, usize),
        locks: Locks,
        (saat, zufall): (u32, crate::stimme::Zufall),
    ) -> usize {
        self.zaehler += 1;
        let frei = self.stimme_waehlen(take);
        let alt = self.stimmen[frei].freigeben();
        self.wegwerfen(alt);
        let (rate, zaehler) = (self.rate, self.zaehler);
        self.stimmen[frei].anschlagen(klang, a, rate, zaehler);
        self.stimmen[frei].locks = locks;
        self.stimmen[frei].take = take;
        if !form.neutral() {
            // Jede UNISON-Stimme streut ihre Körner anders (sonst lägen sie übereinander).
            self.stimmen[frei].form(form, saat ^ (u as u32).wrapping_mul(0x9e37_79b9));
            self.stimmen[frei].zufall(zufall);
        }
        if n > 1 {
            let x = u as f32 / (n - 1) as f32 * 2.0 - 1.0;
            self.stimmen[frei].verstimmen(x * form.unison_cent as f32, UNISON_PEGEL[n - 1]);
            self.stimmen[frei].pan = x * crate::formen::UNISON_BREITE;
        }
        frei
    }

    /// Welche Stimme der nächste Anschlag bekommt (F1, B48). Immer die erste freie — ohne Engpass also dieselbe Stimme
    /// wie vor F1 (die Reihenfolge der Summe bleibt, bitgleich). Belegen Noten (ohne Takes) schon `STIMMEN` Stimmen,
    /// wird die älteste Note verdrängt: Sie blendet in `ABSCHNEIDE_S` aus (K3) und zählt nicht mehr mit, der neue
    /// Anschlag nimmt einen freien Platz (dafür die `BLENDE_STIMMEN`). Ein Take nimmt jede freie Stimme und verdrängt
    /// nichts. Ist gar kein Platz mehr frei (mehr als `BLENDE_STIMMEN` Anschläge in 5 ms), fällt wie früher die älteste
    /// Note sofort weg, nur wenn alle Stimmen Takes spielen, der älteste Take.
    pub(super) fn stimme_waehlen(&mut self, take: bool) -> usize {
        let klingt = |s: &Stimme| s.aktiv() && !s.take && !s.verdraengt;
        if !take && self.stimmen.iter().filter(|s| klingt(s)).count() >= STIMMEN {
            let aelteste = (0..self.stimmen.len())
                .filter(|&i| klingt(&self.stimmen[i]))
                .min_by_key(|&i| self.stimmen[i].alter);
            if let Some(i) = aelteste {
                self.stimmen[i].ausblenden(ABSCHNEIDE_S);
                self.stimmen[i].verdraengt = true;
            }
        }
        let aelteste = |nur_noten: bool| {
            (0..self.stimmen.len())
                .filter(|&i| self.stimmen[i].aktiv() && !(nur_noten && self.stimmen[i].take))
                .min_by_key(|&i| self.stimmen[i].alter)
        };
        self.stimmen
            .iter()
            .position(|s| !s.aktiv())
            .or_else(|| aelteste(true))
            .or_else(|| aelteste(false))
            .unwrap_or(0)
    }

    pub fn note_aus(&mut self, spur: usize, ton: u8) {
        if let Some(t) = self.traeger.get_mut(spur) {
            t.loslassen(ton, self.seq.frame);
        }
        for s in self
            .stimmen
            .iter_mut()
            .filter(|s| s.spur == spur && s.ton == ton && s.haelt())
        {
            s.loslassen();
        }
    }

    pub(super) fn spur_ausblenden(&mut self, spur: usize) {
        if let Some(l) = self.arp_lauf.get_mut(spur) {
            l.aktiv = false;
        }
        for s in self.stimmen.iter_mut().filter(|s| s.spur == spur) {
            s.ausblenden(ABSCHNEIDE_S);
        }
    }

    /// Lauf 16 (B34, Regel 8: „ab sofort dieser Take“): Spielt auf der Spur gerade der vorige Take des klingenden Teils,
    /// macht der neue an derselben Stelle weiter (der alte blendet aus wie bei jedem neuen Anschlag, der neue kurz ein);
    /// ohne neuen Take verstummt sie. Sonst beginnt der neue Take am nächsten Anfang der Spur.
    pub(super) fn take_wechseln(&mut self, teil: usize, spur: usize, alt: Option<&Arc<Klang>>) {
        if teil != self.teil
            || !self.seq.laeuft
            || self.seq.take_lauf.is_some_and(|l| l.spur == spur)
        {
            return;
        }
        if self.takes[teil][spur].is_none() {
            self.spur_ausblenden(spur);
            return;
        }
        // Stelle des neuen Takes: die des klingenden alten; klingt keiner (keiner gewählt, gerade aufgenommen, der alte
        // ist schon zu Ende), die Zeit seit dem Anfang der Spur (Gegenprüfung B12) — ein Take wird nie gedehnt.
        let klingt = alt.and_then(|alt| {
            self.stimmen
                .iter()
                .find(|s| {
                    s.spur == spur
                        && s.haelt()
                        && s.klang.as_ref().is_some_and(|k| Arc::ptr_eq(k, alt))
                })
                .map(|s| s.position())
        });
        let rate_take = self.take_rate(spur);
        // V2: Seit dem Anfang der Spur gerechnet heißt die Stelle mit Versatz `seit − Versatz` (vor dem Einsatz negativ:
        // erst Stille). Der klingende alte zählt nur, wenn der Anfang nicht bekannt ist.
        let seit = self.anschlag[spur].map(|f0| {
            self.seq.frame.saturating_sub(f0) as f64 * rate_take / self.rate.max(1) as f64
                - self.take_versatz_frames(spur, rate_take)
        });
        let Some(pos) = seit.or(klingt) else { return };
        let a = Anschlag {
            spur,
            ton: 60,
            velo: 127,
            dauer: None,
        };
        if let Some(i) = self.note_an_mit(a, 0.0, true, Locks::default()) {
            self.stimmen[i].beginn_bei(pos, ABSCHNEIDE_S);
        }
    }

    /// Ab jetzt gilt die Stummschaltung von Teil `neu`: Spuren, die dort stumm sind, blenden aus (wie Stummschalten).
    pub(super) fn teil_klingt(&mut self, neu: usize) {
        let neu = neu.min(TEILE - 1);
        if neu != self.teil {
            self.anschlag = [None; SPUREN];
            for spur in 0..SPUREN {
                // Lauf 16 (Regel 11): Ein Take gehört zu seinem Teil; was über das Teil-Ende geht, wird abgeschnitten.
                if !self.seq.muster[neu][spur].hoerbar || self.takes[self.teil][spur].is_some() {
                    self.spur_ausblenden(spur);
                }
            }
            self.teil = neu;
            // L2: Die stehenden Mengen kommen aus dem neuen Teil (vor seinem ersten Step).
            if self.seq.laeuft {
                for spur in 0..SPUREN {
                    self.fx_lock[spur] = self.seq.stehende(spur, true, stehend_nr);
                }
                // B4: ebenso die stehenden Werte der Summe.
                let summe = self.seq.stehende(SUMMEN_BAHN, true, summe_nr);
                if summe != self.summe_lock {
                    self.summe_lock = summe;
                    self.summe_setzen();
                }
            }
            // T1: Ab jetzt klingen Klang, Regler, Effekte und Mix dieses Teils.
            for spur in 0..SPUREN {
                self.spur_uebernehmen(spur);
            }
        }
        self.teil = neu;
    }

    /// T1: Die Einstellungen von Spur `spur` im klingenden Teil gelten ab jetzt. Was über das Teilende klingt, nimmt
    /// die neuen Regler mit (Vorbild Elektron-Pattern-Wechsel).
    pub(super) fn spur_uebernehmen(&mut self, spur: usize) {
        let e = &self.je_teil[self.teil][spur];
        let (klang, pan, form, werte, kette, stimme, pedale) = (
            e.klang.clone(),
            e.pan,
            e.form,
            e.werte,
            e.kette,
            e.stimme,
            e.pedale,
        );
        let s = &mut self.spuren[spur];
        s.pan = pan;
        s.form = form;
        let gleich = match (&s.klang, &klang) {
            (Some(a), Some(b)) => Arc::ptr_eq(a, b),
            (None, None) => true,
            _ => false,
        };
        let weg = if gleich {
            klang
        } else {
            std::mem::replace(&mut s.klang, klang)
        };
        self.wegwerfen(weg);
        self.werte[spur] = werte;
        // Der neue Teil beginnt mit seiner Lautstärke, ohne die 10-ms-Gleitung (sonst klänge sein erster Schlag noch in
        // der des alten Teils). Ebenso PAN, REVERB- und ECHO-Anteil (K1).
        self.pegel_ist[spur] = f32::NAN;
        self.pan_ist[spur] = f32::NAN;
        self.hall_ist[spur] = f32::NAN;
        self.echo_ist[spur] = f32::NAN;
        self.kette_anwenden(spur, kette);
        // Auch die Effekte des neuen Teils gelten sofort, ohne Auf- und Abblenden.
        for platz in self.plaetze[spur].iter_mut() {
            platz.sofort(platz.preset, platz.menge);
            platz.pedale = pedale;
        }
        self.stimm_werte[spur] = stimme;
        self.stimm_lage_neu(spur);
        // B3 (Rest): Stehende Locks des neuen Teils auf Regler der Pedale und Stimm-Effekte gehen vor.
        self.spur_regler_setzen(spur);
    }

    /// Spur-Effekte einer Spur in den klingenden Zustand (Befehl `Kette` des klingenden Teils, Teilwechsel).
    pub(super) fn kette_anwenden(&mut self, spur: usize, plaetze: [(Option<u8>, f32); PLAETZE]) {
        let anzahl = self.presets.len();
        // Gegenprüfung Lauf 12, Befund 2: kommt RÜCKWÄRTS-HALL neu auf die Spur, beginnt sein Puffer leer (sonst
        // spielte er alten Hall von früher — und Echtzeit ≠ Export).
        let mit_rueck = |presets: &[Preset], p: Option<usize>| {
            p.and_then(|i| presets.get(i)).is_some_and(|x| {
                x.kette
                    .iter()
                    .any(|b| matches!(b, Baustein::Rueckhall { .. }))
            })
        };
        let vorher = self
            .plaetze
            .get(spur)
            .is_some_and(|ps| ps.iter().any(|p| mit_rueck(&self.presets, p.preset)));
        let nachher = plaetze
            .iter()
            .any(|(p, _)| mit_rueck(&self.presets, p.map(usize::from)));
        if nachher
            && !vorher
            && let Some(r) = self.rueck_hall.get_mut(spur)
        {
            r.leeren();
        }
        if let Some(ps) = self.plaetze.get_mut(spur) {
            for (platz, (preset, menge)) in ps.iter_mut().zip(plaetze) {
                let preset = preset.map(usize::from).filter(|&i| i < anzahl);
                platz.setzen(preset, menge);
            }
        }
        if self
            .fx_lock
            .get(spur)
            .is_some_and(|l| l.iter().any(Option::is_some))
        {
            self.fx_mengen_setzen(spur);
        }
        self.stimm_lage_neu(spur);
    }

    /// Automation L2: Mengen der Spur-Effekte — eine stehende aus einem Lock, sonst die der Kette des klingenden Teils.
    pub(super) fn fx_mengen_setzen(&mut self, spur: usize) {
        let (Some(basis), Some(lock), Some(ps)) = (
            self.je_teil.get(self.teil).and_then(|t| t.get(spur)),
            self.fx_lock.get(spur),
            self.plaetze.get_mut(spur),
        ) else {
            return;
        };
        let mut menge_neu = false;
        for ((platz, (_, grund)), l) in ps.iter_mut().zip(basis.kette).zip(lock) {
            let m = l.unwrap_or(grund);
            menge_neu |= platz.menge != m.clamp(0.0, 1.0);
            platz.menge_sofort(m);
        }
        // B3: PAN und ECHO-Anteil ebenso — der stehende Lock, sonst der Wert der Spur im klingenden Teil. Beide gleiten
        // beim Rechnen (K1), darum genügt es, das Ziel zu setzen.
        let (pan, echo) = (
            lock[STEHEND_PAN].unwrap_or(basis.pan),
            lock[STEHEND_ECHO].unwrap_or(basis.werte.echo),
        );
        self.spuren[spur].pan = pan;
        self.werte[spur].echo = echo;
        // B3 (Rest): Die Mengen der Stimm-Effekte stecken in der Lage der Stimme — sie folgt einer neuen Menge.
        if menge_neu {
            self.stimm_lage_neu(spur);
        }
        self.spur_regler_setzen(spur);
    }

    /// B3 (Rest): die Regler der Pedale und der Stimm-Effekte einer Spur — der stehende Lock, sonst der Wert der Spur im
    /// klingenden Teil. Die Bausteine gleiten selbst zu neuen Werten.
    pub(super) fn spur_regler_setzen(&mut self, spur: usize) {
        let (Some(basis), Some(lock)) = (
            self.je_teil.get(self.teil).and_then(|t| t.get(spur)),
            self.fx_lock.get(spur),
        ) else {
            return;
        };
        let mut satz = basis.pedale;
        for (i, &p) in crate::pedale::Pedal::ALLE.iter().enumerate() {
            let mut w = satz.von(p);
            for (k, x) in w.iter_mut().enumerate() {
                if let Some(l) = lock[STEHEND_PEDAL + i * 3 + k] {
                    *x = l;
                }
            }
            satz.setzen(p, w);
        }
        let mut stimme = basis.stimme;
        for (k, x) in [&mut stimme.tempo, &mut stimme.klang, &mut stimme.mischung]
            .into_iter()
            .enumerate()
        {
            if let Some(l) = lock[STEHEND_STIMM + k] {
                *x = l.clamp(0.0, 1.0);
            }
        }
        for platz in self.plaetze[spur].iter_mut() {
            platz.pedale = satz;
        }
        if stimme != self.stimm_werte[spur] {
            self.stimm_werte[spur] = stimme;
            self.stimm_lage_neu(spur);
        }
    }

    /// Automation L2: stehende Mengen aus dem Muster (vor dem nächsten Step der Spur bzw. `vorn` am Teilanfang).
    pub(super) fn fx_stehend(&mut self, vorn: bool) {
        for spur in 0..SPUREN {
            let neu: [Option<f32>; STEHEND] = self.seq.stehende(spur, vorn, stehend_nr);
            if neu != self.fx_lock[spur] {
                self.fx_lock[spur] = neu;
                self.fx_mengen_setzen(spur);
            }
        }
        let summe: [Option<f32>; SUMME_STEHEND] = self.seq.stehende(SUMMEN_BAHN, vorn, summe_nr);
        if summe != self.summe_lock {
            self.summe_lock = summe;
            self.summe_setzen();
        }
    }

    /// B4: Werte der Summe — der stehende Lock der Summen-Bahn, sonst der Grundwert. Mengen gelten ab ihrem Step sofort
    /// (wie die der Spur-Effekte); ECHO und REVERB werden neu eingestellt wie von den Reglern.
    pub(super) fn summe_setzen(&mut self) {
        for (i, platz) in self.master_plaetze.iter_mut().enumerate() {
            platz.menge_sofort(self.summe_lock[i].unwrap_or(self.summe_grund[i]));
        }
        self.raum_echo_setzen();
        self.kleber_setzen(self.summe_lock[SUMME_KLEBER].unwrap_or(self.kleber_grund));
        self.summe_pedale_setzen();
    }

    /// B3 (Rest): die Regler der Pedale auf allen Drums zusammen und in MASTER und der MIX der Drum-Pedale — der stehende
    /// Lock der Summen-Bahn, sonst der Grundwert. Ein MIX aus einem Lock gilt ab seinem Step sofort; MIX 0 = aus.
    pub(super) fn summe_pedale_setzen(&mut self) {
        let l = self.summe_lock;
        let mit = |grund: crate::pedale::PedalSatz, ab: usize| {
            let mut satz = grund;
            for (i, &p) in crate::pedale::Pedal::ALLE.iter().enumerate() {
                let mut w = satz.von(p);
                for (k, x) in w.iter_mut().enumerate() {
                    if let Some(v) = l[ab + i * 3 + k] {
                        *x = v;
                    }
                }
                satz.setzen(p, w);
            }
            satz
        };
        let (drums, summe) = (
            mit(self.drum_pedal_grund, SUMME_PEDAL_DRUMS),
            mit(self.summe_pedal_grund, SUMME_PEDAL_SUMME),
        );
        for p in self.master_plaetze.iter_mut() {
            p.pedale = summe;
        }
        for (i, p) in self.drum_pedale.iter_mut().enumerate() {
            p.pedale = drums;
            // Nicht im Stem (wie GLUE DRUMS).
            if !self.summe {
                continue;
            }
            let lock = l[SUMME_DRUM_MIX + i];
            let m = lock.unwrap_or(self.drum_mix_grund[i]).clamp(0.0, 1.0);
            let preset = self.drum_presets[i].filter(|_| m > 0.0);
            if p.preset != preset || p.menge != m {
                p.setzen(preset, m);
                if lock.is_some() {
                    p.menge_sofort(m);
                }
            }
        }
    }

    /// ECHO und REVERB aus Grundwerten und stehenden Locks; nur einstellen, was sich ändert (das Einstellen kann einen
    /// leeren Raum leeren und rechnet Grenzen neu).
    pub(super) fn raum_echo_setzen(&mut self) {
        let l = &self.summe_lock;
        let raum = RaumWerte {
            groesse: l[SUMME_RAUM_GROESSE].unwrap_or(self.raum_grund.groesse),
            daempfung: l[SUMME_RAUM_DAEMPFUNG].unwrap_or(self.raum_grund.daempfung),
            vor: l[SUMME_RAUM_VOR].unwrap_or(self.raum_grund.vor),
            pegel: l[SUMME_RAUM_PEGEL].unwrap_or(self.raum_grund.pegel),
        };
        let echo = crate::effekte::EchoWerte {
            rueck: l[SUMME_ECHO_RUECK].unwrap_or(self.echo_grund.rueck),
            filter: l[SUMME_ECHO_FILTER].unwrap_or(self.echo_grund.filter),
            ..self.echo_grund
        };
        if raum != self.hall.werte() {
            self.hall.einstellen(raum, self.rate);
        }
        if echo != self.echo.werte() {
            self.echo.einstellen(echo, self.rate);
        }
    }

    /// GLUE DRUMS: Menge 0–1 auf dem Drum-Bus; nur auf der Summe (nicht im Stem).
    pub(super) fn kleber_setzen(&mut self, menge: f32) {
        if !self.summe {
            return;
        }
        let neu = menge.clamp(0.0, 1.0);
        // Im Audio-Thread: leeren statt neu anlegen (neu anlegen fordert Speicher an — Echtzeit-Test).
        if self.drum_kleber == 0.0 && neu > 0.0 {
            self.kleber_zustand.leeren();
        }
        self.drum_kleber = neu;
    }

    /// K5: Bei jedem Start stehen Phaser, Flanger, Chorus und das Leiern von VINYL dort, wo sie an dieser Songposition
    /// in einem Export stünden (Position 0 = Phase 0; im Vorzähler ist die Position negativ, am Einsatz also wieder 0).
    pub(super) fn fx_phasen(&mut self) {
        let sekunden = self.seq.position() * self.seq.frames_je_step() / self.rate as f64;
        for ps in self.plaetze.iter_mut() {
            for p in ps.iter_mut() {
                p.phasen_setzen(&self.presets, sekunden);
            }
        }
        for p in self.master_plaetze.iter_mut() {
            p.phasen_setzen(&self.master_presets, sekunden);
        }
        self.punchin.phasen_setzen(sekunden);
    }

    /// Automation L3: ein leerer Step mit Locks auf den Ton, der auf der Spur gerade klingt (und ein laufendes Arpeggio).
    pub(super) fn locks_auf_klingende(&mut self, spur: usize, locks: &Locks) {
        use crate::formung::LockZiel;
        for s in self
            .stimmen
            .iter_mut()
            .filter(|s| s.spur == spur && s.aktiv())
        {
            s.locks.ueberschreiben(locks);
            if let Some(d) = locks.wert(LockZiel::Drive) {
                s.drive = d.clamp(0.0, 1.0);
            }
            if let Some(b) = locks.wert(LockZiel::Bitcrush) {
                s.bitcrush = b.clamp(0.0, 1.0);
            }
        }
        if let Some(l) = self.arp_lauf.get_mut(spur).filter(|l| l.aktiv) {
            l.locks.ueberschreiben(locks);
        }
    }

    pub(super) fn termin_ausfuehren(&mut self, t: Termin) {
        if let Some(neu) = t.teil {
            self.teil_klingt(neu as usize);
            return;
        }
        if t.klick > 0 {
            // Kein Metronom im Export (dort wird nicht aufgenommen) und im Stem.
            if self.summe {
                self.metronom.schlag(t.klick == 2);
            }
            return;
        }
        // B4: Die Summen-Bahn spielt keinen Ton; ihre Locks setzen die Werte der Summe, bis der nächste kommt.
        if t.spur >= SPUREN {
            let mut neu = false;
            for (n, w) in t.step.locks.roh() {
                if let Some(p) = summe_nr(n) {
                    self.summe_lock[p] = Some(w);
                    neu = true;
                }
            }
            if neu {
                self.summe_setzen();
            }
            return;
        }
        // Automation L2: Mengen-Locks setzen die Effekte der Spur, bis der nächste kommt.
        if t.spur < SPUREN && t.step.locks.hat_stehend() {
            for (n, w) in t.step.locks.roh() {
                if let Some(p) = stehend_nr(n) {
                    self.fx_lock[t.spur][p] = Some(w);
                }
            }
            self.fx_mengen_setzen(t.spur);
        }
        if t.nur_spur {
            return;
        }
        if t.step.ohne_ton {
            if !t.stumm {
                self.locks_auf_klingende(t.spur, &t.step.locks);
            }
            return;
        }
        if t.spur < SPUREN && !t.stumm {
            self.anschlag[t.spur] = Some(self.seq.frame + t.versatz as u64);
        }
        // Lauf 16 (Regel 6): Während ihrer Aufnahme spielt die Vocals-Spur keinen Take — man hört nur den Beat.
        if !t.stumm && self.seq.take_lauf.is_some_and(|l| l.spur == t.spur) {
            return;
        }
        // Länge 0 auf einem Drum-Teil = voll ausklingen (Lauf 2, F5); sonst die Notenlänge.
        let voll = t.step.laenge == 0 && self.spur_klang(t.spur).is_some_and(|k| k.perkussiv);
        let a = Anschlag {
            spur: t.spur,
            ton: t.step.toene.grundton(),
            velo: t.step.velo,
            dauer: if voll { None } else { Some(t.dauer) },
        };
        self.versatz = t.versatz;
        self.stumm_lauf = t.stumm;
        self.step_spielen(a, t);
        self.stumm_lauf = false;
        self.versatz = 0;
    }

    /// Nächster Arp-Ton in diesem Block: (Versatz, Spur); `usize::MAX`, wenn keiner fällig ist.
    pub(super) fn naechster_arp(&self, anfang: u64, frames: usize) -> (usize, usize) {
        let mut best = (usize::MAX, 0);
        for (spur, l) in self.arp_lauf.iter().enumerate() {
            if l.aktiv && l.naechster < anfang + frames as u64 {
                let v = l.naechster.saturating_sub(anfang) as usize;
                if v < best.0 {
                    best = (v, spur);
                }
            }
        }
        best
    }

    /// Ein Arp-Ton der Spur (T8): der nächste Ton des Steps in seiner Spielart, Länge = GATE × Arp-Schritt; danach der
    /// nächste Schritt — bis die Note endet.
    pub(super) fn arp_schlag(&mut self, spur: usize, anfang: u64, versatz: usize) {
        let jetzt = anfang + versatz as u64;
        let mut lauf = self.arp_lauf[spur];
        if jetzt >= lauf.bis {
            self.arp_lauf[spur].aktiv = false;
            return;
        }
        let schritt = crate::arp::schritt(lauf.tempo) * self.seq.frames_je_step();
        if let Some(ton) = crate::arp::ton(lauf.art, lauf.toene.alle(), lauf.zaehler) {
            let rest = lauf.bis.saturating_sub(jetzt);
            let dauer = ((schritt * crate::arp::GATE).round() as u64).clamp(1, rest.max(1));
            self.versatz = versatz;
            self.stumm_lauf = lauf.stumm;
            // Die LOCKs des Steps gelten für jeden Arp-Ton (Gegenprüfung Lauf 9, Zwischenhalt 2, Befund 6).
            self.note_an_mit(
                Anschlag {
                    spur,
                    ton,
                    velo: lauf.velo,
                    dauer: Some(dauer),
                },
                0.0,
                true,
                lauf.locks,
            );
            self.stumm_lauf = false;
            self.versatz = 0;
        }
        lauf.zaehler += 1;
        lauf.ziel += schritt;
        lauf.naechster = lauf.ziel.round() as u64;
        if lauf.naechster <= jetzt {
            lauf.naechster = jetzt + 1;
        }
        self.arp_lauf[spur] = lauf;
    }

    /// Ein Arpeggio für einen Step starten (ersetzt ein laufendes der Spur).
    pub(super) fn arp_starten(
        &mut self,
        spur: usize,
        frame: u64,
        dauer: Option<u64>,
        velo: u8,
        step: &Step,
    ) {
        if let Some(l) = self.arp_lauf.get_mut(spur) {
            *l = crate::arp::Lauf {
                aktiv: true,
                ziel: frame as f64,
                naechster: frame,
                bis: dauer.map_or(u64::MAX, |d| frame + d.max(1)),
                zaehler: 0,
                velo,
                art: crate::arp::Spielart::aus_zahl(step.art),
                tempo: step.arp_tempo,
                toene: step.toene.sortiert(),
                locks: step.locks,
                stumm: self.stumm_lauf,
            };
        }
    }

    /// Ein Step aus dem Sequencer (Lauf 9): Er klingt mit all seinen Tönen zugleich; eine einstimmige Spur und ein
    /// Drum-/FX-Schlag spielen nur den Grundton (Vorbild: Mono-Synth spielt von einem Akkord eine Note). Akkorde sind
    /// echte Noten (T7, die Akkordspur entfällt).
    pub(super) fn step_spielen(&mut self, a: Anschlag, t: Termin) {
        let perkussiv = self.spur_klang(t.spur).is_some_and(|k| k.perkussiv);
        let einstimmig = self
            .spur_klang(t.spur)
            .is_some_and(|k| self.einstimmig(t.spur, k));
        let toene = if perkussiv || einstimmig {
            &t.step.toene.alle()[..1]
        } else {
            t.step.toene.alle()
        };
        // ARP (T8): Ein Step mit mehreren Tönen und Spielart ARP spielt sie nacheinander über seine Länge; ein Step mit
        // einem Ton (auch auf einer einstimmigen Spur) spielt normal.
        if toene.len() > 1
            && crate::arp::Spielart::aus_zahl(t.step.art) != crate::arp::Spielart::Zusammen
        {
            let frame = self.seq.frame + t.versatz as u64;
            self.arp_starten(t.spur, frame, a.dauer, a.velo, &t.step);
            return;
        }
        // Nur der Grundton beendet die vorigen Stimmen einer einstimmigen Spur und gleitet; die weiteren Töne klingen
        // dazu.
        for (k, &ton) in toene.iter().enumerate() {
            let gleiten = if k == 0 { t.gleiten_s } else { 0.0 };
            self.note_an_mit(Anschlag { ton, ..a }, gleiten, k == 0, t.step.locks);
        }
    }

    /// Alle Stimmen ausblenden (L7). Nach 10 ms sind sie beendet und ihre Klänge im Müll.
    pub fn stopp(&mut self) {
        for l in self.arp_lauf.iter_mut() {
            l.aktiv = false;
        }
        for t in self.traeger.iter_mut() {
            t.alle_aus(self.seq.frame);
        }
        for s in self.stimmen.iter_mut().chain(self.vorhoer.iter_mut()) {
            s.ausblenden(STOPP_AUSBLENDE_S);
        }
    }

    /// Vorhören (Lauf 10, B19): die vorige Vorhör-Stimme blendet aus, die andere schlägt den neuen Klang an.
    pub(super) fn vorhoeren_klang(&mut self, klang: Arc<Klang>, ton: u8, velo: u8, dauer_s: f32) {
        self.vorhoer[self.vorhoer_neu].ausblenden(ABSCHNEIDE_S);
        self.vorhoer_neu = 1 - self.vorhoer_neu;
        let alt = self.vorhoer[self.vorhoer_neu].freigeben();
        self.wegwerfen(alt);
        self.zaehler += 1;
        let a = Anschlag {
            spur: SPUREN,
            ton,
            velo,
            dauer: Some((dauer_s.max(0.0) * self.rate as f32) as u64),
        };
        let (rate, zaehler) = (self.rate, self.zaehler);
        self.vorhoer[self.vorhoer_neu].anschlagen(klang, a, rate, zaehler);
    }
}
