"""TAKTKERN form/material study, independently modelled from Willi's references.
Run in a NEW background Blender process. Does not edit the application mockup.
"""
import bpy, json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import werkstatt as W
from werkstatt import *

OUT = Path(__file__).resolve().parent
OUT.mkdir(parents=True, exist_ok=True)
# Layout seit 27.11.2026 (Willi, Reddit-Feedback; Probe in ../layout-probe abgenommen): die vier Regler direkt unter dem
# Display und unter ihren Werten, die Rad-Reihe darunter.
# Regler: Mitte y 413,75 (Ring 6 px unter dem Display), je 20 px rechts vom Anfang ihrer Wertespalte im Display.
# Rad-Reihe: Tasten-Oberkante 450, Rad-Mulde 447–493: 11,5 px Luft zum Regler-Ring, 10 px bis zu den Funktionstasten.
REGLER_Y, REGLER_X, RAD_Y = 413.75, [112, 181.3, 250.4, 321.2], 450
RAD_MITTE = (202.5, RAD_Y + 20)

GH = W.GRAVUR_HANDY  # Gravur-Größen der Handy-Layouts (werkstatt.py)

# Full app layout: the face is 390 x 844 (Materialien und Bauteile in werkstatt.py).
layout=json.loads((OUT/'app-layout.json').read_text())
housing=W.gehaeuse(390,844,[(1,50,4,744),(385,50,4,744)])

print('STAGE transport',flush=True)
# Complete transport/header.
play=keycap('PLAY',14,56,44,42)
triangle(play,'PLAY symbol',36,77,12)
rec=keycap('REC',65,56,44,42);led('REC',87,77,False)
dial('MASTER',316.5,75,36.2,.8)  # mittig zwischen Kopf-Display (bis 292) und Lautsprecher (ab 341)
lautsprecher(341,56)
schrauben([(16,40),(374,40),(16,826),(374,826)])

# Recessed displays. The large display uses the actual app's SPIEL screenshot.
displayframe('HEADER',116,54,176,46)
# Kopf-Display mit dem echten Inhalt der App (Willi 2026-11-27: die frühere Studien-Schrift war kleiner als in der App).
picture('HEADER / real content',OUT/'app-header-reference.png',120,58,168,38,-.0695)
displayframe('DISPLAY',14,136,362,250)
picture('DISPLAY / real PLAY content',OUT/'app-display-reference.jpg',18,140,354,242,-.067)

print('STAGE sliders',flush=True)
slider('ANSICHT',193.31,123,260,14,28,12,[(89.31+52*i,123) for i in range(5)])
engrave(housing,'VIEW',34,121,GH['titel'],.004)
for i,txt in enumerate(['TRACK','ALL','SONG','PROJECT','SETUP']):engrave(housing,txt,89.31+52*i,108.5,GH['stellung'],.004)  # 2,5 px näher am Schieber (Willi 2026-11-27)
slider('SEITE',24,444.5,18,100,16,23,[(24,404.5+16*i) for i in range(6)])
for i,txt in enumerate(['TONE','NOTE','TIMING','LOCK','TRACK','MODE']):engrave(housing,txt,41,404.5+16*i,GH['stellung'],.004,align='LEFT')

print('STAGE selection wheel',flush=True)
rad(*RAD_MITTE)
for x,direction,name in [(82,-1,'BACK'),(285,1,'NEXT')]:
    o=keycap(name,x,RAD_Y,38,40);triangle(o,name+' symbol',x+19,RAD_Y+20,9,direction)
keycap('SET',330,RAD_Y,46,40,'orange',[('SET',23,14,GH['set']),('UNDO',23,28.5,GH['undo'])])
for i,cx in enumerate(REGLER_X):dial('ENCODER '+str(i+1),cx,REGLER_Y,41.45,[-.2,1,-1,-1][i])

