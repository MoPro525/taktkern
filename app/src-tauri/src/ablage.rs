//! Ablage für Projekte und Geräte-Einstellungen (G6, Lauf 4): JSON-Texte als Dateien im App-Datenverzeichnis.
//! Was darin steht, entscheidet die Oberfläche (`app/src/logik/projekt.ts`); hier wird nur sicher gelesen und
//! geschrieben. Schreiben ist atomar (temporäre Datei, dann umbenennen), damit ein Abbruch mitten im Schreiben —
//! App beendet, Akku leer — nie eine halbe Datei hinterlässt (Willis Regel 2: kaputt heißt Neustart, nie Absturz).

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

/// Erlaubte Namen: Kleinbuchstaben, Ziffern, `-` und `_`, 1–64 Zeichen. Damit kann ein Name nie aus dem Ordner
/// heraus zeigen (`..`, `/`) und ist auf jedem Dateisystem gültig. Dieselbe Regel wie für Projekt- und Take-IDs.
pub use motor::takes::id_gueltig as name_gueltig;

fn pfad(ordner: &Path, name: &str) -> Result<PathBuf, String> {
    if !name_gueltig(name) {
        return Err(format!("ungültiger Name: {name}"));
    }
    Ok(ordner.join(format!("{name}.json")))
}

pub fn schreiben(ordner: &Path, name: &str, inhalt: &str) -> Result<(), String> {
    let ziel = pfad(ordner, name)?;
    fs::create_dir_all(ordner).map_err(|e| e.to_string())?;
    let tmp = ordner.join(format!("{name}.json.tmp"));
    let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
    f.write_all(inhalt.as_bytes()).map_err(|e| e.to_string())?;
    f.sync_all().map_err(|e| e.to_string())?;
    fs::rename(&tmp, &ziel).map_err(|e| e.to_string())
}

/// `None`, wenn es die Datei nicht gibt.
pub fn lesen(ordner: &Path, name: &str) -> Result<Option<String>, String> {
    match fs::read_to_string(pfad(ordner, name)?) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

pub fn loeschen(ordner: &Path, name: &str) -> Result<(), String> {
    match fs::remove_file(pfad(ordner, name)?) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// Namen aller Dateien im Ordner (ohne `.json`); ein fehlender Ordner ist eine leere Liste.
pub fn liste(ordner: &Path) -> Result<Vec<String>, String> {
    let eintraege = match fs::read_dir(ordner) {
        Ok(e) => e,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(e.to_string()),
    };
    let mut namen: Vec<String> = eintraege
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let n = e.file_name().into_string().ok()?;
            let n = n.strip_suffix(".json")?.to_string();
            name_gueltig(&n).then_some(n)
        })
        .collect();
    namen.sort();
    Ok(namen)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ordner(test: &str) -> PathBuf {
        let o =
            std::env::temp_dir().join(format!("groovebox-ablage-{test}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&o);
        o
    }

    #[test]
    fn schreiben_lesen_liste_loeschen() {
        let o = ordner("kreis");
        assert_eq!(liste(&o).unwrap(), Vec::<String>::new());
        assert_eq!(lesen(&o, "p-1").unwrap(), None);
        schreiben(&o, "p-1", "{\"a\":1}").unwrap();
        schreiben(&o, "p-1", "{\"a\":2}").unwrap();
        assert_eq!(lesen(&o, "p-1").unwrap().as_deref(), Some("{\"a\":2}"));
        assert_eq!(liste(&o).unwrap(), vec!["p-1".to_string()]);
        // Keine Reste der temporären Datei.
        assert_eq!(fs::read_dir(&o).unwrap().count(), 1);
        loeschen(&o, "p-1").unwrap();
        loeschen(&o, "p-1").unwrap();
        assert_eq!(liste(&o).unwrap(), Vec::<String>::new());
        let _ = fs::remove_dir_all(&o);
    }

    #[test]
    fn namen_zeigen_nie_aus_dem_ordner() {
        let o = ordner("namen");
        for boes in ["../x", "a/b", "", "A", "x.json", &"a".repeat(65)] {
            assert!(
                schreiben(&o, boes, "{}").is_err(),
                "{boes:?} wurde angenommen"
            );
            assert!(lesen(&o, boes).is_err());
        }
        assert!(name_gueltig("p-mfx1k2-3a_9"));
        let _ = fs::remove_dir_all(&o);
    }
}
