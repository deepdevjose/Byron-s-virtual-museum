import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('la introducción puede saltarse con el teclado y se recuerda durante la sesión', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    const skip = page.getByRole('button', { name: 'Saltar introducción' });
    await skip.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Explorar museo' })).toBeVisible();
    await expect(skip).toHaveCount(0);
});

test('colección editorial sin inicializar WebGL, ficha y foco', async ({ page, isMobile }) => {
    const sceneRequests = [];
    page.on('request', (req) => {
        if (/\.(?:glb|ktx2|exr)(?:\?|$)/.test(req.url())) sceneRequests.push(req.url());
    });
    await page.goto('./');
    const details = page.getByRole('button', { name: 'Ver ficha de Velitas' });
    await details.click();
    await expect(page.getByRole('dialog')).toContainText('Velitas');
    await page.keyboard.press('Escape');
    await expect(details).toBeFocused();
    if (isMobile) await page.getByRole('button', { name: /Menú/ }).click();
    await page.getByRole('link', { name: 'Obras', exact: true }).click();
    await expect(page.locator('.ed-work')).toHaveCount(29);
    expect(sceneRequests).toEqual([]);
});

test('visita guiada desde la plaza, seis salas de planta baja y ficha de una obra', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('./#recorrido');
    await page.getByRole('button', { name: /Comenzar recorrido/ }).click();
    const location = page.locator('.visit__location');
    await expect(location).toContainText('Plaza de acceso');
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
    await expect(location).toContainText('Vestíbulo');
    await page.getByRole('button', { name: 'Hojear las fotografías de Byron' }).click();
    const easel = page.getByRole('region', { name: 'Caballete fotográfico de Byron Gálvez' });
    await expect(easel.getByRole('heading')).toHaveText('Retrato de Byron Gálvez');
    await easel.getByRole('button', { name: 'Sobre Byron' }).click();
    const tribute = page.getByRole('dialog', { name: 'Byron Gálvez' });
    await expect(tribute.locator('figcaption')).toHaveText('Retrato de Byron Gálvez');
    await tribute.getByRole('button', { name: 'Cerrar' }).click();
    await easel.getByRole('button', { name: 'Dejar el caballete' }).click();
    await page.getByRole('button', { name: 'Plano', exact: true }).click();

    const plan = page.getByRole('dialog', { name: 'Plano del museo' });
    const artworks = plan.getByRole('region', { name: 'Obras en exposición' }).getByRole('button');
    const catalogue = JSON.parse(readFileSync(new URL('../../src/data/artworks.json', import.meta.url), 'utf8'));
    expect((await artworks.allTextContents()).sort()).toEqual(catalogue.map(({ title }) => title).sort());
    for (const title of [
        'Abstracción y materia',
        'La figura humana',
        'Luz y movimiento',
        'Escultura y volumen',
        'Arte público',
        'Legado',
    ]) {
        await plan.getByRole('link', { name: 'Ir a ' + title, exact: true }).click();
        await expect(location).toContainText(title);
        await expect(location).toContainText('Planta baja');
        if (title !== 'Legado') await page.getByRole('button', { name: 'Plano', exact: true }).click();
    }
    await expect(page.getByRole('button', { name: 'Siguiente', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Plano', exact: true }).click();
    await expect(plan.locator('circle.you')).toHaveCount(1);
    await plan.getByRole('button', { name: 'Violoncello', exact: true }).click();
    await expect(page.locator('.ed-dialog[open]')).toContainText('Violoncello');
    await page.keyboard.press('Escape');
    await expect(location).toContainText('Legado');
    await page.getByRole('button', { name: 'Salir', exact: true }).click();
    await expect(page.getByRole('button', { name: /Comenzar recorrido/ })).toBeVisible();
    expect(errors).toEqual([]);
});

test('el momento del día se puede fijar, recordar y devolver al ciclo automático', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Explorar museo' }).click();
    const settings = page.getByRole('button', { name: 'Ajustes', exact: true });
    const moment = page.getByRole('combobox', { name: 'Momento del día' });
    await settings.click();
    await expect(moment).toHaveValue('auto');
    for (const label of ['Día', 'Tarde', 'Noche']) {
        await moment.selectOption({ label });
        await expect(moment.locator('option:checked')).toHaveText(label);
    }
    await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await page.reload();
    await page.getByRole('button', { name: 'Explorar museo' }).click();
    await settings.click();
    await expect(moment).toHaveValue('night');
    await moment.selectOption({ label: 'Ciclo automático' });
    await expect(page.getByRole('dialog')).toContainText('seis minutos');
});

test('recuperación tras un fallo de carga real del edificio', async ({ page, isMobile }) => {
    await page.route('**/*.glb', (route) => route.abort());
    await page.goto('./');
    await page.getByRole('button', { name: /Explorar museo/ }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await page.unroute('**/*.glb');
    let releaseModel;
    const resume = new Promise((resolve) => {
        releaseModel = resolve;
    });
    if (isMobile) {
        await page.route('**/*.glb', async (route) => {
            await resume;
            await route.continue();
        });
    }
    await page.getByRole('button', { name: 'Reintentar' }).click();
    if (isMobile) {
        try {
            await expect(page.getByRole('progressbar')).toBeVisible();
            const { width, height } = page.viewportSize();
            await page.setViewportSize({ width: height, height: width });
        } finally {
            releaseModel();
        }
    }
    await expect(page.locator('.visit__location')).toContainText('Plaza de acceso');
    if (isMobile) {
        const size = await page.locator('.visit canvas').boundingBox();
        expect(size.width).toBeGreaterThan(size.height);
    }
});

test('dos dedos controlan movimiento y mirada de forma independiente', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Entrada de pantalla táctil');
    await page.goto('./');
    await page.getByRole('button', { name: /Explorar museo/ }).click();
    const plan = page.getByRole('button', { name: 'Plano', exact: true });
    await plan.click();
    const start = Number(await page.locator('circle.you').getAttribute('cy'));
    await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
    const pad = await page.locator('.visit__pad').boundingBox();
    const canvas = await page.locator('.visit__canvas').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const move = { x: pad.x + pad.width / 2, y: pad.y + 6, id: 1 };
    const look = { x: canvas.width * 0.75, y: canvas.height * 0.5, id: 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [move] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [move, look] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [move, { ...look, x: look.x - 30 }] });
    await page.waitForTimeout(600);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await plan.click();
    expect(Number(await page.locator('circle.you').getAttribute('cy'))).toBeLessThan(start - 0.1);
});

