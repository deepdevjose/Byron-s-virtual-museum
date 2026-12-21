# Pruebas y validación

Este documento describe los comandos configurados en el repositorio y lo que comprueban. La cobertura automatizada no reemplaza la revisión visual ni las pruebas en dispositivos físicos.

## Requisitos

- Node.js 22.12 o posterior de la rama 22 y npm.
- Chromium de Playwright para las pruebas E2E: `npx playwright install chromium`.

Instala dependencias reproducibles con `npm ci`.

## Comandos

| Comando                 | Comprueba                                                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `npm run validate`      | Catálogo de obras, manifiesto de procedencia, sintaxis de scripts y montaje estático.              |
| `npm run lint`          | Reglas ESLint del repositorio.                                                                     |
| `npm run format`        | Formato de los archivos mantenidos explícitamente por el proyecto.                                 |
| `npm run build`         | Comprobación TypeScript y compilación Vite de revisión.                                            |
| `npm run test:e2e`      | Compila y ejecuta los flujos Playwright en proyectos Chromium de escritorio y móvil.               |
| `npm test`              | Ejecuta `validate`, `lint` y `test:e2e`.                                                           |
| `npm run build:release` | Valida la procedencia para distribución pública y compila solo si pasan los controles de permisos. |

Para una comprobación completa antes de proponer cambios:

```sh
npm run validate
npm run lint
npm run format
npm run build
npx playwright install chromium
npm run test:e2e
```

La suite E2E también ejecuta una compilación y abre el sitio bajo `/museo/`, lo que ayuda a detectar rutas de recursos que fallarían en un despliegue bajo subruta.

Playwright usa el puerto 8180 por defecto. Si ya está ocupado, elige otro sin detener el servicio existente:

```sh
PLAYWRIGHT_PORT=8765 npm run test:e2e
```

## Cobertura de validación

`npm run validate` reúne cuatro comprobaciones:

1. `scripts/validate-artworks.js` valida el JSON del catálogo, campos, IDs, coordenadas y referencias a recursos.
2. `scripts/release/provenance.mjs` comprueba el inventario, las ubicaciones, los hashes y la relación de cada recurso con su procedencia. En `npm run build:release` también bloquea la publicación de recursos sin autorización vigente para ese uso.
3. `scripts/check-js-syntax.js` comprueba la sintaxis de los scripts JavaScript seleccionados.
4. `scripts/smoke-test.js` comprueba los elementos esenciales de la página de entrada.

Las pruebas de navegador están en `tests/e2e/`. Playwright configura Chromium de escritorio y un viewport móvil. Para añadir cobertura, reproduce una interacción de usuario observable y evita depender de detalles internos de renderizado que no representen el comportamiento esperado.

## Límites y revisión manual

- El proyecto no simula todos los navegadores, GPU ni dispositivos físicos.
- La emulación móvil verifica controles y dimensiones; no sustituye pruebas térmicas, de batería, audio o rendimiento en teléfonos reales.
- Los resultados de benchmarks solo son comparables si se conservan equipo, navegador, calidad, resolución, alimentación, caché y protocolo.
- Las comprobaciones de procedencia validan el manifiesto y sus evidencias registradas; no sustituyen el asesoramiento legal ni conceden derechos.
- La suite automatizada no determina si la presentación artística, las cartelas y la iluminación son curatorialmente correctas.

Para una aceptación visual o medición de rendimiento, consulta [las decisiones de ingeniería](18-engineering-decisions.md) y el [protocolo de benchmarks](../scripts/museum-benchmark/README.md).
