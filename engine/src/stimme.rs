//! Die eine Sampler-Stimme (Lehre L15: ein Klangweg, nicht zwei). Kann Stützstelle wählen (P-1), Schleifen
//! (P-6), Ausklang (P-5), Gleiten (P-8), 808-Anschlag (P-9) und Anschlag stufenlos-logarithmisch (P-4 laut
//! Gegenlese). Läuft im Audio-Thread: keine Speicheranforderung, keine Sperren.

use std::sync::Arc;

use crate::bibliothek::{Klang, Zone};
use crate::formen::{Crush, ENDE_AUSBLENDE_S, Form, LfoForm, SchleifeArt};
use crate::formung::{Filter, Locks};
use crate::korn::Koerner;

/// FORMEN · GRANULAR (Lauf 13): Körner je Stimme, fest begrenzt und vorab angelegt.
pub const KOERNER_JE_STIMME: usize = 8;
/// GRANULAR · STREUUNG 100 % = ± dieser Anteil der Sample-Länge um die POSITION.
pub const KORN_STREUUNG_ANTEIL: f64 = 0.25;
/// SCHLEIFE · AN: kürzeste Schleife in Frames (darunter würde sie zum Brummen).
pub const SCHLEIFE_MIN_FRAMES: usize = 64;

/// ZUFALL (Lauf 13, A6) bei 100 %: größte Abweichung je Schlag — Tonhöhe ± Halbtöne, Lautstärke bis so viel dB leiser,
/// Start bis zu diesem Anteil der Sample-Länge später, Filter bis so viele Oktaven dunkler.
pub const ZUFALL_HALBTOENE: f32 = 12.0;
pub const ZUFALL_DB: f32 = 24.0;
pub const ZUFALL_START_ANTEIL: f32 = 0.5;
pub const ZUFALL_OKTAVEN: f32 = 5.0;

/// Die Abweichungen eines Schlags (ZUFALL), aus der Saat der Note gewürfelt — für alle UNISON-Stimmen derselben Note
/// gleich. Grundstellung (alles 0) = keine Abweichung.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Zufall {
    pub halbtoene: f32,
    pub pegel_db: f32,
    pub start: f32,
    pub filter_okt: f32,
}

impl Zufall {
    /// Würfelt je Wert einmal aus `saat` (vier Züge, immer in derselben Reihenfolge); Mengen wirken stufenlos ab 0.
    pub fn wuerfeln(k: &Form, saat: u32) -> Self {
        if k.zufall_ton <= 0.0
            && k.zufall_lautst <= 0.0
            && k.zufall_start <= 0.0
            && k.zufall_filter <= 0.0
        {
            return Self::default();
        }
        let mut z = saat ^ 0x5bd1_e995 | 1;
        let r: [f32; 4] = std::array::from_fn(|_| wuerfeln(&mut z) as f32);
        let u = |x: f32| (x + 1.0) * 0.5;
        Self {
            halbtoene: k.zufall_ton * ZUFALL_HALBTOENE * r[0],
            pegel_db: -k.zufall_lautst * ZUFALL_DB * u(r[1]),
            start: k.zufall_start * ZUFALL_START_ANTEIL * u(r[2]),
            filter_okt: -k.zufall_filter * ZUFALL_OKTAVEN * u(r[3]),
        }
    }
}

/// TONHÖHE (Lauf 13, A4): Anteil des START-Versatzes, der nach dem Anteil `x` (0–1) der ZEIT noch übrig ist. KURVE 0 =
/// gerade, 1 = stark gebogen (anfangs schnell, wie eine Kick). Eine Quelle für Motor und Bild (das Bild rechnet dieselbe
/// Formel, `maschine.js` · TONHÖHE; FEHLER Regel K3).
pub fn ton_rest(x: f32, kurve: f32) -> f32 {
    (1.0 - x.clamp(0.0, 1.0)).powf(1.0 + 7.0 * kurve.clamp(0.0, 1.0))
}

/// Obergrenze für Noten ohne Länge (gehaltenes Pad), damit eine Schleife nie ewig läuft (L7).
pub const HALTE_GRENZE_S: f32 = 10.0;
/// Ausblende beim Stopp (L7) in Sekunden.
pub const STOPP_AUSBLENDE_S: f32 = 0.010;
/// Ausblende, wenn eine einstimmige Spur die laufende Note abschneidet (P-7).
pub const ABSCHNEIDE_S: f32 = 0.005;
/// 808-Anschlag: Start 18 Halbtöne zu hoch, in 45 ms auf die Zielhöhe (P-9).
pub const SCHLAG_808_HALBTOENE: f32 = 18.0;
pub const SCHLAG_808_S: f32 = 0.045;

