//! Klangverzeichnis `instruments.json` (aus der Übernahme-Liste, Teil 1) lesen und Klänge daraus laden.
//!
//! Ein Klang ist entweder ein gestimmtes Instrument (mehrere Stützstellen, MIDI-Ton → Datei, optional mit
//! Schleife) oder ein einzelnes Kit-Teil (eine Datei, gespielt in Originalhöhe). Kennung eines Kit-Teils:
//! `<kit-id>/<teil-id>`.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::Deserialize;

use crate::Fehler;
use crate::dekoder::dekodieren;

#[derive(Debug, Clone, Deserialize)]
pub struct Verzeichnis {
    pub instruments: Vec<Instrument>,
    #[serde(default)]
    pub credits: Vec<Nennung>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Nennung {
    pub id: String,
    pub title: String,
    pub author: String,
    pub license: String,
    #[serde(default)]
    pub required: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Instrument {
    pub id: String,
    pub name: String,
    pub variant: String,
    pub role: String,
    pub category: String,
    pub credit: String,
    /// Ausklang in Sekunden nach dem Notenende (P-5).
    pub release: Option<f32>,
    #[serde(default)]
    pub notes: Vec<Stuetzstelle>,
    #[serde(default)]
    pub pieces: Vec<KitTeil>,
    pub defaults: Option<Vorgaben>,
    #[serde(default)]
    pub hidden: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Stuetzstelle {
    pub midi: u8,
    pub file: String,
    #[serde(rename = "loopStart")]
    pub loop_start: Option<f64>,
    #[serde(rename = "loopEnd")]
    pub loop_end: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct KitTeil {
    pub id: String,
    pub name: String,
    pub category: String,
    pub file: String,
    pub credit: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Vorgaben {
    #[serde(rename = "topMidi")]
    pub top_midi: Option<u8>,
    #[serde(default)]
    pub monophonic: bool,
    #[serde(default)]
    pub glide: bool,
}

/// Ausklang der Kit-Teile in Sekunden (P-5).
pub const KIT_AUSKLANG: f32 = 0.1;

/// Bass-Klänge, deren Anschlag 18 Halbtöne zu hoch beginnt und in 45 ms auf die Zielhöhe fällt (P-9).
pub const SCHLAG_808: [&str; 2] = ["ss-808-bass", "ss-808-bass-punch"];

/// Eine geladene Stützstelle: Audiodaten, Abtastrate, Schleife in Frames.
#[derive(Debug, Clone)]
pub struct Zone {
    /// Die Daten sind Mono (ein Wert je Frame) statt Stereo. Mehr als die Hälfte der Bibliothek und jeder Take sind
    /// Mono-Quellen, die der Dekoder auf zwei gleiche Kanäle verdoppelt; `sparsam()` hält sie einfach. Der Klang ist
    /// bitgleich, der Speicher halb so groß (Demo-Klänge 183 MB, davon 129 MB doppeltes Mono).
    pub mono: bool,
    pub midi: u8,
    pub rate: u32,
    /// Stereo verschachtelt (L R L R …), bei `mono` ein Wert je Frame. Gelesen wird über `wert()` und `stereo()`.
    pub daten: Vec<f32>,
    pub schleife: Option<(usize, usize)>,
}

impl Zone {
    pub fn frames(&self) -> usize {
        if self.mono {
            self.daten.len()
        } else {
            self.daten.len() / 2
        }
    }

    /// Wert von Frame `i` im Kanal 0 (links) oder 1 (rechts). Läuft im Audio-Callback.
    #[inline]
    pub fn wert(&self, i: usize, kanal: usize) -> f32 {
        if self.mono {
            self.daten[i]
        } else {
            self.daten[i * 2 + kanal]
        }
    }

    /// Die Daten als Stereo (verschachtelt), für alles außerhalb des Audio-Callbacks, das beide Kanäle am Stück braucht.
    pub fn stereo(&self) -> std::borrow::Cow<'_, [f32]> {
        if self.mono {
            self.daten.iter().flat_map(|&x| [x, x]).collect()
        } else {
            std::borrow::Cow::Borrowed(&self.daten)
        }
    }

    /// Sind links und rechts in jedem Frame bitgleich, bleibt nur ein Kanal. Auf dem Lade-Faden, nie im Audio-Callback.
    pub fn sparsam(mut self) -> Self {
        if !self.mono
            && self
                .daten
                .as_chunks::<2>()
                .0
                .iter()
                .all(|f| f[0].to_bits() == f[1].to_bits())
        {
            self.daten = self.daten.as_chunks::<2>().0.iter().map(|f| f[0]).collect();
            self.mono = true;
        }
        self
    }
}

/// Ein spielbereit geladener Klang. Lebt als `Arc<Klang>` und wird nur außerhalb des Audio-Threads angelegt.
#[derive(Debug, Clone)]
pub struct Klang {
    pub id: String,
    pub zonen: Vec<Zone>,
    pub ausklang: f32,
    pub einstimmig: bool,
    /// Kit-Teil: spielt als Einmal-Schlag bis zum Dateiende, Notenlänge und Tonhöhe ändern nichts.
    pub perkussiv: bool,
    pub schlag_808: bool,
    /// Bass-Klänge: höchster sinnvoller Ton (Lage bis etwa E3, P-12).
    pub oberster_ton: Option<u8>,
    /// Lauf 17 (B46): Tonhöhenverlauf eines Takes (beim Laden berechnet), Grundlage von KORRIGIEREN und HARMONIE; `None`
    /// bei allen anderen Klängen — dort wirken die Stimm-Effekte nicht.
    pub tonspur: Option<Arc<crate::tonhoehe::Tonspur>>,
}

impl Klang {
    /// Stützstelle mit dem kleinsten Abstand zur Zielnote, bei Gleichstand die tiefere (P-1).
    pub fn zone_fuer(&self, ton: u8) -> Option<usize> {
        let mut beste: Option<(usize, u8)> = None;
        for (i, z) in self.zonen.iter().enumerate() {
            let abstand = z.midi.abs_diff(ton);
            match beste {
                Some((_, b)) if abstand > b => {}
                Some((j, b)) if abstand == b && self.zonen[j].midi <= z.midi => {}
                _ => beste = Some((i, abstand)),
            }
        }
        beste.map(|(i, _)| i)
    }

    /// Speicherbedarf der dekodierten Daten in Byte.
    pub fn bytes(&self) -> usize {
        self.zonen.iter().map(|z| z.daten.len() * 4).sum()
    }
}

/// Das gelesene Verzeichnis samt Ordner, aus dem die Dateien geladen werden.
#[derive(Debug, Clone)]
pub struct Bibliothek {
    pub ordner: PathBuf,
    pub verzeichnis: Verzeichnis,
    index: HashMap<String, usize>,
    /// Lauf 15 (B33): Ordner der eigenen Samples (`samples.rs`); `None` = keine (Tests, Export ohne App).
    pub samples: Option<PathBuf>,
    /// Lauf 16 (B34): Ordner der Takes (`takes.rs`, je Projekt ein Unterordner); `None` = keine.
    pub takes: Option<PathBuf>,
}

impl Bibliothek {
    pub fn oeffnen(ordner: &Path) -> Result<Self, Fehler> {
        let pfad = ordner.join("instruments.json");
        let text = std::fs::read_to_string(&pfad)
            .map_err(|e| Fehler::Datei(pfad.display().to_string(), e.to_string()))?;
        let verzeichnis: Verzeichnis =
            serde_json::from_str(&text).map_err(|e| Fehler::Verzeichnis(e.to_string()))?;
        let index = verzeichnis
            .instruments
            .iter()
            .enumerate()
            .map(|(i, x)| (x.id.clone(), i))
            .collect();
        Ok(Self {
            ordner: ordner.to_path_buf(),
            verzeichnis,
            index,
            samples: None,
            takes: None,
        })
    }

    pub fn instrument(&self, id: &str) -> Option<&Instrument> {
        self.index
            .get(id)
            .map(|&i| &self.verzeichnis.instruments[i])
    }

    /// Lädt einen Klang: Instrument-Kennung, `<kit-id>/<teil-id>` oder ein eigenes Sample (`samples.rs`). Dekodiert alle
    /// Stützstellen.
    pub fn laden(&self, kennung: &str) -> Result<Klang, Fehler> {
        // RÜCKWÄRTS (Lauf 8, B12): derselbe Klang, umgedreht — hier auf dem Lade-Faden, nie im Audio-Callback.
        if let Some(vorwaerts) = kennung.strip_suffix(crate::formen::RUECKWAERTS) {
            return Ok(self.laden(vorwaerts)?.rueckwaerts());
        }
        let unbekannt = || Fehler::Unbekannt(kennung.to_string());
        // Lauf 15 (B33): eigenes Sample — vor den Kit-Teilen, weil `sample/<id>` auch einen `/` trägt.
        if let Some((id, art)) = crate::samples::kennung_lesen(kennung) {
            let ordner = self.samples.as_deref().ok_or_else(unbekannt)?;
            return crate::samples::laden(ordner, id, art);
        }
        // Lauf 16 (B34): ein Take einer Vocals-Spur.
        if let Some((projekt, take)) = crate::takes::kennung_lesen(kennung) {
            let basis = self.takes.as_deref().ok_or_else(unbekannt)?;
            return crate::takes::laden(basis, projekt, take);
        }
        if let Some((kit, teil)) = kennung.split_once('/') {
            let kit = self.instrument(kit).ok_or_else(unbekannt)?;
            let teil = kit
                .pieces
                .iter()
                .find(|t| t.id == teil)
                .ok_or_else(unbekannt)?;
            let a = dekodieren(&self.ordner.join(&teil.file), true)?;
            return Ok(Klang {
                id: kennung.to_string(),
                zonen: vec![
                    Zone {
                        mono: false,
                        midi: 60,
                        rate: a.rate,
                        daten: a.daten,
                        schleife: None,
                    }
                    .sparsam(),
                ],
                ausklang: KIT_AUSKLANG,
                einstimmig: false,
                perkussiv: true,
                schlag_808: false,
                oberster_ton: None,
                tonspur: None,
            });
        }
        let ins = self.instrument(kennung).ok_or_else(unbekannt)?;
        if ins.notes.is_empty() {
            return Err(unbekannt());
        }
        let mut zonen = Vec::with_capacity(ins.notes.len());
        for n in &ins.notes {
            let a = dekodieren(&self.ordner.join(&n.file), true)?;
            let frames = a.frames();
            let schleife = match (n.loop_start, n.loop_end) {
                (Some(s), Some(e)) => {
                    let s = (s * a.rate as f64).round() as usize;
                    let e = ((e * a.rate as f64).round() as usize).min(frames);
                    (e > s + 1).then_some((s, e))
                }
                _ => None,
            };
            zonen.push(
                Zone {
                    mono: false,
                    midi: n.midi,
                    rate: a.rate,
                    daten: a.daten,
                    schleife,
                }
                .sparsam(),
            );
        }
        let vorgaben = ins.defaults.as_ref();
        Ok(Klang {
            id: ins.id.clone(),
            zonen,
            ausklang: ins.release.unwrap_or(0.3),
            einstimmig: vorgaben.is_some_and(|v| v.monophonic),
            perkussiv: false,
            schlag_808: SCHLAG_808.contains(&ins.id.as_str()),
            oberster_ton: vorgaben.and_then(|v| v.top_midi),
            tonspur: None,
        })
    }
}

/// Lädt alle Klänge eines Projekts, bevor der erste Ton spielt (L12). Dekodiert parallel (ein Thread je Klang).
/// Doppelte Kennungen werden einmal geladen. Ergebnis je Kennung: Seit Lauf 15 lädt die App auch Nutzerdaten (eigene
/// Samples) — fehlt eine Datei, bleibt nur diese Spur still, die anderen bekommen ihren Klang (Gegenprüfung Befund 6).
pub fn einzeln_laden(
    bib: &Bibliothek,
    kennungen: &[String],
) -> Vec<(String, Result<std::sync::Arc<Klang>, Fehler>)> {
    let mut einzeln: Vec<&String> = kennungen.iter().collect();
    einzeln.sort();
    einzeln.dedup();
    let ergebnisse: Vec<Result<Klang, Fehler>> = std::thread::scope(|s| {
        let faeden: Vec<_> = einzeln.iter().map(|k| s.spawn(|| bib.laden(k))).collect();
        faeden
            .into_iter()
            .map(|f| {
                // Greift nur in Debug und Tests: Das Release-Profil hat `panic = "abort"`, dort beendet eine Panik im
                // Ladefaden die App. Darum darf der Dekoder bei beschädigten Dateien nie in Panik geraten
                // (`tests/kaputte_dateien.rs`).
                f.join()
                    .unwrap_or_else(|_| Err(Fehler::Unbekannt("Ladefaden abgestürzt".into())))
            })
            .collect()
    });
    einzeln
        .into_iter()
        .zip(ergebnisse)
        .map(|(k, e)| (k.clone(), e.map(std::sync::Arc::new)))
        .collect()
}

/// Wie `einzeln_laden`, aber alles oder der erste Fehler (Tests und Werkzeuge mit Klängen der Bibliothek).
pub fn alle_laden(
    bib: &Bibliothek,
    kennungen: &[String],
) -> Result<HashMap<String, std::sync::Arc<Klang>>, Fehler> {
    einzeln_laden(bib, kennungen)
        .into_iter()
        .map(|(k, e)| e.map(|kl| (k, kl)))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testhilfe::klaenge;

    #[test]
    fn verzeichnis_hat_149_instrumente_und_nur_freie_quellen() {
        let b = Bibliothek::oeffnen(&klaenge()).expect("Verzeichnis");
        // Lauf 12 (B39): 12 lange 808er als Bass dazu; Runde 23 (Klangpalette): 12 Klänge; Runde 24: Hardtekk-Kit;
        // Runde 25 (Hip-Hop): Kits Boom-Bap und Lo-Fi Staub, FX Scratch, drei E-Pianos; Runde 26: fünf Klänge mit
        // Nennungspflicht raus (Salamander, Wurlitzer, mda ePiano, Hardstyle-Kit, Reverse Bass), CC0-Ersatz dazu
        // (Kawai-Flügel, Hardstyle-Kit); Runde 27: Tine und Reed E-Piano aus eigener Synthese; XMAS-Update 1.2.0
        // (F20): 13 Instrumente, Kit XMAS Pop und FX Christmas; F24: Kits Analog 78 und Analog 606
        assert_eq!(b.verzeichnis.instruments.len(), 149); // öffentlich ohne Kit XMAS Pop und FX › XMAS
        // Willi 2026-10-30: Nutzer veröffentlichen ihre Musik ohne Kleingedrucktes, darum nur CC0 oder gemeinfrei.
        for c in &b.verzeichnis.credits {
            assert!(!c.required, "{} verlangt eine Namensnennung", c.id);
            assert!(
                c.license == "CC0 1.0" || c.license.starts_with("Unlicense"),
                "{}: {}",
                c.id,
                c.license
            );
        }
    }

    #[test]
    fn sparsam_haelt_mono_einfach_und_laesst_stereo_wie_es_ist() {
        let zone = |daten: Vec<f32>| Zone {
            mono: false,
            midi: 60,
            rate: 48_000,
            daten,
            schleife: Some((1, 3)),
        };
        // Links und rechts bitgleich (auch −0,0 gegen −0,0): ein Kanal bleibt, Frames und Schleife unverändert.
        let doppelt = vec![0.25, 0.25, -0.5, -0.5, -0.0, -0.0, 1.0, 1.0];
        let m = zone(doppelt.clone()).sparsam();
        assert!(m.mono);
        assert_eq!(m.daten, vec![0.25, -0.5, -0.0, 1.0]);
        assert_eq!((m.frames(), m.schleife), (4, Some((1, 3))));
        assert_eq!(m.stereo().as_ref(), doppelt.as_slice());
        assert_eq!((m.wert(1, 0), m.wert(1, 1)), (-0.5, -0.5));
        // Ein einziges abweichendes Frame (auch nur im Vorzeichen der Null): Stereo bleibt Stereo.
        for stereo in [vec![0.25, 0.25, -0.5, -0.4], vec![0.0, -0.0, 1.0, 1.0]] {
            let s = zone(stereo.clone()).sparsam();
            assert!(!s.mono);
            assert_eq!(s.daten, stereo);
            assert_eq!(s.frames(), 2);
            assert_eq!((s.wert(1, 0), s.wert(1, 1)), (stereo[2], stereo[3]));
        }
        // Zweimal ist wie einmal; leer bleibt leer.
        let nochmal = m.clone().sparsam();
        assert_eq!((nochmal.mono, nochmal.daten.len()), (true, 4));
        assert_eq!(zone(vec![]).sparsam().frames(), 0);
    }

    #[test]
    fn stuetzstelle_naechste_bei_gleichstand_die_tiefere() {
        let zone = |midi| Zone {
            mono: false,
            midi,
            rate: 44_100,
            daten: vec![],
            schleife: None,
        };
        let k = Klang {
            id: "x".into(),
            zonen: vec![zone(48), zone(51), zone(54)],
            ausklang: 0.3,
            einstimmig: false,
            perkussiv: false,
            schlag_808: false,
            oberster_ton: None,
            tonspur: None,
        };
        assert_eq!(k.zone_fuer(49), Some(0));
        assert_eq!(k.zone_fuer(50), Some(1));
        // 52 liegt gleich weit von 51 und 54 entfernt? Nein: 1 vs 2 → 51.
        assert_eq!(k.zone_fuer(52), Some(1));
        // 49,5 gibt es nicht; echter Gleichstand: zwischen 48 und 54 liegt 51 → eigene Zone. Darum 48/50/52:
        let k2 = Klang {
            zonen: vec![zone(48), zone(52)],
            ..k.clone()
        };
        assert_eq!(k2.zone_fuer(50), Some(0), "Gleichstand → tiefere");
        assert_eq!(k2.zone_fuer(30), Some(0));
        assert_eq!(k2.zone_fuer(90), Some(1));
    }

    #[test]
    fn eigene_samples_nur_mit_ordner_und_vor_den_kit_teilen() {
        let mut b = Bibliothek::oeffnen(&klaenge()).expect("Verzeichnis");
        assert!(matches!(b.laden("sample/s-x"), Err(Fehler::Unbekannt(_))));
        let o = std::env::temp_dir().join(format!("groovebox-bib-samples-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&o);
        crate::samples::schreiben(&o, "s-x", 48_000, &[0.25; 96]).expect("geschrieben");
        b.samples = Some(o.clone());
        let schlag = b.laden("sample/s-x").expect("Schlag");
        assert!(schlag.perkussiv && schlag.id == "sample/s-x");
        let melodie = b.laden("sample:s-x:62").expect("Melodie");
        assert!(!melodie.perkussiv && melodie.zonen[0].midi == 62);
        // RÜCKWÄRTS wie bei jedem Klang.
        assert!(b.laden("sample/s-x#rueckwaerts").is_ok());
        assert!(b.laden("sample/s-weg").is_err());
        let _ = std::fs::remove_dir_all(&o);
    }

    #[test]
    fn einzeln_laden_ein_fehlendes_sample_nimmt_den_anderen_nichts() {
        let mut b = Bibliothek::oeffnen(&klaenge()).expect("Verzeichnis");
        b.samples =
            Some(std::env::temp_dir().join(format!("groovebox-leer-{}", std::process::id())));
        let ids = [
            "fischer-tr808-kit/r808-kick".to_string(),
            "sample/s-weg".to_string(),
        ];
        let e = einzeln_laden(&b, &ids);
        assert_eq!(e.len(), 2);
        assert!(
            e.iter()
                .any(|(k, r)| k == "fischer-tr808-kit/r808-kick" && r.is_ok())
        );
        assert!(e.iter().any(|(k, r)| k == "sample/s-weg" && r.is_err()));
        assert!(alle_laden(&b, &ids).is_err());
    }

    #[test]
    fn schleifenpunkte_und_vorgaben_werden_uebernommen() {
        let b = Bibliothek::oeffnen(&klaenge()).expect("Verzeichnis");
        let k = b.laden("fp-lately-bass").expect("ladbar");
        assert!(k.einstimmig);
        assert_eq!(k.oberster_ton, Some(52));
        let z = &k.zonen[0];
        assert_eq!(z.midi, 24);
        // loopStart 1.231882 s, loopEnd 1.292925 s bei 44,1 kHz
        assert_eq!(z.schleife, Some((54_326, 57_018)));
        let kit = b.laden("fischer-tr808-kit/r808-kick").expect("Kit-Teil");
        assert!(kit.perkussiv);
        assert_eq!(kit.zonen.len(), 1);
    }
}
