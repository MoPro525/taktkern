//! Die Pedale (Backlog F11, Willi 2026-11-27: „Ja, weiter so“ nach OCTAVE FUZZ): Effekte mit drei eigenen Reglern und
//! MIX, gebaut nach dem Signalweg bekannter Bodentreter (Recherche `docs/recherche/2026-11-27-super-fuzz-und-pedale.md`).
//!
//! - `Fuzz` (`fuzz.rs`): Oktav-Fuzz. Regler GAIN, TONE, OCTAVE.
//! - `Ring`: Ringmodulator (Vorbild Moogerfooger MF-102) — das Signal mal ein Sinuston: glockig, metallisch. Regler
//!   FREQ (30 Hz … 4 kHz), RATE und DEPTH eines langsamen Schwingers, der den Ton um bis zu ±2 Oktaven bewegt.
//! - `Huellfilter`: Hüllkurven-Filter (Vorbild Mu-Tron III) — je lauter der Schlag, desto weiter öffnet ein Tiefpass
//!   mit Resonanz: jeder Schlag „quakt“. Regler SENS, CUTOFF (80 Hz … 2 kHz), RESO.
//! - `Hart`: harte Verzerrung (Vorbild ProCo RAT) — hohe Verstärkung in einen harten, gleichseitigen Clip, danach ein
//!   Tiefpass als einziger Klangregler. Regler DRIVE, FILTER (500 Hz … 16 kHz).
//! - `Schwell`: schneidet den Anschlag weg und blendet ein (Vorbild Boss SG-1) — Schläge klingen wie rückwärts.
//!   Regler ATTACK (20 ms … 2 s), SENS (ab welchem Pegel ein neuer Schlag gilt).
//!
//! Alle beziehen sich auf den Pegel, den das Signal gerade hat (langsame Spitze): Sie klingen auf einer leisen Spur
//! wie auf einer lauten. Läuft im Audio-Thread: fester Zustand, keine Speicheranforderung; jeder Schritt hängt nur am
//! Signal und an der Zahl der gerechneten Frames, nie an Blockgrenzen (Export = Echtzeit).

use std::f32::consts::PI;

use crate::formen::FilterTyp;
use crate::formung::{Filter, Koef};
use crate::fuzz::{Hoch, Runter, STILL, TROCKEN};

/// Anzahl der Pedale; Nummer = Platz in `Pedal::ALLE` (so schickt die Oberfläche sie).
pub const PEDALE: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum Pedal {
    Fuzz,
    Ring,
    Huellfilter,
    Hart,
    Schwell,
}

/// Die drei Regler eines Pedals, je 0–1 (ein Pedal mit zwei Reglern lässt den dritten liegen).
pub type PedalWerte = [f32; 3];

impl Pedal {
    pub const ALLE: [Pedal; PEDALE] = [
        Pedal::Fuzz,
        Pedal::Ring,
        Pedal::Huellfilter,
        Pedal::Hart,
        Pedal::Schwell,
    ];

    pub fn aus_zahl(n: u8) -> Option<Self> {
        Self::ALLE.get(n as usize).copied()
    }

    /// Grundstellung der Regler (dieselbe wie in der Oberfläche, `PEDALE` in `musik.ts`).
    pub fn grund(self) -> PedalWerte {
        match self {
            Pedal::Fuzz => [0.6, 0.5, 0.5],
            Pedal::Ring => [0.45, 0.3, 0.0],
            Pedal::Huellfilter => [0.7, 0.3, 0.6],
            Pedal::Hart => [0.6, 0.6, 0.0],
            Pedal::Schwell => [0.4, 0.5, 0.0],
        }
    }
}

/// Die Regler aller Pedale an einem Ort (eine Spur in einem Teil, die Drums zusammen, die Summe); ab Werk in
/// Grundstellung.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PedalSatz(pub [PedalWerte; PEDALE]);

impl Default for PedalSatz {
    fn default() -> Self {
        Self(Pedal::ALLE.map(Pedal::grund))
    }
}

