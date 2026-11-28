//! Lauf 17 (B46) — Stimm-Effekte der Vocals-Spur: KORRIGIEREN (Regeln 1–3, K1, K2), HARMONIE (5, 6, H1–H3), VOCODER
//! (7–10). K1/K2 und H1–H3: Fixes nach Build 30 (B68).
//!
//! Sie rechnen in der Stimme, die den Take spielt (`Stimme::rendern_mit`), nicht im Bus der Spur: Die Stimme hat den
//! ganzen Take im Speicher und liest ihn an ihrer Lesestelle voraus. Eine Tonhöhenverschiebung braucht Signal bis gut eine
//! Periode nach „jetzt“, ein Bus-Effekt müsste dafür verzögern — so bleibt jede Silbe auf ihrem Sample (Regel 12).
//!
//! Tonhöhe verschieben: TD-PSOLA. Körner von zwei Perioden (Hann-Fenster), aus dem Take im Abstand der Periode
//! ausgeschnitten und im Abstand der neuen Periode wieder gesetzt. Jedes Korn trägt die Hüllkurve des Spektrums (die
//! Formanten) unverändert, nur die Grundfrequenz ändert sich — die Stimme klingt nicht nach Micky Maus (Vorbild:
//! Harmonizer mit Formanterhalt, TC-Helicon/Boss). Die Tonhöhe selbst kommt aus der `Tonspur` des Takes (beim Laden
//! gemessen); im Audio-Thread wird nur nachgeschlagen. Kein Speicher wird angefordert: alle Zustände haben feste Größe.

use crate::bibliothek::Zone;
use crate::stimme::hermite;
use crate::tonhoehe::{Lage, Tonspur};

/// Einstellungen der Stimm-Effekte einer Spur (Befehl `Stimme`, aus der Oberfläche).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct StimmWerte {
    /// KORRIGIEREN · TEMPO 0–1: 0 = langsam (natürlich), 1 = harter Sprung.
    pub tempo: f32,
    /// HARMONIE · INTERVALL: 0 TERZ, 1 QUINTE, 2 TERZ + QUINTE, 3 OKTAVE TIEFER.
    pub intervall: u8,
    /// HARMONIE · TÖNE VON (H3): Spur, deren gerade klingender Akkord die zweite Stimme bestimmt (`None` = TONART).
    pub harm_von: Option<usize>,
    /// VOCODER: Spur, deren Töne er singt (`None` = keine), KLANG 0–1 (dunkel … hell), MISCHUNG 0–1 (Originalstimme).
    pub von: Option<usize>,
    pub klang: f32,
    pub mischung: f32,
    /// TONART als Tonklassen (Bit 0 = C): die Tonleiter (KORRIGIEREN) und ihre siebenstufige Leiter (HARMONIE; bei PENTA
    /// die Moll-Leiter, wie die Akkorde).
    pub skala: u16,
    pub skala7: u16,
}

/// C-Dur (C D E F G A H).
const C_DUR: u16 = 0b1010_1011_0101;

impl Default for StimmWerte {
    fn default() -> Self {
        Self {
            tempo: 0.9,
            intervall: 0,
            harm_von: None,
            von: None,
            klang: 0.5,
            mischung: 0.2,
            skala: C_DUR,
            skala7: C_DUR,
        }
    }
}

/// So viel gilt für einen Abschnitt (zwischen zwei Terminen) einer Spur: Mengen der drei Effekte aus der Kette (0 = aus)
/// und die vorab gerechneten Schritte der Glättungen.
#[derive(Debug, Clone, Copy, Default)]
pub struct StimmLage {
    pub korr: f32,
    pub harm: f32,
    pub voc: f32,
    pub werte: StimmWerte,
    /// An/aus blendet linear in `UEBERBLENDE_S` (Schritt je Frame).
    an_schritt: f32,
    /// Mengen folgen dem Regler in ~10 ms (Faktor je Frame).
    menge_glatt: f32,
    /// KORRIGIEREN zieht mit diesem Faktor je Frame auf den Zielton (1 = sofort).
    korr_alpha: f32,
    /// VOCODER: Bandpässe, Neigung je Band (KLANG), Hüllkurven- und Tor-Schritte, Vorauslesen (s → Frames der Ausgabe).
    voc_koef: VocoderKoef,
}

/// Was eine Take-Stimme je Abschnitt bekommt: die Lage ihrer Spur, die Töne der Spur, deren Töne der VOCODER singt (TÖNE
/// VON), die der Spur, deren Akkord die HARMONIE nimmt (H3), und den absoluten Frame am Anfang des Abschnitts (nur für
/// Abstände zu den Anschlägen — Export = Echtzeit).
#[derive(Debug, Clone, Copy)]
pub struct StimmEingang<'a> {
    pub lage: &'a StimmLage,
    pub traeger: Option<&'a Traeger>,
    pub harm_traeger: Option<&'a Traeger>,
    pub frame: u64,
}

/// So viele Töne merkt sich der Motor je Spur für den VOCODER (ein Akkord-Step hat höchstens acht).
pub const TRAEGER_TOENE: usize = 8;

