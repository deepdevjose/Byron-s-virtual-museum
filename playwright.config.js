import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
    testDir: './tests/e2e',
    timeout: 90_000,
    expect: {
        timeout: 60_000,
    },
    fullyParallel: false,
    workers: 1,
    reporter: [['list'], ['html', { open: 'never' }]],
    use: {
        baseURL: 'http://127.0.0.1:8180/museo/',
        trace: 'on-first-retry',
        reducedMotion: 'reduce',
        screenshot: 'only-on-failure',
        video: 'off',
    },
    webServer: {
        command:
            'npm run build -- --outDir node_modules/.cache/museum-e2e && npm run preview -- --outDir node_modules/.cache/museum-e2e --base /museo/ --port 8180 --strictPort',
        url: 'http://127.0.0.1:8180/museo/',
        reuseExistingServer: false,
        timeout: 60_000,
    },
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
        },
        {
            name: 'mobile-chrome',
            use: { ...devices['Pixel 7'] },
        },
    ],
});
