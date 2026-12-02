/* global window, document */
import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
import { createHash } from 'node:crypto';
// Measure an actual, already-served production preview on the workstation running this script.
import { chromium, firefox } from 'playwright';
import { writeFile, readFile, readdir } from 'node:fs/promises';
import { cpus, platform, release, tmpdir } from 'node:os';
import { join } from 'node:path';
const arg = (name, fallback) =>
    process.argv
        .find((s) => s.startsWith('--' + name + '='))
        ?.split('=')
        .slice(1)
        .join('=') ?? fallback;
const url = new URL(arg('url', 'http://127.0.0.1:4173/'));
const family = arg('browser', 'chromium');
const target = arg('target', 'intel');
const quality = arg('quality', target === 'rtx' ? 'high' : 'auto');
const output = arg('out', join(tmpdir(), 'museum-visit-' + target + '.json'));
url.searchParams.set('quality', quality);
url.searchParams.set('benchmark', '1');
if (
    !['chromium', 'firefox'].includes(family) ||
    !['intel', 'rtx'].includes(target) ||
    !['high', 'balanced', 'light', 'auto'].includes(quality)
)
    throw Error('Revisa los argumentos browser/target/quality.');
const host = async (p) =>
    readFile(p, 'utf8')
        .then((s) => s.trim())
        .catch(() => null);
async function systemConditions() {
    const paths = await readdir('/sys/class/thermal').catch(() => []);
    for (const name of paths.filter((path) => path.startsWith('thermal_zone'))) {
        const path = '/sys/class/thermal/' + name;
        if ((await host(path + '/type')) !== 'x86_pkg_temp') continue;
        const temp = Number.parseFloat((await host(path + '/temp')) ?? '');
        return {
            cpuPackageCelsius: Number.isFinite(temp) ? temp / 1000 : null,
            acOnline: await host('/sys/class/power_supply/AC/online'),
        };
    }
    return { cpuPackageCelsius: null, acOnline: await host('/sys/class/power_supply/AC/online') };
}
const initialConditions = await systemConditions();
const headed = !process.argv.includes('--headless');
const browser = await (family === 'chromium' ? chromium : firefox).launch({
    headless: !headed,
    ...(family === 'chromium' ? { channel: 'chromium' } : {}),
});
try {
    const page = await browser.newPage({
        viewport: { width: 1920, height: 1080 },
        deviceScaleFactor: 1,
        reducedMotion: 'reduce',
    });
    const errors = [];
    const assets = new Map();
    page.on('response', (response) => {
        const path = new URL(response.url()).pathname;
        if (response.ok() && /(?:\.(?:glb|exr|ktx2)$|\/(?:index|Visit)-[\w-]+\.js$)/.test(path))
            assets.set(path, response);
    });
    const matchesTarget = (name) =>
        target === 'rtx' ? /5070\s*Ti/i.test(name) : /Intel/i.test(name) && !/swiftshader|llvmpipe/i.test(name);

    page.on('pageerror', (e) => errors.push(e.message));
    let network = 'Nativa, velocidad desconocida';
    if (family === 'chromium') {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        await cdp.send('Network.emulateNetworkConditions', {
            offline: false,
            latency: 100,
            downloadThroughput: 1_500_000,
            uploadThroughput: 1_500_000,
        });
        network = 'CDP, 12 Mbps, 100 ms, caché fría';
    }
    await page.goto(url.href);
    await page.getByRole('button', { name: 'Explorar museo' }).click();
    await page.waitForFunction(
        () =>
            document.querySelector('canvas[aria-label^="Vista del museo"]') ||
            document.querySelector('.visit [role="alert"]'),
    );
    const active = await page.evaluate(() => {
        const gl = document.querySelector('canvas[aria-label^="Vista del museo"]')?.getContext('webgl2');
        if (!gl) return { backend: null, name: null };
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return { backend: 'webgl2', name: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null };
    });
    if (active.backend !== 'webgl2' || (active.name && !matchesTarget(active.name)))
        throw Error('Backend/adaptador inesperado: ' + JSON.stringify(active));
    await page.waitForFunction(
        () => window.museumBenchmark || window.museumBenchmarkError || document.querySelector('.visit [role="alert"]'),
        null,
        { timeout: 210_000 },
    );
    const failure = await page.locator('.visit [role="alert"]').allTextContents();
    if (failure.length) throw Error(failure.join(' '));
    const { result, error } = await page.evaluate(() => ({
        result: window.museumBenchmark,
        error: window.museumBenchmarkError,
    }));
    if (error) throw Error(error);
    const renderer = result.diagnostics.gpu.renderer || '';
    const genericLabel = /or similar|generic/i.test(renderer);
    const corroboratedByBrowser = !genericLabel && matchesTarget(renderer);
    const assetsSHA256 = {};
    for (const [path, response] of assets)
        assetsSHA256[path] = createHash('sha256')
            .update(await response.body())
            .digest('hex');
    const metadata = {
        assetsSHA256,
        target,
        corroboratedByBrowser,
        genericLabel,
        quality,
        renderer,
        network,
        headed,
        viewportCSS: [1920, 1080],
        os: platform(),
        kernel: release(),
        cpu: cpus()[0]?.model,
        machine: await host('/sys/class/dmi/id/product_name'),
        powerAndTemperature: { start: initialConditions, end: await systemConditions() },
        rawBrowserErrors: errors,
        browser: family,
        version: browser.version(),
        recorded: new Date().toISOString(),
    };
    await writeFile(output, JSON.stringify({ metadata, ...result }, null, 2));
    console.log(
        output,
        metadata,
        result.runs.map(({ fps, p95Ms }) => ({ fps, p95Ms })),
    );
} finally {
    await browser.close();
}
