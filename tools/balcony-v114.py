"""v114 balcony, Christmas: an icicle string light. It starts at the serving trolley, runs along the
handrail, climbs the side wall to the downpipe, crosses the wall above the picture and ends on the
pine cabinet. Seasonal: both objects sit in the Christmas collection and can be removed again.
Run headless via tools/blender_run.py on Wohnung_v113_3Dash_Lichterketten.blend
(docs/MODEL_PIPELINE.md); `preview` only renders. Writes .qa/balcony-v114.json and the new geometry
as .qa/balcony-v114-part.glb. The bulbs are one object with ha_id; its entity is assigned in the app."""
import bpy, bmesh, json, random, sys, uuid
from pathlib import Path
from mathutils import Matrix, Vector
root = Path(__file__).resolve().parent.parent
assert Path(bpy.data.filepath).name == 'Wohnung_v113_3Dash_Lichterketten.blend', 'Open the v113 source first.'
preview = 'preview' in sys.argv[1:]
scene = bpy.context.scene; obj = bpy.data.objects
rnd = random.Random(114)
NAME, LABEL, ROOM = 'Balkon_Lichterkette', 'Balkon Lichterkette', 'Balkon'

def world_bounds(objects):
    pts = [o.matrix_world @ Vector(c) for o in objects for c in o.bound_box]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]
def group(prefix):
    found = [o for o in obj if o.name.startswith(prefix) and o.type == 'MESH']
    assert found, prefix + ' not found'
    return world_bounds(found)

# Balcony frame: U runs along the handrail (left to right seen from inside), V along the grill wall
# towards the cabinet. Origin is the picture on the grill wall.
rail_lo, rail_hi = group('B37_Handlauf')
U = Vector((rail_hi[0] - rail_lo[0], rail_hi[1] - rail_lo[1], 0)).normalized()
V = Vector((-U.y, U.x, 0))
pic_lo, pic_hi = group('V45_Santorini_Kunstdruck')
O = Vector(((pic_lo[0] + pic_hi[0]) / 2, (pic_lo[1] + pic_hi[1]) / 2, 0))
def P(s, u, z): return O + V * s + U * u + Vector((0, 0, z))
def SU(p): d = Vector((p[0], p[1], 0)) - O; return d.dot(V), d.dot(U)
RAIL_Z = rail_lo[2]
rail_s, rail_u0 = SU((rail_lo[0], rail_lo[1])); _, rail_u1 = SU((rail_hi[0], rail_hi[1]))
pipe_lo, pipe_hi = group('B37_Fallrohr'); pipe_s, pipe_u = SU(((pipe_lo[0] + pipe_hi[0]) / 2, (pipe_lo[1] + pipe_hi[1]) / 2))
side_lo, side_hi = group('B37_Pfeiler_links'); side_s, _ = SU(((side_lo[0] + side_hi[0]) / 2, (side_lo[1] + side_hi[1]) / 2))
top_lo, top_hi = group('B37_Vitrine_Kranz'); cab_s, cab_u = SU(((top_lo[0] + top_hi[0]) / 2, (top_lo[1] + top_hi[1]) / 2)); CAB_Z = top_hi[2]
cart_lo, cart_hi = group('B37_Rollwagen_Rahmen'); cart_s, cart_u = SU(((cart_lo[0] + cart_hi[0]) / 2, (cart_lo[1] + cart_hi[1]) / 2)); CART_Z = cart_hi[2]
PIC_Z = pic_hi[2]

def material(name, color, roughness, emission=None, strength=0.):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = roughness
    if emission: b.inputs['Emission Color'].default_value = (*emission, 1); b.inputs['Emission Strength'].default_value = strength
    m.diffuse_color = (*color, 1)
    return m
LED = bpy.data.materials['Lichterkette_LED']
WIRE = material('Lichterkette_Kabel_Transparent', (.78, .8, .8), .35)

wire, leds = bmesh.new(), bmesh.new()
bulbs = 0
def prism(a, b, r=.0014):
    d = b - a
    if d.length < 1e-6: return
    d.normalize(); u = d.orthogonal().normalized(); v = d.cross(u)
    ring = [u, -.5 * u + .866 * v, -.5 * u - .866 * v]
    va = [wire.verts.new(a + r * x) for x in ring]; vb = [wire.verts.new(b + r * x) for x in ring]
    for i in range(3): wire.faces.new((va[i], va[(i + 1) % 3], vb[(i + 1) % 3], vb[i]))
