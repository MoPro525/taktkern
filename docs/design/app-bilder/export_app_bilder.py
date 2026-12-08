"""TAKTKERN App-Bilder (B32): rendert aus der kanonischen Materialstudie alle Bildebenen für den App-Einbau.

Ganze Front ohne bewegliche Teile, vier Endlos-Regler (je 24 Bilder, 15° je Raste), Master (55 Bilder, 5° von
−135° bis +135°), Auswahlrad als vollständige Walze (8 Bilder je Rille), ANSICHT- und SEITE-Griff, SHIFT-Hebel in
aus (oben) und an (unten), alle Tasten oben/gedrückt, Pad in vier Farbzuständen oben/gedrückt. Jede Ebene ist frontal
orthografisch auf das 390×844-Layout der App registriert: Bildpixel (0,0) = App-Punkt (rect.x, rect.y).
Entscheidungen aus der Einbauprobe (Willi, 18.10.2026): 3×, Look „AgX – High Contrast“, gedrückt 6 px tiefer und
5 % kleiner, markiertes Pad als HTML-Rahmen, jeder Endlos-Regler mit eigenem Bildsatz (Lichttest).

Die .blend wird nur gelesen, nie gespeichert. Aufruf aus dem Repo (außerhalb der Sandbox, FEHLER G9; bricht Metal
beim Shadercache ab, einmal neu starten):
  Blender --background --python docs/design/app-bilder/export_app_bilder.py -- [--nur gehaeuse,regler,...]
       [--samples 96] [--cpu] [--roh-behalten] [--layout quer|ipadQuer|ipadHoch] [--skin 02-pastellgelb-blau|03-grau-gruen|04-xmas]
Teile für --nur: gehaeuse, regler, master, rad, fader, shift, tasten, pad, referenz.

--layout (breite Layouts, docs/design/breite-layouts): liest die .blend und den Bericht von build_layout.py statt der
Studie, schreibt nach bilder/<layout>/3x und zuordnung-<layout>.json. Regler, Master und Rad haben dort dieselbe Form
wie im Hochformat; ihre Bilder übernimmt die App aus dem Hochformat (Standard ohne regler, master, rad).

--skin (Skins S1–S6, Willi 2026-10-30): färbt die Szene mit den Werten aus docs/design/produktbibel/farbvarianten.py um
und schreibt nach bilder/<skin>/3x bzw. bilder/<skin>/<layout>/3x. Die Zuordnung bleibt unverändert, weil die Geometrie
aller Skins gleich ist; ohne --skin entsteht die Hauptvariante.

--skin 04-xmas (XMAS-Update 1.2.0, Entwurf „Tannenbaum“): statt umzufärben lädt der Export docs/design/xmas-skin/
xmas_tanne.py in die offene Szene. Das Skript färbt um und legt die Deko als festen Teil des Gehäuses an. Das Rad
trägt dort Zuckerstangen-Streifen, die sich alle 4 Rillen wiederholen; darum hat dieser Skin 32 Rad-Bilder statt 8
(gleicher Schritt von 1/8 Rille je Bild).
"""
import bpy, json, math, runpy, sys, time, shutil
from pathlib import Path
from mathutils import Vector
import numpy as np

HIER = Path(__file__).resolve().parent
STUDIE = HIER.parent / 'materialstudie'
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

def opt(name, default=None):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default

LAYOUT = opt('--layout')
BREIT = HIER.parent / 'breite-layouts'
BLEND = BREIT / 'blender' / f'taktkern-{LAYOUT}.blend' if LAYOUT else STUDIE / 'taktkern-materialstudie.blend'

S = 3.0                       # Willi 18.10.: 3× gegen 3,4× kein sichtbarer Unterschied
LOOK = 'AgX - High Contrast'  # Willi 18.10.: „Hoch“
HUB_PX, DRUCK_SKALA = 6, .95  # Willi 18.10.: gedrückt 6 px tiefer, 5 % kleiner
NUR = set(opt('--nur').split(',')) if opt('--nur') else ({'gehaeuse', 'fader', 'shift', 'tasten', 'pad', 'referenz'} if LAYOUT else None)
SAMPLES = int(opt('--samples', 96))
WEITER = '--weiter' in ARGS  # fertige Bilder eines abgebrochenen Laufs behalten, nur Fehlendes rendern
sys.path.insert(0, str(HIER.parent / 'produktbibel'))
from farbvarianten import HAUPTVARIANTE, VARIANTEN, faerben  # eine Quelle mit Produktbibel und Release-Film
SKIN = opt('--skin')
XMAS = '04-xmas'
assert SKIN in (None, XMAS, *VARIANTEN), f'unbekannter Skin: {SKIN}'
FARBVARIANTE = SKIN or HAUPTVARIANTE
WURZEL = HIER / 'bilder' / (SKIN or '')
BILDER = WURZEL / (f'{LAYOUT}/3x' if LAYOUT else '3x')
ROH = WURZEL / (f'{LAYOUT}/_roh' if LAYOUT else '_roh')

