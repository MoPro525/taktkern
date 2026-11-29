"""TAKTKERN Werkstatt: Materialien und Bauteile des Geräts, gemeinsam für die Hochformat-Studie (build_study.py)
und die breiten Layouts (../breite-layouts/build_layout.py). Beim Import wird die Szene geleert und eingerichtet.

Koordinaten: App-Pixel des iPhone-Hochformats, eine Szeneneinheit = 50 px. Der Ursprung liegt in der Mitte der Front;
gehaeuse(w, h) legt die Front fest. Bauteile, deren Lage früher fest im Studienskript stand (Lautsprecher, Schrauben,
Schieber, Rad, SHIFT), nehmen ihre Lage als Parameter.
"""
import bpy, bmesh, math
from pathlib import Path
from mathutils import Vector

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 96
scene.cycles.use_denoising = True
scene.cycles.preview_samples = 24
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'
prefs.get_devices()
for d in prefs.devices: d.use = d.type == 'METAL'
scene.cycles.device = 'GPU'
scene.render.resolution_x = 1600
scene.render.resolution_y = 1150
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'AgX'
scene.world = bpy.data.worlds.new('Neutral studio')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.38,.38,.38,1)
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .28


def material(name, color, roughness, metal=0, grain=0, brush=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n = m.node_tree.nodes; l = m.node_tree.links
    p = n.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color,1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = roughness
    if grain or brush:
        coord = n.new('ShaderNodeTexCoord')
        scale = n.new('ShaderNodeVectorMath'); scale.operation = 'MULTIPLY'
        scale.inputs[1].default_value = brush or (220,220,220)
        tex = n.new('ShaderNodeTexNoise'); tex.inputs['Scale'].default_value = 1
        tex.inputs['Detail'].default_value = 2
        l.new(coord.outputs['Object'],scale.inputs[0]); l.new(scale.outputs['Vector'],tex.inputs['Vector'])
        bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .17
        bump.inputs['Distance'].default_value = grain or .002
        l.new(tex.outputs['Fac'],bump.inputs['Height']);l.new(bump.outputs['Normal'],p.inputs['Normal'])
        ramp = n.new('ShaderNodeMapRange')
        ramp.inputs['From Min'].default_value = 0; ramp.inputs['From Max'].default_value = 1
        ramp.inputs['To Min'].default_value = roughness-.045
        ramp.inputs['To Max'].default_value = roughness+.045
        l.new(tex.outputs['Fac'],ramp.inputs['Value']);l.new(ramp.outputs['Result'],p.inputs['Roughness'])
    return m

aluminium = material('01 • bead-blasted aluminium',(.49,.505,.51),.36,1,grain=.0009)
brushed = material('02 • brushed aluminium, transverse grain',(.58,.59,.595),.26,1,grain=.0012,brush=(4,1050,70))
bright = material('03 • turned edge / polished pivot',(.60,.61,.62),.21,1)
gunmetal = material('04 • dark anodised metal',(.13,.145,.15),.40,1,grain=.0006)
shell = material('05 • light grey moulded polymer',(.37,.39,.385),.56,grain=.005)
keymat = material('06 • graphite PBT keys',(.038,.044,.045),.39,grain=.0011)
rubber = material('07 • graphite silicone pads',(.056,.065,.062),.69,grain=.0016)
black = material('08 • shadow gaps',(.008,.010,.010),.7)
green = material('09 • green enamel markers',(.045,.24,.145),.35)
floor = material('10 • studio background',(.115,.128,.13),.9)

def tactile(name,base,rough,scale=80,relief=.014,speckle=False):
    """Moulded grain: broad uneven stipple plus a finer second bump layer."""
    m=material(name,base,rough)
    n=m.node_tree.nodes;l=m.node_tree.links;p=n['Principled BSDF']
    tc=n.new('ShaderNodeTexCoord')
    coarse=n.new('ShaderNodeTexNoise');coarse.inputs['Scale'].default_value=scale
    coarse.inputs['Detail'].default_value=2;coarse.inputs['Roughness'].default_value=.7
    l.new(tc.outputs['Object'],coarse.inputs['Vector'])
    bump=n.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.42
    bump.inputs['Distance'].default_value=relief
    l.new(coarse.outputs['Fac'],bump.inputs['Height'])
    fine=n.new('ShaderNodeTexNoise');fine.inputs['Scale'].default_value=310
    l.new(tc.outputs['Object'],fine.inputs['Vector'])
    micro=n.new('ShaderNodeBump');micro.inputs['Strength'].default_value=.19
    micro.inputs['Distance'].default_value=.002
    l.new(fine.outputs['Fac'],micro.inputs['Height']);l.new(bump.outputs['Normal'],micro.inputs['Normal'])
    l.new(micro.outputs['Normal'],p.inputs['Normal'])
    colors=n.new('ShaderNodeValToRGB')
    colors.color_ramp.elements[0].position=.21
    colors.color_ramp.elements[0].color=(*(v*(.65 if speckle else .93) for v in base),1)
    colors.color_ramp.elements[1].position=.70
    colors.color_ramp.elements[1].color=(*(v*1.08 for v in base),1)
    l.new(coarse.outputs['Fac'],colors.inputs['Fac']);l.new(colors.outputs['Color'],p.inputs['Base Color'])
    return m

# Material proposal: silver-grey textured polymer, cognac, graphite and silver.
shell=tactile('MAT_Polymer_SilverGrey_Grain',(.30,.31,.305),.57,115,.010,False)
keymat=tactile('MAT_PBT_Graphite_Stipple',(.022,.029,.027),.53,105,.010)
lightkey=tactile('MAT_PBT_ChalkGrey_Stipple',(.40,.415,.405),.53,105,.009)
rubber=tactile('MAT_Silicone_Graphite',(.027,.031,.032),.77,140,.006)
warmbody=tactile('MAT_Polymer_Cognac',(.34,.105,.027),.50,100,.008)
gripmetal=material('MAT_Anodised_Charcoal_Grip',(.065,.071,.075),.43,1,grain=.0007)
green.name='MAT_Enamel_Amber_Index'
green.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.58,.20,.045,1)

