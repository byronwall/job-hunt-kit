import type { APIEvent } from "@solidjs/start/server";
import { addLog, markApplied } from "../../lib/server.ts";

// { path, text } appends a note to `## Log`. { path, apply: { resume, date, note } } marks a posting applied.
export async function POST({ request }: APIEvent) {
  const { path, text, apply } = await request.json();
  try {
    if (apply) markApplied(path, apply);
    else addLog(path, String(text ?? ""));
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
