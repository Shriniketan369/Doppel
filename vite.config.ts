import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base: the same build works at github.io/<any repo name>/ and on a custom domain.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