def map_surface(mat,asset,repeat,rough_min,rough_max,strength):
    """CC0 roughness and height maps; box mapping avoids stretched recess walls."""
    n=mat.node_tree.nodes;l=mat.node_tree.links;p=n['Principled BSDF']
    tc=n.new('ShaderNodeTexCoord');scale=n.new('ShaderNodeVectorMath');scale.operation='SCALE'
    scale.inputs[3].default_value=repeat;l.new(tc.outputs['Object'],scale.inputs[0])
    imgs={}
    for kind in ['Displacement','Roughness']:
        tex=n.new('ShaderNodeTexImage');tex.label=asset+' / '+kind
        tex.image=bpy.data.images.load(str(OUT/'textures'/asset/f'{asset}_1K-JPG_{kind}.jpg'),check_existing=True)
        tex.image.colorspace_settings.name='Non-Color';tex.projection='BOX';tex.projection_blend=.22
        l.new(scale.outputs['Vector'],tex.inputs['Vector']);imgs[kind]=tex
    normal=n.new('ShaderNodeBump');normal.inputs['Strength'].default_value=strength;normal.inputs['Distance'].default_value=.008
    l.new(imgs['Displacement'].outputs['Color'],normal.inputs['Height'])
    # Add micro-normal beneath the existing mould grain bump chain.
    bumps=[node for node in n if node.type=='BUMP' and node!=normal and not node.inputs['Normal'].is_linked]
    if bumps:l.new(normal.outputs['Normal'],bumps[0].inputs['Normal'])
    else:l.new(normal.outputs['Normal'],p.inputs['Normal'])
    remap=n.new('ShaderNodeMapRange');remap.inputs['To Min'].default_value=rough_min;remap.inputs['To Max'].default_value=rough_max
    l.new(imgs['Roughness'].outputs['Color'],remap.inputs['Value']);l.new(remap.outputs['Result'],p.inputs['Roughness'])

map_surface(shell,'Plastic010',1.7,.47,.64,.12)
map_surface(keymat,'Plastic010',2.8,.46,.58,.08)
map_surface(lightkey,'Plastic010',2.8,.46,.58,.08)
map_surface(aluminium,'Metal032',1.8,.29,.42,.10)
map_surface(brushed,'Metal032',2.5,.27,.38,.08)


def finish(o,mat,smooth=True):
    o.data.materials.append(mat)
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
    return o

def bevel(o,w=.02,segments=4):
    mod=o.modifiers.new('Small manufactured edge','BEVEL');mod.width=w;mod.segments=segments
    mod=o.modifiers.new('Weighted face normals','WEIGHTED_NORMAL');mod.keep_sharp=True
    return o

def box(name,loc,dim,mat,r=.02):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    o=bpy.context.object;o.name=name;o.dimensions=dim
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    finish(o,mat);bevel(o,r);return o

def rounded_outline(w,h,r,n=12):
    pts=[]
    for cx,cy,a in [(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)]:
        for j in range(n+1):
            angle=math.radians(a+j*90/n)
            pts.append((cx+r*math.cos(angle),cy+r*math.sin(angle)))
    return pts

def rounded(name,loc,w,h,profiles,mat,r=.10):
    # profiles: (inset from perimeter, height). Closed body, broad planar caps.
    verts=[]; rings=[]; faces=[]
    for inset,z in profiles:
        pts=rounded_outline(w-2*inset,h-2*inset,min((w-2*inset)/2,(h-2*inset)/2,max(.0001,r-inset)))
        ids=[]
        for x,y in pts: ids.append(len(verts));verts.append((x,y,z))
        rings.append(ids)
    for a,b in zip(rings,rings[1:]):
        for i in range(len(a)): j=(i+1)%len(a); faces.append((a[i],a[j],b[j],b[i]))
    faces.append(tuple(reversed(rings[0])));faces.append(tuple(rings[-1]))
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
    o=bpy.data.objects.new(name,mesh);scene.collection.objects.link(o);o.location=loc
    finish(o,mat);mesh.polygons[-1].use_smooth=False;mesh.polygons[-2].use_smooth=False
    return o

def lathe(name,loc,profile,mat,n=384,teeth=0,depth=0,notches=False):
    # profile entries (radius, z, scallop weight); closed radial cross section.
    verts=[];rings=[];faces=[]
    for radius,z,weight in profile:
        if radius==0:
            rings.append([len(verts)]);verts.append((0,0,z));continue
        ids=[]
        for j in range(n):
            a=2*math.pi*j/n
            dent=(.5+.5*math.cos(teeth*a))**2 if teeth else 0
            if notches:
                # Place a solid land beneath the 12-o'clock index, not a notch.
                phase=abs((teeth*a+2*math.pi)%(2*math.pi)-math.pi)
                t=min(1,max(0,(1.03-phase)/.36))
                dent=t*t*(3-2*t)
            r=radius-depth*weight*dent
            ids.append(len(verts));verts.append((r*math.cos(a),r*math.sin(a),z))
        rings.append(ids)
    for a,b in zip(rings,rings[1:]+rings[:1]):
        if len(a)==1 and len(b)==1:continue
        for i in range(n):
            j=(i+1)%n
            if len(a)==1:faces.append((a[0],b[j],b[i]))
            elif len(b)==1:faces.append((a[i],a[j],b[0]))
            else:faces.append((a[i],a[j],b[j],b[i]))
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
    o=bpy.data.objects.new(name,mesh);scene.collection.objects.link(o);o.location=loc
    finish(o,mat)
    # Flat machined annuli must not inherit the wavy sidewall normals.
    for p in mesh.polygons:
        zs=[mesh.vertices[v].co.z for v in p.vertices]
        if max(zs)-min(zs)<0.000001:p.use_smooth=False
    # Correct consistent winding for all custom closed meshes.
    bpy.context.view_layer.objects.active=o;o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT');o.select_set(False)
    return o

