"""Build the museum in metres and bake its architectural lighting with Cycles.

From the repository root: blender -b -noaudio -t 6 --python-exit-code 1 --python authoring/architecture.py
Raw assets go to BYRON_STAGE or /tmp/byron-world-bake. Run finish.py to generate delivery assets.
"""

from pathlib import Path
import math, random, os, sys, json
from collections import defaultdict
import bpy
from mathutils import Vector

OUT = Path(os.environ.get("BYRON_STAGE", "/tmp/byron-world-bake"))
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(2204)
TAU = math.tau
R = 8
GATE = math.radians(15)
N = 80
H = 5.8
MATERIALS = {}


def material(name, rgb, rough=0.8, metal=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    MATERIALS[name] = m
    return m


material("Pietra", (0.55, 0.435, 0.30), 0.66)
material("Pavimento", (0.56, 0.47, 0.35), 0.24)
material("PavimentoSala", (0.48, 0.40, 0.305), 0.24)
material("CieloSala", (0.51, 0.43, 0.33), 0.79)
material("Soffitto", (0.63, 0.52, 0.39), 0.76)
material("Gesso", (0.53, 0.43, 0.32), 0.83)
material("Bronzo", (0.14, 0.092, 0.045), 0.36, 0.65)
material("Ferro", (0.056, 0.050, 0.043), 0.45, 0.65)
material("Ottone", (0.46, 0.31, 0.14), 0.32, 0.72)
material("Legno", (0.215, 0.102, 0.049), 0.5)
material("Intonaco", (0.46, 0.37, 0.25), 0.78)
material("Corteccia", (0.16, 0.115, 0.066), 0.87)
material("Terra", (0.10, 0.082, 0.040), 0.94)
lamp = material("Lente", (0.95, 0.67, 0.36), 0.32)
lamp_shader = lamp.node_tree.nodes.get("Principled BSDF")
lamp_shader.inputs["Emission Color"].default_value = (1, 0.78, 0.49, 1)
lamp_shader.inputs["Emission Strength"].default_value = 2.8
for j, col in enumerate(
    [
        (0.095, 0.14, 0.037),
        (0.16, 0.22, 0.052),
        (0.20, 0.255, 0.066),
        (0.27, 0.309, 0.092),
        (0.14, 0.186, 0.05),
    ]
):
    material("Foglia" + str(j), col, 0.77)


def blender_coords(v):
    return (v[0], -v[2], v[1])


def xyz(r, t, h):
    return (r * math.sin(t), h, r * math.cos(t))


def ring(r, h, theta):
    return xyz(r, theta, h)


def rectUV(u0, v0, u1, v1):
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


class Geometry:
    def __init__(self):
        self.v = []
        self.faces = []
        self.uv = []
        self.atlas = []
        self.mats = []

    def face(self, pts, mat, uv=None, atlas=None, toward=None):
        pts = list(pts)
        if uv is None:
            uv = rectUV(0, 0, 1, 1)[: len(pts)]
        if atlas is None:
            atlas = uv
        if toward is not None:
            normal = (Vector(pts[1]) - Vector(pts[0])).cross(Vector(pts[2]) - Vector(pts[0]))
            if normal.dot(Vector(toward)) < 0:
                pts.reverse()
                uv = list(reversed(uv))
                atlas = list(reversed(atlas))
        n = len(self.v)
        self.v.extend([blender_coords(p) for p in pts])
        self.faces.append(tuple(range(n, n + len(pts))))
        self.uv.extend(uv)
        self.atlas.extend(atlas)
        self.mats.append(mat)

    def object(self, name, lightmap=False):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.v, [], self.faces)
        mesh.update()
        ob = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(ob)
        mats = list(dict.fromkeys(self.mats))
        for mat in mats:
            mesh.materials.append(MATERIALS[mat])
        mesh.polygons.foreach_set("material_index", [mats.index(m) for m in self.mats])
        base = mesh.uv_layers.new(name="UV_Material")
        base.uv.foreach_set("vector", [q for pair in self.uv for q in pair])
        if lightmap:
            uv = mesh.uv_layers.new(name="UV_Lightmap")
            uv.uv.foreach_set("vector", [q for pair in self.atlas for q in pair])
            ob["lightmap"] = "rotunda"
        return ob


