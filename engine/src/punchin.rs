//! PUNCH-IN (Lauf 5, K2/D5): 16 Performance-Effekte auf dem ganzen Mix wie bei EP-133 und SP-404 (Willi
//! 2026-10-11). Halten = an, zweimal tippen = eingerastet (Bedienlogik); hier kommt nur die Maske der aktiven Effekte
//! an. Mehrere gleichzeitig in fester Reihenfolge:
//!   1. Zeit (es wirkt nur der vorrangigste, zwei Wiedergabeköpfe zugleich ergeben nichts): Stottern 1/16,
//!      Stottern 1/8, Rückwärts, Tape-Stop, Granular — alle lesen aus einer Ringaufnahme der letzten 4 s;
//!   2. Pitch ↓, Pitch ↑ (Tonhöhe ohne Tempo, Drehkopf-Verfahren mit zwei Lesestellen);
//!   3. Filter tief, Filter hoch (fahren über einen Schlag auf), Lo-Fi, Vinyl, Zerren;
//!   4. Gate (Sechzehntel), Pumpen (Zählzeit);
//!   5. Hall-Wurf, Echo-Wurf (eigene Räume; die Fahne klingt nach dem Loslassen aus).
//!
//! Band-Modell der Zeit-Effekte (Willi 2026-10-30, Vorbild Bandmaschine und OP-1): Solange einer hält, steht das Band
//! darunter — der Motor rechnet nur so viel weiter, wie der Effekt abspielt (`bedarf`). Beim Loslassen geht der Beat
//! dort weiter, wo er stand: Tape-Stop dort, wo das Band zum Stehen kam, Stottern am Schleifenbeginn, Rückwärts und
//! Granular am Einschaltpunkt. Vorher lief der Sequencer unter dem Effekt weiter und der Beat sprang beim Loslassen.
//!
//! Jeder Effekt wird über 5 ms ein- und ausgeblendet (kein Knacken). Ist nichts aktiv und klingt nichts nach, wird
//! nichts gerechnet — der Mix bleibt bitgleich.
//!
//! Läuft im Audio-Thread: alle Puffer in `neu`, keine Speicheranforderung.

use crate::effekte::{BausteinZustand, Echo, Takt, crush, pumpen, vinyl, zerren};
use crate::formung::{Filter, Hall, Koef};
use crate::korn::Koerner;

pub const ANZAHL: usize = 16;
/// Nummern wie die Pads im Mockup (`PFX` in `maschine.js`).
pub const STOTTERN_8: usize = 0;
pub const STOTTERN_16: usize = 1;
pub const TAPE_STOP: usize = 2;
pub const RUECKWAERTS: usize = 3;
pub const FILTER_TIEF: usize = 4;
pub const FILTER_HOCH: usize = 5;
pub const LOFI: usize = 6;
pub const VINYL: usize = 7;
pub const HALL_WURF: usize = 8;
pub const ECHO_WURF: usize = 9;
pub const GRANULAR: usize = 10;
pub const PITCH_AB: usize = 11;
pub const PITCH_AUF: usize = 12;
pub const GATE: usize = 13;
pub const ZERREN: usize = 14;
pub const PUMPEN: usize = 15;

/// Vorrang der Zeit-Effekte (höchster zuerst).
const ZEIT: [usize; 5] = [STOTTERN_16, STOTTERN_8, RUECKWAERTS, TAPE_STOP, GRANULAR];
const KOERNER: usize = 8;
const BLOCK: usize = 512;

#[derive(Debug)]
struct Pitch {
    ring: Vec<f32>,
    w: usize,
    d: f32,
}

impl Pitch {
    fn neu(frames: usize) -> Self {
        Self {
            ring: vec![0.0; frames * 2],
            w: 0,
            d: 0.0,
        }
    }
    fn n(&self) -> usize {
        self.ring.len() / 2
    }
    fn lesen(&self, d: f32, k: usize) -> f32 {
        let n = self.n();
        let p = (self.w as f32 - d).rem_euclid(n as f32);
        let i = p.floor() as usize % n;
        let t = p - p.floor();
        self.ring[i * 2 + k] * (1.0 - t) + self.ring[((i + 1) % n) * 2 + k] * t
    }
    /// Drehkopf: Verzögerung wandert mit (1 − Verhältnis) je Frame durch ein Fenster, zwei Köpfe um ein halbes Fenster
    /// versetzt, Sinus²-Überblendung.
    fn rechnen(&mut self, x: [f32; 2], verh: f32, fenster: f32) -> [f32; 2] {
        let n = self.n();
        self.ring[self.w * 2] = x[0];
        self.ring[self.w * 2 + 1] = x[1];
        self.d = (self.d + (1.0 - verh)).rem_euclid(fenster);
        let d2 = (self.d + fenster / 2.0).rem_euclid(fenster);
        let g1 = (std::f32::consts::PI * self.d / fenster).sin().powi(2);
        let g2 = 1.0 - g1;
        let y = [
            self.lesen(self.d + 1.0, 0) * g1 + self.lesen(d2 + 1.0, 0) * g2,
            self.lesen(self.d + 1.0, 1) * g1 + self.lesen(d2 + 1.0, 1) * g2,
        ];
        self.w = (self.w + 1) % n;
        y
    }
}