def cylinder(name,loc,radius,depth,mat,be=.015):
    bpy.ops.mesh.primitive_cylinder_add(vertices=160,radius=radius,depth=depth,location=loc)
    o=bpy.context.object;o.name=name;finish(o,mat);bevel(o,be);return o

def sphere(name,loc,radius,mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96,ring_count=48,radius=radius,location=loc)
    o=bpy.context.object;o.name=name;return finish(o,mat)

def rod(name,a,b,r,mat):
    delta=Vector(b)-Vector(a);o=cylinder(name,(Vector(a)+Vector(b))/2,r,delta.length,mat,.012)
    o.rotation_euler=delta.to_track_quat('Z','Y').to_euler();return o


# Eine Szeneneinheit = 50 App-Pixel; ZENTRUM = Mitte der Front in App-Pixeln (gehaeuse setzt sie).
U=1/50
ZENTRUM=[195,422]
def xy(x,y):return ((x-ZENTRUM[0])*U,(ZENTRUM[1]-y)*U)
def app(X,Y):return (X/U+ZENTRUM[0],ZENTRUM[1]-Y/U)
def rect(name,x,y,w,h,z,depth,mat,r=5):
    X,Y=xy(x+w/2,y+h/2)
    b=min(.012,depth/3,min(w,h)*U/4)
    return rounded(name,(X,Y,z),w*U,h*U,[(b,0),(0,b),(0,depth-b),(b,depth)],mat,r*U)
cutters=bpy.data.collections.new('COL_Booleans');scene.collection.children.link(cutters)
housing=lower_shell=padtray=None
def difference(target,cutter,name,apply=False):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=target;target.select_set(True)
    if target is housing:
        for col in list(cutter.users_collection):col.objects.unlink(cutter)
        cutters.objects.link(cutter);cutter.hide_render=True;cutter.hide_set(True);cutter.display_type='WIRE'
        return
    m=target.modifiers.new(name,'BOOLEAN');m.operation='DIFFERENCE';m.solver='EXACT';m.object=cutter
    if apply:
        bpy.ops.object.modifier_apply(modifier=m.name);bpy.data.objects.remove(cutter,do_unlink=True)
    else:
        for col in list(cutter.users_collection):col.objects.unlink(cutter)
        cutters.objects.link(cutter);cutter.hide_render=True;cutter.hide_set(True);cutter.display_type='WIRE'
    target.select_set(False)

def gehaeuse(w,h,griffe):
    """Front w × h mit cognacfarbener Unterschale; griffe = Rechtecke (x, y, b, h) der schmalen Flanken."""
    global housing,lower_shell
    ZENTRUM[:]=[w/2,h/2]
    housing=rect(f'Housing / {w:g} x {h:g}',0,0,w,h,-.34,.34,shell,9)
    lower_shell=rect('Housing / cognac lower shell',1,1,w-2,h-2,-.43,.10,warmbody,9)
    # Narrow camera-inspired grip strips remain inside the original housing footprint.
    for x,y,gw,gh in griffe:rect('Housing / cognac side grip',x,y,gw,gh,-.10,.105,warmbody,2)
    box('Studio floor',(0,0,-.70),(200,200,.20),floor)
    return housing
def pocket(name,x,y,w,h,depth=.12,r=5):
    c=rect('SM_Cutter_'+name,x,y,w,h,-depth,depth+.30,shell,r)
    difference(housing,c,name)
    return rect(name+' / deep shadow floor',x+.5,y+.5,w-1,h-1,-depth-.008,.016,black,max(1,r-.5))

font=bpy.data.fonts.load(str(OUT/'fonts/MartianMono-Regular.ttf'))
fontbold=bpy.data.fonts.load(str(OUT/'fonts/MartianMono-SemiBold.ttf'))
ink=material('MAT_Engraving_Dark',(.016,.019,.019),.60)
fill=material('MAT_Engraving_Light',(.40,.42,.39),.60)
engrave_fill=material('MAT_Engraving_InsetGrey',(.085,.095,.085),.65)
housing_inset_fill=material('MAT_Engraving_HousingGrey',(.12,.13,.12),.65)
function_inset_fill=material('MAT_Engraving_FunctionGrey',(.14,.155,.14),.65)
engraving_floors={}
# Every key shares the same PBT microstructure and roughness, only colour changes.
buttonmats={}
# green / red (F10, Willi 2026-11-27): DONE und DELETE der Namenseingabe; gedeckte Töne neben dem Cognac-Orange.
for name,col in [('dark',(.038,.043,.041)),('light',(.48,.49,.46)),('pale',(.62,.35,.23)),('orange',(.43,.13,.035)),('green',(.105,.27,.125)),('red',(.40,.045,.04))]:
    buttonmats[name]=tactile('MAT_PBT_'+name,col,.53,105,.010)
    buttonmats[name].use_fake_user=True  # green/red liegen in der Studie auf keiner Kappe; der Export braucht sie trotzdem in der .blend
    map_surface(buttonmats[name],'Plastic010',2.8,.46,.58,.08)
    engraving_floors[buttonmats[name].name]=material('MAT_Inset_'+name,tuple(v*.43 for v in col),.65)

def label(name,body,x,y,z,size,mat=ink,bold=False,align='CENTER'):
    c=bpy.data.curves.new(name,'FONT');c.font=fontbold if bold else font;c.body=body;c.size=size*U
    c.align_x=align;c.align_y='CENTER';c.resolution_u=8
    o=bpy.data.objects.new(name,c);scene.collection.objects.link(o);o.location=(*xy(x,y),z);c.materials.append(mat);return o