shell = Geometry()
decor = Geometry()
botanical = Geometry()


def box(g, center, dims, m, angle=0):
    # Local x points along a wall tangent; rotate about world Y.
    cx, cy, cz = center
    sx, sy, sz = [s * 0.5 for s in dims]
    local = [
        (-sx, -sy, -sz),
        (sx, -sy, -sz),
        (sx, sy, -sz),
        (-sx, sy, -sz),
        (-sx, -sy, sz),
        (sx, -sy, sz),
        (sx, sy, sz),
        (-sx, sy, sz),
    ]
    c, s = math.cos(angle), math.sin(angle)
    pts = [(cx + x * c + z * s, cy + y, cz - x * s + z * c) for x, y, z in local]
    for face in [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 4, 7, 3),
        (1, 2, 6, 5),
        (3, 7, 6, 2),
        (0, 1, 5, 4),
    ]:
        g.face([pts[i] for i in face], m)


def tube(g, a, b, r1, r2, m, sides=8, cap=False):
    a, b = Vector(a), Vector(b)
    ax = (b - a).normalized()
    basis = ax.cross(Vector((0, 1, 0)) if abs(ax.y) < 0.95 else Vector((1, 0, 0))).normalized()
    ortho = ax.cross(basis)
    circ = [
        basis * math.cos(i * TAU / sides) + ortho * math.sin(i * TAU / sides) for i in range(sides)
    ]
    low = [a + q * r1 for q in circ]
    hi = [b + q * r2 for q in circ]
    for i in range(sides):
        j = (i + 1) % sides
        g.face([low[i], low[j], hi[j], hi[i]], m)
    if cap:
        for i in range(1, sides - 1):
            g.face([hi[0], hi[i], hi[i + 1]], m)
            g.face([low[0], low[i + 1], low[i]], m)


def annulus(g, cx, cz, profile, m, a0=0, a1=TAU, n=72):
    # Revolve an annular cross section. Profile runs in (radius,height).
    for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
        for j in range(n):
            t0 = a0 + (a1 - a0) * j / n
            t1 = a0 + (a1 - a0) * (j + 1) / n
            points = [
                (cx + r * math.sin(t), y, cz + r * math.cos(t))
                for r, y, t in [(r0, y0, t0), (r0, y0, t1), (r1, y1, t1), (r1, y1, t0)]
            ]
            g.face(
                points,
                m,
                toward=(
                    math.sin((t0 + t1) * 0.5) * (y1 - y0),
                    r0 - r1,
                    math.cos((t0 + t1) * 0.5) * (y1 - y0),
                ),
            )


def plane(pts, mat, region, scale, normal):
    shell.face(pts, mat, rectUV(0, 0, *scale), rectUV(*region), normal)


def planarUV(pts, cx, cy, w):
    return [(cx + x * w, cy + z * w) for x, _, z in pts]


# The continuous atlas regions are authored in Blender UV (bottom-left).
# Floors and ceiling use planar projections; the perimeter wall unrolls.
end = math.pi - GATE
angles = [-math.pi + TAU * i / N for i in range(N + 1)] + [-end, -GATE, GATE, end]
angles = sorted(set(angles))
for a, b in zip(angles, angles[1:]):
    pts = [(0, 0, 0), xyz(R, a, 0), xyz(R, b, 0)]
    pts = [(x, y, max(z, -R * math.cos(GATE))) for x, y, z in pts]
    shell.face(
        pts,
        "Pavimento",
        planarUV(pts, 0, 0, 1 / 2.4),
        planarUV(pts, 0.255, 0.257, 0.0297),
        (0, 1, 0),
    )
    pts = [xyz(3.95, a, H), xyz(R, a, H), xyz(R, b, H), xyz(3.95, b, H)]
    shell.face(
        pts,
        "Soffitto",
        planarUV(pts, 0, 0, 1 / 2.8),
        planarUV(pts, 0.22, 0.71, 0.02465),
        (0, -1, 0),
    )
    if a < -end - 0.0001 or b > end + 0.0001 or -GATE < (a + b) / 2 < GATE:
        continue
    u0 = (a + end) / (2 * end)
    u1 = (b + end) / (2 * end)
    pts = [xyz(R, a, 0), xyz(R, b, 0), xyz(R, b, H), xyz(R, a, H)]
    shell.face(
        pts,
        "Pietra",
        rectUV((a + end) * R / 2.4, 0, (b + end) * R / 2.4, H / 2.4),
        rectUV(0.013 + u0 * 0.974, 0.923, 0.013 + u1 * 0.974, 0.991),
        (-math.sin((a + b) / 2), 0, -math.cos((a + b) / 2)),
    )