/// Anschlag 1–127 → Verstärkung. Quadratisch = 40·log10(v/127) dB, also logarithmisch und stufenlos; die drei
/// Stufen aus P-4 liegen darauf (v≈80 → 0,40, v≈106 → 0,70, v=127 → 1,0).
pub fn anschlag(v: u8) -> f32 {
    let x = v.clamp(1, 127) as f32 / 127.0;
    x * x
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Phase {
    Aus,
    Spielt,
    /// Ausblende von `start` auf 0 über `gesamt` Frames: linear, oder mit `kurve` exponentiell bis −60 dB (RELEASE).
    Blende {
        rest: u32,
        gesamt: u32,
        start: f32,
        kurve: bool,
    },
}

#[derive(Debug)]
pub struct Stimme {
    pub klang: Option<Arc<Klang>>,
    pub spur: usize,
    pub ton: u8,
    /// Zähler beim Anschlag; die älteste Stimme wird zuerst neu vergeben.
    pub alter: u64,
    /// Fixes nach Build 21 (F1, B48): spielt einen Take — wird nie für eine andere Note verdrängt.
    pub take: bool,
    /// K3: Die Note wurde bei vollem Haus verdrängt und blendet aus; sie zählt nicht mehr zu den belegten Stimmen.
    pub verdraengt: bool,
    zone: usize,
    pos: f64,
    basis: f64,
    versatz: f32,
    versatz_faktor: f32,
    gain: f32,
    /// Frames bis zum Notenende; `u64::MAX` bei Einmal-Schlägen (spielen bis Dateiende).
    rest: u64,
    phase: Phase,
    huelle: f32,
    ausrate: u32,
    /// LOCK-Werte des angeschlagenen Steps (Lauf 4); `None` = folgt der Spur.
    pub locks: Locks,
    /// Klangformung je Stimme (der Motor rechnet sie nach `rendern`): DJ-Filter samt Zustand und geglättetem
    /// Reglerwert, Decay-Hüllkurve seit dem Anschlag.
    pub filter: Filter,
    pub filter_ist: f32,
    /// K1: Frequenz und Resonanz des FORMEN-Filters, wie sie gerade klingen (0–1, gleiten in ~10 ms zum Regler;
    /// `NAN` = neue Note, sie beginnt beim Sollwert).
    pub form_freq_ist: f32,
    pub form_reso_ist: f32,
    pub abkling: f32,
    /// FORMEN · SAMPLE (Lauf 8 Kit-Editor, seit Lauf 9 für alle Klänge ohne Schleife): Ende des gespielten Ausschnitts in Frames der Zone (ohne Kürzung = Dateiende),
    /// ob gekürzt wurde (dann Ausblende vor dem Ende), Einblende (Rest, Gesamt), DRIVE/BITCRUSH-Mengen und Zustand.
    ende: f64,
    gekuerzt: bool,
    ein_rest: u32,
    ein_gesamt: u32,
    pub drive: f32,
    /// C1: DRIVE vierfach überabgetastet; einmal in dieser Note an, bleibt der Weg (sonst spränge der Ton um 10,5 Frames).
    pub drive_vierfach: [crate::fuzz::Vierfach; 2],
    pub drive_an: bool,
    /// N2 (Effekt-Prüfung, 2026-12-01): schaltet ein Lock DRIVE mitten im Ton ein, blendet der überabgetastete Weg vom
    /// unverzögerten Ton über, sobald die Kaskade gefüllt ist (wie A1); beim Anschlag gilt er sofort.
    pub(crate) drive_einlauf: Option<crate::effekte::Einlauf>,
    pub bitcrush: f32,
    pub crush: Crush,
    /// FORMEN (Lauf 9, T10): Ausklang nach dem Notenende (RELEASE, sonst der des Klangs), Frames seit dem Anschlag,
    /// Verstimmung (UNISON, Cent) und Platz im Panorama (−1…+1, zur Spur dazu), FORMEN-Filter samt Zustand, LFO.
    ausklang: f32,
    /// B7 (Effekt-Prüfung, Willi 2026-11-30): RELEASE aus FORMEN klingt exponentiell aus (−60 dB nach der Zeit) wie
    /// DECAY; der natürliche Ausklang des Klangs und die kurzen Blenden (Stopp, Abschneiden, Ende) bleiben gerade.
    release_kurve: bool,
    pub frames: u64,
    cent: f32,
    gain_faktor: f32,
    pub pan: f32,
    pub form_filter: Filter,
    pub lfo: Lfo,
    /// FORMEN · GRANULAR (Lauf 13, A3): an, Körner, Abstand zwischen zwei Körnern und Kornlänge in Frames, Mitte und
    /// Streuung im Sample (Frames der Zone), Pegelausgleich für die Überlappung, Zufallszustand (aus der Saat der Note,
    /// je Korn fortgeschrieben — Export = Echtzeit).
    korn_an: bool,
    koerner: Koerner<KOERNER_JE_STIMME>,
    korn_alle: u64,
    /// Frame (seit dem Anschlag) des nächsten Korns.
    korn_naechstes: u64,
    korn_laenge: usize,
    korn_mitte: f64,
    korn_streu: f64,
    korn_pegel: f32,
    korn_zufall: u32,
    /// FORMEN · TONHÖHE (A4): Versatz beim Anschlag in Halbtönen (0 = aus), Dauer in Frames, KURVE.
    ton_start: f32,
    ton_frames: u64,
    ton_kurve: f32,
    /// FORMEN · SCHLEIFE (A5): (Wiederbeginn, Ende) in Frames der Zone — beim Erreichen des Endes springt die Stimme zum
    /// Wiederbeginn; mit Überblende liegt er `blende` Frames hinter dem Schleifenanfang, und die letzten `blende` Frames vor
    /// dem Ende blenden in den Anfang über (ohne Überblende = die Schleife des Instruments, wie bisher).
    schleife: Option<(usize, usize)>,
    blende: usize,
    /// FORMEN · ZUFALL (A6): wie weit der FORMEN-Filter dieses Schlags dunkler ist (Oktaven, ≤ 0; der Motor rechnet ihn).
    pub zufall_okt: f32,
    /// Lauf 17 (B46): KORRIGIEREN, HARMONIE, VOCODER auf einem Take (nur Klänge mit Tonspur).
    stimm: crate::stimmfx::StimmZustand,
}

/// LFO einer Stimme: Phase aus dem Frame seit dem Anschlag (`basis + frame · schritt`, nicht aufsummiert — so ist sie
/// an jedem Frame dieselbe, egal wie die Blöcke fallen: Export = Echtzeit), Schritt je Frame (setzt der Motor aus Tempo
/// und LFO-TEMPO; ändert er sich, wird `basis` so verschoben, dass die Phase weiterläuft), Tiefe, Form; `ton` = er wirkt
/// auf die Tonhöhe (dann rechnet die Stimme ihn, sonst der Motor).
#[derive(Debug, Clone, Copy, Default)]
pub struct Lfo {
    pub basis: f64,
    pub schritt: f64,
    pub tiefe: f32,
    pub form: LfoForm,
    pub ton: bool,
    /// F27: Frames, über die die Tonhöhen-Bewegung nach dem Anschlag einblendet (0 = sofort).
    pub einblende: u64,
}

impl Lfo {
    /// Wert −Tiefe … +Tiefe am Frame `f` seit dem Anschlag.
    #[inline]
    pub fn wert(&self, f: u64) -> f32 {
        crate::formen::welle(self.form, self.basis + f as f64 * self.schritt) * self.tiefe
    }

    /// Neuer Schritt ab Frame `f`, ohne Sprung in der Phase.
    pub fn schritt_ab(&mut self, f: u64, schritt: f64) {
        if schritt != self.schritt {
            self.basis += f as f64 * (self.schritt - schritt);
            self.basis -= self.basis.floor();
            self.schritt = schritt;
        }
    }
}

impl Default for Stimme {
    fn default() -> Self {
        Self {
            klang: None,
            spur: 0,
            ton: 0,
            alter: 0,
            take: false,
            verdraengt: false,
            zone: 0,
            pos: 0.0,
            basis: 1.0,
            versatz: 0.0,
            versatz_faktor: 1.0,
            gain: 0.0,
            rest: 0,
            phase: Phase::Aus,
            huelle: 1.0,
            ausrate: 48_000,
            locks: Locks::default(),
            filter: Filter::default(),
            filter_ist: f32::NAN,
            form_freq_ist: f32::NAN,
            form_reso_ist: f32::NAN,
            abkling: 1.0,
            ende: f64::INFINITY,
            gekuerzt: false,
            ein_rest: 0,
            ein_gesamt: 0,
            drive: 0.0,
            drive_vierfach: [crate::fuzz::Vierfach::default(); 2],
            drive_an: false,
            drive_einlauf: None,
            bitcrush: 0.0,
            crush: Crush::default(),
            ausklang: 0.0,
            release_kurve: false,
            frames: 0,
            cent: 0.0,
            gain_faktor: 1.0,
            pan: 0.0,
            form_filter: Filter::default(),
            lfo: Lfo::default(),
            korn_an: false,
            koerner: Koerner::default(),
            korn_alle: 1,
            korn_naechstes: 0,
            korn_laenge: 1,
            korn_mitte: 0.0,
            korn_streu: 0.0,
            korn_pegel: 1.0,
            korn_zufall: 1,
            ton_start: 0.0,
            ton_frames: 1,
            ton_kurve: 0.0,
            schleife: None,
            blende: 0,
            zufall_okt: 0.0,
            stimm: crate::stimmfx::StimmZustand::default(),
        }
    }
}

/// Anschlag einer Note.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Anschlag {
    pub spur: usize,
    pub ton: u8,
    pub velo: u8,
    /// Notenlänge in Frames; `None` = bis `loslassen()` (Pad gehalten), höchstens `HALTE_GRENZE_S`. Bei Drum-Teilen
    /// (`perkussiv`) heißt `None` „voll ausklingen“, `Some` „nach dieser Länge kürzen“.
    pub dauer: Option<u64>,
}