/// Ein Ton einer Spur: klingt von Frame `an` bis vor `aus` (`u64::MAX` = bis zum Loslassen).
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Traegerton {
    pub ton: u8,
    pub an: u64,
    pub aus: u64,
}

/// Die Töne, die eine Spur gerade spielt (Sequencer, Arp, Pads) — auch stumm geschaltet (Regel 10). Feste Plätze.
#[derive(Debug, Clone, Copy, Default)]
pub struct Traeger {
    pub toene: [Traegerton; TRAEGER_TOENE],
}

impl Traeger {
    /// Ein Anschlag ab `jetzt`, `dauer` Frames (`None` = bis zum Loslassen). `allein` (einstimmige Spur, Grundton eines
    /// Steps): die vorigen Töne enden jetzt. Ein freier Platz, sonst der älteste.
    pub fn anschlag(&mut self, ton: u8, jetzt: u64, dauer: Option<u64>, allein: bool) {
        if allein {
            self.alle_aus(jetzt);
        }
        let i = self
            .toene
            .iter()
            .position(|t| t.aus <= jetzt)
            .unwrap_or_else(|| {
                (0..TRAEGER_TOENE)
                    .min_by_key(|&i| self.toene[i].an)
                    .unwrap_or(0)
            });
        self.toene[i] = Traegerton {
            ton,
            an: jetzt,
            aus: dauer.map_or(u64::MAX, |d| jetzt.saturating_add(d.max(1))),
        };
    }

    pub fn loslassen(&mut self, ton: u8, jetzt: u64) {
        for t in self
            .toene
            .iter_mut()
            .filter(|t| t.ton == ton && t.aus > jetzt)
        {
            t.aus = jetzt;
        }
    }

    pub fn alle_aus(&mut self, jetzt: u64) {
        for t in self.toene.iter_mut() {
            t.aus = t.aus.min(jetzt);
        }
    }

    fn klingt(&self, ton: u8, f: u64) -> bool {
        self.toene
            .iter()
            .any(|t| t.ton == ton && t.an <= f && f < t.aus)
    }

    /// Tonklassen (Bit 0 = C) der Töne, die bei Frame `f` klingen — der Akkord der Spur (H3); 0 = sie spielt nichts.
    pub fn akkord(&self, f: u64) -> u16 {
        self.toene
            .iter()
            .filter(|t| t.an <= f && f < t.aus)
            .fold(0, |m, t| m | 1 << (t.ton % 12))
    }
}

/// VOCODER (Regeln 7–10, Vorbild microKORG): Kanal-Vocoder mit 16 Bändern zwischen 150 Hz und 7 kHz (Güte 4); die
/// Hüllkurve jedes Bands der Stimme (1 ms an, 20 ms ab) formt dasselbe Band eines Sägezahn-Trägers, der jeden Ton der
/// gewählten Spur spielt (Akkorde: alle Töne), dazu leises Rauschen für Zischlaute. Die Stimme wird 2 ms vorausgelesen —
/// so viel brauchen Bandpass und Hüllkurve, bis eine Silbe im Ausgang ankommt (Regel 12).
pub const BAENDER: usize = 16;
const VOC_TIEF_HZ: f32 = 150.0;
const VOC_HOCH_HZ: f32 = 7000.0;
const VOC_GUETE: f32 = 4.0;
pub const VOC_VORAUS_S: f32 = 0.002;
/// KLANG: Neigung über die Bänder, ganz hell bzw. ganz dunkel ±9 dB an den Rändern.
const VOC_NEIGUNG_DB: f32 = 9.0;
/// Pegel des Vocoders, gemessen (Protokoll T4): ein gehaltener Vokal mit einem Ton im Träger so laut wie die Stimme.
const VOC_PEGEL: f32 = 2.5;
/// Rauschen im Träger (Zischlaute), bezogen auf einen Sägezahn.
const VOC_RAUSCHEN: f32 = 0.15;

/// Koeffizienten eines Bandpasses (RBJ, Spitze 0 dB): b0, b2 = −b0, a1, a2.
#[derive(Debug, Clone, Copy, Default)]
struct Band {
    b0: f32,
    a1: f32,
    a2: f32,
}

#[derive(Debug, Clone, Copy, Default)]
struct VocoderKoef {
    band: [Band; BAENDER],
    neigung: [f32; BAENDER],
    zu: f32,
    los: f32,
    tor_ein: f32,
    tor_aus: f32,
    voraus: f32,
    rate: f32,
}

