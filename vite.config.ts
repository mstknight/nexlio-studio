import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import electron from "vite-plugin-electron";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    electron([
      {
        entry: "electron/studio-main.ts",
        vite: {
          build: {
            rolldownOptions: {
              external: ["node-pty"],
              output: { entryFileNames: "main.js" },
            },
          },
        },
      },
      {
        entry: "electron/studio-preload.ts",
        onstart({ reload }) {
          reload();
        },
        vite: {
          build: {
            lib: false,
            rolldownOptions: {
              input: "electron/studio-preload.ts",
              output: { format: "cjs", entryFileNames: "preload.cjs" },
            },
          },
        },
      },
    ]),
  ],
  server: { host: "127.0.0.1" },
});
