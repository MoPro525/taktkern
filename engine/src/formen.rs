//! FORMEN (Lauf 9, T10; Willi): Klangformung einer Spur, Drums wie Melodie. Abschnitte wie am Gerät:
//! - SAMPLE: START, LÄNGE (Ausschnitt), STIMMUNG (rechnet die Oberfläche in den Ton), RÜCKWÄRTS (vorab umgedrehter
//!   Puffer, `Klang::rueckwaerts`, auf dem Lade-Faden — der Audio-Callback fordert nichts an).
//! - HÜLLKURVE: ATTACK, DECAY (dieselbe Quelle wie KLANG-DECAY, steht in den Klangwerten), SUSTAIN, RELEASE.
//! - FILTER (vor dem DJ-Filter): Typ Tiefpass/Hochpass/Bandpass, FREQUENZ, RESONANZ, HÜLLKURVE (öffnet mit der
//!   Hüllkurve bis zu 6 Oktaven).
//! - BEWEGUNG (LFO je Note, ab dem Anschlag): ZIEL Tonhöhe/Filter/Lautstärke, TEMPO im Takt, TIEFE, FORM.
//! - DRECK: DRIVE, BITCRUSH. STIMME: MONO/POLY (Grundstellung vom Klang), GLIDE (einstimmig gebundene Noten gleiten),
//!   UNISON (1–4 verstimmte Stimmen), CHOKE (nur Drum-Teile).
//!
//! - Reihe 3 (Lauf 13, B35): GRANULAR (POSITION, KORNGRÖSSE, DICHTE, STREUUNG; DICHTE 0 = aus), TONHÖHE
//!   (Tonhöhen-Hüllkurve START ±24 Halbtöne, ZEIT, KURVE), SCHLEIFE (ART WIE KLANG/AN/AUS, START, LÄNGE, ÜBERBLENDEN),
//!   ZUFALL je Schlag (TONHÖHE, LAUTST., START, FILTER; deterministisch aus Seed und Note).
//!
//! Vorbilder: Digitakt/MPC (START/LÄNGE, Attack/Decay), Elektron Digitone/Syntakt (Filter mit Hüllkurve, LFO im Takt,
//! Unison), Roland TR-808/909 und MPC (Choke). Grundstellung (`Form::default()`) ändert nichts am Klang — jede Rechnung
//! wird dann übersprungen, darum bleibt sie bitgleich zu Build 11.

use crate::bibliothek::{Klang, Zone};

/// Ausblende am gekürzten Ende (LÄNGE < 100 %), wie das Abschneiden einstimmiger Spuren.
pub const ENDE_AUSBLENDE_S: f32 = 0.005;
/// Längste Einblende bei ATTACK 100.
pub const ATTACK_MAX_S: f32 = 0.5;
/// RELEASE: 10 ms … 4 s (100 = natürlicher Ausklang des Klangs, `None`).
pub const RELEASE_MAX_S: f32 = 4.0;
/// GLIDE: längste Gleitzeit.
pub const GLIDE_MAX_S: f32 = 0.5;
/// LFO-Tempi in Sechzehnteln: 4 Takte, 2 Takte, 1 Takt, 1/2, 1/4, 1/8, 1/16; F27 (Effekt-Prüfung, Willi 2026-11-30)
/// hinten angehängt, damit gespeicherte Werte gelten: 1/8T (6 Hz bei 120 BPM) und danach der feste Wert
/// `LFO_FEST_HZ` (Index `LFO_TEMPI.len()`) — ein Vibrato liegt bei 5 bis 7 Hz, unabhängig vom Tempo.
pub const LFO_TEMPI: [f64; 8] = [64.0, 32.0, 16.0, 8.0, 4.0, 2.0, 1.0, 4.0 / 3.0];
pub const LFO_FEST_HZ: f64 = 6.0;

/// Periode des LFO in Frames zu RATE `tempo` (Index), Frames je Sechzehntel und Abtastrate.
pub fn lfo_periode(tempo: u8, frames_je_step: f64, rate: f64) -> f64 {
    match LFO_TEMPI.get(tempo as usize) {
        Some(s) => s * frames_je_step,
        None => rate / LFO_FEST_HZ,
    }
}
/// UNISON: Verstimmung der äußersten Stimmen in Cent und Breite im Panorama.
/// F27 (Willi 2026-11-30, nach Gehör): ±8 statt ±15 Cent — mit 15 klangen Instrumente verstimmt.
pub const UNISON_CENT: f32 = 8.0;
/// F27: Grenzen der UNISON-Verstimmung und der Vibrato-Einblende.
pub const UNISON_CENT_MAX: u8 = 50;
pub const LFO_EINBLENDE_MAX_MS: u16 = 2000;
/// F27 (Willi 2026-11-30): Vibrato (BEWEGUNG auf die Tonhöhe) blendet nach jedem Anschlag in 0,35 s ein.
pub const LFO_EINBLENDE_MS: u16 = 350;
pub const UNISON_BREITE: f32 = 0.5;

