"""Medidas acústicas descriptivas para el notebook de Byron."""
import numpy as np
from rio_comun import ritmo
import parselmouth as pm
from parselmouth.praat import call
from scipy.signal import detrend

SR = 16000
LO, HI = 65, 350


def cpp(x):
    """Prominencia cepstral en dB, estimación propia sin suavizado."""
    frames = np.lib.stride_tricks.sliding_window_view(x, 640)[::160]
    spec = np.abs(np.fft.rfft(detrend(frames, type='constant') * np.hanning(640), 2048))
    cep = np.fft.irfft(np.log(np.maximum(spec, 1e-10)))
    db = 20 * np.log10(np.maximum(np.abs(cep[:, 16:321]), 1e-12))
    baseline = db - detrend(db, axis=1)
    region = slice(int(np.ceil(SR / HI)) - 16, int(SR / LO) - 15)
    peak = db[:, region].argmax(axis=1) + region.start
    return (db - baseline)[np.arange(len(db)), peak]


def perfil(x):
    s = pm.Sound(x, sampling_frequency=SR)
    pitch = s.to_pitch(time_step=.01, pitch_floor=LO, pitch_ceiling=HI)
    f = pitch.selected_array['frequency']
    t = pitch.xs()
    valido = f > 0
    tiempos = t[valido]
    datos = {'F0 (Hz)': f[valido], 'Voz detectada (%)': 100 * valido.mean()}
    if len(tiempos) < 5:
        return datos, t, np.where(valido, f, np.nan)
    pulses = call(s, 'To PointProcess (periodic, cc)', LO, HI)
    limites = (0, 0, .8 / HI, 1.25 / LO, 1.3)
    datos['Jitter (%)'] = 100 * call(pulses, 'Get jitter (local)', *limites)
    datos['Shimmer (%)'] = 100 * call([s, pulses], 'Get shimmer (local)', *limites, 1.6)
    h = s.to_harmonicity_cc(time_step=.01, minimum_pitch=LO)
    hn = h.values[0]
    datos['HNR (dB)'] = hn[hn > -200]
    c = cpp(x)
    datos['CPP est. (dB)'] = c[np.interp(.02 + np.arange(len(c)) / 100, t, valido.astype(float)) > .5]
    form = s.to_formant_burg(time_step=.01, maximum_formant=5000)
    for n in (1, 2, 3):
        datos[f'F{n} (Hz)'] = [form.get_value_at_time(n, a) for a in tiempos[::3]]
    return datos, t, np.where(valido, f, np.nan)


def cortes(x):
    # Buscar las seis separaciones casi mudas de 300 ms que inserta voz.py.
    n = SR // 100
    pico = np.max(np.abs(x[:len(x)//n*n].reshape(-1, n)), axis=1)
    for umbral in (1e-6, .0001, .001):
        bordes = np.flatnonzero(np.diff(np.r_[False, pico < umbral, False].astype(int)))
        centros = [(a+b)/200 for a,b in bordes.reshape(-1, 2)
                   if a > 0 and b < len(pico) and b-a >= 26]
        if len(centros) == 6:
            return centros
    raise ValueError('Indica los seis cortes en segundos en la celda de frases.')


