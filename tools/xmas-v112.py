"""v112 living room, Christmas: a decorated fir in front of the window door next to the TV wall and
three switchable string lights (tree, the two tall plants, the orchids on the floor). The bean bag
moves out of the tree's place. Run headless via tools/blender_run.py on
Wohnung_v111_3Dash_Schreibtisch.blend (docs/MODEL_PIPELINE.md); `preview` only renders close-ups.
Writes .qa/xmas-v112.json (bean bag move, the light objects with their emitters, triangle counts)
and the new geometry as .qa/xmas-v112-part.glb. The bulbs of a string are one object with ha_id;
its entity is assigned in the app, never here."""
import bpy, bmesh, json, math, random, sys, uuid
from pathlib import Path
from mathutils import Matrix, Vector
root = Path(__file__).resolve().parent.parent
assert Path(bpy.data.filepath).name == 'Wohnung_v111_3Dash_Schreibtisch.blend', 'Open the v111 source first.'
preview = 'preview' in sys.argv[1:]
scene = bpy.context.scene; obj = bpy.data.objects
rnd = random.Random(112)
ROOM = 'Wohn- und Essbereich'

def world_bounds(objects):
    pts = [o.matrix_world @ Vector(c) for o in objects for c in o.bound_box]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]

# 1. Bean bag: out of the tree's place, in front of the right end of the TV wall.
bag = [o for o in obj if o.name.startswith('Sitzsack_') and o.type == 'MESH']
assert bag, 'bean bag not found'
BAG_D = (-.75, 1.03, 0)
bag_lo, bag_hi = world_bounds(bag)
for o in bag: o.matrix_world = Matrix.Translation(BAG_D) @ o.matrix_world

# 2. Materials.
def material(name, color, metallic=0., roughness=.5, emission=None, strength=0.):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metallic; b.inputs['Roughness'].default_value = roughness
    if emission:
        b.inputs['Emission Color'].default_value = (*emission, 1); b.inputs['Emission Strength'].default_value = strength
    m.diffuse_color = (*color, 1)
    return m
M = dict(
    needle_dark=material('Weihnachtsbaum_Nadeln_Dunkel', (.035, .12, .055), 0, .62),
    needle_light=material('Weihnachtsbaum_Nadeln_Hell', (.07, .2, .075), 0, .58),
    bark=material('Weihnachtsbaum_Rinde', (.2, .13, .08), 0, .85),
    ball=material('Weihnachtskugel_Weiss_Matt', (.86, .85, .82), 0, .42),
    cap=material('Weihnachtskugel_Kappe', (.75, .7, .6), 1, .35),
    wood=material('Weihnachtsschmuck_Holz', (.72, .55, .36), 0, .6),
    fur=material('Baumdecke_Weisser_Plüsch', (.9, .9, .88), 0, .95),
    felt=material('Baumdecke_Grauer_Filz', (.42, .43, .45), 0, .9),
    wire=material('Lichterkette_Kabel_Dunkelgruen', (.02, .05, .03), 0, .6),
    led=material('Lichterkette_LED', (.9, .88, .8), 0, .3, (1, .78, .5), 2.),
)

# 3. Geometry helpers: one bmesh per (object, material).
parts = {}
def B(name, mat):
    return parts.setdefault(name, {}).setdefault(mat, bmesh.new())
def prism(bm, a, b, r):
    d = b - a
    if d.length < 1e-6: return
    d.normalize(); u = d.orthogonal().normalized(); v = d.cross(u)
    ring = [u, -.5 * u + .866 * v, -.5 * u - .866 * v]
    va = [bm.verts.new(a + r * x) for x in ring]; vb = [bm.verts.new(b + r * x) for x in ring]
    for i in range(3): bm.faces.new((va[i], va[(i + 1) % 3], vb[(i + 1) % 3], vb[i]))
