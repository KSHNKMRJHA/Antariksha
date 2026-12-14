import { defineConfig } from "vite";

export default defineConfig({
  root: "src",
  publicDir: "../public",
  worker: {
    format: "es"
  },
  test: {
    include: ["../tests/**/*.test.js"]
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 2000
  },
  server: {
    host: "127.0.0.1",
    port: 5173
  }
});
