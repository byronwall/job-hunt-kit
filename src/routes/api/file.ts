import { readFileSync } from "node:fs";
import { join, normalize } from "node:path";
import type { APIEvent } from "@solidjs/start/server";
import { ROOT } from "../../lib/store.ts";

// A resume PDF that a log line links to, such as the file uploaded with an application.
export function GET({ request }: APIEvent) {
  const p = normalize(new URL(request.url).searchParams.get("path") ?? "");
  if (!/^resumes\/.+\.pdf$/.test(p) || p.includes("..")) return new Response("Bad path", { status: 400 });
  try {
    return new Response(new Uint8Array(readFileSync(join(ROOT, p))), { headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store" } });
  } catch {
    return new Response("File not found", { status: 404 });
  }
}
