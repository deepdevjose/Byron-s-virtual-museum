"""Prepara fragmentos de archivo y narraciones recreadas para el museo."""

import argparse
import os
from pathlib import Path
import subprocess
import tempfile
import wave
from array import array

BASE = Path(__file__).resolve().parent
ENTREVISTA = BASE / "entrevistas" / "entrevista.mp3"
REFERENCIAS = BASE / "referencias"
SALIDAS = BASE / "salidas"
TRAMOS = (
    ("01:00", "06:36"),
    ("06:41", "09:38"),
    ("10:30", "19:58"),
    ("21:05", "24:35"),
)


def preparar_muestras():
    # Buscar dos pausas cercanas al centro, sin alterar el audio entre ellas.
    for i, (inicio, fin) in enumerate(TRAMOS, 1):
        nombre = f"byron-{inicio}-{fin}".replace(":", "")
        destino = REFERENCIAS / f"muestra-{i}.wav"
        if destino.exists():
            continue
        with wave.open(str(REFERENCIAS / f"{nombre}.wav"), "rb") as origen:
            frecuencia = origen.getframerate()
            base = max(0, origen.getnframes() // 2 - 20 * frecuencia)
            origen.setpos(base)
            paso = frecuencia // 20
            niveles = []
            for _ in range(800):
                bloque = array("h", origen.readframes(paso))
                if not bloque:
                    break
                niveles.append(max(map(abs, bloque)))
            if len(niveles) < 200:
                raise SystemExit(f"Tramo demasiado corto: {nombre}")
            umbral = sorted(niveles)[len(niveles) // 4]
            candidatos = (
                (a, b)
                for a in range(1, len(niveles) - 160)
                for b in range(a + 160, min(a + 201, len(niveles)))
                if niveles[a] <= umbral and niveles[b] <= umbral
            )
            def puntuacion(par):
                a, b = par
                voz = sum(n > umbral for n in niveles[a:b])
                return voz - (niveles[a] + niveles[b]) / max(1, umbral) * 12

            a, b = max(candidatos, key=puntuacion, default=(10, 190))
            origen.setpos(base + a * paso)
            with wave.open(str(destino), "wb") as salida:
                salida.setparams(origen.getparams())
                salida.writeframes(origen.readframes((b - a) * paso))
            print(f"{destino.name} · {base / frecuencia + a / 20:.2f} s desde {inicio}")


def extraer_tramos():
    for inicio, fin in TRAMOS:
        nombre = f"byron-{inicio}-{fin}".replace(":", "")
        destino = REFERENCIAS / f"{nombre}.wav"
        if destino.exists():
            continue
        temporal = destino.with_suffix(".part.wav")
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-ss", inicio, "-to", fin, "-i", str(ENTREVISTA),
            "-vn", "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", str(temporal),
        ], check=True)
        temporal.rename(destino)
        print(destino)


def recortar(args):
    referencia = args.accion == "referencia"
    carpeta = REFERENCIAS if referencia else SALIDAS
    destino = carpeta / f"{args.nombre}.wav"
    opciones = ["-ac", "1", "-ar", "24000"] if referencia else [
        "-af", "loudnorm=I=-18:TP=-1.5:LRA=9", "-ar", "48000"
    ]
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-n",
        "-ss", args.inicio, "-i", str(ENTREVISTA), "-t", str(args.segundos),
        "-vn", *opciones, "-c:a", "pcm_s16le", str(destino),
    ], check=True)
    print(destino)


