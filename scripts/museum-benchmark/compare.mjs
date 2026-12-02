/* global window, document */
import process from 'node:process';
import console from 'node:console';
// Run with node scripts/museum-benchmark/compare.mjs [--quick] [--headed] [--out=/tmp/results.json].
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir, cpus, release, platform } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { build, preview } from 'vite';
import { chromium } from 'playwright';

const flag = (name) => process.argv.includes('--' + name);
const value = (name, fallback) =>
    process.argv
        .find((arg) => arg.startsWith('--' + name + '='))
        ?.split('=')
        .slice(1)
        .join('=') || fallback;
const quick = flag('quick');
const readAc = () =>
    readFile('/sys/class/power_supply/AC/online', 'utf8')
        .then((value) => (value.trim() === '1' ? 'AC' : 'battery'))
        .catch(() => null);
const initialPower = await readAc();
const outDir = await mkdtemp(join(tmpdir(), 'museum-host-bench-'));
const output = value('out', join(outDir, 'results.json'));
const bundle = {
    configFile: false,
    root: process.cwd(),
    base: '/',
    publicDir: false,
    logLevel: 'error',
    build: { outDir, assetsInlineLimit: 0, rollupOptions: { input: resolve('museum/diagnostics/bench.html') } },
};
await build(bundle);
const server = await preview({ ...bundle, preview: { host: '127.0.0.1', port: 0 } });
const port = server.httpServer.address().port;
const results = [];
const browserOptions = {
    headless: !flag('headed'),
    channel: 'chromium',
    args: flag('software') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
};
let browser;
try {
    browser = await chromium.launch(browserOptions);
    for (const host of ['native', 'r3f']) {
        const context = await browser.newContext({
            viewport: { width: quick ? 960 : 1920, height: quick ? 540 : 1080 },
            deviceScaleFactor: 1,
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.goto(
            'http://127.0.0.1:' + port + '/museum/diagnostics/bench.html?host=' + host + '&profile=balanced',
        );
        await page.waitForFunction(
            () => document.documentElement.dataset.ready || document.documentElement.dataset.error,
            {},
            { timeout: 30000 },
        );
        assert.equal(await page.locator('html').getAttribute('data-error'), null);
        // Both hosts share model and coordinates; verify each UI and picking path actually works.
        await page.locator('#pause').click();
        assert((await page.evaluate(() => window.bench.view())).paused);
        await page.locator('#inspect').click();
        assert((await page.evaluate(() => window.bench.view())).zoomed);
        await page.locator('#inspect').click();
        const point = await page.evaluate(() => window.bench.centerArtwork());
        await page.mouse.click(point.x, point.y);
        assert((await page.evaluate(() => window.bench.view())).zoomed, '3D artwork inspection');
        await page.locator('#inspect').click();
        await page.evaluate(() => {
            window.bench.replace(0.18);
            window.bench.replace(0.73);
        });
        await page.waitForFunction(() => window.bench.view().progress === 0.73);
        assert.equal((await page.evaluate(() => window.bench.view())).interruptedDestinations, 1);
        await page.locator('#pause').click();
        assert.equal((await page.evaluate(() => window.bench.view())).paused, false);
        for (let n = 0; n < 5; n++) await page.evaluate(() => window.bench.cycle());
        const data = await page.evaluate((flag) => window.bench.measure(flag), quick);
        const stable = data.lifecycle.slice(1);
        assert(
            stable.every((row) => row.geometries === stable[0].geometries && row.textures === stable[0].textures),
            'steady geometry/texture counts',
        );
        assert.equal(errors.length, 0, errors.join('\n'));
        results.push(data);
        console.log(
            host,
            data.diagnostics.gpu.renderer,
            data.runs.map((r) => ({ fps: r.fps, p95Ms: r.p95Ms })),
        );
        await context.close();
    }
} finally {
    await browser?.close();
    await new Promise((done) => server.httpServer.close(done));
}
let machine = null;
if (platform() === 'linux') {
    machine = await readFile('/sys/class/dmi/id/product_name', 'utf8')
        .then((s) => s.trim())
        .catch(() => null);
}
const sourceSHA256 = {};
for (const path of [
    'museum/diagnostics/fixture.glb',
    'museum/diagnostics/bench.tsx',
    'museum/diagnostics/gpu.ts',
    'package-lock.json',
]) {
    sourceSHA256[path] = createHash('sha256')
        .update(await readFile(path))
        .digest('hex');
}
const result = {
    hardware: {
        cpu: cpus()[0]?.model,
        machine,
        initialPower,
        power: await readAc(),
        platform: platform(),
        kernel: release(),
    },
    sourceSHA256,
    fixture:
        'Blender GLB with identical controls and route. Shared imperative draw path versus R3F canvas and primitive host.',
    scope: quick
        ? 'Quick diagnostic, unsuitable for target certification.'
        : 'Control scene only. Device acceptance requires the actual museum route.',
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    recorded: new Date().toISOString(),
    quick,
    viewport: quick ? [960, 540] : [1920, 1080],
    deviceScaleFactor: 1,
    results,
};
await writeFile(output, JSON.stringify(result, null, 2));
console.log(output);
