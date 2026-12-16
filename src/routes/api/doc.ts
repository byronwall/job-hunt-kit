import type { APIEvent } from "@solidjs/start/server";
import { buildDoc } from "../../lib/server.ts";

export function GET({ request }: APIEvent) {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  try {
    return Response.json(buildDoc(path), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const msg = (e as Error).message;
    return Response.json({ error: msg.includes("ENOENT") ? "File not found" : msg }, { status: 404 });
  }
}
