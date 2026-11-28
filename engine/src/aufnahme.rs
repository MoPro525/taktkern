//! AUFNEHMEN (Lauf 15, B33, Regeln 3–5; Vorbild SP-404 „Sampling mit Threshold“): Der Rekorder bekommt den
//! Mikro-Strom (Mono) in Stücken, wartet auf die Schwelle, nimmt dann höchstens `MAX_S` auf und hält einen kurzen
//! Vorlauf von vor dem Überschreiten, damit der Anschlag nicht fehlt. Alle Puffer werden in `neu` angelegt —
//! `zufuehren` fordert keinen Speicher an (geprüft mit `assert_no_alloc` in `tests/echtzeit.rs`). Gerät und Audio-Sitzung kennt er nicht;
//! die liegen in der App (`mikro.rs`).

use crate::samples::MAX_S;

/// Vorlauf vor dem ersten Wert über der Schwelle (s).
pub const VORLAUF_S: f64 = 0.020;
/// Bereich und Grundstellung der Schwelle (dBFS, Regler 1).
pub const SCHWELLE_MIN_DB: f32 = -60.0;
pub const SCHWELLE_MAX_DB: f32 = -6.0;
pub const SCHWELLE_GRUND_DB: f32 = -40.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    /// Wartet auf die Schwelle.
    Bereit,
    Laeuft,
    /// Beendet (von Hand oder nach `MAX_S`).
    Fertig,
}

pub struct Rekorder {
    rate: u32,
    schwelle: f32,
    vorlauf: Vec<f32>,
    vor_pos: usize,
    vor_voll: bool,
    daten: Vec<f32>,
    max: usize,
    phase: Phase,
    spitze: f32,
}

/// dBFS → linear.
fn linear(db: f32) -> f32 {
    10f32.powf(db / 20.0)
}

impl Rekorder {
    /// Legt alle Puffer an: Vorlauf und `MAX_S` Mono bei `rate`.
    pub fn neu(rate: u32, schwelle_db: f32) -> Self {
        let max = (MAX_S * rate as f64) as usize;
        let vor = ((VORLAUF_S * rate as f64) as usize).max(1);
        Self {
            rate,
            schwelle: linear(schwelle_db.clamp(SCHWELLE_MIN_DB, SCHWELLE_MAX_DB)),
            vorlauf: vec![0.0; vor],
            vor_pos: 0,
            vor_voll: false,
            daten: Vec::with_capacity(max + vor),
            max,
            phase: Phase::Bereit,
            spitze: 0.0,
        }
    }

