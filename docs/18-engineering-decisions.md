# Decisiones de arquitectura · edición profesional

Registro de la implementación del plan 1.1. El punto de partida de la edición personal es el commit `cc79e39`. La primera revisión cubre la portada, el patio, el umbral y una sala. La ampliación del edificio depende de la revisión del visitante frente al mockup.

| Decisión                                                                    | Motivo y criterio de revisión                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React 19, Vite y TypeScript estricto para la aplicación editorial           | La portada, la colección y las fichas funcionan con el renderer 3D aún sin cargar. La visita se abre mediante importación dinámica. Vite genera un sitio estático.                                                                                                                                                                                                                                                                                                                                                                                       |
| Three.js r183 nativo dentro de un componente React para el primer recorrido | El mismo constructor de escena y la cámara tienen un propietario definido. La comparación con R3F 9 cubre una escena GLB común, selección mediante DOM y raycast, pausa, destinos interrumpidos y liberación de recursos. Ambos resolvieron esos flujos. La elección favorece el control del ciclo de vida del edificio y evita un segundo propietario del render loop. La comparativa con corriente y el mismo reloj obtuvo medianas de 51,45 FPS con Three.js nativo y 51,39 con R3F en el GLB de control. [Medición en corriente](../scripts/museum-benchmark/measurements/hosts-intel-ac.json) · [Ensayo inicial en batería](../scripts/museum-benchmark/measurements/hosts-intel.json). |
| WebGL 2, selección de GPU gestionada por navegador y sistema                | Solicitar alto rendimiento al crear el contexto. Informar el renderer observado o datos enmascarados e iniciar en modo editorial si falla el 3D. El laboratorio WebGPU queda para una comparación posterior con la misma escena.                                                                                                                                                                                                                                                                                                                         |
| Edificio propio exportado desde Blender con mapas de luz externos           | La geometría del recorrido y los materiales tienen escala estable. El segundo canal UV lleva luz difusa fija horneada. El albedo de las obras se conserva por separado. Las referencias artísticas y los originales permanecen diferenciados de los derivados.                                                                                                                                                                                                                                                                                           |
| Catálogo por ID y comprobación de derechos en la distribución               | Las 29 fichas y las cinco colocaciones usan IDs de la colección. El manifiesto conserva origen, derivados y revisión. La compilación de publicación comprueba la autorización de los medios.                                                                                                                                                                                                                                                                                                                                                             |
| Carga y rendimiento medidos sobre la visita real                            | El informe desglosa JavaScript, geometría GLB, KTX2, EXR, decodificadores y otros recursos. La estimación de memoria de las texturas se registra por separado. Comparar con una red fría a 12 Mbps y 100 ms de latencia y ejecutar tres recorridos de 30 s tras 15 s de calentamiento.                                                                                                                                                                                                                                                                   |
| Perfiles y equipos de aceptación                                            | Estación NVIDIA RTX 5070 Ti 16 GB: objetivo 60 FPS y p95 ≤16.7 ms. HP EliteBook 840 G11 / Core Ultra 5 135U: 45–60 FPS con adaptación. Android e iPhone físicos: mínimo objetivo 30 FPS. Registrar pantalla, estado de alimentación, backend, perfil real y resolución. La emulación táctil sirve para la interacción.                                                                                                                                                                                                                                   |

## Recorrido de revisión

En **Explorar museo**, rodear el olivo hasta ver *Velitas* a través del vano. Cruzar el umbral y acercarse a la pintura permite abrir su ficha. **Plano** da acceso a los mismos tres puntos de vista. Estas capturas del navegador corresponden al perfil alto, a 1440 × 900, y se conservan para revisión local. [Portada](review/portada.jpg) · [Vestíbulo](review/vestibulo.jpg) · [Umbral](review/umbral.jpg) · [Sala I](review/sala.jpg).

## Iluminación entregada

El modelo usa metros. En Blender 5.3.0, Cycles hornea un atlas de 1024 × 1024, con 96 muestras y cinco píxeles de margen. Con `UV_Lightmap` guarda las contribuciones difusas directa e indirecta, con el color del material desactivado. El primer canal, `UV_Material`, lleva la piedra repetible. El exportador escribe ambas coordenadas en el GLB y el proceso de entrega comprueba que el edificio conserva `TEXCOORD_1` tras la compresión Meshopt.

