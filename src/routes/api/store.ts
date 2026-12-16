import { buildIndex } from "../../lib/server.ts";

export function GET() {
  return Response.json(buildIndex(), { headers: { "Cache-Control": "no-store" } });
}
