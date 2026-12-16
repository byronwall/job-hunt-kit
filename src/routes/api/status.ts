import type { APIEvent } from "@solidjs/start/server";
import { setStatus } from "../../lib/server.ts";

export async function POST({ request }: APIEvent) {
  const { path, status, why } = await request.json();
  try {
    setStatus(path, status, why);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