pub struct PunchIn {
    rate: f32,
    maske: u16,
    mix: [f32; ANZAHL],
    /// Frames seit dem Einschalten und Schreibstelle der Aufnahme beim Einschalten.
    seit: [u64; ANZAHL],
    /// Frames je Step im Moment des Einschaltens: Ein gehaltener Zeit-Effekt (STOTTERN, RÜCKWÄRTS, TAPE STOP) behält
    /// seine Länge, auch wenn das Tempo sich währenddessen ändert (Willi 2026-11-19; vorher sprang die Lesestelle).
    fjs_fest: [f64; ANZAHL],
    start: [usize; ANZAHL],
    /// Stottern: Frames bis zum nächsten Sechzehntel (dort beginnt die Schleife, wie bei EP-133/SP-404).
    warte: [u64; ANZAHL],
    /// Gerade eingeschaltet: Raster-Abstand beim nächsten Abschnitt bestimmen.
    neu: [bool; ANZAHL],
    rec: Vec<f32>,
    w: usize,
    nass: Vec<f32>,
    senden: Vec<f32>,
    filter: [Filter; 2],
    vinyl: BausteinZustand,
    zerren: BausteinZustand,
    halten: [f32; 2],
    halt_n: u32,
    pitch: [Pitch; 2],
    koerner: Koerner<KOERNER>,
    korn_uhr: usize,
    zufall: u32,
    hall: Hall,
    echo: Echo,
}

impl PunchIn {
    pub fn neu(rate: u32) -> Self {
        let pitch_frames = (rate as f32 * 0.2) as usize;
        Self {
            rate: rate as f32,
            maske: 0,
            mix: [0.0; ANZAHL],
            seit: [0; ANZAHL],
            fjs_fest: [0.0; ANZAHL],
            start: [0; ANZAHL],
            warte: [0; ANZAHL],
            neu: [false; ANZAHL],
            rec: vec![0.0; 4 * rate as usize * 2],
            w: 0,
            nass: vec![0.0; BLOCK * 2],
            senden: vec![0.0; BLOCK * 2],
            filter: [Filter::default(); 2],
            vinyl: BausteinZustand::neu(rate),
            zerren: BausteinZustand::neu(rate),
            halten: [0.0; 2],
            halt_n: 0,
            pitch: [Pitch::neu(pitch_frames), Pitch::neu(pitch_frames)],
            koerner: Koerner::default(),
            korn_uhr: 0,
            zufall: 0x9e37_79b9,
            hall: Hall::neu(rate),
            echo: Echo::neu(rate),
        }
    }

    /// Neue Maske der gehaltenen/eingerasteten Effekte. Was neu an ist, beginnt jetzt (Aufnahme-Stelle merken).
    pub fn setzen(&mut self, maske: u16) {
        for j in 0..ANZAHL {
            let bit = 1u16 << j;
            if maske & bit != 0 && self.maske & bit == 0 {
                self.seit[j] = 0;
                self.start[j] = self.w;
                self.warte[j] = 0;
                self.neu[j] = true;
                // Prüfbefund 9: kein altes Material aus dem letzten Einschalten.
                if j == PITCH_AB || j == PITCH_AUF {
                    self.pitch[j - PITCH_AB].ring.fill(0.0);
                }
                if j == FILTER_TIEF || j == FILTER_HOCH {
                    self.filter[j - FILTER_TIEF].leeren();
                }
            }
        }
        self.maske = maske;
    }

    fn an(&self, j: usize) -> bool {
        self.maske & (1 << j) != 0
    }

    /// Tut gerade irgendetwas etwas (an, noch eingeblendet oder eine Fahne klingt nach)?
    pub fn ruhig(&self) -> bool {
        self.maske == 0
            && self.mix.iter().all(|&m| m == 0.0)
            && self.hall.leer()
            && self.echo.leer()
    }

    /// Ein eben eingeschalteter Zeit-Effekt (`seit` 0) merkt sich die Frames je Step von jetzt — auch wenn er erst später
    /// zum Zug kommt, weil ein vorrangiger noch ausblendet. Danach bleibt seine Länge, bis er neu eingeschaltet wird.
    fn fjs_merken(&mut self, fjs: f64) {
        for &j in ZEIT.iter() {
            if self.seit[j] == 0 {
                self.fjs_fest[j] = fjs;
            }
        }
    }

    /// K5: Leiern von VINYL auf den Stand `sekunden` nach dem Songanfang (wie die Spur-Effekte, `phase_bei`).
    pub fn phasen_setzen(&mut self, sekunden: f64) {
        self.vinyl
            .phase_bei(crate::effekte::VINYL_LEIERN_HZ, sekunden);
    }

    pub fn leeren(&mut self) {
        self.maske = 0;
        self.mix = [0.0; ANZAHL];
        self.hall.leeren();
        self.echo.leeren();
    }

    fn rec_n(&self) -> usize {
        self.rec.len() / 2
    }

    fn rec_lesen(&self, p: f64, k: usize) -> f32 {
        let n = self.rec_n() as f64;
        let p = p.rem_euclid(n);
        let i = p.floor() as usize % self.rec_n();
        let t = (p - p.floor()) as f32;
        let j = (i + 1) % self.rec_n();
        self.rec[i * 2 + k] * (1.0 - t) + self.rec[j * 2 + k] * t
    }

    fn zufall(&mut self) -> f32 {
        self.zufall ^= self.zufall << 13;
        self.zufall ^= self.zufall >> 17;
        self.zufall ^= self.zufall << 5;
        (self.zufall >> 8) as f32 / (1u32 << 24) as f32
    }

    /// Der Zeit-Effekt, der gerade wirkt: der vorrangigste aktive oder noch ausblendende.
    fn zeit_gewaehlt(&self) -> Option<usize> {
        ZEIT.iter()
            .copied()
            .find(|&j| self.an(j) || self.mix[j] > 0.0)
    }

