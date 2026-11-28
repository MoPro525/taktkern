# TAKTKERN · App-Bilder (B32)

Stand 18.10.2026. Alle Bildebenen der Gerätefront aus der Blender-Materialstudie, fertig für den Einbau in die App
(Lauf 14). Keine Änderung an `app/` oder `engine/`. Quelle ist die unveränderte Studie
(`../materialstudie/taktkern-materialstudie.blend`), Variante 1 Silber/Graphit/Cognac.

**Hotfix B42 (20.10.2026, Regel H1):** SHIFT rastet ein. Aus = Hebel oben (`shift-aus.png`), an = Hebel unten
(`shift-an.png`); die Gravur SHIFT steht unter der Fassung (Mitte 40 / 567, gespiegelt an der Hebelachse 537) und ist
in beiden Stellungen frei: Abstand zum Hebel unten 4,81 px, so viel wie vorher oben (`build_study.py` prüft beide
Endlagen und die Zone). Der SHIFT-Ausschnitt ist größer (0, 480, 70 × 145), weil der weiche Schatten des Hebels
unten aus dem alten Ausschnitt lief und als Kante unter der Gravur endete (Willi 20.10.); die Randwarnung des
Exporters greift jetzt ab 2 % Deckung. Neu gerendert: Gehäuse, SHIFT, Referenz; alles andere unverändert vom 18.10.

## Entscheidungen (Willi, 18.10.2026, aus der Einbauprobe)

- **3×** für alle Bilder: zwischen 3× und 3,4× sah Willi am Pro Max keinen sicheren Unterschied.
- **Kontrast „Hoch“:** Farbtransformation mit Look „AgX – High Contrast“; Materialien der Studie unverändert.
- **Gedrückt** = 6 px tiefer und 5 % kleiner, für Pads und alle Tasten (3 px ohne Verkleinerung war nicht zu sehen).
- **Master:** 55 Bilder in 5°-Schritten von −135° bis +135°.
- **Markiertes Pad:** Auswahlrahmen live als HTML, nicht im Bild → Pads in vier Farbzuständen.
- **Endlos-Regler:** je Regler ein eigener Bildsatz. Lichttest: Regler 4 ist im Mittel 20 Stufen (von 255) heller
  als Regler 1, weil das Metall die ortsfesten Studiolichter spiegelt; ein gemeinsamer Satz fiele auf.
  Pads teilen einen Satz: die matte Kappe schwankt über das Padfeld nur um 2 bis 6 Stufen.

## Teile

Alle Angaben in App-Pixeln des 390×844-Gehäuses; Bildpixel (0,0) = App-Punkt `rect.x/rect.y`, Rechtecke auf einem
5-px-Raster. Die vollständige Zuordnung mit Dateien, Umriss, Schattenrand, Drehpunkt, Stopps und Zuständen steht in
[zuordnung.json](zuordnung.json).

| Teil | Art | Bilder | Rechteck | Hinweis |
|---|---|---:|---|---|
| Gehäuse | Hintergrund | 1 | 0, 0, 390 × 844 | leere Mulden, Rändelringe, Faderbasen, fester SHIFT-Sockel, Schrauben, Lautsprecher, feste Gravuren, schwarze Displayflächen; Ecken transparent |
| Regler 1–4 | endlos | je 24 | 85 / 160 / 235 / 310, 435, 65–70 × 70 | Bild n+1 = eine Raste (15°) im Uhrzeigersinn, Bild 0 = Index 12 Uhr |
| Master | Anschlag | 55 | 290, 45, 65 × 65 | Bild = round(Wert × 0,54), Bild 27 = 0° |
| Auswahlrad | Walze | 8 | 115, 380, 175 × 70 | vollständige Walze mit 148 Rillen (4,46 px Abstand), Bild n+1 = 1/8 Rille nach rechts, zyklisch |
| ANSICHT-Griff | Schieber | 1 | 60, 100, 80 × 40 | Stellung 0 (SPUR), verschoben um 52 px je Stellung |
| SEITE-Griff | Schieber | 1 | 0, 380, 50 × 70 | Stellung 0 (KLANG), verschoben um 16 px je Stellung |
| SHIFT-Hebel | Schalter | 2 | 0, 480, 70 × 145 | aus = Hebel oben, an = Hebel unten (Spiegelbild); rastet ein, Gravur unter der Fassung bleibt frei |
| PLAY, REC, ◀, ▶, SET | Taste | je 2 | je eigenes Rechteck | oben/gedrückt, Symbole und Schrift fest im Bild |
| 8 Funktionstasten | Taste | je 2 | je eigenes Rechteck | oben/gedrückt, Schrift fest im Bild, LED-Linse aus |
| Pad | Taste | 8 | 10, 590, 110 × 70 | dunkel, hell, hellorange, orange × oben/gedrückt; für alle 16 Plätze verschoben |

