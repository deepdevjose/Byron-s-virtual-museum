import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

async function returningVisitor(page) {
    await page.addInitScript(() => {
        localStorage.setItem('byron.visit.visitor', 'woman');
        localStorage.setItem('byron.visit.sound', 'off');
        localStorage.setItem('byron.visit.video', 'off');
        localStorage.setItem('byron.visit.tutorial', 'done');
    });
}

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
    const details = page.getByRole('button', { name: 'Ver ficha de Obra 18' });
    await details.click();
    await expect(page.getByRole('dialog')).toContainText('Obra 18');
    await page.keyboard.press('Escape');
    await expect(details).toBeFocused();
    if (isMobile) await page.getByRole('button', { name: /Menú/ }).click();
    await page.getByRole('link', { name: 'Obras', exact: true }).click();
    await expect(page.locator('.ed-work')).toHaveCount(29);
    await expect(page.locator('.ed-work-title', { hasText: 'Otra lectura' })).toHaveCount(5);
    await expect(page.getByRole('combobox', { name: 'Filtrar por sala' }).locator('option')).toHaveText([
        'Todas las salas',
        'Música',
        'Abstracción',
        'Mujeres',
        'Luces',
        'Patio central',
    ]);
    await page.getByRole('combobox', { name: 'Filtrar por sala' }).selectOption({ label: 'Patio central' });
    await expect(page.locator('.ed-work-title')).toHaveText(['Retrato de Byron Gálvez']);
    expect(sceneRequests).toEqual([]);
});

