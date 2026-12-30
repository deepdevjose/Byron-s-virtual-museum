"""Río Tula V3. Transferencia de prosodia local sobre las tomas XTTS sin efectos."""
from pathlib import Path

import librosa
import numpy as np
from rio_comun import frases_originales, dividir, rasgos
import pandas as pd
import parselmouth as pm
from parselmouth.praat import call
from scipy.ndimage import gaussian_filter1d, median_filter
import soundfile as sf

from perfil_voz import SR, cortes, perfil, ritmo, LO, HI

BASE = Path(__file__).resolve().parent
RIO = BASE / 'salidas/rio-tula'
DESTINO = RIO / '06-byron-v3'
ORIGINAL = RIO / '00-original/rio-tula.wav'


def silencios(x):
    bloques = x[:len(x)//160*160].reshape(-1, 160)
    rms = np.sqrt(np.mean(bloques**2, axis=1))
    bajo = rms < np.percentile(rms, 95) * 10**(-32/20)
    bordes = np.flatnonzero(np.diff(np.r_[False, bajo, False].astype(int)))
    pausa = np.zeros(len(rms), bool)
    for a, b in bordes.reshape(-1, 2):
        if b-a >= 25:
            pausa[a:b] = True
    return pausa


def curva(x):
    p = pm.Sound(x, sampling_frequency=SR).to_pitch(
        time_step=.01, pitch_floor=LO, pitch_ceiling=HI)
    f = p.selected_array['frequency']
    ok = f > 0
    if ok.sum() < 5:
        raise ValueError('Faltan segmentos sonoros para transferir la entonación.')
    return p.xs()[ok], 12*np.log2(f[ok])


def transformar(x, sr, ref, mezcla):
    y = librosa.resample(x, orig_sr=sr, target_sr=SR)
    # DTW alinea los rasgos espectrales de las dos lecturas de la misma frase.
    _, camino = librosa.sequence.dtw(X=rasgos(y), Y=rasgos(ref))
    i, j = camino.T
    mapa = np.bincount(i, weights=j) / np.bincount(i) / 100
    t, f = curva(y)
    tr, fr = curva(ref)
    destino = np.interp(t, np.arange(len(mapa))/100, mapa)
    modelo = np.interp(destino, tr, median_filter(fr, size=5))
    # No copiar la melodía de una vocal distante a través de un silencio.
    vecinos = np.searchsorted(tr, destino).clip(1, len(tr)-1)
    distancia = np.minimum(abs(destino-tr[vecinos]), abs(destino-tr[vecinos-1]))
    peso = mezcla * np.clip(1-distancia/.10, 0, 1)
    base = np.median(fr) - np.median(f)
    ajuste = base + peso * (modelo - median_filter(f, size=5) - base)
    ajuste = gaussian_filter1d(np.clip(ajuste, -5, 5), 2)
    sonido = pm.Sound(x, sampling_frequency=sr)
    manipulacion = call(sonido, 'To Manipulation', .01, LO, HI)
    tono = call(manipulacion, 'Extract pitch tier')
    call(tono, 'Remove points between', 0, sonido.duration)
    for tiempo, hz in zip(t, 2**((f+ajuste)/12)):
        call(tono, 'Add point', tiempo, hz)
    call([tono, manipulacion], 'Replace pitch tier')

    # Ajustar pausas y articulación de forma independiente, sin cortar consonantes.
    pausa = silencios(y)
    _, sil_ref, activo_ref = ritmo(ref)
    sil = pausa.sum()/100
    activo = sonido.duration - sil
    factor_sil = np.clip(sil_ref/max(sil, .01), .30, 1.2)
    factor_voz = np.clip(activo_ref/max(activo, .01), .82, 1.15)
    local = np.gradient(gaussian_filter1d(mapa, 12)) * 100
    variacion = np.clip(local[:len(pausa)], .75, 1.25)
    variacion /= max(variacion[~pausa].mean(), .01)
    escala = np.where(pausa, factor_sil, factor_voz*(.7+.3*variacion))
    duracion = call(manipulacion, 'Extract duration tier')
    for k, valor in enumerate(gaussian_filter1d(escala, 2)):
        call(duracion, 'Add point', (k+.5)/100, float(valor))
    call([duracion, manipulacion], 'Replace duration tier')
    salida = call(manipulacion, 'Get resynthesis (overlap-add)').values[0].copy()
    borde = min(round(sr*.003), len(salida)//2)
    salida[:borde] *= np.linspace(0, 1, borde)
    salida[-borde:] *= np.linspace(1, 0, borde)
    return salida


def medir(x):
    d, _, _ = perfil(x)
    valores = {k: np.nanmedian(v) for k,v in d.items() if np.size(v)}
    valores.update(zip(['Total (s)', 'Silencios (s)', 'Tiempo restante (s)'], ritmo(x)))
    return valores


def generar(mezcla=.65):
    DESTINO.mkdir(exist_ok=True)
    original = librosa.load(ORIGINAL, sr=SR)[0]
    referencias = dividir(original, SR, frases_originales())
    objetivo = medir(original)
    filas = {'Original': objetivo}
    for ruta in sorted((RIO / '01-recreaciones').glob('*.wav')):
        print(ruta.name, flush=True)
        x, sr = librosa.load(ruta, sr=None)
        y = librosa.resample(x, orig_sr=sr, target_sr=SR)
        partes = dividir(x, sr, cortes(y))
        salida = np.concatenate([transformar(a, sr, b, mezcla)
                                 for a,b in zip(partes, referencias, strict=True)])
        salida *= min(1, .96/max(np.max(abs(salida)), 1e-8))
        nombre = ruta.stem.replace('v2', 'v3') + f'-prosodia-{mezcla:.2f}'
        sf.write(DESTINO / (nombre+'.wav'), salida, sr, subtype='PCM_24')
        filas[ruta.stem] = medir(y)
        filas[nombre] = medir(librosa.resample(salida, orig_sr=sr, target_sr=SR))
    tabla = pd.DataFrame.from_dict(filas, orient='index')
    tabla['Δ semitonos'] = 12*np.log2(tabla['F0 (Hz)']/objetivo['F0 (Hz)'])
    tabla['Δ silencios (s)'] = tabla['Silencios (s)'] - objetivo['Silencios (s)']
    tabla.round(3).to_csv(DESTINO / 'comparacion.csv', index_label='Grabación')
    return tabla.round(3)


if __name__ == '__main__':
    print(generar().to_string())