def blade(bm, origin, direction, side, length, width, segments):
    """Flat serrated needle row: spine with teeth pointing towards the tip."""
    spine = [bm.verts.new(origin + direction * (length * i / segments)) for i in range(segments + 1)]
    for i in range(segments):
        t = (i + .7) / segments; w = width * (1 - t ** 3)
        mid = origin + direction * (length * t)
        bm.faces.new((spine[i], spine[i + 1], bm.verts.new(mid + side * w)))
        bm.faces.new((spine[i], bm.verts.new(mid - side * w), spine[i + 1]))
def twig(origin, direction, length):
    bm = B('Weihnachtsbaum_Nadeln', M['needle_dark'] if rnd.random() < .6 else M['needle_light'])
    side = direction.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
    up = side.cross(direction).normalized()
    blade(bm, origin, direction, side, length, .034, 6)
    blade(bm, origin, direction, up, length * .96, .014, 4)
def string(name, path, spacing, bulb=.007):
    """Bulbs every `spacing` metres along a polyline (ha object `name`) and its wire (static)."""
    wire = B(name + '_Kabel', M['wire']); leds = B(name, M['led'])
    count, walked, nxt = 0, 0., spacing / 2
    for a, b in zip(path, path[1:]):
        prism(wire, a, b, .0016)
        seg = (b - a).length
        while seg > 1e-9 and nxt <= walked + seg:
            p = a + (b - a) * ((nxt - walked) / seg) + Vector((rnd.uniform(-.006, .006), rnd.uniform(-.006, .006), rnd.uniform(-.004, .004)))
            bmesh.ops.create_icosphere(leds, subdivisions=1, radius=bulb, matrix=Matrix.Translation(p)); count += 1; nxt += spacing
        walked += seg
    return count
def helix(cx, cy, z0, z1, radius, turns, steps, phase=0.):
    return [Vector((cx + radius(t) * math.cos(phase + 2 * math.pi * turns * t), cy + radius(t) * math.sin(phase + 2 * math.pi * turns * t), z0 + (z1 - z0) * t))
            for t in (i / steps for i in range(steps + 1))]
def sag(a, b, drop, steps=10):
    return [a.lerp(b, i / steps) - Vector((0, 0, drop * 4 * (i / steps) * (1 - i / steps))) for i in range(steps + 1)]

# 4. The fir: about 1.95 m, 1.25 m wide, on a round fur blanket.
CX, CY = 10.4, -5.4
Z0, Z1 = .3, 1.85
def reach(z): return .07 + .5 * max(0., (Z1 - z) / (Z1 - Z0)) ** .78
trunk = B('Weihnachtsbaum_Stamm', M['bark'])
bmesh.ops.create_cone(trunk, cap_ends=True, segments=8, radius1=.032, radius2=.008, depth=Z1 + .08, matrix=Matrix.Translation((CX, CY, (Z1 + .08) / 2)))
tips = []
z = Z0
tier = 0
while z <= Z1 + 1e-6:
    r = reach(z); count = int(7 + 10 * r / reach(Z0)); offset = rnd.uniform(0, math.tau)
    tilt = math.radians(-6 + 30 * (z - Z0) / (Z1 - Z0))
    for k in range(count):
        a = offset + math.tau * k / count + rnd.uniform(-.12, .12)
        length = r * rnd.uniform(.72, 1.0) * (.62 if k % 3 == 2 else 1)
        e = tilt + math.radians(rnd.uniform(-5, 5))
        d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
        start = Vector((CX, CY, z + rnd.uniform(-.035, .035)))
        end = start + d * length
        prism(trunk, start, end, .006)
        flat = Vector((-math.sin(a), math.cos(a), 0))
        n = max(1, int(length / .075))
        for i in range(n):
            t = .22 + .7 * i / n
            for s in (-1, 1):
                dd = (d * math.cos(math.radians(48)) + flat * s * math.sin(math.radians(48)) + Vector((0, 0, rnd.uniform(-.08, .1)))).normalized()
                twig(start + d * (length * t), dd, min(.24, length * .6) * (1 - .45 * t) * rnd.uniform(.85, 1.1))
        twig(start + d * (length * .78), d, length * .3)
        tips.append((tier, a, end))
    z += .11; tier += 1
