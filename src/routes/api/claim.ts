import type { APIEvent } from "@solidjs/start/server";
import { editClaim } from "../../lib/server.ts";

export async function POST({ request }: APIEvent) {
  const { path, id, status, question, answer } = await request.json();
  try {
    editClaim(path, id, { status, question, answer });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
