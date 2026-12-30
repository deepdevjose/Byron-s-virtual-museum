"""Río Tula V4: selección por frase sobre síntesis XTTS directa, sin resíntesis."""
import argparse
import csv
import os
import sys
from pathlib import Path

# Una celda antigua de Jupyter puede lanzar el script con el Python del sistema.
# Cambiar de entorno antes de importar torch, librosa o TTS, sin tocar el kernel.
if __name__ == '__main__':
    entorno = Path(__file__).resolve().parent / '.venv-gpu'
    interprete = entorno / 'bin' / 'python'
    if Path(sys.prefix).resolve() != entorno.resolve():
        if not interprete.is_file():
            raise SystemExit(f'No se encontró el intérprete GPU en {interprete}')
        if Path(sys.executable).absolute() == interprete:
            raise SystemExit(f'Python no reconoció el entorno virtual {entorno}')
        ambiente = os.environ.copy()
        ambiente.pop('PYTHONHOME', None)
        ambiente['VIRTUAL_ENV'] = str(entorno)
        ambiente['PATH'] = str(interprete.parent) + os.pathsep + ambiente.get('PATH', '')
        print(f'Iniciando Byron V4 con {interprete}', flush=True)
        os.execve(str(interprete), [str(interprete), str(Path(__file__).resolve()), *sys.argv[1:]], ambiente)

import librosa
import numpy as np
import soundfile as sf
import torch
from torch.nn.functional import normalize

from rio_comun import SR, dividir, frases_originales, rasgos, ritmo
from rio_tula import GUION
from voz import BASE, cargar_modelo

RIO = BASE / 'salidas/rio-tula'
ORIGINAL = RIO / '00-original/rio-tula.wav'
CARPETA = RIO / '07-byron-v4'


def tensor(x):
    return torch.from_numpy(np.ascontiguousarray(x)).float().unsqueeze(0).cuda()


def describir(x, sr, modelo):
    y = librosa.resample(x, orig_sr=sr, target_sr=SR)
    # El entorno de síntesis incluye librosa y puede funcionar sin Praat.
    f0, sonoro, _ = librosa.pyin(y, sr=SR, fmin=65, fmax=350,
                                frame_length=1024, hop_length=160)
    notas = 12 * np.log2(f0[sonoro & np.isfinite(f0)])
    if notas.size < 5:
        raise ValueError('No hay suficientes cuadros sonoros para estimar el tono.')
    firma = modelo.get_speaker_embedding(tensor(y), SR).flatten()
    return firma, rasgos(y)[:, ::2], np.median(notas), ritmo(y)


def comparar(ref, intento):
    voz, espectro, tono, (_, pausa, habla) = ref
    otra, mfcc, f, (_, p, h) = intento
    similitud = torch.dot(voz, otra).item()
    coste, camino = librosa.sequence.dtw(X=espectro, Y=mfcc)
    distancia = coste[-1,-1] / len(camino)
    # Heurística de selección, sin interpretar el resultado como porcentaje de parecido.
    error = (4*(1-similitud) + .3*distancia + .09*abs(f-tono)
             + 2*abs(h-habla)/max(habla, .5) + .35*abs(p-pausa))
    return dict(error=error, coseno=similitud, distancia_mfcc=distancia,
                semitonos=f-tono, diferencia_pausas=p-pausa, diferencia_habla=h-habla)


def unir(partes, sr):
    salida = []
    for x in partes:
        x = x.copy()
        borde = round(.005*sr)
        rampa = np.linspace(0, 1, borde)
        x[:borde] *= rampa
        x[-borde:] *= rampa[::-1]
        salida.append(x)
    audio = np.concatenate(salida)
    return audio * min(1, .96/max(np.max(abs(audio)), 1e-8))


def generar(tomas=6, semilla=1941, ajuste=True):
    pesos = BASE / 'modelos/ajustes/byron-v2/epoca-4.pt' if ajuste else None
    modelo = cargar_modelo(pesos).synthesizer.tts_model
    modelo.eval()
    sr = modelo.config.audio.output_sample_rate
    carpeta = CARPETA / (('ajuste' if ajuste else 'base') + f'-{semilla}')
    carpeta.mkdir(parents=True, exist_ok=True)
    texto = [s.strip() for s in GUION.split('|') if s.strip()]
    originales = dividir(librosa.load(ORIGINAL, sr=sr)[0], sr, frases_originales())
    elegidas, registros = [], []
    with torch.inference_mode():
        firmas = [modelo.get_speaker_embedding(tensor(x), sr) for x in originales]
        fija = normalize(torch.stack(firmas).mean(0), dim=1)
        for i, (frase, x) in enumerate(zip(texto, originales, strict=True), 1):
            print(f'Frase {i} / {len(texto)} · {frase}', flush=True)
            sub = carpeta / f'frase-{i:02d}'
            sub.mkdir(exist_ok=True)
            guia = modelo.get_gpt_cond_latents(tensor(x), sr, length=12, chunk_length=12)
            ref = describir(x, sr, modelo)
            candidatas = []
            for n in range(tomas):
                ruta = sub / f'toma-{n+1:02d}.wav'
                temp = (.55, .65, .75)[n%3]
                local = (n // 3) % 2
                voz = normalize(.65*fija + .35*firmas[i-1], dim=1) if local else fija
                if not ruta.exists():
                    torch.manual_seed(semilla + 100*i + n)
                    y = modelo.inference(frase, 'es', guia, voz, temperature=temp,
                                         top_p=.85, enable_text_splitting=False)['wav']
                    sf.write(ruta, y, sr, subtype='FLOAT')
                y, _ = sf.read(ruta, dtype='float32')
                if len(y) < sr*.4 or not np.isfinite(y).all():
                    continue
                try:
                    datos = comparar(ref, describir(y, sr, modelo))
                except ValueError:
                    continue
                fila = dict(frase=i, toma=n+1, temperatura=temp, referencia_local=local,
                            elegida=False, **datos)
                registros.append(fila)
                candidatas.append((fila, y))
            if not candidatas:
                raise RuntimeError(f'Frase {i} sin tomas utilizables. Prueba otra semilla.')
            mejor, audio = min(candidatas, key=lambda par: par[0]['error'])
            mejor['elegida'] = True
            elegidas.append(audio)
            print('Toma seleccionada', mejor['toma'], flush=True)
    with (carpeta / f'seleccion-{tomas}.csv').open('w', newline='', encoding='utf8') as archivo:
        writer = csv.DictWriter(archivo, fieldnames=list(registros[0]))
        writer.writeheader()
        writer.writerows(registros)
    destino = carpeta / f'rio-tula-v4-recreada-{tomas}.wav'
    sf.write(destino, unir(elegidas, sr), sr, subtype='PCM_24')
    return destino


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tomas', type=int, default=6, choices=range(1, 25))
    parser.add_argument('--semilla', type=int, default=1941)
    parser.add_argument('--base', action='store_true', help='Usar XTTS sin ajuste de época 4')
    args = parser.parse_args()
    print(generar(args.tomas, args.semilla, not args.base))
