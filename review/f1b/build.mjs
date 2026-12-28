// Dedicated static entry. No public/ copy, app route, API or environment configuration.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
await build({
  root: fileURLToPath(new URL(".", import.meta.url)),
  configFile: false,
  envFile: false,
  publicDir: false,
  base: "./",
  plugins: [react()],
  build: {
    outDir: resolve(process.argv[2] || "qa-artifacts/f1b"),
    emptyOutDir: false,
  },
});