def bulb(p):
    global bulbs
    bmesh.ops.create_icosphere(leds, subdivisions=1, radius=.013, matrix=Matrix.Translation(p)); bulbs += 1
def sag(a, b, drop, steps=6):
    return [a.lerp(b, i / steps) - Vector((0, 0, drop * 4 * (i / steps) * (1 - i / steps))) for i in range(steps + 1)]
def run(path, drops, out=Vector((0, 0, 0)), lengths=(.12, .34), every=.15):
    """Main line along `path`; with `drops`, an icicle hangs every `every` metres, pushed `out` from the surface."""
    walked, nxt = 0., every / 2
    for a, b in zip(path, path[1:]):
        prism(a, b)
        seg = (b - a).length
        while seg > 1e-9 and nxt <= walked + seg:
            p = a + (b - a) * ((nxt - walked) / seg)
            if drops:
                length = rnd.uniform(*lengths); n = max(2, round(length / .065)); q = p
                for i in range(1, n + 1):
                    r = p + out * (i / n) + Vector((rnd.uniform(-.008, .008), rnd.uniform(-.008, .008), -length * i / n))
                    prism(q, r); bulb(r); q = r
            else: bulb(p + Vector((0, 0, .004)))
            nxt += every
        walked += seg

IN = V * .02                                     # off the handrail, into the balcony
# 1. Draped over the trolley edge that faces the handrail.
edge_s = cart_s - .25
run([P(edge_s, cart_u + .3 - .1 * i, CART_Z + .015 + .012 * (i % 2)) for i in range(7)], True, -V * .02, (.08, .2))
# 2. Across to the right end of the handrail and along it, hanging on the inside.
start = P(edge_s, cart_u - .3, CART_Z + .02); rail_a = P(rail_s + .035, rail_u1 - .06, RAIL_Z - .01); rail_b = P(rail_s + .035, rail_u0 + .06, RAIL_Z - .01)
run(sag(start, rail_a, .05, 4), False, every=.09)
rail = []
for i in range(9):
    a = rail_a.lerp(rail_b, i / 9); b = rail_a.lerp(rail_b, (i + 1) / 9)
    rail += sag(a, b, .025, 3)[(1 if rail else 0):]
run(rail, True, IN)
# 3. From the handrail to the side wall, up that wall to the downpipe, once around the pipe.
wall_s = side_s + .03
corner = P(wall_s, rail_u0 - .02, RAIL_Z + .08); clamp_z = 1.72
at_pipe = P(wall_s, pipe_u + .09, clamp_z)
run(sag(rail_b, corner, .03, 3), False, every=.09)
run(sag(corner, at_pipe, .06, 8), True, V * .015)
import math
pipe_c = P(pipe_s, pipe_u, 0); r_pipe = (pipe_hi[0] - pipe_lo[0]) / 2 + .006
a0 = math.atan2(at_pipe.y - pipe_c.y, at_pipe.x - pipe_c.x)
ring = [Vector((pipe_c.x + r_pipe * math.cos(a0 + math.tau * i / 12), pipe_c.y + r_pipe * math.sin(a0 + math.tau * i / 12), clamp_z + .02 * i / 12)) for i in range(13)]
run([at_pipe] + ring, False, every=.07)
# 4. Along the grill wall: up to the picture, over its frame, down again and on to the cabinet.
W = .028                                         # distance from the wall (the picture frame is in between)
half = ((pic_hi[0] - pic_lo[0]) ** 2 + (pic_hi[1] - pic_lo[1]) ** 2) ** .5 / 2
cab_edge = cab_s - .41
wall = sag(ring[-1], P(-half - .02, W, PIC_Z + .02), .05, 5) + sag(P(-half - .02, W, PIC_Z + .02), P(half + .02, W + .01, PIC_Z + .025), .012, 5)[1:] \
    + sag(P(half + .02, W, PIC_Z + .025), P(cab_edge - .05, W, CAB_Z - .1), .1, 6)[1:]
