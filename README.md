# Museo Virtual Byron Gálvez

Museo virtual en español dedicado a la obra de Byron Gálvez. La experiencia combina una colección curada, una visita 3D libre y un recorrido guiado por el edificio, con controles adaptados a escritorio y dispositivos táctiles.

> **Estado de publicación:** este repositorio contiene medios de la colección para desarrollo y evaluación. La publicación abierta está bloqueada hasta contar con autorización vigente para todos los recursos; consulta [NOTICE.md](NOTICE.md) y el [manifiesto de procedencia](content/asset-provenance.json).

## Empezar

### Requisitos

- Node.js 22.12 o posterior de la rama 22.
- npm incluido con Node.js.
- Chromium instalado por Playwright para ejecutar las pruebas de navegador.

### Desarrollo local

```sh
npm ci
npm run dev
```

Abre <http://127.0.0.1:8000/>. Si el puerto 8000 está ocupado, puedes elegir otro puerto: `npm run dev -- --port 8001`.

Para comprobar la versión compilada:

```sh
npm run build
npm run preview -- --port 4173
```

Abre <http://127.0.0.1:4173/>. `npm run build` genera una compilación de revisión; no la publiques sin pasar antes la comprobación de derechos:

```sh
npm run build:release
```

El paso de publicación termina con error si algún recurso carece de autorización vigente. Consulta [procedencia y derechos](content/asset-provenance.json) y el [aviso de derechos](NOTICE.md).

## La visita

- **Exploración libre:** elige un personaje y recorre el museo. En escritorio, usa WASD para moverte, el ratón para mirar y Esc para liberar el puntero. En pantallas táctiles, usa el control de movimiento y arrastra para mirar.
- **Interacción:** apunta a una obra u objeto cercano y pulsa E, haz clic o toca el punto central para abrir fichas y activar elementos interactivos.
- **Recorrido guiado:** sigue los capítulos **Música**, **Abstracción**, **Mujeres** y **Luces**. El plano permite consultar las obras y desplazarse por el museo.
- **Accesibilidad y diagnóstico:** desde los ajustes puedes cambiar el momento del día; la ayuda incluye preferencias de movimiento y diagnóstico gráfico.

## Estructura del repositorio

```text
.
├── .github/                 Automatización de CI y plantilla de pull request
├── authoring/               Scripts Blender para crear y preparar recursos
├── content/                 Manifiesto de procedencia y derechos
├── docs/                    Guías técnicas, decisiones, diagramas e informes
├── museum/
│   ├── editorial/           Catálogo y experiencia editorial
│   ├── visit/               Navegación, controles y visita interactiva
│   ├── world/               Edificio, iluminación y objetos 3D
│   └── diagnostics/         Diagnóstico y pruebas de renderizado
├── public/                  Recursos servidos sin transformación por Vite
├── scripts/                 Validación, publicación y benchmarks
├── src/
│   ├── data/                Catálogo de obras
│   ├── assets/              Medios y recursos de la colección
│   └── js/, css/            Prototipo de la edición anterior
└── tests/e2e/               Pruebas de navegador con Playwright
```

La aplicación vigente se inicia en `museum/main.tsx`; el catálogo se mantiene en `src/data/artworks.json`. Los archivos heredados de `src/js/` y `src/css/` no son el punto de entrada de la aplicación actual. Consulta el [índice de documentación](docs/README.md) antes de usar los documentos de la edición anterior como referencia técnica.

## Comprobaciones

```sh
npm run validate       # Catálogo, derechos, sintaxis y entrada estática
npm run lint           # ESLint
npm run format         # Comprueba el formato de los archivos mantenidos
npm run build          # TypeScript y compilación de revisión
npx playwright install chromium
npm run test:e2e       # Pruebas en Chromium de escritorio y móvil
npm test               # validate, lint y test:e2e
```

Las pruebas E2E construyen la aplicación y la sirven en una subruta local. Si el puerto 8180 ya está en uso, selecciona otro con `PLAYWRIGHT_PORT=8765 npm run test:e2e`. Los benchmarks de hardware y la prueba térmica en teléfono están documentados en [scripts/museum-benchmark/README.md](scripts/museum-benchmark/README.md).

## Documentación y contribuciones

- [Índice de documentación](docs/README.md)
- [Guía para colaborar](CONTRIBUTING.md)
- [Decisiones de ingeniería y arquitectura](docs/18-engineering-decisions.md)
- [Guía de mantenimiento](docs/17-maintenance-guide.md)
- [Pruebas y validación](docs/12-testing-and-validation.md)
- [Visión curatorial](docs/curatorial-vision.md)

La obra artística y los recursos culturales no forman parte de la licencia MIT del software. Consulta [LICENSE](LICENSE) y [NOTICE.md](NOTICE.md) antes de reutilizar código o medios.
