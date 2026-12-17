# Museo Virtual Byron Gálvez

Visita en español dedicada a la pintura de Byron Gálvez. La portada presenta _Velitas_ y da acceso al catálogo de 29 fichas, a la exploración libre y al recorrido guiado. La plaza da paso a una planta baja con un patio central bajo el tragaluz y seis salas a su alrededor. Desde el plano se puede saltar a cada sala y consultar sus obras.

## Abrir la vista previa local

Con Node.js 22.12 o posterior de la rama 22:

```sh
npm ci
npm run dev
```

Abrir **http://127.0.0.1:8000/**. Para revisar exactamente los archivos de distribución:

```sh
npm run build
npm run preview -- --port 4173
```

Abrir **http://127.0.0.1:4173/**. La compilación de revisión contiene medios de la colección para evaluación local. El manifiesto y la verificación `npm run build:release` controlan la preparación de una distribución pública. [Procedencia de los recursos](content/asset-provenance.json) · [Aviso de derechos](NOTICE.md).

La calidad automática ajusta la resolución durante la visita. Para revisar el acabado del suelo con reflejos y suavizado al iniciar, abrir **http://127.0.0.1:4173/?quality=high**. Las capturas históricas y las mediciones de la primera sala corresponden al prototipo anterior.

## Durante la visita

- Caminar con WASD, mantener Mayús para correr y arrastrar para mirar. Las flechas permiten avanzar, retroceder y girar. Un doble clic captura el puntero y Escape lo libera. El balanceo de los pasos respeta la preferencia de movimiento reducido.
- En móvil, usar el círculo para caminar y arrastrar en el espacio libre para mirar.
- En el patio del olivo, acercarse al **Caballete de Byron** para hojear cuatro lienzos fotográficos. Las flechas del teclado y los botones pasan la fotografía. **Sobre Byron** abre la semblanza y **Dejar el caballete** o Escape devuelve al punto de partida. También se llega desde el plano.
- Acercarse a una banca y elegir **Sentarse en la banca**. Se puede mirar alrededor y abrir las fichas de las obras desde el asiento. **Levantarse de la banca** devuelve al pasillo.
- Las cartelas junto a las seis puertas muestran las obras de cada sala. La inscripción del patio permite mirar el tragaluz.
- En **Escultura y volumen**, pulsar la botonera o **Llamar al ascensor**. La cabina abre, recoge al visitante y lo deja en el archivo fotográfico. La botonera de la planta alta permite bajar. El plano también da acceso a ambos pisos.
- Desde el vestíbulo, mirar hacia la plaza para ver el _Mosaico Homenaje a la Mujer_ y el jardín de esculturas.
- En **Ajustes → Momento del día** se puede elegir Día, Tarde, Noche o el ciclo automático de seis minutos. El navegador recuerda la elección.
- Seleccionar una pintura para abrir su ficha. El plano también permite elegir una sala o consultar sus obras con teclado.
- El recorrido guiado se puede pausar, avanzar o volver a empezar. El ajuste de movimiento reducido inicia la visita guiada en pausa.
- En **Ayuda de navegación → Diagnóstico gráfico** se puede ver el backend, consultar el perfil y descargar el informe de la visita.

## Desarrollo y validación

```sh
npm run validate
npm run lint
npm run format
npx playwright install chromium
npm test
```

La suite de navegador compila la edición de revisión y la sirve en un puerto local independiente. Para repetir el benchmark de la sala en un equipo Intel o NVIDIA, abrir primero la compilación de producción en el puerto 4173 y ejecutar en ese equipo:

```sh
node scripts/museum-benchmark/visit.mjs --target=intel --quality=auto
node scripts/museum-benchmark/visit.mjs --target=rtx --quality=high
```

Los dos comandos corresponden a equipos distintos. La consola indica la ruta del informe en el directorio temporal del equipo. Las mediciones incluyen el renderer informado por el contexto activo.

Para una prueba en un teléfono físico dentro de la misma red privada, sustituir `IP_LAN` por la dirección local del equipo que sirve la compilación y ejecutar `npm run preview -- --host IP_LAN --port 4174`. En el teléfono, abrir `http://IP_LAN:4174/?benchmark=1&quality=light`, pulsar **Explorar museo** y mantener la pestaña visible durante dos minutos. Abrir después **Ayuda de navegación → Diagnóstico gráfico → Descargar informe**. [Protocolo para las dos orientaciones y la prueba térmica](scripts/museum-benchmark/README.md).

La interfaz editorial está en `museum/editorial/`, la navegación en `museum/visit/`, la escena en `museum/world/` y la instrumentación en `museum/diagnostics/`. Blender genera los recursos de arquitectura a partir de `authoring/`. Los registros curatoriales e imágenes de origen se conservan en `src/`.

[Decisiones de arquitectura de la edición profesional](docs/18-engineering-decisions.md) · [Visión curatorial](docs/curatorial-vision.md). Los capítulos que describen la aplicación estática r128 documentan la edición anterior.

Obra artística de Byron Gálvez. Desarrollo del museo por José Manuel Cortés Cerón. El código se distribuye según la [licencia del proyecto](LICENSE).