bpy.ops.wm.open_mainfile(filepath=str(BLEND))
if SKIN == XMAS:
    runpy.run_path(str(HIER.parent / 'xmas-skin' / 'xmas_tanne.py'), run_name='xmas_tanne')  # färbt um, legt die Deko an, prüft sie
elif SKIN:
    faerben(SKIN, [])  # Display bleibt HTML und wird hier nicht gerendert
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.view_settings.look = LOOK
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.seed = 0
scene.cycles.use_animated_seed = False
scene.render.use_persistent_data = True
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_depth = '8'
scene.render.image_settings.compression = 100
prefs = bpy.context.preferences.addons['cycles'].preferences
if '--cpu' in ARGS:
    scene.cycles.device = 'CPU'
else:
    prefs.compute_device_type = 'METAL'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'METAL'
    scene.cycles.device = 'GPU'

# Koordinaten wie build_study.py: eine Szeneneinheit = 50 App-Pixel, Mitte des Gehäuses im Ursprung.
U = 1 / 50
HUB = HUB_PX * U
if LAYOUT:
    report = json.loads((BREIT / f'bericht-{LAYOUT}.json').read_text())
    BREITE, HOEHE = report['flaeche']
else:
    report = json.loads((STUDIE / 'build-report.json').read_text())
    layout = json.loads((STUDIE / 'app-layout.json').read_text())
    BREITE, HOEHE = 390, 844
def xy(x, y): return ((x - BREITE / 2) * U, (HOEHE / 2 - y) * U)
def app(X, Y): return (X / U + BREITE / 2, HOEHE / 2 - Y / U)
TASTEN = [k['name'] for k in report['keys']]
OB = scene.objects

# LEDs leuchten live (CSS); im Bild sind alle Linsen aus.
for mat in bpy.data.materials:
    if mat.name.startswith('MAT_LED_'):
        p = mat.node_tree.nodes['Principled BSDF']
        p.inputs['Emission Strength'].default_value = 0
        p.inputs['Base Color'].default_value = (.025, .030, .027, 1)

# ---------- Einteilung: fest (Gehäuse-Hintergrund) oder beweglich (eigene Ebene bzw. live) ----------
def taste_von(name):
    for k in TASTEN:
        if name == k or name.startswith(k + ' symbol') or name.startswith(k + ' LED /'):
            return k
        if name.startswith(k + ' / ') and 'recessed guide sleeve' not in name:
            return k
    return None

def beweglich(o):
    n = o.name
    if taste_von(n): return True
    # Die Rändelringe der Regler stehen fest und gehören zum Gehäuse; nur Griff, Einsatz und Index drehen.
    if n.endswith(('/ tall fluted grip', '/ silver inset', '/ index')): return True
    if n.startswith(('ANSICHT /', 'SEITE /')) and n.endswith(('/ stem', '/ raised grip', '/ inset brushed face', '/ dark index')): return True
    if n.startswith(('SHIFT / lever stem', 'SHIFT / tapered finger grip', 'SHIFT / transverse rib')): return True
    if n == 'AUSWAHL / upright wheel exposed rim': return True
    # Displayinhalt bleibt HTML.
    # (Studie: „real PLAY content“, breite Layouts noch „real SPIEL content“)
    if n.startswith('DISPLAY / real') or n == 'HEADER / real content' or n.startswith('Header '): return True
    return False

# Objekte, die schon in der Studie nicht gerendert werden (Cutter, Zustandstafel, Tafel-Licht), bleiben aus.
renderbar = [o for o in scene.objects if o.type in {'MESH', 'FONT', 'CURVE'} and not o.hide_render]
FEST = [o for o in renderbar if not beweglich(o)]
BODEN = OB['Studio floor']

def leer(name, loc):
    e = bpy.data.objects.new(name, None); scene.collection.objects.link(e); e.location = loc; return e

def anhaengen(objekte, eltern):
    bpy.context.view_layer.update()
    for o in objekte:
        mw = o.matrix_world.copy(); o.parent = eltern; o.matrix_world = mw

# ---------- Drehregler: Index für Bild 0 auf 12 Uhr, Griff/Einsatz/Index drehen um die Achse ----------
REGLER = {('master' if d['name'] == 'MASTER' else 'regler-' + d['name'].split()[-1]):
          {'name': d['name'], 'mitte': (d['x'], d['y']), 'durchmesser': d['diameter']} for d in report['dials']}
for r in REGLER.values():
    X, Y = xy(*r['mitte']); ri = r['durchmesser'] * U / 2 * .62
    OB[r['name'] + ' / index'].location = (X, Y + ri * .86, .333)
    r['objekte'] = [OB[r['name'] + ' / ' + t] for t in ['tall fluted grip', 'silver inset', 'index']]
    r['achse'] = leer(r['name'] + ' / Achse', (X, Y, 0)); anhaengen(r['objekte'], r['achse'])
MASTER_WINKEL = [-135 + 5 * i for i in range(55)]

