//! Audio-Ausgang: cpal-Strom, in dessen Callback der Motor rechnet. Der Callback fordert keinen Speicher an
//! (im Debug-Build bewacht von `assert_no_alloc`), sperrt nichts und loggt nichts.
//!
//! Für die Anzeige auf Hörzeit (L9) merkt sich der Callback, wann der gerade gerechnete Block zu hören sein wird
//! (`playback` − `callback` aus cpal = Ausgabelatenz); `Uhr::gehoerte_position` rechnet daraus die Position, die
//! jetzt aus dem Lautsprecher kommt.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::time::Instant;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use motor::motor::{Motor, Status, Steuerung, neu};

/// Größter Block, den der Motor am Stück rechnet; größere Callbacks werden in Stücke geteilt.
const BLOCK: usize = 4096;

/// SETUP → AUDIO-PUFFER (Lauf 7, T16): gewünschte Puffergröße in Frames; gilt beim nächsten Aufbau des Stroms.
pub static WUNSCH_PUFFER: AtomicU32 = AtomicU32::new(128);

/// Erlaubte Stufen der SETUP-Liste (64, 128, 256, 512); alles andere ist kein gültiger Wunsch.
pub fn puffer_gueltig(frames: u32) -> Option<u32> {
    [64, 128, 256, 512].contains(&frames).then_some(frames)
}

/// Zeitbezug zwischen Audio-Thread und Anzeige.
#[derive(Debug)]
pub struct Uhr {
    start: Instant,
    /// Wann der zuletzt gerechnete Block hörbar wird, in ns seit `start`.
    hoerbar_ns: AtomicU64,
    pub rate: AtomicU32,
    pub puffer_frames: AtomicU32,
    pub latenz_us: AtomicU32,
    /// Letzter Callback, in ns seit `start` (Herzschlag: läuft der Strom wirklich?).
    puls_ns: AtomicU64,
    /// cpal hat einen Fehler gemeldet (Gerät weg, Strom ungültig).
    pub gestoert: AtomicBool,
    /// Lauf 16 (B34, Regel 7): Bezug zwischen Motor-Frames und Uhr für die Take-Aufnahme — Zeit des letzten Callbacks
    /// (ns seit `start`) und Motor-Frame an seinem Anfang. `bezug_ver` ist ungerade, solange geschrieben wird.
    bezug_ver: AtomicU64,
    bezug_ns: AtomicU64,
    bezug_frame: AtomicU64,
}

impl Uhr {
    fn neu() -> Self {
        Self {
            start: Instant::now(),
            puls_ns: AtomicU64::new(0),
            gestoert: AtomicBool::new(false),
            hoerbar_ns: AtomicU64::new(0),
            rate: AtomicU32::new(0),
            puffer_frames: AtomicU32::new(0),
            latenz_us: AtomicU32::new(0),
            bezug_ver: AtomicU64::new(0),
            bezug_ns: AtomicU64::new(0),
            bezug_frame: AtomicU64::new(0),
        }
    }

    /// Anfang der Uhr (ns-Zählung für Ausgang, Mikro und Take-Aufnahme).
    pub fn start(&self) -> Instant {
        self.start
    }

    /// Lauf 16: Zeit des letzten Callbacks (ns seit `start`) und Motor-Frame an seinem Anfang; `None` vor dem ersten.
    pub fn bezug(&self) -> Option<(f64, u64)> {
        for _ in 0..8 {
            let v = self.bezug_ver.load(Ordering::Acquire);
            if v % 2 == 1 {
                std::hint::spin_loop();
                continue;
            }
            let ns = self.bezug_ns.load(Ordering::Acquire);
            let frame = self.bezug_frame.load(Ordering::Acquire);
            if self.bezug_ver.load(Ordering::Acquire) == v {
                return (v > 0).then_some((ns as f64, frame));
            }
        }
        None
    }

    /// Millisekunden seit dem letzten Callback (Herzschlag des Stroms).
    pub fn still_seit_ms(&self) -> u64 {
        let jetzt = self.start.elapsed().as_nanos() as u64;
        jetzt.saturating_sub(self.puls_ns.load(Ordering::Acquire)) / 1_000_000
    }

    /// Position (Sechzehntel), die gerade zu hören ist.
    pub fn gehoerte_position(&self, status: &Status) -> f64 {
        hoerposition(
            status.position(),
            status.laeuft(),
            status.frames_je_step(),
            self.rate.load(Ordering::Relaxed),
            self.start.elapsed().as_nanos() as u64,
            self.hoerbar_ns.load(Ordering::Acquire),
        )
    }
}

