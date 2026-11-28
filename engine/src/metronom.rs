//! Metronom (Lauf 7, T8): klickt nur beim Aufnehmen und im Vorzähler (Willi). Klang aus SETUP → METRO-KLANG
//! (KLICK, HOLZ, BEEP), Lautstärke = Regler METRONOM. Die Schläge setzt der Sequencer sample-genau auf die Viertel
//! (Zählzeit 1 betont); hier wird nur der Ton gerechnet — synthetisch, ohne Speicheranforderung.

use std::f32::consts::TAU;

/// Klangart des Metronoms (Reihenfolge wie in SETUP: KLICK, HOLZ, BEEP).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Art {
    #[default]
    Klick,
    Holz,
    Beep,
}

impl Art {
    pub fn aus_zahl(n: u8) -> Self {
        match n {
            1 => Art::Holz,
            2 => Art::Beep,
            _ => Art::Klick,
        }
    }
}

#[derive(Debug, Clone)]
pub struct Metronom {
    rate: f32,
    pub art: Art,
    /// Lautstärke 0–1 (Regler METRONOM, quadratisch wie die Spur-Lautstärke).
    pub pegel: f32,
    /// Laufender Schlag: Phase, Frequenz, Hüllkurve (1 → 0), Abfall je Frame, Anschlag-Rampe, Rauschzustand.
    phase: f32,
    hz: f32,
    huelle: f32,
    abfall: f32,
    anstieg: f32,
    zufall: u32,
    tief: f32,
    staerke: f32,
}

impl Metronom {
    pub fn neu(rate: u32) -> Self {
        Self {
            rate: rate as f32,
            art: Art::Klick,
            pegel: 0.36,
            phase: 0.0,
            hz: 0.0,
            huelle: 0.0,
            abfall: 0.0,
            anstieg: 1.0,
            zufall: 0x9e37_79b9,
            tief: 0.0,
            staerke: 0.0,
        }
    }

    /// Ein Schlag; `betont` = Zählzeit 1 (höher und lauter).
    pub fn schlag(&mut self, betont: bool) {
        let (hz, dauer_s) = match self.art {
            Art::Klick => (if betont { 3_200.0 } else { 2_400.0 }, 0.012),
            Art::Holz => (if betont { 2_000.0 } else { 1_500.0 }, 0.045),
            Art::Beep => (if betont { 1_500.0 } else { 1_000.0 }, 0.060),
        };
        self.hz = hz;
        self.phase = 0.0;
        self.huelle = 1.0;
        // Exponentiell auf −60 dB über die Dauer.
        self.abfall = (-6.907_755 / (dauer_s * self.rate)).exp();
        self.anstieg = 0.0;
        self.staerke = if betont { 1.0 } else { 0.7 };
    }

    /// Addiert den laufenden Schlag in `out` (Stereo, verschachtelt), mal `master`.
    pub fn rechnen(&mut self, out: &mut [f32], master: f32) {
        if self.huelle < 1e-4 {
            self.huelle = 0.0;
            return;
        }
        let g = self.pegel * self.staerke * master;
        let schritt = TAU * self.hz / self.rate;
        // 1 ms Anstieg gegen Knacken am Schlaganfang.
        let rampe = 1.0 / (0.001 * self.rate);
        for frame in out.as_chunks_mut::<2>().0 {
            if self.huelle < 1e-4 {
                self.huelle = 0.0;
                break;
            }
            let ton = match self.art {
                Art::Klick => {
                    // Rauschen, hochgepasst (Differenz), dazu ein heller Sinus: trockener Klick.
                    self.zufall ^= self.zufall << 13;
                    self.zufall ^= self.zufall >> 17;
                    self.zufall ^= self.zufall << 5;
                    let r = (self.zufall >> 8) as f32 / (1u32 << 23) as f32 - 1.0;
                    let hp = r - self.tief;
                    self.tief = r;
                    0.5 * hp + 0.5 * self.phase.sin()
                }
                Art::Holz => self.phase.sin() * 0.8 + (self.phase * 2.76).sin() * 0.2,
                Art::Beep => self.phase.sin(),
            };
            self.anstieg = (self.anstieg + rampe).min(1.0);
            let x = ton * self.huelle * self.anstieg * g;
            frame[0] += x;
            frame[1] += x;
            self.phase = (self.phase + schritt) % (TAU * 100.0);
            self.huelle *= self.abfall;
        }
    }

    pub fn leeren(&mut self) {
        self.huelle = 0.0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spitze(d: &[f32]) -> f32 {
        d.iter().fold(0.0f32, |a, &b| a.max(b.abs()))
    }

    #[test]
    fn jede_art_klingt_kurz_betont_lauter_und_endet_still() {
        for art in [Art::Klick, Art::Holz, Art::Beep] {
            let mut m = Metronom::neu(48_000);
            m.art = art;
            m.pegel = 1.0;
            let mut a = vec![0.0f32; 9_600];
            m.schlag(true);
            m.rechnen(&mut a, 1.0);
            let mut b = vec![0.0f32; 9_600];
            m.schlag(false);
            m.rechnen(&mut b, 1.0);
            assert!(
                spitze(&a) > 0.3 && spitze(&a) <= 1.0,
                "{art:?} betont {}",
                spitze(&a)
            );
            assert!(spitze(&b) < spitze(&a), "{art:?} unbetont leiser");
            // Nach 100 ms still.
            let mut c = vec![0.0f32; 9_600];
            m.rechnen(&mut c, 1.0);
            assert!(c.iter().all(|&x| x == 0.0), "{art:?} endet");
            // Anschlag ohne Knack: erster Frame klein.
            assert!(a[0].abs() < 0.05, "{art:?} weicher Anfang {}", a[0]);
        }
    }

    #[test]
    fn pegel_und_master_null_still() {
        let mut m = Metronom::neu(48_000);
        m.pegel = 0.0;
        m.schlag(true);
        let mut a = vec![0.0f32; 2_000];
        m.rechnen(&mut a, 1.0);
        assert!(a.iter().all(|&x| x == 0.0));
        m.pegel = 1.0;
        m.schlag(true);
        m.rechnen(&mut a, 0.0);
        assert!(a.iter().all(|&x| x == 0.0));
    }
}