# ---------- Auswahlrad: vollständige Walze statt des sichtbaren Bogens ----------
# Gleicher Radius, gleiche Breite, gleiche Rillenform wie build_study.py; die Rillenzahl ist auf eine ganze Zahl
# je Umfang gerundet (Bogen der Studie: 35 Rillen auf 1,486 rad → 148 je Umdrehung), damit die Walze nahtlos dreht.
RAD_RADIUS, RAD_RILLEN, RAD_SCHRITTE = 2.1, 148, 8   # RAD_SCHRITTE = Bilder je Rille
RAD_BILDER = 4 * RAD_SCHRITTE if SKIN == XMAS else RAD_SCHRITTE  # XMAS: Streifenmuster wiederholt sich erst nach 4 Rillen
RAD_MITTE = tuple(report['rad'])  # auch im Hochformat aus dem Bericht der Studie (Layout seit 27.11.2026)
alt_rad = OB['AUSWAHL / upright wheel exposed rim']
def walze():
    seg = RAD_RILLEN * 16; verts = []; faces = []
    for j, yy in enumerate([-.40, -.385, .385, .40]):
        for i in range(seg):
            a = 2 * math.pi * i / seg
            tooth = (.5 + .5 * math.cos(RAD_RILLEN * a)) ** 5
            rr = RAD_RADIUS - .009 * tooth - (.012 if j in (0, 3) else 0)
            verts.append((rr * math.sin(a), yy, rr * math.cos(a)))
    for j in range(3):
        for i in range(seg):
            a = j * seg + i; b = j * seg + (i + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    for j, yy in [(0, -.40), (3, .40)]:
        mitte = len(verts); verts.append((0, yy, 0))
        for i in range(seg):
            a = j * seg + i; b = j * seg + (i + 1) % seg
            faces.append((a, b, mitte) if j == 3 else (b, a, mitte))
    me = bpy.data.meshes.new('AUSWAHL Walze'); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new('AUSWAHL / vollständige Walze', me); scene.collection.objects.link(o)
    o.location = (*xy(*RAD_MITTE), -RAD_RADIUS + .20)
    me.materials.append(alt_rad.data.materials[0])
    for p in me.polygons: p.use_smooth = True
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    return o
RAD = walze()

# ---------- Fader und SHIFT-Hebel ----------
FADER = {
    'fader-ansicht': {'name': 'ANSICHT', 'achse': 'x', 'stopps': [89.31 + 52 * i for i in range(5)], 'quer': 123,
                      'stellungen': ['TRACK', 'ALL', 'SONG', 'PROJECT', 'SETUP'], 'teil': (75.31, 117, 28, 12)},
    'fader-seite': {'name': 'SEITE', 'achse': 'y', 'stopps': [404.5 + 16 * i for i in range(6)], 'quer': 24,
                    'stellungen': ['TONE', 'NOTE', 'TIMING', 'LOCK', 'TRACK', 'MODE'], 'teil': (16, 393, 16, 23)},
}
if LAYOUT:
    # Schieber senkrecht neben dem Display (Regel 4 der breiten Layouts) oder, im iPad-Querformat seit 27.11.2026,
    # VIEW waagerecht über dem Display (`achse` x im Bericht); Griff in Stellung 0.
    FADER = {('fader-seite' if s['name'] == 'SEITE' else 'fader-ansicht'):
             {'name': s['name'], 'achse': s.get('achse', 'y'), 'stopps': s['stopps'], 'quer': s['quer'], 'stellungen': s['stellungen'],
              'teil': (s['stopps'][0] - 14, s['quer'] - 6, 28, 12) if s.get('achse') == 'x' else (s['quer'] - 8, s['stopps'][0] - 11.5, 16, 23),
              'richtung': s['richtung']} for s in report['schieber']}
for f in FADER.values():
    f['objekte'] = [OB[f['name'] + ' / ' + t] for t in ['stem', 'raised grip', 'inset brushed face', 'dark index']]
HEBEL = [OB['SHIFT / lever stem'], OB['SHIFT / tapered finger grip']] + \
        [o for o in scene.objects if o.name.startswith('SHIFT / transverse rib')]
schwenk = leer('SHIFT / Schwenkachse', OB['SHIFT / spherical pivot'].matrix_world.translation.copy())
anhaengen(HEBEL[:2], schwenk)  # Rippen hängen schon am Griff
# Die Studie modelliert den Hebel nach unten (= SHIFT an, Willi 2026-10-20, B42). Oben (= SHIFT aus) ist sein
# Spiegelbild an der Querebene durch die Kugelmitte. Der Hebel ist symmetrisch, und genau diese Spiegelung prüft
# build_study.py gegen die SHIFT-Gravur unter der Fassung (4,8 px Abstand). Eine Drehung um die Kugelmitte trifft
# sie nicht, weil die Schaftachse nicht durch die Kugelmitte läuft (FEHLER.md Nr. 116).
def shift_stellung(oben): schwenk.scale = (1, -1, 1) if oben else (1, 1, 1)

# ---------- Tasten: Kappe mit allen Schriften, Symbolen und LED-Linsen gemeinsam drücken ----------
TASTEN_ID = {'PLAY': 'play', 'REC': 'rec', 'BACK': 'zurueck', 'NEXT': 'vor', 'SET': 'set'}
tasten = {}
for k in report['keys']:
    if k['name'].startswith('PAD '): continue
    tid = TASTEN_ID.get(k['name'], k['name'].lower())
    teile = [o for o in renderbar if taste_von(o.name) == k['name']]
    mitte = leer(k['name'] + ' / Druckpunkt', (*xy(k['x'] + k['w'] / 2, k['y'] + k['h'] / 2), 0))
    anhaengen(teile, mitte)
    tasten[tid] = {'name': k['name'], 'objekte': teile, 'mitte': mitte, 'teil': (k['x'], k['y'], k['w'], k['h'])}

# ---------- Pads: saubere Kappe ohne Beschriftung, gleicher Querschnitt wie keycap() in build_study.py ----------
def rounded_outline(w, h, r, n=12):
    pts = []
    for cx, cy, a in [(w/2-r, h/2-r, 0), (-w/2+r, h/2-r, 90), (-w/2+r, -h/2+r, 180), (w/2-r, -h/2+r, 270)]:
        for j in range(n + 1):
            angle = math.radians(a + j * 90 / n); pts.append((cx + r*math.cos(angle), cy + r*math.sin(angle)))
    return pts

def rounded(name, loc, w, h, profiles, mat, r):
    verts = []; rings = []; faces = []
    for inset, z in profiles:
        pts = rounded_outline(w-2*inset, h-2*inset, min((w-2*inset)/2, (h-2*inset)/2, max(.0001, r-inset)))
        ids = []
        for x, y in pts: ids.append(len(verts)); verts.append((x, y, z))
        rings.append(ids)
    for a, b in zip(rings, rings[1:]):
        for i in range(len(a)): j = (i+1) % len(a); faces.append((a[i], a[j], b[j], b[i]))
    faces.append(tuple(reversed(rings[0]))); faces.append(tuple(rings[-1]))
    mesh = bpy.data.meshes.new(name); mesh.from_pydata(verts, [], faces); mesh.update()
    o = bpy.data.objects.new(name, mesh); scene.collection.objects.link(o); o.location = loc
    mesh.materials.append(mat)
    for p in mesh.polygons: p.use_smooth = True
    mesh.polygons[-1].use_smooth = False; mesh.polygons[-2].use_smooth = False
    return o

PADS = [(k['x'], k['y'], k['w'], k['h']) for k in report['keys'] if k['name'].startswith('PAD ')] if LAYOUT else \
       [(c['x'], c['y'], c['w'], c['h']) for c in layout['controls'] if c['zone'] == 'pad']
PAD = PADS[0]
PX, PY = xy(PAD[0] + PAD[2] / 2, PAD[1] + PAD[3] / 2)
# gruen und rot (F10, Willi 2026-11-27, Farbprobe abgenommen): DONE und DELETE der Namenseingabe.
PAD_ZUSTAENDE = [('dunkel', 'dark'), ('hell', 'light'), ('hellorange', 'pale'), ('orange', 'orange'), ('gruen', 'green'), ('rot', 'red')]
PROFIL = [(.010, 0), (0, .014), (.008, .145), (.035, .178), (.055, .190)]
kappen = {mat: rounded('App-Bilder / Pad ' + mat, (PX, PY, -.070), PAD[2] * U, PAD[3] * U, PROFIL,
                       bpy.data.materials['MAT_PBT_' + mat], .12) for _, mat in PAD_ZUSTAENDE}
# Für das Referenzbild steht auf jedem der 16 Plätze eine helle Kappe (gleiches Mesh).
ref_kappen = []
for x, y, w, h in PADS:
    o = kappen['light'].copy(); scene.collection.objects.link(o); o.location = (*xy(x + w / 2, y + h / 2), -.070)
    ref_kappen.append(o)
EIGENE = [RAD] + list(kappen.values()) + ref_kappen

# ---------- Rechtecke: Umriss + Schattenrand, auf ein 5-px-Raster gerundet (bei 3× ganze Pixel) ----------
def umriss(objekte):
    bpy.context.view_layer.update()
    pts = [app(*(o.matrix_world @ Vector(c)).xy) for o in objekte for c in o.bound_box]
    return [min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)]