impl Stimme {
    pub fn aktiv(&self) -> bool {
        self.phase != Phase::Aus
    }

    /// Läuft noch ohne Ausblende (für einstimmige Spuren: die Note, an die angeschlossen wird).
    pub fn haelt(&self) -> bool {
        self.phase == Phase::Spielt
    }

    fn rate_fuer(z: &Zone, ton: u8, ausrate: u32) -> f64 {
        z.rate as f64 / ausrate as f64 * 2f64.powf((ton as f64 - z.midi as f64) / 12.0)
    }

    /// Belegt die Stimme neu. `klang` ist ein Klon des Spur-Klangs (nur ein Zähler, keine Speicheranforderung);
    /// den alten Klang gibt der Motor vorher über die Müll-Warteschlange zurück.
    pub fn anschlagen(&mut self, klang: Arc<Klang>, a: Anschlag, ausrate: u32, alter: u64) {
        let Some(zone) = klang.zone_fuer(a.ton) else {
            self.phase = Phase::Aus;
            return;
        };
        let z = &klang.zonen[zone];
        self.basis = if klang.perkussiv {
            // Drum- und FX-Teile klingen in Originalhöhe; der TONHÖHE-Lock (Lauf 4) schickt 60 ± Halbtöne.
            // Bei Ton 60 ist der Faktor genau 1 (bitgleich wie vorher).
            z.rate as f64 / ausrate as f64 * 2f64.powf((a.ton as f64 - 60.0) / 12.0)
        } else {
            Self::rate_fuer(z, a.ton, ausrate)
        };
        // Drum-Schlag ohne Länge: Einmal-Schlag bis zum Dateiende. Mit Länge (Willi, Lauf 2): endet nach der Länge
        // mit dem Kit-Ausklang (P-5/P-6) — so wird er knackiger.
        self.rest = match (klang.perkussiv, a.dauer) {
            (true, None) => u64::MAX,
            (true, Some(d)) => d,
            (false, d) => d.unwrap_or((HALTE_GRENZE_S * ausrate as f32) as u64),
        };
        if klang.schlag_808 {
            self.versatz = SCHLAG_808_HALBTOENE;
            // Exponentiell: nach 45 ms sind 5 Zeitkonstanten vorbei (< 1 % der Abweichung).
            self.versatz_faktor = (-5.0 / (SCHLAG_808_S * ausrate as f32)).exp();
        } else {
            self.versatz = 0.0;
            self.versatz_faktor = 1.0;
        }
        let ende = z.frames() as f64;
        self.zone = zone;
        self.klang = Some(klang);
        self.spur = a.spur;
        self.ton = a.ton;
        self.alter = alter;
        self.pos = 0.0;
        self.gain = anschlag(a.velo);
        self.phase = Phase::Spielt;
        self.verdraengt = false;
        self.huelle = 1.0;
        self.ausrate = ausrate;
        self.locks = Locks::default();
        self.filter.leeren();
        self.filter_ist = f32::NAN;
        self.form_freq_ist = f32::NAN;
        self.form_reso_ist = f32::NAN;
        self.abkling = 1.0;
        self.ende = ende;
        self.gekuerzt = false;
        self.ein_rest = 0;
        self.ein_gesamt = 0;
        self.drive = 0.0;
        self.drive_vierfach = [crate::fuzz::Vierfach::default(); 2];
        self.drive_an = false;
        self.drive_einlauf = None;
        self.bitcrush = 0.0;
        self.crush.leeren();
        self.ausklang = self.klang.as_ref().map_or(0.0, |k| k.ausklang);
        self.release_kurve = false;
        self.frames = 0;
        self.cent = 0.0;
        self.gain_faktor = 1.0;
        self.pan = 0.0;
        self.form_filter.leeren();
        self.lfo = Lfo::default();
        self.korn_an = false;
        self.koerner.leeren();
        self.ton_start = 0.0;
        self.schleife = self
            .klang
            .as_ref()
            .and_then(|k| k.zonen.get(zone))
            .and_then(|z| z.schleife);
        self.blende = 0;
        self.zufall_okt = 0.0;
        self.stimm.anschlag();
    }

    /// ZUFALL (A6; Vorbild Elektron „Random“ je Trig): direkt nach `form` — Tonhöhe, Lautstärke, Start (später im Sample;
    /// mit GRANULAR die Position der Körner), Filter. Ohne Zufall unberührt.
    pub fn zufall(&mut self, z: Zufall) {
        if z == Zufall::default() {
            return;
        }
        let Some(klang) = self.klang.as_ref() else {
            return;
        };
        let frames = klang.zonen[self.zone].frames() as f64;
        if z.halbtoene != 0.0 {
            self.basis *= 2f64.powf(z.halbtoene as f64 / 12.0);
        }
        if z.pegel_db != 0.0 {
            self.gain *= 10f32.powf(z.pegel_db / 20.0);
        }
        if z.start > 0.0 {
            let weiter = z.start as f64 * frames;
            if self.korn_an {
                self.korn_mitte = (self.korn_mitte + weiter).min((frames - 1.0).max(0.0));
            } else {
                self.pos = (self.pos + weiter)
                    .min((self.ende - 1.0).max(0.0))
                    .min((frames - 1.0).max(0.0));
            }
        }
        self.zufall_okt = z.filter_okt;
    }