def tapered_letter_cutter(obj,depth,mouth=.0045):
    """Closed glyph volume with sloping cut walls, rather than a dark straight-sided slot."""
    bm=bmesh.new();bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=0.0000001)
    bm.to_mesh(obj.data);bm.free();obj.data.update()
    points=[Vector((v.co.x,v.co.y)) for v in obj.data.vertices]
    faces=[];edge_counts={};directed=[]
    for poly in obj.data.polygons:
        ids=list(poly.vertices)
        if poly.normal.z<0:ids.reverse()
        faces.append(ids)
        for a,b in zip(ids,ids[1:]+ids[:1]):
            key=tuple(sorted((a,b)));edge_counts[key]=edge_counts.get(key,0)+1;directed.append((a,b))
    boundary=[(a,b) for a,b in directed if edge_counts[tuple(sorted((a,b)))]==1]
    assert boundary, 'Glyph contour has no open boundary: '+obj.name
    incoming={b:a for a,b in boundary};outgoing={a:b for a,b in boundary}
    assert len(incoming)==len(outgoing)==len(boundary), 'Glyph boundary branches: '+obj.name
    shifted=[p.copy() for p in points]
    for i in incoming.keys() & outgoing.keys():
        e1=(points[i]-points[incoming[i]]).normalized();e2=(points[outgoing[i]]-points[i]).normalized()
        n1=Vector((e1.y,-e1.x));n2=Vector((e2.y,-e2.x));m=n1+n2
        if m.length>0.00001:
            m.normalize();shifted[i]+=m*min(mouth/max(.25,m.dot(n1)),mouth*2.5)
    n=len(points)
    verts=[(v.x,v.y,-depth) for v in points]+[(v.x,v.y,.006) for v in shifted]
    sides=[(a,b,b+n,a+n) for a,b in boundary]
    polys=[tuple(reversed(f)) for f in faces]+[tuple(i+n for i in f) for f in faces]+sides
    mesh=bpy.data.meshes.new(obj.name+' / tapered');mesh.from_pydata(verts,[],polys);mesh.update()
    bm=bmesh.new();bm.from_mesh(mesh)
    assert all(e.is_manifold for e in bm.edges), 'Non-manifold engraving cutter: '+obj.name
    bm.free()
    mesh.materials.append(shell);old=obj.data;obj.data=mesh;bpy.data.meshes.remove(old)
    obj.location.z=0

# Schrift auf Kappen unter dieser Größe bekommt den feinen Stil mit heller Füllung (Funktionstasten), darüber den tiefen
# Pad-Stil. Breite Layouts mit k < 1 heben die Grenze mit ihren Gravuren an (build_layout.py, iPhone quer).
FEIN_BIS=10
# Gravur-Größen in App-Pixeln des Hochformats. HANDY gilt für iPhone hoch und quer (Willi 2026-11-29: „die Schriften
# müssen noch größer werden“, besonders SHIFT, VIEW und SET); IPAD ist der Stand vom 2026-11-23 und bleibt.
GRAVUR_HANDY={'taste':12.5,'zweit':9,'set':13.5,'undo':9.5,'shift':13,'titel':13,'stellung':10.5}
GRAVUR_IPAD={'taste':9.5,'zweit':7,'set':9.5,'undo':7,'shift':7.5,'titel':8,'stellung':8.5}
def engrave(target,body,x,y,size,z=.09,light=False,name=None,align='CENTER',fein=None):
    """Actual negative glyph geometry; inset infill stays below the surrounding surface.
    align='LEFT': x is the left edge of the text (pad legends sit left-aligned like the app).
    fein: feine, hell gefüllte Gravur wie auf den Funktionstasten, unabhängig von der Größe (None = bis FEIN_BIS)."""
    fein=size<FEIN_BIS if fein is None else fein
    name=name or target.name+' / '+body
    surface=0 if target==housing else .12
    recess=min(.024,size*.0045) if target==housing else min(.020,size*.0018) if not fein else min(.010,size*.0011)
    cut=label('SM_Cutter_'+name,body,x,y,surface-recess+.035,size,bold=True,align=align)
    cut.data.extrude=0 if target==housing else .035
    bpy.ops.object.select_all(action='DESELECT');cut.select_set(True);bpy.context.view_layer.objects.active=cut
    bpy.ops.object.convert(target='MESH');cut=bpy.context.object
    if target==housing:tapered_letter_cutter(cut,recess)
    difference(target,cut,'Recessed lettering '+body,True)
    # Housing letters are unfilled cuts: their own floor and side walls receive the light.
    if target==housing:return None
    # Font extrusion extends either side of z: floor = z-.035. Infill is recessed.
    return label(name+' / inset fill',body,x,y,surface-recess+.001,size,housing_inset_fill if target==housing else (function_inset_fill if fein else engrave_fill) if light else (ink if fein else engraving_floors.get(target.data.materials[0].name,ink)),bold=True,align=align)

def led(name,x,y,on=False):
    X,Y=xy(x,y)
    cylinder(name+' / bezel',(X,Y,.116),.048,.016,gunmetal,.004)
    m=material('MAT_LED_'+name,(.44,.12,.025) if on else (.025,.030,.027),.30)
    if on:
        p=m.node_tree.nodes['Principled BSDF'];p.inputs['Emission Color'].default_value=(1,.20,.025,1);p.inputs['Emission Strength'].default_value=1.8
    sphere(name+' / inset lens',(X,Y,.117),.033,m)