/// Filtertyp des FORMEN-Filters.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum FilterTyp {
    #[default]
    Tiefpass,
    Hochpass,
    Bandpass,
}

/// Ziel des LFO.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum LfoZiel {
    #[default]
    Tonhoehe,
    Filter,
    Lautstaerke,
}

/// Form der LFO-Welle.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum LfoForm {
    #[default]
    Sinus,
    Dreieck,
    Rechteck,
    Saege,
    /// B11 (Effekt-Prüfung, Willi 2026-11-30): fallende Säge, hinten angehängt, damit gespeicherte Werte gelten.
    SaegeAb,
}

/// SCHLEIFE · ART (Lauf 13, Regel A5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum SchleifeArt {
    /// Die Schleife des Instruments aus `instruments.json` (Grundstellung, klingt wie vorher).
    #[default]
    WieKlang,
    /// Eigene Schleife aus START, LÄNGE, ÜBERBLENDEN.
    An,
    /// Keine Schleife: der Klang spielt bis zum Ende der Datei.
    Aus,
}

/// GRANULAR: längstes und kürzestes Korn, Körner je Sekunde.
pub const KORN_MIN_S: f32 = 0.005;
pub const KORN_MAX_S: f32 = 0.25;
pub const KORN_DICHTE_MAX: f32 = 100.0;
/// TONHÖHE: größter Versatz in Halbtönen, längste Zeit.
pub const TON_START_MAX: f32 = 24.0;
pub const TON_ZEIT_MAX_S: f32 = 2.0;

/// MONO/POLY einer Spur.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Stimmen {
    /// Wie der Klang es vorgibt (Bass/Lead einstimmig).
    #[default]
    VomKlang,
    Mono,
    Poly,
}

/// Die FORMEN einer Spur. Werte wie im Display als Anteile 0–1, Zeiten in Sekunden.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Form {
    /// SAMPLE: Beginn und Länge des gespielten Ausschnitts als Anteil der Sample-Länge.
    pub start: f32,
    pub laenge: f32,
    /// HÜLLKURVE: Einblende in Sekunden, SUSTAIN-Pegel 0–1 (Ziel des DECAY), RELEASE (`None` = Ausklang des Klangs).
    pub attack_s: f32,
    pub sustain: f32,
    pub release_s: Option<f32>,
    /// FILTER: Typ, Eckfrequenz 0–1 (20 Hz … 20 kHz), Resonanz 0–1, Hüllkurvenmenge 0–1.
    pub filter: FilterTyp,
    pub frequenz: f32,
    pub resonanz: f32,
    pub filter_huelle: f32,
    /// BEWEGUNG: LFO-Ziel, Tempo (Index in `LFO_TEMPI`), Tiefe 0–1 (0 = aus), Form.
    pub lfo_ziel: LfoZiel,
    pub lfo_tempo: u8,
    pub lfo_tiefe: f32,
    pub lfo_form: LfoForm,
    /// DRECK: Sättigung und Lo-Fi 0–1.
    pub drive: f32,
    pub bitcrush: f32,
    /// STIMME: MONO/POLY, Gleitzeit (0 = aus), Unison-Stimmen 1–4, Choke-Gruppe (0 = keine, 1 = A, 2 = B).
    pub stimmen: Stimmen,
    pub glide_s: f32,
    pub unison: u8,
    pub choke: u8,
    /// GRANULAR (Lauf 13, A3): Ort im Sample 0–1, Korn in Sekunden, Körner je Sekunde (0 = aus), Streuung 0–1.
    pub korn_pos: f32,
    pub korn_groesse_s: f32,
    pub korn_dichte: f32,
    pub korn_streuung: f32,
    /// TONHÖHE (A4): Versatz beim Anschlag in Halbtönen (0 = aus), Zeit bis zum Ton, Kurve 0 (gerade) … 1 (stark gebogen).
    pub ton_start: f32,
    pub ton_zeit_s: f32,
    pub ton_kurve: f32,
    /// SCHLEIFE (A5): Art, Beginn und Länge als Anteil der Sample-Länge, Überblende als Anteil der Schleife 0–1 (= 0–50 %).
    pub schleife: SchleifeArt,
    pub schleife_start: f32,
    pub schleife_laenge: f32,
    pub schleife_blende: f32,
    /// ZUFALL (A6): wie stark jeder Schlag abweicht, je 0–1.
    pub zufall_ton: f32,
    pub zufall_lautst: f32,
    pub zufall_start: f32,
    pub zufall_filter: f32,
    /// F27 (XMAS-Update 1.2.0): Verstimmung der äußersten UNISON-Stimmen in ganzen Cent (bisher fest `UNISON_CENT`).
    /// Ganzzahlig, damit `Befehl` klein bleibt (Clippy `result_large_err` am Ring zum Audio-Thread).
    pub unison_cent: u8,
    /// F27: BEWEGUNG auf die Tonhöhe blendet nach dem Anschlag über so viele Millisekunden ein (Vibrato-DELAY wie am
    /// Juno, FADE bei Elektron); Grundstellung `LFO_EINBLENDE_MS`, 0 = sofort in voller Tiefe (wie vor F27).
    pub lfo_einblende_ms: u16,
}