    /// FORMEN (Lauf 9, T10; vorher Kit-Editor für Einmal-Schläge), direkt nach `anschlagen`: Ausschnitt START/LÄNGE
    /// (nur ohne Schleife — ein gehaltener Ton bleibt in seiner Schleife), Einblende (ATTACK), RELEASE, DRIVE und
    /// BITCRUSH, seit Lauf 13 GRANULAR. Die Grundstellung ändert nichts (Beginn 0, Ende = Dateiende, keine Einblende,
    /// Ausklang des Klangs, DICHTE 0). `saat` = Zufall dieser Note (Seed des Projekts, Spur, Ton, Frame).
    pub fn form(&mut self, k: &Form, saat: u32) {
        let Some(klang) = self.klang.as_ref() else {
            return;
        };
        let zone = &klang.zonen[self.zone];
        // SCHLEIFE (A5; Vorbild Sampler-Loop an MPC/Digitakt mit Crossfade): WIE KLANG behält die Schleife des Instruments,
        // AUS spielt bis zum Ende der Datei, AN schleift START … START + LÄNGE mit ÜBERBLENDEN (bis zur halben Schleife).
        match k.schleife {
            SchleifeArt::WieKlang => {}
            SchleifeArt::Aus => self.schleife = None,
            SchleifeArt::An => {
                let n = zone.frames();
                let laenge =
                    ((k.schleife_laenge as f64 * n as f64) as usize).max(SCHLEIFE_MIN_FRAMES);
                let ende = ((k.schleife_start as f64 * n as f64) as usize + laenge).min(n);
                let anfang = ende.saturating_sub(laenge);
                if ende > anfang + 1 {
                    self.blende = ((k.schleife_blende * 0.5 * (ende - anfang) as f32) as usize)
                        .min((ende - anfang) / 2);
                    self.schleife = Some((anfang + self.blende, ende));
                } else {
                    self.schleife = None;
                }
            }
        }
        // Ein Einmal-Schlag in einer Schleife hat kein Dateiende mehr: ohne Länge (Drum-Step LÄNGE 0, Pad) klingt er so
        // lange wie ohne Schleife und dann mit dem Ausklang aus; ein Pad endet schon beim Loslassen (`loslassen`).
        // Gegenprüfung Lauf 13, Befund 2: vorher bis 10 s nach dem Loslassen.
        if self.schleife.is_some() && self.rest == u64::MAX {
            self.rest = ((zone.frames() as f64 - self.pos).max(1.0) / self.basis) as u64;
        }
        if self.schleife.is_none() {
            let frames = zone.frames() as f64;
            if k.start > 0.0 {
                self.pos = (k.start as f64 * frames).floor();
            }
            if k.laenge < 1.0 {
                self.ende = (self.pos + (k.laenge as f64 * frames).max(1.0)).min(frames);
                self.gekuerzt = self.ende < frames;
            }
        }
        if k.attack_s > 0.0 {
            self.ein_gesamt = ((k.attack_s * self.ausrate as f32) as u32).max(1);
            self.ein_rest = self.ein_gesamt;
        }
        if let Some(r) = k.release_s {
            self.ausklang = r;
            self.release_kurve = true;
        }
        self.drive = k.drive;
        self.bitcrush = k.bitcrush;
        // TONHÖHE (A4; Vorbilder Pitch-Hüllkurve an Digitakt/Syntakt, 808-Kick): beginnt START Halbtöne versetzt und gleitet
        // in ZEIT mit KURVE zum Ton.
        if k.ton_start != 0.0 {
            self.ton_start = k.ton_start;
            self.ton_frames = ((k.ton_zeit_s * self.ausrate as f32) as u64).max(1);
            self.ton_kurve = k.ton_kurve;
        }
        if k.granular() {
            // GRANULAR (Vorbilder GR-1/S-4: POSITION, SIZE, DENSITY, SPRAY): Körner aus der Stelle POSITION (± STREUUNG),
            // KORNGRÖSSE lang, DICHTE je Sekunde, in der Tonhöhe der Note. Der Klang endet wie ohne Körner: am Notenende,
            // ein Einmal-Schlag nach seiner natürlichen Länge (sonst klänge eine Kick als Wolke ewig).
            let frames = zone.frames() as f64;
            let rate = self.ausrate as f32;
            self.korn_an = true;
            self.korn_mitte = (k.korn_pos as f64 * frames).min((frames - 1.0).max(0.0));
            self.korn_streu = k.korn_streuung as f64 * KORN_STREUUNG_ANTEIL * frames;
            self.korn_laenge = ((k.korn_groesse_s * rate) as usize).max(1);
            // Höchstens so dicht, dass alle Körner Platz haben (Gegenprüfung Lauf 13, Befund 1: sonst entstanden sie
            // gebündelt am Anfang jeder Kornlänge, dann eine Lücke — mehr DICHTE machte leiser und pumpte). Der
            // Abstand schwankt je Korn um ±20 %: in festem Abstand löschten sich gleiche Körner gegenseitig aus
            // (Kammfilter, bis −19 dB bei 100 ms × 100/s ohne STREUUNG).
            self.korn_alle = ((rate / k.korn_dichte) as u64)
                .max((self.korn_laenge / (KOERNER_JE_STIMME - 1)) as u64)
                .max(1);
            self.korn_naechstes = 0;
            // Überlappung o: die Körner liegen phasenverschieden übereinander und addieren sich nach ihrer Leistung
            // (Hann² im Mittel 0,375) — so laut wie der Klang selbst, sobald sie sich überlappen.
            let o = (self.korn_laenge as f32 / self.korn_alle as f32).min(KOERNER_JE_STIMME as f32);
            self.korn_pegel = 1.0 / (0.375 * o).max(1.0).sqrt();
            self.korn_zufall = saat | 1;
            self.gekuerzt = false;
            if self.rest == u64::MAX {
                self.rest = ((frames - self.pos).max(1.0) / self.basis) as u64;
            }
        }
    }

    /// Klingende Körner (für Tests und die Last-Messung).
    pub fn koerner_klingend(&self) -> usize {
        self.koerner.klingend()
    }

    /// Frames der Einblende (ATTACK); 0 = keine. DECAY beginnt erst danach.
    pub fn einblende(&self) -> u64 {
        self.ein_gesamt as u64
    }

    /// UNISON: um `cent` verstimmen (die Gleit-Rechnung behält es) und `gain` anpassen.
    pub fn verstimmen(&mut self, cent: f32, gain: f32) {
        self.cent = cent;
        self.basis *= 2f64.powf(cent as f64 / 1200.0);
        self.gain_faktor = gain;
        self.gain *= gain;
    }

    /// Gleiten (P-8): ohne neuen Anschlag exponentiell auf den neuen Ton; die Stützstelle bleibt die der ersten
    /// Note der Kette (ein Wechsel mitten im Rutsch knackt).
    pub fn gleiten(&mut self, a: Anschlag, dauer_s: f32) {
        let Some(klang) = self.klang.as_ref() else {
            return;
        };
        let z = &klang.zonen[self.zone];
        let alt = self.ton as f32 + self.versatz;
        self.basis = Self::rate_fuer(z, a.ton, self.ausrate) * 2f64.powf(self.cent as f64 / 1200.0);
        self.versatz = alt - a.ton as f32;
        let frames = (dauer_s.clamp(0.060, 0.500) * self.ausrate as f32).max(1.0);
        self.versatz_faktor = (-5.0 / frames).exp();
        self.ton = a.ton;
        self.gain = anschlag(a.velo) * self.gain_faktor;
        self.rest = a
            .dauer
            .unwrap_or((HALTE_GRENZE_S * self.ausrate as f32) as u64);
    }

