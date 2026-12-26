import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Lets the chord model's runtime load from public/ort while developing. Vite marks
 * it "?import" and then refuses it, because modules don't normally live in public/. */
const serveOrt: Plugin = {
  name: "serve-ort",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url?.startsWith("/ort/")) req.url = req.url.split("?")[0];
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), serveOrt, cloudflare()],
  resolve: {
    alias: [
      { find: /^@\//, replacement: path("./src/") },
      // The processor-only build. The default one adds a 28 MB graphics-card file, over
      // Cloudflare's 25 MiB limit. Its two runtime files come from public/ort (see scripts/copy-ort.mjs).
      { find: /^onnxruntime-web$/, replacement: path("./node_modules/onnxruntime-web/dist/ort.wasm.min.mjs") },
    ],
  },
});
