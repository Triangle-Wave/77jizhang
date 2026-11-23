import { defineConfig } from '@vben/vite-config';
export default defineConfig(async()=>({application:{},vite:{server:{allowedHosts:['127.0.0.1','localhost','host.docker.internal']}}}));
