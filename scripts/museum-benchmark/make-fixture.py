"""Run with Blender -b -P this-file to regenerate the miniature lab scene."""
import bpy
from pathlib import Path

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
root = Path(__file__).resolve().parents[2]
def box(name, size, position, color):
    bpy.ops.mesh.primitive_cube_add(size=1, location=position)
    mesh = bpy.context.object
    mesh.name = name
    mesh.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mat = bpy.data.materials.new(name + "-material")
    mat.diffuse_color = (*color, 1)
    mesh.data.materials.append(mat)

box("floor", (12, 16, .1), (0, 0, -.05), (.35, .29, .22))
box("wall", (12, .3, 4), (0, 5.7, 2), (.58, .5, .4))
box("artwork", (2.1, .15, 1.65), (0, 5.45, 1.8), (.42, .04, .024))
for side in (-1,1):
    for i in range(5):
        box(f"Pier-{side}-{i}", (.38,.5,4), (side*4.8, i*2.3-5, 2), (.55, .46, .37))
bpy.ops.export_scene.gltf(filepath=str(root / "museum/diagnostics/fixture.glb"), export_format='GLB')
