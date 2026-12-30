# Maintenance Guide

This guide describes the current application. Vite-served code lives under `museum/`; see the [documentation index](README.md) to distinguish these references from historical reports.

## Local Workflow

Requires Node.js 22.12 or later in the 22.x release line. Install dependencies with `npm ci` and start the development server:

```sh
npm run dev
```

Vite serves the application at <http://127.0.0.1:8000/>. To inspect a compiled build:

```sh
npm run build
npm run preview -- --port 4173
```

The review build does not verify permission for public release. Before distributing it, run `npm run build:release`; this checks the provenance manifest and stops the build if assets lack authorization.

## Code Map

| Path                            | Responsibility                                                     |
| ------------------------------- | ------------------------------------------------------------------ |
| `museum/main.tsx`               | Application entry point.                                           |
| `museum/editorial/`             | Catalog, landing page, biography, and editorial interface.         |
| `museum/visit/`                 | Visitor controls, movement, interactions, and guided tour.         |
| `museum/world/`                 | Building, spatial layout, materials, lighting, and objects.        |
| `museum/diagnostics/`           | Graphics diagnostics and rendering fixture.                        |
| `src/data/artworks.json`        | Curatorial records and media paths.                                |
| `src/assets/` and `public/`     | Visual, audio, and other site assets.                              |
| `content/asset-provenance.json` | Provenance, permissions, and relationships for distributed assets. |
| `authoring/`                    | Python scripts for generating and preparing architectural assets.  |
| `scripts/`                      | Validation, release, and benchmark tools.                          |
| `tests/e2e/`                    | Automated Playwright tests.                                        |

`src/js/` and `src/css/` preserve code from the previous edition; they are not entry modules for the current application. Do not use them as behavior references without first confirming that a change actually affects that prototype.

## Updating the Catalog and Media

1. Edit the relevant record in `src/data/artworks.json`, preserving stable IDs and the schema used by other artworks.
2. To change an artwork's position, review `museum/world/observations.ts` and `museum/world/groundPlan.ts`; curatorial data and spatial layout have separate responsibilities.
3. Keep image and audio paths consistent with existing files. For local media, update `content/asset-provenance.json` with the source, rights holder, license, permitted uses, review information, and SHA-256 hash where applicable.
4. Run `npm run validate`. It detects broken references, hash mismatches, inconsistent relationships, and incomplete rights data.
5. If the change affects an interaction, add or update a test in `tests/e2e/` and run `npm run test:e2e`.

Do not treat `npm run build` as authorization to publish. The review build may include assets with pending permissions; `npm run build:release` enforces the release check.

## Creating or Preparing Architecture

Scripts in `authoring/` generate and prepare the building and its light maps. Reproducing this workflow requires Blender and the external dependencies listed in the scripts and in [engineering decisions](18-engineering-decisions.md). Visually review the results and validate the build before accepting changes to generated assets.

## Recommended Checks

```sh
npm run validate
npm run lint
npm run format
npm run build
npx playwright install chromium
npm run test:e2e
```

`npm test` combines validation, linting, and E2E tests. `npm run format` checks the documents and scripts explicitly maintained by the project. For performance measurements, follow the [benchmark protocol](../scripts/museum-benchmark/README.md) and record the device, browser, quality profile, and power conditions.
