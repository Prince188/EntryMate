import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { fileURLToPath } from 'url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const page = (file) => resolve(dir, file);

// Multi-page application: every section is its own HTML entry point
// (each loads the same React app and the router picks the page by URL).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:5000', changeOrigin: true },
      '/socket.io': { target: 'http://localhost:5000', ws: true, changeOrigin: true },
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: page('index.html'),
        features: page('features.html'),
        howItWorks: page('how-it-works.html'),
        pricing: page('pricing.html'),
        about: page('about.html'),
        login: page('login.html'),
        register: page('register.html'),
        forgotPassword: page('forgot-password.html'),
        resetPassword: page('reset-password.html'),
        visitorRegistration: page('register-visitor.html'),
        app: page('app.html'),
        guard: page('guard.html'),
        super: page('super.html'),
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('react-dom') || id.includes('react-router-dom')) return 'vendor-react';
            if (id.includes('html5-qrcode') || id.includes('react-qr-code')) return 'vendor-qr';
            if (id.includes('socket.io-client')) return 'vendor-socket';
            if (id.includes('lucide-react')) return 'vendor-icons';
          }
          return undefined;
        },
      },
    },
  },
});