impl VocoderKoef {
    fn neu(klang: f32, r: f32) -> Self {
        let mut k = Self::default();
        for (b, (band, neigung)) in k.band.iter_mut().zip(k.neigung.iter_mut()).enumerate() {
            let x = b as f32 / (BAENDER - 1) as f32;
            let hz = VOC_TIEF_HZ * (VOC_HOCH_HZ / VOC_TIEF_HZ).powf(x);
            let w = std::f32::consts::TAU * hz.min(r * 0.45) / r;
            let (sw, cw) = w.sin_cos();
            let alpha = sw / (2.0 * VOC_GUETE);
            let a0 = 1.0 + alpha;
            *band = Band {
                b0: alpha / a0,
                a1: -2.0 * cw / a0,
                a2: (1.0 - alpha) / a0,
            };
            *neigung = 10f32.powf(
                (klang.clamp(0.0, 1.0) * 2.0 - 1.0) * (x * 2.0 - 1.0) * VOC_NEIGUNG_DB / 20.0,
            );
        }
        k.zu = 1.0 - (-1.0 / (0.001 * r)).exp();
        k.los = 1.0 - (-1.0 / (0.020 * r)).exp();
        k.tor_ein = 1.0 / (0.003 * r);
        k.tor_aus = 1.0 / (0.030 * r);
        k.voraus = VOC_VORAUS_S * r;
        k.rate = r;
        k
    }
}

/// Ein Sägezahn des Trägers: Ton, Phase, Schritt je Frame, Tor (0–1, 3 ms an, 30 ms aus) und ob sein Ton gerade klingt.
#[derive(Debug, Clone, Copy, Default)]
struct Oszillator {
    ton: u8,
    phase: f32,
    schritt: f32,
    tor: f32,
    an: bool,
}

/// Zustand des Vocoders einer Stimme: Bandpässe von Stimme und Träger ([x1, x2, y1, y2]), Hüllkurven, Träger, Rauschen.
#[derive(Debug, Default)]
struct Vocoder {
    stimme: [[f32; 4]; BAENDER],
    traeger: [[f32; 4]; BAENDER],
    huelle: [f32; BAENDER],
    osz: [Oszillator; TRAEGER_TOENE],
    zufall: u32,
    laeuft: bool,
}

#[inline]
fn bandpass(k: &Band, z: &mut [f32; 4], x: f32) -> f32 {
    let mut y = k.b0 * (x - z[1]) - k.a1 * z[2] - k.a2 * z[3];
    // Ausklingende Zustände auf 0 (sonst subnormale Zahlen für immer, wie `effekte::Biquad`).
    if y.abs() < 1e-20 {
        y = 0.0;
    }
    *z = [x, z[0], y, z[2]];
    y
}

/// PolyBLEP: glättet den Sprung des Sägezahns (gegen Spiegelfrequenzen).
#[inline]
fn poly_blep(t: f32, dt: f32) -> f32 {
    if t < dt {
        let t = t / dt;
        t + t - t * t - 1.0
    } else if t > 1.0 - dt {
        let t = (t - 1.0) / dt;
        t * t + t + t + 1.0
    } else {
        0.0
    }
}

impl Vocoder {
    /// Ein Frame: `stimme` = Stimme (vorausgelesen), `traeger` = Töne der gewählten Spur, `f` = absoluter Frame.
    fn frame(&mut self, k: &VocoderKoef, stimme: f32, traeger: Option<&Traeger>, f: u64) -> f32 {
        if !self.laeuft {
            self.zufall = 0x9e37_79b9;
            self.laeuft = true;
        }
        // Töne der Spur abgleichen: was nicht mehr klingt, blendet aus; ein neuer Ton bekommt einen freien Sägezahn
        // (ein Ton, der gerade ausblendet, wird wieder aufgenommen — kein neuer Anfang, kein Knacken).
        for o in self.osz.iter_mut() {
            if o.an || o.tor > 0.0 {
                o.an = traeger.is_some_and(|t| t.klingt(o.ton, f));
            }
        }
        if let Some(t) = traeger {
            for tt in t.toene.iter().filter(|x| x.an <= f && f < x.aus) {
                if self.osz.iter().any(|o| o.an && o.ton == tt.ton) {
                    continue;
                }
                if let Some(o) = self.osz.iter_mut().find(|o| !o.an && o.tor == 0.0) {
                    *o = Oszillator {
                        ton: tt.ton,
                        phase: 0.0,
                        schritt: crate::tonhoehe::hz(tt.ton as f32) / k.rate,
                        tor: 0.0,
                        an: true,
                    };
                }
            }
        }
        let (mut c, mut tor) = (0.0f32, 0.0f32);
        for o in self.osz.iter_mut() {
            o.tor = if o.an {
                (o.tor + k.tor_ein).min(1.0)
            } else {
                (o.tor - k.tor_aus).max(0.0)
            };
            if o.tor == 0.0 {
                continue;
            }
            c += (2.0 * o.phase - 1.0 - poly_blep(o.phase, o.schritt)) * o.tor;
            o.phase += o.schritt;
            if o.phase >= 1.0 {
                o.phase -= 1.0;
            }
            tor = tor.max(o.tor);
        }
        let mut x = self.zufall;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.zufall = x;
        c += (x as f32 / u32::MAX as f32 * 2.0 - 1.0) * VOC_RAUSCHEN * tor;
        let mut y = 0.0;
        for b in 0..BAENDER {
            let m = bandpass(&k.band[b], &mut self.stimme[b], stimme).abs();
            let h = &mut self.huelle[b];
            *h += (m - *h) * if m > *h { k.zu } else { k.los };
            if *h < 1e-20 {
                *h = 0.0;
            }
            y += bandpass(&k.band[b], &mut self.traeger[b], c) * *h * k.neigung[b];
        }
        y * VOC_PEGEL
    }
}

