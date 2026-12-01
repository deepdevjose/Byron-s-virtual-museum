"""Create delivery assets from the raw Blender exports. Requires gltf-transform, toktx, OpenImageIO, NumPy, SciPy and Pillow."""

from pathlib import Path
import json, os, subprocess, tempfile, struct, shutil
from denoise import denoise_atlas
import numpy as np
from PIL import Image
from scipy import ndimage
import OpenImageIO as oiio

OUT = Path(__file__).resolve().parent.parent / "public" / "museum" / "world"
STAGE = Path(os.environ.get("BYRON_STAGE", "/tmp/byron-world-bake"))


def run(*args):
    subprocess.run(args, check=True)


def delivery_mesh(path, temp):
    run("gltf-transform", "meshopt", path, temp / "museum.glb", "--level", "medium")
    raw = (temp / "museum.glb").read_bytes()
    doc = json.loads(raw[20 : 20 + struct.unpack_from("<I", raw, 12)[0]])
    shell = next(m for m in doc["meshes"] if m["name"] == "Edificio")
    assert all("TEXCOORD_1" in p["attributes"] for p in shell["primitives"])
    (OUT / path.name).write_bytes(raw)


def delivery_atlas(path):
    # glTF flips Blender UV-v, and EXRLoader reverses scanlines. Deliver an
    # explicitly row-normalized EXR so that Three.js can bind it with flipY=false.
    src = oiio.ImageBuf(str(path)).get_pixels()
    rgb = denoise_atlas(src)
    rgb = np.ascontiguousarray(np.flip(ndimage.zoom(rgb, (0.625, 0.625, 1), order=1), axis=0))
    spec = oiio.ImageSpec(rgb.shape[1], rgb.shape[0], 3, oiio.HALF)
    spec.attribute("compression", "zip")
    out = oiio.ImageOutput.create(str(OUT / path.name))
    out.open(str(OUT / path.name), spec)
    out.write_image(rgb)
    out.close()


def verify_floor_uv(raw_path, delivery_path):
    """Compare known physical points in the four quadrants, including the sun patch.

    GLTFLoader maps TEXCOORD_1 to uv1 and receives flipped V from glTF export.
    EXRLoader reverses file scanline ordering. Together they require the row
    normalization in delivery_atlas() for a texture with flipY=false.
    """
    raw = oiio.ImageBuf(str(raw_path)).get_pixels()
    delivery = oiio.ImageBuf(str(delivery_path)).get_pixels()

    def patch_mean(img, u, v):
        y = int(v * img.shape[0])
        x = int(u * img.shape[1])
        return img[y - 2 : y + 3, x - 2 : x + 3].mean(axis=(0, 1))

    for x, z in [(-5, -3), (2, -4), (4, 5), (-3, 4), (-1.55, -0.25)]:
        u, v = 0.255 + x * 0.0297, 0.257 + z * 0.0297
        expected = patch_mean(raw, u, 1 - v)
        actual = patch_mean(delivery, u, v)
        if not np.allclose(expected, actual, atol=0.04, rtol=0.11):
            raise ValueError(
                f"Atlas differs at museum floor coordinates {(x, z)}: {actual} vs {expected}"
            )


def materials(temp):
    n = 768
    rng = np.random.default_rng(92)
    y, x = np.mgrid[:n, :n]

    def noise(sigma):
        a = ndimage.gaussian_filter(rng.normal(size=(n, n)), sigma, mode="wrap")
        return a / std(a)

    def std(a):
        return max(a.std(), 1e-6)

    fine = noise(0.48)
    stone = noise(11)
    strata = ndimage.gaussian_filter(rng.normal(size=(n, n)), (2, 37), mode="wrap")
    strata /= std(strata)
    pits = np.clip((fine - 1.65) * 2, 0, 2)
    travertine = 232 + 5.2 * stone + 4 * strata + 3.3 * fine - 6.5 * pits
    floor = 228 + 6.8 * noise(30) + 3.4 * noise(5) + 2 * fine
    veins = abs(np.sin(2 * np.pi * (x * 2 + y * 3) / n + noise(40) * 1.5 + noise(5) * 0.12))
    floor -= 13 * np.exp(-veins * 18)
    # Two by two 1.2 m stone slabs per 2.4 m material repeat. The stagger is
    # periodic across both axes so no hard edge is introduced by repeating.
    row = y // 384
    seamx = (x + (row % 2) * 192) % 384
    dist = np.minimum(np.minimum(seamx, 384 - seamx), np.minimum(y % 384, 384 - y % 384))
    floor -= 26 * np.exp(-(dist**2) / 1.8)
    for name, v in [("travertine", travertine), ("stone-floor", floor)]:
        rgb = np.uint8(np.clip(np.stack([v * 1.007, v, v * 0.988], axis=-1), 0, 255))
        src = temp / (name + ".png")
        Image.fromarray(rgb).save(src)
        Image.fromarray(rgb).resize((384, 384), Image.Resampling.LANCZOS).save(
            OUT / (name + ".webp"), quality=78
        )
        run(
            "toktx",
            "--t2",
            "--encode",
            "etc1s",
            "--qlevel",
            "166",
            "--genmipmap",
            "--assign_oetf",
            "srgb",
            OUT / (name + ".ktx2"),
            src,
        )


def artwork_derivatives():
    sources = {
        "veladoras": "Velitas - Byron.jpg",
        "mujeres": "Mujeres - Byron.jpg",
        "compositoras": "Compositoras - Byron.jpg",
        "amanecer": "Amanecer - Byron.jpeg",
        "maquillaje": "Maquillaje - Byron.jpg",
    }
    for work, filename in sources.items():
        img = Image.open(OUT.parents[2] / "src" / "assets" / "images" / filename).convert("RGB")
        img.thumbnail((720, 720), Image.Resampling.LANCZOS)
        img.save(OUT / (work + ".webp"), quality=85, method=6)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="byron-author-") as d:
        temp = Path(d)
        delivery_mesh(STAGE / "court.glb", temp)
        delivery_atlas(STAGE / "court.exr")
        materials(temp)
        artwork_derivatives()
        for probe in ["atrium-probe.exr", "gallery-probe.exr"]:
            shutil.copyfile(STAGE / probe, OUT / probe)
        verify_floor_uv(STAGE / "court.exr", OUT / "court.exr")
