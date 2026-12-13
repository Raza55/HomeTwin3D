"""v113 living room: the bean bag moves to the open floor in front of the couch table, and the bulbs
of the three string lights grow so that their glow is visible from the board camera. The LED material
gets a dark base, so a string that is off stays unobtrusive and one that is on stands out.
Run headless via tools/blender_run.py on Wohnung_v112_3Dash_Weihnachten.blend (docs/MODEL_PIPELINE.md);
`preview` only renders. Writes .qa/lights-v113.json for tools/lights-v113.mjs."""
import bpy, bmesh, json, sys
from pathlib import Path
from mathutils import Matrix, Vector
root = Path(__file__).resolve().parent.parent
assert Path(bpy.data.filepath).name == 'Wohnung_v112_3Dash_Weihnachten.blend', 'Open the v112 source first.'
preview = 'preview' in sys.argv[1:]
scene = bpy.context.scene; obj = bpy.data.objects
BAG_D = (-2.87, -.585, 0)
SCALE = 2.2
LED = (.16, .15, .13)
STRINGS = ['WZ_Twinkly_Weihnachtsbaum', 'WZ_Twinkly_Pflanzen', 'WZ_Twinkly_Orchideen']

def world_bounds(objects):
    pts = [o.matrix_world @ Vector(c) for o in objects for c in o.bound_box]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]

# 1. Bean bag.
bag = [o for o in obj if o.name.startswith('Sitzsack_') and o.type == 'MESH']
assert bag, 'bean bag not found'
bag_lo, bag_hi = world_bounds(bag)
for o in bag: o.matrix_world = Matrix.Translation(BAG_D) @ o.matrix_world
bpy.context.view_layer.update()
new_lo, new_hi = world_bounds(bag)
# Anything standing in the new place (floor slabs and room sized objects excluded)?
overlaps = []
for o in obj:
    if o.type != 'MESH' or o in bag: continue
    lo, hi = world_bounds([o])
    if hi[0] - lo[0] > 2.5 or hi[1] - lo[1] > 2.5 or hi[2] < .03 or lo[2] > new_hi[2]: continue
    if all(lo[i] < new_hi[i] - .03 and hi[i] > new_lo[i] + .03 for i in range(2)): overlaps.append(o.name)

# 2. Bulbs: every icosphere grows about its own centre.
lights = []
for name in STRINGS:
    o = obj[name]; bm = bmesh.new(); bm.from_mesh(o.data)
    seen = set(); bulbs = 0
    for v in bm.verts:
        if v in seen: continue
        island = [v]; seen.add(v); stack = [v]
        while stack:
            u = stack.pop()
            for e in u.link_edges:
                w = e.other_vert(u)
                if w not in seen: seen.add(w); island.append(w); stack.append(w)
        c = sum((w.co for w in island), Vector()) / len(island)
        for w in island: w.co = c + (w.co - c) * SCALE
        bulbs += 1
    bm.to_mesh(o.data); bm.free(); o.data.update()
    lights.append(dict(name=name, id=o['ha_id'], bulbs=bulbs))
led = bpy.data.materials['Lichterkette_LED']
led.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*LED, 1); led.diffuse_color = (*LED, 1)

(root / '.qa' / 'lights-v113.json').write_text(json.dumps(dict(
    groups=[dict(prefix='Sitzsack_', lo=bag_lo, hi=bag_hi, delta=BAG_D)], new_lo=new_lo, new_hi=new_hi, overlaps=overlaps,
    scale=SCALE, led=LED, lights=lights), indent=1), encoding='utf-8')

if preview:
    for name, eye, target in (('bag', (8.0, -5.0, 5.5), (8.0, -5.2, 0)), ('tree', (8.4, -4.9, 1.5), (10.4, -5.4, 1.0))):
        cam = bpy.data.objects.new('qa_cam', bpy.data.cameras.new('qa_cam')); scene.collection.objects.link(cam)
        cam.location = eye; cam.data.lens = 24; cam.data.clip_start = .05
        cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
        scene.camera = cam
        scene.render.engine = 'BLENDER_WORKBENCH'; scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'MATERIAL'
        scene.render.resolution_x, scene.render.resolution_y = 1000, 750
        scene.render.filepath = str(root / '.qa' / f'lights-v113-{name}.png'); bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)
else:
    bpy.ops.wm.save_as_mainfile(filepath=str(root.parent / 'blender' / 'Wohnung_v113_3Dash_Lichterketten.blend'), copy=False)
