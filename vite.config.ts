import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves project sites from /<repository-name>/.
// The deployment workflow sets VITE_BASE_PATH to that path. Local dev stays at "/".
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = process.env.VITE_BASE_PATH || env.VITE_BASE_PATH || '/';
  // Source maps are only for Crashlytics (#197): deploy.yml uploads them and
  // deletes them from dist before the site is published.
  const crashlytics =
    (process.env.VITE_CRASHLYTICS_ENABLED || env.VITE_CRASHLYTICS_ENABLED) === 'true';

  return {
    base,
    plugins: [react()],
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      sourcemap: crashlytics,
    },
    server: {
      port: 5173,
      host: true,
    },
  };
});
