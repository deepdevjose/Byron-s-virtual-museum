# Testing and Validation

This document describes the commands configured in the repository and what they check. Automated coverage does not replace visual review or testing on physical devices.

## Requirements

- Node.js 22.12 or later in the 22.x release line, and npm.
- Playwright Chromium for E2E tests: `npx playwright install chromium`.

Install reproducible dependencies with `npm ci`.

## Commands

| Command                 | Checks                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------- |
| `npm run validate`      | Artwork catalog, provenance manifest, script syntax, and static entry point.        |
| `npm run lint`          | Repository ESLint rules.                                                            |
| `npm run format`        | Formatting of files explicitly maintained by the project.                           |
| `npm run build`         | TypeScript check and Vite review build.                                             |
| `npm run test:e2e`      | Builds and runs Playwright flows in desktop and mobile Chromium projects.           |
| `npm test`              | Runs `validate`, `lint`, and `test:e2e`.                                            |
| `npm run build:release` | Validates provenance for public distribution and builds only if rights checks pass. |

For a complete check before proposing changes:

```sh
npm run validate
npm run lint
npm run format
npm run build
npx playwright install chromium
npm run test:e2e
```

The E2E suite also builds the application and serves it under `/museo/`, helping detect asset paths that would fail when deployed under a subpath.

Playwright uses port 8180 by default. If that port is already in use, choose another without stopping the existing service:

```sh
PLAYWRIGHT_PORT=8765 npm run test:e2e
```

## Validation Coverage

`npm run validate` combines four checks:

1. `scripts/validate-artworks.js` validates the catalog JSON, fields, IDs, coordinates, and asset references.
2. `scripts/release/provenance.mjs` checks the inventory, locations, hashes, and relationships between assets and their provenance. With `npm run build:release`, it also blocks the release of assets without current authorization for that use.
3. `scripts/check-js-syntax.js` checks the syntax of selected JavaScript scripts.
4. `scripts/smoke-test.js` checks the essential page entry points.

Browser tests live in `tests/e2e/`. Playwright configures desktop Chromium and a mobile viewport. When adding coverage, exercise observable user behavior and avoid relying on rendering internals that do not represent expected behavior.

## Limitations and Manual Review

- The project does not emulate every browser, GPU, or physical device.
- Mobile emulation checks controls and viewport dimensions; it does not replace thermal, battery, audio, or performance tests on real phones.
- Benchmark results are comparable only when device, browser, quality, resolution, power state, cache, and protocol are consistent.
- Provenance checks validate the manifest and its recorded evidence; they do not replace legal advice or grant rights.
- Automated tests cannot determine whether the artistic presentation, labels, and lighting are curatorially correct.

For visual acceptance or performance measurements, see [engineering decisions](18-engineering-decisions.md) and the [benchmark protocol](../scripts/museum-benchmark/README.md).
