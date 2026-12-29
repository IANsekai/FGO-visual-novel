import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  build: {
    outDir: path.resolve(__dirname, "../src/renderer/reader"),
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 8 * 1024 * 1024,
    lib: {
      entry: path.resolve(__dirname, "src/engine/ReaderBridge.tsx"),
      name: "FGOReaderEngine",
      formats: ["iife"],
      fileName: () => "engine.js",
    },
  },
});
