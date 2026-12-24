"""Takes the cat sculpt (see CREDITS.md) apart into plain arrays, joined, centered and standing on the ground.
Run: blender -b --factory-startup --python tools/mommy_base.py"""
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT / "tmp/mommy/dl/a5d977.glb"))
cs, ts, at = [], [], 0
for o in bpy.context.scene.objects:
    if o.type != "MESH":
        continue
    me = o.data
    me.calc_loop_triangles()
    co = np.array([o.matrix_world @ v.co for v in me.vertices])
    tri = np.array([t.vertices for t in me.loop_triangles])
    print("PART", o.name, len(co), len(tri), co.min(0).round(3), co.max(0).round(3))
    cs.append(co), ts.append(tri + at)
    at += len(co)
co, tri = np.concatenate(cs), np.concatenate(ts)
key, inv = np.unique(np.round(co, 6), axis=0, return_inverse=True)  # points doubled along the picture's seams become one
inv = inv.reshape(-1)
tri = inv[tri]
tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 2] != tri[:, 0])]
print("JOINED", len(co), "to", len(key), "tris", len(tri), key.min(0), key.max(0))
(ROOT / "tmp/pets/mommy").mkdir(parents=True, exist_ok=True)
np.savez(ROOT / "tmp/pets/mommy/base_raw.npz", co=key, tri=tri)