    /// Notenende: Ausklang des Instruments (P-5). Einmal-Schläge laufen weiter bis zum Dateiende.
    /// Ein Einmal-Schlag in einer Schleife (SCHLEIFE AN, Lauf 13) endet ebenso, sonst liefe er weiter.
    pub fn loslassen(&mut self) {
        if let (Phase::Spielt, Some(k)) = (self.phase, self.klang.as_ref())
            && (!k.perkussiv || self.schleife.is_some())
        {
            let gesamt = ((self.ausklang * self.ausrate as f32) as u32).max(1);
            self.phase = Phase::Blende {
                rest: gesamt,
                gesamt,
                start: self.huelle,
                kurve: self.release_kurve,
            };
        }
    }

    /// Lesestelle in Frames der Zone.
    pub fn position(&self) -> f64 {
        self.pos
    }

    /// Lauf 16 (B34, Regel 8) und V2 (Willi 2026-11-16, OFFSET): Eine gerade angeschlagene Take-Stimme liest ab `pos`
    /// (Frames der Zone). Positiv = setzt mitten im Take ein (Take-Wechsel während der Wiedergabe, Versatz nach vorn) mit
    /// kurzer Einblende gegen den Knacks; negativ = erst so viele Frames Stille, dann der Take (Versatz nach hinten). Liegt
    /// `pos` hinter dem Ende, endet die Stimme beim nächsten Rechnen.
    pub fn beginn_bei(&mut self, pos: f64, einblende_s: f32) {
        self.pos = pos;
        if pos > 0.0 {
            self.ein_gesamt = ((einblende_s * self.ausrate as f32) as u32).max(1);
            self.ein_rest = self.ein_gesamt;
        }
    }

    /// Schnelle Ausblende über `s` Sekunden (Stopp, Abschneiden einer einstimmigen Note).
    pub fn ausblenden(&mut self, s: f32) {
        if self.phase == Phase::Aus {
            return;
        }
        let gesamt = ((s * self.ausrate as f32) as u32).max(1);
        let laufend = match self.phase {
            Phase::Blende { rest, .. } => rest,
            _ => u32::MAX,
        };
        if gesamt < laufend {
            self.phase = Phase::Blende {
                rest: gesamt,
                gesamt,
                start: self.huelle,
                kurve: false,
            };
        }
    }

    /// Sofort aus. Gibt den Klang zurück, damit der Motor ihn außerhalb des Audio-Threads freigeben lässt.
    pub fn freigeben(&mut self) -> Option<Arc<Klang>> {
        self.phase = Phase::Aus;
        self.verdraengt = false;
        self.klang.take()
    }

    #[inline]
    fn wert(z: &Zone, i: i64, kanal: usize, schleife: Option<(usize, usize)>) -> f32 {
        let mut i = i;
        if let Some((s, e)) = schleife
            && i >= e as i64
        {
            i = s as i64 + (i - e as i64) % (e - s) as i64;
        }
        if i < 0 || i as usize >= z.frames() {
            return 0.0;
        }
        z.wert(i as usize, kanal)
    }

    /// Rechnet `out.len() / 2` Stereo-Frames dazu (addierend), mal `pegel`. Gibt `Some(k)` zurück, wenn die
    /// Stimme dabei fertig geworden ist: Nur die ersten `k` Frames gehören ihr (Lauf 7, T1 — der Motor rechnet
    /// Filter und Summe genau bis dahin, damit das Ende nicht davon abhängt, wo ein Block endet).
    pub fn rendern(&mut self, out: &mut [f32], pegel: f32) -> Option<usize> {
        self.rendern_mit(out, pegel, None)
    }