/// An/aus jedes Stimm-Effekts blendet so lange über (Regel 11: ohne Knacken, aus = sofort das Original).
pub const UEBERBLENDE_S: f32 = 0.010;
/// KORRIGIEREN · TEMPO 0 % braucht so lange (Zeitkonstante) bis zum Zielton; 100 % = sofort (Vorbild Auto-Tune „Retune
/// Speed“ 0–400 ms). Dazwischen quadratisch: 50 % = 100 ms.
pub const KORR_LANGSAM_S: f32 = 0.4;
/// Hysterese des Zieltons: ein anderer Ton der Tonleiter wird erst Ziel, wenn er um so viel näher liegt (Halbtöne) — ein
/// Ton genau zwischen zwei Tönen springt nicht hin und her. Wählt der Zielton aus dem Ton selbst statt aus dem ruhigen
/// Verlauf (K2, TEMPO schnell), wächst sie um bis zu `ZIEL_HYSTERESE_SCHNELL`: ein Vibrato von ±25 Cent genau zwischen zwei
/// Tönen kippt dann nicht mit jedem Schwung, ein neuer Ton (≥ 1 Halbton weiter) wird trotzdem sofort Ziel.
pub const ZIEL_HYSTERESE: f32 = 0.15;
pub const ZIEL_HYSTERESE_SCHNELL: f32 = 0.35;
/// Unter dieser Abweichung vom Verhältnis 1 (≈ 0,5 Cent) setzt PSOLA die Körner genau an ihre Stelle: unverändert.
const UNVERAENDERT: f64 = 3e-4;

impl StimmLage {
    pub fn neu(werte: StimmWerte, (korr, harm, voc): (f32, f32, f32), ausrate: u32) -> Self {
        let r = ausrate.max(1) as f32;
        let tau = KORR_LANGSAM_S * (1.0 - werte.tempo.clamp(0.0, 1.0)).powi(2);
        Self {
            korr,
            harm,
            voc,
            werte,
            an_schritt: 1.0 / (UEBERBLENDE_S * r),
            menge_glatt: 1.0 - (-1.0 / (0.010 * r)).exp(),
            korr_alpha: if tau * r < 1.0 {
                1.0
            } else {
                1.0 - (-1.0 / (tau * r)).exp()
            },
            voc_koef: VocoderKoef::neu(werte.klang, r),
        }
    }
}

/// Nächster Ton der Tonleiter `maske` zu `ton` (MIDI mit Bruchteil); bei Gleichstand der tiefere. Ohne Tonleiter `ton`.
pub fn naechster_ton(ton: f32, maske: u16) -> f32 {
    if maske & 0xFFF == 0 {
        return ton;
    }
    let mitte = ton.round() as i32;
    let mut best = (f32::MAX, ton);
    for k in -6..=6 {
        let n = mitte + k;
        if maske & (1 << n.rem_euclid(12)) == 0 {
            continue;
        }
        let d = (n as f32 - ton).abs();
        if d < best.0 - 1e-6 || ((d - best.0).abs() <= 1e-6 && (n as f32) < best.1) {
            best = (d, n as f32);
        }
    }
    best.1
}

/// Mono-Wert des Takes an einer beliebigen Stelle (Vier-Punkt-Hermite wie der Klangweg).
#[inline]
fn mono(z: &Zone, pos: f64) -> f32 {
    (hermite(z, pos, 0, None) + hermite(z, pos, 1, None)) * 0.5
}

/// Ein Korn: gesetzt um `s`, ausgeschnitten um `a` (beide Frames der Zone); Fensterhälften links und rechts (Frames).
/// Die rechte Hälfte reicht bis zur Mitte des nächsten Korns, dessen linke Hälfte genau dort beginnt: zwei
/// Kosinus-Hälften ergänzen sich zu 1 — unverschoben ergibt die Summe das Original, auch wenn sich die Periode ändert.
/// Liegt das nächste Korn weiter als eine Periode weg (tiefer), endet die Hälfte nach einer Periode (dazwischen Pause, wie
/// zwischen zwei Stimmlippen-Schlägen).
#[derive(Debug, Clone, Copy, Default)]
struct Korn {
    s: f64,
    a: f64,
    links: f64,
    rechts: f64,
}

/// Höchstens so viele Körner überlappen (zwei Perioden lang im Abstand Periode/Verhältnis: bis +12 Halbtöne 4).
const KOERNER: usize = 8;

/// TD-PSOLA an der Lesestelle der Stimme.
#[derive(Debug, Default)]
struct Psola {
    koerner: [Korn; KOERNER],
    n: usize,
    /// Mitte des nächsten Korns (Frames der Zone), Abstand zum vorigen, und die letzte Marke der Analyse-Kette (im
    /// Abstand der Periode).
    naechste: f64,
    abstand: f64,
    kette: f64,
    laeuft: bool,
}

