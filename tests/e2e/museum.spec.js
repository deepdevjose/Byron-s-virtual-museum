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

test('visita guiada, parada de sala, ficha y vuelta al mismo lugar', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('./#recorrido');
    await page.getByRole('button', { name: /Comenzar recorrido/ }).click();
    await expect(page.locator('.visit__location')).toContainText('Vestíbulo');
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
    await expect(page.locator('.visit__location')).toContainText('La figura humana');
    await page.getByRole('button', { name: 'Plano', exact: true }).click();
    await page.getByRole('button', { name: 'Velitas', exact: true }).click();
    await expect(page.locator('.ed-dialog[open]')).toContainText('Velitas');
    await page.keyboard.press('Escape');
    await expect(page.locator('.visit__location')).toContainText('La figura humana');
    await page.getByRole('button', { name: 'Salir', exact: true }).click();
    await expect(page.getByRole('button', { name: /Comenzar recorrido/ })).toBeVisible();
    expect(errors).toEqual([]);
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
    await expect(page.locator('.visit__location')).toContainText('Vestíbulo');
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

test('la exploración libre cruza el umbral con el teclado', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Teclado de escritorio');
    await page.goto('./');
    await page.getByRole('button', { name: /Explorar museo/ }).click();
    await page.getByRole('button', { name: 'Plano', exact: true }).click();
    await page.getByRole('button', { name: /El umbral/ }).click();
    await page.keyboard.down('KeyW');
    try {
        await expect(page.locator('.visit__location')).toContainText('La figura humana', { timeout: 10000 });
    } finally {
        await page.keyboard.up('KeyW');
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
    await expect(page.locator('.visit__location')).toContainText('Vestíbulo');
});