keys=[]
def keycap(name,x,y,w,h,kind='dark',texts=None,led_on=None):
    # Every cap travels through an individual aperture and a recessed guide sleeve.
    pocket(name+' socket',x-.9,y-.9,w+1.8,h+1.8,.145,6.9)
    if name.startswith('PAD '):
        c=rect('SM_Cutter_'+name+' tray aperture',x-.9,y-.9,w+1.8,h+1.8,-.18,.30,black,6.9)
        difference(padtray,c,'Individual pad aperture',True)
    guide=rect(name+' / recessed guide sleeve',x-.7,y-.7,w+1.4,h+1.4,-.13,.11,gunmetal,6.7)
    c=rect('SM_Cutter_'+name+' sleeve clearance',x-.2,y-.2,w+.4,h+.4,-.18,.30,black,6.2)
    difference(guide,c,'Open cap guide',True)
    X,Y=xy(x+w/2,y+h/2)
    o=rounded(name,(X,Y,-.070),w*U,h*U,[(.010,0),(0,.014),(.008,.145),(.035,.178),(.055,.190)],buttonmats[kind],.12)
    keys.append({'name':name,'x':x,'y':y,'w':w,'h':h,'material':kind})
    if texts:
        # Optional fifth value: alignment of the legend ('LEFT' = dx is the left edge).
        # Tasten (nicht Pads) tragen die feine, gefüllte Gravur auch über Größe 10 (größere Schrift seit 2026-11-29).
        taste=not name.startswith(('PAD ','STATE '))
        for text,dx,dy,size,*ausrichtung in texts:engrave(o,text,x+dx,y+dy,size,.105,kind=='dark',align=(ausrichtung or ['CENTER'])[0],fein=True if taste else None)
    # Preserve planar pad faces. Beveling their large letter-cut n-gons creates sliver seams.
    # Large pad legends use their actual deeper cut; micro legends retain a small edge chamfer.
    if texts:
        for face in o.data.polygons:
            if abs(face.normal.z)>.999:face.use_smooth=False
        if taste or all(text[3]<10 for text in texts):
            m=o.modifiers.new('Micro engraving edge bevel','BEVEL');m.width=.0025;m.segments=3;m.limit_method='ANGLE';m.angle_limit=.70
    if led_on is not None:led(name+' LED',x+w/2,y+h-7,led_on)
    return o

# Pill bodies use arc-length-spaced grooves all the way around, including both ends.
def capsule(name,cx,cy,w,h,z,profiles,mat,pitch=2.7,depth=.40):
    X,Y=xy(cx,cy);w*=U;h*=U;d=depth*U
    r=min(w,h)/2;ax=max(0,w/2-r);ay=max(0,h/2-r)
    # Uniformly resample a rounded rectangle perimeter before adding notches.
    raw=rounded_outline(w,h,r,100);raw.append(raw[0]);lengths=[0]
    for a,b in zip(raw,raw[1:]):lengths.append(lengths[-1]+math.dist(a,b))
    n=max(256,int(lengths[-1]/(pitch*U))*16);teeth=max(8,round(lengths[-1]/(pitch*U)))
    perimeter=[];k=0
    for i in range(n):
        dist=lengths[-1]*i/n
        while k+1<len(lengths) and lengths[k+1]<dist:k+=1
        t=(dist-lengths[k])/max(1e-12,lengths[k+1]-lengths[k]);a,b=raw[k],raw[k+1]
        px=a[0]+(b[0]-a[0])*t;py=a[1]+(b[1]-a[1])*t
        nx=px-max(-ax,min(ax,px));ny=py-max(-ay,min(ay,py));le=math.hypot(nx,ny)
        perimeter.append((px,py,nx/le,ny/le))
    verts=[];faces=[]
    for inset,height,weight in profiles:
        for i,(px,py,nx,ny) in enumerate(perimeter):
            notch=(.5+.5*math.cos(2*math.pi*teeth*i/n))**3
            off=inset*U+d*weight*notch
            verts.append((px-nx*off,py-ny*off,height*U))
    for j in range(len(profiles)-1):
        for i in range(n):a=j*n+i;b=j*n+(i+1)%n;faces.append((a,b,b+n,a+n))
    faces.extend([tuple(reversed(range(n))),tuple(range((len(profiles)-1)*n,len(profiles)*n))])
    me=bpy.data.meshes.new(name);me.from_pydata(verts,[],faces);me.update()
    o=bpy.data.objects.new(name,me);scene.collection.objects.link(o);o.location=(X,Y,z);finish(o,mat)
    me.polygons[-1].use_smooth=False;me.polygons[-2].use_smooth=False
    return o

# Five genuinely small dials, with tall graspable caps above low retaining discs.
dial_records=[]
def dial(name,cx,cy,diam,angle=0):
    X,Y=xy(cx,cy);r=diam*U/2
    pocket(name+' recess',cx-diam/2-.4,cy-diam/2-.4,diam+.8,diam+.8,.08,diam/2)
    lathe(name+' / fluted retaining disc',(X,Y,-.035),[(0,0,0),(r-.015,0,0),(r,.015,1),(r,.05,1),(r-.018,.064,0),(0,.064,0)],aluminium,n=512,teeth=48,depth=.013)
    ri=r*.62
    lathe(name+' / tall fluted grip',(X,Y,0),[(0,.04,0),(ri-.02,.04,0),(ri,.06,1),(ri,.28,1),(ri-.012,.31,1),(ri-.04,.325,0),(0,.325,0)],gripmetal,n=512,teeth=16,depth=.024,notches=True)
    lathe(name+' / silver inset',(X,Y,0),[(0,.319,0),(ri*.77,.319,0),(ri*.80,.325,0),(ri*.77,.339,0),(0,.339,0)],brushed,n=256)
    dx=math.sin(angle)*ri*.86;dy=math.cos(angle)*ri*.86
    box(name+' / index',(X+dx,Y+dy,.333),(.026,.066,.008),green,.006)
    dial_records.append({'name':name,'x':cx,'y':cy,'diameter':diam,'grip_height':.31})

