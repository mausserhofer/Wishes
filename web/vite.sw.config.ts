import { defineConfig } from "vite";

// Service Worker für Push-Benachrichtigungen als eigenständige Datei
// (klassisches Skript, damit er in allen Browsern inkl. iOS läuft).
export default defineConfig({
  publicDir: false,
  build: {
    target: "es2020",
    emptyOutDir: false,
    outDir: "dist",
    lib: {
      entry: "src/sw.ts",
      formats: ["iife"],
      name: "EngeleSW",
      fileName: () => "firebase-messaging-sw.js",
    },
  },
});
