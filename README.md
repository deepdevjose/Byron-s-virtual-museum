# Byron Gálvez Virtual Museum

A Spanish-language virtual museum dedicated to the work of Byron Gálvez. The experience combines a curated collection, free 3D exploration, and a guided tour through the building, with controls adapted for desktop and touch devices.

> **Publication status:** this repository contains collection media for development and evaluation. Public release is blocked until current authorization is available for every asset. See [NOTICE.md](NOTICE.md) and the [asset provenance manifest](content/asset-provenance.json).

## Getting Started

### Requirements

- Node.js 22.12 or later in the 22.x release line.
- npm, included with Node.js.
- Chromium installed through Playwright to run browser tests.

### Local Development

```sh
npm ci
npm run dev
```

Open <http://127.0.0.1:8000/>. If port 8000 is occupied, choose another port with `npm run dev -- --port 8001`.

To inspect a compiled build:

```sh
npm run build
npm run preview -- --port 4173
```

Open <http://127.0.0.1:4173/>. `npm run build` creates a review build; do not publish it without first running the rights check:

```sh
npm run build:release
```

The release command exits with an error if any asset lacks current authorization. See [asset provenance and rights](content/asset-provenance.json) and the [rights notice](NOTICE.md).

## The Visit

- **Free exploration:** choose a character and explore the museum. On desktop, use WASD to move, the mouse to look around, and Esc to release the pointer. On touch screens, use the movement control and drag to look around.
- **Interactions:** aim at a nearby artwork or object and press E, click, or tap the center point to open artwork details and activate interactive objects.
- **Guided tour:** follow the chapters **Music**, **Abstraction**, **Women**, and **Light**. Use the floor plan to browse artworks and move through the museum.
- **Accessibility and diagnostics:** adjust the time of day in settings; navigation help includes motion preferences and graphics diagnostics.

## Repository Structure

```text
.
├── .github/                 CI automation and pull request template
├── authoring/               Blender scripts for creating and preparing assets
├── content/                 Asset provenance and rights manifest
├── docs/                    Technical guides, decisions, diagrams, and reports
├── museum/
│   ├── editorial/           Catalog and editorial experience
│   ├── visit/               Navigation, controls, and interactive visit
│   ├── world/               Building, lighting, and 3D objects
│   └── diagnostics/         Graphics diagnostics and rendering tests
├── public/                  Assets served directly by Vite
├── scripts/                 Validation, release, and benchmark tools
├── src/
│   ├── data/                Artwork catalog
│   ├── assets/              Collection media and assets
│   └── js/, css/            Previous-edition prototype
└── tests/e2e/               Playwright browser tests
```

The current application starts at `museum/main.tsx`; the catalog is maintained in `src/data/artworks.json`. The legacy files under `src/js/` and `src/css/` are not entry points for the current application. See the [documentation index](docs/README.md) before using previous-edition documents as implementation references.

## Checks

```sh
npm run validate       # Catalog, rights, syntax, and static entry point
npm run lint           # ESLint
npm run format         # Check formatting of maintained files
npm run build          # TypeScript and review build
npx playwright install chromium
npm run test:e2e       # Desktop and mobile Chromium tests
npm test               # validate, lint, and test:e2e
```

E2E tests build the application and serve it under a local subpath. If port 8180 is already in use, choose another with `PLAYWRIGHT_PORT=8765 npm run test:e2e`. Hardware benchmarks and the mobile thermal test are documented in [scripts/museum-benchmark/README.md](scripts/museum-benchmark/README.md).

## Documentation and Contributions

- [Documentation index](docs/README.md)
- [Contribution guide](CONTRIBUTING.md)
- [Engineering and architecture decisions](docs/18-engineering-decisions.md)
- [Maintenance guide](docs/17-maintenance-guide.md)
- [Testing and validation](docs/12-testing-and-validation.md)
- [Curatorial vision](docs/curatorial-vision.md)

The artworks and cultural assets are not covered by the software's MIT license. Consult [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md) before reusing code or media.