test('la exploración libre cruza la entrada exterior y vuelve al patio desde una sala', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Teclado de escritorio');
    await page.goto('./');
    await page.getByRole('button', { name: /Explorar museo/ }).click();
    const location = page.locator('.visit__location');
    await expect(location).toContainText('Plaza de acceso');
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    try {
        await expect(location).toContainText('Vestíbulo', { timeout: 50_000 });
    } finally {
        await page.keyboard.up('KeyW');
        await page.keyboard.up('ShiftLeft');
    }
    await page.getByRole('button', { name: 'Plano', exact: true }).click();
    await page.getByRole('button', { name: 'La figura humana', exact: true }).click();
    await expect(location).toContainText('La figura humana');
    await page.keyboard.down('KeyS');
    try {
        await expect(location).toContainText('Vestíbulo', { timeout: 10000 });
    } finally {
        await page.keyboard.up('KeyS');
    }
});

test('una GPU no disponible conserva la colección editorial', async ({ page, isMobile }) => {
    await page.addInitScript(() => {
        const original = window.HTMLCanvasElement.prototype.getContext;
        window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            return type === 'webgl2' ? null : original.call(this, type, ...args);
        };
    });
    await page.goto('./');
    await page.getByRole('button', { name: /Explorar museo/ }).click();
    await expect(page.getByRole('alert')).toContainText('La visita 3D no está disponible');
    await page.getByRole('button', { name: 'Volver a la portada' }).click();
    if (isMobile) await page.getByRole('button', { name: /Menú/ }).click();
    await page.getByRole('link', { name: 'Obras', exact: true }).click();
    await expect(page.locator('.ed-work')).toHaveCount(29);
});

test('el recorrido tolera un adaptador enmascarado y permite recuperar el contexto', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Pérdida explícita del contexto de escritorio');
    await page.addInitScript(() => {
        const proto = window.WebGL2RenderingContext.prototype;
        const original = proto.getExtension;
        proto.getExtension = function (name) {
            return name === 'WEBGL_debug_renderer_info' ? null : original.call(this, name);
        };
    });
    await page.goto('./');
    await page.getByRole('button', { name: 'Explorar museo' }).click();
    await page.getByRole('button', { name: 'Ayuda de navegación' }).click();
    await page.getByRole('button', { name: 'Diagnóstico gráfico' }).click();
    const report = JSON.parse(await page.locator('.visit__dialog pre').innerText());
    expect(report.gpu.source).toBe('WebGL masked');
    expect(report.gpu.backend).toBe('webgl2');
    await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await page.locator('.visit canvas').evaluate((canvas) => {
        canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
    });
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.locator('.visit__location')).toContainText('Plaza de acceso');
});

