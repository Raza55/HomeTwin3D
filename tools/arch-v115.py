"""v115 living room, Christmas: a wooden candle arch with seven electric candles on the tall black
planter by the slanted window. Seasonal: the objects sit in the Christmas collection and can be
removed again. Run headless via tools/blender_run.py on Wohnung_v114_3Dash_Balkonkette.blend
(docs/MODEL_PIPELINE.md); `preview` only renders. Writes .qa/arch-v115.json and the new geometry as
.qa/arch-v115-part.glb. The flames are one object with ha_id; its entity is assigned in the app."""
import bpy, bmesh, json, math, sys, uuid
from pathlib import Path
from mathutils import Matrix, Vector
root = Path(__file__).resolve().parent.parent
assert Path(bpy.data.filepath).name == 'Wohnung_v114_3Dash_Balkonkette.blend', 'Open the v114 source first.'
preview = 'preview' in sys.argv[1:]
scene = bpy.context.scene; obj = bpy.data.objects
NAME, LABEL, ROOM = 'WZ_Lichterbogen', 'Lichterbogen', 'Wohn- und Essbereich'

def world_bounds(objects):
    pts = [o.matrix_world @ Vector(c) for o in objects for c in o.bound_box]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]
def group(prefix):
    found = [o for o in obj if o.name.startswith(prefix) and o.type == 'MESH']
    assert found, prefix + ' not found'
    return world_bounds(found)
pot_lo, pot_hi = group('F41_Hoher_Schwarzer_Uebertopf')
win_lo, win_hi = world_bounds([o for o in obj if o.name.startswith('WZ_Schraeg_') and o.type == 'MESH'])
angle = math.atan2(win_hi[1] - win_lo[1], win_hi[0] - win_lo[0])          # parallel to the slanted window
T = Matrix.Translation(((pot_lo[0] + pot_hi[0]) / 2, (pot_lo[1] + pot_hi[1]) / 2, pot_hi[2] + .004)) @ Matrix.Rotation(angle, 4, 'Z')

def material(name, color, roughness):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = roughness
    m.diffuse_color = (*color, 1)
    return m
WOOD = material('Lichterbogen_Holz', (.8, .62, .38), .7)
WAX = material('Lichterbogen_Kerze_Weiss', (.9, .88, .82), .5)
LED = bpy.data.materials['Lichterkette_LED']

# Local frame: X along the arch, Y its depth, Z up.
A, H, BAND, DEPTH, BASE = .235, .27, .034, .014, .03
wood, wax, flames = bmesh.new(), bmesh.new(), bmesh.new()
def box(bm, lo, hi):
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation([(lo[i] + hi[i]) / 2 for i in range(3)]) @ Matrix.Diagonal((hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1)))
def extrude(bm, outline, y0, y1):
    """Flat shape in XZ (counter-clockwise) between two depths."""
    front = [bm.verts.new((x, y0, z)) for x, z in outline]; back = [bm.verts.new((x, y1, z)) for x, z in outline]
    bm.faces.new(front[::-1]); bm.faces.new(back)
    n = len(outline)
    for i in range(n): bm.faces.new((front[i], front[(i + 1) % n], back[(i + 1) % n], back[i]))
def rim(t, r=1.): return A * r * math.cos(t), BASE + H * r * math.sin(t)
box(wood, (-A - .03, -.04, 0), (A + .03, .04, BASE))                        # base board
SEG = 28
inner = 1 - BAND / A
for i in range(SEG):                                                        # arch band
    a, b = math.pi * i / SEG, math.pi * (i + 1) / SEG
    extrude(wood, [rim(a, inner), rim(a), rim(b), rim(b, inner)], -DEPTH / 2, DEPTH / 2)
# Silhouette under the arch: ground strip, houses with gables, firs.
def under(x): return BASE + H * inner * math.sqrt(max(0., 1 - (x / (A * inner)) ** 2))
extrude(wood, [(-A * inner, BASE), (A * inner, BASE), (A * inner * .98, BASE + .035), (-A * inner * .98, BASE + .035)], -.004, .004)
for x, w, h in ((-.15, .05, .075), (-.085, .045, .1), (.02, .06, .085), (.1, .05, .1), (.16, .04, .07)):
    h = min(h, under(x) - BASE - .05)
    extrude(wood, [(x - w / 2, BASE + .03), (x + w / 2, BASE + .03), (x + w / 2, BASE + h), (x, BASE + h + w * .45), (x - w / 2, BASE + h)], -.004, .004)
for x, h in ((-.04, .15), (.065, .13), (-.12, .1), (.135, .09)):
    extrude(wood, [(x - .028, BASE + .03), (x + .028, BASE + .03), (x, BASE + min(h, under(x) - BASE - .02))], -.004, .004)