print('STAGE keys',flush=True)
# Fixed function keys; every key has an inset LED lens, only SPIEL lit.
# SHIFT retains the selected metal toggle; the app footprint is not a keycap.
# Tight circular bore hugs the retaining ring; the lever projects over the face.
shift_clearance,legend_app=shift(40,537,GH['shift'])
# Stays inside the 14/503/52/84 zone: above the zone floor (587) and the pad bank (594), left of the function keys (73).
assert legend_app[0]<=587 and legend_app[1]>=14 and legend_app[2]<=66, f'SHIFT legend leaves its zone: {legend_app}'
print(f'SHIFT_LEGEND_APP bottom {legend_app[0]:.2f} x {legend_app[1]:.2f}-{legend_app[2]:.2f}',flush=True)
print(f'SHIFT_LEGEND_CLEARANCE_BOTH_STOPS {shift_clearance:.2f}px',flush=True)
switch_records=[{'name':'SHIFT','zone':[14,503,52,84],'centre':[40,537],'type':'metal lever / latching SHIFT (up = off, down = on)','legend_centre':[40,568],'legend_clearance_both_stops_px':shift_clearance}]
# Willi 2026-10-25: EDIT ohne SHIFT (groß), PART mit SHIFT (klein). Englische Gravur (Glossar B, 2026-10-27);
# die Objektnamen bleiben deutsch, weil export_app_bilder.py daraus die Dateinamen (spiel-oben.png …) bildet.
# Belegung seit 2026-11-29 (Willi): Reihe 1 PLAY·TRACK, STEP·KIT, EDIT·PART, MUTE·SOLO; Reihe 2 CHORD·KEY, FX·PUNCH-IN,
# SOUND·SHAPE, MIX·MASTER. Die Bauteilnamen bleiben, weil die App die Bilder so lädt: AKKORD trägt STEP/KIT,
# DRUMS trägt CHORD/KEY.
for row,items in enumerate([[('SPIEL','PLAY','TRACK'),('AKKORD','STEP','KIT'),('BEARBEITEN','EDIT','PART'),('STUMM','MUTE','SOLO')],[('DRUMS','CHORD','KEY'),('FX','FX','PUNCH-IN'),('SOUND','SOUND','SHAPE'),('MIX','MIX','MASTER')]]):
 for col,(name,a,b) in enumerate(items):
    keycap(name,73+77.5*col,503+45.5*row,70.5,38.5,'dark',[(a,35.25,11,GH['taste'])]+([(b,35.25,22.5,GH['zweit'])] if b else []),a=='PLAY')

print('STAGE pads',flush=True)
# Live PLAY pad labels and states from the captured DOM (English app 0.1.33, 2026-10-29), with identical PBT surfaces.
pocket('PAD bank',14,594,362,218,.045,9)
W.padtray=padtray=rect('PAD bank / common inset floor',14.6,594.6,360.8,216.8,-.050,.014,aluminium,8)
pad_records=[]
for i,c in enumerate([c for c in layout['controls'] if c['zone']=='pad']):
    parts=c['text'].split('\n');main=parts[-1];tag=parts[0] if len(parts)>1 else ''
    kind='pale' if '217' in c['bg'] else 'orange' if '255, 90' in c['bg'] else 'light'
    # Left-aligned with the app's 7 px pad padding, so longer legends (OCT ↓) stay on the cap.
    txt=[(main,7.5,31,12,'LEFT')]
    if tag:txt.append((tag,7.5,11,5,'LEFT'))
    keycap('PAD %02d'%(i+1),c['x'],c['y'],c['w'],c['h'],kind,txt)
    pad_records.append({'index':i+1,'text':c['text'],'state':kind,'rect':[c['x'],c['y'],c['w'],c['h']]})

# Separate swatches explain states without falsifying the active SPIEL arrangement.
state_keys=[]
state_before=set(bpy.data.objects)
for i,(kind,title) in enumerate([('dark','DARK'),('light','LIGHT'),('pale','PALE ORANGE'),('orange','ORANGE'),('dark','MARKED')]):
    x=500+i*92
    o=keycap('STATE '+title,x,420,81.75,45.75,kind,[('F4',40.875,24,12)])
    state_keys.append(keys.pop())
    label('State caption '+title,title,x+40.875,481,-.35,6,fill,True)
    if title=='MARKED':
        ring=rect('STATE / orange inset perimeter',x+3.2,423.2,75.35,39.35,.119,.004,green,3)
        c=rect('SM_Cutter_state_border',x+4.4,424.4,72.95,36.95,.05,.15,black,2)
        difference(ring,c,'Open orange state border',True)