impl Psola {
    /// Wert an der Lesestelle `p`; `halbtoene` gibt zur Lage an der Mitte eines Korns an, um wie viel es verschoben wird
    /// (neue / alte Frequenz = 2^(halbtoene/12)). Ein Korn wird eine Periode vor seiner Mitte gesetzt — die Verschiebung
    /// gilt für seine Mitte, sonst hinkte sie einer gleitenden Stimme (gesprochene Silben: 30 Halbtöne/s) um eine Periode
    /// hinterher.
    fn frame(&mut self, z: &Zone, ts: &Tonspur, p: f64, halbtoene: impl Fn(&Lage) -> f32) -> f32 {
        if !self.laeuft {
            // Das erste Korn liegt eine Periode vor der Stelle (bei `p` wirkt es nicht), das zweite genau auf ihr.
            self.abstand = ts.bei(p).periode;
            self.naechste = p - self.abstand;
            self.kette = self.naechste;
            self.n = 0;
            self.laeuft = true;
        }
        // Körner setzen, deren Anfang erreicht ist.
        loop {
            let mitte = ts.bei(self.naechste);
            let per = mitte.periode.max(8.0);
            if self.naechste - per > p || self.n >= KOERNER {
                break;
            }
            let verhaeltnis = 2f64.powf(halbtoene(&mitte) as f64 / 12.0);
            if (verhaeltnis - 1.0).abs() < UNVERAENDERT {
                // Unverändert: ausschneiden, wo gesetzt wird (die Summe der Fenster ergibt das Original).
                self.kette = self.naechste;
            } else {
                // Die Marke der Analyse-Kette, die der neuen Mitte am nächsten liegt (Körner wiederholen sich beim Höher-,
                // entfallen beim Tieferlegen); liegt die Kette zu weit weg, beginnt sie neu.
                loop {
                    let weiter = self.kette + ts.bei(self.kette).periode.max(8.0);
                    if (weiter - self.naechste).abs() < (self.kette - self.naechste).abs() {
                        self.kette = weiter;
                    } else {
                        break;
                    }
                }
                if (self.kette - self.naechste).abs() > 2.0 * per {
                    self.kette = self.naechste;
                }
            }
            let weiter = per / verhaeltnis.max(0.25);
            self.koerner[self.n] = Korn {
                s: self.naechste,
                a: self.kette,
                links: self.abstand.min(per),
                rechts: weiter.min(per),
            };
            self.n += 1;
            self.abstand = weiter;
            self.naechste += weiter;
        }
        // Summe der Körner an `p`; vorbei sind sie, wenn `p` hinter ihrem Ende liegt.
        let mut y = 0.0f32;
        let mut k = 0;
        while k < self.n {
            let c = self.koerner[k];
            let u = p - c.s;
            if u >= c.rechts {
                self.koerner[k] = self.koerner[self.n - 1];
                self.n -= 1;
                continue;
            }
            if u > -c.links {
                let h = if u < 0.0 { c.links } else { c.rechts };
                // Hann-Hälfte als cos² in f32 (halb so teuer wie f64; die Hälften ergänzen sich weiter auf 1e-7 genau).
                let w = (std::f32::consts::FRAC_PI_2 * (u / h) as f32).cos();
                y += mono(z, c.a + u) * w * w;
            }
            k += 1;
        }
        y
    }
}

/// Zustand der Stimm-Effekte einer Stimme (vorab angelegt; beginnt bei jedem Anschlag leer, FEHLER 109).
#[derive(Debug, Default)]
pub struct StimmZustand {
    korr_an: f32,
    korr_menge: f32,
    /// Zielton von KORRIGIEREN (`None` = noch keiner) und die geglättete Verschiebung dorthin (Halbtöne).
    ziel: Option<f32>,
    verschiebung: f32,
    lead: Psola,
    harm_an: f32,
    harm_menge: f32,
    /// HARMONIE, je Sänger (H1): Ton der Leiter, auf dem gesungen wird (mit Hysterese), und der geglättete Zielton je
    /// zweiter Stimme (Halbtöne, absolut).
    harm_grund: [Option<f32>; SAENGER],
    harm_ziel: [[Option<f32>; 2]; SAENGER],
    harm: [[Psola; 2]; SAENGER],
    voc_an: f32,
    voc_menge: f32,
    voc: Vocoder,
    /// Gerade angeschlagen: Im ersten Frame gelten An und Menge sofort (Gegenprüfung V1 — sonst blendete jeder Durchlauf,
    /// Take- und Teilwechsel den Effekt von 0 her ein und ließ die trockene Stimme durch). Geblendet wird nur, wenn ein
    /// Effekt während einer klingenden Stimme an- oder ausgeht (Regel 11).
    frisch: bool,
}