impl Default for Form {
    fn default() -> Self {
        Self {
            start: 0.0,
            laenge: 1.0,
            attack_s: 0.0,
            sustain: 0.0,
            release_s: None,
            filter: FilterTyp::Tiefpass,
            frequenz: 1.0,
            resonanz: 0.0,
            filter_huelle: 0.0,
            lfo_ziel: LfoZiel::Tonhoehe,
            lfo_tempo: 2,
            lfo_tiefe: 0.0,
            lfo_form: LfoForm::Sinus,
            drive: 0.0,
            bitcrush: 0.0,
            stimmen: Stimmen::VomKlang,
            glide_s: 0.0,
            unison: 1,
            choke: 0,
            korn_pos: 0.0,
            korn_groesse_s: 0.036,
            korn_dichte: 0.0,
            korn_streuung: 0.0,
            ton_start: 0.0,
            ton_zeit_s: 0.03,
            ton_kurve: 0.5,
            schleife: SchleifeArt::WieKlang,
            schleife_start: 0.0,
            schleife_laenge: 1.0,
            schleife_blende: 0.0,
            zufall_ton: 0.0,
            zufall_lautst: 0.0,
            zufall_start: 0.0,
            zufall_filter: 0.0,
            unison_cent: UNISON_CENT as u8,
            lfo_einblende_ms: LFO_EINBLENDE_MS,
        }
    }
}

impl Form {
    /// Werte in ihren Bereich (Daten von außen: Bedienung).
    pub fn begrenzt(self) -> Self {
        let f = |x: f32, lo: f32, hi: f32| if x.is_finite() { x.clamp(lo, hi) } else { lo };
        Self {
            start: f(self.start, 0.0, 0.99),
            laenge: f(self.laenge, 0.01, 1.0),
            attack_s: f(self.attack_s, 0.0, ATTACK_MAX_S),
            sustain: f(self.sustain, 0.0, 1.0),
            release_s: self.release_s.map(|r| f(r, 0.01, RELEASE_MAX_S)),
            frequenz: f(self.frequenz, 0.0, 1.0),
            resonanz: f(self.resonanz, 0.0, 1.0),
            filter_huelle: f(self.filter_huelle, 0.0, 1.0),
            lfo_tempo: self.lfo_tempo.min(LFO_TEMPI.len() as u8),
            lfo_tiefe: f(self.lfo_tiefe, 0.0, 1.0),
            drive: f(self.drive, 0.0, 1.0),
            bitcrush: f(self.bitcrush, 0.0, 1.0),
            glide_s: f(self.glide_s, 0.0, GLIDE_MAX_S),
            unison: self.unison.clamp(1, 4),
            choke: self.choke.min(2),
            korn_pos: f(self.korn_pos, 0.0, 1.0),
            korn_groesse_s: f(self.korn_groesse_s, KORN_MIN_S, KORN_MAX_S),
            korn_dichte: f(self.korn_dichte, 0.0, KORN_DICHTE_MAX),
            korn_streuung: f(self.korn_streuung, 0.0, 1.0),
            ton_start: f(self.ton_start, -TON_START_MAX, TON_START_MAX),
            ton_zeit_s: f(self.ton_zeit_s, 0.001, TON_ZEIT_MAX_S),
            ton_kurve: f(self.ton_kurve, 0.0, 1.0),
            schleife_start: f(self.schleife_start, 0.0, 0.99),
            schleife_laenge: f(self.schleife_laenge, 0.01, 1.0),
            schleife_blende: f(self.schleife_blende, 0.0, 1.0),
            zufall_ton: f(self.zufall_ton, 0.0, 1.0),
            zufall_lautst: f(self.zufall_lautst, 0.0, 1.0),
            zufall_start: f(self.zufall_start, 0.0, 1.0),
            unison_cent: self.unison_cent.min(UNISON_CENT_MAX),
            lfo_einblende_ms: self.lfo_einblende_ms.min(LFO_EINBLENDE_MAX_MS),
            zufall_filter: f(self.zufall_filter, 0.0, 1.0),
            ..self
        }
    }