    /// Band-Modell: wie viele der `n` Frames des nächsten Blocks der Motor rechnen soll (sonst steht er). `takt` gilt
    /// für den ersten Frame. Ohne haltenden Zeit-Effekt und beim Ausblenden alle — dann läuft der Beat ab der Stelle
    /// weiter, an der er stand.
    pub fn bedarf(&mut self, n: usize, takt: Takt) -> usize {
        let fjs = takt.frames_je_step.max(1.0);
        // Stottern rastet auf das nächste Sechzehntel ein, wenn der Takt läuft und das Band nicht schon steht.
        for j in [STOTTERN_8, STOTTERN_16] {
            if self.neu[j] {
                self.neu[j] = false;
                let steht = ZEIT.iter().any(|&k| k != j && self.an(k));
                self.warte[j] = if takt.laeuft && !steht {
                    ((takt.pos().ceil() - takt.pos()) * fjs).round() as u64
                } else {
                    0
                };
            }
        }
        self.fjs_merken(fjs);
        let Some(j) = self.zeit_gewaehlt() else {
            return n;
        };
        if !self.an(j) {
            return n;
        }
        // Wie `zeit`: mit der Step-Länge vom Einschalten, nicht mit dem Tempo von jetzt.
        let fjs = self.fjs_fest[j];
        match j {
            // Bis zum Schleifenbeginn läuft der Mix weiter, dann steht das Band.
            STOTTERN_8 | STOTTERN_16 => {
                (self.warte[j].saturating_sub(self.seit[j]) as usize).min(n)
            }
            TAPE_STOP => {
                // Nur so viel Neues, wie das langsamer werdende Band bis zum Blockende braucht (+1 zum Interpolieren).
                let p = band_weg((self.seit[j] + n as u64) as f64, 4.0 * fjs);
                let noetig = p.floor() as usize + 2;
                let geschrieben = (self.w + self.rec_n() - self.start[j]) % self.rec_n();
                noetig.saturating_sub(geschrieben).min(n)
            }
            _ => 0,
        }
    }

    /// Bearbeitet den fertigen Mix an Ort und Stelle. Vorn stehen die `frisch` Frames, die der Motor nach `bedarf`
    /// gerechnet hat; dahinter steht das Band (trocken = Stille). `takt` gilt für den ersten Frame.
    pub fn rechnen(&mut self, out: &mut [f32], frisch: usize, takt: Takt) {
        // Aufnahme des Mixes vor den Effekten. Steht das Band, kommt nichts Neues dazu — darum überschreibt der
        // Schreibkopf nie, was Stottern oder Rückwärts gerade wiedergeben (Prüfbefund 4).
        let rec_n = self.rec_n();
        for f in 0..frisch {
            let i = (self.w + f) % rec_n;
            self.rec[i * 2] = out[f * 2];
            self.rec[i * 2 + 1] = out[f * 2 + 1];
        }
        self.w = (self.w + frisch) % rec_n;
        out[frisch * 2..].fill(0.0);
        let mut t = takt;
        if frisch * 2 < out.len() {
            // Die Uhr steht mit: Gate läuft auf eigener Uhr, Pumpen ruht.
            t.laeuft = false;
            t.kick = None;
        }
        for teil in out.chunks_mut(BLOCK * 2) {
            let n = teil.len() / 2;
            self.abschnitt(teil, t);
            t.frame += n as u64;
        }
    }

