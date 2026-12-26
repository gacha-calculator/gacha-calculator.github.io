import { defineConfig } from 'vite';
import { resolve } from 'path';
export default defineConfig({
    build: {
        rollupOptions: {
            input: {
                main: resolve(__dirname, 'index.html'),

                silver_palace: resolve(__dirname, 'silver-palace/index.html'),
                silver_palace_pull_tracker: resolve(__dirname, 'silver-palace/pull-tracker/index.html'),
                endfield: resolve(__dirname, 'endfield/index.html'),
                genshin: resolve(__dirname, 'genshin/index.html'),
                gfl2: resolve(__dirname, 'GFL2/index.html'),
                hsr: resolve(__dirname, 'HSR/index.html'),
                morimens: resolve(__dirname, 'morimens/index.html'),
                r1999: resolve(__dirname, 'R1999/index.html'),
                wuwa: resolve(__dirname, 'wuwa/index.html'),
                zenless: resolve(__dirname, 'ZZZ/index.html')
            },
        },
    },
    worker: {
        format: 'es',
    },
    server: {
        headers: {
            'Cross-Origin-Opener-Policy': 'same-origin',
            'Cross-Origin-Embedder-Policy': 'require-corp',
        },
    },
    base: '/'
});