for k in range(5):                                                   # leader at the top
    a = math.tau * k / 5
    twig(Vector((CX, CY, Z1 + .02)), Vector((math.cos(a) * .45, math.sin(a) * .45, .9)).normalized(), .13)
# Top spire and matt white baubles, a few wooden pendants.
deco = B('Weihnachtsbaum_Schmuck', M['ball'])
bmesh.ops.create_uvsphere(deco, u_segments=14, v_segments=8, radius=.04, matrix=Matrix.Translation((CX, CY, Z1 + .16)))
bmesh.ops.create_cone(deco, cap_ends=True, segments=10, radius1=.016, radius2=.002, depth=.2, matrix=Matrix.Translation((CX, CY, Z1 + .29)))
bmesh.ops.create_cone(deco, cap_ends=True, segments=10, radius1=.014, radius2=.014, depth=.08, matrix=Matrix.Translation((CX, CY, Z1 + .09)))
by_tier = {}
for t, a, p in tips: by_tier.setdefault(t, []).append((a, p))
balls = 0
for t, items in sorted(by_tier.items()):
    if t % 2 == 1: continue
    picks = rnd.sample(items, min(len(items), 5 if t < 5 else 3 if t < 10 else 2 if t < 13 else 1))
    for i, (a, p) in enumerate(picks):
        q = Vector((CX, CY, p.z)).lerp(p, .88) - Vector((0, 0, .055))
        if i == 0 and t in (2, 8):                                      # wooden pendant
            bmesh.ops.create_cone(B('Weihnachtsbaum_Schmuck', M['wood']), cap_ends=True, segments=16, radius1=.045, radius2=.045, depth=.006,
                                  matrix=Matrix.Translation(q) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
        else:
            bmesh.ops.create_uvsphere(deco, u_segments=14, v_segments=8, radius=.034, matrix=Matrix.Translation(q)); balls += 1
            bmesh.ops.create_cone(B('Weihnachtsbaum_Schmuck', M['cap']), cap_ends=True, segments=8, radius1=.009, radius2=.007, depth=.012, matrix=Matrix.Translation(q + Vector((0, 0, .037))))
        prism(B('Weihnachtsbaum_Schmuck', M['cap']), q + Vector((0, 0, .04)), q + Vector((0, 0, .058)), .0012)
# Blanket: grey felt centre, white fur rim with soft folds.
def ring(bm, r0, r1, z0, z1, segments=28):
    lo = [bm.verts.new((CX + r0 * math.cos(math.tau * i / segments), CY + r0 * math.sin(math.tau * i / segments), z0 + .008 * math.sin(i * 1.7))) for i in range(segments)]
    hi = [bm.verts.new((CX + r1 * (1 + .05 * math.sin(i * 2.3)) * math.cos(math.tau * i / segments), CY + r1 * (1 + .05 * math.sin(i * 2.3)) * math.sin(math.tau * i / segments), z1 + .006 * math.sin(i * 3.1))) for i in range(segments)]
    for i in range(segments): bm.faces.new((lo[i], lo[(i + 1) % segments], hi[(i + 1) % segments], hi[i]))
ring(B('Weihnachtsbaum_Decke', M['felt']), .03, .31, .06, .028)
ring(B('Weihnachtsbaum_Decke', M['fur']), .31, .44, .03, .034)
ring(B('Weihnachtsbaum_Decke', M['fur']), .44, .47, .034, .002)

# 5. String lights. Tree: a spiral over the branch tips.
tree_path = [Vector((CX + reach(zz) * (.74 + .2 * math.sin(i * 1.3)) * math.cos(i * .42), CY + reach(zz) * (.74 + .2 * math.sin(i * 1.3)) * math.sin(i * .42), zz + .03 * math.sin(i * .9)))
             for i, zz in ((i, Z0 + .02 + (Z1 - Z0 - .04) * i / 170) for i in range(171))]
counts = {'WZ_Twinkly_Weihnachtsbaum': string('WZ_Twinkly_Weihnachtsbaum', tree_path, .085)}
# Plants: up the money tree, along the window to the fiddle leaf fig, up the fig.
def stem(prefix):
    lo, hi = world_bounds([o for o in obj if o.name.startswith(prefix)])
    return (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2], hi[2]
px, py, pz0, _ = stem('Pachira_Geflochtener_Stamm'); ptop = world_bounds([o for o in obj if o.name.startswith('Pachira_Fingerblatt')])[1][2]
fx, fy, fz0, ftop = stem('Geigenfeige_Stamm')
pachira = helix(px, py, pz0 + .06, ptop - .06, lambda t: .05 if t < .45 else .05 + .23 * math.sin(math.pi * (t - .45) / .55 * .8), 5.5, 110)
fig = helix(fx, fy, fz0 + .06, ftop + .05, lambda t: .045 + .17 * math.sin(math.pi * t) ** 1.5, 5, 100, 1.2)
plants = pachira[::-1] + sag(pachira[0], fig[0], .0, 2)[1:-1] + sag(Vector((pachira[0].x + .08, pachira[0].y - .1, pachira[0].z + .12)), Vector((fig[0].x + .08, fig[0].y + .1, fig[0].z + .12)), .1) + fig
counts['WZ_Twinkly_Pflanzen'] = string('WZ_Twinkly_Pflanzen', plants, .075)
# Orchids: zigzag over their support sticks along the slanted window.
deps = bpy.context.evaluated_depsgraph_get()
sticks = []
for o in obj:
    if not o.name.startswith('F41_Orchideen_Stuetzstab'): continue
    ev = o.evaluated_get(deps); me = ev.to_mesh()
    pts = sorted((ev.matrix_world @ v.co for v in me.vertices), key=lambda p: p.z)
    sticks.append((pts[0].copy(), pts[-1].copy())); ev.to_mesh_clear()
assert len(sticks) >= 4, 'orchid sticks not found'
axis = Vector((1.57, 1.04, 0)).normalized()
sticks.sort(key=lambda s: s[0].dot(axis))
orchids = []
for i, (lo, hi) in enumerate(sticks):
    lo = lo.lerp(hi, .18)
    wrap = [lo.lerp(hi, t) + Vector((.016 * math.cos(9 * t * math.pi), .016 * math.sin(9 * t * math.pi), 0)) for t in (k / 14 for k in range(15))]
    wrap = wrap if i % 2 == 0 else wrap[::-1]
    if orchids: orchids += sag(orchids[-1], wrap[0], .05 if i % 2 else .03, 6)[1:-1]
    orchids += wrap
counts['WZ_Twinkly_Orchideen'] = string('WZ_Twinkly_Orchideen', orchids, .06, .006)

# 6. Objects.
collection = bpy.data.collections.get('3Dash_Weihnachten_v112') or bpy.data.collections.new('3Dash_Weihnachten_v112')
if collection.name not in scene.collection.children: scene.collection.children.link(collection)
SMOOTH = {M['ball'], M['led'], M['cap']}
new = []
for name, mats in parts.items():
    objs = []
    for mat, bm in mats.items():
        me = bpy.data.meshes.new(name + '_mesh'); bm.to_mesh(me); bm.free(); me.materials.append(mat)
        if mat in SMOOTH:
            for p in me.polygons: p.use_smooth = True
        o = bpy.data.objects.new(name, me); collection.objects.link(o); objs.append(o)
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, selected_objects=objs):
            bpy.ops.object.join()
    o = objs[0]; o.name = name; o.data.name = name + '_mesh'; new.append(o)
