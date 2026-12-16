import type { APIEvent } from "@solidjs/start/server";
import { editToday } from "../../lib/server.ts";

export async function POST({ request }: APIEvent) {
  const { path, line, done, answer } = await request.json();
  editToday(path, line, { done, answer });
  return Response.json({ ok: true });
}