    /// Ändert diese FORMEN nichts am Klang? Werte, die ohne ihren Schalter nicht wirken, zählen nicht (Gegenprüfung
    /// Lauf 13, Befund 8: die App schickt KORNGRÖSSE und ZEIT in Grundstellung als Umrechnung, die nicht genau gleich dem
    /// Grundwert des Motors ist — sonst rechnete jede Note `form`).
    pub fn neutral(&self) -> bool {
        let g = Form::default();
        let mut n = *self;
        if n.korn_dichte <= 0.0 {
            (n.korn_pos, n.korn_groesse_s, n.korn_streuung) =
                (g.korn_pos, g.korn_groesse_s, g.korn_streuung);
        }
        if n.ton_start == 0.0 {
            (n.ton_zeit_s, n.ton_kurve) = (g.ton_zeit_s, g.ton_kurve);
        }
        if n.schleife == SchleifeArt::WieKlang {
            (n.schleife_start, n.schleife_laenge, n.schleife_blende) =
                (g.schleife_start, g.schleife_laenge, g.schleife_blende);
        }
        n == g
    }

    /// Diese FORMEN mit den FORMEN-Locks eines Steps (Automation L1): gelockte Werte ersetzen die der Spur, im Bereich.
    /// Ohne weitere Locks unverändert (bitgleich).
    pub fn mit_locks(self, locks: &crate::formung::Locks) -> Self {
        use crate::formung::LockZiel::*;
        if !locks.hat_zusatz() {
            return self;
        }
        let mut f = self;
        for (z, w) in locks.zusatz() {
            match z {
                Start => f.start = w,
                Laenge => f.laenge = w,
                Attack => f.attack_s = w,
                Sustain => f.sustain = w,
                Release => f.release_s = (w >= 0.0).then_some(w),
                Frequenz => f.frequenz = w,
                Resonanz => f.resonanz = w,
                FilterHuelle => f.filter_huelle = w,
                LfoTiefe => f.lfo_tiefe = w,
                Drive => f.drive = w,
                Bitcrush => f.bitcrush = w,
                Glide => f.glide_s = w,
                KornPos => f.korn_pos = w,
                KornGroesse => f.korn_groesse_s = w,
                KornDichte => f.korn_dichte = w,
                KornStreuung => f.korn_streuung = w,
                TonStart => f.ton_start = w,
                TonZeit => f.ton_zeit_s = w,
                TonKurve => f.ton_kurve = w,
                SchleifeStart => f.schleife_start = w,
                SchleifeLaenge => f.schleife_laenge = w,
                SchleifeBlende => f.schleife_blende = w,
                ZufallTon => f.zufall_ton = w,
                ZufallLautst => f.zufall_lautst = w,
                ZufallStart => f.zufall_start = w,
                ZufallFilter => f.zufall_filter = w,
                Lautst | Fx1 | Fx2 | Fx3 | Pan | Echo => {}
                // Ziele der Summen-Bahn (B4): keine FORMEN.
                Summe1 | Summe2 | Summe3 | Summe4 | EchoRueck | EchoFilter | RaumGroesse
                | RaumDaempfung | RaumVor | RaumPegel | Kleber => {}
            }
        }
        f.begrenzt()
    }

    /// Spielt die Stimme als Körner? (GRANULAR · DICHTE > 0)
    pub fn granular(&self) -> bool {
        self.korn_dichte > 0.0
    }

    /// Rechnet der FORMEN-Filter? In Grundstellung (Tiefpass ganz offen, ohne Hüllkurve und Filter-LFO) nicht.
    pub fn filter_an(&self) -> bool {
        !(self.filter == FilterTyp::Tiefpass
            && self.frequenz >= 1.0
            && self.filter_huelle <= 0.0
            && !(self.lfo_ziel == LfoZiel::Filter && self.lfo_tiefe > 0.0))
    }

    /// Läuft ein LFO auf `ziel`?
    pub fn lfo_auf(&self, ziel: LfoZiel) -> bool {
        self.lfo_ziel == ziel && self.lfo_tiefe > 0.0
    }
}

/// Eckfrequenz des FORMEN-Filters in Hz: `frequenz` 0–1 auf 20 Hz … 20 kHz, dazu `oktaven` (Hüllkurve, LFO).
pub fn filter_hz(frequenz: f32, oktaven: f32) -> f32 {
    20.0 * 1000f32.powf(frequenz.clamp(0.0, 1.0)) * 2f32.powf(oktaven)
}