/// Gehörte Position (L9): `pos_block` ist die Position am Anfang des zuletzt gerechneten Blocks, `hoerbar_ns` der
/// Zeitpunkt, an dem dieser Block aus dem Lautsprecher kommt (Callback-Zeit + Ausgabelatenz). Vorher ist er noch
/// nicht zu hören — die Anzeige steht dann um die Latenz hinter der Planzeit des Motors.
pub fn hoerposition(
    pos_block: f64,
    laeuft: bool,
    frames_je_step: f64,
    rate: u32,
    jetzt_ns: u64,
    hoerbar_ns: u64,
) -> f64 {
    if !laeuft {
        return pos_block;
    }
    let schritte =
        (jetzt_ns as f64 - hoerbar_ns as f64) / 1e9 * rate.max(1) as f64 / frames_je_step.max(1.0);
    (pos_block + schritte).max(0.0)
}

/// Ein laufender Strom. Fallenlassen beendet ihn (der Faden gibt den cpal-Strom frei).
pub struct Strom {
    auftrag: std::sync::mpsc::Sender<Auftrag>,
}

/// Was der Faden des Stroms außer dem Ende tun kann.
enum Auftrag {
    Ruhen,
    Weiter,
}

impl Strom {
    /// B75: Der Ausgang ruht (kein Callback, kein Ton), der Motor behält seinen Stand — für die Zeit im Hintergrund, in
    /// der nichts klingen soll. Mit laufendem Ausgang hielte iOS die App sonst wach, auch wenn sie nur Stille spielt.
    pub fn ruhen(&self) {
        let _ = self.auftrag.send(Auftrag::Ruhen);
    }

    /// Der Ausgang läuft wieder (zurück im Vordergrund oder PLAY vom Sperrbildschirm).
    pub fn weiter(&self) {
        let _ = self.auftrag.send(Auftrag::Weiter);
    }
}

/// Startet Audio-Ausgang und Motor. Gibt Steuerung, Uhr und den Strom zurück; der Strom lebt in einem eigenen
/// Faden (cpal-Ströme sind nicht auf jeder Plattform zwischen Fäden verschiebbar).
pub fn starten() -> Result<(Steuerung, Arc<Uhr>, Strom), String> {
    let uhr = Arc::new(Uhr::neu());
    let (tx, rx) = std::sync::mpsc::channel();
    let (auftrag_tx, auftrag_rx) = std::sync::mpsc::channel::<Auftrag>();
    let uhr2 = uhr.clone();
    std::thread::Builder::new()
        .name("audio".into())
        .spawn(move || {
            let ergebnis = strom_bauen(uhr2);
            match ergebnis {
                Ok((stream, steuerung)) => {
                    let _ = tx.send(Ok(steuerung));
                    // Läuft, bis der `Strom` fallengelassen wird (der Sender ist dann weg); dann endet der cpal-Strom mit
                    // diesem Faden. Ein Fehler beim Ruhen oder Weiterlaufen zeigt sich am Herzschlag: Der Wächter prüft
                    // den echten Zustand.
                    while let Ok(a) = auftrag_rx.recv() {
                        let ergebnis = match a {
                            Auftrag::Ruhen => stream.pause().map_err(|e| e.to_string()),
                            Auftrag::Weiter => stream.play().map_err(|e| e.to_string()),
                        };
                        if let Err(e) = ergebnis {
                            eprintln!("Audio-Strom: {e}");
                        }
                    }
                    drop(stream);
                }
                Err(e) => {
                    let _ = tx.send(Err(e));
                }
            }
        })
        .map_err(|e| e.to_string())?;
    let steuerung = rx.recv().map_err(|e| e.to_string())??;
    Ok((
        steuerung,
        uhr,
        Strom {
            auftrag: auftrag_tx,
        },
    ))
}

