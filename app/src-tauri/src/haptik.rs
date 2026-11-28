//! Haptik (Willi, Lauf 2, Punkt 3): Die App soll sich wie ein Gerät anfühlen. Auf dem iPhone über die Taptic Engine
//! (UIKit-Feedback-Generatoren). Die Generatoren gehören dem Hauptfaden; Tauri ruft synchrone Befehle dort auf.
//! Auf dem Mac gibt es keine Haptik — der Befehl tut dort nichts.
//!
//! Lauf 13 (B40, Regel B8): Dasselbe Bedienereignis spielt auch das Bediengeräusch (`geraeusch`), im selben
//! Tauri-Aufruf — so passen Impuls und Ton immer zusammen.

/// Was gefühlt werden soll; die Oberfläche schickt den Namen (`app/src/haptik.ts`).
#[derive(Debug, Clone, Copy, PartialEq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Art {
    /// Pad gedrückt: kurzer, dumpfer Druckimpuls.
    PadAn,
    /// Pad losgelassen: leiser Nachimpuls.
    PadAus,
    /// Taste gedrückt (Funktionstasten, PLAY, REC, SET, ◀ ▶): mechanischer Klick.
    Taste,
    /// Drehregler oder Rad: feine Raste je Wert.
    Raste,
    /// Regler am Ende des Bereichs: harter Anschlag.
    Anschlag,
    /// Schieber rastet in eine Stellung: deutlicher Impuls.
    Stellung,
    /// Lauf 13: Pad in einer Menü-Funktion gedrückt (spielt keinen Ton): Druckimpuls und Finger-Tipper.
    PadMenue,
    /// Auswahlrad: feine Raste je Schritt (eigenes Geräusch, Impuls wie `Raste`).
    Rad,
    /// SHIFT-Hebel umgelegt: an bzw. aus (verschiedene Geräusche).
    HebelAn,
    HebelAus,
    /// Schieber wird bewegt (Stärke 0–1 nach Geschwindigkeit, 0 = steht): nur Geräusch.
    Gleiten,
    /// Motorfader fährt (Stärke > 0) bzw. steht: nur Geräusch.
    Motor,
}

/// Bediengeräusch zu einem Ereignis (Lauf 13, Regeln B8–B10). Kein Geräusch: ein Pad, das einen Ton spielt (der Ton ist
/// die Rückmeldung), sein Loslassen und der Anschlag am Bereichsende.
pub fn geraeusch(art: Art, staerke: Option<f32>) -> Option<motor::geraeusche::Ereignis> {
    use motor::geraeusche::{Einzel, Ereignis};
    let s = staerke.unwrap_or(0.0);
    Some(match art {
        Art::PadAn | Art::PadAus | Art::Anschlag => return None,
        Art::PadMenue => Ereignis::Einzel(Einzel::Pad),
        Art::Taste => Ereignis::Einzel(Einzel::Taste),
        Art::Raste => Ereignis::Einzel(Einzel::Regler),
        Art::Rad => Ereignis::Einzel(Einzel::Rad),
        Art::Stellung => Ereignis::Einzel(Einzel::Schieber),
        Art::HebelAn => Ereignis::Einzel(Einzel::HebelAn),
        Art::HebelAus => Ereignis::Einzel(Einzel::HebelAus),
        Art::Gleiten => Ereignis::Gleiten(s),
        Art::Motor => Ereignis::Motor(s > 0.0),
    })
}

/// Welcher Generator einen Impuls spielt. Nur auf dem iPhone gebraucht (und in den Tests).
#[cfg(any(target_os = "ios", test))]
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Geber {
    /// `UIImpactFeedbackStyle::Soft`: dumpf.
    Weich,
    /// `UIImpactFeedbackStyle::Rigid`: mechanisch.
    Hart,
    /// `UISelectionFeedbackGenerator`: feine Raste.
    Auswahl,
}

/// Generator und Stärke (0–1) je Art. Der Nachimpuls beim Loslassen nutzt denselben weichen Generator wie der
/// Druck: Der ist vom Druck her vorbereitet, und ein eigener „Light“-Generator mit 35 % war am Gerät nach langem
/// Halten nicht zu spüren (Willi, Build 6). Stärke 0,6: deutlich, aber leiser als der Druck.
/// Gleiten und Motorfader haben keinen eigenen Impuls (die Rasten darin kommen als `Stellung`).
#[cfg(any(target_os = "ios", test))]
pub fn impuls(art: Art) -> Option<(Geber, f64)> {
    Some(match art {
        Art::PadAn | Art::PadMenue => (Geber::Weich, 1.0),
        Art::PadAus => (Geber::Weich, 0.6),
        Art::Taste | Art::HebelAn | Art::HebelAus => (Geber::Hart, 0.7),
        Art::Raste | Art::Rad => (Geber::Auswahl, 1.0),
        Art::Anschlag => (Geber::Hart, 0.9),
        Art::Stellung => (Geber::Hart, 1.0),
        Art::Gleiten | Art::Motor => return None,
    })
}