run(wall, True, U * .012, (.14, .4))
# 5. Onto the cabinet: its top front edge, lying flat.
front_u = cab_u + .215
top = [P(cab_edge - .05, W, CAB_Z - .1), P(cab_edge + .02, front_u * .5, CAB_Z + .012)] + [P(cab_edge + .06 + .1 * i, front_u - .03 - .02 * (i % 2), CAB_Z + .012) for i in range(8)]
run(top, False, every=.08)

collection = bpy.data.collections.get('3Dash_Weihnachten_v112'); assert collection, 'Christmas collection missing'
def make(name, bm, mat, smooth):
    me = bpy.data.meshes.new(name + '_mesh'); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); collection.objects.link(o); return o
light = make(NAME, leds, LED, True); cable = make(NAME + '_Kabel', wire, WIRE, False)
new = [light, cable]
bpy.context.view_layer.update()
def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
def app(p): return dict(x=-p[0], y=p[2], z=-p[1])
emitters = [P(rail_s + .3, (rail_u0 + rail_u1) / 2, RAIL_Z - .1), P(.1, .35, PIC_Z)]
light['ha_domain'] = 'light'; light['ha_id'] = str(uuid.uuid5(uuid.NAMESPACE_URL, '3dash:' + NAME)); light['ha_entity_id'] = ''
light['ha_label'] = LABEL; light['ha_room'] = ROOM; light['ha_light_kind'] = 'point'; light['ha_light_type'] = 'toggle'
light['ha_light_lumens'] = 80.; light['ha_light_range'] = 2.5
lo, hi = world_bounds([light])
spec = dict(name=NAME, id=light['ha_id'], label=LABEL, room=ROOM, lightType='toggle', bulbs=bulbs,
            position=app([(lo[i] + hi[i]) / 2 for i in range(3)]), size=dict(width=hi[0] - lo[0], height=hi[2] - lo[2], depth=hi[1] - lo[1]),
            emitters=[dict(kind='point', position=app(e), direction=dict(x=0, y=1, z=0), lumens=40, range=2.5, angle=140, radius=.04) for e in emitters])
(root / '.qa' / 'balcony-v114.json').write_text(json.dumps(dict(
    lights=[spec], new=[dict(name=o.name, triangles=tris(o), lo=world_bounds([o])[0], hi=world_bounds([o])[1]) for o in new]), indent=1), encoding='utf-8')

if preview:
    for name, eye, target, lens in (('wall', tuple(P(.9, 1.9, 1.7)), tuple(P(.1, 0, 1.4)), 18), ('rail', tuple(P(1.0, .9, 1.9)), tuple(P(-.9, 1.5, .9)), 18),
                                    ('top', tuple(P(0, 1.2, 6)), tuple(P(.01, 1.2, 0)), 24)):
        cam = bpy.data.objects.new('qa_cam', bpy.data.cameras.new('qa_cam')); scene.collection.objects.link(cam)
        cam.location = eye; cam.data.lens = lens; cam.data.clip_start = 3.4 if name == 'top' else .05
        cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
        scene.camera = cam
        scene.render.engine = 'BLENDER_WORKBENCH'; scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'MATERIAL'
        scene.render.resolution_x, scene.render.resolution_y = 1000, 750
        scene.render.filepath = str(root / '.qa' / f'balcony-v114-{name}.png'); bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)
else:
    tmp = bpy.data.scenes.new('balcony_v114_part')
    for o in new: tmp.collection.objects.link(o.copy())
    win = bpy.context.window; prev = win.scene; win.scene = tmp
    bpy.ops.export_scene.gltf(filepath=str(root / '.qa' / 'balcony-v114-part.glb'), use_active_scene=True, export_yup=True, export_apply=True,
                              export_normals=True, export_texcoords=True, export_extras=True, export_materials='EXPORT',
                              export_animations=False, export_cameras=False, export_lights=False)
    win.scene = prev
    for o in list(tmp.collection.objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.scenes.remove(tmp)
    bpy.ops.wm.save_as_mainfile(filepath=str(root.parent / 'blender' / 'Wohnung_v114_3Dash_Balkonkette.blend'), copy=False)