fn strom_bauen(uhr: Arc<Uhr>) -> Result<(cpal::Stream, Steuerung), String> {
    let host = cpal::default_host();
    let geraet = host.default_output_device().ok_or("kein Ausgabegerät")?;
    let vorgabe = geraet.default_output_config().map_err(|e| e.to_string())?;
    if vorgabe.sample_format() != cpal::SampleFormat::F32 {
        return Err(format!(
            "Sample-Format {:?} nicht unterstützt",
            vorgabe.sample_format()
        ));
    }
    let rate = vorgabe.sample_rate();
    let kanaele = vorgabe.channels() as usize;
    uhr.rate.store(rate, Ordering::Relaxed);
    let (steuerung, motor) = neu(rate);

    let mut config: cpal::StreamConfig = vorgabe.config();
    if let cpal::SupportedBufferSize::Range { min, max } = vorgabe.buffer_size() {
        let wunsch = WUNSCH_PUFFER.load(Ordering::Relaxed);
        config.buffer_size = cpal::BufferSize::Fixed(wunsch.clamp(*min, *max));
    }
    let uhr_f = uhr.clone();
    let fehler = move |e: cpal::Error| {
        eprintln!("Audio-Fehler: {e}");
        uhr_f.gestoert.store(true, Ordering::Release);
    };
    let strom = match geraet.build_output_stream(
        config,
        callback(motor, kanaele, uhr.clone()),
        fehler,
        None,
    ) {
        Ok(s) => s,
        Err(_) => {
            // Fester Puffer abgelehnt → Systemvorgabe. Der Motor ist im ersten Versuch verbraucht, darum neu.
            let (steuerung, motor) = neu(rate);
            let s = geraet
                .build_output_stream(
                    vorgabe.config(),
                    callback(motor, kanaele, uhr.clone()),
                    {
                        let uhr_f = uhr.clone();
                        move |e: cpal::Error| {
                            eprintln!("Audio-Fehler: {e}");
                            uhr_f.gestoert.store(true, Ordering::Release);
                        }
                    },
                    None,
                )
                .map_err(|e| e.to_string())?;
            s.play().map_err(|e| e.to_string())?;
            return Ok((s, steuerung));
        }
    };
    strom.play().map_err(|e| e.to_string())?;
    Ok((strom, steuerung))
}