impl PedalSatz {
    pub fn von(&self, p: Pedal) -> PedalWerte {
        self.0[p as usize]
    }
    pub fn setzen(&mut self, p: Pedal, werte: PedalWerte) {
        self.0[p as usize] = begrenzt(werte);
    }
}

/// Regler im Bereich; Unsinn wird zur Mitte.
pub fn begrenzt(w: PedalWerte) -> PedalWerte {
    w.map(|x| {
        if x.is_finite() {
            x.clamp(0.0, 1.0)
        } else {
            0.5
        }
    })
}

/// Zustand je Kanal der harten Verzerrung bei vierfacher Rate.
#[derive(Debug, Clone, Copy, Default)]
struct HartKanal {
    hoch1: Hoch,
    hoch2: Hoch,
    runter2: Runter,
    runter1: Runter,
    tp: [f32; 2],
}

#[derive(Debug, Clone)]
pub(crate) struct PedalZustand {
    rate: f32,
    /// Regler, wie gerade gerechnet wird (`NAN` = seit dem Leeren noch nichts: der erste Frame beginnt beim Ziel).
    ist: [f32; 3],
    /// Langsamer Pegel des Eingangs (Bezug) und schnelle Hüllkurve.
    pegel: f32,
    ein: f32,
    /// Ringmodulator: Phase des Tons und des langsamen Schwingers, je 0–1.
    traeger: f32,
    schwinger: f32,
    /// Hüllkurven-Filter: Filter, seine Werte (alle `FILTER_RASTER` Frames neu) und der Zähler dafür.
    filter: Filter,
    koef: Koef,
    zaehler: u32,
    /// Harte Verzerrung: Überabtastung je Kanal und das saubere Signal, `TROCKEN` Frames verzögert.
    hart: [HartKanal; 2],
    trocken: [[f32; 2]; 16],
    i: usize,
    /// A1: Übergang vom unverzögerten Eingang nach dem Leeren und beim Ausschalten (HARD DRIVE).
    einlauf: crate::effekte::Einlauf,
    /// Einblenden: offen (ein Schlag läuft) und die Verstärkung 0–1; dazu eine träge Hüllkurve, gegen die ein neuer
    /// Anschlag auffällt, und wie viele Frames nach einem Anschlag noch geschlossen wird bzw. kein neuer zählt.
    auf: bool,
    tor: f32,
    traeg: f32,
    zu: u32,
    ruhe: u32,
}

/// Der Hüllkurven-Filter rechnet seine Werte alle so viele Frames neu (gezählt ab dem Leeren, also unabhängig von
/// Blockgrenzen).
const FILTER_RASTER: u32 = 8;

impl PedalZustand {
    pub(crate) fn neu(rate: u32) -> Self {
        Self {
            rate: rate as f32,
            ist: [f32::NAN; 3],
            pegel: 0.0,
            ein: 0.0,
            traeger: 0.0,
            schwinger: 0.0,
            filter: Filter::default(),
            koef: Koef::neu(1000.0, rate as f32),
            zaehler: 0,
            hart: [HartKanal::default(); 2],
            trocken: [[0.0; 2]; 16],
            i: 0,
            einlauf: crate::effekte::Einlauf::default(),
            auf: false,
            tor: 0.0,
            traeg: 0.0,
            zu: 0,
            ruhe: 0,
        }
    }

    pub(crate) fn leeren(&mut self) {
        *self = Self::neu(self.rate as u32);
    }

    /// K5: Der langsame Schwinger des Ringmodulators steht bei jedem Start dort, wo er `sekunden` nach dem Songanfang
    /// stünde; der Ton beginnt von vorn.
    pub(crate) fn phase_bei(&mut self, werte: PedalWerte, sekunden: f64) {
        self.schwinger = (ring_schwinger_hz(werte[1]) as f64 * sekunden).rem_euclid(1.0) as f32;
        self.traeger = 0.0;
    }

    /// Regler gleiten in ~10 ms (gegen Knackser beim Drehen).
    fn regler(&mut self, soll: PedalWerte) -> PedalWerte {
        if self.ist[0].is_nan() {
            self.ist = soll;
        }
        let k = 1.0 - (-1.0 / (0.010 * self.rate)).exp();
        for (ist, soll) in self.ist.iter_mut().zip(soll) {
            *ist += k * (soll - *ist);
        }
        self.ist
    }

