import { defineConfig } from '@vben/vite-config';

const rawBase = (process.env.VITE_BASE || '').trim();
const customBase = rawBase
  ? `/${rawBase.replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/')
  : undefined;

export default defineConfig(async () => ({
  application: {},
  vite: {
    ...(customBase ? { base: customBase } : {}),
    server: { allowedHosts: ['127.0.0.1', 'localhost', 'host.docker.internal'] },
  },
}));