test('el archivo fotográfico abre en planta alta y permite regresar a la sala de escultura', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto('./');
    await page.getByRole('button', { name: 'Explorar museo' }).click();
    const plan = page.getByRole('button', { name: 'Plano', exact: true });
    await plan.click();
    await page.getByRole('button', { name: 'Planta alta', exact: true }).click();
    await page.getByRole('button', { name: 'Ir al archivo fotográfico' }).click();
    await expect(page.locator('.visit__location')).toContainText('Planta alta');
    const photoButton = page.getByRole('button', { name: 'Ver fotografía de Byron Gálvez' });
    await photoButton.click();
    const viewer = page.getByRole('dialog', { name: 'Byron Gálvez' });
    const photos = viewer.getByRole('group', { name: 'Fotografías del artista' }).getByRole('button');
    await expect(photos).toHaveCount(4);
    for (const photo of await photos.all()) {
        await photo.click();
        await expect(photo).toHaveAttribute('aria-pressed', 'true');
        await expect(viewer.locator('figcaption')).toHaveText(await photo.getAttribute('aria-label'));
        await expect
            .poll(() => viewer.locator('figure img').evaluate((img) => img.complete && img.naturalWidth > 0))
            .toBe(true);
    }
    await viewer.getByRole('button', { name: 'Cerrar' }).click();
    const call = page.getByRole('button', { name: 'Llamar al ascensor' });
    const status = page.locator('.visit__lift-status');
    await call.click();
    await expect(status).toHaveText('Bajando a la sala de escultura');
    await expect(page.locator('.visit__location')).toContainText('Escultura y volumen');
    await expect(status).toHaveText('Cerrando puertas del rellano');
    await call.click();
    await expect(status).toHaveText('Subiendo al archivo fotográfico');
    await expect(page.locator('.visit__location')).toContainText('Archivo fotográfico');
    await expect(call).toBeVisible();
    await expect(status).toBeEmpty();
    expect(errors).toEqual([]);
});

test('la firma y las dos vistas de la plaza se conservan al recorrer el jardín con el mosaico de respaldo', async ({
    page,
}) => {
    await page.route('**/el-pisal-fragment.glb', (route) => route.abort());
    await page.goto('./');
    await expect(page.locator('img.bg-mark').first()).toHaveAttribute('src', /firma-byron\.webp$/);
    await expect
        .poll(() =>
            page
                .locator('img.bg-mark')
                .first()
                .evaluate((img) => img.complete && img.naturalWidth > 0),
        )
        .toBe(true);
    await page.getByRole('button', { name: 'Explorar museo' }).click();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('.visit__location img.bg-mark')).toBeVisible();
    const plan = page.getByRole('button', { name: 'Plano', exact: true });
    await plan.click();
    await page.getByRole('button', { name: 'Explanada de El Pisal' }).click();
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await plan.click();
    const pin = page.locator('circle.you');
    expect(Number(await pin.getAttribute('cy'))).toBeCloseTo(10.5, 1);
    await page.getByRole('link', { name: 'Ir a la fuente' }).click();
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await plan.click();
    expect(Number(await pin.getAttribute('cy'))).toBeGreaterThan(65);
    expect(Number(await pin.getAttribute('cx'))).toBeLessThan(-6);
});

async function observeVisitCamera(page) {
    await page.addInitScript(() => {
        window.__THREE_DEVTOOLS__ = new EventTarget();
        window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail: renderer }) => {
            if (!renderer.isWebGLRenderer) return;
            const render = renderer.render;
            renderer.render = function (scene, camera) {
                if (!window.visitView && camera.isPerspectiveCamera && !this.getRenderTarget()) {
                    window.visitView = { scene, camera };
                }
                return render.call(this, scene, camera);
            };
        });
    });
}