    /// Pegel (5 ms an, 1,5 s ab) und Hüllkurve (`an`/`ab` in Sekunden) des Eingangs; gibt den Bezug und die Hüllkurve
    /// als Anteil daran (0–1) zurück.
    fn huelle(&mut self, frame: [f32; 2], an: f32, ab: f32) -> (f32, f32) {
        let zeit = |s: f32| 1.0 - (-1.0 / (s * self.rate)).exp();
        let spitze = frame[0].abs().max(frame[1].abs());
        self.pegel += (if spitze > self.pegel {
            zeit(0.005)
        } else {
            zeit(1.5)
        }) * (spitze - self.pegel);
        self.ein += (if spitze > self.ein {
            zeit(an)
        } else {
            zeit(ab)
        }) * (spitze - self.ein);
        for x in [&mut self.pegel, &mut self.ein] {
            if x.abs() < 1e-20 {
                *x = 0.0;
            }
        }
        let bezug = self.pegel.max(STILL);
        let anteil = if self.pegel < STILL {
            0.0
        } else {
            (self.ein / bezug).min(1.0)
        };
        (bezug, anteil)
    }
}

fn ring_schwinger_hz(rate: f32) -> f32 {
    0.1 * 250f32.powf(rate)
}

/// Ringmodulator: FREQ, RATE, DEPTH.
pub(crate) fn ring(z: &mut PedalZustand, daten: &mut [f32], menge: f32, werte: PedalWerte) {
    let rate = z.rate;
    for frame in daten.as_chunks_mut::<2>().0 {
        let [freq, schnell, tiefe] = z.regler(werte);
        let grund = 30.0 * (4000.0f32 / 30.0).powf(freq);
        z.schwinger = (z.schwinger + ring_schwinger_hz(schnell) / rate).fract();
        let hz = if tiefe > 0.0 {
            grund * (2.0 * tiefe * (2.0 * PI * z.schwinger).sin()).exp2()
        } else {
            grund
        };
        z.traeger = (z.traeger + hz.min(rate * 0.45) / rate).fract();
        let ton = (2.0 * PI * z.traeger).sin();
        for x in frame.iter_mut() {
            *x += menge * (*x * ton - *x);
        }
    }
}

/// Hüllkurven-Filter: SENS, CUTOFF, RESO.
pub(crate) fn huellfilter(z: &mut PedalZustand, daten: &mut [f32], menge: f32, werte: PedalWerte) {
    let rate = z.rate;
    for frame in daten.as_chunks_mut::<2>().0 {
        let [sens, ecke, reso] = z.regler(werte);
        let (_, anteil) = z.huelle(*frame, 0.003, 0.15);
        let guete = 0.7 + 7.0 * reso * reso;
        if z.zaehler.is_multiple_of(FILTER_RASTER) {
            // Je lauter gegen den letzten Pegel, desto weiter auf: bis zu fünf Oktaven über der Grundstellung.
            let hz = 80.0 * (2000.0f32 / 80.0).powf(ecke) * (5.0 * sens * anteil).exp2();
            z.koef = Koef::mit_guete(hz.min(12_000.0), rate, guete);
        }
        z.zaehler = z.zaehler.wrapping_add(1);
        // Die Resonanz hebt die Ecke an; der Ausgleich hält die Spitze im Rahmen (der Durchlass wird dafür leiser,
        // wie bei jedem Filter mit viel Resonanz).
        let ausgleich = (0.7 / guete).sqrt();
        let nass = z.filter.frame_typ(*frame, &z.koef, FilterTyp::Tiefpass);
        for (x, n) in frame.iter_mut().zip(nass) {
            *x += menge * (n * ausgleich - *x);
        }
    }
}

/// Harter Clip mit sehr kurzem Knie, gleichseitig: bis etwa ±0,85 gerade, dann flach bei ±1.
fn hart_clip(w: f32) -> f32 {
    let w2 = w * w;
    let w4 = w2 * w2;
    w / (1.0 + w4 * w4).sqrt().sqrt().sqrt()
}