def tomas_de_estudio(args, modelo, referencias):
    import numpy as np
    import soundfile as sf
    import torch

    frases = [parte.strip() for parte in args.texto.split("|") if parte.strip()]
    if not frases or not 0 <= args.pausa <= 5000:
        raise SystemExit("Indica un texto y una pausa de 0 a 5000 ms.")
    frecuencia = modelo.config.audio.output_sample_rate
    silencio = np.zeros(round(frecuencia * args.pausa / 1000), dtype=np.float32)
    perfiles = [("t062", 0.62, 0.82), ("t072", 0.72, 0.87), ("t081", 0.81, 0.91)]
    with torch.inference_mode():
        # Una identidad común, con una interpretación de referencia por toma.
        estilos = []
        identidades = []
        for ruta in referencias:
            estilo, identidad = modelo.get_conditioning_latents(
                audio_path=str(ruta), max_ref_length=15, gpt_cond_len=15, gpt_cond_chunk_len=5
            )
            estilos.append(estilo)
            identidades.append(identidad)
        voz = torch.stack(identidades).mean(dim=0)
        for numero in range(args.tomas):
            perfil, temperatura, top_p = perfiles[numero % len(perfiles)]
            indice = args.guia - 1 if args.guia else numero % len(estilos)
            destino = SALIDAS / f"{args.nombre}-recreada-{numero + 1:02d}-{perfil}.wav"
            if destino.exists():
                print(f"Se conserva {destino.name}")
                continue
            torch.manual_seed(args.semilla + numero)
            partes = []
            for frase in frases:
                resultado = modelo.inference(
                    frase, "es", estilos[indice], voz, temperature=temperatura,
                    top_p=top_p, enable_text_splitting=True,
                )
                audio = resultado["wav"]
                # Suavizar únicamente los bordes de cada corte.
                borde = min(len(audio) // 2, round(0.005 * frecuencia))
                if borde:
                    rampa = np.linspace(0, 1, borde)
                    audio[:borde] *= rampa
                    audio[-borde:] *= rampa[::-1]
                if partes:
                    partes.append(silencio)
                partes.append(audio)
            with tempfile.TemporaryDirectory(dir=SALIDAS) as carpeta:
                original = Path(carpeta) / "voz.wav"
                mezcla = Path(carpeta) / "mezcla.wav"
                sf.write(original, np.concatenate(partes), frecuencia, subtype="FLOAT")
                subprocess.run([
                    "ffmpeg", "-loglevel", "error", "-i", str(original),
                    "-af", "loudnorm=I=-18:TP=-2:LRA=11", "-ar", str(frecuencia),
                    "-c:a", "pcm_s24le", "-metadata", "comment=Voz recreada con XTTS",
                    str(mezcla),
                ], check=True)
                os.link(mezcla, destino)
            print(f"{destino.name} · {referencias[indice].name} · semilla {args.semilla + numero}")


def cargar_modelo(ajuste=None):
    os.environ["TTS_HOME"] = str(BASE / "modelos")
    import torch
    from TTS.api import TTS

    if not torch.cuda.is_available():
        raise SystemExit("CUDA no está disponible en este entorno de Python.")
    modelo = TTS("tts_models/multilingual/multi-dataset/xtts_v2").to("cuda")
    if ajuste:
        pesos = torch.load(ajuste, map_location="cpu", weights_only=True)
        gpt = modelo.synthesizer.tts_model.gpt
        parametros = dict(gpt.named_parameters())
        with torch.no_grad():
            for nombre, peso in pesos.items():
                parametros[nombre].copy_(peso)
    return modelo


def narrar(args):
    referencias = [REFERENCIAS / f"{nombre}.wav" for nombre in args.voces]
    if args.guia is not None and not 1 <= args.guia <= len(referencias):
        raise SystemExit("La guía debe corresponder al número de una de las referencias.")
    if args.ajuste and not args.ajuste.is_file():
        raise SystemExit(f"No se encontró el ajuste {args.ajuste}")
    for archivo in referencias:
        if not archivo.is_file():
            raise SystemExit(f"Primero prepara la referencia {archivo.name}.")
    destino = SALIDAS / f"{args.nombre}-recreada.wav"
    if not args.estudio and destino.exists():
        raise SystemExit(f"Ya existe {destino.name}. Elige otro nombre.")
    modelo = cargar_modelo(args.ajuste)
    if args.estudio:
        tomas_de_estudio(args, modelo.synthesizer.tts_model, referencias)
        return
    modelo.tts_to_file(
        text=args.texto,
        speaker_wav=[str(ruta) for ruta in referencias],
        language="es",
        file_path=str(destino),
    )
    print(destino)


def nombre_local(valor):
    if not valor or Path(valor).name != valor or valor in {".", ".."}:
        raise argparse.ArgumentTypeError("Usa un nombre simple sin carpetas.")
    return valor


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    acciones = parser.add_subparsers(dest="accion", required=True)
    acciones.add_parser("tramos", help="Separar las cuatro intervenciones de Byron")
    for accion in ("referencia", "archivo"):
        recorte = acciones.add_parser(accion)
        recorte.add_argument("nombre", type=nombre_local)
        recorte.add_argument("inicio", help="HH:MM:SS o segundos")
        recorte.add_argument("segundos", type=float)
        recorte.set_defaults(ejecutar=recortar)
    voz = acciones.add_parser("narrar")
    voz.add_argument("nombre", type=nombre_local)
    voz.add_argument("texto")
    voz.add_argument("--voces", nargs="+", type=nombre_local)
    voz.add_argument("--estudio", action="store_true", help="Genera varias tomas. Usa | para marcar pausas.")
    voz.add_argument("--tomas", type=int, choices=range(1, 25), default=6)
    voz.add_argument("--pausa", type=int, default=450, help="Milisegundos entre bloques de texto")
    voz.add_argument("--semilla", type=int, default=1941)
    voz.add_argument("--ajuste", type=Path, help="Pesos locales generados por ajuste.py")
    voz.add_argument("--guia", type=int, help="Referencia de entonación para todas las tomas, desde 1")
    voz.set_defaults(ejecutar=narrar)
    args = parser.parse_args()
    if args.accion == "narrar" and args.guia and not args.estudio:
        parser.error("--guia requiere --estudio")
    for carpeta in (REFERENCIAS, SALIDAS):
        carpeta.mkdir(exist_ok=True)
    if args.accion == "tramos":
        extraer_tramos()
        preparar_muestras()
    else:
        if args.accion == "narrar" and not args.voces:
            extraer_tramos()
            preparar_muestras()
            args.voces = [f"muestra-{i}" for i in range(1, len(TRAMOS) + 1)]
        args.ejecutar(args)


if __name__ == "__main__":
    main()
