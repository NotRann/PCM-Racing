"""Quick look at a mesh with Blender's Cycles (bpy). usage: preview.py model.npz out.png [azimuth elevation distance]"""
import sys, bpy, numpy as np
from kit import PARTS
from math import radians, sin, cos
from mathutils import Vector
src, out = sys.argv[1:3]
az, el, dist = [float(a) for a in (sys.argv[3:6] or (35, 14, 7.5))]
EYE = [float(a) for a in sys.argv[7].split(',')] if len(sys.argv) > 7 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
d = np.load(src)
C = dict(paint=(.42, .02, .02, .35, .3), glass=(.02, .025, .03, .04, 0), trim=(.02, .02, .021, .6, 0), head=(.9, .9, .85, .2, 0), tail=(.45, .01, .01, .15, 0), rim=(.55, .56, .58, .25, .9), plate=(.7, .7, .68, .5, 0), tint=(.6, .6, .6, .5, 0), gap=(.006, .006, .006, .9, 0), chrome=(.75, .76, .78, .08, 1), lens=(.8, .85, .9, .02, 0), rubber=(.015, .015, .016, .8, 0), cabin=(.03, .03, .032, .7, 0), fabric=(.05, .05, .055, .9, 0), roofliner=(.4, .38, .35, .9, 0), display=(.02, .1, .2, .2, 0), mirror=(.8, .8, .8, .02, 1), metal=(.3, .3, .32, .4, .9), signal=(.9, .35, .02, .3, 0), lower=(.4, .4, .4, .5, 0))
v, n, f, p, ao = d['v'], d['n'], d['f'], d['part'], d['ao']
me = bpy.data.meshes.new('m'); me.from_pydata([(a, -c, b) for a, b, c in v], [], f.tolist()); 
fp = p[f[:, 0]]
used = np.unique(fp)
for u in used:
    m = bpy.data.materials.new(PARTS[u]); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; r, g, bl, ro, mt = C[PARTS[u]]
    b.inputs['Base Color'].default_value = (r, g, bl, 1); b.inputs['Roughness'].default_value = ro; b.inputs['Metallic'].default_value = mt
    if PARTS[u] == 'paint': b.inputs['Coat Weight'].default_value = 1; b.inputs['Coat Roughness'].default_value = .03
    if PARTS[u] == 'lens': b.inputs['Alpha'].default_value = .15
    if PARTS[u] == 'glass' and len(sys.argv) > 6: b.inputs['Alpha'].default_value = .3
    me.materials.append(m)
lut = {u: i for i, u in enumerate(used)}
me.polygons.foreach_set('material_index', [lut[u] for u in fp]); me.polygons.foreach_set('use_smooth', [True] * len(f))
me.normals_split_custom_set_from_vertices([(a, -c, b) for a, b, c in n])
o = bpy.data.objects.new('o', me); bpy.context.scene.collection.objects.link(o)
bpy.ops.mesh.primitive_plane_add(size=60); g = bpy.context.object; gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.12, .12, .12, 1); g.data.materials.append(gm)
w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']
t = w.node_tree.nodes.new('ShaderNodeTexGradient'); tc = w.node_tree.nodes.new('ShaderNodeTexCoord'); mp = w.node_tree.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, radians(90), 0); r = w.node_tree.nodes.new('ShaderNodeValToRGB')
r.color_ramp.elements[0].color = (.75, .85, 1, 1); r.color_ramp.elements[1].color = (.05, .06, .08, 1); r.color_ramp.elements[1].position = .9
w.node_tree.links.new(tc.outputs['Generated'], mp.inputs['Vector']); w.node_tree.links.new(mp.outputs['Vector'], t.inputs['Vector']); w.node_tree.links.new(t.outputs[0], r.inputs[0]); w.node_tree.links.new(r.outputs[0], bg.inputs['Color'])
s = bpy.data.lights.new('s', 'SUN'); s.energy = 3; s.angle = .02; so = bpy.data.objects.new('s', s); so.rotation_euler = (radians(48), radians(10), radians(40)); bpy.context.scene.collection.objects.link(so)
cam = bpy.data.cameras.new('c'); cam.lens = 50; co = bpy.data.objects.new('c', cam); bpy.context.scene.collection.objects.link(co); bpy.context.scene.camera = co
tgt = Vector((0, 0, .8)); a, e = radians(az), radians(el)
co.location = tgt + Vector((sin(a) * cos(e), cos(a) * cos(e), sin(e))) * dist
co.rotation_euler = (tgt - co.location).to_track_quat('-Z', 'Y').to_euler()
if EYE:
    co.location = Vector((EYE[0], -EYE[2], EYE[1])); cam.lens = 20; cam.clip_start = .02
    co.rotation_euler = (Vector((EYE[3], -EYE[5], EYE[4])) - co.location).to_track_quat('-Z', 'Y').to_euler()
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.use_denoising = False; sc.render.resolution_x = 720; sc.render.resolution_y = 400; sc.render.filepath = out; sc.view_settings.view_transform = 'AgX'
bpy.ops.render.render(write_still=True)
