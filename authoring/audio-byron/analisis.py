"""Comparador local de las grabaciones de Río Tula. Ejecutar con Python de .venv-gpu."""
import argparse
import json
import os
from pathlib import Path
import webbrowser

import librosa
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from math import gcd

BASE = Path(__file__).resolve().parent
SALIDAS = BASE / "salidas"
RIO = SALIDAS / "rio-tula"
HZ = 16000
PASO = 320
VENTANA = 1024


def serie(valores):
    return [round(float(v), 2) if np.isfinite(v) else None for v in valores]


def analizar(ruta, carpeta):
    audio, frecuencia = sf.read(ruta, dtype="float32", always_2d=True)
    audio = audio.mean(axis=1)
    divisor = gcd(HZ, frecuencia)
    audio = resample_poly(audio, HZ // divisor, frecuencia // divisor)
    if len(audio) < VENTANA or not np.isfinite(audio).all() or not np.any(audio):
        raise ValueError(f"Audio vacío, inválido o demasiado corto: {ruta}")
    audio -= audio.mean()
    marcos = librosa.util.frame(audio, frame_length=VENTANA, hop_length=PASO).T
    rms = np.sqrt(np.mean(marcos ** 2, axis=1))
    nivel = 20 * np.log10(np.maximum(rms, 1e-9))
    nivel -= np.percentile(nivel, 95)
    silencio = nivel < -32
    bordes = np.flatnonzero(np.diff(np.r_[False, silencio, False].astype(int)))
    pausas = [(a, b) for a, b in bordes.reshape(-1, 2)
              if a > 0 and b < len(nivel) and (b - a) * PASO >= HZ * .25]
    tono, sonoro, confianza = librosa.pyin(
        audio, fmin=55, fmax=350, sr=HZ, frame_length=VENTANA,
        hop_length=PASO, center=False, resolution=0.2,
    )
    tono[~sonoro | silencio | (confianza < .5)] = np.nan
    # Correlación normalizada entre ciclos separados por un período estimado.
    regularidad = np.full(len(tono), np.nan)
    for i in np.flatnonzero(np.isfinite(tono)):
        periodo = round(HZ / tono[i])
        x, y = marcos[i, :-periodo], marcos[i, periodo:]
        regularidad[i] = 100 * np.dot(x, y) / max(np.linalg.norm(x) * np.linalg.norm(y), 1e-12)
    espectro = np.abs(np.fft.rfft(marcos * np.hanning(VENTANA), axis=1)) ** 2
    frecuencias = np.fft.rfftfreq(VENTANA, 1 / HZ)
    def banda(inicio, fin):
        return espectro[:, (frecuencias >= inicio) & (frecuencias < fin)].sum(axis=1)
    graves = 100 * banda(60, 250) / np.maximum(banda(60, 6000), 1e-15)
    graves[~np.isfinite(tono)] = np.nan
    def mediana(datos):
        return round(float(np.nanmedian(datos)), 1) if np.isfinite(datos).any() else None
    duracion = len(audio) / HZ
    return dict(nombre=ruta.stem, grupo=ruta.parent.name, url=Path(os.path.relpath(ruta, carpeta)).as_posix(),
                duracion=duracion, curvas=[serie(x) for x in (tono, regularidad, graves, nivel)],
                resumen=[mediana(tono), mediana(regularidad), mediana(graves),
                         round(sum(b-a for a,b in pausas)*PASO/HZ, 2), round(duracion, 2)],
                pausas=[[float(a*PASO/HZ), float(b*PASO/HZ)] for a,b in pausas])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--original", type=Path, default=RIO / "00-original" / "rio-tula.wav")
    parser.add_argument("--comparar", type=Path, nargs="+", help="Uno o varios archivos WAV")
    parser.add_argument("--sin-abrir", action="store_true")
    args = parser.parse_args()
    archivos = args.comparar or sorted(RIO.glob("0[1-5]-*/*.wav"))
    informe = SALIDAS / "analisis-voz.html"
    SALIDAS.mkdir(parents=True, exist_ok=True)
    datos = []
    for ruta in [args.original, *archivos]:
        print(f"Analizando {ruta.name}", flush=True)
        datos.append(analizar(ruta.resolve(), informe.parent))
    contenido = json.dumps(datos, ensure_ascii=False, allow_nan=False).replace("<", r"\u003c")
    informe.write_text(PLANTILLA.replace("__DATOS__", contenido), encoding="utf8")
    print(informe)
    if not args.sin_abrir:
        webbrowser.open(informe.as_uri())


PLANTILLA = """<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Byron Gálvez · Análisis de voz</title>
<style>
*{box-sizing:border-box}body{background:#f6f2e9;color:#2b2924;margin:0 auto;padding:4vw;max-width:1220px;font:16px/1.5 system-ui}
h1,h2{font:normal clamp(32px,5vw,58px)/1.1 Georgia;margin:12px 0 26px}h2{font-size:24px;margin:24px 0 5px}
small,summary{color:#695c49}small{letter-spacing:.16em}select,audio{display:block;width:100%;margin:10px 0}
select{font:inherit;background:white;border:1px solid #b3a892;padding:10px;border-radius:5px}
#players{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:24px}
article{border-top:3px solid;padding-top:10px;min-width:0}article:first-child{color:#166355}article:last-child{color:#a44620}
table{width:100%;border-collapse:collapse;margin:24px 0;font-variant-numeric:tabular-nums}
th,td{text-align:right;border-bottom:1px solid #d5ccbb;padding:9px 4px}th:first-child{text-align:left}
canvas{width:100%;height:155px;display:block;cursor:crosshair;background:#fffdf8}
p,details{max-width:85ch}summary{cursor:pointer}#plots{margin-bottom:25px}
@media(max-width:600px){table{font-size:13px}body{padding:16px}}
</style>
<small>MUSEO VIRTUAL · BYRON GÁLVEZ</small><h1>La voz de Byron</h1>
<div id="players"><article><b>Original · Entrevista</b><p id="nombre"></p><audio controls preload="metadata"></audio></article>
<article><label for="toma"><b>Recreación · Elegir toma</b></label><select id="toma"></select><audio controls preload="metadata"></audio></article></div>
<table><thead><tr><th>Medida</th><th>Original</th><th>Toma</th><th>Diferencia</th></tr></thead><tbody></tbody></table>
<p>Haz clic en una gráfica para situar ambos audios en el mismo segundo. El verde indica el original y el terracota la recreación. Las frases pueden empezar en momentos distintos.</p>
<div id="plots"></div>
<details open><summary>Cómo interpretar las diferencias</summary>
<p>El tono indica qué tan grave o aguda suena la voz. La energía de graves mide el peso de las frecuencias de 60 a 250 Hz respecto de la banda de 60 a 6000 Hz. También influyen el micrófono y la ecualización.</p>
<p>Una regularidad menor puede acompañar a una voz áspera. El ruido de la entrevista, las consonantes y los errores de tono también la reducen. Esta medida por sí sola no determina la ronquera ni el parecido.</p>
<p>Las tres primeras medidas son medianas en segmentos con tono fiable. Los espacios en las curvas indican que faltó una estimación fiable. Las pausas son silencios internos de al menos 250 ms, 32 dB por debajo del percentil 95 de intensidad de cada grabación. Las diferencias de porcentajes se expresan en puntos porcentuales.</p></details>
<script>
const datos=__DATOS__;
const toma=document.querySelector('select'), audios=[...document.querySelectorAll('audio')];
const colores=['#166355','#b34e22'];
const medidas=['Tono (Hz)','Regularidad entre ciclos (%)','Energía de graves (%)','Pausas internas (s)','Duración (s)'];
const curvas=[...medidas.slice(0,3),'Nivel relativo (dB)'];
const limites=[[50,350],[-100,100],[0,100],[-65,10]];
let par=[], duracion=0, activo=0;
document.querySelector('#nombre').textContent=datos[0].nombre;
audios[0].src=encodeURI(datos[0].url);
for(let i=1;i<datos.length;i++) toma.add(new Option(datos[i].grupo+' · '+datos[i].nombre,i));
const lienzos=curvas.map(titulo=>{
    const h=document.createElement('h2'), canvas=document.createElement('canvas');
    h.textContent=titulo;document.querySelector('#plots').append(h,canvas);
    canvas.onclick=e=>{
        const t=Math.max(0,Math.min(1,(e.offsetX-44)/(canvas.clientWidth-57)))*duracion;
        audios.forEach(a=>{if(a.src)a.currentTime=Math.min(t,a.duration||t)});
        dibujar();
    };
    return canvas;
});
function dibujar(){
    lienzos.forEach((canvas,k)=>{
        const w=canvas.clientWidth, dpr=window.devicePixelRatio||1;
        canvas.width=w*dpr;canvas.height=155*dpr;
        const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
        const [min,max]=limites[k], x=t=>44+(w-57)*t/duracion, y=v=>12+117*(max-v)/(max-min);
        ctx.font='11px system-ui';ctx.fillStyle='#675e50';ctx.strokeStyle='#e6dfd1';
        for(let j=0;j<=4;j++){
            const v=min+(max-min)*j/4;
            ctx.fillText(v.toFixed(0),6,y(v)+4);
            ctx.beginPath();ctx.moveTo(44,y(v));ctx.lineTo(w-13,y(v));ctx.stroke();
            ctx.fillText((duracion*j/4).toFixed(1)+'s',x(duracion*j/4)-14,148);
        }
        ctx.beginPath();ctx.rect(44,11,w-57,119);ctx.clip();
        par.forEach((p,i)=>{
            ctx.strokeStyle=colores[i];ctx.lineWidth=1.25;ctx.beginPath();
            let conectado=false;
            p.curvas[k].forEach((v,j)=>{
                if(v===null){conectado=false;return}
                const px=x(.032+j*.02);
                if(conectado)ctx.lineTo(px,y(v));else ctx.moveTo(px,y(v));
                conectado=true;
            });
            ctx.stroke();
            if(k===3){ctx.fillStyle=colores[i]+'33';for(const [a,b] of p.pausas)ctx.fillRect(x(a),112+i*8,x(b)-x(a),7)}
        });
        const cursor=x(audios[activo].currentTime);
        ctx.fillStyle='#30281e';ctx.fillRect(cursor,11,1.5,119);
    });
}
function elegir(){
    audios.forEach(a=>{a.pause();a.currentTime=0});
    const actual=datos[Number(toma.value)];
    par=actual&&toma.value?[datos[0],actual]:[datos[0]];
    if(par.length===2)audios[1].src=encodeURI(actual.url);
    else document.querySelector('article:last-child').hidden=true;
    duracion=Math.max(...par.map(d=>d.duracion));
    const tabla=document.querySelector('tbody');tabla.replaceChildren();
    medidas.forEach((titulo,i)=>{
        const fila=tabla.insertRow(), a=par[0].resumen[i], b=par[1]?.resumen[i];
        const diferencia=a==null||b==null?'—':(b>a?'+':'')+(b-a).toFixed(2);
        const encabezado=document.createElement('th');encabezado.textContent=titulo;fila.append(encabezado);
        for(const valor of [a,b,diferencia])fila.insertCell().textContent=valor??'—';
    });
    dibujar();
}
audios.forEach((a,i)=>{
    a.onplay=()=>{activo=i;audios[1-i].pause()};
    a.ontimeupdate=()=>{if(activo===i)dibujar()};
});
toma.onchange=elegir;window.onresize=dibujar;elegir();
</script></html>"""

if __name__ == "__main__":
    main()
