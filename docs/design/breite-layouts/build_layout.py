"""TAKTKERN breite Layouts: baut ein Layout aus seinem Bauplan (plan-<layout>.json, von rendern.mjs aus entwurf.html)
mit denselben Bauteilen wie die Hochformat-Studie (../materialstudie/werkstatt.py) und rendert die Front frontal.

Maße: Der Plan steht in pt. Alle Teile der Anzeige-Einheit sind dort mit dem Faktor k skaliert; geteilt durch k sind sie
genau so groß wie im iPhone-Hochformat (App-Pixel der Studie). So bleiben Tiefen, Fasen und Gravuren aller Teile
gleich, nur die Front ist größer oder breiter.

Aufruf aus dem Repo, außerhalb der Sandbox (Cycles/Metal):
  Blender -b -P docs/design/breite-layouts/build_layout.py -- quer|ipadQuer|ipadHoch [--samples 96]
"""
import bpy, json, sys
from pathlib import Path

HIER = Path(__file__).resolve().parent
sys.path.insert(0, str(HIER.parent / 'materialstudie'))
import werkstatt as W
from werkstatt import *

ARGS = sys.argv[sys.argv.index('--') + 1:]
NAME = ARGS[0]
SAMPLES = int(ARGS[ARGS.index('--samples') + 1]) if '--samples' in ARGS else 96
PLAN = json.loads((HIER / f'plan-{NAME}.json').read_text())
AUFNAHME = HIER / 'teile' / 'app-3x.png'
DPR = 3 if NAME == 'quer' else 2
K = PLAN['k']
# Gravuren schrumpfen nicht mit dem Gerät (Willi 2026-11-27, F3): Bei k < 1 (iPhone quer, k 0,82) sind sie in App-Pixeln
# um 1/k größer und damit auf dem Bildschirm so groß wie im Hochformat. Bei k > 1 wachsen sie wie bisher mit.
G = 1 / K if K < 1 else 1
W.FEIN_BIS = 10 * G
# Gravur-Größen: das iPhone quer trägt die größeren Handy-Größen wie das Hochformat (Willi 2026-11-29), die iPads die
# bisherigen. Auf dem Handy sitzt die Zweitfunktion einer Taste einen halben Pixel tiefer, die Hauptfunktion höher.
GR = W.GRAVUR_HANDY if NAME == 'quer' else W.GRAVUR_IPAD
HAUPT_Y, ZWEIT_Y = (10.5, 22.5) if NAME == 'quer' else (11, 22)
W_PX, H_PX = PLAN['flaeche']['w'] / K, PLAN['flaeche']['h'] / K

# Ausschnitte der Aufnahme (App-Pixel): Ausschnitt im Plan → Lage des Bauteils darin.
KERN = {
    'kopf': (112, 50, (4, 4)), 'master': (294, 50, (25, 25)), 'lautsprecher': (338, 52, (3, 4)),
    'display': (10, 133, (4, 3)), 'rad': (123, 389, (79.5, 27)), 'shift': (10, 500, (30, 37)),
    'schraube': (7, 31, (9, 9)),
}
for i, cx in enumerate([117.25, 191.75, 266.25, 340.75]):
    KERN[f'regler{i}'] = (cx - 26, 444, (26, 25.91))

def punkt(t):
    """Lage des Bauteils (App-Pixel der Front) aus einem Ausschnitt des Plans."""
    _, _, (ox, oy) = KERN[t['name']]
    f = t['s'] / K
    return t['x'] / K + ox * f, t['y'] / K + oy * f

def uv(x, y, w, h):
    """Ausschnitt der Aufnahme (App-Pixel des Hochformats) als UV-Rechteck."""
    return (x / 390, 1 - (y + h) / 844, (x + w) / 390, 1 - y / 844)

# Front und Flanken: Flanken an den langen Seiten des gehaltenen Geräts.
if W_PX > H_PX * 1.6:
    griffe = [(50, 1, W_PX - 100, 4), (50, H_PX - 5, W_PX - 100, 4)]
else:
    griffe = [(1, 50, 4, H_PX - 100), (W_PX - 5, 50, 4, H_PX - 100)]
housing = W.gehaeuse(round(W_PX, 2), round(H_PX, 2), griffe)

# Gravur → Bauteil. Die Bauteilnamen bleiben, weil die App die Bilder so lädt (akkord-oben.png …): seit 2026-11-29
# (Willi) trägt AKKORD (Reihe 1, Platz 2) STEP/KIT und DRUMS (Reihe 2, Platz 1) CHORD/KEY.
FUNKTION = {'PLAY': 'SPIEL', 'STEP': 'AKKORD', 'EDIT': 'BEARBEITEN', 'MUTE': 'STUMM',
            'CHORD': 'DRUMS', 'FX': 'FX', 'SOUND': 'SOUND', 'MIX': 'MIX'}
