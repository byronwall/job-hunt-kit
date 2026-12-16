// Serves site/dist the way GitHub Pages does: under the base path, with 404.html for unknown paths.
//   node site/scripts/serve.ts [port]     # http://localhost:3430/job-hunt-kit/
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(dirname(fileURLToPath(import.meta.url)), "../dist");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".txt": "text/plain; charset=utf-8" };

export function serve(port: number, base = process.env.SITE_BASE ?? "/job-hunt-kit/"): Server {
  return createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    let file = path.startsWith(base) ? normalize(join(dist, path.slice(base.length))) : "";
    if (file && existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!(file.startsWith(dist) && existsSync(file))) {
      res.writeHead(404, { "Content-Type": TYPES[".html"] });
      return res.end(readFileSync(join(dist, "404.html")));
    }
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" });
    res.end(readFileSync(file));
  }).listen(port);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 3430);
  serve(port);
  console.log(`http://localhost:${port}/job-hunt-kit/`);
}