edge = R * math.cos(GATE)
jamb = R * math.sin(GATE)
endz = -19.0
half = 4.75
gh = 3.95
# Gallery starts at the chord of the opening. The north face is the principal exhibit.
plane(
    [(-half, 0, endz), (half, 0, endz), (half, 0, -edge), (-half, 0, -edge)],
    "PavimentoSala",
    (0.515, 0.015, 0.815, 0.36),
    (9.5 / 2.4, (19 - edge) / 2.4),
    (0, 1, 0),
)
plane(
    [(-half, gh, endz), (half, gh, endz), (half, gh, -edge), (-half, gh, -edge)],
    "CieloSala",
    (0.515, 0.375, 0.815, 0.62),
    (9.5 / 2.8, (19 - edge) / 2.8),
    (0, -1, 0),
)
for index, x in enumerate([-half, half]):
    y = 0.635 + index * 0.087
    spans = [(endz, -edge, 0, gh)] if x < 0 else [
        (endz, -13.3, 0, gh), (-10.3, -edge, 0, gh), (-13.3, -10.3, 3.35, gh)
    ]
    for za, zb, low, high in spans:
        u = lambda z: 0.508 + (z - endz) / (-edge - endz) * 0.344
        plane(
            [(x, low, za), (x, low, zb), (x, high, zb), (x, high, za)],
            "Gesso", (u(za), y + low / gh * .074, u(zb), y + high / gh * .074),
            ((zb - za) / 2.4, (high - low) / 2.4), (-x, 0, 0),
        )

plane(
    [(-half, 0, endz), (half, 0, endz), (half, gh, endz), (-half, gh, endz)],
    "Gesso",
    (0.509, 0.815, 0.80, 0.906),
    (9.5 / 2.4, gh / 2.4),
    (0, 0, 1),
)
for index, (x0, x1) in enumerate([(-half, -jamb), (jamb, half)]):
    y = 0.02 + index * 0.15
    plane(
        [(x0, 0, -edge), (x1, 0, -edge), (x1, gh, -edge), (x0, gh, -edge)],
        "Gesso",
        (0.836, y, 0.919, y + 0.117),
        ((x1 - x0) / 2.4, gh / 2.4),
        (0, 0, -1),
    )
plane(
    [(-jamb, 3.62, -edge), (jamb, 3.62, -edge), (jamb, H, -edge), (-jamb, H, -edge)],
    "Pietra",
    (0.833, 0.365, 0.969, 0.434),
    (jamb * 2 / 2.4, (H - 3.62) / 2.4),
    (0, 0, 1),
)
# Architectural bronze joints, travertine relief and stepped oculus reveal.
for yy, ht, depth, mat in [
    (0, 0.12, 0.045, "Bronzo"),
    (0.121, 0.045, 0.075, "Intonaco"),
    (3.66, 0.018, 0.012, "Bronzo"),
    (5.40, 0.075, 0.075, "Intonaco"),
    (5.48, 0.045, 0.12, "Bronzo"),
    (5.53, 0.27, 0.18, "Intonaco"),
]:
    for left, right in [(-end, -GATE), (GATE, end)]:
        annulus(decor, 0, 0, [(R - depth, yy + ht), (R - depth, yy), (R, yy)], mat, left, right)
for j in range(23):
    t = -end + (2 * end) * j / 22
    if abs(t) < GATE:
        continue
    box(decor, xyz(R - 0.018, t, 1.89), (0.013, 3.52, 0.027), "Bronzo", t)
    if j % 3 == 0:
        box(decor, xyz(R - 0.08, t, 2.79), (0.22, 5.57, 0.14), "Intonaco", t)
        box(decor, xyz(R - 0.151, t, 2.7), (0.018, 5.4, 0.016), "Bronzo", t)