    fn abschnitt(&mut self, x: &mut [f32], takt: Takt) {
        let n = x.len() / 2;
        let fjs = takt.frames_je_step.max(1.0);
        if self.ruhig() {
            return;
        }
        let rampe = 1.0 / (0.005 * self.rate);

        self.fjs_merken(fjs);
        // 1. Zeit: nur der vorrangigste aktive (oder noch ausblendende) Effekt.
        let gewaehlt = self.zeit_gewaehlt();
        if let Some(j) = gewaehlt {
            self.zeit(j, x, fjs);
            self.mischen(j, x, rampe);
        }
        // Nachrangige, inzwischen losgelassene Zeit-Effekte sind sofort aus (Prüfbefund 7: sonst blitzten sie beim
        // Loslassen des vorrangigen kurz auf).
        for &j in ZEIT.iter() {
            if Some(j) != gewaehlt && !self.an(j) {
                self.mix[j] = 0.0;
            }
        }
        for &j in ZEIT.iter() {
            if !(self.an(j) || self.mix[j] > 0.0) {
                continue;
            }
            self.seit[j] += n as u64;
        }
        // 2. Pitch.
        for (k, j) in [PITCH_AB, PITCH_AUF].into_iter().enumerate() {
            if self.an(j) || self.mix[j] > 0.0 {
                let verh = if j == PITCH_AB { 0.5 } else { 2.0 };
                let fenster = 0.05 * self.rate;
                for f in 0..n {
                    let y = self.pitch[k].rechnen([x[f * 2], x[f * 2 + 1]], verh, fenster);
                    self.nass[f * 2] = y[0];
                    self.nass[f * 2 + 1] = y[1];
                }
                self.mischen(j, x, rampe);
            }
        }
        // 3. Klangfarbe.
        for j in [FILTER_TIEF, FILTER_HOCH] {
            if self.an(j) || self.mix[j] > 0.0 {
                // Über einen Schlag auffahren, dann halten.
                let a = (self.seit[j] as f64 / (4.0 * fjs)).min(1.0) as f32;
                let (hoch, hz) = if j == FILTER_TIEF {
                    (false, 20_000.0 * (300.0f32 / 20_000.0).powf(a))
                } else {
                    (true, 20.0 * (2_000.0f32 / 20.0).powf(a))
                };
                let koef = Koef::neu(hz, self.rate);
                for f in 0..n {
                    let y =
                        self.filter[j - FILTER_TIEF].frame([x[f * 2], x[f * 2 + 1]], &koef, hoch);
                    self.nass[f * 2] = y[0];
                    self.nass[f * 2 + 1] = y[1];
                }
                self.seit[j] += n as u64;
                self.mischen(j, x, rampe);
            }
        }
        if self.an(LOFI) || self.mix[LOFI] > 0.0 {
            // Abtastrate auf ein Viertel von 48 kHz (halten, K5: bei jeder Geräterate dieselbe Zeit) und 6 Bit.
            let halten = crate::formen::halten_bei(4, self.rate);
            for f in 0..n {
                if self.halt_n == 0 {
                    self.halten = [x[f * 2], x[f * 2 + 1]];
                }
                self.halt_n = (self.halt_n + 1) % halten;
                self.nass[f * 2] = self.halten[0];
                self.nass[f * 2 + 1] = self.halten[1];
            }
            crush(&mut self.nass[..n * 2], 1.0, 6.0);
            self.mischen(LOFI, x, rampe);
        }
        if self.an(VINYL) || self.mix[VINYL] > 0.0 {
            self.nass[..n * 2].copy_from_slice(x);
            vinyl(
                &mut self.vinyl,
                &mut self.nass[..n * 2],
                1.0,
                0.9,
                4500.0,
                // B10: mit der achtfachen Leiern-Tiefe sonst ±21 Cent
                0.3,
                self.rate,
            );
            self.mischen(VINYL, x, rampe);
        }
        if self.an(ZERREN) || self.mix[ZERREN] > 0.0 {
            self.nass[..n * 2].copy_from_slice(x);
            zerren(
                &mut self.zerren,
                &mut self.nass[..n * 2],
                0.35,
                1.0,
                7000.0,
                self.rate,
            );
            self.mischen(ZERREN, x, rampe);
        }
        // 4. Dynamik im Takt.
        if self.an(GATE) || self.mix[GATE] > 0.0 {
            for f in 0..n {
                // Lage im Sechzehntel: aus dem Takt, sonst ab dem Einschalten.
                let p = if takt.laeuft {
                    takt.pos_bei(f as u64).fract()
                } else {
                    ((self.seit[GATE] + f as u64) as f64 / fjs).fract()
                } as f32;
                // offen in der ersten Hälfte, 2-ms-Flanken
                let flanke = (0.002 * self.rate / fjs as f32).max(1e-4);
                let g = (p / flanke).clamp(0.0, 1.0) * ((0.5 - p) / flanke).clamp(0.0, 1.0);
                self.nass[f * 2] = x[f * 2] * g;
                self.nass[f * 2 + 1] = x[f * 2 + 1] * g;
            }
            self.seit[GATE] += n as u64;
            self.mischen(GATE, x, rampe);
        }
        if self.an(PUMPEN) || self.mix[PUMPEN] > 0.0 {
            // Wie das Spur-Preset: auf die Kick-Anschläge, ohne Kick-Spur auf der Zählzeit (K7).
            self.nass[..n * 2].copy_from_slice(x);
            pumpen(&mut self.nass[..n * 2], 0.8, 0.6, self.rate, takt);
            self.mischen(PUMPEN, x, rampe);
        }
        // 5. Würfe: solange an, geht der Mix in den eigenen Raum; die Fahne klingt aus.
        for j in [HALL_WURF, ECHO_WURF] {
            let laeuft = self.an(j) || self.mix[j] > 0.0;
            let leer = if j == HALL_WURF {
                self.hall.leer()
            } else {
                self.echo.leer()
            };
            if !laeuft && leer {
                continue;
            }
            for f in 0..n {
                let ziel = if self.an(j) { 1.0 } else { 0.0 };
                self.mix[j] = step(self.mix[j], ziel, rampe);
                self.senden[f * 2] = x[f * 2] * self.mix[j];
                self.senden[f * 2 + 1] = x[f * 2 + 1] * self.mix[j];
            }
            if j == HALL_WURF {
                self.hall.rechnen(&self.senden[..n * 2], x);
            } else {
                self.echo.rechnen(&self.senden[..n * 2], x, fjs);
            }
        }
    }

    /// Zeit-Effekt `j` in `self.nass` (aus der Aufnahme).
    fn zeit(&mut self, j: usize, x: &[f32], fjs: f64) {
        let n = x.len() / 2;
        let seit = self.seit[j];
        // Länge wie beim Einschalten (`abschnitt` hält sie fest), nicht das Tempo von jetzt.
        let _ = fjs;
        let fjs = self.fjs_fest[j];
        let start = self.start[j] as f64;
        match j {
            STOTTERN_8 | STOTTERN_16 => {
                // Bis zum nächsten Sechzehntel läuft der Mix weiter; ab dort wiederholt sich das letzte 1/8 bzw.
                // 1/16 davor. Kurze Blende an den Nähten.
                let l = if j == STOTTERN_8 { 2.0 * fjs } else { fjs }.max(64.0);
                let blende = 64.0;
                let warte = self.warte[j];
                let ende = start + warte as f64;
                for f in 0..n {
                    let t = seit + f as u64;
                    if t < warte {
                        self.nass[f * 2] = x[f * 2];
                        self.nass[f * 2 + 1] = x[f * 2 + 1];
                        continue;
                    }
                    let p = ((t - warte) as f64) % l;
                    let g = (p / blende).min((l - p) / blende).min(1.0) as f32;
                    for k in 0..2 {
                        self.nass[f * 2 + k] = self.rec_lesen(ende - l + p, k) * g;
                    }
                }
            }
            RUECKWAERTS => {
                // Rückwärts in Schleife über einen Takt (höchstens 3,5 s), wie eingerastete Vorbilder es tun
                // (Prüfbefund 4); Blende an der Naht.
                let l = (16.0 * fjs).min(3.5 * self.rate as f64);
                let blende = 128.0;
                for f in 0..n {
                    let p = ((seit + f as u64) as f64) % l;
                    let g = (p / blende).min((l - p) / blende).min(1.0) as f32;
                    for k in 0..2 {
                        self.nass[f * 2 + k] = self.rec_lesen(start - 1.0 - p, k) * g;
                    }
                }
            }
            TAPE_STOP => {
                // Geschwindigkeit fällt über einen Schlag linear auf 0, dann Stille.
                let dauer = 4.0 * fjs;
                for f in 0..n {
                    let t = (seit + f as u64) as f64;
                    let p = band_weg(t, dauer);
                    let g = if t < dauer { 1.0 } else { 0.0 };
                    for k in 0..2 {
                        self.nass[f * 2 + k] = self.rec_lesen(start + p, k) * g;
                    }
                }
            }
            _ => {
                // Granular: alle 15 ms ein Korn von 60 ms aus den letzten 0,1–0,6 s vor dem Bandstand, Hann-Fenster.
                let alle = (0.015 * self.rate) as usize;
                let laenge = (0.06 * self.rate) as usize;
                for f in 0..n {
                    if self.korn_uhr == 0 {
                        let zurueck = (0.1 + 0.5 * self.zufall()) * self.rate;
                        self.koerner
                            .saeen(self.w as f64 - zurueck as f64, 1.0, laenge);
                    }
                    self.korn_uhr = (self.korn_uhr + 1) % alle.max(1);
                    // Kornmaschine aus `korn.rs` (eine Quelle mit FORMEN · GRANULAR); für das Lesen aus dem eigenen
                    // Ringpuffer kurz als Kopie (Copy, 8 Körner, keine Speicheranforderung).
                    let mut koerner = self.koerner;
                    let y = koerner.frame(0.5, |ort, k| self.rec_lesen(ort, k));
                    self.koerner = koerner;
                    self.nass[f * 2] = y[0];
                    self.nass[f * 2 + 1] = y[1];
                }
            }
        }
    }

