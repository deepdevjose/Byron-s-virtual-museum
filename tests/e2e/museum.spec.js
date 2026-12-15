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
    await page.getByRole('button', { name: 'Ver fotografía de Byron Gálvez' }).click();
    const tribute = page.getByRole('dialog', { name: 'Byron Gálvez' });
    await expect(tribute.locator('figcaption')).toHaveText('Retrato de Byron Gálvez');
    await tribute.getByRole('button', { name: 'Cerrar' }).click();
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
    await page.getByRole('button', { name: 'Bajar a escultura' }).click();
    await expect(page.locator('.visit__location')).toContainText('Escultura y volumen');
    await page.getByRole('button', { name: 'Subir al archivo fotográfico' }).click();
    await expect(page.locator('.visit__location')).toContainText('Archivo fotográfico');
    expect(errors).toEqual([]);
});

test('la firma y las dos vistas de la plaza se conservan al recorrer el jardín con el mosaico de respaldo', async ({
    page,
}) => {
    await page.route('**/el-pisal-fragment.glb', (route) => route.abort());
    await page.goto('./');
    await expect
        .poll(() =>
            page
                .locator('img.bg-mark')
                .first()
                .evaluate((img) => img.complete && img.naturalWidth > 0),
        )
        .toBe(true);
    await page.getByRole('button', { name: 'Explorar museo' }).click();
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