/// Güte zur RESONANZ 0–1: 0,7 (ohne Betonung) … 12 (pfeift deutlich, bleibt stabil).
pub fn guete(resonanz: f32) -> f32 {
    0.7 * (12.0f32 / 0.7).powf(resonanz.clamp(0.0, 1.0))
}

/// Pegelausgleich der RESONANZ: Die Betonung an der Eckfrequenz hebt den Klang bis zur Güte an; geteilt durch
/// (Güte / 0,7)^0,25 wird der Durchlass bei voller Resonanz um 6 dB leiser, die Spitze trägt den Rest (B4). Ohne
/// Resonanz 1.
pub fn resonanz_ausgleich(resonanz: f32) -> f32 {
    // B4 (Effekt-Prüfung 2026-11-30, Willi freigegeben): vierte statt zweiter Wurzel — vorher machte RESONANCE den
    // Durchlass um bis zu 12 dB leiser (−6 dB bei 50), jetzt −3 dB bei 50 und −6 dB bei 100.
    1.0 / (guete(resonanz) / 0.7).max(1.0).powf(0.25)
}

/// LFO-Welle an der Phase `p` (0–1): −1 … +1.
pub fn welle(form: LfoForm, p: f64) -> f32 {
    let p = p - p.floor();
    match form {
        LfoForm::Sinus => (p * std::f64::consts::TAU).sin() as f32,
        // B11: beginnt in der Mitte und steigt (vorher am unteren Ende: eine Note begann eine volle Tiefe zu tief).
        LfoForm::Dreieck => {
            let q = (p + 0.25).fract();
            (1.0 - 4.0 * (q - 0.5).abs()) as f32
        }
        LfoForm::Rechteck => {
            if p < 0.5 {
                1.0
            } else {
                -1.0
            }
        }
        LfoForm::Saege => (2.0 * p - 1.0) as f32,
        LfoForm::SaegeAb => (1.0 - 2.0 * p) as f32,
    }
}

/// B5 (Effekt-Prüfung, Willi 2026-11-30): Zeit, in der die Filter-Hüllkurve bei DECAY NATURAL schließt (bis −60 dB).
pub const FILTER_HUELLE_NATUERLICH_S: f32 = 0.45;

/// Hüllkurve ohne RELEASE nach `t` Sekunden seit dem Anschlag: Attack linear, danach DECAY (Zeit bis −60 dB) auf den
/// SUSTAIN-Pegel. Für die Filter-Hüllkurve. B5 (Willi 2026-11-30, Vorbild Digitakt/Digitone mit eigener
/// Filter-Hüllkurve): bei DECAY NATURAL (`None`) schließt sie in `FILTER_HUELLE_NATUERLICH_S` auf 0, die Lautstärke
/// klingt dabei natürlich weiter — vorher blieb sie oben und ENV AMT war nur ein fester Versatz.
pub fn huelle(t: f32, attack_s: f32, decay_t60: Option<f32>, sustain: f32) -> f32 {
    if t < attack_s {
        return t / attack_s;
    }
    match decay_t60 {
        None => (-6.907_755 * (t - attack_s) / FILTER_HUELLE_NATUERLICH_S).exp(),
        Some(t60) => sustain + (1.0 - sustain) * (-6.907_755 * (t - attack_s) / t60).exp(),
    }
}

/// Sättigung: weiches Begrenzen (tanh) mit Pegelausgleich. `menge` 0–1 → Vorverstärkung 1…8 (+18 dB). Der Ausgleich
/// teilt durch die Vorverstärkung hoch 0,7: leise Anteile werden lauter (Sättigung verdichtet), Spitzen bleiben unter
/// Vollaussteuerung. Gemessen mit Kick und Snare der TR-808 (`klangformung.rs`).
#[inline]
pub fn drive(x: f32, vor: f32, nach: f32) -> f32 {
    (x * vor).tanh() * nach
}

/// Vor- und Nachverstärkung für `drive` zu einer Menge.
pub fn drive_werte(menge: f32) -> (f32, f32) {
    let vor = 1.0 + 7.0 * menge;
    (vor, 1.0 / vor.powf(0.7))
}

/// BITCRUSH zu einer Menge: Stufen der Quantisierung (16 bit → 4 bit) und Abtasthalten (1 → 12 Frames).
pub fn crush_werte(menge: f32) -> (f32, u32) {
    let bits = 16.0 - 12.0 * menge;
    let stufen = 2f32.powf(bits - 1.0);
    let halten = 1 + (11.0 * menge * menge).round() as u32;
    (stufen, halten)
}