#[cfg(target_os = "ios")]
mod ios {
    use std::cell::RefCell;

    use objc2::MainThreadMarker;
    use objc2::rc::Retained;
    use objc2_ui_kit::{
        UIImpactFeedbackGenerator, UIImpactFeedbackStyle, UISelectionFeedbackGenerator,
    };

    use super::{Art, Geber, impuls};

    struct Generatoren {
        weich: Retained<UIImpactFeedbackGenerator>,
        hart: Retained<UIImpactFeedbackGenerator>,
        auswahl: Retained<UISelectionFeedbackGenerator>,
    }

    thread_local! {
        static GEBER: RefCell<Option<Generatoren>> = const { RefCell::new(None) };
    }

    // `initWithStyle:` ist seit iOS 17.5 zugunsten von `feedbackGeneratorWithStyle:forView:` abgekündigt. Die App
    // unterstützt aber iOS 16 (tauri.conf.json), dort gibt es die neue Form nicht; die alte funktioniert weiter.
    #[allow(deprecated)]
    fn stil(
        mtm: MainThreadMarker,
        s: UIImpactFeedbackStyle,
    ) -> Retained<UIImpactFeedbackGenerator> {
        let g = UIImpactFeedbackGenerator::initWithStyle(mtm.alloc(), s);
        g.prepare();
        g
    }

    pub fn fuehlen(art: Art) {
        // Nur auf dem Hauptfaden erlaubt; sonst (Programmierfehler im Aufruf) still nichts tun.
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        GEBER.with(|g| {
            let mut g = g.borrow_mut();
            let g = g.get_or_insert_with(|| Generatoren {
                weich: stil(mtm, UIImpactFeedbackStyle::Soft),
                hart: stil(mtm, UIImpactFeedbackStyle::Rigid),
                auswahl: {
                    let a = UISelectionFeedbackGenerator::new(mtm);
                    a.prepare();
                    a
                },
            });
            // Spielen und für den nächsten Impuls vorbereiten (kürzere Verzögerung).
            let Some((geber, staerke)) = impuls(art) else {
                return;
            };
            match geber {
                Geber::Weich => {
                    g.weich.impactOccurredWithIntensity(staerke);
                    g.weich.prepare();
                }
                Geber::Hart => {
                    g.hart.impactOccurredWithIntensity(staerke);
                    g.hart.prepare();
                }
                Geber::Auswahl => {
                    g.auswahl.selectionChanged();
                    g.auswahl.prepare();
                }
            }
        });
    }
}

#[cfg(target_os = "ios")]
pub use ios::fuehlen;

#[cfg(not(target_os = "ios"))]
pub fn fuehlen(_art: Art) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nachimpuls_ist_spuerbar_und_leiser_als_der_druck() {
        let (an, an_staerke) = impuls(Art::PadAn).unwrap();
        let (aus, aus_staerke) = impuls(Art::PadAus).unwrap();
        // Derselbe Generator: vom Druck her vorbereitet, auch nach langem Halten.
        assert_eq!(an, aus);
        assert!(aus_staerke >= 0.5, "Build 6: 0,35 war nicht zu spüren");
        assert!(aus_staerke < an_staerke);
    }

    /// Lauf 13 (B40, Regel B8): ein Ereignis → Impuls und Geräusch zusammen; Pads mit Ton nur Impuls (B10), Gleiten und
    /// Motor nur Geräusch (B9), SHIFT an/aus verschieden.
    #[test]
    fn ereignis_gibt_impuls_und_geraeusch() {
        use motor::geraeusche::{Einzel, Ereignis};
        for (art, impuls_da, ton) in [
            (Art::Taste, true, Some(Ereignis::Einzel(Einzel::Taste))),
            (Art::Raste, true, Some(Ereignis::Einzel(Einzel::Regler))),
            (Art::Rad, true, Some(Ereignis::Einzel(Einzel::Rad))),
            (
                Art::Stellung,
                true,
                Some(Ereignis::Einzel(Einzel::Schieber)),
            ),
            (Art::HebelAn, true, Some(Ereignis::Einzel(Einzel::HebelAn))),
            (
                Art::HebelAus,
                true,
                Some(Ereignis::Einzel(Einzel::HebelAus)),
            ),
            (Art::PadMenue, true, Some(Ereignis::Einzel(Einzel::Pad))),
            (Art::PadAn, true, None),
            (Art::PadAus, true, None),
            (Art::Anschlag, true, None),
            (Art::Gleiten, false, Some(Ereignis::Gleiten(0.5))),
            (Art::Motor, false, Some(Ereignis::Motor(true))),
        ] {
            assert_eq!(impuls(art).is_some(), impuls_da, "{art:?}");
            assert_eq!(geraeusch(art, Some(0.5)), ton, "{art:?}");
        }
        assert_eq!(
            geraeusch(Art::Motor, Some(0.0)),
            Some(Ereignis::Motor(false))
        );
        assert_eq!(geraeusch(Art::Gleiten, None), Some(Ereignis::Gleiten(0.0)));
    }
}
