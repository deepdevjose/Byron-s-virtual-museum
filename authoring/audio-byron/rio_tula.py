"""Genera tomas de Río Tula para compararlas con salidas/rio-tula.wav."""
import subprocess
import sys

from voz import BASE

# 01:09.120–01:57.270. Conservamos las repeticiones de la entrevista.
GUION = """
Mira, yo nací aquí, en ese pueblo, en esa población. |
Y aquí en ese espacio, en ese lugar, aquí crecí, te puedo decir. |
¿Por qué? Porque de niño, de chamaco, siempre nuestro centro de diversión era aquí abajo, el río. |
El río Tula, allí aprendí a nadar, allí jugué con mis amigos muchos años, mucho tiempo. |
Y yo siempre hacía una escala en estas rocas, en aquellas rocas que existían en este lugar. |
Me sentaba yo a ver la puesta del sol, a contemplar la puesta del sol. |
Y siempre soñé y dije, un día yo voy a hacer mi casa en este lugar, en este lugar.
"""

if __name__ == "__main__":
    subprocess.run([
        sys.executable, "voz.py", "narrar", "rio-tula-v2-e4", GUION,
        "--estudio", "--ajuste", "modelos/ajustes/byron-v2/epoca-4.pt",
        "--guia", "1", "--tomas", "3", "--pausa", "300",
    ], cwd=BASE, check=True)
