#!/bin/zsh
# Alle App-Bilder neu rendern, in allen Layouts und Skins (Nachtlauf für Build 49). Anlass: größere Gravuren (Backlog F1,
# Willi 2026-11-23) und das neue Layout mit den Reglern über der Rad-Reihe (Willi 2026-11-27): Gehäuse, Regler, Master,
# Rad und Tasten liegen an neuen Stellen, darum bleibt kein altes Bild gültig. Voraussetzung: Studie und breite Layouts
# sind gebaut (build_study.py und build_layout.py für quer, ipadQuer, ipadHoch).
# Lange Laufzeit (der volle Skin-Lauf am 30.10. dauerte knapp 4 h, mit der Hauptvariante etwa 6 h), außerhalb der
# Sandbox; Willi bespricht den Start vorher.
# Aufruf aus dem Repo: zsh docs/design/app-bilder/neu_rendern.sh   Danach: node scripts/app-bilder-uebernehmen.mjs
# Die alten Bilder werden zuerst gelöscht; --weiter setzt danach einen abgebrochenen Lauf fort (bricht Metal beim
# Shadercache ab, FEHLER G9, rendert der nächste Versuch nur das Fehlende).
cd "${0:A:h}/../../.."
B=/Applications/Blender.app/Contents/MacOS/Blender
A=docs/design/app-bilder
for wurzel in $A/bilder $A/bilder/02-pastellgelb-blau $A/bilder/03-grau-gruen; do
  for sub in 3x quer/3x ipadQuer/3x ipadHoch/3x; do
    rm -f $wurzel/$sub/*.png(N)
  done
  rm -f $wurzel/referenz.png $wurzel/quer/referenz.png $wurzel/ipadQuer/referenz.png $wurzel/ipadHoch/referenz.png
done
for layout in hoch quer ipadQuer ipadHoch; do
  opt=(); [ $layout != hoch ] && opt+=(--layout $layout)
  log=$A/bilder/render-neu-$layout.log
  for versuch in 1 2 3 4; do
    $B --background --python $A/export_app_bilder.py -- $opt --weiter > $log 2>&1
    if grep -q APPBILDER_FERTIG $log; then echo "FERTIG haupt $layout"; break; fi
    echo "ABBRUCH haupt $layout Versuch $versuch"
  done
done
zsh $A/skins_rendern.sh
echo NEU_RENDERN_FERTIG
