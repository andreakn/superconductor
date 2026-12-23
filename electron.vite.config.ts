import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";

export default defineConfig({
  main: {},
  preload: {},
  // The speech worker is an ES module: it imports onnxruntime-web's own .mjs.
  renderer: { plugins: [react()], worker: { format: "es" } },
});
