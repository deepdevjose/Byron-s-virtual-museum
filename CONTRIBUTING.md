# Contributing

Thank you for helping improve the Byron Gálvez Virtual Museum. Changes should preserve the existing experience, respect the provenance of cultural assets, and be verifiable locally.

## Set Up Your Environment

1. Install Node.js 22.12 or later in the 22.x release line.
2. Clone the repository and install dependencies with `npm ci`.
3. To work on the interface, run `npm run dev` and open <http://127.0.0.1:8000/>.
4. To run E2E tests, install Chromium with `npx playwright install chromium`.

## Propose a Change

1. Create a branch from the current `main` branch.
2. Keep the change focused and follow existing code conventions.
3. Update the documentation when behavior, architecture, or workflow changes.
4. Run the relevant checks before opening a pull request:

    ```sh
    npm run validate
    npm run lint
    npm run format
    npm run build
    npm run test:e2e
    ```

5. In the pull request, describe the problem, solution, checks performed, and any remaining limitations. Include screenshots when the change affects the interface.

## Artwork and Asset Changes

- Artwork records are in `src/data/artworks.json`; spatial assignments are in `museum/world/observations.ts` and the floor plan is in `museum/world/groundPlan.ts`.
- Register every asset and its authorization status in `content/asset-provenance.json`. Follow the existing provenance format and relationships; do not publish assets with pending or expired permissions.
- Run `npm run validate` after changing the catalog or media. The release check is `npm run build:release`; a regular build does not authorize distribution.
- Do not copy or add third-party media without verifying ownership, license, attribution, and permitted uses. See [NOTICE.md](NOTICE.md).

## Test Scope

Use `npm run validate` to check the catalog, provenance, syntax, and static entry point; `npm run lint` and `npm run format` for code quality and formatting; `npm run build` for types and compilation; and `npm run test:e2e` for desktop and mobile browser flows. See [testing and validation](docs/12-testing-and-validation.md) for details.
