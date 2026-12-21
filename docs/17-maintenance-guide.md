# Guía de mantenimiento

Esta guía describe la aplicación vigente. El código ejecutado por Vite está bajo `museum/`; consulta [el índice de documentación](README.md) para distinguir estas referencias de los informes históricos.

## Flujo de trabajo local

Requiere Node.js 22.12 o posterior de la rama 22. Instala dependencias con `npm ci` y arranca el servidor de desarrollo:

```sh
npm run dev
```

Vite sirve la aplicación en <http://127.0.0.1:8000/>. Para comprobar la versión compilada:

```sh
npm run build
npm run preview -- --port 4173
```

La compilación de revisión no comprueba el permiso para publicación pública. Antes de distribuirla, usa `npm run build:release`, que comprueba el manifiesto de procedencia y detiene la compilación si hay recursos no autorizados.

## Mapa del código

| Ruta                            | Responsabilidad                                                     |
| ------------------------------- | ------------------------------------------------------------------- |
| `museum/main.tsx`               | Punto de entrada de la aplicación.                                  |
| `museum/editorial/`             | Catálogo, portada, biografía e interfaz editorial.                  |
| `museum/visit/`                 | Controles, movimiento, interacción y recorrido del visitante.       |
| `museum/world/`                 | Edificio, distribución espacial, materiales, iluminación y objetos. |
| `museum/diagnostics/`           | Diagnósticos gráficos y fixture de comparación.                     |
| `src/data/artworks.json`        | Registros curatoriales y rutas de los medios.                       |
| `src/assets/` y `public/`       | Recursos visuales, sonoros y otros recursos del sitio.              |
| `content/asset-provenance.json` | Procedencia, permisos y relaciones de los recursos distribuidos.    |
| `authoring/`                    | Scripts Python para generar y preparar recursos arquitectónicos.    |
| `scripts/`                      | Validación, publicación y benchmarks.                               |
| `tests/e2e/`                    | Pruebas automatizadas con Playwright.                               |

`src/js/` y `src/css/` conservan código de la edición anterior; no son los módulos de entrada de la aplicación vigente. No los uses como referencia de comportamiento sin confirmar antes que el cambio realmente afecta a ese prototipo.

## Actualizar el catálogo y los medios

1. Edita el registro correspondiente en `src/data/artworks.json`, preservando IDs estables y el esquema ya usado por las demás obras.
2. Para cambiar la ubicación o colocación de una obra, revisa `museum/world/observations.ts` y `museum/world/groundPlan.ts`; los datos curatoriales y el diseño espacial cumplen funciones distintas.
3. Mantén las rutas de imágenes y audio coherentes con los archivos existentes. Para los medios locales, actualiza el manifiesto `content/asset-provenance.json` con fuente, titularidad, licencia, usos permitidos, revisión y hash SHA-256 cuando corresponda.
4. Ejecuta `npm run validate`. Esta comprobación detecta referencias rotas, hashes incorrectos, relaciones inconsistentes y datos de derechos incompletos.
5. Si el cambio afecta una interacción, añade o ajusta una prueba en `tests/e2e/` y ejecuta `npm run test:e2e`.

No uses `npm run build` como autorización de publicación. La compilación abierta de revisión puede incluir medios con permisos pendientes; `npm run build:release` aplica el bloqueo correspondiente.

## Crear o preparar arquitectura

Los scripts de `authoring/` generan y preparan el edificio y sus mapas de iluminación. Para reproducir el flujo se requieren Blender y las dependencias externas indicadas en los propios scripts y en [las decisiones de ingeniería](18-engineering-decisions.md). Revisa el resultado visualmente y valida la compilación antes de aceptar cambios en recursos generados.

## Comprobaciones recomendadas

```sh
npm run validate
npm run lint
npm run format
npm run build
npx playwright install chromium
npm run test:e2e
```

`npm test` reúne la validación, el lint y las pruebas E2E. `npm run format` verifica los documentos y scripts mantenidos explícitamente por el proyecto. Para mediciones de rendimiento, sigue el protocolo de [benchmarks](../scripts/museum-benchmark/README.md) y registra el equipo, navegador, perfil de calidad y condiciones de energía.
