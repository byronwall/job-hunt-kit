import type { APIEvent } from "@solidjs/start/server";
import { draftFitTable, writeDraft } from "../../lib/jev-evidence.ts";
import { jevKey } from "../../lib/jev.ts";
import { safePath } from "../../lib/server.ts";
import { loadClaims, loadDocs } from "../../lib/store.ts";

// Jev's draft fit table for one posting. Without `run=1` it returns only a cached draft (or null),
// so the app can show one at once; with it, it calls Jev (about 10 requests, a few seconds) and
// saves the result as the posting's `## Jev draft` section.
export async function GET({ request }: APIEvent) {
  const url = new URL(request.url);
  try {
    const path = safePath(url.searchParams.get("path") ?? "");
    const run = url.searchParams.get("run") === "1";
    if (run && !jevKey()) return Response.json({ error: "Set TYPESAFE_API_KEY in .env to draft with Jev." }, { status: 400 });
    const docs = loadDocs();
    const doc = docs.find((d) => d.path === path);
    if (!doc) return Response.json({ error: "File not found" }, { status: 404 });
    const claims = loadClaims(docs).filter((c) => c.fields.status !== "retired");
    const draft = await draftFitTable(doc, claims, { cachedOnly: !run });
    // A run saves the quick pass as the posting's `## Jev draft` section (never over a full fit check).
    if (run && draft?.rows.length && !/^## Fit check/m.test(doc.body)) writeDraft(path, draft);
    return Response.json({ draft }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