FARBE = {'dunkel': 'dark', 'hell': 'light', 'hellorange': 'pale', 'orange': 'orange'}
MONO = .62  # Vorschub der Martian Mono je Zeichen, in Schriftgrößen

def links(text, x, size):
    """Mitte eines links bündigen Textes ab x (engrave setzt mittig)."""
    return x + len(text) * MONO * size / 2

pfeile = 0
# Bericht für den Bild-Export (export_app_bilder.py --layout): Lage jedes beweglichen Teils in App-Pixeln.
BERICHT = {'layout': NAME, 'k': K, 'flaeche': [W_PX, H_PX], 'dpr': DPR, 'schieber': [], 'displays': {}}
for t in PLAN['teile']:
    if t['art'] == 'taste':
        x, y, w, h = t['x'] / K, t['y'] / K, t['w'] / K, t['h'] / K
        if t.get('symbol') in ('▶', '◀'):
            richtung = 1 if t['symbol'] == '▶' else -1
            name = 'PLAY' if richtung == 1 and pfeile == 0 else 'NEXT' if richtung == 1 else 'BACK'
            if richtung == 1: pfeile += 1
            o = keycap(name, x, y, w, h)
            triangle(o, name + ' symbol', x + w / 2, y + h / 2, (12 if name == 'PLAY' else 9) * h / 41, richtung)
        elif t['farbe'] == 'orange':
            f = h / 40
            keycap('SET', x, y, w, h, 'orange', [('SET', w / 2, 14 * f, min(GR['set'] * f * G, (w * .8) / (3 * MONO))), ('UNDO', w / 2, (28.5 if NAME == 'quer' else 28) * f, GR['undo'] * f * G)])
        elif t.get('haupt'):
            f = h / 38.5
            gross = min(GR['taste'] * f * G, (w * .8) / (len(t['haupt']) * MONO))
            texte = [(t['haupt'], w / 2, HAUPT_Y * f, gross)]
            if t.get('zweit'):
                texte.append((t['zweit'], w / 2, ZWEIT_Y * f, min(GR['zweit'] * f * G, (w * .8) / (len(t['zweit']) * MONO))))
            keycap(FUNKTION[t['haupt']], x, y, w, h, 'dark', texte, bool(t.get('ledAn')))
        else:
            keycap('REC', x, y, w, h)
            led('REC', x + w / 2, y + h / 2, False)
    elif t['art'] == 'teil':
        n = t['name']; cx, cy = punkt(t)
        if n == 'kopf':
            x, y = cx, cy  # obere linke Ecke des Rahmens
            displayframe('HEADER', x, y, 176, 46)
            BERICHT['displays']['kopf'] = [x, y, 176, 46]
            picture('HEADER / real content', AUFNAHME, x + 3, y + 3, 170, 40, -.067, uv(119, 57, 170, 40))
        elif n == 'display':
            x, y = cx, cy
            displayframe('DISPLAY', x, y, 362, 250)
            BERICHT['displays']['haupt'] = [x, y, 362, 250]
            picture('DISPLAY / real SPIEL content', AUFNAHME, x + 4, y + 4, 354, 242, -.067, uv(18, 140, 354, 242))
        elif n == 'master':
            dial('MASTER', cx, cy, 36.2, .8)
        elif n == 'lautsprecher':
            lautsprecher(cx, cy)
            BERICHT['lautsprecher'] = [cx, cy, 38, 43]
        elif n == 'rad':
            rad(cx, cy)
            BERICHT['rad'] = [cx, cy]
        elif n.startswith('regler'):
            i = int(n[-1]); dial('ENCODER ' + str(i + 1), cx, cy, 41.45, [-.2, 1, -1, -1][i])
        elif n == 'shift':
            shift(cx, cy, GR['shift'] * G)
            BERICHT['shift'] = [cx, cy]
    elif t['art'] == 'schieber':
        cx = (t['x'] + t['b'] / 2) / K; y0 = t['y'] / K; l = t['l'] / K
        richtung = 1 if t['seite'] == 'links' else -1
        stopps = [(cx, s / K) for s in t['stopps']]
        name = 'SEITE' if t['titel'] == 'PAGE' else 'ANSICHT'
        slider(name, cx, y0 + l / 2, 18, l, 16, 23, stopps, richtung)
        BERICHT['schieber'].append({'name': name, 'quer': cx, 'stopps': [s for _, s in stopps], 'richtung': richtung,
                                    'stellungen': t['stellungen']})
        if not t.get('ohneTitel'):  # iPad quer: PAGE steht wie im Hochformat ohne Titel neben Reglern und Rad
            engrave(housing, t['titel'], cx, y0 - (9 + (GR['titel'] - 8) * .4) * G, GR['titel'] * G, .004)
        for (sx, sy), text in zip(stopps, t['stellungen']):
            x = cx + richtung * 17
            engrave(housing, text, links(text, x, GR['stellung'] * G) if richtung == 1 else x - len(text) * MONO * GR['stellung'] * G / 2, sy, GR['stellung'] * G, .004)

    elif t['art'] == 'schieberQuer':
        # iPad quer seit 27.11.2026: VIEW waagerecht über dem Display, Maße wie im Hochformat (260 × 14, Griff 28 × 12).
        cx, cy = t['cx'] / K, t['cy'] / K
        stopps = [(sx / K, cy) for sx in t['stopps']]
        slider('ANSICHT', cx, cy, t['l'] / K, 14, 28, 12, stopps)
        BERICHT['schieber'].append({'name': 'ANSICHT', 'achse': 'x', 'quer': cy, 'stopps': [sx for sx, _ in stopps],
                                    'richtung': 1, 'stellungen': t['stellungen']})
        engrave(housing, t['titel'], t['titelX'] / K, t['titelY'] / K, 8, .004)
        for (sx, _), text in zip(stopps, t['stellungen']):
            engrave(housing, text, sx, t['legendeY'] / K, 8.5, .004)

