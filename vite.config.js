import { defineConfig } from 'vite';
import { cpSync } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig({
    base: './',
    optimizeDeps: {
        entries: ['index.html'],
        include: [
            'react',
            'react-dom/client',
            'three',
            'three/addons/loaders/GLTFLoader.js',
            'three/addons/loaders/EXRLoader.js',
            'three/addons/loaders/KTX2Loader.js',
            'three/addons/libs/meshopt_decoder.module.js',
        ],
    },
    build: {
        rollupOptions: {
            output: {
                manualChunks(id) {
                    if (id.includes('meshopt_decoder')) return 'meshopt_decoder';
                },
            },
        },
    },
    server: { host: '127.0.0.1', port: 8000, strictPort: true },
    // Keep the catalogue's original relative delivery URLs valid in static previews.
    plugins: [
        {
            name: 'museum-collection-assets',
            writeBundle(output) {
                cpSync('src/assets', resolve(output.dir, 'src/assets'), { recursive: true });
            },
        },
    ],
});