test('la entrada centra los permisos de sonido y video y después muestra el personaje en 3D', async ({ page }) => {
    const audioRequests = [];
    page.on('request', (request) => {
        if (request.url().includes('/src/assets/audio/')) audioRequests.push(request.url());
    });
    await page.goto('./');
    await page.getByRole('button', { name: 'Explorar museo', exact: true }).click();
    const prompt = page.getByRole('region', { name: 'Sonido y video de la visita' });
    await expect(prompt).toBeVisible();
    const bounds = await prompt.boundingBox();
    const { width, height } = page.viewportSize();
    expect(Math.abs(bounds.x + bounds.width / 2 - width / 2)).toBeLessThan(8);
    expect(Math.abs(bounds.y + bounds.height / 2 - height / 2)).toBeLessThan(8);
    await expect(page.getByRole('heading', { name: 'Elige tu personaje' })).toBeHidden();
    await prompt.getByRole('checkbox', { name: /Escuchar el museo/ }).uncheck();
    await prompt.getByRole('checkbox', { name: /Reproducir videos/ }).uncheck();
    await prompt.getByRole('button', { name: 'Confirmar preferencias' }).click();
    const character = page.getByRole('region', { name: 'Personaje de la visita' });
    await expect(character.getByRole('radio')).toHaveCount(4);
    await expect(character.getByRole('radio', { name: 'Mujer con bolso' })).toBeChecked();
    await character.getByRole('radio', { name: 'Hombre con bastón' }).check();
    const preview = character.getByRole('img', { name: 'Vista 3D · Hombre con bastón' });
    await expect(preview).toHaveAttribute('data-status', 'ready');
    await expect(preview.locator('canvas')).toBeVisible();
    const start = character.getByRole('button', { name: 'Usar este personaje' });
    const modelBox = await preview.boundingBox();
    const startBox = await start.boundingBox();
    expect(modelBox.x + modelBox.width).toBeLessThan(startBox.x);
    expect(startBox.x + startBox.width).toBeLessThanOrEqual(width);
    expect(startBox.y + startBox.height).toBeLessThanOrEqual(height);
    await start.click();
    await expect(prompt).toBeHidden();
    await page.getByRole('button', { name: 'Salir', exact: true }).click();
    await page.getByRole('button', { name: 'Explorar museo', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Activar sonido', exact: true })).toBeVisible();
    await expect(prompt).toHaveCount(0);
    await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Personaje' })).toHaveValue('man-cane');
    await expect(page.getByRole('checkbox', { name: /Reproducir videos/ })).not.toBeChecked();
    expect(audioRequests).toEqual([]);
});

test('la música arranca al activar el sonido y se detiene al silenciar', async ({ page }) => {
    const recordings = new Set();
    page.on('response', (response) => {
        if (response.ok() && response.url().includes('/src/assets/audio/visit/')) {
            recordings.add(new URL(response.url()).pathname.split('/').at(-1));
        }
    });
    await page.goto('./');
    await page.getByRole('button', { name: 'Explorar museo', exact: true }).click();
    await page.getByRole('checkbox', { name: /Reproducir videos/ }).uncheck();
    await page.getByRole('button', { name: 'Confirmar preferencias' }).click();
    await page.getByRole('button', { name: 'Usar este personaje' }).click();
    const mute = page.getByRole('button', { name: 'Silenciar', exact: true });
    const audio = page.locator('.visit audio');
    await expect(mute).toBeVisible();
    await expect.poll(() => audio.evaluate((element) => element.currentTime)).toBeGreaterThan(0);
    await expect.poll(() => ['day.mp3', 'birds.mp3'].every((file) => recordings.has(file))).toBe(true);
    expect(recordings.has('night.mp3')).toBe(false);
    await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('combobox', { name: 'Momento del día' }).selectOption('night');
    await expect.poll(() => recordings.has('night.mp3')).toBe(true);
    await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await page.getByRole('button', { name: 'Salir', exact: true }).click();
    await page.getByRole('button', { name: 'Explorar museo', exact: true }).click();
    await expect(mute).toBeVisible();
    await expect(page.getByRole('region', { name: 'Sonido y video de la visita' })).toHaveCount(0);
    await expect.poll(() => audio.evaluate((element) => element.currentTime)).toBeGreaterThan(0);
    await mute.click();
    await expect.poll(() => audio.evaluate((element) => element.paused)).toBe(true);
    await expect(page.getByRole('button', { name: 'Activar sonido', exact: true })).toBeVisible();
});

test('la práctica exige mover el ratón y pulsar las teclas antes de desaparecer', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Práctica de teclado y ratón');
    await page.goto('./?quality=light');
    await page.getByRole('button', { name: 'Explorar museo' }).click();
    await page.getByRole('checkbox', { name: /Escuchar el museo/ }).uncheck();
    await page.getByRole('checkbox', { name: /Reproducir videos/ }).uncheck();
    await page.getByRole('button', { name: 'Confirmar preferencias' }).click();
    await page.getByRole('button', { name: 'Usar este personaje' }).click();
    const tutorial = page.getByRole('region', { name: 'Práctica de controles' });
    await expect(tutorial.getByRole('heading')).toHaveText('Entra a la vista 3D');
    await page.keyboard.press('KeyA');
    await expect(tutorial.getByRole('heading')).toHaveText('Entra a la vista 3D');
    const canvas = page.locator('.visit canvas');
    await canvas.click();
    await expect.poll(() => canvas.evaluate((element) => document.pointerLockElement === element)).toBe(true);
    await expect(tutorial.getByRole('heading')).toHaveText('Mira a tu alrededor');
    const { x, y, width, height } = await canvas.boundingBox();
    await page.mouse.move(x + width / 2 + 45, y + height / 2 + 16, { steps: 3 });
    await expect(tutorial.getByRole('heading')).toHaveText('Da unos pasos');
    for (const key of ['KeyA', 'KeyD', 'KeyW']) await page.keyboard.press(key);
    await expect(tutorial.locator('kbd[data-pressed=true]')).toHaveCount(3);
    await page.keyboard.press('KeyS');
    await expect(tutorial).toBeHidden();
    await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => document.pointerLockElement === null)).toBe(true);
    await expect(page.getByRole('button', { name: 'Salir', exact: true })).toBeEnabled();
});