    /// Wie `rendern`; auf einem Take (Klang mit Tonspur) rechnen dazu die Stimm-Effekte der Spur (Lauf 17, `stimm`) — sie
    /// lesen den Take an der Lesestelle voraus. Ohne Effekt bleibt jeder Wert genau der des Takes (bitgleich).
    pub fn rendern_mit(
        &mut self,
        out: &mut [f32],
        pegel: f32,
        stimm: Option<crate::stimmfx::StimmEingang>,
    ) -> Option<usize> {
        let Some(klang) = self.klang.as_ref() else {
            self.phase = Phase::Aus;
            return Some(0);
        };
        let z = &klang.zonen[self.zone];
        let schleife = self.schleife;
        let blende = self.blende;
        let frames = z.frames() as f64;
        let stimm = stimm.zip(klang.tonspur.as_deref());
        for (nr, frame) in out.as_chunks_mut::<2>().0.iter_mut().enumerate() {
            if self.phase == Phase::Aus {
                return Some(nr);
            }
            // Notenende erreicht → Ausklang.
            if self.rest == 0 {
                self.rest = u64::MAX;
                if self.phase == Phase::Spielt {
                    let gesamt = ((self.ausklang * self.ausrate as f32) as u32).max(1);
                    self.phase = Phase::Blende {
                        rest: gesamt,
                        gesamt,
                        start: self.huelle,
                        kurve: self.release_kurve,
                    };
                }
            } else if self.rest != u64::MAX {
                self.rest -= 1;
            }
            let mut letzter = false;
            if let Phase::Blende {
                rest,
                gesamt,
                start,
                kurve,
            } = self.phase
            {
                self.huelle = if kurve {
                    // B7: −60 dB nach `gesamt` Frames, der letzte Frame endet bei 0.
                    if rest <= 1 {
                        0.0
                    } else {
                        start * (-6.907_755 * (gesamt - rest) as f32 / gesamt as f32).exp()
                    }
                } else {
                    start * rest as f32 / gesamt as f32
                };
                letzter = rest <= 1;
                self.phase = Phase::Blende {
                    rest: rest.saturating_sub(1),
                    gesamt,
                    start,
                    kurve,
                };
            }
            // FORMEN · LÄNGE: gekürztes Ende — rechtzeitig ausblenden, damit der Schnitt nicht knackt.
            if self.gekuerzt
                && self.phase == Phase::Spielt
                && self.pos + self.basis * (ENDE_AUSBLENDE_S * self.ausrate as f32) as f64
                    >= self.ende
            {
                let gesamt = ((ENDE_AUSBLENDE_S * self.ausrate as f32) as u32).max(1);
                self.phase = Phase::Blende {
                    rest: gesamt,
                    gesamt,
                    start: self.huelle,
                    kurve: false,
                };
            }
            // Tonhöhe: Grundrate, dazu der abklingende Versatz (Gleiten, 808-Anschlag).
            let mut rate = if self.versatz != 0.0 {
                self.versatz *= self.versatz_faktor;
                if self.versatz.abs() < 1e-3 {
                    self.versatz = 0.0;
                }
                self.basis * 2f64.powf(self.versatz as f64 / 12.0)
            } else {
                self.basis
            };
            // FORMEN · BEWEGUNG auf die Tonhöhe: bis zu ±1 Oktave (ohne LFO unberührt — bitgleich).
            if self.lfo.ton {
                let mut w = self.lfo.wert(self.frames) as f64;
                // F27: Vibrato blendet nach dem Anschlag ein (ohne Einblende unberührt — bitgleich).
                if self.frames < self.lfo.einblende {
                    w *= self.frames as f64 / self.lfo.einblende as f64;
                }
                rate *= 2f64.powf(w);
            }
            // FORMEN · TONHÖHE: Versatz am Frame seit dem Anschlag (ohne START unberührt — bitgleich).
            if self.ton_start != 0.0 && self.frames < self.ton_frames {
                let rest = ton_rest(self.frames as f32 / self.ton_frames as f32, self.ton_kurve);
                rate *= 2f64.powf((self.ton_start * rest) as f64 / 12.0);
            }
            let mut g = self.gain * self.huelle * pegel;
            // ATTACK: linear einblenden (ohne Einblende bleibt `g` unberührt — bitgleich).
            if self.ein_rest > 0 {
                g *= 1.0 - self.ein_rest as f32 / self.ein_gesamt as f32;
                self.ein_rest -= 1;
            }
            if self.korn_an {
                // GRANULAR: etwa alle `korn_alle` Frames seit dem Anschlag ein neues Korn (am Frame gezählt, nicht am
                // Block; der Abstand schwankt ±20 % aus der Saat der Note).
                if self.frames >= self.korn_naechstes {
                    let j = wuerfeln(&mut self.korn_zufall);
                    self.korn_naechstes =
                        self.frames + ((self.korn_alle as f64 * (1.0 + 0.2 * j)) as u64).max(1);
                    let r = wuerfeln(&mut self.korn_zufall);
                    let start =
                        (self.korn_mitte + r * self.korn_streu).clamp(0.0, (frames - 1.0).max(0.0));
                    self.koerner.saeen(start, rate, self.korn_laenge);
                }
                let y = self
                    .koerner
                    .frame(g * self.korn_pegel, |ort, kanal| linear(z, ort, kanal));
                frame[0] += y[0];
                frame[1] += y[1];
            } else {
                // Vier-Punkt-Hermite-Interpolation.
                let i = self.pos.floor();
                let t = (self.pos - i) as f32;
                let i = i as i64;
                let mut v = [0f32; 2];
                for (kanal, w) in v.iter_mut().enumerate() {
                    let xm1 = Self::wert(z, i - 1, kanal, schleife);
                    let x0 = Self::wert(z, i, kanal, schleife);
                    let x1 = Self::wert(z, i + 1, kanal, schleife);
                    let x2 = Self::wert(z, i + 2, kanal, schleife);
                    let c1 = 0.5 * (x1 - xm1);
                    let c2 = xm1 - 2.5 * x0 + 2.0 * x1 - 0.5 * x2;
                    let c3 = 0.5 * (x2 - xm1) + 1.5 * (x0 - x1);
                    *w = ((c3 * t + c2) * t + c1) * t + x0;
                }
                // Lauf 17: Stimm-Effekte ändern die Mitte; der Unterschied der Kanäle (Stereo-Take) bleibt. Die zweite
                // Stimme der HARMONIE liegt links und rechts daneben (H1).
                if let Some((e, ts)) = stimm {
                    let x = (v[0] + v[1]) * 0.5;
                    let f = e.frame + nr as u64;
                    let y = self.stimm.frame(z, ts, (self.pos, rate, f), &e, x);
                    if y != [x; 2] {
                        v[0] += y[0] - x;
                        v[1] += y[1] - x;
                    }
                }
                for (ziel, w) in frame.iter_mut().zip(v) {
                    *ziel += w * g;
                }
                // SCHLEIFE · ÜBERBLENDEN: in den letzten `blende` Frames vor dem Ende ausblenden und den Anfang der Schleife
                // (dieselbe Stelle eine Schleifenlänge früher) einblenden; am Ende geht es dort nahtlos weiter.
                if let Some((wieder, ende)) = schleife
                    && blende > 0
                    && self.pos >= (ende - blende) as f64
                {
                    let w = ((self.pos - (ende - blende) as f64) / blende as f64).min(1.0) as f32;
                    let frueher = self.pos - (ende - wieder) as f64;
                    for (kanal, ziel) in frame.iter_mut().enumerate() {
                        let alt = hermite(z, self.pos, kanal, schleife);
                        let neu = hermite(z, frueher, kanal, schleife);
                        // C2 (Effekt-Prüfung, Willi 2026-11-30): leistungsgleich statt gerade überblenden — vorher
                        // sackte der Pegel an der Naht um 3 bis 5 dB ab.
                        let (aus, ein) = (
                            (w * std::f32::consts::FRAC_PI_2).cos(),
                            (w * std::f32::consts::FRAC_PI_2).sin(),
                        );
                        *ziel += (neu * ein + alt * aus - alt) * g;
                    }
                }
            }
            self.frames += 1;
            self.pos += rate;
            if letzter {
                self.phase = Phase::Aus;
                return Some(nr + 1);
            }
            match schleife {
                Some((s, e)) if self.pos >= e as f64 => self.pos -= (e - s) as f64,
                // Körner lesen selbst; ihr Klang endet am Notenende bzw. nach der natürlichen Länge (`rest`).
                None if !self.korn_an && (self.pos >= frames || self.pos >= self.ende) => {
                    self.phase = Phase::Aus;
                    return Some(nr + 1);
                }
                _ => {}
            }
        }
        None
    }
}

/// Zufall −1 … +1 (xorshift aus der Saat der Note, je Aufruf fortgeschrieben; keine Laufzeit-Uhr).
fn wuerfeln(zustand: &mut u32) -> f64 {
    let mut x = *zustand;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    *zustand = x;
    x as f64 / u32::MAX as f64 * 2.0 - 1.0
}

/// Vier-Punkt-Hermite an einer beliebigen Stelle (wie im Klangweg; für die Überblende der Schleife).
#[inline]
pub(crate) fn hermite(z: &Zone, ort: f64, kanal: usize, schleife: Option<(usize, usize)>) -> f32 {
    let i = ort.floor();
    let t = (ort - i) as f32;
    let i = i as i64;
    let xm1 = Stimme::wert(z, i - 1, kanal, schleife);
    let x0 = Stimme::wert(z, i, kanal, schleife);
    let x1 = Stimme::wert(z, i + 1, kanal, schleife);
    let x2 = Stimme::wert(z, i + 2, kanal, schleife);
    let c1 = 0.5 * (x1 - xm1);
    let c2 = xm1 - 2.5 * x0 + 2.0 * x1 - 0.5 * x2;
    let c3 = 0.5 * (x2 - xm1) + 1.5 * (x0 - x1);
    ((c3 * t + c2) * t + c1) * t + x0
}