def vereinigt(*boxen):
    return [min(b[0] for b in boxen), min(b[1] for b in boxen), max(b[2] for b in boxen), max(b[3] for b in boxen)]

def rahmen(box, rand=(10, 10, 13, 13)):
    x0 = max(0, math.floor((box[0] - rand[0]) / 5) * 5); y0 = max(0, math.floor((box[1] - rand[1]) / 5) * 5)
    x1 = min(BREITE, math.ceil((box[2] + rand[2]) / 5) * 5); y1 = min(HOEHE, math.ceil((box[3] + rand[3]) / 5) * 5)
    return (x0, y0, x1 - x0, y1 - y0)

def schattenrand(rect, teil):
    x, y, w, h = rect; tx, ty, tw, th = teil
    return {'links': round(tx - x, 2), 'oben': round(ty - y, 2), 'rechts': round(x + w - tx - tw, 2), 'unten': round(y + h - ty - th, 2)}

# ---------- Kamera, Sichtbarkeit, Rendern ----------
cam_data = bpy.data.cameras.new('App-Bilder'); cam_data.type = 'ORTHO'; cam_data.sensor_fit = 'AUTO'
cam = bpy.data.objects.new('Camera / App-Bilder', cam_data); scene.collection.objects.link(cam)
cam_data.clip_start = .1; cam_data.clip_end = 100
scene.camera = cam
for l in [o for o in scene.objects if o.type == 'LIGHT']: l.hide_render = l.name == 'Studio / swatch softbox'
alt_rad.hide_render = True
ALLE = [o for o in renderbar if o is not alt_rad] + EIGENE