def triangle(target,name,cx,cy,size,direction=1):
    X,Y=xy(cx,cy);s=size*U
    v=[(X-direction*s*.4,Y-s*.5,.06),(X+direction*s*.5,Y,.06),(X-direction*s*.4,Y+s*.5,.06)]
    vv=v+[(x,y,.20) for x,y,z in v];ff=[(2,1,0),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)]
    me=bpy.data.meshes.new(name);me.from_pydata(vv,[],ff);me.update();o=bpy.data.objects.new(name,me);scene.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
    difference(target,o,'Engraved arrow',True)
    me=bpy.data.meshes.new(name+' infill');me.from_pydata([(x,y,.061) for x,y,z in v],[],[(0,1,2)]);me.update();o=bpy.data.objects.new(name+' infill',me);scene.collection.objects.link(o);finish(o,fill,False)

def picture(name,path,x,y,w,h,z,ausschnitt=None):
    # ausschnitt: (u0, v0, u1, v1) des Bildes; ohne = ganzes Bild.
    X,Y=xy(x+w/2,y+h/2);ww=w*U;hh=h*U
    me=bpy.data.meshes.new(name);me.from_pydata([(-ww/2,-hh/2,0),(ww/2,-hh/2,0),(ww/2,hh/2,0),(-ww/2,hh/2,0)],[],[(0,1,2,3)]);me.update();uv=me.uv_layers.new()
    u0,v0,u1,v1=ausschnitt or (0,0,1,1)
    for i,c in enumerate([(u0,v0),(u1,v0),(u1,v1),(u0,v1)]):uv.data[i].uv=c
    o=bpy.data.objects.new(name,me);scene.collection.objects.link(o);o.location=(X,Y,z)
    m=bpy.data.materials.new(name);m.use_nodes=True;n=m.node_tree.nodes;l=m.node_tree.links;n.clear()
    tx=n.new('ShaderNodeTexImage');tx.image=bpy.data.images.load(str(path));em=n.new('ShaderNodeEmission');em.inputs['Strength'].default_value=.65;l.new(tx.outputs['Color'],em.inputs[0]);out=n.new('ShaderNodeOutputMaterial');l.new(em.outputs[0],out.inputs[0]);me.materials.append(m)
    return o
screenmat=material('MAT_Display_DeepBlack',(.004,.006,.005),.35)
def displayframe(name,x,y,w,h):
    pocket(name+' opening',x,y,w,h,.12,7)
    plate=rect(name+' / thin silver bezel',x+.6,y+.6,w-1.2,h-1.2,-.055,.055,aluminium,6)
    c=rect('SM_Cutter_'+name+' aperture',x+3.3,y+3.3,w-6.6,h-6.6,-.15,.30,black,4)
    difference(plate,c,'Open bezel',True)
    return rect(name+' / black face',x+3,y+3,w-6,h-6,-.085,.015,screenmat,4)

def area(name,loc,energy,size,size_y,target=(0,0,0)):
    bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.name=name;o.data.energy=energy;o.data.shape='RECTANGLE';o.data.size=size;o.data.size_y=size_y;o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
def camera(name,loc,target,scale):
    bpy.ops.object.camera_add(location=loc);o=bpy.context.object;o.name=name;o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler();o.data.type='ORTHO';o.data.ortho_scale=scale;return o

def lautsprecher(x,y):
    """Recessed perforated speaker insert, 38 × 43 px ab (x, y): fixed 5 x 4 pattern, dark acoustic mesh behind."""
    pocket('Speaker recess',x,y,38,43,.105,4)
    grille=rect('Speaker / satin perforated insert',x+.7,y+.7,36.6,41.6,-.047,.034,aluminium,3.3)
    for row in range(5):
     for col in range(4):
        X,Y=xy(x+7+col*8.25,y+7+row*7)
        c=cylinder('SM_Cutter_speaker',(X,Y,-.025),.052,.16,black,.003)
        difference(grille,c,'Speaker perforation',True)
    # Fine shared mesh, set back far enough that the holes retain a visible side wall.
    for i in range(24):
        rect('Speaker / vertical mesh thread',x+1.5+i*1.5,y+2,0.28,39,-.083,.003,gunmetal,.1)
    for i in range(27):
        rect('Speaker / horizontal mesh thread',x+1.5,y+2+i*1.5,35,0.28,-.086,.003,gunmetal,.1)
    return grille

def schrauben(punkte):
    """Linked screw heads with a smooth countersunk shoulder and six-lobe socket."""
    screw_parts=None
    for index,(x,y) in enumerate(punkte):
     X,Y=xy(x,y)
     c=cylinder('SM_Cutter_screw socket',(X,Y,-.025),.106,.18,black,.003)
     difference(housing,c,'Screw counterbore')
     if screw_parts is None:
        washer=lathe('Screw / recessed collar',(X,Y,0),[(.103,-.060,0),(.103,-.013,0),(.096,-.004,0),(.088,-.004,0),(.082,-.018,0),(.082,-.060,0)],gunmetal,n=128)
        head=lathe('Screw / satin head',(X,Y,0),[(0,-.063,0),(.073,-.063,0),(.087,-.018,0),(.087,-.010,0),(.080,-.005,0),(0,-.005,0)],brushed,n=128)
        n=96;verts=[]
        for z in [-.034,.025]:
            for j in range(n):
                a=2*math.pi*j/n;r=.031+.0055*math.cos(6*a)
                verts.append((X+r*math.cos(a),Y+r*math.sin(a),z))
        faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
        faces += [(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)]
        mesh=bpy.data.meshes.new('Screw socket cutter');mesh.from_pydata(verts,[],faces);mesh.update()
        c=bpy.data.objects.new('SM_Cutter_six lobe screw socket',mesh);scene.collection.objects.link(c)
        difference(head,c,'Recessed six lobe drive',True)
        head.data.materials.append(gunmetal)
        for poly in head.data.polygons:
            verts=[head.data.vertices[i].co for i in poly.vertices]
            if max(v.xy.length for v in verts)<.044 and min(v.z for v in verts)>-.035 and max(v.z for v in verts)<-.004:
                poly.material_index=len(head.data.materials)-1
        screw_parts=[washer,head];screw_origin=Vector((X,Y,0))
     else:
        for part in screw_parts:
            instance=part.copy();instance.data=part.data;scene.collection.objects.link(instance)
            instance.location=part.location+Vector((X,Y,0))-screw_origin