/// Zielton zur Tonleiter `maske` aus dem Ton `quelle`, mit Hysterese; ein Ziel, das nicht mehr in der Leiter liegt
/// (andere TONART), wird sofort ersetzt.
/// `schnell` (0–1): wie weit die Quelle der Ton selbst ist statt des ruhigen Verlaufs.
fn ziel_halten(alt: Option<f32>, quelle: f32, maske: u16, schnell: f32) -> f32 {
    let neu = naechster_ton(quelle, maske);
    let hysterese = ZIEL_HYSTERESE + ZIEL_HYSTERESE_SCHNELL * schnell;
    match alt {
        Some(a)
            if maske & (1 << (a as i32).rem_euclid(12)) != 0
                && (quelle - neu).abs() + hysterese >= (quelle - a).abs() =>
        {
            a
        }
        _ => neu,
    }
}

/// Abstand (Halbtöne) vom Ton `grund` der Leiter `maske` zu dem Ton `stufen` Stufen darüber — die diatonische Terz (2)
/// und Quinte (4) (Regel 5: Stufen der Tonleiter, nicht feste Halbtöne). Ohne Leiter große Terz bzw. reine Quinte.
pub fn stufen_abstand(grund: f32, maske: u16, stufen: usize) -> f32 {
    if maske & 0xFFF == 0 {
        return if stufen == 2 { 4.0 } else { 7.0 };
    }
    let start = grund.round() as i32;
    let (mut n, mut gezaehlt) = (start, 0);
    while gezaehlt < stufen {
        n += 1;
        if maske & (1 << n.rem_euclid(12)) != 0 {
            gezaehlt += 1;
        }
    }
    (n - start) as f32
}

/// H3: Abstand (Halbtöne) von `grund` zum nächsten Ton des Akkords `akkord` (Tonklassen), der mindestens eine kleine
/// Terz darüber liegt — so klingt die zweite Stimme nie einen Halb- oder Ganzton neben der ersten.
pub fn akkord_abstand(grund: f32, akkord: u16) -> f32 {
    let start = grund.round() as i32;
    (AKKORD_MIN_ABSTAND..AKKORD_MIN_ABSTAND + 12)
        .find(|k| akkord & (1 << (start + k).rem_euclid(12)) != 0)
        .unwrap_or(4) as f32
}

/// Kleinster Abstand einer zweiten Stimme nach dem Akkord (H3): kleine Terz.
const AKKORD_MIN_ABSTAND: i32 = 3;

/// HARMONIE · TERZ + QUINTE: zwei zweite Stimmen, jede so laut, dass beide zusammen etwa so laut sind wie eine.
const ZWEI_STIMMEN: f32 = std::f32::consts::FRAC_1_SQRT_2;
/// Pegelausgleich der zweiten Stimme, gemessen (Protokoll T3): PSOLA blendet zwischen zwei Körnern verschiedener Lage über
/// und verliert dabei ~1,6 dB (Sprachausgabe, TERZ/QUINTE); eine Oktave tiefer hat halb so viele Stimmlippen-Pulse
/// (−3 dB mehr). Damit ist MENGE 100 % etwa so laut wie die Stimme selbst (Vorbild Harmonizer: Pegel 100 = gleich laut).
const HARM_AUSGLEICH: f32 = 1.19;
const OKTAVE_TIEFER_AUSGLEICH: f32 = std::f32::consts::SQRT_2;

/// H1: Jede zweite Stimme singen zwei Sänger — links und rechts neben der Stimme, gegen sie versetzt (s) und verstimmt
/// (Cent), damit sie als eigene Stimmen hörbar sind und nicht mit ihr verschmelzen (Vorbild Waves Harmony / TC-Helicon:
/// Stimmen links/rechts, 20–50 ms, „a hint of detune“). Panorama −1…+1, gleiche Leistung je Kanal wie eine Mono-Stimme.
const SAENGER: usize = 2;
const SAENGER_ART: [(f32, f32, f32); SAENGER] = [(0.018, 6.0, -0.6), (0.031, -6.0, 0.6)];

impl StimmZustand {
    pub fn leeren(&mut self) {
        *self = Self::default();
    }

    /// Neuer Anschlag der Stimme: leer, und die Effekte gelten ab dem ersten Frame so, wie sie eingestellt sind.
    pub fn anschlag(&mut self) {
        *self = Self {
            frisch: true,
            ..Self::default()
        };
    }

    /// Rechnet noch etwas (ein Effekt ist an oder blendet aus)?
    pub fn aktiv(&self) -> bool {
        self.korr_an > 0.0 || self.harm_an > 0.0 || self.voc_an > 0.0
    }

    fn harm_laeuft(&self) -> bool {
        self.harm.iter().flatten().any(|h| h.laeuft)
    }