/// K5 (Willi 2026-11-19): Ein Abtasthalten von `frames_48k` Frames bei 48 kHz als Frames bei `rate` — dieselbe Zeit.
/// Der Export rechnet immer mit 48 kHz; in Frames gerastert klang BITCRUSH (und LO-FI) an einem Gerät mit 44,1 kHz
/// etwas tiefer als im Export. Bei 48 kHz unverändert.
pub fn halten_bei(frames_48k: u32, rate: f32) -> u32 {
    ((frames_48k as f32 * rate / 48_000.0).round() as u32).max(1)
}

/// Zustand des Abtasthaltens je Stimme (vorab in der Stimme, keine Speicheranforderung).
#[derive(Debug, Default, Clone, Copy)]
pub struct Crush {
    zaehler: u32,
    wert: [f32; 2],
}

impl Crush {
    pub fn leeren(&mut self) {
        *self = Self::default();
    }

    /// Rechnet BITCRUSH auf Stereo-Frames (verschachtelt).
    pub fn rechnen(&mut self, puffer: &mut [f32], stufen: f32, halten: u32) {
        for f in puffer.as_chunks_mut::<2>().0 {
            if self.zaehler == 0 {
                self.wert = [
                    (f[0] * stufen).round() / stufen,
                    (f[1] * stufen).round() / stufen,
                ];
            }
            self.zaehler = (self.zaehler + 1) % halten;
            *f = self.wert;
        }
    }
}

impl Klang {
    /// RÜCKWÄRTS: derselbe Klang mit umgedrehten Stützstellen (auf dem Lade-Faden, nie im Audio-Callback). Schleifen
    /// entfallen (rückwärts gibt es keinen sinnvollen Schleifenpunkt). Lauf 11 (B30, Willi): Der Ausklang unter −40 dB
    /// der Spitze fällt vorher weg, und höchstens 0,3 s hinter dem letzten Frame über −20 dB bleiben — sonst begann der
    /// Klang rückwärts mit fast unhörbarem Nachhall, und kurze Noten oder der nächste Schlag endeten, bevor er laut
    /// wurde (808-Kick nach 1 s, E-Piano nach 5 s). Der neue Anfang wird 5 ms eingeblendet.
    pub fn rueckwaerts(&self) -> Klang {
        Klang {
            id: format!("{}{}", self.id, RUECKWAERTS),
            zonen: self
                .zonen
                .iter()
                .map(|z| {
                    // Über die Stereo-Sicht gerechnet, damit ein Mono-Klang Wert für Wert dasselbe ergibt wie vorher;
                    // am Ende wird er wieder einfach gehalten (`sparsam`).
                    let stereo = z.stereo();
                    let frames = stereo.as_chunks::<2>().0;
                    let spitze = stereo.iter().fold(0.0f32, |a, x| a.max(x.abs()));
                    let letzter = |schwelle: f32| {
                        frames
                            .iter()
                            .rposition(|f| f[0].abs().max(f[1].abs()) > spitze * schwelle)
                    };
                    // Bis −40 dB, aber höchstens RUECKWAERTS_AUSKLANG_S hinter dem letzten lauten Frame (−20 dB):
                    // langsam abklingende Klänge (Piano, E-Piano, lange Bässe) setzen rückwärts sonst erst nach
                    // Sekunden hörbar ein (Gegenprüfung Lauf 11, Befund 1).
                    let rand = (RUECKWAERTS_AUSKLANG_S * z.rate as f32) as usize;
                    let hoerbar = match (letzter(RUECKWAERTS_SCHWELLE), letzter(RUECKWAERTS_LAUT)) {
                        (Some(leise), Some(laut)) => (leise + 1).min(laut + 1 + rand),
                        (Some(leise), None) => leise + 1,
                        _ => frames.len(),
                    };
                    let mut daten = Vec::with_capacity(hoerbar * 2);
                    for f in frames[..hoerbar].iter().rev() {
                        daten.extend_from_slice(f);
                    }
                    // Der Schnitt liegt jetzt am Anfang: kurz einblenden, damit er nicht knackt.
                    let ein =
                        ((RUECKWAERTS_EINBLENDE_S * z.rate as f32) as usize).min(daten.len() / 2);
                    for (k, f) in daten.as_chunks_mut::<2>().0[..ein].iter_mut().enumerate() {
                        let g = k as f32 / ein as f32;
                        f[0] *= g;
                        f[1] *= g;
                    }
                    Zone {
                        mono: false,
                        midi: z.midi,
                        rate: z.rate,
                        daten,
                        schleife: None,
                    }
                    .sparsam()
                })
                .collect(),
            ausklang: self.ausklang,
            einstimmig: self.einstimmig,
            perkussiv: self.perkussiv,
            schlag_808: false,
            oberster_ton: self.oberster_ton,
            tonspur: None,
        }
    }
}

