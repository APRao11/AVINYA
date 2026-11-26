import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';

// `npm run dev:lan` serves over self-signed HTTPS on your network so phones can use camera and GPS.
export default defineConfig(({ mode }) => {
  // Read .env too (not only the shell), so PORT / CLIENT_PORT there apply to the dev server and proxy.
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const apiTarget = `http://localhost:${env.PORT || 3001}`;
  const clientPort = Number(env.CLIENT_PORT) || 5173;

  return {
    plugins: [react(), tailwindcss(), ...(mode === 'lan' ? [basicSsl()] : [])],
    server: {
      port: clientPort,
      strictPort: true,
      proxy: {
        '/api': { target: apiTarget, changeOrigin: true },
        '/socket.io': { target: apiTarget, ws: true, changeOrigin: true },
      },
    },
    build: {
      chunkSizeWarningLimit: 900,
    },
  };
});