by_name = {o.name: o for o in new}

def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
def app(p): return dict(x=-p[0], y=p[2], z=-p[1])
LIGHTS = [
    ('WZ_Twinkly_Weihnachtsbaum', 'Weihnachtsbaum Lichterkette', 'rgbw', 90, [(CX - .75, CY + .1, .75), (CX - .55, CY - .25, 1.45)]),
    ('WZ_Twinkly_Pflanzen', 'Lichterkette Pflanzen am Fenster', 'dimmeable', 50, [(px - .4, py, 1.15), (fx - .38, fy, 1.2)]),
    ('WZ_Twinkly_Orchideen', 'Lichterkette Orchideen', 'dimmeable', 60, [tuple(sum((s[1] for s in sticks), Vector()) / len(sticks) + Vector((-.25, .3, -.3)))]),
]
lights = []
for name, label, light_type, lumens, emitters in LIGHTS:
    o = by_name[name]
    o['ha_domain'] = 'light'; o['ha_id'] = str(uuid.uuid5(uuid.NAMESPACE_URL, '3dash:' + name)); o['ha_entity_id'] = ''
    o['ha_label'] = label; o['ha_room'] = ROOM; o['ha_light_kind'] = 'point'; o['ha_light_type'] = light_type
    o['ha_light_lumens'] = float(lumens * len(emitters)); o['ha_light_range'] = 2.5
    lo, hi = world_bounds([o])
    lights.append(dict(name=name, id=o['ha_id'], label=label, room=ROOM, lightType=light_type, bulbs=counts[name],
                       position=app([(lo[i] + hi[i]) / 2 for i in range(3)]), size=dict(width=hi[0] - lo[0], height=hi[2] - lo[2], depth=hi[1] - lo[1]),
                       emitters=[dict(kind='point', position=app(e), direction=dict(x=0, y=1, z=0), lumens=lumens, range=2.5, angle=140, radius=.04) for e in emitters]))

