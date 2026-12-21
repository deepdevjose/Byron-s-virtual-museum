# Museo Virtual Byron Gálvez

Visita en español dedicada a la pintura de Byron Gálvez. La portada da acceso al catálogo de 29 fichas, a la exploración libre y al recorrido guiado. La plaza da paso a una planta baja con un patio central bajo el tragaluz y un pasillo continuo con cuatro capítulos. El muro interior de 5,025 m sigue el perímetro sin cerrar los extremos del pasillo. El montaje reúne 48 obras en el pasillo y el retrato de Byron en el patio. El catálogo conserva sus 29 fichas, incluidas cinco lecturas alternativas de imágenes compartidas. Desde el plano se puede saltar a cada capítulo y consultar sus obras.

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

- En la visita libre eliges personaje. La primera vez puedes activar el sonido y practicar los controles. En el ordenador, un clic en la vista fija el ratón y Esc lo libera. Camina con WASD y mantén Mayús para correr. En una pantalla táctil, usa el círculo para caminar, arrastra para mirar y toca para interactuar con el punto central.
- Acércate y apunta al objeto que quieras usar. Haz clic o pulsa E para pasar un lienzo, llamar al ascensor, leer la biografía, probar una bebida o acariciar a un animal del jardín. Las manos acompañan la zancada y el gesto se completa antes de aceptar otro movimiento.
- En móvil, usar el círculo para caminar y arrastrar en el espacio libre para mirar.
- La puerta de vidrio del acceso principal se abre al acercarse desde la plaza o el vestíbulo.
- En la primera visita puedes activar el sonido o continuar en silencio. La música sale de las bocinas y se oye desde la plaza cuando se abre la puerta de acceso. Se oyen los pasos según el suelo, la fuente al acercarte y la campanilla del ascensor. En el jardín, de día se ven y se oyen aves. De noche se oyen insectos y aparecen luciérnagas junto a las jardineras. Puedes silenciar la visita en cualquier momento.
- En el patio del olivo, acercarse al **Caballete de Byron** para hojear cuatro lienzos fotográficos. Las flechas del teclado y los botones pasan la fotografía. **Sobre Byron** abre la semblanza y **Dejar el caballete** o Escape devuelve al punto de partida. También se llega desde el plano.
- Acercarse a una banca y elegir **Sentarse en la banca**. Se puede mirar alrededor y abrir las fichas de las obras desde el asiento. **Levantarse de la banca** devuelve al pasillo.
- Desde la entrada, el olivo queda a la izquierda y las tres esculturas en el patio. El recorrido comienza a la derecha y sigue la línea de latón por **Música**, **Abstracción**, **Mujeres** y **Luces**. Las cartelas del muro bajo abren las fichas de cada capítulo. En el patio, el retrato de Byron cuelga bajo su firma de aluminio. Desde el plano se puede ir directamente al retrato.
- La iluminación del pasillo cambia de ámbar en **Música** a blanco marfil en **Abstracción**, rosa suave en **Mujeres** y blanco frío en **Luces**. Los focos se intensifican al anochecer. Los tonos se reflejan en las paredes, el techo y el piso y se conserva el color original de las obras.
- En **Mujeres**, detrás del muro de la firma, pulsar la botonera o **Llamar al ascensor**. La cabina abre, recoge al visitante y lo deja en el archivo fotográfico. La botonera de la planta alta permite bajar. El plano también da acceso a ambos pisos.
- Desde el vestíbulo, mirar hacia la plaza para ver el _Mosaico Homenaje a la Mujer_ y el jardín de esculturas.
- En **Ajustes → Momento del día** se puede elegir Día, Tarde, Noche o el ciclo automático de 18 minutos. El navegador recuerda la elección.
- Las 23 obras del muro bajo permiten abrir la ficha y elegir **Ver animación**. Frente a ellas hay 25 pinturas para contemplar. Los puntos salmón del plano señalan las obras con ficha y los marfil, las de contemplación.
- El recorrido guiado se puede pausar, avanzar o volver a empezar. El ajuste de movimiento reducido inicia la visita guiada en pausa.
- En **Ayuda de navegación → Diagnóstico gráfico** se puede ver el backend, consultar el perfil y descargar el informe de la visita.

## Pinturas de la colección oficial

Las [imágenes del sitio de Byron Gálvez](https://www.byrongalvez.com/en/work/) se sirven desde `public/museum/obras/`. Los códigos BG identifican los archivos de origen. El montaje de `museum/world/observations.ts` asigna una sala y una diagonal en metros a cada imagen y conserva sus proporciones. El inventario de procedencia registra el origen y el uso autorizado para desarrollo y presentación a afiliados. La publicación abierta sigue pendiente de autorización.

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
