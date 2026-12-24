import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const webSrc = path.resolve(here, "../web/src");

const apiBase = process.env.SKYVIEW_API_BASE_URL ?? "http://localhost:8000/api/v1";
const socketBase = process.env.SKYVIEW_SOCKET_URL ?? "http://localhost:8000";

export default defineConfig({
  root: here,
  publicDir: path.resolve(here, "../web/public"),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^@\/i18n\/navigation$/, replacement: path.resolve(here, "src/shims/navigation.tsx") },
      { find: /^next\/navigation$/, replacement: path.resolve(here, "src/shims/navigation.tsx") },
      { find: /^next\/image$/, replacement: path.resolve(here, "src/shims/image.tsx") },
      { find: /^next\/dynamic$/, replacement: path.resolve(here, "src/shims/dynamic.tsx") },
      { find: /^@\//, replacement: `${webSrc}/` },
    ],
  },
  define: {
    "process.env": JSON.stringify({
      NEXT_PUBLIC_API_BASE_URL: apiBase,
      NEXT_PUBLIC_SOCKET_URL: socketBase,
      NEXT_PUBLIC_MOBILE_APK_URL: "",
      NODE_ENV: "production",
    }),
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 1420,
    strictPort: true,
  },
});
