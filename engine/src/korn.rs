//! Kornmaschine (Granular): eine feste Zahl Körner mit Hann-Fenster, vorab angelegt — keine Speicheranforderung im
//! Audio-Thread. Eine Quelle für den Punch-in-Effekt GRANULAR auf dem Mix (Lauf 5, `punchin.rs`) und FORMEN · GRANULAR je
//! Stimme (Lauf 13, B35, `stimme.rs`). Woher ein Korn liest (Ringpuffer des Mix, Sample der Stimme), sagt der Aufrufer.

/// Ein Korn: liest ab `start` mit `schritt` Frames je Ausgabe-Frame (1 = Originalhöhe), `laenge` Frames lang.
#[derive(Debug, Clone, Copy, Default)]
pub struct Korn {
    pub start: f64,
    pub schritt: f64,
    pub alter: usize,
    pub laenge: usize,
}

impl Korn {
    /// Klingt das Korn noch?
    pub fn laeuft(&self) -> bool {
        self.alter < self.laenge
    }

    /// Hann-Fenster an der aktuellen Stelle (0 am Rand, 1 in der Mitte).
    pub fn fenster(&self) -> f32 {
        0.5 - 0.5 * (2.0 * std::f32::consts::PI * self.alter as f32 / self.laenge as f32).cos()
    }

    /// Lese-Ort im Quellpuffer an der aktuellen Stelle.
    pub fn ort(&self) -> f64 {
        self.start + self.alter as f64 * self.schritt
    }
}

/// `N` Körner. Ist keiner frei, entsteht kein neues Korn (die Last bleibt fest begrenzt).
#[derive(Debug, Clone, Copy)]
pub struct Koerner<const N: usize> {
    koerner: [Korn; N],
}

impl<const N: usize> Default for Koerner<N> {
    fn default() -> Self {
        Self {
            koerner: [Korn::default(); N],
        }
    }
}

impl<const N: usize> Koerner<N> {
    /// Alle Körner aus (Neuanfang).
    pub fn leeren(&mut self) {
        self.koerner = [Korn::default(); N];
    }

    /// Ein neues Korn in einen freien Platz; `false`, wenn alle klingen.
    pub fn saeen(&mut self, start: f64, schritt: f64, laenge: usize) -> bool {
        match self.koerner.iter_mut().find(|k| !k.laeuft()) {
            Some(k) => {
                *k = Korn {
                    start,
                    schritt,
                    alter: 0,
                    laenge: laenge.max(1),
                };
                true
            }
            None => false,
        }
    }

    /// Ein Stereo-Frame: Summe der klingenden Körner, je Korn `lesen(ort, kanal) × Fenster × pegel`; danach altern sie
    /// um einen Frame.
    pub fn frame(&mut self, pegel: f32, mut lesen: impl FnMut(f64, usize) -> f32) -> [f32; 2] {
        let mut y = [0.0f32; 2];
        for k in self.koerner.iter_mut().filter(|k| k.laeuft()) {
            let fen = k.fenster();
            let ort = k.ort();
            for (kanal, yk) in y.iter_mut().enumerate() {
                *yk += lesen(ort, kanal) * fen * pegel;
            }
            k.alter += 1;
        }
        y
    }

    /// Anzahl klingender Körner.
    pub fn klingend(&self) -> usize {
        self.koerner.iter().filter(|k| k.laeuft()).count()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hoechstens_n_koerner_und_jedes_endet_nach_seiner_laenge() {
        let mut k = Koerner::<2>::default();
        assert!(k.saeen(0.0, 1.0, 4));
        assert!(k.saeen(10.0, 1.0, 2));
        assert!(!k.saeen(20.0, 1.0, 4), "kein Platz frei");
        let mut orte = Vec::new();
        for _ in 0..4 {
            k.frame(1.0, |o, kanal| {
                if kanal == 0 {
                    orte.push(o);
                }
                1.0
            });
        }
        assert_eq!(orte, vec![0.0, 10.0, 1.0, 11.0, 2.0, 3.0]);
        assert_eq!(k.klingend(), 0);
        assert!(k.saeen(20.0, 2.0, 3), "wieder frei");
    }

    #[test]
    fn hann_fenster_beginnt_still_und_ist_in_der_mitte_voll() {
        let mut k = Koerner::<1>::default();
        k.saeen(0.0, 1.0, 4);
        let y: Vec<f32> = (0..4).map(|_| k.frame(1.0, |_, _| 1.0)[0]).collect();
        assert!(y[0].abs() < 1e-6);
        assert!((y[2] - 1.0).abs() < 1e-6);
    }
}