/// Wellenform fürs Display (Kit-Editor, Vorbild Digitakt/MPC): Spitzenwert je Abschnitt der ersten Stützstelle, auf
/// den lautesten Abschnitt normiert (0–1). Läuft in der Bedienung, nicht im Audio-Callback.
pub fn wellenform(klang: &Klang, punkte: usize) -> Vec<f32> {
    let Some(z) = klang.zonen.first() else {
        return vec![0.0; punkte];
    };
    let frames = z.frames().max(1);
    let punkte = punkte.max(1);
    let mut aus: Vec<f32> = (0..punkte)
        .map(|p| {
            let (von, bis) = (
                p * frames / punkte,
                ((p + 1) * frames / punkte).max(p * frames / punkte + 1),
            );
            // Mono: ein Wert je Frame; Stereo: beide Kanäle des Abschnitts.
            let k = if z.mono { 1 } else { 2 };
            z.daten[(von * k).min(z.daten.len())..(bis * k).min(z.daten.len())]
                .iter()
                .fold(0.0f32, |a, x| a.max(x.abs()))
        })
        .collect();
    let max = aus.iter().fold(0.0f32, |a, &x| a.max(x));
    if max > 0.0 {
        for x in aus.iter_mut() {
            *x /= max;
        }
    }
    aus
}

/// RÜCKWÄRTS (Lauf 11, B30): Ausklang unter −40 dB der Spitze wird vor dem Umdrehen abgeschnitten …
pub const RUECKWAERTS_SCHWELLE: f32 = 0.01;
/// … und höchstens so viel Ausklang bleibt hinter dem letzten Frame über −20 dB (rückwärts: davor).
pub const RUECKWAERTS_LAUT: f32 = 0.1;
pub const RUECKWAERTS_AUSKLANG_S: f32 = 0.3;
/// Einblende am neuen Anfang (dort liegt jetzt der Schnitt).
pub const RUECKWAERTS_EINBLENDE_S: f32 = 0.005;

