import { existsSync, watch } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "./src/lib/store.ts";
import { defineConfig } from "@solidjs/start/config";
import type { Plugin } from "vite";

// Markdown folders the app reads at request time, in the data folder (ROOT). They are not code, so Vite must not watch them:
// a new file there made Vite reload the whole page. This plugin watches them instead and sends
// "jh:files" with the changed paths, so the client refetches its data in place.
const DATA = ["audits", "companies", "data", "experience", "postings", "profile", "research", "resumes", "reviews", "today"];

function dataWatch(): Plugin {
  // Vinxi shares this plugin across its routers, so read the router from each server's own config.
  return {
    name: "jh-data-watch",
    apply: "serve",
    configureServer(server) {
      if ((server.config as any).router?.name !== "client") return;
      let paths = new Set<string>();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const watchers = DATA.filter((dir) => existsSync(join(ROOT, dir))).map((dir) =>
        watch(join(ROOT, dir), { recursive: true }, (_e, name) => {
          if (!name) return;
          paths.add(`${dir}/${name}`);
          clearTimeout(timer);
          timer = setTimeout(() => {
            server.ws.send({ type: "custom", event: "jh:files", data: [...paths] });
            paths = new Set();
          }, 150);
        }),
      );
      server.httpServer?.on("close", () => watchers.forEach((w) => w.close()));
    },
  };
}

export default defineConfig({
  ssr: false,
  vite: {
    // Vite watches code only. Anything else (Markdown, tmp/*.html from resume renders, caches)
    // made Vite reload the page: an .html change anywhere is a full reload.
    server: { watch: { ignored: (p: string) => /^(?!src(\/|$)|public(\/|$)|app\.config|package\.json|tsconfig)[^.]/.test(relative(process.cwd(), p)) } },
    plugins: [dataWatch()],
  },
});
