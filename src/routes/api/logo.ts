import type { APIEvent } from "@solidjs/start/server";
import { logoFor } from "../../lib/logos.ts";
import { loadDocs } from "../../lib/store.ts";

export async function GET({ request }: APIEvent) {
  const slug = new URL(request.url).searchParams.get("slug") ?? "";
  const doc = loadDocs().find((d) => d.kind === "company" && d.slug === slug);
  const icon = doc?.meta.website ? await logoFor(slug, doc.meta.website) : null;
  if (!icon) return new Response(null, { status: 404, headers: { "Cache-Control": "max-age=3600" } });
  return new Response(new Uint8Array(icon.data), { headers: { "Content-Type": icon.type, "Cache-Control": "max-age=86400" } });
}
