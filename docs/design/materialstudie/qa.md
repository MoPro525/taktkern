# Prüfung der Layout- und Materialstudie · 16.10.2026

Grundlage: vermessene laufende App, `Maschine.tsx`, `design.ts` und `app-layout.json`. Hauptagent und unabhängiger QA-Agent prüfen Geometrie, Sollwerte und Renderbilder.

## Layout und erhaltene Eigenschaften

390 × 844 App-Pixel; 29 Drucktasten einschließlich 16 Pads, ein SHIFT-Hebelschalter, fünf Drehregler, zwei Slider, ein Auswahlrad, zwei Displays, 20 Lautsprecheröffnungen und vier Schrauben. SPIEL zeigt elf helle, zwei blassorange und drei orange Pads. Fünf zusätzliche Farbzustände stehen auf einer separaten Tafel.

Tastenkappen reichen durch eigene Öffnungen in Führungshülsen; auch die Padwanne ist an allen 16 Pads durchbrochen. ANSICHT hat fünf, SEITE sechs Rastkerben mit Skalenstrichen und Griffindex. Das Auswahlrad steht hochkant und seine sichtbare Lauffläche läuft links/rechts. Alle Tasten nutzen dieselbe PBT-Körnung.

## Nachbesserung nach Willis Rückmeldung

- Gehäuselegenden sind ungefüllte konische Schnitte mit aufgeweiteter Mündung und schrägen Innenwänden. Boundary- und Manifold-Prüfungen laufen beim Aufbau. Das evaluierte Gehäuse verwendet nur Materialindex 0 (Gehäusematerial); dunkler Materialtransfer war nicht die Ursache des flachen Eindrucks.
- Alle Sliderlegenden sind bei gleichen Mittelpunkten 6,5 App-Pixel groß. Die erste, kleinere Fassung wirkte durch die Schnittkanten unruhig. Die unabhängige Prüfung bestätigt die verbesserte Lesbarkeit und erhaltene Abstände im Frontbild; ein echter iPhone-Test bleibt offen.
- SHIFT liegt bei y507 oberhalb der Fassung. Nach Willis Hinweis auf verdeckte Schrift wurde die zuvor nur schräg geprüfte Position y564 verworfen. Die neue Prüfung berücksichtigt Schaft, Griff, Rippen, deren symmetrische Gegenstellung und Fassung in der frontalen App-Projektion. Mindestabstand zur Glyphkontur: 4,81 App-Pixel, gefordert mindestens 3.
- Vier verknüpfte Metallschrauben haben bündige Köpfe, versenkte Fassungen und sechslappige Werkzeugaufnahmen. Dunklere Innenflächen vermeiden die zuvor sternförmig glitzernden Reflexe.
- Der neue Lautsprechereinsatz ist leicht versenkt und tatsächlich durchbohrt. Dunkles Gewebe liegt hinter den unveränderten 20 Lochpositionen. Die ergänzende Headerkamera zeigt beide oberen Schrauben, den ganzen Einsatz und sämtliche ANSICHT-Legenden.

## Prüfung und Grenzen

Die unabhängige Abschlussprüfung von 01/05/07 bestätigt freie SHIFT-Beschriftung, erkennbare Schraubenaufnahmen, vollständigen Lautsprechereinsatz und keine neuen Kontakt-/Oberflächenfehler. Sie bestätigt die räumliche Gravurwirkung in den Makros und die stärkere Lesbarkeit der vergrößerten Legenden. Der SHIFT-Abstandsalgorithmus wurde unabhängig geprüft; die frontale Sichtprüfung bestätigt die vollständig freie Schrift oberhalb der Fassung.

Ein Renderstart brach nach erfolgreicher Modellprüfung in Cycles/Metal ab. Der macOS-Crashreport nennt Shadercache-Kompilierung und eine ungültige Speicherfreigabe. Der Wiederholungslauf erzeugte alle sieben Bilder und endete mit Exit 0 / `TAKTKERN_STUDY_COMPLETE`. Die aktuelle Datei ist im sichtbaren Blender geladen (413 Objekte; `live-view.json`).

Reine Blender-Studie, keine Änderung an App oder Klangmotor. Lokale App-Unit-, Rust- und E2E-Suiten daher nicht erneut ausgeführt; die GitHub-Prüfung wird nach dem Speicherpunkt kontrolliert. Keine mechanische Funktions- oder Fertigungsfreigabe. Geprüfte Endlagen sind zwei symmetrische Projektionen, keine Animation. Das Auswahlrad enthält nur den sichtbaren Kreisbogen. Der Displayausschnitt ist durch seine Screenshot-Auflösung begrenzt. Willis gestalterische Abnahme, echte iPhone-Lesbarkeit, Animationen und fertige Zustands-Exports bleiben offen.

## Auswahlrad: Passung nach weiterer Rückmeldung

Willi findet das Rad weiterhin zu klein für seine Mulde. Sichtbare Form von 131×32 auf 142×40 App-Pixel vergrößert, Mulde 151×46 und Kronenhöhe unverändert. Radius 2,1 statt 1,8 hält die Enden ungefähr auf ihrer bisherigen Tiefe. Alle sieben Bilder erfolgreich neu gerendert. Unabhängige Prüfung von 01/03 bestätigt sichtbare umlaufende Spalte, keine Kollisionen, erhaltene Links-rechts-Drehrichtung und erkennbaren Mittelindex. SHIFT bleibt frei. Gespeicherte Szene erneut in Blender geladen, dort die Nahansicht der Bedienelemente eingestellt.