    /// Ein Frame an der Lesestelle `p` (Frames der Zone; `schritt` = Frames der Zone je Frame der Ausgabe), absoluter
    /// Frame `f`: `trocken` = Mono-Wert des Takes dort. Gibt den bearbeiteten Wert links und rechts zurück — genau
    /// `trocken` auf beiden Seiten, solange kein Effekt an ist oder ausblendet.
    pub fn frame(
        &mut self,
        z: &Zone,
        ts: &Tonspur,
        (p, schritt, f): (f64, f64, u64),
        e: &StimmEingang,
        trocken: f32,
    ) -> [f32; 2] {
        let l = e.lage;
        let soll = |m: f32| if m > 0.0 { 1.0 } else { 0.0 };
        let (korr_soll, harm_soll, voc_soll) = (soll(l.korr), soll(l.harm), soll(l.voc));
        if self.frisch {
            self.frisch = false;
            (self.korr_an, self.korr_menge) = (korr_soll, l.korr);
            (self.harm_an, self.harm_menge) = (harm_soll, l.harm);
            (self.voc_an, self.voc_menge) = (voc_soll, l.voc);
        }
        if !self.aktiv() && korr_soll == 0.0 && harm_soll == 0.0 && voc_soll == 0.0 {
            if self.lead.laeuft || self.harm_laeuft() || self.voc.laeuft {
                self.leeren();
            }
            return [trocken; 2];
        }
        let lage = ts.bei(p);
        let mut stimme = trocken;
        // KORRIGIEREN (Regeln 1–3, K1, K2): Zielton der TONART aus dem gesungenen Ton — langsam aus dem ruhigen Verlauf
        // (Vibrato gemittelt), schnell aus dem Ton selbst (K2: der Zielton wechselt mit dem Gesang). Die Verschiebung folgt
        // dem Ton — schnell eingestellt landet jeder Augenblick genau auf dem Ziel (der harte Effekt). Wirkt überall, wo die
        // Stimme eine Tonhöhe hat (K1), stimmlos nicht.
        self.korr_an = rampe(self.korr_an, korr_soll, l.an_schritt);
        if self.korr_an > 0.0 {
            if l.korr > 0.0 {
                self.korr_menge += (l.korr - self.korr_menge) * l.menge_glatt;
            }
            if lage.ton > 0.0 {
                let quelle = lage.ruhig + (lage.ton - lage.ruhig) * l.werte.tempo;
                let ziel = ziel_halten(self.ziel, quelle, l.werte.skala, l.werte.tempo);
                self.ziel = Some(ziel);
                self.verschiebung += (ziel - lage.ton - self.verschiebung) * l.korr_alpha;
            }
            // Schnell eingestellt zielt jedes Korn auf den Zielton selbst (die Verschiebung um so viel nachgeführt, wie die
            // Stimme bis zur Mitte des Korns weitergleitet); langsam bleibt die geglättete Verschiebung.
            let (v, m, jetzt, schnell) =
                (self.verschiebung, self.korr_menge, lage.ton, l.werte.tempo);
            let y = self.lead.frame(z, ts, p, |c| {
                let nach = if c.ton > 0.0 && jetzt > 0.0 {
                    (jetzt - c.ton) * schnell
                } else {
                    0.0
                };
                (v + nach) * m * c.stimmhaft
            });
            stimme = trocken + (y - trocken) * self.korr_an;
        } else if self.lead.laeuft {
            self.lead = Psola::default();
            (self.ziel, self.verschiebung, self.korr_menge) = (None, 0.0, 0.0);
        }
        let mut aus = [stimme; 2];
        // HARMONIE (Regeln 5, 6, H1–H3): Jeder Sänger liest den Take ein Stück hinter der Stimme und legt die zweite Stimme
        // auf einen Ton der Tonart (bzw. des Akkords der TÖNE-VON-Spur) über dem gesungenen Ton — sauber gestimmt, mit dem
        // Vibrato der Stimme (H2). Mit KORRIGIEREN folgt sie dem korrigierten Ton: so weit, wie KORRIGIEREN das Vibrato
        // glättet, glättet sie es auch. Nur wo die Stimme stimmhaft ist; MENGE = ihre Lautstärke.
        self.harm_an = rampe(self.harm_an, harm_soll, l.an_schritt);
        if self.harm_an > 0.0 {
            if l.harm > 0.0 {
                self.harm_menge += (l.harm - self.harm_menge) * l.menge_glatt;
            }
            let glatt = self.korr_an * self.korr_menge * l.werte.tempo;
            let leiter = if self.korr_an > 0.0 {
                l.werte.skala
            } else {
                l.werte.skala7
            };
            let akkord = match l.werte.intervall {
                3 => 0,
                _ => e.harm_traeger.map_or(0, |t| t.akkord(f)),
            };
            let zwei = l.werte.intervall == 2;
            for (s, &(versatz, cent, pan)) in SAENGER_ART.iter().enumerate() {
                let ps = p - (versatz * z.rate as f32) as f64;
                if ps < 0.0 {
                    continue;
                }
                let lg = ts.bei(ps);
                let quelle = lg.ruhig + (lg.ton - lg.ruhig) * glatt;
                if lg.ton > 0.0 {
                    self.harm_grund[s] =
                        Some(ziel_halten(self.harm_grund[s], quelle, leiter, glatt));
                }
                let Some(grund) = self.harm_grund[s] else {
                    continue;
                };
                let m7 = l.werte.skala7;
                let intervalle = if akkord != 0 {
                    let terz = akkord_abstand(grund, akkord);
                    let quinte = terz + akkord_abstand(grund + terz, akkord);
                    match l.werte.intervall {
                        0 => [Some(terz), None],
                        1 => [Some(quinte), None],
                        _ => [Some(terz), Some(quinte)],
                    }
                } else {
                    match l.werte.intervall {
                        0 => [Some(stufen_abstand(grund, m7, 2)), None],
                        1 => [Some(stufen_abstand(grund, m7, 4)), None],
                        2 => [
                            Some(stufen_abstand(grund, m7, 2)),
                            Some(stufen_abstand(grund, m7, 4)),
                        ],
                        _ => [Some(-12.0), None],
                    }
                };
                let pegel = self.harm_menge
                    * self.harm_an
                    * lg.stimmhaft
                    * HARM_AUSGLEICH
                    * if zwei { ZWEI_STIMMEN } else { 1.0 };
                let w = (pan + 1.0) * std::f32::consts::FRAC_PI_4;
                let (links, rechts) = (w.cos(), w.sin());
                for (k, iv) in intervalle.iter().enumerate() {
                    let Some(iv) = *iv else {
                        self.harm_ziel[s][k] = None;
                        continue;
                    };
                    // Wechselt der Zielton (andere Silbe, anderer Akkord), gleitet die zweite Stimme in ~10 ms hinüber.
                    let soll = grund + iv;
                    let ziel =
                        self.harm_ziel[s][k].map_or(soll, |x| x + (soll - x) * l.menge_glatt);
                    self.harm_ziel[s][k] = Some(ziel);
                    // Am Korn: der Zielton gegen den Ton der Stimme dort, mit so viel Vibrato, wie KORRIGIEREN lässt (H2).
                    let y = self.harm[s][k].frame(z, ts, ps, |c| {
                        if c.ton > 0.0 {
                            ziel - (c.ruhig + (c.ton - c.ruhig) * glatt) + cent / 100.0
                        } else {
                            ziel - quelle + cent / 100.0
                        }
                    });
                    let y = y
                        * pegel
                        * if iv < 0.0 {
                            OKTAVE_TIEFER_AUSGLEICH
                        } else {
                            1.0
                        };
                    aus[0] += y * links;
                    aus[1] += y * rechts;
                }
            }
        } else if self.harm_laeuft() {
            self.harm = Default::default();
            (self.harm_grund, self.harm_ziel, self.harm_menge) =
                ([None; SAENGER], [[None; 2]; SAENGER], 0.0);
        }
        // VOCODER (Regeln 7–10): die Stimme (vorausgelesen) formt den Träger aus den Tönen der gewählten Spur; MISCHUNG
        // legt Originalstimme (samt zweiter Stimme) dazu — spielt die Spur nichts, kommt nur dieser Anteil durch.
        self.voc_an = rampe(self.voc_an, voc_soll, l.an_schritt);
        if self.voc_an > 0.0 {
            if l.voc > 0.0 {
                self.voc_menge += (l.voc - self.voc_menge) * l.menge_glatt;
            }
            let x = mono(z, p + l.voc_koef.voraus as f64 * schritt);
            let v = self.voc.frame(&l.voc_koef, x, e.traeger, f);
            let a = self.voc_an * self.voc_menge;
            for k in aus.iter_mut() {
                *k += a * (v + *k * l.werte.mischung - *k);
            }
        } else if self.voc.laeuft {
            self.voc = Vocoder::default();
            self.voc_menge = 0.0;
        }
        aus
    }
}

