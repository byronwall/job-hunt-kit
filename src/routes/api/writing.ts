import type { APIEvent } from "@solidjs/start/server";
import { collect, saveNote, type Scope } from "../../lib/writing.ts";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Recent writing. `list` reads the blocks in a scope with the review notes; `save` writes one note to
// data/writing-review.md. Neither writes a posting.
export async function POST({ request }: APIEvent) {
  try {
    const body = await request.json();
    if (body.op === "save") return Response.json(saveNote(body));
    const s = body.scope;
    let scope: Scope | undefined;
    if (s?.mode === "paths") {
      if (!Array.isArray(s.paths) || s.paths.length > 2000) throw new Error("paths is a list of up to 2000 posting paths");
      scope = { mode: "paths", paths: s.paths.map(String) };
    } else if (s?.mode === "date") {
      if (!DAY.test(s.from) || !DAY.test(s.to) || s.from > s.to) throw new Error("A date range needs from ≤ to, as YYYY-MM-DD");
      scope = { mode: "date", from: s.from, to: s.to };
    }
    return Response.json(collect(scope), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
