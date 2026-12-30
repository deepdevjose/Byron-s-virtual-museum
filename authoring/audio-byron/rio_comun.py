"""Utilidades de Río Tula compartidas por el análisis y la síntesis GPU."""
import csv
from itertools import islice
from pathlib import Path

import librosa
import numpy as np

BASE = Path(__file__).resolve().parent
SR = 16000

def frases_originales():
    with (BASE / 'modelos/entrevista/frases.csv').open(encoding='utf-8-sig') as archivo:
        filas = list(islice(csv.DictReader(archivo), 7))
    ms = [int(Path(r['archivo']).stem.split('-')[-1]) for r in filas]
    return [(v - ms[0]) / 1000 for v in ms[1:]]


def dividir(x, sr, marcas):
    return np.split(x, np.rint(np.array(marcas) * sr).astype(int))


def rasgos(x):
    m = librosa.feature.mfcc(y=x, sr=SR, n_mfcc=14, n_fft=512,
                             win_length=400, hop_length=160, n_mels=48)
    m = (m - m.mean(axis=1, keepdims=True)) / (m.std(axis=1, keepdims=True) + 1e-6)
    return np.vstack((m, .45 * librosa.feature.delta(m)))


def ritmo(x):
    n = SR // 100
    rms = np.sqrt(np.mean(x[:len(x)//n*n].reshape(-1, n)**2, axis=1))
    bajo = rms < np.percentile(rms, 95) * 10**(-32/20)
    limites = np.flatnonzero(np.diff(np.r_[False, bajo, False].astype(int)))
    silencios = sum(b-a for a,b in limites.reshape(-1, 2) if b-a >= 25)/100
    return len(x)/SR, silencios, len(x)/SR - silencios