    /// `x` ← x + Mischung × (nass − x), Mischung gleitet je Frame in 5 ms auf 1 (an) bzw. 0 (aus).
    fn mischen(&mut self, j: usize, x: &mut [f32], rampe: f32) {
        let ziel = if self.an(j) { 1.0 } else { 0.0 };
        for (f, frame) in x.as_chunks_mut::<2>().0.iter_mut().enumerate() {
            self.mix[j] = step(self.mix[j], ziel, rampe);
            let m = self.mix[j];
            frame[0] += m * (self.nass[f * 2] - frame[0]);
            frame[1] += m * (self.nass[f * 2 + 1] - frame[1]);
        }
    }
}

/// Tape-Stop: zurückgelegter Weg des Bandes (Frames) nach `t` Frames, wenn die Geschwindigkeit über `dauer` linear
/// von 1 auf 0 fällt.
fn band_weg(t: f64, dauer: f64) -> f64 {
    if t < dauer {
        t - t * t / (2.0 * dauer)
    } else {
        dauer / 2.0
    }
}

fn step(m: f32, ziel: f32, rampe: f32) -> f32 {
    if m < ziel {
        (m + rampe).min(ziel)
    } else {
        (m - rampe).max(ziel)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 48_000;
    const FJS: f64 = 6000.0; // 120 BPM

    fn takt(pos: f64) -> Takt {
        Takt {
            frame: (pos * FJS) as u64,
            kick: None,
            anker_frame: (pos * FJS) as u64,
            anker_pos: pos,
            frames_je_step: FJS,
            laeuft: true,
            takt_steps: 16.0,
        }
    }

    /// Wie der Motor: erst `bedarf`, dann `rechnen` mit so vielen frischen Frames (der Rest von `d` zählt nicht).
    fn spielen(p: &mut PunchIn, d: &mut [f32], t: Takt) -> usize {
        let m = p.bedarf(d.len() / 2, t);
        p.rechnen(d, m, t);
        m
    }

    /// Rampe 0…1 je Sechzehntel als Signal: zeigt, woher ein Frame stammt.
    fn rampe(von: usize, n: usize) -> Vec<f32> {
        (von..von + n)
            .flat_map(|i| {
                let v = (i % 6000) as f32 / 6000.0;
                [v, v]
            })
            .collect()
    }

    fn lauf(p: &mut PunchIn, von: usize, n: usize) -> Vec<f32> {
        let mut d = rampe(von, n);
        spielen(p, &mut d, takt(von as f64 / FJS));
        d
    }

    /// Willi 2026-11-19: Ein gehaltener Zeit-Effekt behält seine Länge, wenn das Tempo sich währenddessen ändert. Vorher
    /// sprang die Lesestelle mit der neuen Step-Länge.
    #[test]
    fn gehaltener_zeit_effekt_behaelt_seine_laenge_ueber_einen_tempowechsel() {
        for j in [STOTTERN_16, STOTTERN_8, RUECKWAERTS, TAPE_STOP] {
            let spiel = |fjs_danach: f64| {
                let mut p = PunchIn::neu(RATE);
                lauf(&mut p, 0, 24_000);
                p.setzen(1 << j);
                let mut alles = lauf(&mut p, 24_000, 6_000);
                // Zweiter Block: der Effekt hält, das Tempo ist inzwischen ein anderes.
                let mut d = rampe(30_000, 12_000);
                let t = Takt {
                    frames_je_step: fjs_danach,
                    ..takt(30_000.0 / FJS)
                };
                spielen(&mut p, &mut d, t);
                alles.extend(d);
                alles
            };
            let gleich = spiel(FJS);
            assert!(gleich.iter().any(|&x| x != 0.0), "Effekt {j} klingt");
            assert_eq!(spiel(FJS * 1.5), gleich, "Effekt {j}: langsameres Tempo");
            assert_eq!(spiel(FJS * 0.6), gleich, "Effekt {j}: schnelleres Tempo");
        }
        // Neu eingeschaltet gilt das Tempo von dann.
        let mut p = PunchIn::neu(RATE);
        lauf(&mut p, 0, 24_000);
        p.setzen(1 << RUECKWAERTS);
        lauf(&mut p, 24_000, 6_000);
        p.setzen(0);
        lauf(&mut p, 30_000, 6_000);
        p.setzen(1 << RUECKWAERTS);
        let mut d = rampe(36_000, 512);
        let t = Takt {
            frames_je_step: 4_000.0,
            ..takt(36_000.0 / FJS)
        };
        spielen(&mut p, &mut d, t);
        assert_eq!(p.fjs_fest[RUECKWAERTS], 4_000.0);
    }

    /// K5: LO-FI hält bei jeder Geräterate dieselbe Zeit (4 Frames bei 48 kHz).
    #[test]
    fn lofi_haelt_bei_jeder_rate_dieselbe_zeit() {
        for (rate, halten) in [(48_000u32, 4usize), (44_100, 4), (96_000, 8), (24_000, 2)] {
            let mut p = PunchIn::neu(rate);
            p.setzen(1 << LOFI);
            let n = 4_800;
            // Rauschen, damit jeder gehaltene Wert anders ist; nach der Einblende (5 ms) zählt, wie lang ein Wert steht.
            let mut z = 0x2545_f491u32;
            let mut d: Vec<f32> = (0..n)
                .flat_map(|_| {
                    z ^= z << 13;
                    z ^= z >> 17;
                    z ^= z << 5;
                    [(z >> 8) as f32 / (1u32 << 23) as f32 - 1.0; 2]
                })
                .collect();
            let t = Takt {
                laeuft: false,
                ..takt(0.0)
            };
            spielen(&mut p, &mut d, t);
            let ab = n / 2;
            let mut laengen = Vec::new();
            let mut seit = 1;
            for f in ab + 1..n {
                if (d[f * 2] - d[f * 2 - 2]).abs() < 1e-4 {
                    seit += 1;
                } else {
                    laengen.push(seit);
                    seit = 1;
                }
            }
            // Das erste Stück ist angeschnitten. Zwei Nachbarn können bei 6 Bit auf dieselbe Stufe fallen: dann ist
            // ein Stück doppelt so lang, nie etwas dazwischen.
            let mitte = &laengen[1..];
            assert!(
                mitte.iter().all(|&l| l % halten == 0)
                    && mitte.iter().filter(|&&l| l == halten).count() * 10 > mitte.len() * 8,
                "Rate {rate}: {halten} Frames je Wert, gemessen {:?}",
                &mitte[..mitte.len().min(8)]
            );
        }
    }

    #[test]
    fn ruhig_ist_bitgleich() {
        let mut p = PunchIn::neu(RATE);
        let d = lauf(&mut p, 0, 12_000);
        assert_eq!(d, rampe(0, 12_000));
    }

    #[test]
    fn stottern_wiederholt_das_letzte_sechzehntel() {
        let mut p = PunchIn::neu(RATE);
        lauf(&mut p, 0, 12_000);
        p.setzen(1 << STOTTERN_16);
        let d = lauf(&mut p, 12_000, 18_000);
        // nach der Einblendung: Frame 12 000 + 6000 + 3000 stammt aus 12 000 − 6000 + 3000 (Rampe = 0,5)
        let f = 6000 + 3000;
        assert!((d[f * 2] - 0.5).abs() < 0.01, "{}", d[f * 2]);
        let f2 = 12_000 + 3000;
        assert!(
            (d[f2 * 2] - 0.5).abs() < 0.01,
            "Wiederholung: {}",
            d[f2 * 2]
        );
    }

    #[test]
    fn rueckwaerts_liest_das_gehoerte_rueckwaerts() {
        let mut p = PunchIn::neu(RATE);
        lauf(&mut p, 0, 12_000);
        p.setzen(1 << RUECKWAERTS);
        let d = lauf(&mut p, 12_000, 2000);
        // 1000 Frames nach dem Einschalten: Material von 12 000 − 1 − 1000 = 10 999 → Rampe 4999/6000
        assert!(
            (d[1000 * 2] - 4999.0 / 6000.0).abs() < 0.01,
            "{}",
            d[1000 * 2]
        );
        assert!(d[1500 * 2] < d[1000 * 2], "fällt, weil rückwärts");
    }

    #[test]
    fn tape_stop_endet_nach_einem_schlag_in_stille() {
        let mut p = PunchIn::neu(RATE);
        lauf(&mut p, 0, 12_000);
        p.setzen(1 << TAPE_STOP);
        let d = lauf(&mut p, 12_000, 30_000);
        assert!(
            d[(24_000 + 100) * 2..(30_000) * 2]
                .iter()
                .all(|&x| x == 0.0)
        );
        assert!(d[2000 * 2].abs() > 0.0);
    }

    #[test]
    fn aus_blendet_in_5_ms_zurueck_und_ist_dann_wieder_bitgleich() {
        let mut p = PunchIn::neu(RATE);
        lauf(&mut p, 0, 12_000);
        p.setzen(1 << ZERREN);
        lauf(&mut p, 12_000, 6000);
        p.setzen(0);
        lauf(&mut p, 18_000, 1000);
        assert!(p.ruhig());
        let d = lauf(&mut p, 19_000, 2000);
        assert_eq!(d, rampe(19_000, 2000));
    }

    #[test]
    fn hall_wurf_klingt_nach_dem_loslassen_nach() {
        let mut p = PunchIn::neu(RATE);
        p.setzen(1 << HALL_WURF);
        lauf(&mut p, 0, 6000);
        p.setzen(0);
        let mut still = vec![0.0f32; 12_000 * 2];
        spielen(&mut p, &mut still, takt(1.0));
        assert!(
            still[6000 * 2..].iter().any(|x| x.abs() > 1e-4),
            "Fahne nach 125 ms"
        );
    }

    #[test]
    fn gate_schliesst_die_zweite_haelfte_jedes_sechzehntels() {
        let mut p = PunchIn::neu(RATE);
        p.setzen(1 << GATE);
        let mut d = vec![1.0f32; 12_000 * 2];
        spielen(&mut p, &mut d, takt(0.0));
        assert!(d[(6000 + 1500) * 2] > 0.99, "offen");
        assert!(d[(6000 + 4500) * 2].abs() < 1e-3, "zu");
    }

    #[test]
    fn pitch_ab_halbiert_die_frequenz() {
        let mut p = PunchIn::neu(RATE);
        p.setzen(1 << PITCH_AB);
        let n = 48_000;
        let mut d: Vec<f32> = (0..n)
            .flat_map(|i| {
                let s = (i as f32 * 880.0 * 2.0 * std::f32::consts::PI / RATE as f32).sin();
                [s, s]
            })
            .collect();
        spielen(&mut p, &mut d, takt(0.0));
        // Nulldurchgänge im letzten Viertel zählen: 880 Hz → ~440 Hz.
        let teil = &d[(n * 3 / 4) * 2..];
        let wechsel = (1..teil.len() / 2)
            .filter(|&i| (teil[i * 2] >= 0.0) != (teil[(i - 1) * 2] >= 0.0))
            .count();
        let hz = wechsel as f32 / 2.0 / (n as f32 / 4.0 / RATE as f32);
        assert!((hz - 440.0).abs() < 60.0, "{hz} Hz");
    }

    /// Rampe mit Periode 7001: nicht taktgleich (die Rampe oben wiederholt sich je Sechzehntel — Stottern über eine
    /// Achtel gäbe sie unverändert wieder, die Messung läge außerhalb des Wirkbereichs, FEHLER.md Nr. 13).
    fn krumm(von: usize, n: usize) -> Vec<f32> {
        (von..von + n)
            .flat_map(|i| {
                let v = (i % 7001) as f32 / 7001.0 - 0.5;
                [v, v]
            })
            .collect()
    }

    fn lauf_krumm(p: &mut PunchIn, von: usize, n: usize) -> Vec<f32> {
        let mut d = krumm(von, n);
        spielen(p, &mut d, takt(von as f64 / FJS));
        d
    }

    #[test]
    fn jeder_der_16_effekte_wirkt_und_ist_nach_dem_ausschalten_wieder_weg() {
        for j in 0..ANZAHL {
            let mut p = PunchIn::neu(RATE);
            lauf_krumm(&mut p, 0, 12_000);
            p.setzen(1 << j);
            let d = lauf_krumm(&mut p, 12_000, 24_000);
            let orig = krumm(12_000, 24_000);
            let anders = d
                .iter()
                .zip(&orig)
                .filter(|(a, b)| (*a - *b).abs() > 1e-3)
                .count();
            assert!(
                anders > 1000,
                "Effekt {j} wirkt kaum: {anders} Samples anders"
            );
            p.setzen(0);
            // Würfe klingen nach (Hall bis 12 s, Echo bis 8 s); alles andere ist nach 5 ms Blende ruhig.
            let mut f = 36_000;
            while !p.ruhig() && f < 36_000 + 15 * 48_000 {
                lauf_krumm(&mut p, f, 4800);
                f += 4800;
            }
            assert!(p.ruhig(), "Effekt {j} wird nicht ruhig");
            assert_eq!(
                lauf_krumm(&mut p, f, 2000),
                krumm(f, 2000),
                "Effekt {j}: danach bitgleich"
            );
        }
    }

    #[test]
    fn von_zwei_zeit_effekten_wirkt_der_vorrangige() {
        let mut a = PunchIn::neu(RATE);
        let mut b = PunchIn::neu(RATE);
        lauf(&mut a, 0, 12_000);
        lauf(&mut b, 0, 12_000);
        a.setzen((1 << STOTTERN_16) | (1 << RUECKWAERTS));
        b.setzen(1 << STOTTERN_16);
        assert_eq!(lauf(&mut a, 12_000, 6000), lauf(&mut b, 12_000, 6000));
    }

    fn sinus(von: usize, n: usize, hz: f32) -> Vec<f32> {
        (von..von + n)
            .flat_map(|i| {
                let v = 0.5 * (i as f32 * hz * 2.0 * std::f32::consts::PI / RATE as f32).sin();
                [v, v]
            })
            .collect()
    }

    #[test]
    fn eingerastetes_rueckwaerts_klingt_auch_nach_vier_sekunden_ohne_sprung() {
        // Prüfbefund 4: vorher nach ~2 s Sprung, nach ~4 s Stille.
        let mut p = PunchIn::neu(RATE);
        let mut f = 0;
        let mut alles = Vec::new();
        for runde in 0..((7 * RATE as usize) / 4800) {
            if runde == 20 {
                p.setzen(1 << RUECKWAERTS);
            }
            let mut d = sinus(f, 4800, 220.0);
            spielen(&mut p, &mut d, takt(f as f64 / FJS));
            alles.extend_from_slice(&d);
            f += 4800;
        }
        let sek = |a: usize| {
            let t = &alles[a * 96_000..(a + 1) * 96_000];
            (t.iter().map(|x| x * x).sum::<f32>() / t.len() as f32).sqrt()
        };
        assert!(sek(5) > 0.2, "Sekunde 5 hörbar: {}", sek(5));
        assert!(sek(6) > 0.2, "Sekunde 6 hörbar: {}", sek(6));
        // Sprünge nur an den Nähten (alle 2 s bei 120 BPM, 128er-Blende) — nie ein harter Sprung.
        let groesster = (1..alles.len() / 2)
            .map(|i| (alles[i * 2] - alles[(i - 1) * 2]).abs())
            .fold(0.0f32, f32::max);
        assert!(groesster < 0.1, "größter Sprung {groesster}");
    }

    #[test]
    fn stottern_rastet_auf_das_naechste_sechzehntel_ein() {
        let mut p = PunchIn::neu(RATE);
        lauf_krumm(&mut p, 0, 9000);
        // Einschalten mitten im Sechzehntel (Position 1,5): bis Frame 12 000 läuft der Mix unverändert weiter.
        p.setzen(1 << STOTTERN_16);
        let d = lauf_krumm(&mut p, 9000, 6000);
        let orig = krumm(9000, 6000);
        assert_eq!(&d[..2900 * 2], &orig[..2900 * 2]);
        // ab 12 000: Wiederholung von 6000…12 000
        let f = 3000 + 1000; // Frame 13 000 → Material von 7000
        assert!(
            (d[f * 2] - krumm(7000, 1)[0]).abs() < 1e-3,
            "{} statt {}",
            d[f * 2],
            krumm(7000, 1)[0]
        );
    }

    #[test]
    fn losgelassener_nachrangiger_zeit_effekt_blitzt_nicht_auf() {
        // Prüfbefund 7: Rückwärts an → Stottern 1/16 dazu → Rückwärts weg → Stottern weg.
        let mut p = PunchIn::neu(RATE);
        lauf_krumm(&mut p, 0, 12_000);
        p.setzen(1 << STOTTERN_16);
        lauf_krumm(&mut p, 12_000, 3000);
        p.setzen((1 << STOTTERN_16) | (1 << RUECKWAERTS));
        lauf_krumm(&mut p, 15_000, 3000);
        p.setzen(1 << RUECKWAERTS);
        lauf_krumm(&mut p, 18_000, 3000);
        p.setzen(0);
        lauf_krumm(&mut p, 21_000, 512);
        assert!(p.ruhig());
        assert_eq!(lauf_krumm(&mut p, 21_512, 3000), krumm(21_512, 3000));
    }

    #[test]
    fn pitch_spielt_beim_wiedereinschalten_kein_altes_material() {
        let mut p = PunchIn::neu(RATE);
        p.setzen(1 << PITCH_AB);
        let mut d = sinus(0, 24_000, 440.0);
        spielen(&mut p, &mut d, takt(0.0));
        p.setzen(0);
        let mut still = vec![0.0f32; 48_000 * 2];
        spielen(&mut p, &mut still, takt(4.0));
        p.setzen(1 << PITCH_AB);
        let mut still = vec![0.0f32; 4800 * 2];
        spielen(&mut p, &mut still, takt(12.0));
        assert!(still.iter().all(|&x| x == 0.0));
    }
    /// Nachbildung des Motors im Band-Modell: liefert je Block so viel des Signals `krumm`, wie `bedarf` verlangt;
    /// `quelle` ist die Stelle, an der der Beat steht.
    struct Band {
        p: PunchIn,
        quelle: usize,
    }

    impl Band {
        fn neu() -> Self {
            Self {
                p: PunchIn::neu(RATE),
                quelle: 0,
            }
        }
        fn laufen(&mut self, frames: usize) -> Vec<f32> {
            let mut alles = Vec::new();
            for start in (0..frames).step_by(480) {
                let t = takt(self.quelle as f64 / FJS);
                let mut d = krumm(self.quelle, 480.min(frames - start));
                self.quelle += spielen(&mut self.p, &mut d, t);
                alles.extend_from_slice(&d);
            }
            alles
        }
    }

    #[test]
    fn nach_dem_loslassen_laeuft_der_beat_an_der_stoppstelle_weiter() {
        // Willi 2026-10-30: Tape-Stop halten und loslassen → weiter, wo das Band stand, nicht wo der Beat ohne Effekt
        // wäre. Eingeschaltet bei Frame 9000 (Mitte eines Sechzehntels); zwei Sekunden gehalten.
        for (j, steht) in [
            (STOTTERN_8, 12_000),
            (STOTTERN_16, 12_000),
            (TAPE_STOP, 9000 + 12_000),
            (RUECKWAERTS, 9000),
            (GRANULAR, 9000),
            (FILTER_TIEF, 9000 + 96_000),
            (HALL_WURF, 9000 + 96_000),
        ] {
            let mut b = Band::neu();
            b.laufen(9000);
            assert_eq!(b.quelle, 9000);
            b.p.setzen(1 << j);
            b.laufen(96_000);
            let tol = if j == TAPE_STOP { 2 } else { 0 };
            assert!(
                b.quelle.abs_diff(steht) <= tol,
                "Effekt {j}: Beat steht bei {} statt {steht}",
                b.quelle
            );
            let stand = b.quelle;
            b.p.setzen(0);
            // Nach dem Loslassen läuft der Beat sofort wieder (auch während der 5-ms-Blende).
            b.laufen(480);
            assert_eq!(b.quelle, stand + 480, "Effekt {j}");
            if j == HALL_WURF {
                continue; // die Fahne klingt nach; der Beat läuft trotzdem
            }
            b.laufen(480);
            assert!(b.p.ruhig(), "Effekt {j}");
            let von = b.quelle;
            assert_eq!(
                b.laufen(4800),
                krumm(von, 4800),
                "Effekt {j}: danach unverändert"
            );
        }
    }

    #[test]
    fn tape_stop_spielt_bis_zum_stillstand_genau_das_was_danach_weiterlaeuft() {
        // Kein Sprung am Loslassen: Bandstelle beim Stillstand = Stelle, an der der Beat weiterläuft.
        let mut b = Band::neu();
        b.laufen(12_000);
        b.p.setzen(1 << TAPE_STOP);
        b.laufen(12_000);
        let mitte = b.quelle;
        assert!(mitte > 12_000 + 8000 && mitte < 12_000 + 12_000, "{mitte}");
        b.p.setzen(0);
        let d = b.laufen(4800);
        // nach der Blende kommt das Signal ab der Stelle, an der das Band gerade war
        assert!((d[1000 * 2] - krumm(mitte + 1000, 1)[0]).abs() < 1e-6);
    }
}
