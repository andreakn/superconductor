import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";

export default defineConfig({
  main: {},
  // The app's window, and the Stream Deck's (src/main/deckwindows.ts): a preload and a page of its own.
  preload: { build: { rollupOptions: { input: { index: resolve("src/preload/index.ts"), deck: resolve("src/preload/deck.ts") } } } },
  // The speech worker is an ES module: it imports onnxruntime-web's own .mjs.
  renderer: {
    build: { rollupOptions: { input: { index: resolve("src/renderer/index.html"), deck: resolve("src/renderer/deck.html") } } },
    plugins: [react()],
    worker: { format: "es" },
  },
});