/// Linear von `ist` nach `soll` (0 oder 1) mit `schritt` je Frame.
#[inline]
fn rampe(ist: f32, soll: f32, schritt: f32) -> f32 {
    if ist < soll {
        (ist + schritt).min(soll)
    } else {
        (ist - schritt).max(soll)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn naechster_ton_der_tonleiter_bei_gleichstand_der_tiefere() {
        assert_eq!(naechster_ton(60.3, C_DUR), 60.0);
        assert_eq!(naechster_ton(61.0, C_DUR), 60.0); // C# zwischen C und D: der tiefere
        assert_eq!(naechster_ton(61.6, C_DUR), 62.0);
        assert_eq!(naechster_ton(65.4, C_DUR), 65.0); // F
        assert_eq!(naechster_ton(70.5, C_DUR), 71.0); // H näher als A
        assert_eq!(naechster_ton(42.7, 0), 42.7);
    }

    #[test]
    fn terz_und_quinte_sind_stufen_der_leiter() {
        let a_moll = C_DUR;
        assert_eq!(stufen_abstand(60.0, C_DUR, 2), 4.0); // C → E
        assert_eq!(stufen_abstand(62.0, C_DUR, 2), 3.0); // D → F
        assert_eq!(stufen_abstand(60.0, a_moll, 2), 4.0); // C in A-Moll → E
        assert_eq!(stufen_abstand(57.0, a_moll, 2), 3.0); // A → C
        assert_eq!(stufen_abstand(71.0, C_DUR, 4), 6.0); // H → F (verminderte Quinte der Leiter)
        assert_eq!(stufen_abstand(60.0, C_DUR, 4), 7.0); // C → G
    }
}