def sichtbar(zeigen, faenger=(), transparent=True, aussparen=()):
    """zeigen = normal gerendert, faenger = nur ihr Schatten als Alpha, aussparen = Alpha 0, alles andere aus."""
    z = set(map(id, zeigen)); f = set(map(id, faenger)); h = set(map(id, aussparen))
    for o in ALLE:
        o.hide_render = id(o) not in z and id(o) not in f and id(o) not in h
        o.is_shadow_catcher = id(o) in f
        o.is_holdout = id(o) in h
    scene.render.film_transparent = transparent
    scene.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'

def rendern(rect, pfad):
    x, y, w, h = rect
    cam.location = (*xy(x + w/2, y + h/2), 32); cam.rotation_euler = (0, 0, 0)
    cam_data.ortho_scale = max(w, h) * U
    scene.render.resolution_x = round(w * S); scene.render.resolution_y = round(h * S)
    pfad.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(pfad)
    t = time.time(); bpy.ops.render.render(write_still=True)
    print(f'APPBILDER_RENDER {pfad.relative_to(HIER)} {round(w * S)}x{round(h * S)} {time.time()-t:.1f}s', flush=True)
    return pruefen(pfad)

def lade(pfad):
    img = bpy.data.images.load(str(pfad), check_existing=False); img.colorspace_settings.name = 'Non-Color'
    w, h = img.size; d = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(d); bpy.data.images.remove(img)
    return d.reshape(h, w, 4)[::-1].copy()

def pruefen(pfad, warnen=False):
    """Randprüfung: Ein Schatten, der am Bildrand abgeschnitten wird, zeigt sich als Alpha > 0 am Rand."""
    a = lade(pfad)[..., 3]
    kante = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    rand = float(kante.max())
    ys, xs = np.nonzero(a > 4 / 255)
    inhalt = [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1] if len(xs) else None
    if warnen and (kante > .02).mean() > .02: print(f'APPBILDER_WARNUNG Schatten am Rand abgeschnitten: {pfad.name} {rand:.3f}', flush=True)
    return {'randAlphaMax': round(rand, 4), 'inhaltPx': inhalt, 'bytes': pfad.stat().st_size, 'px': [a.shape[1], a.shape[0]]}

def speichern(arr, pfad):
    h, w = arr.shape[:2]
    img = bpy.data.images.new('App-Bilder Ebene', w, h, alpha=True)
    img.colorspace_settings.name = 'Non-Color'; img.alpha_mode = 'STRAIGHT'
    img.pixels.foreach_set(np.ascontiguousarray(arr[::-1]).ravel())
    img.filepath_raw = str(pfad); img.file_format = 'PNG'; img.save(quality=100)
    bpy.data.images.remove(img)

# Ebenen exakt im Anzeigeraum (Einbauprobe, FEHLER.md Nr. 112): Der Shadow-Catcher liefert den Schatten in linearem
# Licht, der Browser mischt aber fertige AgX-Pixel. Darum wird jede Ebene aus drei Renders desselben Ausschnitts
# errechnet — fang = Teil mit Shadow-Catcher (Deckung und Farbe), mit = Szene mit Teil, ohne = Szene ohne Teil —,
# sodass „Ebene über ohne“ im Anzeigeraum „mit“ ergibt.
def ebene_bilden(fang, mit, ohne, ziel):
    F = lade(fang); M = lade(mit)[..., :3]; B = lade(ohne)[..., :3]
    Lp = F[..., :3] * F[..., 3:4]                       # Teil, vormultipliziert; reiner Schatten ist schwarz
    t = np.clip(np.clip(M - Lp, 0, None).sum(2) / np.maximum(B.sum(2), 1e-4), 0, 1)
    a = np.maximum(1 - t, Lp.max(2))
    a[(a < 3 / 255) & (Lp.max(2) < 1 / 255)] = 0         # Rauschen zwischen „mit“ und „ohne“
    farbe = np.where(a[..., None] > 0, Lp / np.maximum(a[..., None], 1e-6), 0)
    voll = (F[..., 3] > .99) & (Lp.max(2) > 1 / 255)      # ganz gedeckte Pixel: genau das Bild mit Teil
    farbe[voll] = M[voll]; a[voll] = 1
    a[np.abs(M - B).max(2) < 4 / 255] = 0                # Pixel, die das Teil nicht verändert, bleiben frei
    speichern(np.concatenate([np.clip(farbe, 0, 1), a[..., None]], axis=2), ziel)
    return messen(ziel, M, B)

