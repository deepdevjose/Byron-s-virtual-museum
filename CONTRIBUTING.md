# Guía para colaborar

Gracias por ayudar a mejorar el Museo Virtual Byron Gálvez. Los cambios deben mantener la experiencia existente, respetar la procedencia de los recursos culturales y poder verificarse localmente.

## Preparar el entorno

1. Instala Node.js 22.12 o posterior de la rama 22.
2. Clona el repositorio e instala las dependencias con `npm ci`.
3. Para trabajar en la interfaz, ejecuta `npm run dev` y abre <http://127.0.0.1:8000/>.
4. Para pruebas E2E, instala Chromium con `npx playwright install chromium`.

## Proponer un cambio

1. Crea una rama desde la versión actual de `main`.
2. Mantén el cambio enfocado y conserva las convenciones del código existente.
3. Actualiza la documentación si cambia el comportamiento, la arquitectura o el flujo de trabajo.
4. Ejecuta las comprobaciones pertinentes antes de abrir un pull request:

    ```sh
    npm run validate
    npm run lint
    npm run format
    npm run build
    npm run test:e2e
    ```

5. En el pull request, describe el problema, la solución, las comprobaciones ejecutadas y cualquier limitación pendiente. Incluye capturas si el cambio modifica la interfaz.

## Cambios en obras y recursos

- Los datos curatoriales de las obras están en `src/data/artworks.json`; la asignación espacial está en `museum/world/observations.ts` y el plano en `museum/world/groundPlan.ts`.
- Registra cada medio y su estado de autorización en `content/asset-provenance.json`. Sigue el formato y las relaciones de procedencia existentes; no publiques recursos con permisos pendientes o vencidos.
- Ejecuta `npm run validate` después de cambiar el catálogo o los medios. La comprobación de publicación es `npm run build:release`; una compilación normal no representa autorización para distribuir los recursos.
- No copies ni añadas medios de terceros sin verificar su titularidad, licencia, atribución y usos permitidos. Consulta [NOTICE.md](NOTICE.md).

## Alcance de las pruebas

Usa `npm run validate` para comprobar catálogo, procedencia, sintaxis y montaje estático; `npm run lint` y `npm run format` para calidad y formato; `npm run build` para tipos y compilación; y `npm run test:e2e` para flujos de navegador en escritorio y móvil. Consulta [pruebas y validación](docs/12-testing-and-validation.md) para más detalles.
