//! Season (XMAS-Update 1.2.0): Die Weihnachts-Freischaltung hängt zusätzlich am Apple-Konto, ohne Login und ohne
//! Bedienung. Der einzige Weg ins Konto ist der iCloud-Schlüsselwertspeicher (`NSUbiquitousKeyValueStore`), ein
//! einziger Schlüssel `xmas2026 = true`. Er übersteht Löschen und Neuinstallieren und gilt auf jedem Gerät desselben
//! Apple-Kontos. Welche Regeln daraus folgen, entscheidet die Oberfläche (`app/src/logik/season.ts`).
//!
//! Ist iCloud aus, niemand angemeldet oder fehlt die Berechtigung (`groovebox_iOS.entitlements`), liest der Speicher
//! `false` und schreibt nur lokal; nichts davon ist ein Fehler, die App fragt nie nach einer Anmeldung. Außerhalb des
//! iPhones gibt es keinen Speicher: lesen ist `false`, merken tut nichts.

/// Name des Schlüssels im iCloud-Schlüsselwertspeicher (gleich dem Merker in der Geräte-Datei).
#[cfg(target_os = "ios")]
const SCHLUESSEL: &str = "xmas2026";

/// Name des Ereignisses an die Oberfläche, wenn iCloud einen neuen Stand liefert (Wert: freigeschaltet ja/nein).
#[cfg(target_os = "ios")]
pub const EREIGNIS: &str = "season-icloud";

#[cfg(target_os = "ios")]
mod ios {
    use std::ptr::NonNull;

    use objc2_foundation::{
        NSNotification, NSNotificationCenter, NSString, NSUbiquitousKeyValueStore,
        NSUbiquitousKeyValueStoreDidChangeExternallyNotification,
    };

    use super::SCHLUESSEL;

    fn schluessel() -> objc2::rc::Retained<NSString> {
        NSString::from_str(SCHLUESSEL)
    }

    /// Steht die Freischaltung im Konto? Liest den Stand, den iOS gerade kennt (nach einer Neuinstallation oft erst
    /// Sekunden oder Minuten später; dann meldet `beobachten`).
    pub fn lesen() -> bool {
        NSUbiquitousKeyValueStore::defaultStore().boolForKey(&schluessel())
    }

    /// Schreibt die Freischaltung ins Konto (lokal sofort, hochgeladen, wann iOS will).
    pub fn merken() {
        let s = NSUbiquitousKeyValueStore::defaultStore();
        if !s.boolForKey(&schluessel()) {
            s.setBool_forKey(true, &schluessel());
        }
        s.synchronize();
    }

    /// Meldet jeden Stand, den iCloud von außen liefert (erster Abgleich nach der Installation, Änderung von einem
    /// anderen Gerät, Kontowechsel). Stößt beim Start den Abgleich an (Apple: `synchronize` beim Start aufrufen).
    pub fn beobachten(f: impl Fn(bool) + Send + Sync + 'static) {
        let s = NSUbiquitousKeyValueStore::defaultStore();
        let block = block2::RcBlock::new(move |_n: NonNull<NSNotification>| f(lesen()));
        // SAFETY: Der Name ist die globale Konstante von Foundation, das Objekt der Speicher selbst; der Block ruft nur
        // `f` (Send + Sync) und liest den Speicher (laut Apple von jedem Faden aus erlaubt). Der Beobachter lebt so
        // lange wie die App.
        unsafe {
            let marke = NSNotificationCenter::defaultCenter()
                .addObserverForName_object_queue_usingBlock(
                    Some(NSUbiquitousKeyValueStoreDidChangeExternallyNotification),
                    Some(&s),
                    None,
                    &block,
                );
            std::mem::forget(marke);
        }
        s.synchronize();
    }
}

#[cfg(target_os = "ios")]
pub use ios::{beobachten, lesen, merken};

#[cfg(not(target_os = "ios"))]
pub fn lesen() -> bool {
    false
}

#[cfg(not(target_os = "ios"))]
pub fn merken() {}