for h in [1.1, 2.25]:
    for left, right in [(-end, -GATE), (GATE, end)]:
        annulus(decor, 0, 0, [(R - 0.007, h + 0.006), (R - 0.007, h - 0.006)], "Intonaco", left, right)
annulus(
    decor,
    0,
    0,
    [
        (3.90, H + 0.24),
        (3.90, H - 0.09),
        (3.93, H - 0.13),
        (4.09, H - 0.13),
        (4.12, H - 0.05),
        (4.15, H - 0.05),
        (4.15, H),
    ],
    "Intonaco",
)
annulus(decor, 0, 0, [(3.9, H + 0.24), (3.88, H + 0.24), (3.88, H + 0.195)], "Ottone")


# Gridded radial shallow dome; sky is visible through real openings.
def dome(r):
    return H + 0.24 + 1.15 * (1 - (r / 3.9) ** 2)


for radius in [1.05, 2.07, 3.03, 3.88]:
    annulus(
        decor,
        0,
        0,
        [
            (radius - 0.026, dome(radius)),
            (radius - 0.026, dome(radius) - 0.06),
            (radius + 0.026, dome(radius) - 0.06),
            (radius + 0.026, dome(radius)),
        ],
        "Ferro",
        n=64,
    )
for j in range(18):
    t = j * TAU / 18
    for k in range(5):
        r0 = 3.9 * k / 5
        r1 = 3.9 * (k + 1) / 5
        tube(decor, xyz(r0, t, dome(r0)), xyz(r1, t, dome(r1)), 0.025, 0.027, "Ferro", 4)
for x in [-jamb, jamb]:
    box(decor, (x, 1.8, -edge + 0.05), (0.16, 3.6, 0.40), "Bronzo")
    box(decor, (x + (0.09 if x < 0 else -0.09), 1.8, -edge + 0.24), (0.019, 3.6, 0.025), "Ottone")
box(decor, (0, 3.62, -edge + 0.05), (2 * jamb + 0.15, 0.13, 0.4), "Bronzo")
# Gallery cornices and lighting tracks.
for x in [-half, half]:
    for start, stop in ([(-19, -edge)] if x < 0 else [(-19, -13.3), (-10.3, -edge)]):
        box(decor, (x, 0.08, (start + stop) / 2), (0.07, 0.16, stop - start), "Bronzo")
    box(decor, (x, 3.84, (-19 - edge) / 2), (0.14, 0.16, 19 - edge), "Intonaco")
for x in [-2.9, 2.9]:
    box(decor, (x, 3.76, -13.4), (0.045, 0.055, 10.15), "Ferro")
    for z in [-9.4, -11.6, -14.1, -16.7, -18]:
        tube(decor, (x, 3.75, z), (x, 3.60, z), 0.025, 0.025, "Ferro")
        lamp_end = (x + (0.16 if x > 0 else -0.16), 3.46, z)
        begin = (x, 3.59, z)
        tube(decor, begin, lamp_end, 0.075, 0.087, "Ferro", 12, True)
        lens = Vector(lamp_end) + (Vector(lamp_end) - Vector(begin)).normalized() * 0.002
        tube(decor, lamp_end, lens, 0.068, 0.068, "Lente", 12, True)
for z in [-9, -10.4, -11.8, -13.2, -14.6, -16, -17.4, -18.8]:
    box(decor, (0, gh - 0.014, z), (9.5, 0.025, 0.019), "Intonaco")
# Tree planter and hand-finished circular seating lip.
tx, tz = -1.55, -0.25
annulus(
    decor,
    tx,
    tz,
    [
        (1.43, 0.025),
        (1.47, 0.08),
        (1.47, 0.33),
        (1.49, 0.35),
        (1.49, 0.415),
        (1.46, 0.435),
        (1.24, 0.435),
        (1.22, 0.40),
        (1.22, 0.29),
    ],
    "Intonaco",
)
annulus(decor, tx, tz, [(1.474, 0.335), (1.474, 0.35)], "Bronzo")
tube(decor, (tx, 0.285, tz), (tx, 0.30, tz), 1.235, 1.235, "Terra", 52, True)