# Seven candles on the arch: wooden cup, white shaft, flame bulb.
count = 0
for i in range(7):
    t = math.radians(12 + 26 * i); x, z = rim(t)
    bmesh.ops.create_cone(wood, cap_ends=True, segments=10, radius1=.013, radius2=.017, depth=.03, matrix=Matrix.Translation((x, 0, z + .012)))
    bmesh.ops.create_cone(wax, cap_ends=True, segments=10, radius1=.0085, radius2=.0085, depth=.095, matrix=Matrix.Translation((x, 0, z + .027 + .0475)))
    bmesh.ops.create_uvsphere(flames, u_segments=10, v_segments=6, radius=.011, matrix=Matrix.Translation((x, 0, z + .027 + .095 + .014)) @ Matrix.Diagonal((1, 1, 1.7, 1)))
    count += 1

collection = bpy.data.collections.get('3Dash_Weihnachten_v112'); assert collection, 'Christmas collection missing'
def make(name, parts):
    objs = []
    for bm, mat, smooth in parts:
        bmesh.ops.transform(bm, matrix=T, verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name + '_mesh'); bm.to_mesh(me); bm.free(); me.materials.append(mat)
        if smooth:
            for p in me.polygons: p.use_smooth = True
        o = bpy.data.objects.new(name, me); collection.objects.link(o); objs.append(o)
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, selected_objects=objs):
            bpy.ops.object.join()
    objs[0].name = name; objs[0].data.name = name + '_mesh'
    return objs[0]
body = make(NAME, [(wood, WOOD, False), (wax, WAX, True)])
flame = make(NAME + '_Kerzen', [(flames, LED, True)])
new = [body, flame]
bpy.context.view_layer.update()
def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
def app(p): return dict(x=-p[0], y=p[2], z=-p[1])
flame['ha_domain'] = 'light'; flame['ha_id'] = str(uuid.uuid5(uuid.NAMESPACE_URL, '3dash:' + NAME)); flame['ha_entity_id'] = ''
flame['ha_label'] = LABEL; flame['ha_room'] = ROOM; flame['ha_light_kind'] = 'point'; flame['ha_light_type'] = 'toggle'
flame['ha_light_lumens'] = 60.; flame['ha_light_range'] = 2.
lo, hi = world_bounds([flame])
centre = [(lo[i] + hi[i]) / 2 for i in range(3)]
inward = Vector((-math.sin(angle), math.cos(angle), 0)) * .25                # into the room, off the glass
spec = dict(name=flame.name, id=flame['ha_id'], label=LABEL, room=ROOM, lightType='toggle', candles=count,
            position=app(centre), size=dict(width=hi[0] - lo[0], height=hi[2] - lo[2], depth=hi[1] - lo[1]),
            emitters=[dict(kind='point', position=app(Vector(centre) + inward), direction=dict(x=0, y=1, z=0), lumens=60, range=2., angle=140, radius=.04)])
(root / '.qa' / 'arch-v115.json').write_text(json.dumps(dict(
    lights=[spec], new=[dict(name=o.name, triangles=tris(o), lo=world_bounds([o])[0], hi=world_bounds([o])[1]) for o in new]), indent=1), encoding='utf-8')

if preview:
    c = Vector(centre)
    for name, eye, lens in (('front', c + inward * 3 + Vector((0, 0, .15)), 24), ('above', c + inward * 2.6 + Vector((0, 0, .9)), 20)):
        cam = bpy.data.objects.new('qa_cam', bpy.data.cameras.new('qa_cam')); scene.collection.objects.link(cam)
        cam.location = eye; cam.data.lens = lens; cam.data.clip_start = .05
        cam.rotation_euler = (c - Vector((0, 0, .1)) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
        scene.camera = cam
        scene.render.engine = 'BLENDER_WORKBENCH'; scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'MATERIAL'
        scene.render.resolution_x, scene.render.resolution_y = 1000, 750
        scene.render.filepath = str(root / '.qa' / f'arch-v115-{name}.png'); bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)
else:
    tmp = bpy.data.scenes.new('arch_v115_part')
    for o in new: tmp.collection.objects.link(o.copy())
    win = bpy.context.window; prev = win.scene; win.scene = tmp
    bpy.ops.export_scene.gltf(filepath=str(root / '.qa' / 'arch-v115-part.glb'), use_active_scene=True, export_yup=True, export_apply=True,
                              export_normals=True, export_texcoords=True, export_extras=True, export_materials='EXPORT',
                              export_animations=False, export_cameras=False, export_lights=False)
    win.scene = prev
    for o in list(tmp.collection.objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.scenes.remove(tmp)
    bpy.ops.wm.save_as_mainfile(filepath=str(root.parent / 'blender' / 'Wohnung_v115_3Dash_Lichterbogen.blend'), copy=False)