/// Harte Verzerrung: DRIVE, FILTER.
pub(crate) fn hart(z: &mut PedalZustand, daten: &mut [f32], menge: f32, werte: PedalWerte) {
    let rate = z.rate;
    for frame in daten.as_chunks_mut::<2>().0 {
        let [drive, filter, _] = z.regler(werte);
        let (bezug, _) = z.huelle(*frame, 0.002, 0.06);
        let antrieb = 1.5 + 150.0 * drive * drive;
        let tp = 1.0 - (-2.0 * PI * 500.0 * 32f32.powf(filter) / (rate * 4.0)).exp();
        // Eine Wand wie beim Fuzz ist das nicht: Der Ausgang folgt dem Pegel des Eingangs.
        // (Der Faktor gleicht aus, dass eine abgeschnittene Welle lauter ist als eine runde gleicher Höhe.)
        let aus = if z.pegel < STILL { 0.0 } else { bezug * 0.55 };
        let alt = z.trocken[(z.i + 16 - TROCKEN) % 16];
        let jetzt = *frame;
        let gew = z.einlauf.gewicht(TROCKEN as u32, rate, menge);
        z.trocken[z.i] = *frame;
        z.i = (z.i + 1) % 16;
        for (c, x) in frame.iter_mut().enumerate() {
            let kn = &mut z.hart[c];
            let a = kn.hoch1.schritt(*x / bezug);
            let mut vier = [0.0f32; 4];
            for (j, &y) in a.iter().enumerate() {
                let b = kn.hoch2.schritt(y);
                vier[j * 2] = b[0];
                vier[j * 2 + 1] = b[1];
            }
            for s in vier.iter_mut() {
                let w = hart_clip(*s * antrieb);
                kn.tp[0] += tp * (w - kn.tp[0]);
                kn.tp[1] += tp * (kn.tp[0] - kn.tp[1]);
                *s = kn.tp[1];
            }
            let h = [
                kn.runter2.schritt(vier[0], vier[1]),
                kn.runter2.schritt(vier[2], vier[3]),
            ];
            let nass = kn.runter1.schritt(h[0], h[1]);
            for v in kn.tp.iter_mut() {
                if v.abs() < 1e-20 {
                    *v = 0.0;
                }
            }
            let y = alt[c] + menge * (nass * aus - alt[c]);
            *x = jetzt[c] + gew * (y - jetzt[c]);
        }
    }
}

