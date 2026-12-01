"""Offline HDR denoising with Intel Open Image Denoise's lightmap filter."""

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
    filt = create(device, b"RTLightmap")
    src = np.ascontiguousarray(pixels, dtype=np.float32)
    dst = np.empty_like(src)
    try:
        for name, array in [(b"color", src), (b"output", dst)]:
            image(filt, name, ptr(array.ctypes.data), 3, src.shape[1], src.shape[0], 0, 0, 0)
        ready(filt)
        run(filt)
        message = string()
        if error(device, c.byref(message)):
            raise RuntimeError(message.value)
        return dst
    finally:
        release_f(filt)
        release_d(device)
