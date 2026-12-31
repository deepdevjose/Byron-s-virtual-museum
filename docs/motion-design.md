# Movimiento del Museo Virtual Byron Gálvez

El movimiento orienta al visitante. Al cambiar de obra, el nombre del artista y la navegación permanecen quietos. Al cambiar de sección, el contenido entrante toma el lugar del anterior. El acceso a la plaza pasa por oscuridad para separar la portada de la visita espacial.

## Ritmo compartido

[motion.ts](../museum/motion.ts) define los tiempos en milisegundos. Al iniciar la aplicación, `installMotion()` los publica como variables CSS. [motion.css](../museum/motion.css) reúne las curvas, los fotogramas clave y las reglas de interacción.

| Interacción | Variable | Tiempo |
| --- | --- | --- |
| Enlace | `--motion-link` | 150 ms |
| Botón | `--motion-button` | 200 ms |
| Pulsación | `--motion-press` | 100 ms |
| Menú o desplegable | `--motion-menu` | 250 ms |
| Apertura de diálogo | `--motion-modal` | 380 ms |
| Cierre de diálogo | `--motion-close` | 250 ms |
| Cambio de sección | `--motion-section` | 450 ms |
| Máscara del retrato | `--motion-portrait` | 700 ms |
| Lugar y fechas | `--motion-bioDates` | 350 ms |
| Texto biográfico | `--motion-bioText` | 400 ms |
| Reproductor de la entrevista | `--motion-bioPlayer` | 300 ms |
| Entrada a la visita | `--motion-visit` | 1 000 ms |
| Cambio de obra | `--motion-artwork` | 1 200 ms |
| Luz ambiental de portada | `motion.lightMin` y `motion.lightMax` | 6 a 10 s por pasada |

## Cómo elegir una transición

- **Entrada de contenido.** Usa `--ease-gallery` para desacelerar al llegar. En Obras, las imágenes se revelan de tres en tres durante las primeras filas. El retraso máximo es de 150 ms y el foco muestra la imagen de inmediato.
- **Biografía.** La máscara descubre el retrato al terminar la descarga. Al mover el puntero o recorrer la página, las fotografías usan el mismo motor de paralaje de la portada. Los [mapas de profundidad](../authoring/artist-depth) separan el fondo, la figura y los primeros planos. El rostro permanece en el plano de enfoque. Con movimiento reducido se muestran las fotos estáticas. El nombre sube 8 px en 450 ms. Los fundidos de las fechas, el texto, el reproductor y el botón de obras se superponen con el del nombre. El botón usa los 250 ms de `--motion-menu`. El audio se inicia únicamente al pulsar reproducir.
- **Disolución.** Usa `--ease-dissolve` para fundir dos superficies. Mantén la obra anterior hasta que cargue la nueva. Si la descarga falla, conserva la obra visible. El video requiere una descarga completa y comparte el encuadre de la pintura.
- **Diálogos.** La ventana llega desde 12 px por debajo y pasa de 98 % a 100 %. El fondo se oscurece al mismo tiempo. Usa `dismissDialog()` para mantener el foco dentro durante la salida con `--ease-leave`. Al cerrar, devuélvelo al control que abrió la ventana.
- **Visita 3D.** Dedica la primera mitad del tiempo al oscurecimiento y la segunda a revelar la escena. Entre ambas, conserva la carga y las elecciones del visitante el tiempo que requieran. La cámara y el recorrido tienen su propio ritmo.
- **Accesibilidad.** Conserva el acceso por teclado y el foco visible. Con movimiento reducido, muestra los destinos directamente y reserva la reproducción de videos de portada para una acción explícita. Pausa la luz y las animaciones ambientales cuando se abren los créditos.

Evita rebotes, giros y efectos elásticos. Para una interacción nueva, reutiliza el tiempo y la curva de la acción más próxima.
