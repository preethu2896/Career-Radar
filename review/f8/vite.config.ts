import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
export default defineConfig({
  root,
  envDir: root,
  plugins: [react()],
  publicDir: false,
  base: "/f8-company-profile/interactive/",
  build: {
    outDir: "/workspace/shared/F0/f8-company-profile/interactive",
    emptyOutDir: true,
  },
  resolve: { dedupe: ["react", "react-dom", "lucide-react"] },
});