**Live in der App (HTML):** Displayinhalt über den schwarzen Flächen (Kopf 116, 54, 176 × 46; Haupt 14, 136,
362 × 250), LED-Leuchten über den Linsen (Positionen in `zuordnung.json → live.leds`, REC 87 / 77), Pad-Schrift
mit CSS-Gravur (schrumpft gedrückt mit), Auswahlrahmen der Pads.

## Dateien

- [export_app_bilder.py](export_app_bilder.py) rendert alles reproduzierbar, aus dem Repo und außerhalb der
  Sandbox: `Blender --background --python docs/design/app-bilder/export_app_bilder.py` (≈ 420 Renders, mit
  Netzteil knapp 2 Stunden; bricht Metal beim Shadercache ab, einmal neu starten, FEHLER G9). `-- --weiter`
  setzt einen abgebrochenen Lauf fort und rendert nur Fehlendes, `-- --nur rad,shift` nur einzelne Teile.
- [index.html](index.html) ist die Prüfseite: ganze Front, alle Teile bedienbar, Pad-Sätze SPIEL / DRUMS / alle
  hell, Auswahlrahmen, Live-Ebenen, Bildränder, Referenz-Blinkvergleich, Speichertabelle. Lokal über einen
  Dateiserver öffnen (lädt `zuordnung.json`). Das Hauptdisplay zeigt als Platzhalter ein Foto der heutigen App
  (`bilder/live/display-spiel.jpg`, 450 × 308, darum unscharf).
- [nachweis.mjs](nachweis.mjs) macht die Fotos in `nachweis/` (WebKit, 390 × 844, Gerätepixel 3) und misst die
  Passung gegen `bilder/referenz.png`: `node docs/design/app-bilder/nachweis.mjs`.

## Wie die Ebenen entstehen

Orthografische Kamera exakt auf dem 390×844-Raster, Licht der Studie fest. Jede bewegliche Ebene entsteht aus drei
Renders desselben Ausschnitts: Teil mit Shadow-Catcher (Deckung und Farbe), Szene mit Teil, Szene ohne Teil. Alpha
ergibt sich aus dem Verhältnis „mit“ zu „ohne“; so ergibt die Ebene über dem Gehäuse im Anzeigeraum wieder das
Blender-Bild. Der Shadow-Catcher allein rechnet in linearem Licht und machte die Schatten im Browser zu dunkel
(FEHLER.md Nr. 112). Pixel, die ein Teil nicht verändert, bleiben frei.

## Prüfung (`nachweis/ergebnis.json`)

**Passung.** Alle Ebenen in Grundstellung (Pads hell, ohne Live-Ebenen) in WebKit zusammengesetzt, Pixel für Pixel
gegen das Referenzbild verglichen, in dem alle Teile in einem Render stehen. Mittlere Abweichung in Stufen von 255:

| Bereich | Mittel |
|---|---|
| ganze Front (innen) | 2,1 |
| Regler 1–4 | 1,6 / 2,1 / 2,0 / 1,7 |
| Master | 0,9 |
| Auswahlrad | 3,0 |
| ANSICHT / SEITE | 1,0 / 0,8 |
| SHIFT | 1,0 |
| Tasten | 1,4 bis 2,2 |
| Pad 1 / Pads 2–16 | 2,3 / 4,0 bis 9,0 |

Jede Ebene allein (Ebene über „ohne“ gegen „mit“) weicht höchstens 0,97 im Mittel ab (`messung` in
`zuordnung.json`). Die Pads 2–16 liegen höher, weil sie den Bildsatz von Pad 1 benutzen: kein Versatz (eine
Verschiebung um ganze Pixel verbessert nichts), sondern 2 bis 6 Stufen andere Helligkeit durch das ortsfeste Licht.
Das ist der bewusst gewählte Kompromiss für eine Pad-Geometrie. Kein Schatten wird am Bildrand abgeschnitten (keine
Randwarnung im ganzen Lauf).

