#!/bin/zsh
# Rendert nur die acht Funktionstasten (oben/gedrückt) der Hauptvariante neu, in allen vier Layouts, dazu je Layout das
# Referenzbild (zeigt alle Tasten; bildvergleich.spec.ts misst das Hochformat dagegen). Anlass: neue Belegung (Willi
# 2026-11-29): Reihe 1 PLAY·TRACK, STEP·KIT, EDIT·PART, MUTE·SOLO; Reihe 2 CHORD·KEY, FX·PUNCH-IN, SOUND·SHAPE,
# MIX·MASTER. Die Bauteile heißen weiter akkord (trägt STEP/KIT) und drums (trägt CHORD/KEY), weil die App so lädt.
# Baut vorher Studie (build_study.py --build-only) und die drei breiten Layouts (build_layout.py) mit der neuen Schrift.
# Gehäuse, Regler, Rad, Pads, PLAY, REC, Pfeile und SET bleiben, wie sie sind (--weiter behält jedes vorhandene Bild).
# Außerhalb der Sandbox starten. Bricht Metal beim Shadercache ab (FEHLER G9), setzt der nächste Versuch fort.
# Aufruf aus dem Repo: zsh docs/design/app-bilder/tasten_neu_rendern.sh   Danach: node scripts/app-bilder-uebernehmen.mjs
cd "${0:A:h}/../../.."
B=/Applications/Blender.app/Contents/MacOS/Blender
A=docs/design/app-bilder
L=docs/design/breite-layouts
log=$A/bilder/render-tasten-studie.log
for versuch in 1 2 3 4; do
  $B --background --python docs/design/materialstudie/build_study.py -- --build-only > $log 2>&1
  if grep -q TAKTKERN_STUDY_COMPLETE $log; then echo "STUDIE $(date +%H:%M)"; break; fi
  echo "ABBRUCH Studie Versuch $versuch"
done
for layout in quer ipadQuer ipadHoch; do
  log=$L/render-$layout.log
  for versuch in 1 2 3 4; do
    $B --background --python $L/build_layout.py -- $layout > $log 2>&1
    if grep -q "TAKTKERN_LAYOUT_COMPLETE $layout" $log; then echo "LAYOUT $layout $(date +%H:%M)"; break; fi
    echo "ABBRUCH Layout $layout Versuch $versuch"
  done
done
for layout in hoch quer ipadQuer ipadHoch; do
  wurzel=$A/bilder
  [ $layout != hoch ] && wurzel=$wurzel/$layout
  for t in akkord bearbeiten drums fx mix sound spiel stumm; do rm -f $wurzel/3x/$t-oben.png $wurzel/3x/$t-gedrueckt.png; done
  rm -f $wurzel/referenz.png
  opt=(--nur tasten,referenz --weiter)
  [ $layout != hoch ] && opt+=(--layout $layout)
  log=$A/bilder/render-tasten-$layout.log
  for versuch in 1 2 3 4; do
    $B --background --python $A/export_app_bilder.py -- $opt > $log 2>&1
    if grep -q APPBILDER_FERTIG $log; then echo "FERTIG $layout $(date +%H:%M)"; break; fi
    echo "ABBRUCH $layout Versuch $versuch"
  done
done
echo TASTEN_NEU_FERTIG