(root / '.qa').mkdir(exist_ok=True)
(root / '.qa' / 'xmas-v112.json').write_text(json.dumps(dict(
    groups=[dict(prefix='Sitzsack_', lo=bag_lo, hi=bag_hi, delta=BAG_D)], lights=lights, balls=balls,
    new=[dict(name=o.name, triangles=tris(o), lo=world_bounds([o])[0], hi=world_bounds([o])[1]) for o in new]), indent=1), encoding='utf-8')

def look(name, eye, target, lens=28):
    cam = bpy.data.objects.new('qa_cam', bpy.data.cameras.new('qa_cam')); scene.collection.objects.link(cam)
    cam.location = eye; cam.data.lens = lens; cam.data.clip_start = .05
    cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    scene.render.engine = 'BLENDER_WORKBENCH'; scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'MATERIAL'
    scene.render.resolution_x, scene.render.resolution_y = 1000, 750
    scene.render.filepath = str(root / '.qa' / f'xmas-v112-{name}.png'); bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)

if preview:
    look('tree', (8.0, -5.2, 1.45), (CX, CY, 1.0))
    look('tree-near', (9.3, -4.5, 1.2), (CX, CY, 1.0), 35)
    look('plants', (8.9, -8.1, 1.5), (10.8, -8.15, .95))
    look('orchids', (9.2, -8.6, 1.3), (9.5, -10.2, .45))
    look('top', (9.6, -6.4, 2.35), (10.2, -5.3, .3), 20)
else:
    tmp = bpy.data.scenes.new('xmas_v112_part')
    for o in new: tmp.collection.objects.link(o.copy())
    win = bpy.context.window; prev = win.scene; win.scene = tmp
    bpy.ops.export_scene.gltf(filepath=str(root / '.qa' / 'xmas-v112-part.glb'), use_active_scene=True, export_yup=True, export_apply=True,
                              export_normals=True, export_texcoords=True, export_extras=True, export_materials='EXPORT',
                              export_animations=False, export_cameras=False, export_lights=False)
    win.scene = prev
    for o in list(tmp.collection.objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.scenes.remove(tmp)
    bpy.ops.wm.save_as_mainfile(filepath=str(root.parent / 'blender' / 'Wohnung_v112_3Dash_Weihnachten.blend'), copy=False)