def messen(ziel, M, B):
    """Ebene über „ohne“ gegen „mit“: so genau trifft das Zusammensetzen das Blender-Bild."""
    R = lade(ziel); d = np.abs(R[..., :3] * R[..., 3:4] + B * (1 - R[..., 3:4]) - M).mean(2) * 255
    return {'abweichungMittel': round(float(d.mean()), 3), 'abweichungP99': round(float(np.percentile(d, 99)), 2)}

ohne_cache = {}
def ohne(rect):
    """Szene ohne bewegliche Teile im Ausschnitt, einmal je Rechteck."""
    if rect not in ohne_cache:
        pfad = ROH / ('ohne-%d-%d-%d-%d.png' % rect)
        if not (WEITER and pfad.exists()):
            sichtbar(FEST, transparent=False); rendern(rect, pfad)
        ohne_cache[rect] = pfad
    return ohne_cache[rect]

messung = {}
def ebene(rect, zeigen, name):
    ziel = BILDER / f'{name}.png'
    fang, mit = ROH / f'{name}-fang.png', ROH / f'{name}-mit.png'
    if WEITER and ziel.exists():
        messung[name] = pruefen(ziel, warnen=True)
        if mit.exists(): messung[name].update(messen(ziel, lade(mit)[..., :3], lade(ohne(rect))[..., :3]))
        return
    sichtbar(zeigen, FEST); rendern(rect, ROH / f'{name}-fang.png')
    sichtbar(FEST + list(zeigen), transparent=False); rendern(rect, ROH / f'{name}-mit.png')
    ziel = BILDER / f'{name}.png'
    passung = ebene_bilden(ROH / f'{name}-fang.png', ROH / f'{name}-mit.png', ohne(rect), ziel)
    messung[name] = {**pruefen(ziel, warnen=True), **passung}

def gewollt(teil): return NUR is None or teil in NUR
def datei(name): return f'bilder/{LAYOUT}/3x/{name}.png' if LAYOUT else f'bilder/3x/{name}.png'
teile = []

# ---------- Gehäuse ----------
FRONT = (0, 0, BREITE, HOEHE)
teile.append({'id': 'gehaeuse', 'art': 'hintergrund', 'ebene': 0, 'rect': FRONT, 'datei': datei('gehaeuse'),
              'inhalt': 'Gehäuse mit leeren Mulden, Führungshülsen, Padwanne, Rändelringen der Regler, Faderbasen, '
                        'festem Teil des SHIFT-Schalters, Schrauben, Lautsprecher, festen Gravuren, schwarzen '
                        'Displayflächen; ohne bewegliche Teile, Displayinhalt und Leuchten. Ecken transparent.'})
if gewollt('gehaeuse') and not (WEITER and (BILDER / 'gehaeuse.png').exists()):
    sichtbar([o for o in FEST if o is not BODEN], transparent=True, aussparen=[BODEN])
    messung['gehaeuse'] = rendern(FRONT, BILDER / 'gehaeuse.png')
elif gewollt('gehaeuse'):
    messung['gehaeuse'] = pruefen(BILDER / 'gehaeuse.png')

