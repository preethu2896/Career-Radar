import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
export default defineConfig({
  root,
  envDir: root,
  plugins: [react()],
  publicDir: false,
  base: "/f7-companies/interactive/",
  build: {
    outDir: "/workspace/shared/F0/f7-companies/interactive",
    emptyOutDir: true,
  },
  resolve: { dedupe: ["react", "react-dom", "lucide-react"] },
});