test('el caballete conserva los cuatro lienzos y devuelve a la caminata', async ({ page, isMobile }) => {
    await observeVisitCamera(page);
    if (!isMobile) await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    const button = (name) => page.getByRole('button', { name, exact: true });
    if (!isMobile) await button('Saltar introducción').click();
    await button('Explorar museo').click();
    await button('Plano').click();
    await button('Caballete de Byron').click();
    const pose = () => page.evaluate(() => window.visitView.camera.position.toArray());
    const start = await pose();
    await button('Hojear las fotografías de Byron').click();
    const panel = page.getByRole('region', { name: 'Caballete fotográfico de Byron Gálvez' });
    const next = panel.getByRole('button', { name: 'Fotografía siguiente' });
    const prev = panel.getByRole('button', { name: 'Fotografía anterior' });
    await expect(panel.getByRole('heading')).toHaveText('Retrato de Byron Gálvez');
    await expect(next).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(panel.getByRole('heading')).toHaveText('En la mesa de trabajo');
    if (!isMobile) {
        // Native WebGL geometry moves over its top binding while the next print is visible beneath it.
        await page.waitForFunction(() => {
            const page = window.visitView.scene.getObjectByName('Retrato de Byron Gálvez');
            return Math.abs(page.geometry.getAttribute('position').getZ(48)) > 0.12;
        });
    }
    for (const title of ['El trazo en el taller', 'Un encuentro al aire libre', 'Retrato de Byron Gálvez']) {
        await expect(next).toHaveAttribute('aria-disabled', 'false');
        await next.click();
        await expect(panel.getByRole('heading')).toHaveText(title);
    }
    await expect(prev).toHaveAttribute('aria-disabled', 'false');
    await prev.click();
    await expect(panel.getByRole('heading')).toHaveText('Un encuentro al aire libre');
    await button('Sobre Byron').click();
    await expect(page.locator('dialog[open] figcaption')).toHaveText('Un encuentro al aire libre');
    await button('Cerrar').click();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect.poll(pose).toEqual(start);
});

test('las bancas permiten mirar sentado y las cartelas llevan a las obras de su sala', async ({ page, isMobile }) => {
    await observeVisitCamera(page);
    await page.goto('./');
    const button = (name) => page.getByRole('button', { name, exact: true });
    await button('Explorar museo').click();
    const go = async (name) => {
        await button('Plano').click();
        await button(name).click();
    };
    await go('La figura humana');
    const sit = button('Sentarse en la banca');
    await page.keyboard.down('w');
    try {
        await expect(sit).toBeVisible({ timeout: 15000 });
    } finally {
        await page.keyboard.up('w');
    }
    const pose = () => page.evaluate(() => window.visitView.camera.position.toArray());
    const before = await pose();
    await sit.click();
    const stand = button('Levantarse de la banca');
    await expect(stand).toBeVisible();
    const seated = await pose();
    expect(seated[1]).toBeCloseTo(1.18, 2);
    await page.keyboard.down('w');
    await page.keyboard.down('ArrowLeft');
    const yaw = await page.evaluate(() => window.visitView.camera.quaternion.y);
    try {
        await expect.poll(() => page.evaluate(() => window.visitView.camera.quaternion.y)).not.toBe(yaw);
    } finally {
        await page.keyboard.up('w');
        await page.keyboard.up('ArrowLeft');
    }
    expect(await pose()).toEqual(seated);
    await stand.click();
    await expect.poll(pose).toEqual(before);
    await go('La figura humana');
    await page.keyboard.down('s');
    // Back out of the gallery along the entry sightline; the label is mounted on its courtyard side.
    try {
        await page.waitForFunction(() => window.visitView.camera.position.x < 16.5);
    } finally {
        await page.keyboard.up('s');
    }
    const target = await page.evaluate(() => {
        const { camera, scene } = window.visitView;
        const signs = [];
        scene.traverse((mesh) => {
            if (mesh.userData.action === 'room-gallery') signs.push(mesh);
        });
        const wallLabel = signs.find((sign) => sign.position.y < 2);
        const center = wallLabel.getWorldPosition(camera.position.clone());
        const ahead = camera.getWorldDirection(camera.position.clone());
        const dx = center.x - camera.position.x,
            dz = center.z - camera.position.z;
        let yaw = Math.atan2(-dx, -dz) - Math.atan2(-ahead.x, -ahead.z);
        yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
        return { yaw, range: center.distanceTo(camera.position) };
    });
    expect(target.range).toBeLessThan(8);
    if (isMobile) {
        // Center the small target in the narrower portrait field of view.
        const canvas = await page.locator('.visit canvas').boundingBox();
        const x = canvas.x + canvas.width * 0.55,
            y = canvas.y + canvas.height * 0.45;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x - target.yaw / 0.004, y, { steps: 6 });
        await page.mouse.up();
    }
    const label = await page.evaluate(() => {
        const { camera, scene } = window.visitView;
        let label;
        scene.traverse((o) => {
            if (o.userData.action === 'room-gallery' && o.position.y < 2) label = o;
        });
        const p = label.getWorldPosition(camera.position.clone()).project(camera);
        return { x: ((1 + p.x) * innerWidth) / 2, y: ((1 - p.y) * innerHeight) / 2 };
    });
    await page.locator('.visit canvas').click({ position: label });
    const guide = page.getByRole('dialog', { name: 'Cartela de sala' });
    await expect(guide.getByRole('heading', { name: 'La figura humana' })).toBeVisible();
    await guide.getByRole('button', { name: 'Velitas' }).click();
    await expect(page.locator('.ed-dialog[open]')).toContainText('Velitas');
});
