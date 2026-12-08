import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import AutoImport from 'unplugin-auto-import/vite';
import { resolve } from 'node:path';
import type { IncomingMessage } from 'node:http';

// 页面路由与接口共用 /Admin、/Cube 前缀：HTML 导航交给 SPA，接口请求才转发后端。
// 返回 false 才会继续转发（返回 undefined 会被 http-proxy 当作「不做代理」而落到别的服务）。
const spaFallback = (req: IncomingMessage) =>
  String(req.headers.accept ?? '').includes('text/html') ? '/index.html' : false;

export default defineConfig({
  plugins: [
    vue(),
    AutoImport({
      imports: ['vue', 'vue-router', 'pinia'],
      dts: 'src/auto-imports.d.ts',
    }),
  ],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
    // 保证 pinia / vue 只有一份实例，否则共享包里的 store 拿不到活动 Pinia
    dedupe: ['vue', 'vue-router', 'pinia'],
  },
  server: {
    port: 5180,
    proxy: {
      '/Admin': { target: 'http://localhost:7121', changeOrigin: true, bypass: spaFallback },
      '/Cube': { target: 'http://localhost:7121', changeOrigin: true, bypass: spaFallback },
      '/Ai': { target: 'http://localhost:7121', changeOrigin: true },
      '/Sso': { target: 'http://localhost:7121', changeOrigin: true },
      '/Auth': { target: 'http://localhost:7121', changeOrigin: true },
      '/Notify': { target: 'http://localhost:7121', changeOrigin: true },
      '/api': { target: 'http://localhost:7121', changeOrigin: true },
    },
  },
  build: {
    outDir: '../wwwroot',
    emptyOutDir: true,
  },
});