# Wall-side benches and gallery bench; broad wood surfaces have eased plank gaps.
def bench(cx, cz, angle, length):
    c, s = math.cos(angle), math.sin(angle)

    def local(x, y, z):
        return (cx + c * x + s * z, y, cz - s * x + c * z)

    for x in [-0.32 * length, 0.32 * length]:
        box(decor, local(x, 0.19, 0), (0.13, 0.37, 0.48), "Bronzo", angle)
    for i in range(5):
        box(decor, local(0, 0.40, (i - 2) * 0.125), (length, 0.085, 0.119), "Legno", angle)


bench(0, -14.5, math.pi * 0.5, 2.45)
bench(-5.38, 2.9, -1.04, 2.5)


# Build an olive canopy from tapered forked branches and lanceolate leaves.
def leaves(point, direction, count=5, plant=False):
    for _ in range(count):
        theta = rng.random() * TAU
        offset = Vector((rng.gauss(0, 0.052), rng.gauss(0, 0.061), rng.gauss(0, 0.052)))
        start = point + offset
        axis = Vector((math.sin(theta), rng.uniform(-0.25, 0.70), math.cos(theta))).normalized()
        length = rng.uniform(0.10, 0.21) if not plant else rng.uniform(0.085, 0.16)
        width = rng.uniform(0.018, 0.040)
        side = Vector((axis.z, rng.uniform(-0.30, 0.30), -axis.x)).normalized() * width
        mid = start + axis * length * 0.52
        tip = start + axis * length
        ridge = mid + Vector((0, 0.014, 0))
        mat = "Foglia" + str(rng.randrange(5))
        botanical.face([start, mid + side, ridge], mat)
        botanical.face([start, ridge, mid - side], mat)
        botanical.face([mid + side, tip, ridge], mat)
        botanical.face([ridge, tip, mid - side], mat)


def branch(start, vec, length, width, depth):
    axis = vec.normalized()
    mid = (
        start
        + axis * length * 0.47
        + Vector((rng.uniform(-0.055, 0.055), 0, rng.uniform(-0.055, 0.055)))
    )
    endp = start + axis * length
    tube(botanical, start, mid, width, width * 0.78, "Corteccia", 7)
    tube(botanical, mid, endp, width * 0.78, width * 0.59, "Corteccia", 6)
    if depth >= 3:
        for j in [0.32, 0.68, 0.98]:
            leaves(start + (endp - start) * j, axis, 6)
    if depth == 5:
        return
    n = 3 if depth in (0, 1, 3) else 2
    basis = axis.cross(Vector((1, 0, 0)) if abs(axis.y) > 0.8 else Vector((0, 1, 0))).normalized()
    other = axis.cross(basis)
    spin = rng.uniform(0, TAU)
    for i in range(n):
        t = spin + TAU * i / n + rng.uniform(-0.43, 0.43)
        child = (
            axis * 0.85
            + (basis * math.cos(t) + other * math.sin(t)) * rng.uniform(0.36, 0.79)
            + Vector((0, 0.10 if depth < 3 else -0.08, 0))
        )
        branch(
            mid.lerp(endp, rng.uniform(0.55, 1)),
            child,
            length * rng.uniform(0.62, 0.82),
            width * 0.53,
            depth + 1,
        )


rootbase = Vector((tx, 0.27, tz))
for axis, length, width in [
    ((0.25, 1, 0.04), 1.82, 0.135),
    ((-0.36, 1, 0.23), 1.57, 0.11),
    ((0.04, 1, -0.34), 1.63, 0.102),
]:
    branch(
        rootbase + Vector((rng.uniform(-0.14, 0.14), 0, rng.uniform(-0.14, 0.14))),
        Vector(axis),
        length,
        width,
        0,
    )
for i in range(210):
    a = rng.random() * TAU
    r = 1.19 * math.sqrt(rng.random())
    leaves(
        Vector((tx + math.cos(a) * r, 0.34 + rng.uniform(0, 0.085), tz + math.sin(a) * r)),
        Vector((0, 1, 0)),
        3,
        True,
    )

worldshell = shell.object("Edificio", True)
decor.object("Detalles")
botanical.object("Olivo")
# Diffuse receivers use authored static (direct+indirect) light with surface color excluded.
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 96
scene.world = bpy.data.worlds.new("Cielo")
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (0.67, 0.80, 1.0, 1)
bg.inputs[1].default_value = 1.25


