"""Ajuste local de las últimas capas acústicas de XTTS con la entrevista."""
import argparse
import csv
import os
import tempfile
from pathlib import Path

from voz import BASE, REFERENCIAS, TRAMOS, extraer_tramos, nombre_local

DATOS = BASE / "modelos" / "entrevista"
INDICE = DATOS / "frases.csv"
# Cortes de esta entrevista con preguntas o intervenciones de otra voz.
EXCLUIR = {
    "tramo1-238300.wav", "tramo3-418860.wav", "tramo4-098780.wav",
    "tramo4-114900.wav", "tramo4-175160.wav",
}


def preparar():
    import soundfile as sf
    import whisper

    if INDICE.exists():
        raise SystemExit(f"Se conserva la transcripción editable en {INDICE}")
    extraer_tramos()
    modelo = whisper.load_model("large-v3", device="cuda", download_root=str(BASE / "modelos" / "whisper"))
    filas = []
    for tramo, (inicio, fin) in enumerate(TRAMOS, 1):
        archivo = REFERENCIAS / (f"byron-{inicio}-{fin}".replace(":", "") + ".wav")
        audio, hz = sf.read(archivo)
        resultado = modelo.transcribe(str(archivo), language="es", word_timestamps=True,
                                       condition_on_previous_text=False, temperature=0.0)
        palabras = []
        for segmento in resultado["segments"]:
            if segmento["avg_logprob"] < -0.85 or segmento["no_speech_prob"] > 0.55:
                continue
            palabras.extend(segmento["words"])
        primer = 0
        for i, palabra in enumerate(palabras):
            siguiente = palabras[i + 1] if i + 1 < len(palabras) else None
            duracion = palabra["end"] - palabras[primer]["start"]
            pausa = siguiente is None or siguiente["start"] - palabra["end"] >= 0.35
            final = palabra["word"].rstrip().endswith((".", "?", "!", ";"))
            if not (pausa or (final and duracion >= 4) or duracion >= 9):
                continue
            frase = palabras[primer:i + 1]
            primer = i + 1
            texto = "".join(p["word"] for p in frase).strip()
            confianza = sum(p["probability"] for p in frase) / len(frase)
            if not 3.2 <= duracion <= 10 or confianza < 0.78 or not 8 <= len(texto) <= 185:
                continue
            desde = max(0, frase[0]["start"] - 0.08)
            hasta = palabra["end"] + 0.1
            if siguiente:
                hasta = min(hasta, (palabra["end"] + siguiente["start"]) / 2)
            nombre = f"tramo{tramo}-{round(desde * 1000):06d}.wav"
            sf.write(DATOS / nombre, audio[round(desde * hz):round(hasta * hz)], hz)
            filas.append((nombre, texto))
    if not filas:
        raise SystemExit("No se obtuvieron frases utilizables.")
    temporal = INDICE.with_suffix(".tmp")
    with temporal.open("w", encoding="utf8", newline="") as salida:
        escritor = csv.writer(salida)
        escritor.writerow(["archivo", "texto"])
        escritor.writerows(filas)
    temporal.replace(INDICE)
    print(f"{len(filas)} frases. Puedes corregir el texto o quitar filas en {INDICE}")


def entrenar(args):
    import torch
    from huggingface_hub import hf_hub_download
    from TTS.tts.configs.xtts_config import XttsAudioConfig
    from TTS.tts.layers.xtts.trainer.gpt_trainer import GPTArgs, GPTTrainer, GPTTrainerConfig

    if not INDICE.exists():
        raise SystemExit("Ejecuta primero python ajuste.py preparar")
    with INDICE.open(encoding="utf8", newline="") as entrada:
        muestras = [{"audio_file": str(DATOS / nombre_local(fila["archivo"])),
                     "language": "es", "text": fila["texto"].strip()}
                    for fila in csv.DictReader(entrada)
                    if fila["texto"].strip() and fila["archivo"] not in EXCLUIR]
    if len(muestras) < 20:
        raise SystemExit("Faltan frases aprovechables. Revisa frases.csv.")
    carpeta = BASE / "modelos" / "ajustes" / args.nombre
    if carpeta.exists():
        raise SystemExit("Ese ajuste ya existe. Elige otro nombre.")
    def peso(nombre):
        return hf_hub_download("tts-hub/XTTS-v2", nombre)

    config = GPTTrainerConfig(
        model_args=GPTArgs(
            xtts_checkpoint=peso("model.pth"), tokenizer_file=peso("vocab.json"),
            mel_norm_file=peso("mel_stats.pth"), dvae_checkpoint=peso("dvae.pth"),
            gpt_num_audio_tokens=1026, gpt_start_audio_token=1024, gpt_stop_audio_token=1025,
            gpt_use_perceiver_resampler=True, gpt_use_masking_gt_prompt_approach=True,
            min_conditioning_length=22050, max_conditioning_length=44100,
        ),
        audio=XttsAudioConfig(sample_rate=22050, dvae_sample_rate=22050, output_sample_rate=24000),
        batch_size=2, num_loader_workers=0, training_seed=1941,
    )
    torch.manual_seed(1941)
    modelo = GPTTrainer(config).cuda().eval()
    modelo.requires_grad_(False)
    gpt = modelo.xtts.gpt
    for bloque in [*gpt.gpt.h[-8:], gpt.final_norm, gpt.mel_head]:
        bloque.requires_grad_(True).train()
    parametros = {k: v for k, v in gpt.named_parameters() if v.requires_grad}
    optimizador = torch.optim.AdamW(parametros.values(), lr=5e-6, weight_decay=0.01)
    datos = modelo.get_data_loader(config, samples=muestras)
    carpeta.mkdir(parents=True)
    for epoca in range(1, args.epocas + 1):
        optimizador.zero_grad(set_to_none=True)
        for paso, lote in enumerate(datos):
            lote = {k: v.cuda() if torch.is_tensor(v) else v for k, v in lote.items()}
            lote = modelo.format_batch_on_device(lote)
            with torch.autocast("cuda", dtype=torch.bfloat16):
                _, perdidas = modelo.train_step(lote, None)
                acumulacion = min(4, len(datos) - (paso // 4) * 4)
                perdida = perdidas["loss"] / acumulacion
            perdida.backward()
            if (paso + 1) % 4 == 0 or paso + 1 == len(datos):
                torch.nn.utils.clip_grad_norm_(parametros.values(), 1.0, error_if_nonfinite=True)
                optimizador.step()
                optimizador.zero_grad(set_to_none=True)
        destino = carpeta / f"epoca-{epoca}.pt"
        with tempfile.TemporaryDirectory(dir=carpeta) as temporal:
            ruta = Path(temporal) / "pesos.pt"
            torch.save({k: v.detach().cpu() for k, v in parametros.items()}, ruta)
            os.replace(ruta, destino)
        print(destino, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    acciones = parser.add_subparsers(dest="accion", required=True)
    acciones.add_parser("preparar")
    ajuste = acciones.add_parser("entrenar")
    ajuste.add_argument("nombre", type=nombre_local)
    ajuste.add_argument("--epocas", type=int, choices=range(1, 13), default=4)
    opciones = parser.parse_args()
    DATOS.mkdir(parents=True, exist_ok=True)
    if opciones.accion == "preparar":
        preparar()
    else:
        entrenar(opciones)