El proceso filtra el horneado con Open Image Denoise, normaliza el orden de filas y guarda un EXR lineal HalfFloat de 640 × 640. Comprueba los valores de cinco puntos físicos del suelo frente al bake de Blender. En el navegador, `EXRLoader` carga el atlas, `channel = 1` selecciona `uv1` y `flipY = false` conserva la orientación validada. Seis superficies usan `MeshStandardMaterial.lightMap`. El shader reserva la iluminación difusa del edificio al atlas, conserva las reflexiones especulares de las sondas y permite iluminar el árbol y los metales en tiempo real. Las obras mantienen su reproducción en sRGB. El perfil alto añade una reflexión de suelo de 320 × 192, limitada a 15 actualizaciones por segundo al mover la cámara.

El selector de calidad cambia en vivo la resolución y los reflejos. WebGL fija el suavizado multisample al crear el contexto. La entrada `?quality=high` lo solicita desde el primer cuadro y el informe conserva el valor efectivo comunicado por el navegador.

Para reproducir los recursos con Blender, glTF Transform, KTX, Open Image Denoise, OpenImageIO, NumPy, SciPy y Pillow:

```sh
blender -b -noaudio -t 6 --python-exit-code 1 --python authoring/architecture.py
python3 authoring/finish.py
```

El benchmark y el inventario de derechos tienen propósitos distintos. Los registros de visita conservan el backend, las muestras de tiempo y los componentes del coste de la primera vista. El manifiesto relaciona los medios con sus originales, permisos y derivados. [Medición en Intel](../scripts/museum-benchmark/measurements/visit-intel.json) · [Guion por equipo](../scripts/museum-benchmark/README.md) · [Manifiesto](../content/asset-provenance.json).

## Primera vista medida en el EliteBook

Chromium, WebGL 2 con Mesa Intel Graphics (MTL), batería, caché fría y red limitada a 12 Mbps con 100 ms de latencia. Con el perfil automático, la primera imagen interactiva llegó a los 3,75 s del clic. El viewport del benchmark mide 1920 × 1080 CSS. La adaptación llegó a una resolución interna de 1152 × 648.

| Primera vista | Transferencia medida, bytes | Presupuesto, bytes |
| --- | ---: | ---: |
| JavaScript y dependencias | 280 685 | 550 000 |
| Geometría GLB | 1 636 944 | 1 300 000 |
| Texturas KTX2 | 197 954 | 450 000 |
| Atlas de iluminación EXR | 1 191 962 | 1 200 000 |
| Decodificadores | 551 046 | 600 000 |
| Otros, incluidas reproducciones, sondas y página | 1 054 802 | 900 000 |
| **Total** | **4 913 393** | **5 000 000** |

El GLB y la categoría de otros recursos exceden sus partidas. Quedan 86 607 bytes de margen en la primera vista completa. Las texturas referenciadas suman aproximadamente 23,63 MiB de almacenamiento estimado, incluido un atlas RGBA HalfFloat de 3,125 MiB. Los buffers de dibujo, las copias del driver y las geometrías requieren memoria adicional.

| Chromium, misma compilación y trayectoria | FPS por repetición | p95 por repetición | Clic a primera vista |
| --- | --- | --- | ---: |
| Batería, calidad fija equilibrada | 36,43 / 37,98 / 36,73 | 33,4 / 35,5 / 33,4 ms | 3,77 s |
| Batería, automática | 46,66 / 46,89 / 47,23 | 33,4 / 33,4 / 33,4 ms | 3,75 s |
| Enchufado, calidad fija equilibrada | 40,80 / 37,41 / 50,02 | 50,0 / 49,9 / 33,4 ms | 4,01 s |
| Enchufado, automática | 49,81 / 51,17 / 52,37 | 33,4 / 33,4 / 33,4 ms | 3,73 s |

Chromium automático cumple el intervalo de 45–60 FPS en las seis pasadas. El p95 sigue por encima del objetivo de 22,2 ms. En corriente, las resoluciones internas al final de las tres pasadas fueron 1382 × 777, 1152 × 648 y 1152 × 648. Firefox 153 en el mismo equipo registró 42,24 / 33,78 / 34,53 FPS en batería y 33,83 / 34,21 / 34,06 FPS enchufado con el perfil automático. El objetivo de 45 FPS sigue pendiente en Firefox. Este navegador usó la red local sin la limitación CDP de Chromium.

La compilación de revisión pasó las 13 pruebas de navegador aplicables bajo la subruta `/museo/`. Cubren la introducción saltable, el catálogo, los modos libre y guiado, la entrada con dos dedos en emulación, la rotación durante la carga, la GPU enmascarada y la recuperación tras perder el contexto o fallar la descarga del edificio. Quedan por medir la RTX 5070 Ti y los móviles físicos. El siguiente criterio de ampliación es la revisión del trayecto continuo desde el patio hasta la primera obra de la sala.