fn callback(
    mut motor: Motor,
    kanaele: usize,
    uhr: Arc<Uhr>,
) -> impl FnMut(&mut [f32], &cpal::OutputCallbackInfo) + Send + 'static {
    // Vorab angelegt: der Callback selbst fordert keinen Speicher an.
    let mut stereo = vec![0.0f32; BLOCK * 2];
    move |daten: &mut [f32], info: &cpal::OutputCallbackInfo| {
        let ts = info.timestamp();
        let latenz = ts.playback.duration_since(ts.callback);
        let jetzt = uhr.start.elapsed();
        uhr.puls_ns
            .store(jetzt.as_nanos() as u64, Ordering::Release);
        uhr.hoerbar_ns
            .store((jetzt + latenz).as_nanos() as u64, Ordering::Release);
        uhr.latenz_us
            .store(latenz.as_micros() as u32, Ordering::Relaxed);
        let frames = daten.len() / kanaele.max(1);
        uhr.puffer_frames.store(frames as u32, Ordering::Relaxed);
        // Lauf 16: Bezug Motor-Frame ↔ Uhr (Seqlock, nur Atomics).
        uhr.bezug_ver.fetch_add(1, Ordering::AcqRel);
        uhr.bezug_ns
            .store(jetzt.as_nanos() as u64, Ordering::Release);
        uhr.bezug_frame.store(motor.frame(), Ordering::Release);
        uhr.bezug_ver.fetch_add(1, Ordering::AcqRel);
        // Im Release-Build ist `assert_no_alloc` wirkungslos (Voreinstellung der Bibliothek), im Debug-Build
        // bricht es bei jeder Speicheranforderung ab.
        assert_no_alloc::assert_no_alloc(|| {
            for stueck in daten.chunks_mut(BLOCK * kanaele.max(1)) {
                let n = stueck.len() / kanaele.max(1);
                let s = &mut stereo[..n * 2];
                motor.rendern(s);
                for (f, frame) in stueck.chunks_mut(kanaele.max(1)).enumerate() {
                    for (k, x) in frame.iter_mut().enumerate() {
                        *x = if k < 2 { s[f * 2 + k] } else { 0.0 };
                    }
                }
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use motor::bibliothek::{Bibliothek, alle_laden};
    use motor::motor::Befehl;
    use motor::sequencer::Step;
    use std::path::PathBuf;

    #[test]
    fn puffer_nur_die_stufen_der_setup_liste() {
        assert_eq!(puffer_gueltig(256), Some(256));
        assert_eq!(puffer_gueltig(100), None);
        assert_eq!(puffer_gueltig(0), None);
    }

    /// Lauf 7, T16 (braucht ein Ausgabegerät: `--ignored`): Der Wunsch aus SETUP → AUDIO-PUFFER kommt im Callback an.
    #[test]
    #[ignore]
    fn wunsch_puffer_wirkt_am_geraet() {
        for f in [256, 64] {
            WUNSCH_PUFFER.store(f, Ordering::Relaxed);
            let (_st, uhr, strom) = starten().expect("Ausgabegerät");
            std::thread::sleep(std::time::Duration::from_millis(300));
            assert_eq!(uhr.puffer_frames.load(Ordering::Relaxed), f);
            drop(strom);
        }
        WUNSCH_PUFFER.store(128, Ordering::Relaxed);
    }

    /// Braucht ein echtes Ausgabegerät (nicht in der GitHub-Prüfung): `cargo test -p groovebox -- --ignored`.
    /// Spielt 2 s Kick-Viertel bei 120 BPM und prüft die Anzeige auf Hörzeit (L9): Die gehörte Position folgt
    /// der vergangenen Zeit abzüglich der Ausgabelatenz, nicht der Planzeit des Motors.
    /// L9 ohne Gerät: Mit 100 ms Ausgabelatenz steht die Anzeige im Moment des Callbacks 100 ms (bei 120 BPM
    /// 0,8 Sechzehntel) hinter der Planzeit und erreicht die Blockposition genau, wenn der Block hörbar wird.
    /// Ohne den Latenz-Term wäre das Ergebnis 8,0 statt 7,2 — der Test kippt.
    #[test]
    fn anzeige_steht_um_die_ausgabelatenz_hinter_der_planzeit() {
        let fjs = 48_000.0 * 60.0 / (120.0 * 4.0); // 6000 Frames je Sechzehntel
        let callback = 5_000_000_000u64;
        let latenz = 100_000_000u64;
        let p = hoerposition(8.0, true, fjs, 48_000, callback, callback + latenz);
        assert!((p - 7.2).abs() < 1e-9, "{p}");
        let p = hoerposition(8.0, true, fjs, 48_000, callback + latenz, callback + latenz);
        assert!((p - 8.0).abs() < 1e-9, "{p}");
        assert_eq!(
            hoerposition(8.0, false, fjs, 48_000, 0, u64::MAX),
            8.0,
            "gestoppt: wo er steht"
        );
    }

    #[test]
    #[ignore]
    fn geraet_spielt_und_die_anzeige_folgt_der_hoerzeit() {
        let (mut st, uhr, _strom) = starten().expect("Audio-Ausgang");
        let bib = Bibliothek::oeffnen(
            &PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../assets/klaenge/instrumente"),
        )
        .expect("Verzeichnis");
        let k = alle_laden(&bib, &["fischer-tr808-kit/r808-kick".to_string()]).expect("Klang");
        st.senden(Befehl::Klang {
            teil: None,
            spur: 0,
            klang: k.values().next().cloned(),
        })
        .ok();
        st.senden(Befehl::Tempo(120.0)).ok();
        for i in [0, 4, 8, 12] {
            let step = Step {
                toene: 60.into(),
                laenge: 1,
                velo: 110,
                chance: 100,
                gleiten: 0,
                ratchet: 1,
                mikro: 0,
                bedingung: 0,
                locks: Default::default(),
                art: 0,
                arp_tempo: 0,
                bruchteil: 0,
                ohne_ton: false,
            };
            st.senden(Befehl::Step {
                teil: 0,
                spur: 0,
                index: i,
                step: Some(step),
            })
            .ok();
        }
        st.senden(Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        })
        .ok();
        let t0 = std::time::Instant::now();
        st.senden(Befehl::Start).ok();
        std::thread::sleep(std::time::Duration::from_millis(2000));
        let pos = uhr.gehoerte_position(&st.status);
        let vergangen = t0.elapsed().as_secs_f64() * 8.0; // 120 BPM = 8 Sechzehntel je Sekunde
        let latenz = uhr.latenz_us.load(Ordering::Relaxed) as f64 / 1e6 * 8.0;
        println!(
            "Rate {} Hz, Puffer {} Frames, Latenz {:.1} ms, gehört {pos:.2}, vergangen {vergangen:.2} Steps",
            uhr.rate.load(Ordering::Relaxed),
            uhr.puffer_frames.load(Ordering::Relaxed),
            latenz / 8.0 * 1000.0
        );
        assert!(st.status.laeuft());
        assert!(pos < vergangen, "die Anzeige läuft dem Klang nicht voraus");
        assert!(
            (vergangen - latenz - pos).abs() < 0.5,
            "gehört ≈ vergangen − Latenz (±½ Step)"
        );
        st.senden(Befehl::Halt).ok();
    }
}