state_objects={obj for obj in set(bpy.data.objects)-state_before if not obj.hide_render}
for obj in state_objects:obj.hide_render=True
print('STAGE finish',flush=True)
abschluss()
# Cameras: exact face-on view is the layout proof; oblique views reveal the real cavities.
area('Studio / broad softbox',(-6,5,10),1350,6,12)
area('Studio / edge reflection',(5,2,8),750,2,10)
area('Studio / front fill',(0,-8,6),450,7,3)
cam=camera('Camera / overview',(0,0,32),(0,0,0),17.7)
angle=camera('Camera / material detail',(-11,-13,32),(0,0,0),18.8)
controls=camera('Camera / controls',(1,-4,9),(0,-.65,0),8.3)
macro=camera('Camera / slider detail',(-5,-.5,6),(*xy(35,435),0),3.7)
buttons=camera('Camera / button detail',(-4,-8,9),(0,-3.8,0),8.2)
headercam=camera('Camera / header machining',(0,4,14),(*xy(195,77),0),8.35)
statecam=camera('Camera / pad states',(xy(725,450)[0],xy(725,450)[1]-5,14),(*xy(725,450),0),9.7)
area('Studio / swatch softbox',(*xy(725,355),7),900,10,3,(*xy(725,450),0))
scene.camera=cam;scene.render.resolution_x=1120;scene.render.resolution_y=2400
scene['Revision']='PLAY layout 2026-11-27: knobs under the display values, wheel row below, larger engravings, KEY under CHORD.'
scene['State']='PLAY / TRACK 09 / A MINOR / 16 pads (English app 0.1.33)'
scene['Study_only']='Visual design proposal; app unchanged. Dynamic pad legends represented by engraved current-state glyphs.'
assert len(keys)==29 and len(switch_records)==1 and len(dial_records)==5 and len(pad_records)==16
for light in [o for o in scene.objects if o.type=='LIGHT']:light.hide_render=(light.name=='Studio / swatch softbox')
bpy.ops.file.pack_all();bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'taktkern-materialstudie.blend'))
if '--build-only' not in sys.argv:
 for ca,name,w,h in [(cam,'01-overview',1120,2400),(angle,'02-material-detail',1400,2400),(controls,'03-controls-detail',1800,1150),(macro,'04-fader-detail',1600,1200),(buttons,'05-key-detail',1800,1200),(statecam,'06-pad-states',2000,550),(headercam,'07-header-detail',2200,1000)]:
    if '--housing-check' in sys.argv and ca not in [macro,buttons,headercam]:continue
    if '--only-pad-states' in sys.argv and ca!=statecam:continue
    if '--overview-only' in sys.argv and ca!=cam:continue
    if '--controls-only' in sys.argv and ca!=controls:continue
    if '--detail-check' in sys.argv and ca not in [controls,statecam]:continue
    if '--mechanical-check' in sys.argv and ca not in [macro,buttons]:continue
    for light in [o for o in scene.objects if o.type=='LIGHT']:
        light.hide_render=(light.name!='Studio / swatch softbox') if ca==statecam else (light.name=='Studio / swatch softbox')
    for obj in state_objects:obj.hide_render=(ca!=statecam)
    scene.camera=ca;scene.render.resolution_x=w;scene.render.resolution_y=h;scene.render.filepath=str(OUT/(name+'.png'));bpy.ops.render.render(write_still=True)
 for obj in state_objects:obj.hide_render=True
 scene.camera=cam;scene.render.resolution_x=1120;scene.render.resolution_y=2400
(OUT/'build-report.json').write_text(json.dumps({'revision':scene['Revision'],'canvas':[390,844],'rad':list(RAD_MITTE),'keys':keys,'dials':dial_records,'switches':switch_records,'sliders':slider_records,'pads':pad_records,'objects':len(scene.objects),'state_examples':state_keys,'selection_wheel':{'visible_size_px':[142,40],'pocket_px':[151,46],'crown_z':.20},'views':7,'render':'Cycles Metal 96 samples','app_modified':False},indent=2))
print('TAKTKERN_STUDY_COMPLETE')