# ---------- Regler ----------
for rid, r in REGLER.items():
    master = rid == 'master'
    winkel = MASTER_WINKEL if master else [15 * k for k in range(24)]
    boxen = []
    for w in (winkel[0], winkel[len(winkel) // 2]):
        r['achse'].rotation_euler = (0, 0, -math.radians(w)); boxen.append(umriss(r['objekte']))
    r['achse'].rotation_euler = (0, 0, 0)
    rd = r['durchmesser'] / 2
    teil = (r['mitte'][0] - rd, r['mitte'][1] - rd, 2 * rd, 2 * rd)
    rect = rahmen(vereinigt(*boxen, [teil[0], teil[1], teil[0] + teil[2], teil[1] + teil[3]]))
    eintrag = {'id': rid, 'art': 'anschlag' if master else 'endlos', 'ebene': 2, 'rect': rect, 'teil': teil,
               'schattenrand': schattenrand(rect, teil), 'drehpunkt': {'x': r['mitte'][0], 'y': r['mitte'][1]},
               'datei': f'bilder/3x/{rid}-{{nn}}.png', 'bilder': len(winkel)}
    if master:
        eintrag.update({'winkel': [MASTER_WINKEL[0], MASTER_WINKEL[-1]], 'gradJeBild': 5,
                        'bildZuWert': 'Bild = round(Wert × 0,54) für Wert 0 … 100; Bild 27 = 0° (Index 12 Uhr)'})
    else:
        eintrag.update({'gradJeBild': 15, 'richtung': 'Bild n+1 = eine Raste im Uhrzeigersinn', 'bild0': 'Index auf 12 Uhr'})
    teile.append(eintrag)
    if gewollt('master' if master else 'regler'):
        for n, w in enumerate(winkel):
            r['achse'].rotation_euler = (0, 0, -math.radians(w))  # positiv = Uhrzeigersinn im Bild
            ebene(rect, r['objekte'], f'{rid}-{n:02}')
        r['achse'].rotation_euler = (0, 0, 0)

# ---------- Auswahlrad ----------
RAD_RECT = (RAD_MITTE[0] - 87.5, RAD_MITTE[1] - 36, 175, 70)
RAD_TEIL = (RAD_MITTE[0] - 75.5, RAD_MITTE[1] - 23, 151, 46)
teile.append({'id': 'auswahlrad', 'art': 'walze', 'ebene': 2, 'rect': RAD_RECT, 'teil': RAD_TEIL,
              'datei': 'bilder/3x/auswahlrad-{nn}.png', 'bilder': RAD_BILDER, 'rillen': RAD_RILLEN,
              'rillenabstandPx': round(2 * math.pi * RAD_RADIUS / RAD_RILLEN / U, 3),
              'richtung': f'Bild n+1 = Lauffläche wandert 1/8 Rille nach rechts; nach Bild {RAD_BILDER - 1} folgt wieder Bild 0',
              'schattenrand': schattenrand(RAD_RECT, RAD_TEIL)})
if gewollt('rad'):
    for n in range(RAD_BILDER):
        RAD.rotation_euler = (0, 2 * math.pi / RAD_RILLEN * n / RAD_SCHRITTE, 0)
        ebene(RAD_RECT, [RAD], f'auswahlrad-{n:02}')
    RAD.rotation_euler = (0, 0, 0)

# ---------- Fader ----------
FADER_RECT = {fid: rahmen([f['teil'][0], f['teil'][1], f['teil'][0] + f['teil'][2], f['teil'][1] + f['teil'][3]],
                           (16, 17, 18, 12) if f['achse'] == 'x' else (16, 13, 18, 34))  # waagerecht: Ränder wie im Hochformat
              for fid, f in FADER.items()} if LAYOUT else {'fader-ansicht': (60, 100, 80, 40), 'fader-seite': (0, 380, 50, 70)}
for fid, f in FADER.items():
    rect = FADER_RECT[fid]
    teile.append({'id': fid, 'art': 'schieber', 'ebene': 2, 'rect': rect, 'datei': datei(fid), 'achse': f['achse'],
                  'stopps': f['stopps'], 'quer': f['quer'], 'richtung': f.get('richtung', 1), 'stellungen': f['stellungen'], 'teil': f['teil'],
                  'bezug': 'rect gilt für Stellung 0; Stellung i verschiebt entlang der Achse um stopps[i] − stopps[0]',
                  'schattenrand': schattenrand(rect, f['teil'])})
    if gewollt('fader'):
        ebene(rect, f['objekte'], fid)

# ---------- SHIFT-Hebel ----------
shift_stellung(False); b0 = umriss(HEBEL)
shift_stellung(True); b1 = umriss(HEBEL)
shift_stellung(False)
# Der weiche Schatten des Hebels fällt weit nach unten (Hebel unten) bzw. oben über die Fassung (Hebel oben); mit
# 18 px Rand lief er unten aus dem Bild und endete als harte Kante unter der Gravur (FEHLER.md Nr. 125).
SHIFT_RECT = rahmen(vereinigt(b0, b1), (30, 30, 20, 60))
SHIFT_MITTE = tuple(report['shift']) if LAYOUT else (40, 537)
teile.append({'id': 'shift', 'art': 'schalter', 'ebene': 2, 'rect': SHIFT_RECT, 'teil': (SHIFT_MITTE[0] - 26, SHIFT_MITTE[1] - 34, 52, 84),
              'zustaende': {'aus': datei('shift-aus'), 'an': datei('shift-an')},
              'hinweis': 'SHIFT rastet ein: SHIFT schaltet an (Hebel unten) und bleibt an, bis erneutes SHIFT es '
                         'ausschaltet (Hebel oben). Grundstellung aus. Gravur SHIFT unter der Fassung, im Gehäusebild'})
if gewollt('shift'):
    shift_stellung(True)
    ebene(SHIFT_RECT, HEBEL, 'shift-aus')
    shift_stellung(False)
    ebene(SHIFT_RECT, HEBEL, 'shift-an')

# ---------- Tasten ----------
for tid, t in tasten.items():
    x, y, w, h = t['teil']
    rect = rahmen([x, y, x + w, y + h], (11, 11, 13, 13))
    teile.append({'id': tid, 'art': 'taste', 'ebene': 2, 'rect': rect, 'teil': t['teil'], 'schattenrand': schattenrand(rect, t['teil']),
                  'hub': HUB_PX, 'gedruecktSkalierung': DRUCK_SKALA, 'beschriftung': 'fest im Bild',
                  'zustaende': {'oben': datei(f'{tid}-oben'), 'gedrueckt': datei(f'{tid}-gedrueckt')}})
    if gewollt('tasten'):
        for gedrueckt in (False, True):
            t['mitte'].location.z = -HUB if gedrueckt else 0
            k = DRUCK_SKALA if gedrueckt else 1; t['mitte'].scale = (k, k, 1)
            ebene(rect, t['objekte'], f'{tid}-{"gedrueckt" if gedrueckt else "oben"}')
        t['mitte'].location.z = 0; t['mitte'].scale = (1, 1, 1)

# ---------- Pads ----------
PAD_RECT = rahmen([PAD[0], PAD[1], PAD[0] + PAD[2], PAD[1] + PAD[3]], (11, 11, 13, 13))
teile.append({'id': 'pad', 'art': 'taste', 'ebene': 2, 'rect': PAD_RECT, 'teil': PAD, 'schattenrand': schattenrand(PAD_RECT, PAD),
              'positionen': PADS, 'bezug': 'Bilder gelten für Pad 1; Pad i verschiebt um positionen[i] − positionen[0]',
              'hub': HUB_PX, 'gedruecktSkalierung': DRUCK_SKALA,
              'beschriftung': 'live (HTML mit CSS-Gravur), schrumpft gedrückt mit; Auswahlrahmen live (HTML)',
              'zustaende': {z: {'oben': datei(f'pad-{z}-oben'), 'gedrueckt': datei(f'pad-{z}-gedrueckt')} for z, _ in PAD_ZUSTAENDE}})
if gewollt('pad'):
    for z, mat in PAD_ZUSTAENDE:
        k = kappen[mat]
        for gedrueckt in (False, True):
            k.location.z = -.070 - (HUB if gedrueckt else 0)
            s = DRUCK_SKALA if gedrueckt else 1; k.scale = (s, s, 1)
            ebene(PAD_RECT, [k], f'pad-{z}-{"gedrueckt" if gedrueckt else "oben"}')
        k.location.z = -.070; k.scale = (1, 1, 1)

# ---------- Live-Ebenen (HTML in der App) ----------
LIVE = {
    'displays': {**({'kopf': (116, 54, 176, 46), 'haupt': (14, 136, 362, 250)} if not LAYOUT else report['displays']),
                 'hinweis': 'Inhalt HTML über der schwarzen Displayfläche des Gehäuses; Rahmen und Glas sind im Gehäuse'},
    'leds': {tid: (round(t['teil'][0] + t['teil'][2] / 2, 2), round(t['teil'][1] + t['teil'][3] - 7, 2))
             for tid, t in tasten.items() if any(o.name.endswith('LED / inset lens') for o in t['objekte'])},
    'lautsprecher': tuple(report['lautsprecher']) if LAYOUT else (341, 56, 38, 43),
    'rec_led': (round(tasten['rec']['teil'][0] + tasten['rec']['teil'][2] / 2, 2), round(tasten['rec']['teil'][1] + tasten['rec']['teil'][3] / 2, 2)),
    'pad_schrift': 'je Pad im Umriss, padding 6/7 px wie design.ts (padTag 7 px oben, padHaupt unten)',
}

# ---------- Referenz: alle Teile in Grundstellung in einem Render ----------
if gewollt('referenz') and not (WEITER and (BILDER.parent / 'referenz.png').exists()):
    REGLER['master']['achse'].rotation_euler = (0, 0, 0)  # Bild 27 = 0°
    shift_stellung(True)  # SHIFT aus = Hebel oben
    alle_teile = sum((r['objekte'] for r in REGLER.values()), []) + [RAD] + sum((f['objekte'] for f in FADER.values()), []) \
        + HEBEL + sum((t['objekte'] for t in tasten.values()), []) + ref_kappen
    sichtbar([o for o in FEST if o is not BODEN] + alle_teile, transparent=True, aussparen=[BODEN])
    messung['referenz'] = rendern(FRONT, BILDER.parent / 'referenz.png')
    shift_stellung(False)
elif gewollt('referenz'):
    messung['referenz'] = pruefen(BILDER.parent / 'referenz.png')

zuordnung = {
    'format': 'TAKTKERN App-Bilder (B32)',
    'einheit': f'App-Pixel im {BREITE:g}×{HOEHE:g}-Gehäuse (Rahmen.tsx skaliert das Ganze)', 'layout': LAYOUT or 'hoch', 'flaeche': [BREITE, HOEHE],
    'massstab': S, 'look': LOOK, 'farbvariante': FARBVARIANTE,
    'quelle': str(BLEND.relative_to(HIER.parent.parent.parent)) + ' (unverändert)',
    'kamera': 'orthografisch frontal, Bildpixel (0,0) = rect.x/rect.y; Licht der Studie fest',
    'teile': teile, 'live': LIVE, 'referenz': str((BILDER.parent / 'referenz.png').relative_to(HIER)), 'messung': messung,
}
if SKIN:
    pass  # Skins teilen die Zuordnung der Hauptvariante
elif NUR is None or LAYOUT and '--nur' not in ARGS:
    (HIER / (f'zuordnung-{LAYOUT}.json' if LAYOUT else 'zuordnung.json')).write_text(json.dumps(zuordnung, indent=1, ensure_ascii=False))
else:
    (HIER / 'messung-teillauf.json').write_text(json.dumps({'teile': teile, 'messung': messung}, indent=1, ensure_ascii=False))
if '--roh-behalten' not in ARGS:
    shutil.rmtree(ROH, ignore_errors=True)
print('APPBILDER_FERTIG')
