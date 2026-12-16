import type { APIEvent } from "@solidjs/start/server";
import { search } from "../../lib/search.ts";

export function GET({ request }: APIEvent) {
  const u = new URL(request.url).searchParams;
  return Response.json(search(u.get("q") ?? "", { type: u.get("type") || undefined, limit: 80 }));
}