# Pads zuletzt: die Padwanne muss stehen, bevor keycap ihre Öffnungen schneidet.
for t in PLAN['teile']:
    if t['art'] != 'pads': continue
    x, y, w, h = t['x'] / K, t['y'] / K, t['w'] / K, t['h'] / K
    pocket('PAD bank', x, y, w, h, .045, 9)
    W.padtray = rect('PAD bank / common inset floor', x + .6, y + .6, w - 1.2, h - 1.2, -.050, .014, aluminium, 8)
    for i, p in enumerate(t['pads']):
        px, py, pw, ph = p['x'] / K, p['y'] / K, p['w'] / K, p['h'] / K
        f = ph / 45.75
        haupt = p['haupt'] + p['index']
        gross = min(12 * f, (pw - 14) / (len(haupt) * MONO))
        texte = [(haupt, links(haupt, 7, gross), ph - 14.75 * f, gross)]
        if p['tag']:
            klein = min(5 * f, (pw - 14) / (len(p['tag']) * MONO))
            texte.append((p['tag'], links(p['tag'], 7, klein), 11 * f, klein))
        keycap('PAD %02d' % (i + 1), px, py, pw, ph, FARBE[p['farbe']], texte)

schrauben([punkt(t) for t in PLAN['teile'] if t['art'] == 'teil' and t['name'] == 'schraube'])
BERICHT['keys'] = W.keys
BERICHT['dials'] = W.dial_records
(HIER / f'bericht-{NAME}.json').write_text(json.dumps(BERICHT, indent=1, ensure_ascii=False) + '\n')
abschluss()

# Licht der Studie, gleichmäßig auf die Größe der Front skaliert (Richtung bleibt, Leistung mit der Fläche).
m = max(W_PX / 390, H_PX / 844)
for name, loc, energy, size, size_y in [('Studio / broad softbox', (-6, 5, 10), 1350, 6, 12),
                                         ('Studio / edge reflection', (5, 2, 8), 750, 2, 10),
                                         ('Studio / front fill', (0, -8, 6), 450, 7, 3)]:
    area(name, tuple(v * m for v in loc), energy * m * m, size * m, size_y * m)
cam = camera('Camera / overview', (0, 0, 32 * m), (0, 0, 0), max(W_PX, H_PX) * U)
cam.data.clip_end = 100 * m
scene.camera = cam
scene.render.resolution_x = round(PLAN['flaeche']['w'] * DPR)
scene.render.resolution_y = round(PLAN['flaeche']['h'] * DPR)
scene.view_settings.look = 'AgX - High Contrast'
scene.cycles.samples = SAMPLES
scene.cycles.seed = 0
scene['Layout'] = NAME
blend = HIER / 'blender' / f'taktkern-{NAME}.blend'
blend.parent.mkdir(exist_ok=True)
bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=str(blend))
scene.render.filepath = str(HIER / f'blender-{NAME}.png')
bpy.ops.render.render(write_still=True)
print('TAKTKERN_LAYOUT_COMPLETE', NAME)