# Both faders are the same stretched dial family: fluted base, raised fluted grip,
# silver inset and an actual dark slot cut through the base into the housing.
slider_records=[]
def slider(name,cx,cy,w,h,capw,caph,stops,richtung=1):
    """Griff steht auf stops[0]. Waagerecht: Marken über der Rille. Senkrecht: Marken auf der Seite richtung
    (+1 = rechts, −1 = links), dorthin zeigt auch der Index des Griffs."""
    capx,capy=stops[0]
    pocket(name+' cavity',cx-w/2-.7,cy-h/2-.7,w+1.4,h+1.4,.16,min(w,h)/2)
    base=capsule(name+' / fluted metal base',cx,cy,w,h,-.067,[(.7,0,0),(0,.5,1),(0,2.3,1),(.6,2.7,0)],aluminium,pitch=2.2,depth=.45)
    horizontal=w>h;sw=w-10 if horizontal else 3.4;sh=3.4 if horizontal else h-10
    slot=rect('SM_Cutter_'+name+' actual guide slot',cx-sw/2,cy-sh/2,sw,sh,-.20,.40,black,1.7)
    difference(base,slot,'Open guide slot',True)
    # A row of machined detent pockets opens into the guide at each labelled stop.
    for i,(px,py) in enumerate(stops):
        dx,dy=(0,-2) if horizontal else (2*richtung,0)
        Xd,Yd=xy(px+dx,py+dy)
        c=cylinder('SM_Cutter_'+name+' detent '+str(i),(Xd,Yd,-.055),1.15*U,.22,black,.002)
        difference(base,c,'Machined detent '+str(i),True)
        # Small incised ticks connect the mechanism visually with its fixed legends.
        tx,ty=(px,cy-8) if horizontal else (cx+13*richtung,py)
        tw,th=(.65,2) if horizontal else (3,.65)
        c=rect('SM_Cutter_'+name+' stop tick '+str(i),tx-tw/2,ty-th/2,tw,th,-.012,.05,black,.2)
        difference(housing,c,'Engraved stop tick')
        rect(name+' / stop tick '+str(i),tx-tw/2,ty-th/2,tw,th,-.011,.001,housing_inset_fill,.2)
    # Visible stem descends into the open track. There is no raised black rail.
    rect(name+' / stem',capx-1.5,capy-1.5,3,3,-.13,.20,gunmetal,1)
    cap=capsule(name+' / raised grip',capx,capy,capw,caph,-.005,[(.8,0,0),(0,1,1),(0,7.6,1),(.7,8.6,1),(1.3,9.0,0)],gripmetal,pitch=2.2,depth=.55)
    face=capsule(name+' / inset brushed face',capx,capy,capw-3.7,caph-3.7,.168,[(.3,0,0),(0,.3,0),(.3,.7,0)],brushed,pitch=3,depth=0)
    # Recessed index on the moving grip points at the fixed legend/detent.
    ix,iy=(capx,capy-3.7) if horizontal else (capx+4*richtung,capy)
    iw,ih=(.7,2.4) if horizontal else (2.4,.7)
    c=rect('SM_Cutter_'+name+' grip index',ix-iw/2,iy-ih/2,iw,ih,.17,.04,black,.25)
    difference(face,c,'Recessed moving index',True)
    rect(name+' / dark index',ix-iw/2,iy-ih/2,iw,ih,.171,.001,ink,.25)
    slider_records.append({'name':name,'centre':[cx,cy],'base':[w,h],'cap':[capw,caph],'slot':[sw,sh],'stops':stops})