def light(name, kind, location, aim, energy, color, size, spread=None):
    data = bpy.data.lights.new(name, kind)
    data.energy = energy
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = blender_coords(location)
    obj.rotation_euler = (
        (Vector(blender_coords(aim)) - obj.location).to_track_quat("-Z", "Y").to_euler()
    )
    if kind == "SUN":
        data.angle = size
    if kind == "AREA":
        data.shape = "DISK"
        data.size = size
    if kind == "SPOT":
        data.spot_size = spread
        data.spot_blend = 0.73
        data.shadow_soft_size = size


light("Sol", "SUN", (-5, 12, 5), (1, 0, -3), 3.1, (1, 0.83, 0.61), 0.024)
for j in range(10):
    t = -end + (j + 0.35) * 2 * end / 10
    light(
        "Luz de muro",
        "SPOT",
        xyz(5.92, t, 5.50),
        xyz(7.98, t, 1.9),
        120,
        (1, 0.80, 0.57),
        0.15,
        1.22,
    )
for x in [-1, 1]:
    for z in [-9.8, -12.3, -15.1, -17.6]:
        light(
            "Bañador",
            "SPOT",
            (x * 2.88, 3.53, z),
            (x * 4.74, 1.80, z - 0.3),
            120,
            (1, 0.82, 0.64),
            0.085,
            1.32,
        )
light("Pieza principal", "AREA", (0, 3.62, -16.7), (0, 1.8, -19), 190, (1, 0.84, 0.64), 2.2)
light("Rebote sala", "AREA", (0, 3.77, -12.50), (0, 0, -12.50), 100, (1, 0.82, 0.6), 4)
# The same atlas image is selected in every receiver material before a single Cycles bake.
image = bpy.data.images.new("Atlas", width=1024, height=1024, float_buffer=True, alpha=False)
for m in worldshell.data.materials:
    node = m.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    node.select = True
    m.node_tree.nodes.active = node
bpy.ops.object.select_all(action="DESELECT")
worldshell.select_set(True)
bpy.context.view_layer.objects.active = worldshell
scene.render.bake.margin = 5
scene.render.bake.use_pass_color = False
scene.render.bake.use_pass_direct = True
scene.render.bake.use_pass_indirect = True
bpy.ops.object.bake(
    type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, uv_layer="UV_Lightmap", margin=5
)
scene.render.image_settings.file_format = "OPEN_EXR"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.color_depth = "16"
scene.render.image_settings.exr_codec = "ZIP"
image.save_render(str(OUT / "court.exr"), scene=scene)
# Keep the primary UV set first and active during export. Attach atlas by stable mesh extras at runtime.
worldshell.data.uv_layers.active_index = 0
for m in worldshell.data.materials:
    for node in list(m.node_tree.nodes):
        if node.type == "TEX_IMAGE":
            m.node_tree.nodes.remove(node)
bpy.ops.object.select_all(action="DESELECT")
for ob in scene.objects:
    if ob.type == "MESH":
        ob.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=str(OUT / "court.glb"),
    use_selection=True,
    export_extras=True,
    export_texcoords=True,
    export_cameras=False,
    export_lights=False,
)
# Local HDR reflection probes remember the real aperture, the pale shell and the
# interior. Reflection capture excludes runtime artwork (unframed color previews).
camera_data = bpy.data.cameras.new("Reflection probe")
camera_data.type = "PANO"
camera_data.panorama_type = "EQUIRECTANGULAR"
cam = bpy.data.objects.new("Reflection probe", camera_data)
bpy.context.collection.objects.link(cam)
scene.camera = cam
cam.rotation_euler = Vector((0, 1, 0)).to_track_quat("-Z", "Y").to_euler()
scene.render.resolution_x = 256
scene.render.resolution_y = 128
scene.render.resolution_percentage = 100
scene.cycles.samples = 32
scene.cycles.use_denoising = True
for name, at in [("atrium-probe", (0, 1.1, 1.5)), ("gallery-probe", (0, 1.2, -13))]:
    cam.location = blender_coords(at)
    scene.render.filepath = str(OUT / (name + ".exr"))
    bpy.ops.render.render(write_still=True)
print("Finished museum architecture and light bake.", flush=True)
os._exit(0)
