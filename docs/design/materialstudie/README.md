**Gravuren größer seit 23.11.2026 (Reddit-Feedback, Backlog F1, von Willi abgenommen):** Funktionstasten 9,5 / Zweitfunktion 7 (vorher 7 / 4,7), SET/UNDO 9,5 / 7, SHIFT 7,5 und 1 px tiefer (sonst unter 4,8 px Hebelabstand), SEITE-Wörter 8,5 linksbündig, ANSICHT-Schieber 3 px tiefer (y 123) mit 2 px kurzen Strichen und Wörtern in 8,5, VIEW 8. Unter 10 bleiben, weil `engrave` ab 10 auf den tiefen Pad-Stil ohne helle Füllung schaltet. Die breiten Layouts (`../breite-layouts/build_layout.py`) folgen denselben Größen. Vorher/nachher: `archiv/gravur-vergleich-2026-11-23.jpg`.

# TAKTKERN · vollständige Layoutstudie

**Englisch seit 29.10.2026:** Pad-Beschriftungen (PLAYING, ROOT, OCTAVE 0 / OCT ↓ ↑, Noten mit B statt H), Display-Inhalt und Zustandstafel kommen aus der englischen App 0.1.33 (`../../release-film/scripts/app-aufnahme.mjs`). Pad-Schrift sitzt jetzt linksbündig mit 7 px Abstand wie in der App; `werkstatt.engrave` kennt dafür `align`. Die Bilder 01–07 sind neu gerendert.

Stand 16.10.2026. Gestaltungsentwurf in Blender, keine Änderung der App und keine fertigen Export-Assets. Grundlage ist jetzt das vermessene 390 × 844-Layout der laufenden App, Zustand SPIEL / SPUR 09 / A MOLL. Die freie V7-Plakette mit Willis Kritik ist unter `archiv/v7-feedback/` gesichert; V6 zusätzlich im Git-Tag `sicherung-materialstudie-v6`.

## Was sich geändert hat

- Fünf Drehregler einschließlich Master, acht Funktionstasten plus metallener SHIFT-Hebelschalter, 16 Pads, zwei Transporttasten, zwei Pfeiltasten, SET, zwei Schieber, Auswahlrad, zwei Displays und Lautsprechergitter in den App-Positionen. Sichtbarer Durchmesser der unteren Regler 41,45 px, Master 36,2 px; nicht mit ihren größeren Eingabeflächen verwechselt.
- Griffkappen der Drehregler stehen 15,5 px über der niedrigen Metallbasis. Das zeigt die schräge Ansicht; frontal ist die zusätzliche Höhe naturgemäß kaum zu beurteilen.
- Beide Slider aus derselben Formfamilie: längliche Metallbasis, umlaufende Kerben, dunkler erhöhter Griff mit ebenfalls umlaufenden Kerben und silbernem Einsatz. Der Führungsschlitz durchbricht die Basis und öffnet sich in eine vertiefte Gehäusemulde. Der obere Schieber hat fünf, der seitliche sechs sichtbare Rastkerben an den beschrifteten Positionen. Eine vertiefte Griffmarkierung weist jeweils auf den aktiven Stopp. Details passen sich innerhalb der bisherigen Bedienzone an; keine neue Interaktion implementiert.
- Alle Tastenkappen benutzen denselben PBT-Aufbau mit derselben Körnung und Plastic010-Höhen-/Rauheitskarte. Ausschließlich Grundfarbe und Zustand unterscheiden sich. Die Kappenunterkörper reichen durch Einzelöffnungen in eigene Führungshülsen; die gemeinsame Padwanne ist an jedem Pad tatsächlich geöffnet. Das frühere separate Silikonpad-Material wird nicht mehr für Pads eingesetzt.
- Gehäusebeschriftungen als ungefüllte, konisch geschnittene Gravuren: aufgeweitete Mündung und schräge Innenwände erzeugen eigene Lichtkanten. Sliderlegenden sind bei unveränderten Mittelpunkten auf 6,5 App-Pixel Schriftgröße vergrößert, damit die Schnittkanten die Buchstaben weniger überlagern. SHIFT steht unterhalb der Fassung bei y=567 (B42, 20.10.2026; vorher oberhalb bei 507), Abstand zum Hebel in der unteren Endlage 4,81 px. Der Abstand zum Hebel wird in beiden Endstellungen in der frontalen App-Projektion geprüft. Tasten behalten ihre negative Schriftgeometrie mit tiefer liegender Füllung und feiner Fase an kleinen Schriftkanten. Große Pad-Legenden sind stärker vertieft; kleine Funktionslegenden bleiben flacher und heller gefüllt, damit sie lesbar bleiben. Funktions-LEDs sind eingelassene Linsen; SPIEL leuchtet.
- Breites Auswahlrad jetzt etwa 142 × 40 App-Pixel in derselben 151 × 46-Mulde (vorher 131 × 32), mit ungefähr 4,5 px seitlichem und 3 px oberem/unterem Spiel. Krone unverändert, der größere Radius erhält die Eintauchtiefe an den Enden. Hochkanteinbau: Achse in Bildschirm-Längsrichtung, sichtbare geriffelte Lauffläche läuft links/rechts; gegenüber dem ersten hochkanten Entwurf um fünf App-Pixel angehoben. Modelliert wird der freiliegende Kreisbogen innerhalb des bestehenden Ausschnitts; eine fertigungsgerechte innere Mechanik ist nicht Teil dieses App-Assets. Querliegende Scrollwalze und flach liegende Scheibe wurden nach Willis Rückmeldung verworfen.
- SHIFT verwendet wieder den gewählten metallenen Hebelschalter mit eng eingefasstem Rundsockel und geriffeltem Fingergriff ohne Achsknick innerhalb der bisherigen 52 × 84-Zone. Die Studie modelliert den Hebel unten = SHIFT an; SHIFT rastet ein und geht mit erneutem SHIFT aus, Hebel oben = aus (Willi 20.10.2026, Regel H1). Die Übersichtsbilder 01–07 sind seit dem 29.10. neu gerendert und zeigen die Gravur unterhalb.
- Eckschrauben als vier verknüpfte Metallteile mit bündigem Kopf, schmaler versenkter Fassung und sechslappigem Antrieb mit dunkleren Innenflächen. Keine zusätzliche Rändelung an den kleinen Köpfen. Lautsprecher als separat versenkter satinierter Metalleinsatz mit denselben 20 Lochpositionen und dunklem Gewebe dahinter; beides selbst modelliert.
- Silbergraues Gehäuse, cognacfarbene schmale Flanken und Unterschale. Warme Akzente nach Referenzbildern; weiterhin ein Farbvorschlag.

