"""Build the walkable El Pisal surface from the supplied package, preserving the composition."""
import io
import json
from pathlib import Path
import struct
from zipfile import ZipFile

import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[1]
with ZipFile(root / "el-pisal-fragment-package.zip") as package:
    artwork = package.read("el-pisal-textures/el-pisal-basecolor.png")

# Twelve hand-set 5 cm tesserae per 60 cm repeat. All rows share boundaries.
# The artwork uses its own, non-repeating UV set. These linear maps describe
# ceramic glaze, the bevel at each edge and the shallow, opaque grout bed.
count = 12
resolution = 768
y, x = (np.indices((resolution, resolution)) + 0.5) * (count / resolution)
tau = 2 * np.pi / count
y = y + .035 * np.sin(tau * x * 2) + .012 * np.sin(tau * (x * 5 + y))
row = np.floor(y)
x = x + .38 * (row % 2) + .08 * np.sin(tau * row * 5) + .024 * np.sin(tau * y * 3)
column = np.floor(x)
edge = np.minimum(abs((x + .5) % 1 - .5), abs((y + .5) % 1 - .5))
bevel = np.clip((edge - .013) / .041, 0., 1.)
bevel = bevel ** 2 * (3 - 2 * bevel)
rng = np.random.default_rng(1941)
glaze = rng.uniform(0, 1, (count, count))[row.astype(int) % count, column.astype(int) % count]
grain = rng.normal(0, .009, x.shape)
h = bevel * (.69 + .08 * glaze)
du = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .78
dv = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .78
normal = np.stack((-du, dv, np.ones_like(h)), axis=-1)
normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
ao = .81 + .19 * bevel
rough = (.85 + grain) * (1 - bevel) + (.32 + .17 * glaze + grain) * bevel
orm = np.stack((ao, rough, np.zeros_like(rough)), axis=-1)

def png(values):
    stream = io.BytesIO()
    Image.fromarray(np.rint(255 * np.clip(values, 0, 1)).astype('uint8')).save(stream, format='PNG', optimize=True)
    return stream.getvalue()

doc = dict(asset=dict(version="2.0", generator="Museo Virtual Byron Gálvez · El Pisal"), scene=0,
           scenes=[dict(nodes=[0])], nodes=[dict(mesh=0, name="El Pisal")], bufferViews=[], accessors=[])
binary = bytearray()

def view(data):
    binary.extend(bytes(-len(binary) % 4))
    doc["bufferViews"].append(dict(buffer=0, byteOffset=len(binary), byteLength=len(data)))
    binary.extend(data)
    return len(doc["bufferViews"]) - 1

def attr(values, size, bounds=False):
    array = np.array(values, dtype='<f4').reshape(-1, size)
    info = dict(bufferView=view(array.tobytes()), componentType=5126, count=len(array), type=f"VEC{size}")
    if bounds:
        info.update(min=array.min(0).tolist(), max=array.max(0).tolist())
    doc["accessors"].append(info)
    return len(doc["accessors"]) - 1

def faces(quads, material):
    positions, normals, uv = [], [], []
    for corners, normal in quads:
        for i in (0, 1, 2, 0, 2, 3):
            positions.append(corners[i])
            normals.append(normal)
            uv.append([(0, 0), (1, 0), (1, 1), (0, 1)][i])
    attributes = dict(POSITION=attr(positions, 3, True), NORMAL=attr(normals, 3))
    if material == 0:
        attributes["TEXCOORD_0"] = attributes["TEXCOORD_1"] = attr(uv, 2)
    return dict(attributes=attributes, material=material)

# Ten plan-model units along the original image's horizontal axis.
half_z = 5 * 811 / 1940
rim = [(-5, .008, half_z), (5, .008, half_z), (5, .008, -half_z), (-5, .008, -half_z)]
base = [(px, -.03, pz) for px, _, pz in rim]
sides = []
for i, normal_side in enumerate([(0, 0, 1), (1, 0, 0), (0, 0, -1), (-1, 0, 0)]):
    j = (i + 1) % 4
    sides.append(([base[i], base[j], rim[j], rim[i]], normal_side))
sides.append((base[::-1], (0, -1, 0)))
doc["meshes"] = [dict(primitives=[faces([(rim, (0, 1, 0))], 0), faces(sides, 1)])]
doc["samplers"] = [dict(wrapS=wrap, wrapT=wrap, minFilter=9987, magFilter=9729) for wrap in (33071, 10497)]
doc["images"] = [dict(bufferView=view(data), mimeType="image/png") for data in (artwork, png(normal * .5 + .5), png(orm))]
doc["textures"] = [dict(source=i, sampler=int(i > 0)) for i in range(3)]
doc["materials"] = [
    dict(name="Teselas esmaltadas", pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0,
         roughnessFactor=1, metallicRoughnessTexture=dict(index=2, texCoord=1)),
         normalTexture=dict(index=1, texCoord=1), occlusionTexture=dict(index=2, texCoord=1), extras=dict(repeatMetres=.6)),
    dict(name="Lecho de mortero", pbrMetallicRoughness=dict(baseColorFactor=[.25, .22, .17, 1], metallicFactor=0, roughnessFactor=.9))
]
doc['buffers'] = [dict(byteLength=len(binary))]
description = json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode()
description += b' ' * (-len(description) % 4)
binary.extend(bytes(-len(binary) % 4))
out = root / 'public/museum/world/el-pisal-fragment.glb'
with out.open('wb') as stream:
    stream.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(description) + len(binary), len(description), 0x4E4F534A))
    stream.write(description)
    stream.write(struct.pack('<II', len(binary), 0x004E4942))
    stream.write(binary)
