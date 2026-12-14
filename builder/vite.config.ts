import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: '../force-app/main/default/staticresources/FairMailerTemplateBuilderApp',
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100000,
    sourcemap: false,
    rollupOptions: {
      input: 'src/main.tsx',
      output: {
        format: 'iife',
        name: 'FairMailerTemplateBuilder',
        inlineDynamicImports: true,
        entryFileNames: 'builder.js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name && assetInfo.name.endsWith('.css')) {
            return 'builder.css';
          }
          return 'assets/[name][extname]';
        },
      },
    },
  },
});
