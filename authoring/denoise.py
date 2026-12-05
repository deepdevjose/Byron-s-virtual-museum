"""Offline HDR denoising with Intel Open Image Denoise."""

import ctypes as c
import numpy as np


def denoise_atlas(pixels):
    lib = c.CDLL("libOpenImageDenoise.so.2")
    ptr = c.c_void_p
    string = c.c_char_p
    size = c.c_size_t

    def bind(name, result, *args):
        fn = getattr(lib, name)
        fn.restype = result
        fn.argtypes = args
        return fn

    new = bind("oidnNewDevice", ptr, c.c_int)
    commit = bind("oidnCommitDevice", None, ptr)
    create = bind("oidnNewFilter", ptr, ptr, string)
    option = bind("oidnSetFilterBool", None, ptr, string, c.c_bool)
    image = bind(
        "oidnSetSharedFilterImage", None, ptr, string, ptr, c.c_int, size, size, size, size, size
    )
    ready = bind("oidnCommitFilter", None, ptr)
    run = bind("oidnExecuteFilter", None, ptr)
    error = bind("oidnGetDeviceError", c.c_int, ptr, c.POINTER(string))
    release_f = bind("oidnReleaseFilter", None, ptr)
    release_d = bind("oidnReleaseDevice", None, ptr)
    device = new(1)  # OIDN_DEVICE_TYPE_CPU
    commit(device)
    src = np.ascontiguousarray(pixels, dtype=np.float32)
    dst = np.empty_like(src)
    try:
        # Some Blender distributions bundle the RT network but omit RTLightmap weights.
        for model in (b"RTLightmap", b"RT"):
            filt = create(device, model)
            try:
                if model == b"RT":
                    option(filt, b"hdr", True)
                for name, array in [(b"color", src), (b"output", dst)]:
                    image(filt, name, ptr(array.ctypes.data), 3, src.shape[1], src.shape[0], 0, 0, 0)
                ready(filt)
                message = string()
                if error(device, c.byref(message)):
                    if model == b"RTLightmap" and b"unsupported" in (message.value or b""):
                        continue
                    raise RuntimeError(message.value)
                run(filt)
                if error(device, c.byref(message)):
                    raise RuntimeError(message.value)
                print("HDR atlas denoiser:", model.decode())
                return dst
            finally:
                release_f(filt)
    finally:
        release_d(device)