test('el punto de mira acciona un objeto y el gesto termina aunque se suelte el ratón', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Puntero de escritorio');
    await returningVisitor(page);
    await observeVisitCamera(page);
    await page.goto('./?quality=light');
    await page.getByRole('button', { name: 'Explorar museo' }).click();
    const canvas = page.locator('.visit canvas');
    const exit = page.getByRole('button', { name: 'Salir', exact: true });
    await expect(exit).toBeEnabled();
    await page.evaluate(() => {
        const { scene, camera } = window.visitView;
        let target;
        scene.getObjectByName('Agua').traverse((mesh) => {
            if (mesh.userData.contact) target = mesh;
        });
        const point = target.localToWorld(target.userData.contact.clone());
        camera.position.set(point.x, 0.9, point.z + 1.55);
        camera.lookAt(point);
    });
    await expect(page.locator('.visit__aim')).toContainText('Beber agua');
    await canvas.click();
    await expect.poll(() => canvas.evaluate((element) => document.pointerLockElement === element)).toBe(true);
    await page.mouse.down();
    await page.mouse.up();
    await expect(exit).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => document.pointerLockElement === null)).toBe(true);
    await expect(exit).toBeDisabled();
    await expect(exit).toBeEnabled();
    await expect(page.getByRole('main', { name: 'Visita al museo' })).toBeVisible();
});

