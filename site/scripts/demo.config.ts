// Builds the app as static files for the landing page's live demo (site/scripts/build-demo.ts).
// Same app as app.config.ts, with no server: the demo answers /api/* from saved JSON (site/demo-shim.js).
import { defineConfig } from "@solidjs/start/config";

export default defineConfig({
  ssr: false,
  server: { preset: "static", baseURL: process.env.DEMO_BASE ?? "/demo", prerender: { routes: ["/"] } },
});
