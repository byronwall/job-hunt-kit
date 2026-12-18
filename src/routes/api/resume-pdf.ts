import { readFileSync } from "node:fs";
import { basename, join, normalize } from "node:path";
import type { APIEvent } from "@solidjs/start/server";
import { resumePdf } from "../../lib/resume-html.ts";
import { ROOT } from "../../lib/store.ts";

// A fresh Letter PDF of one resume, rendered from its current Markdown with no claim ids.
export async function GET({ request }: APIEvent) {
  const p = normalize(new URL(request.url).searchParams.get("path") ?? "");
  if (!/^resumes\/[^/]+\.md$/.test(p)) return new Response("Bad path", { status: 400 });
  let src: string;
  try {
    src = readFileSync(join(ROOT, p), "utf8");
  } catch {
    return new Response("File not found", { status: 404 });
  }
  const name = basename(p, ".md");
  const pdf = await resumePdf(src, name);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"`, "Cache-Control": "no-store" } });
}