test('visita guiada desde la plaza y acercamiento a las obras de los cuatro capítulos', async ({ page }) => {
    await returningVisitor(page);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (message) => {
        if (message.type() === 'error' && message.text().includes('Shader Error')) errors.push(message.text());
    });
    await page.goto('./#recorrido');
    await page
        .getByRole('button', { name: /Comenzar recorrido/ })
        .first()
        .click();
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
    const images = new Set(catalogue.map(({ image }) => image));
    expect(await artworks.allTextContents()).toEqual([
        ...Array.from({ length: images.size - 1 }, (_, i) => 'Obra ' + String(i + 1).padStart(2, '0')),
        'Retrato de Byron Gálvez',
    ]);
    await expect(plan.locator('.visit__court-studies circle')).toHaveCount(3);
    await expect(plan.locator('.visit__plan-room')).toHaveCount(4);
    await plan.getByRole('link', { name: 'Ir al retrato de Byron Gálvez' }).click();
    await page.getByRole('button', { name: 'Ver retrato de Byron Gálvez' }).click();
    const detail = page.getByRole('region', { name: 'Detalle de la obra' });
    await expect(detail.getByRole('heading')).toHaveText('Retrato de Byron Gálvez');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await detail.getByRole('button', { name: 'Acercar' }).click();
    await expect(detail.locator('output')).toHaveText('150 %');
    await detail.getByRole('button', { name: 'Volver al recorrido' }).click();
    await page.getByRole('button', { name: 'Plano', exact: true }).click();
    const soundtracks = {
        Música: 'icsilviu-dark-saxophone-10-585133.mp3',
        Abstracción: 'greenstarfire-abstract-ambient-197859.mp3',
        Mujeres: 'ruslansikunov-lonely-saxophone-371630.mp3',
        Luces: 'leberch-piano-melancholic-611634.mp3',
    };
    for (const title of ['Esculturas del patio', ...Object.keys(soundtracks)]) {
        await plan.getByRole('link', { name: 'Ir a ' + title, exact: true }).click();
        await expect(location).toContainText(title);
        await expect(location).toContainText('Planta baja');
        if (title === 'Esculturas del patio') {
            await page.getByRole('button', { name: 'Activar sonido', exact: true }).click();
        } else {
            await expect(page.locator('.visit__chapter-arrival')).toHaveText(title);
            await expect
                .poll(() => page.locator('.visit audio').evaluate((a) => a.currentSrc.split('/').at(-1)))
                .toBe(soundtracks[title]);
        }
        if (title !== 'Luces') await page.getByRole('button', { name: 'Plano', exact: true }).click();
    }
    await expect(page.getByRole('button', { name: 'Siguiente', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Plano', exact: true }).click();
    await expect(plan.locator('circle.you')).toHaveCount(1);
    await plan.getByRole('button', { name: 'Obra 02', exact: true }).click();
    await expect(detail.getByRole('heading')).toHaveText('Obra 02');
    await page.keyboard.press('Escape');
    await expect(location).toContainText('Luces');
    await page.getByRole('button', { name: 'Salir', exact: true }).click();
    await expect(page.getByRole('button', { name: /Comenzar recorrido/ }).first()).toBeVisible();
    expect(errors).toEqual([]);
});

test('el momento del día se puede fijar, recordar y devolver al ciclo automático', async ({ page }) => {
    await returningVisitor(page);
    await observeVisitCamera(page);
    await page.goto('./?quality=balanced');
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
    await expect
        .poll(() =>
            page.evaluate(() => {
                const scene = window.visitView?.scene;
                const skylight = scene?.getObjectByName('Luz del cielo');
                const sun = skylight?.children.find((light) => light.isDirectionalLight && light.castShadow);
                const slab = scene
                    ?.getObjectByName('Planta baja')
                    ?.children.find((child) => child.material?.name === 'Pavimento');
                const fixtures = scene?.getObjectByName('Iluminación del patio y del vestíbulo');
                let litSpots = 0;
                fixtures?.traverse((light) => {
                    if (light.isSpotLight && light.intensity > 0) litSpots++;
                });
                const birds = scene?.getObjectByName('Bandadas del jardín');
                const fireflies = scene?.getObjectByName('Luciérnagas en las jardineras');
                return Boolean(
                    sun?.shadow.map?.depthTexture &&
                    slab?.receiveShadow &&
                    !slab.material.lightMap &&
                    !slab.material.envMap &&
                    litSpots >= 4 &&
                    birds?.visible === false &&
                    fireflies?.visible,
                );
            }),
        )
        .toBe(true);
    const galleryLights = () =>
        page.evaluate(() =>
            window.visitView.scene
                .getObjectByName('Planta baja')
                .children.map((child) => child.material)
                .filter((material) => material?.name.startsWith('Luz de galería · '))
                .map((material) => ({ color: material.emissive.getHex(), intensity: material.emissiveIntensity })),
        );
    const night = await galleryLights();
    expect(new Set(night.map((light) => light.color)).size).toBe(4);
    await moment.selectOption('day');
    await expect
        .poll(() => page.evaluate(() => window.visitView?.scene?.getObjectByName('Bandadas del jardín')?.visible))
        .toBe(true);
    const day = await galleryLights();
    expect(day).toHaveLength(4);
    for (const light of day) {
        expect(light.intensity).toBeGreaterThan(0);
        expect(light.intensity).toBeLessThan(night.find((item) => item.color === light.color).intensity);
    }
    await moment.selectOption({ label: 'Ciclo automático' });
    await expect(page.getByRole('dialog')).toContainText('18 minutos');
});

test('recuperación tras un fallo de carga real del edificio', async ({ page, isMobile }) => {
    await returningVisitor(page);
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
    await returningVisitor(page);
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

test('la exploración libre cruza la entrada exterior y vuelve al patio por el extremo de Música', async ({
    page,
    isMobile,
}) => {
    await returningVisitor(page);
    test.skip(isMobile, 'Teclado de escritorio');
    await observeVisitCamera(page);
    await page.goto('./');
    await page.getByRole('button', { name: /Explorar museo/ }).click();
    const location = page.locator('.visit__location');
    await expect(location).toContainText('Plaza de acceso');
    const opening = () =>
        page.evaluate(() => window.visitView.scene.getObjectByName('Puerta automática de acceso').userData.opening);
    await expect.poll(opening).toBe(0);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    try {
        await expect(location).toContainText('Vestíbulo', { timeout: 50_000 });
        await expect.poll(opening).toBeGreaterThan(0.8);
        await page.waitForFunction(() => window.visitView.camera.position.z < 11);
    } finally {
        await page.keyboard.up('KeyW');
        await page.keyboard.up('ShiftLeft');
    }
    await expect.poll(opening).toBe(0);
    await page.keyboard.down('KeyS');
    try {
        await expect(location).toContainText('Plaza de acceso', { timeout: 15000 });
        await expect.poll(opening).toBeGreaterThan(0.8);
    } finally {
        await page.keyboard.up('KeyS');
    }
    await page.getByRole('button', { name: 'Plano', exact: true }).click();
    await page.getByRole('button', { name: 'Música', exact: true }).click();
    await expect(location).toContainText('Música');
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
    await returningVisitor(page);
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

test('el archivo fotográfico abre en planta alta y permite regresar al pasillo de Mujeres', async ({ page }) => {
    await returningVisitor(page);
    await observeVisitCamera(page);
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
    await page.waitForFunction(() => {
        const archive = window.visitView.scene.getObjectByName('Archivo fotográfico');
        const prints = archive.children.filter((o) => o.userData.artworkId?.startsWith('archive-photo-'));
        return (
            prints.length === 3 &&
            prints.every((print) => {
                const canvas = print.material.map.image;
                // A blank mount has a uniform ivory mat. Scan across the print,
                // above the caption, to verify that the photograph itself decoded.
                const row = canvas.getContext('2d').getImageData(0, canvas.height / 2, canvas.width, 1).data;
                for (let i = 4; i < row.length; i += 16) if (Math.abs(row[i] - row[0]) > 12) return true;
                return false;
            })
        );
    });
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
    await expect(status).toHaveText('Bajando al pasillo de Mujeres');
    await expect(page.locator('.visit__location')).toContainText('Mujeres');
    // Reduced motion shortens this phase to 441 ms. Observe it on animation
    // frames so Playwright's increasing retry interval cannot skip the message.
    await page.waitForFunction(
        () => document.querySelector('.visit__lift-status')?.textContent === 'Cerrando puertas del rellano',
    );
    await call.click();
    await expect(status).toHaveText('Subiendo al archivo fotográfico');
    await expect(page.locator('.visit__location')).toContainText('Archivo fotográfico');
    await expect(call).toBeVisible();
    await expect(status).toBeEmpty();
    await plan.click();
    await page.getByRole('button', { name: 'Ver desde el ventanal' }).click();
    await expect(page.locator('.visit__location')).toContainText('Planta alta');
    await expect(call).toBeHidden();
    await plan.click();
    const windowPlan = page.getByLabel('Plano de planta alta');
    const windowEdge = await windowPlan.locator('.visit__glazing').evaluate((path) => {
        const { x, y, width, height } = path.getBBox();
        return { x, y, width, height };
    });
    const marker = windowPlan.locator('circle.you');
    const x = Number(await marker.getAttribute('cx'));
    const z = Number(await marker.getAttribute('cy'));
    expect(x).toBeGreaterThan(windowEdge.x);
    expect(x).toBeLessThan(windowEdge.x + windowEdge.width);
    expect(z).toBeGreaterThan(windowEdge.y);
    expect(z).toBeLessThan(windowEdge.y + windowEdge.height);
    await page.getByRole('button', { name: 'Ir al ascensor', exact: true }).click();
    await expect(call).toBeVisible();
    expect(errors).toEqual([]);
});

test('la visita guiada permite mirar por el ventanal y regresar a las fotografías', async ({ page }) => {
    await returningVisitor(page);
    await page.goto('./#recorrido');
    await page
        .getByRole('button', { name: /Comenzar recorrido/ })
        .first()
        .click();
    const button = (name) => page.getByRole('button', { name, exact: true });
    await button('Plano').click();
    await button('Planta alta').click();
    await button('Ir al archivo fotográfico').click();
    await button('Mirar por el ventanal').click();
    await button('Volver a las fotografías').click();
    await expect(button('Ver fotografía de Byron Gálvez')).toBeVisible();
    await button('Volver al recorrido').click();
    await expect(page.locator('.visit__location')).toContainText('Mujeres');
});

test('la firma y las dos vistas de la plaza se conservan al recorrer el jardín con el mosaico de respaldo', async ({
    page,
}) => {
    await returningVisitor(page);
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
        window.__THREE_DEVTOOLS__ = new window.EventTarget();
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
    await returningVisitor(page);
    await observeVisitCamera(page);
    const photos = [];
    page.on('request', (request) => {
        if (request.url().includes('/museum/archivo/')) photos.push(request.url());
    });
    if (!isMobile) await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    const button = (name) => page.getByRole('button', { name, exact: true });
    if (!isMobile) await button('Saltar introducción').click();
    await button('Explorar museo').click();
    await button('Plano').click();
    expect(new Set(photos.map((url) => new URL(url).pathname.split('/').pop()))).toEqual(
        new Set(['retrato.webp', 'mesa-de-trabajo.webp', 'en-el-taller.webp', 'encuentro.webp']),
    );
    await button('Caballete de Byron').click();
    const pose = () => page.evaluate(() => window.visitView.camera.position.toArray());
    const start = await pose();
    await button('Hojear las fotografías de Byron').click();
    const panel = page.getByRole('region', { name: 'Caballete fotográfico de Byron Gálvez' });
    const next = panel.getByRole('button', { name: 'Fotografía siguiente' });
    const prev = panel.getByRole('button', { name: 'Fotografía anterior' });
    await expect(panel.getByRole('heading')).toHaveText('Retrato de Byron Gálvez');
    await page.waitForFunction(
        () => window.visitView.scene.getObjectByName('Retrato de Byron Gálvez').material.map?.isCanvasTexture,
    );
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

test('las bancas permiten mirar sentado y las cartelas llevan a las obras de cada capítulo', async ({
    page,
    isMobile,
}) => {
    await returningVisitor(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await observeVisitCamera(page);
    await page.goto('./');
    const button = (name) => page.getByRole('button', { name, exact: true });
    await button('Explorar museo').click();
    const go = async (name) => {
        await button('Plano').click();
        await page.getByRole('link', { name: 'Ir a ' + name, exact: true }).click();
    };
    await go('Mujeres');
    // The seats now follow the low wall, facing the works across the lane.
    await page.evaluate(() => {
        const { camera, scene } = window.visitView;
        const seat = scene.getObjectByName('seat-gallery');
        const target = seat.getWorldPosition(camera.position.clone());
        camera.lookAt(target.x, camera.position.y, target.z);
    });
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
    await expect.poll(async () => (await pose())[1]).toBeCloseTo(1.18, 2);
    const seated = await pose();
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
    await go('Mujeres');
    // The corresponding text is on the corridor side of the screen.
    const label = await page.evaluate(() => {
        const { camera, scene } = window.visitView;
        const panel = scene.getObjectByName('chapter-gallery');
        const center = panel.getWorldPosition(camera.position.clone());
        camera.lookAt(center);
        return { range: center.distanceTo(camera.position), x: innerWidth / 2, y: innerHeight / 2 };
    });
    expect(label.range).toBeLessThan(8);
    const canvas = page.locator('.visit canvas');
    if (isMobile) await canvas.click({ position: { x: label.x, y: label.y } });
    else {
        await canvas.click();
        await expect.poll(() => canvas.evaluate((element) => document.pointerLockElement === element)).toBe(true);
        await page.mouse.down();
        await page.mouse.up();
    }
    const guide = page.getByRole('dialog', { name: 'Cartela del recorrido' });
    await expect(guide.getByRole('heading', { name: 'Mujeres' })).toBeVisible();
    await guide.getByRole('button', { name: 'Obra 12' }).click();
    await expect(page.getByRole('region', { name: 'Detalle de la obra' }).getByRole('heading')).toHaveText('Obra 12');
    await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('la mirada abre la animación al segundo y el zoom de la obra fija conserva la música', async ({ page }) => {
    await observeVisitCamera(page);
    await page.addInitScript(() => {
        localStorage.setItem('byron.visit.visitor', 'woman');
        localStorage.setItem('byron.visit.tutorial', 'done');
    });
    await page.goto('./?quality=light');
    // Record an original, silent test clip locally. The media element still decodes
    // and plays real frames, without a dependency on an external video service.
    const clip = await page.evaluate(async () => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 16;
        const ctx = canvas.getContext('2d');
        const stream = canvas.captureStream(4);
        const recorder = new window.MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
        const chunks = [];
        recorder.ondataavailable = ({ data }) => chunks.push(data);
        const stopped = new Promise((resolve) => recorder.addEventListener('stop', resolve, { once: true }));
        recorder.start();
        const draw = setInterval(() => {
            ctx.fillStyle = 'hsl(' + Math.round(performance.now() / 20) + ' 50% 45%)';
            ctx.fillRect(0, 0, 16, 16);
        }, 200);
        await new Promise((resolve) => setTimeout(resolve, 7500));
        recorder.stop();
        await stopped;
        clearInterval(draw);
        for (const track of stream.getTracks()) track.stop();
        return Array.from(new Uint8Array(await new window.Blob(chunks).arrayBuffer()));
    });
    const { Buffer } = await import('node:buffer');
    const body = Buffer.from(clip);
    const preloads = new Set();
    await page.route('https://res.cloudinary.com/**', async (route) => {
        if (route.request().resourceType() === 'fetch') preloads.add(route.request().url());
        await route.fulfill({ contentType: 'video/webm', headers: { 'Access-Control-Allow-Origin': '*' }, body });
    });
    await page.getByRole('button', { name: 'Explorar museo', exact: true }).click();
    await page.getByRole('button', { name: 'Confirmar preferencias' }).click();
    const visit = page.getByRole('main', { name: 'Visita al museo' });
    const details = visit.getByRole('region', { name: 'Detalle de la obra' });
    await expect(visit.locator('.visit__location')).toContainText('Plaza de acceso');
    // These images must already be on the walls before taking the first step.
    const entryWorks = ['byron-galvez', 'flautistas', 'bg-047', 'rocas-y-cielo', 'bg-017'];
    const entryTextures = await page.evaluate((ids) => {
        const { scene } = window.visitView;
        return ids.map((id) => {
            const canvas = scene.getObjectByName(id)?.children.find((part) => part.userData.artworkId === id);
            return Boolean(canvas?.visible && canvas.material.map?.image.naturalWidth);
        });
    }, entryWorks);
    expect(entryTextures).toEqual(entryWorks.map(() => true));
    await expect.poll(() => preloads.size).toBeGreaterThan(1);

    // Stand on the visitor side of the mounted print so the normal centre ray
    // passes through the actual artwork hit target.
    const faceWork = (id, lookUp = false) =>
        page.evaluate(
            ({ id, lookUp }) => {
                const { camera, scene } = window.visitView;
                const canvas = scene.getObjectByName(id).children.find((part) => part.userData.artworkId === id);
                const center = canvas.getWorldPosition(camera.position.clone());
                const normal = canvas.getWorldDirection(camera.position.clone());
                camera.position.copy(center).addScaledVector(normal, 1.8);
                camera.position.y = 1.65;
                if (lookUp) camera.lookAt(camera.position.x, 5, camera.position.z - 0.1);
                else camera.lookAt(center);
                return performance.now();
            },
            { id, lookUp },
        );
    await faceWork('flautistas', true);
    const audio = visit.locator('audio');
    await expect(audio).toHaveAttribute('src', /icsilviu-dark-saxophone-10-585133\.mp3$/);
    await expect.poll(() => audio.evaluate((a) => a.currentTime)).toBeGreaterThan(0);
    await page.evaluate(() => {
        const audio = document.querySelector('.visit audio');
        const film = document.querySelector('.visit video');
        window.workTimeline = {};
        film.addEventListener(
            'playing',
            () => {
                window.workTimeline.playing = performance.now();
            },
            { once: true },
        );
        audio.addEventListener(
            'pause',
            () => {
                window.workTimeline.paused = performance.now();
            },
            { once: true },
        );
    });
    const gazeStart = await faceWork('flautistas');
    await expect(details).toBeVisible();
    await expect(visit).toHaveAttribute('data-film', 'playing');
    await expect(visit.locator('video')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => audio.evaluate((a) => a.paused)).toBe(true);
    const timeline = await page.evaluate(() => window.workTimeline);
    expect(timeline.playing - gazeStart).toBeGreaterThanOrEqual(990);
    expect(timeline.paused - timeline.playing).toBeGreaterThanOrEqual(1900);
    await details.getByRole('button', { name: 'Volver al recorrido' }).click();
    await expect.poll(() => audio.evaluate((a) => a.paused)).toBe(false);

    await faceWork('bg-047');
    await visit.getByRole('button', { name: 'Ver obra', exact: true }).click();
    await expect(details.getByRole('heading')).toHaveText('Obra de Byron Gálvez');
    const zoom = details.getByRole('group', { name: 'Zoom del cuadro' });
    await zoom.getByRole('button', { name: 'Acercar' }).click();
    await expect(zoom.locator('output')).toHaveText('150 %');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(visit.locator('video')).toBeHidden();
    const stillStart = await audio.evaluate((a) => a.currentTime);
    await expect.poll(() => audio.evaluate((a) => a.currentTime)).toBeGreaterThan(stillStart + 2.1);
    await expect(audio).toHaveAttribute('src', /icsilviu-dark-saxophone-10-585133\.mp3$/);
    await details.getByRole('button', { name: 'Volver al recorrido' }).click();
    await expect(visit.locator('.visit__location')).toContainText('Música');
});