/// Lineare Interpolation an einer beliebigen Stelle ohne Schleife (Körner lesen das Sample, wie es ist; außerhalb still).
/// Linear statt Hermite wie im Klangweg: Körner sind kurz und gefenstert, und mit 8 Körnern je Stimme kostete Hermite im
/// schlimmsten Fall 38 % statt 27 % Echtzeit (Mac, `examples/last.rs`).
#[inline]
fn linear(z: &Zone, ort: f64, kanal: usize) -> f32 {
    if ort < 0.0 {
        return 0.0;
    }
    let i = ort.floor();
    let t = (ort - i) as f32;
    let i = i as usize;
    if i + 1 >= z.frames() {
        return 0.0;
    }
    let a = z.wert(i, kanal);
    let b = z.wert(i + 1, kanal);
    a + (b - a) * t
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn anschlag_liegt_auf_den_drei_stufen_aus_p4() {
        assert!((anschlag(127) - 1.0).abs() < 1e-6);
        assert!((anschlag(106) - 0.70).abs() < 0.01);
        assert!((anschlag(80) - 0.40).abs() < 0.01);
        // stufenlos: jeder Schritt ändert die Lautstärke
        assert!(anschlag(81) > anschlag(80));
    }

    fn sinus_klang(schleife: bool, ausklang: f32) -> Arc<Klang> {
        let n = 4410;
        let mut daten = Vec::with_capacity(n * 2);
        for i in 0..n {
            let s = (i as f32 * 440.0 * std::f32::consts::TAU / 44_100.0).sin();
            daten.extend_from_slice(&[s, s]);
        }
        Arc::new(Klang {
            id: "sinus".into(),
            zonen: vec![Zone {
                mono: false,
                midi: 69,
                rate: 44_100,
                daten,
                schleife: schleife.then_some((0, n)),
            }],
            ausklang,
            einstimmig: false,
            perkussiv: false,
            schlag_808: false,
            oberster_ton: None,
            tonspur: None,
        })
    }

    fn hoeren(s: &mut Stimme, frames: usize) -> Vec<f32> {
        let mut out = vec![0.0; frames * 2];
        s.rendern(&mut out, 1.0);
        out
    }

    /// Mono-Klänge liegen einfach im Speicher (`Zone::sparsam`): Wert für Wert derselbe Klang wie doppelt gehalten — mit
    /// und ohne Schleife, in Originalhöhe und transponiert (Interpolation), auch bei anderer Ausgaberate.
    #[test]
    fn einfach_gehaltenes_mono_klingt_bitgleich() {
        for schleife in [false, true] {
            let doppelt = sinus_klang(schleife, 0.2);
            let mut k = (*doppelt).clone();
            k.zonen = k.zonen.into_iter().map(Zone::sparsam).collect();
            assert!(k.zonen[0].mono);
            assert_eq!(k.zonen[0].daten.len() * 2, doppelt.zonen[0].daten.len());
            assert_eq!(k.zonen[0].frames(), doppelt.zonen[0].frames());
            let einfach = Arc::new(k);
            for (ton, rate) in [(69, 44_100), (57, 44_100), (76, 48_000), (81, 48_000)] {
                let anschlag = || Anschlag {
                    spur: 0,
                    ton,
                    velo: 100,
                    dauer: Some(20_000),
                };
                let (mut s1, mut s2) = (Stimme::default(), Stimme::default());
                s1.anschlagen(doppelt.clone(), anschlag(), rate, 1);
                s2.anschlagen(einfach.clone(), anschlag(), rate, 1);
                let (a, b) = (hoeren(&mut s1, 30_000), hoeren(&mut s2, 30_000));
                assert!(a.iter().any(|&x| x != 0.0), "klingt");
                assert!(
                    a.iter().zip(&b).all(|(x, y)| x.to_bits() == y.to_bits()),
                    "Ton {ton}, Rate {rate}, Schleife {schleife}"
                );
            }
        }
    }

    #[test]
    fn ohne_schleife_endet_die_note_am_dateiende() {
        let mut s = Stimme::default();
        let a = Anschlag {
            spur: 0,
            ton: 69,
            velo: 127,
            dauer: None,
        };
        s.anschlagen(sinus_klang(false, 0.3), a, 44_100, 1);
        hoeren(&mut s, 4000);
        assert!(s.aktiv());
        hoeren(&mut s, 500);
        assert!(!s.aktiv(), "nach 4410 Frames ist die Datei zu Ende");
    }

    #[test]
    fn mit_schleife_klingt_sie_bis_zum_notenende_und_dann_den_ausklang() {
        let mut s = Stimme::default();
        let a = Anschlag {
            spur: 0,
            ton: 69,
            velo: 127,
            dauer: Some(44_100),
        };
        s.anschlagen(sinus_klang(true, 0.1), a, 44_100, 1);
        let lauf = hoeren(&mut s, 44_100);
        assert!(
            lauf[88_000].abs() + lauf[87_990].abs() > 0.1,
            "klingt nach 1 s noch (Schleife)"
        );
        hoeren(&mut s, 4_000);
        assert!(s.aktiv(), "im Ausklang");
        hoeren(&mut s, 500);
        assert!(!s.aktiv(), "nach 0,1 s Ausklang aus");
    }

    #[test]
    fn oktave_hoeher_spielt_doppelt_so_schnell() {
        let mut s = Stimme::default();
        let a = Anschlag {
            spur: 0,
            ton: 81,
            velo: 127,
            dauer: None,
        };
        s.anschlagen(sinus_klang(false, 0.3), a, 44_100, 1);
        hoeren(&mut s, 2_000);
        assert!(s.aktiv());
        hoeren(&mut s, 300);
        assert!(
            !s.aktiv(),
            "4410 Frames bei doppelter Rate sind nach 2205 vorbei"
        );
    }

    #[test]
    fn gleiten_aendert_die_tonhoehe_ohne_neuen_anschlag() {
        let mut s = Stimme::default();
        let a = Anschlag {
            spur: 0,
            ton: 69,
            velo: 127,
            dauer: None,
        };
        s.anschlagen(sinus_klang(true, 0.3), a, 44_100, 1);
        hoeren(&mut s, 100);
        let pos_vorher = s.pos;
        s.gleiten(Anschlag { ton: 81, ..a }, 0.1);
        assert!(
            (s.versatz + 12.0).abs() < 1e-4,
            "startet auf der alten Höhe"
        );
        hoeren(&mut s, 4_410 * 2);
        assert_eq!(s.versatz, 0.0, "nach 0,2 s angekommen");
        assert!(s.pos != pos_vorher);
        assert!((s.basis - 2.0).abs() < 1e-9);
    }

    fn rampe_klang() -> Arc<Klang> {
        // Sägezahn 0 → 1 über 4410 Frames: jede Schleife über einen Teil davon springt am Ende hart zurück.
        let n = 4410;
        let mut daten = Vec::with_capacity(n * 2);
        for i in 0..n {
            let x = i as f32 / n as f32;
            daten.extend_from_slice(&[x, x]);
        }
        Arc::new(Klang {
            id: "rampe".into(),
            zonen: vec![Zone {
                mono: false,
                midi: 69,
                rate: 44_100,
                daten,
                schleife: None,
            }],
            ausklang: 0.05,
            einstimmig: false,
            perkussiv: false,
            schlag_808: false,
            oberster_ton: None,
            tonspur: None,
        })
    }

    fn mit_form(k: Arc<Klang>, f: Form, dauer: Option<u64>) -> Stimme {
        let mut s = Stimme::default();
        s.anschlagen(
            k,
            Anschlag {
                spur: 0,
                ton: 69,
                velo: 127,
                dauer,
            },
            44_100,
            1,
        );
        s.form(&f, 1);
        s
    }

    /// Nulldurchgänge (aufwärts) im linken Kanal = Schwingungen.
    fn schwingungen(d: &[f32]) -> usize {
        d.as_chunks::<2>()
            .0
            .windows(2)
            .filter(|w| w[0][0] <= 0.0 && w[1][0] > 0.0)
            .count()
    }

    #[test]
    fn tonhoehe_kurve_gerade_und_gebogen() {
        assert_eq!(ton_rest(0.0, 0.0), 1.0);
        assert!(
            (ton_rest(0.5, 0.0) - 0.5).abs() < 1e-6,
            "gerade: nach halber Zeit die Hälfte"
        );
        assert!(
            (ton_rest(0.5, 1.0) - 0.5f32.powi(8)).abs() < 1e-6,
            "stark gebogen: fast schon da"
        );
        assert_eq!(ton_rest(1.0, 0.5), 0.0);
        assert_eq!(ton_rest(2.0, 0.5), 0.0);
    }

    #[test]
    fn tonhoehe_start_eine_oktave_hoeher_gleitet_in_zeit_zum_ton() {
        let f = Form {
            ton_start: 12.0,
            ton_zeit_s: 0.2,
            ton_kurve: 0.0,
            ..Form::default()
        };
        let mut s = mit_form(sinus_klang(true, 0.3), f, Some(44_100));
        let anfang = hoeren(&mut s, 441); // 10 ms: fast eine Oktave höher
        let mitte = hoeren(&mut s, 8_379); // bis 0,2 s
        let danach = hoeren(&mut s, 4_410); // 100 ms auf dem Ton
        let hz = |d: &[f32]| schwingungen(d) as f32 / (d.len() / 2) as f32 * 44_100.0;
        assert!(
            (hz(&anfang) / 440.0 - 2.0).abs() < 0.15,
            "Anfang {} Hz",
            hz(&anfang)
        );
        assert!(
            (hz(&danach) - 440.0).abs() < 15.0,
            "danach {} Hz",
            hz(&danach)
        );
        assert!(
            hz(&mitte) > 500.0 && hz(&mitte) < 850.0,
            "unterwegs {} Hz",
            hz(&mitte)
        );
        // Negativ: von unten.
        let f = Form {
            ton_start: -24.0,
            ton_zeit_s: 0.5,
            ..Form::default()
        };
        let mut s = mit_form(sinus_klang(true, 0.3), f, Some(44_100));
        let anfang = hoeren(&mut s, 1_764); // 40 ms: noch etwa 22 Halbtöne tiefer (≈ 120 Hz)
        assert!(
            hz(&anfang) < 180.0,
            "zwei Oktaven tiefer: {} Hz",
            hz(&anfang)
        );
    }

    #[test]
    fn schleife_aus_spielt_bis_zum_dateiende_trotz_schleife_des_instruments() {
        let f = Form {
            schleife: SchleifeArt::Aus,
            ..Form::default()
        };
        let mut s = mit_form(sinus_klang(true, 0.1), f, Some(44_100));
        hoeren(&mut s, 4_000);
        assert!(s.aktiv());
        hoeren(&mut s, 500);
        assert!(
            !s.aktiv(),
            "AUS: nach 4410 Frames vorbei, obwohl der Klang eine Schleife hat"
        );
    }

    #[test]
    fn schleife_an_schleift_auch_einen_klang_ohne_schleife_bis_zum_notenende() {
        let f = Form {
            schleife: SchleifeArt::An,
            schleife_start: 0.25,
            schleife_laenge: 0.5,
            ..Form::default()
        };
        let mut s = mit_form(rampe_klang(), f, Some(22_050));
        let d = hoeren(&mut s, 20_000);
        assert!(s.aktiv(), "klingt weit über das Dateiende (4410) hinaus");
        // Nur Werte aus 25 % … 75 % der Rampe, nachdem die Schleife einmal erreicht ist.
        let spaet = &d[2 * 4_000..];
        assert!(
            spaet.iter().all(|&x| (0.24..=0.76).contains(&x)),
            "liest nur in der Schleife"
        );
        hoeren(&mut s, 2_050 + 2_300);
        assert!(!s.aktiv(), "endet nach Notenende und Ausklang");
    }

    #[test]
    fn schleife_ueberblenden_glaettet_die_naht() {
        let sprung = |blende: f32| {
            let f = Form {
                schleife: SchleifeArt::An,
                schleife_start: 0.2,
                schleife_laenge: 0.4,
                schleife_blende: blende,
                ..Form::default()
            };
            let mut s = mit_form(rampe_klang(), f, Some(30_000));
            let d = hoeren(&mut s, 20_000);
            d.as_chunks::<2>()
                .0
                .windows(2)
                .map(|w| (w[1][0] - w[0][0]).abs())
                .fold(0.0f32, f32::max)
        };
        let hart = sprung(0.0);
        let wenig = sprung(0.01);
        let mittel = sprung(0.2);
        let weich = sprung(1.0);
        assert!(
            hart > 0.3,
            "ohne Überblende springt die Säge zurück: {hart}"
        );
        assert!(weich < 0.01, "mit voller Überblende stetig: {weich}");
        // Stufenlos (FEHLER 110): je mehr ÜBERBLENDEN, desto länger die Blende — 1 % ist schon ein paar Frames weich.
        assert!(
            hart > wenig && wenig > mittel && mittel > weich,
            "{hart} > {wenig} > {mittel} > {weich}"
        );
    }
}