/// Einblenden: ATTACK, SENS.
pub(crate) fn schwell(z: &mut PedalZustand, daten: &mut [f32], menge: f32, werte: PedalWerte) {
    let rate = z.rate;
    for frame in daten.as_chunks_mut::<2>().0 {
        let [attack, sens, _] = z.regler(werte);
        let (_, anteil) = z.huelle(*frame, 0.001, 0.04);
        // Ein neuer Schlag gilt, sobald der Eingang über die Schwelle steigt (SENS 0: die Hälfte des letzten Pegels,
        // SENS 1: ein Fünfzigstel); er endet, wenn der Eingang weit darunter fällt.
        let schwelle = 0.5 * 0.04f32.powf(sens);
        // Auch ohne Pause dazwischen (durchgespielte Linie): Springt der Eingang deutlich über seinen trägen Verlauf,
        // ist das ein neuer Anschlag — kurz zu, dann wieder einblenden. Danach zählt 60 ms lang kein weiterer.
        // (Der träge Verlauf folgt der Hüllkurve, nicht der Welle: ein gehaltener tiefer Ton löst nichts aus.)
        let k = 1.0 - (-1.0 / (0.03 * rate)).exp();
        z.traeg += k * (z.ein - z.traeg);
        if z.traeg.abs() < 1e-20 {
            z.traeg = 0.0;
        }
        z.ruhe = z.ruhe.saturating_sub(1);
        if z.auf && z.ruhe == 0 && anteil > schwelle && z.ein > 1.6 * z.traeg {
            z.zu = (0.006 * rate) as u32;
            z.ruhe = (0.06 * rate) as u32;
        }
        if !z.auf && anteil > schwelle {
            z.auf = true;
            z.ruhe = (0.06 * rate) as u32;
        } else if z.auf && anteil < schwelle * 0.4 {
            z.auf = false;
        }
        let dauer = 0.02 * 100f32.powf(attack);
        z.tor = if z.zu > 0 {
            z.zu -= 1;
            (z.tor - 1.0 / (0.004 * rate)).max(0.0)
        } else if z.auf {
            (z.tor + 1.0 / (dauer * rate)).min(1.0)
        } else {
            (z.tor - 1.0 / (0.015 * rate)).max(0.0)
        };
        let g = 1.0 + menge * (z.tor - 1.0);
        for x in frame.iter_mut() {
            *x *= g;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 48_000;

    fn sinus(hz: f32, amp: f32, frames: usize) -> Vec<f32> {
        (0..frames)
            .flat_map(|i| {
                let x = amp * (2.0 * PI * hz * i as f32 / RATE as f32).sin();
                [x, x]
            })
            .collect()
    }

    type Fn = fn(&mut PedalZustand, &mut [f32], f32, PedalWerte);
    const ALLE: [(&str, Fn, usize); 4] = [
        ("ring", ring, 0),
        ("huellfilter", huellfilter, 0),
        ("hart", hart, TROCKEN),
        ("schwell", schwell, 0),
    ];

    fn rechnen(f: Fn, mut d: Vec<f32>, menge: f32, w: PedalWerte) -> Vec<f32> {
        let mut z = PedalZustand::neu(RATE);
        f(&mut z, &mut d, menge, w);
        d
    }

    fn rms(x: &[f32]) -> f32 {
        (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
    }

    /// Anteil der Frequenz `hz` am Signal (linker Kanal).
    fn anteil(x: &[f32], hz: f32) -> f32 {
        let (mut re, mut im) = (0.0f64, 0.0f64);
        let n = x.len() / 2;
        for i in 0..n {
            let p = 2.0 * std::f64::consts::PI * hz as f64 * i as f64 / RATE as f64;
            re += x[i * 2] as f64 * p.cos();
            im += x[i * 2] as f64 * p.sin();
        }
        (2.0 * (re * re + im * im).sqrt() / n as f64) as f32
    }

    /// Ein Schlag: schnell an, klingt in `ab` Sekunden auf ein Hundertstel aus.
    fn schlag(hz: f32, amp: f32, ab: f32, frames: usize) -> Vec<f32> {
        (0..frames)
            .flat_map(|i| {
                let t = i as f32 / RATE as f32;
                let x = amp * (-4.6 * t / ab).exp() * (2.0 * PI * hz * t).sin();
                [x, x]
            })
            .collect()
    }

    const RASTER: [f32; 3] = [0.0, 0.5, 1.0];

    #[test]
    fn nummern_und_grundstellung() {
        for (i, p) in Pedal::ALLE.iter().enumerate() {
            assert_eq!(Pedal::aus_zahl(i as u8), Some(*p));
            assert!(p.grund().iter().all(|x| (0.0..=1.0).contains(x)));
        }
        assert_eq!(Pedal::aus_zahl(PEDALE as u8), None);
        assert_eq!(begrenzt([2.0, -1.0, f32::NAN]), [1.0, 0.0, 0.5]);
    }

    #[test]
    fn mix_null_laesst_das_signal_wie_es_ist_und_ein_prozent_fast() {
        // Lehre K1/K3: Menge bei 1 % fast unverändert — über das ganze Raster der Regler.
        let ein = schlag(180.0, 0.4, 0.4, 24_000);
        for (name, f, verz) in ALLE {
            // A1: MIX 0 ist der unverzögerte Eingang (auch bei HARD DRIVE, dessen sauberer Weg sonst verzögert läuft).
            let aus = rechnen(f, ein.clone(), 0.0, [0.5, 0.5, 0.5]);
            for i in 0..24_000 {
                assert_eq!(aus[i * 2], ein[i * 2], "{name} MIX 0, Frame {i}");
            }
            // Mit MIX nach dem Einlauf (A1: Verzögerung, dann 5 ms Blende) verzögert.
            let ab = if verz > 0 { verz + 260 } else { 0 };
            for a in RASTER {
                for b in RASTER {
                    for c in RASTER {
                        let aus = rechnen(f, ein.clone(), 0.01, [a, b, c]);
                        let diff: Vec<f32> = (ab..24_000)
                            .map(|i| aus[i * 2] - ein[(i - verz) * 2])
                            .collect();
                        assert!(
                            rms(&diff) < 0.03 * rms(&ein),
                            "{name} [{a} {b} {c}]: {}",
                            rms(&diff) / rms(&ein)
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn ausgang_bleibt_im_rahmen_von_leise_bis_voll() {
        // Über das ganze Raster der Regler: nie Unsinn, nie viel höher als der Eingang.
        for amp in [0.001f32, 0.05, 1.0] {
            for (ein, art) in [
                (sinus(220.0, amp, 24_000), "Dauerton"),
                (schlag(90.0, amp, 0.3, 24_000), "Schlag"),
            ] {
                for (name, f, _) in ALLE {
                    for a in RASTER {
                        for b in RASTER {
                            for c in RASTER {
                                let aus = rechnen(f, ein.clone(), 1.0, [a, b, c]);
                                assert!(aus.iter().all(|x| x.is_finite()), "{name}");
                                let spitze = aus.iter().fold(0.0f32, |m, x| m.max(x.abs()));
                                assert!(
                                    spitze <= amp * 2.6,
                                    "{name} {art} amp {amp} [{a} {b} {c}]: Spitze {spitze}"
                                );
                            }
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn stille_bleibt_still_auch_nach_einem_lauten_ton() {
        for (name, f, _) in ALLE {
            let mut z = PedalZustand::neu(RATE);
            let mut laut = sinus(220.0, 0.8, 4_800);
            f(&mut z, &mut laut, 1.0, [1.0, 1.0, 1.0]);
            let mut still = vec![0.0f32; 96_000 * 2];
            f(&mut z, &mut still, 1.0, [1.0, 1.0, 1.0]);
            assert!(still[48_000 * 2..].iter().all(|x| x.abs() < 1e-6), "{name}");
        }
    }

    #[test]
    fn gleich_bei_jeder_stueckelung() {
        let ein = schlag(140.0, 0.5, 0.25, 9_000);
        for (name, f, _) in ALLE {
            let w = [0.7, 0.4, 0.8];
            let ganz = rechnen(f, ein.clone(), 0.7, w);
            let mut z = PedalZustand::neu(RATE);
            let mut teile = ein.clone();
            let mut von = 0;
            for laenge in [1usize, 7, 64, 513, 16, 3].iter().cycle() {
                if von >= 9_000 {
                    break;
                }
                let bis = (von + laenge).min(9_000);
                f(&mut z, &mut teile[von * 2..bis * 2], 0.7, w);
                von = bis;
            }
            assert!(
                ganz.iter()
                    .zip(&teile)
                    .all(|(a, b)| a.to_bits() == b.to_bits()),
                "{name}"
            );
        }
    }

    #[test]
    fn ringmodulator_macht_summe_und_differenz_und_der_schwinger_bewegt_den_ton() {
        // FREQ 0,2462 → 100 Hz: aus 440 Hz werden 340 und 540 Hz, die 440 verschwinden.
        let freq = (100.0f32 / 30.0).ln() / (4000.0f32 / 30.0).ln();
        let aus = rechnen(ring, sinus(440.0, 0.5, 48_000), 1.0, [freq, 0.0, 0.0]);
        let ende = &aus[9_600..];
        assert!(anteil(ende, 340.0) > 0.2 && anteil(ende, 540.0) > 0.2);
        assert!(anteil(ende, 440.0) < 0.01, "{}", anteil(ende, 440.0));
        // Mit DEPTH wandert der Ton: Die beiden festen Linien werden schwächer.
        let bewegt = rechnen(ring, sinus(440.0, 0.5, 48_000), 1.0, [freq, 0.8, 1.0]);
        assert!(anteil(&bewegt[9_600..], 340.0) < 0.5 * anteil(ende, 340.0));
        // K5: Der Schwinger steht nach `phase_bei` dort, wo er nach so vielen Sekunden stünde.
        let mut z = PedalZustand::neu(RATE);
        z.phase_bei([0.5, 0.5, 0.5], 10.0);
        let hz = ring_schwinger_hz(0.5) as f64;
        assert!((z.schwinger as f64 - (hz * 10.0).rem_euclid(1.0)).abs() < 1e-4);
    }

    #[test]
    fn huellfilter_oeffnet_mit_dem_schlag_und_schliesst_beim_ausklingen() {
        // Ein Schlag mit viel Obertonanteil: Am Anfang (laut) kommt der hohe Anteil durch, beim Ausklingen nicht mehr.
        let n = 48_000;
        let ein: Vec<f32> = (0..n)
            .flat_map(|i| {
                let t = i as f32 / RATE as f32;
                let h = (-4.6 * t / 0.8).exp();
                let x = 0.3 * h * ((2.0 * PI * 110.0 * t).sin() + (2.0 * PI * 3000.0 * t).sin());
                [x, x]
            })
            .collect();
        let hoch = |x: &[f32], von: usize, bis: usize| {
            anteil(&x[von * 2..bis * 2], 3000.0) / anteil(&x[von * 2..bis * 2], 110.0).max(1e-9)
        };
        let aus = rechnen(huellfilter, ein.clone(), 1.0, [1.0, 0.2, 0.3]);
        let (frueh, spaet) = (hoch(&aus, 480, 2_880), hoch(&aus, 28_800, 38_400));
        assert!(frueh > 8.0 * spaet, "früh {frueh}, spät {spaet}");
        // SENS 0: Der Filter bleibt zu — von Anfang an dumpf.
        let zu = rechnen(huellfilter, ein.clone(), 1.0, [0.0, 0.2, 0.3]);
        assert!(hoch(&zu, 480, 2_880) < 0.2 * frueh);
        // CUTOFF öffnet die Grundstellung; RESO hebt die Ecke.
        let offen = rechnen(huellfilter, ein.clone(), 1.0, [0.0, 1.0, 0.3]);
        assert!(hoch(&offen, 28_800, 38_400) > 5.0 * hoch(&zu, 28_800, 38_400));
        let ton = sinus(250.0, 0.3, 48_000);
        let ecke = (250.0f32 / 80.0).ln() / (2000.0f32 / 80.0).ln();
        let spitz = rechnen(huellfilter, ton.clone(), 1.0, [0.0, ecke, 1.0]);
        let flach = rechnen(huellfilter, ton.clone(), 1.0, [0.0, ecke, 0.0]);
        assert!(rms(&spitz[48_000..]) > 1.5 * rms(&flach[48_000..]));
    }

    #[test]
    fn harte_verzerrung_drive_macht_obertoene_filter_nimmt_sie_weg() {
        let ein = sinus(200.0, 0.3, 48_000);
        let ober = |w: PedalWerte| {
            let aus = rechnen(hart, ein.clone(), 1.0, w);
            let e = &aus[48_000..];
            (anteil(e, 600.0) + anteil(e, 1000.0)) / anteil(e, 200.0)
        };
        assert!(ober([1.0, 1.0, 0.0]) > 3.0 * ober([0.0, 1.0, 0.0]), "DRIVE");
        let hoch = |w: PedalWerte| {
            let aus = rechnen(hart, ein.clone(), 1.0, w);
            let e = &aus[48_000..];
            anteil(e, 5000.0) / anteil(e, 200.0)
        };
        assert!(
            hoch([0.8, 1.0, 0.0]) > 8.0 * hoch([0.8, 0.0, 0.0]),
            "FILTER"
        );
        // Gleichseitig: keine geraden Obertöne (anders als der Fuzz).
        let aus = rechnen(hart, ein.clone(), 1.0, [0.8, 1.0, 0.0]);
        let e = &aus[48_000..];
        assert!(anteil(e, 400.0) < 0.02 * anteil(e, 200.0));
        // Der Ausgang folgt dem Eingang: ein Zehntel hinein, etwa ein Zehntel heraus.
        let laut = rms(&rechnen(hart, sinus(200.0, 0.5, 96_000), 1.0, [0.6, 0.6, 0.0])[96_000..]);
        let leise = rms(&rechnen(hart, sinus(200.0, 0.05, 96_000), 1.0, [0.6, 0.6, 0.0])[96_000..]);
        assert!((leise / laut - 0.1).abs() < 0.02, "{}", leise / laut);
        // Wenig Spiegelfrequenzen bei einem hohen Ton.
        let aus = rechnen(hart, sinus(3000.0, 0.5, 48_000), 1.0, [1.0, 1.0, 0.0]);
        let e = &aus[48_000..];
        for hz in [1000.0, 2000.0, 4000.0, 5000.0, 7000.0] {
            assert!(anteil(e, hz) < 0.01 * anteil(e, 3000.0), "{hz} Hz");
        }
    }

    #[test]
    fn einblenden_nimmt_den_anschlag_weg_und_jeder_schlag_schwillt_neu_an() {
        // Zwei Töne von je 0,5 s mit 0,25 s Pause; ATTACK 0,5 → 0,2 s.
        let ton = sinus(220.0, 0.4, 24_000);
        let mut ein = ton.clone();
        ein.extend(vec![0.0f32; 12_000 * 2]);
        ein.extend(ton);
        let aus = rechnen(schwell, ein.clone(), 1.0, [0.5, 0.5, 0.0]);
        let stueck = |x: &[f32], von: usize, bis: usize| rms(&x[von * 2..bis * 2]);
        for start in [0usize, 36_000] {
            let anfang =
                stueck(&aus, start + 48, start + 960) / stueck(&ein, start + 48, start + 960);
            let ende = stueck(&aus, start + 19_200, start + 24_000)
                / stueck(&ein, start + 19_200, start + 24_000);
            assert!(anfang < 0.15, "Anschlag ab {start}: ×{anfang}");
            assert!(ende > 0.95, "Ende ab {start}: ×{ende}");
        }
        // Ohne Pause: Der zweite Ton setzt lauter und in anderer Höhe direkt an — auch er schwillt neu an.
        let mut linie = sinus(220.0, 0.25, 24_000);
        linie.extend(sinus(330.0, 0.5, 24_000));
        let aus = rechnen(schwell, linie.clone(), 1.0, [0.5, 0.5, 0.0]);
        let mitte = stueck(&aus, 24_000 + 480, 24_000 + 1_440)
            / stueck(&linie, 24_000 + 480, 24_000 + 1_440);
        assert!(mitte < 0.25, "neuer Anschlag ohne Pause: ×{mitte}");
        assert!(stueck(&aus, 43_200, 48_000) > 0.95 * stueck(&linie, 43_200, 48_000));
        // Ein gehaltener tiefer Ton (35 Hz) löst keinen neuen Anschlag aus: nach dem Einblenden bleibt er offen.
        let tief = sinus(35.0, 0.5, 96_000);
        let aus = rechnen(schwell, tief.clone(), 1.0, [0.3, 0.5, 0.0]);
        for von in (24_000..96_000).step_by(4_800) {
            let v = stueck(&aus, von, von + 4_800) / stueck(&tief, von, von + 4_800);
            assert!(v > 0.99, "gehaltener Ton ab {von}: ×{v}");
        }
        // ATTACK kurz: nach 30 ms schon da; lang: nach einer halben Sekunde noch nicht.
        let kurz = rechnen(schwell, ein.clone(), 1.0, [0.0, 0.5, 0.0]);
        assert!(stueck(&kurz, 1_920, 2_880) > 0.9 * stueck(&ein, 1_920, 2_880));
        let lang = rechnen(schwell, ein.clone(), 1.0, [1.0, 0.5, 0.0]);
        assert!(stueck(&lang, 19_200, 24_000) < 0.4 * stueck(&ein, 19_200, 24_000));
    }
}