**Bewegung.** 90° Fingerkreis an Regler 3 = 6 Rasten. Master 20 px hochgezogen = Wert 60. Rad 10 px gewischt =
Bild 2. ANSICHT auf SONG und SEITE auf LOCK gezogen und losgelassen = genau diese Stellungen. SHIFT: Start aus,
erste Berührung an, zweite aus (`nachweis/webkit-07-shift-beide-stellungen.png`). SPIEL, SET, PLAY und Pad 6
gedrückt, solange die Maus liegt. Keine Konsolenfehler.

## Speicher

| Teil | Bilder | Datei | entpackt |
|---|---:|---:|---:|
| Gehäuse | 1 | 2,33 MB | 11,3 MB |
| 4 Endlos-Regler | 96 | 2,36 MB | 15,6 MB |
| Master | 55 | 1,17 MB | 8,0 MB |
| Auswahlrad | 8 | 0,73 MB | 3,4 MB |
| Fader | 2 | 0,03 MB | 0,2 MB |
| SHIFT | 2 | 0,04 MB | 0,7 MB |
| Tasten | 26 | 0,98 MB | 5,2 MB |
| Pads | 8 | 0,41 MB | 2,1 MB |
| **Summe** | 198 | **8,0 MB** | **46,5 MB** |

Entpackt = Breite × Höhe × 4 Byte je Bild; werden alle Bilder vorgeladen und dekodiert (wie auf der Prüfseite),
belegt die WebView diese Summe. Für aktuelle iPhones unkritisch. Mehr als die Hochrechnung aus der Einbauprobe (36 MB), weil die
Rechtecke der Regler und des Masters großzügiger sind. Spielraum, falls nötig: Rechtecke auf den gemessenen Inhalt
(`messung → inhaltPx`) zuschneiden.

## Für Lauf 14 (Einbau)

- Bilder nach `zuordnung.json` absolut im 390×844-Gehäuse platzieren; `Rahmen.tsx` skaliert das Ganze wie bisher.
- Drehregler: Bild aus der Fingerraste (`drehen.ts → rasten`), nicht aus dem Wert; Master aus dem Wert.
- Auswahlrad: Lauffläche folgt dem Finger, ein Bild je 1/8 Rille (0,56 px).
- Alle Bilder eines Teils vorladen, damit beim Drehen nichts nachlädt.
- Pad-Schrift, LEDs, Displays und Auswahlrahmen bleiben HTML; die Gravur-CSS steht in `index.html`.
- Die Bildvergleich-Specs der App brechen erwartungsgemäß und brauchen neue Referenzbilder.

## Einbauprobe (17./18.10.2026)

Vorlauf mit einem Gehäuseausschnitt, Regler 1, SEITE-Griff und einem Pad in 3× und 3,4×. Gemessen: Teile sitzen
pixelgenau (0,2 bis 1,1 Stufen); 3,4× kostet 28 % mehr Speicher und App-Größe. Willis Urteil am iPhone führte zu den
Entscheidungen oben. Belege: `nachweis/kontraststufen-ohne-punchy-mittel-hoch.png`; Fotos des Druckzustands aller
Pad-Farben aus Runde 2 im Commit `c195ca2` (`docs/design/einbauprobe/nachweis/webkit-3x-07-druck-*.png`). Das
Vergleichsblatt der Druckstufen (3 px, 5 px, 5 px + 3 %, 6 px + 5 %) ging vor dem Commit verloren. Probeseite (eingefroren):
https://claude.ai/artifact/7NvFBRbZbtkx6r9whr6FKU

## Abweichungen von der Studie (genannt, nicht still geändert)

- Regler-Index für Bild 0 auf 12 Uhr (die Studie zeigte Werte).
- Auswahlrad als vollständige Walze mit 148 Rillen statt des sichtbaren Bogens mit 35 Rillen; Form, Radius, Breite
  und Material gleich.
- Kontrast „Hoch“ statt ohne Look; gedrückt 6 px tiefer und 5 % kleiner (die Verkleinerung ist keine Optik,
  sondern macht das Drücken frontal sichtbar).
- LED-Linsen im Bild aus; die Studie zeigte SPIEL leuchtend.
- Pad-Schrift wie in der App (Tag oben links, Name unten links) statt eingeschnittener Studienlegenden.
- Ein Pad-Bildsatz für alle 16 Plätze (siehe Passung).