def rad(cx,cy):
    """Visible arc of an upright wheel in a 151 × 46 pocket centred on (cx, cy): axis parallel to screen Y, travel
    left/right. This render asset contains the exposed circumference, not an invented full internal mechanism."""
    pocket('AUSWAHL wheel pocket',cx-75.5,cy-23,151,46,.51,7)
    c=rect('SM_Cutter_AUSWAHL lower clearance',cx-75.5,cy-23,151,46,-.55,.30,black,7)
    difference(lower_shell,c,'Clear lower shell behind wheel',True)
    X,Y=xy(cx,cy)
    verts=[];faces=[];segments=400
    radius=2.1;halfwidth=71*U;angle_max=math.asin(halfwidth/radius)
    for j,yy in enumerate([-.40,-.385,.385,.40]):
        for i in range(segments+1):
            a=-angle_max+2*angle_max*i/segments
            # Grooves run along the axle, so they traverse the short screen dimension.
            tooth=(.5+.5*math.cos(2*math.pi*35*i/segments))**5
            rr=radius-.009*tooth-(.012 if j in [0,3] else 0)
            verts.append((rr*math.sin(a),yy,-radius+.20+rr*math.cos(a)))
    for j in range(3):
        for i in range(segments):
            a=j*(segments+1)+i;b=a+1;faces.append((a,b,b+segments+1,a+segments+1))
    # Close the exposed asset below the guide opening; this is not a hardware cross-section.
    for j in [0,3]:
        start=j*(segments+1);ids=list(range(start,start+segments+1))
        li=len(verts);verts.extend([(-halfwidth,[-.40,.40][j//3],-.505),(halfwidth,[-.40,.40][j//3],-.505)])
        faces.append(tuple(ids+[li+1,li]))
    me=bpy.data.meshes.new('Lateral wheel circumference');me.from_pydata(verts,[],faces);me.update()
    o=bpy.data.objects.new('AUSWAHL / upright wheel exposed rim',me);scene.collection.objects.link(o);o.location=(X,Y,0);finish(o,gunmetal)
    # Recalculate normals for the curved skin and closed end cheeks.
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT');o.select_set(False)
    box('AUSWAHL / fixed centre index',(*xy(cx,cy+21),.004),(.025,.055,.006),green,.003)
    return o

def shift(cx,cy,gravur=7.5):
    """Metal latching lever in its round socket at (cx, cy), legend SHIFT 30 px below the axis (Willi 2026-10-20, B42).
    Gibt den Abstand der Gravur zum Hebel in beiden Endlagen (px) und die Lage der Gravur zurück."""
    sx,sy=xy(cx,cy)
    c=cylinder('SM_Cutter_SHIFT socket',(sx,sy,-.03),.465,.22,black,.004)
    difference(housing,c,'SHIFT round socket')
    cylinder('SHIFT / socket shadow',(sx,sy,-.08),.465,.04,black,.003)
    old_switch=set(bpy.data.objects)
    tx,ty=0,0
    cylinder('SHIFT / mounting gasket',(tx,ty,.026),.636,.052,black)
    lathe('SHIFT / retaining ring',(tx,ty,0),[
        (.42,.048,0),(.59,.048,1),(.635,.077,1),(.635,.12,1),(.620,.146,.5),(.606,.153,0),(.580,.153,0),(.476,.153,0),(.45,.12,0)],gunmetal,n=576,teeth=48,depth=.009)
    lathe('SHIFT / bevelled seat',(tx,ty,0),[
        (.358,.092,0),(.447,.10,0),(.481,.153,0),(.474,.175,0),(.445,.188,0),(.406,.177,0),(.357,.119,0)],aluminium)
    cylinder('SHIFT / black cup',(tx,ty,.075),.37,.12,black)
    sphere('SHIFT / spherical pivot',(tx,ty,.14),.324,bright)
    # Shaft and paddle share one straight axis; no bend at their junction.
    rod('SHIFT / lever stem',(tx,ty-.035,.31),(tx,ty-.28,.495),.085,bright)
    grip_verts=[(-.106,0,0),(.106,0,0),(.223,-.49,0),(-.223,-.49,0),
                (-.106,0,.065),(.106,0,.065),(.223,-.49,.065),(-.223,-.49,.065)]
    mesh=bpy.data.meshes.new('SHIFT lever grip');mesh.from_pydata(grip_verts,[],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]);mesh.update()
    grip=bpy.data.objects.new('SHIFT / tapered finger grip',mesh);scene.collection.objects.link(grip)
    grip.location=(tx,ty-.26,.480);grip.rotation_euler.x=-math.atan2(.185,.245)
    finish(grip,aluminium);bevel(grip,.023,5)
    for i in range(14):
        y=-.065-i*.0295;width=.212+(-y/.49)*.234-.028
        rib=box(f'SHIFT / transverse rib {i+1:02}',(0,0,0),(width,.013,.011),bright,.005)
        rib.parent=grip;rib.location=(0,y,.066)
    # Scale the original reference-style assembly into the 52 x 84 app zone.
    for o in set(bpy.data.objects)-old_switch:
        if o.parent is None:
            o.location=Vector((*xy(cx,cy),-.005))+o.location*.71
            o.scale*=.71
    # Größere Gravur wächst nach unten: die Oberkante bleibt, damit der Abstand zum Hebel gleich bleibt.
    engrave(housing,'SHIFT',cx,cy+31+(gravur-7.5)*.36,gravur,.004,name='SHIFT housing legend')
    # Check both end positions in the app's frontal projection, including the grip ribs.
    bpy.context.view_layer.update()
    legend=bpy.data.objects['SM_Cutter_SHIFT housing legend']
    legend_points=[legend.matrix_world@Vector(c) for c in legend.bound_box]
    label_max_y=max(v.y for v in legend_points)
    moving=[o for o in scene.objects if o.name.startswith(('SHIFT / lever stem','SHIFT / tapered finger grip','SHIFT / transverse rib'))]
    points=[o.matrix_world@Vector(c) for o in moving for c in o.bound_box]
    lower_extent=min(min(p.y for p in points),min(2*sy-p.y for p in points),sy-.636*.71)
    clearance=(lower_extent-label_max_y)/U
    # The lower stop must leave at least the 4.8 px the former upper legend had (FEHLER G6, Nr. 116).
    assert clearance>=4.8, f'SHIFT legend enters lever travel: {clearance:.2f}px'
    legend_app=[app(0,min(v.y for v in legend_points))[1],app(min(v.x for v in legend_points),0)[0],app(max(v.x for v in legend_points),0)[0]]
    return clearance,legend_app

def abschluss():
    """Alle Mulden und Gravuren in das Gehäuse schneiden, feine Kantenfase, Lichtkante an den Schnitten."""
    m=housing.modifiers.new('All recessed cavities and engraved legends','BOOLEAN');m.operation='DIFFERENCE';m.solver='EXACT';m.operand_type='COLLECTION';m.collection=cutters
    m=housing.modifiers.new('Engraved housing edge bevel','BEVEL');m.width=.002;m.segments=3;m.limit_method='ANGLE';m.angle_limit=.70
    # A small Cycles normal bevel reveals cut lips without triangulation seams on the face.
    n=shell.node_tree.nodes;l=shell.node_tree.links;p=n['Principled BSDF']
    edge=n.new('ShaderNodeBevel');edge.name='Machined lettering edge light';edge.inputs['Radius'].default_value=.004;edge.samples=8
    if p.inputs['Normal'].is_linked:
        old=p.inputs['Normal'].links[0].from_socket;l.new(old,edge.inputs['Normal'])
    l.new(edge.outputs['Normal'],p.inputs['Normal'])
    # Prevent saving a visually empty shell after failed boolean evaluation.
    check=housing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    assert len(check.polygons)>100, 'Housing disappeared after boolean evaluation'
    housing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    assert all(len(o.data.polygons)>100 for o in scene.objects if o.name.endswith('/ inset brushed face')), 'Slider insert lost to index boolean'