/// Zusatz an einer Kennung, der den Klang rückwärts lädt (`<kit>/<teil>#rueckwaerts`).
pub const RUECKWAERTS: &str = "#rueckwaerts";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grundstellung_und_grenzen() {
        let k = Form::default();
        assert_eq!(k.begrenzt(), k);
        assert!(!k.filter_an(), "Grundstellung rechnet keinen Filter");
        let b = Form {
            start: 2.0,
            laenge: -1.0,
            attack_s: f32::NAN,
            sustain: 2.0,
            release_s: Some(99.0),
            frequenz: -1.0,
            lfo_tempo: 40,
            lfo_tiefe: 5.0,
            drive: 3.0,
            bitcrush: -1.0,
            glide_s: 9.0,
            unison: 0,
            choke: 9,
            ..Form::default()
        }
        .begrenzt();
        assert_eq!(
            (b.start, b.laenge, b.attack_s, b.drive, b.bitcrush, b.choke),
            (0.99, 0.01, 0.0, 1.0, 0.0, 2)
        );
        assert_eq!(
            (b.sustain, b.release_s, b.frequenz, b.lfo_tempo),
            (1.0, Some(RELEASE_MAX_S), 0.0, 8)
        );
        assert_eq!((b.lfo_tiefe, b.glide_s, b.unison), (1.0, GLIDE_MAX_S, 1));
    }

    #[test]
    fn wellen_huelle_filter() {
        for f in [
            LfoForm::Sinus,
            LfoForm::Dreieck,
            LfoForm::Rechteck,
            LfoForm::Saege,
            LfoForm::SaegeAb,
        ] {
            for i in 0..100 {
                let w = welle(f, i as f64 / 100.0 + 3.0);
                assert!((-1.0..=1.0).contains(&w), "{f:?} {w}");
            }
        }
        // B11: Dreieck beginnt in der Mitte und steigt; RAMP DOWN fällt.
        assert_eq!(welle(LfoForm::Dreieck, 0.0), 0.0);
        assert_eq!(welle(LfoForm::Dreieck, 0.25), 1.0);
        assert_eq!(welle(LfoForm::Dreieck, 0.75), -1.0);
        assert_eq!(welle(LfoForm::SaegeAb, 0.0), 1.0);
        assert!((filter_hz(1.0, 0.0) - 20_000.0).abs() < 1.0);
        assert!((filter_hz(0.0, 1.0) - 40.0).abs() < 0.01);
        assert_eq!(huelle(0.005, 0.01, None, 0.0), 0.5);
        // B5: bei DECAY NATURAL schließt die Filter-Hüllkurve in 0,45 s (−60 dB), ATTACK wirkt mit.
        assert_eq!(huelle(0.0, 0.0, None, 0.0), 1.0);
        assert!((huelle(FILTER_HUELLE_NATUERLICH_S, 0.0, None, 0.5) - 0.001).abs() < 1e-4);
        assert!((huelle(0.01 + FILTER_HUELLE_NATUERLICH_S, 0.01, None, 0.0) - 0.001).abs() < 1e-4);
        assert!(
            (huelle(1.0, 0.0, Some(1.0), 0.5) - 0.5).abs() < 0.001,
            "nach t60 beim Sustain"
        );
        assert!(guete(0.0) < guete(1.0));
    }

    /// Ein einfach gehaltener Mono-Klang (`Zone::sparsam`) zeigt dieselbe Wellenform und ergibt rückwärts dieselben
    /// Werte wie doppelt gehalten; auch rückwärts bleibt er Mono.
    #[test]
    fn mono_einfach_gehalten_wellenform_und_rueckwaerts_wie_doppelt() {
        let daten: Vec<f32> = (0..4800)
            .flat_map(|i| [(i as f32 / 300.0).sin() * (1.0 - i as f32 / 4800.0); 2])
            .collect();
        let klang = |zone: Zone| Klang {
            id: "welle".into(),
            zonen: vec![zone],
            ausklang: 0.1,
            einstimmig: false,
            perkussiv: true,
            schlag_808: false,
            oberster_ton: None,
            tonspur: None,
        };
        let zone = Zone {
            mono: false,
            midi: 60,
            rate: 48_000,
            daten,
            schleife: None,
        };
        let (doppelt, einfach) = (klang(zone.clone()), klang(zone.sparsam()));
        assert!(einfach.zonen[0].mono && !doppelt.zonen[0].mono);
        assert_eq!(wellenform(&einfach, 64), wellenform(&doppelt, 64));
        let rueck = einfach.rueckwaerts();
        assert!(rueck.zonen[0].mono, "rückwärts bleibt einfach gehalten");
        assert_eq!(
            rueck.zonen[0].stereo(),
            doppelt.rueckwaerts().zonen[0].stereo()
        );
    }

    /// K5: Das Abtasthalten von BITCRUSH ist eine Zeit, keine Frame-Zahl.
    #[test]
    fn halten_bei_ist_dieselbe_zeit_bei_jeder_rate() {
        for frames in 1..=12 {
            assert_eq!(halten_bei(frames, 48_000.0), frames, "48 kHz unverändert");
        }
        assert_eq!(halten_bei(12, 44_100.0), 11);
        assert_eq!(halten_bei(4, 44_100.0), 4);
        assert_eq!(halten_bei(12, 96_000.0), 24);
        assert_eq!(halten_bei(1, 8_000.0), 1, "nie weniger als ein Frame");
    }

    #[test]
    fn wellenform_normiert_und_rueckwaerts_gespiegelt() {
        // 4800 Frames (0,1 s): länger als die Einblende am neuen Anfang (5 ms, Lauf 11).
        let daten: Vec<f32> = (0..4800).flat_map(|i| [i as f32 / 9600.0; 2]).collect();
        let k = Klang {
            id: "rampe".into(),
            zonen: vec![Zone {
                mono: false,
                midi: 60,
                rate: 48_000,
                daten,
                schleife: None,
            }],
            ausklang: 0.1,
            einstimmig: false,
            perkussiv: true,
            schlag_808: false,
            oberster_ton: None,
            tonspur: None,
        };
        let w = wellenform(&k, 10);
        assert_eq!(w.len(), 10);
        assert_eq!(w[9], 1.0);
        assert!(w[0] < 0.2);
        let r = wellenform(&k.rueckwaerts(), 10);
        assert_eq!(r[0], 1.0);
    }

    #[test]
    fn crush_halt_und_quantisiert() {
        let (stufen, halten) = crush_werte(1.0);
        assert_eq!(halten, 12);
        assert_eq!(stufen, 8.0); // 4 bit
        let mut c = Crush::default();
        let mut p: Vec<f32> = (0..48).map(|i| i as f32 / 100.0).collect();
        c.rechnen(&mut p, stufen, halten);
        assert_eq!(p[0], p[22], "12 Frames gehalten");
        assert!(p.iter().all(|x| (x * 8.0).fract() == 0.0));
    }
}