    pub fn schwelle_setzen(&mut self, db: f32) {
        self.schwelle = linear(db.clamp(SCHWELLE_MIN_DB, SCHWELLE_MAX_DB));
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    /// Aufgenommene Sekunden (ohne Vorlauf).
    pub fn sekunden(&self) -> f64 {
        let vor = if self.phase == Phase::Bereit {
            0
        } else {
            self.daten.len().min(self.vorlauf_laenge())
        };
        (self.daten.len() - vor) as f64 / self.rate.max(1) as f64
    }

    fn vorlauf_laenge(&self) -> usize {
        if self.vor_voll {
            self.vorlauf.len()
        } else {
            self.vor_pos
        }
    }

    /// Spitze seit der letzten Abfrage (linear) — die Pegelanzeige, auch in BEREIT.
    pub fn spitze_abholen(&mut self) -> f32 {
        std::mem::take(&mut self.spitze)
    }

    /// Ein Stück Mikro-Strom (Mono). Ohne Speicheranforderung.
    pub fn zufuehren(&mut self, mono: &[f32]) {
        for &x in mono {
            let a = x.abs();
            if a > self.spitze {
                self.spitze = a;
            }
            match self.phase {
                Phase::Bereit => {
                    if a >= self.schwelle {
                        // Vorlauf in der richtigen Reihenfolge übernehmen, dann den Wert selbst.
                        let n = self.vorlauf.len();
                        if self.vor_voll {
                            for k in 0..n {
                                self.daten.push(self.vorlauf[(self.vor_pos + k) % n]);
                            }
                        } else {
                            for k in 0..self.vor_pos {
                                self.daten.push(self.vorlauf[k]);
                            }
                        }
                        self.daten.push(x);
                        self.phase = Phase::Laeuft;
                    } else {
                        self.vorlauf[self.vor_pos] = x;
                        self.vor_pos = (self.vor_pos + 1) % self.vorlauf.len();
                        if self.vor_pos == 0 {
                            self.vor_voll = true;
                        }
                    }
                }
                Phase::Laeuft => {
                    if self.daten.len() - self.vorlauf_laenge().min(self.daten.len()) >= self.max {
                        self.phase = Phase::Fertig;
                        return;
                    }
                    self.daten.push(x);
                }
                Phase::Fertig => return,
            }
        }
        if self.phase == Phase::Laeuft
            && self.daten.len() - self.vorlauf_laenge().min(self.daten.len()) >= self.max
        {
            self.phase = Phase::Fertig;
        }
    }

    /// AUFNEHMEN oder SET (Regel 4): beendet; ohne Überschreiten der Schwelle bleibt nichts.
    pub fn beenden(&mut self) {
        self.phase = Phase::Fertig;
    }

    /// Das Aufgenommene als Stereo (beide Kanäle gleich) und die Abtastrate; leer, wenn die Schwelle nie kam.
    pub fn ergebnis(self) -> (u32, Vec<f32>) {
        let mut st = Vec::with_capacity(self.daten.len() * 2);
        for x in &self.daten {
            st.extend_from_slice(&[*x, *x]);
        }
        (self.rate, st)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 48_000;

    fn ton(n: usize, pegel: f32) -> Vec<f32> {
        (0..n)
            .map(|i| pegel * (std::f32::consts::TAU * 440.0 * i as f32 / RATE as f32).sin())
            .collect()
    }

    #[test]
    fn startet_erst_ueber_der_schwelle_mit_vorlauf() {
        let mut r = Rekorder::neu(RATE, -40.0);
        // 1 s Rauschen bei −50 dBFS: bleibt BEREIT, Pegel kommt trotzdem an.
        r.zufuehren(&vec![0.003; RATE as usize]);
        assert_eq!(r.phase(), Phase::Bereit);
        assert!((r.spitze_abholen() - 0.003).abs() < 1e-6);
        assert_eq!(r.spitze_abholen(), 0.0);
        // Ton bei −20 dBFS: läuft; die ersten Werte sind der Vorlauf (−50 dBFS) und dann der Ton.
        r.zufuehren(&ton(4_800, 0.1));
        assert_eq!(r.phase(), Phase::Laeuft);
        r.beenden();
        let (rate, d) = r.ergebnis();
        assert_eq!(rate, RATE);
        let vor = (VORLAUF_S * RATE as f64) as usize;
        let frames = d.len() / 2;
        // Der Ton beginnt mit 0 (sin 0 < Schwelle) — erstes Überschreiten nach wenigen Werten.
        assert!((vor + 4_700..=vor + 4_800).contains(&frames), "{frames}");
        // Vorlauf = das Rauschen davor (die letzten Werte sind schon der leise Beginn des Tons unter der Schwelle).
        assert!(
            d[..(vor - 10) * 2]
                .iter()
                .all(|&x| (x - 0.003).abs() < 1e-6)
        );
        assert!(d.chunks(2).all(|f| f[0] == f[1]));
    }

    #[test]
    fn endet_nach_30_s_von_selbst_und_ohne_schwelle_bleibt_nichts() {
        let mut r = Rekorder::neu(RATE, -40.0);
        let block = ton(RATE as usize, 0.5);
        for _ in 0..31 {
            r.zufuehren(&block);
        }
        assert_eq!(r.phase(), Phase::Fertig);
        assert!((r.sekunden() - 30.0).abs() < 1e-3, "{}", r.sekunden());
        let (_, d) = r.ergebnis();
        let vor = (VORLAUF_S * RATE as f64) as usize;
        assert!(d.len() / 2 <= 30 * RATE as usize + vor);
        let mut leer = Rekorder::neu(RATE, -6.0);
        leer.zufuehren(&ton(RATE as usize, 0.1));
        leer.beenden();
        assert_eq!(leer.phase(), Phase::Fertig);
        assert!(leer.ergebnis().1.is_empty());
    }

    #[test]
    fn schwelle_bleibt_im_bereich() {
        let mut r = Rekorder::neu(RATE, -100.0);
        r.zufuehren(&[0.0005]); // −66 dBFS < −60 (untere Grenze)
        assert_eq!(r.phase(), Phase::Bereit);
        r.schwelle_setzen(0.0);
        r.zufuehren(&[0.4]); // −8 dBFS < −6 (obere Grenze)
        assert_eq!(r.phase(), Phase::Bereit);
        r.zufuehren(&[0.6]);
        assert_eq!(r.phase(), Phase::Laeuft);
    }
}