## Pad-Zustände und wechselnde Beschriftungen

Die Gesamtansicht zeigt den tatsächlich erfassten SPIEL-Zustand: elf helle Pads, zwei blassorange KLINGT-Pads (F4/F3), drei orange GRUND-Pads (A4/A3/A2). Ein dunkles oder umrandetes Pad wird diesem Snapshot nicht künstlich hinzugefügt. Die separate Zustandstafel zeigt dunkelgrau, hellgrau, hellorange, dunkelorange und orange umrandet auf derselben Grundform.

Für die spätere App: Grundkörper, Farbzustand, Auswahlrand und Beschriftung getrennt rendern/zeichnen. Die wechselnde Schrift bekommt eine Vertiefungsmaske mit Lichtkante und Schatten, damit sie zur Gravur der festen Tasten passt. Eine reale dauerhafte Gravur könnte ihre Buchstaben nicht wechseln; im Blender-Bild ist nur die aktuelle SPIEL-Belegung ausgeschnitten. Ein späteres Hardwareprodukt bräuchte dafür eine eigene Lösung. Das Rendern aller Zustände und Größen sowie ihr App-Einbau sind noch offen.

## Bilder und Dateien

- [Frontale Gesamtansicht](01-overview.png)
- [Schräge Gesamtansicht](02-material-detail.png)
- [Auswahlrad, Drehregler und Funktionstasten](03-controls-detail.png)
- [Slider-Führung und umlaufende Rillen](04-fader-detail.png)
- [Tasten, Gravuren und SPIEL-Farben](05-key-detail.png)
- [Fünf Pad-Zustände](06-pad-states.png)
- [Obere Gravuren, Schrauben und Lautsprecher](07-header-detail.png)
- [Blender-Datei](taktkern-materialstudie.blend)
- [Reproduzierbarer Aufbau](build_study.py)
- [Vermessene App-Geometrie](app-layout.json), [App-Referenz](app-spiel-reference.jpg)
- [Render-/Bauteildaten](build-report.json), [Prüfung](qa.md)

Blender 5.2.2 LTS, Cycles/Metal, 96 Samples. Die Übersicht ist orthografisch frontal, ergänzende Ansichten zeigen Höhe und Material. Das Hauptdisplay verwendet den sichtbaren Inhalt der eigenen lokalen App; die Screenshot-Auflösung begrenzt die Schärfe in Makros. Oben bleibt der App-Freiraum erhalten; hier kein zusätzlicher Markenschriftzug.

## Herkunft

Eigene Geometrie und Shader, keine ausgeschnittenen Kaufassets. Formreferenzen: Willis daudio-Fader, Audio-UI-Schalter und UI-Mother-Drehregler vom 13.10.2026. Farbe: Kamerabilder `Inspos/IMG_1902.PNG` und `IMG_1903.PNG`. CC0-Texturkarten von ambientCG Plastic010/Metal032, Details in [textures/sources.json](textures/sources.json). Schrift: Martian Mono Regular/SemiBold, vorhandene Projektkopien mit OFL-Lizenz unter `fonts/`. Die archivierte Wortmarkengrafik stammt aus der eigenen TAKTKERN-Wortmarkenstudie, wird auf der aktuellen App-Front nicht verwendet.

Freigabe durch Willi, Wirkung auf dem echten iPhone, Bedienanimationen, Griffbewegung, vollständige Zustands-Exports und Produktionsoptimierung bleiben offen.
