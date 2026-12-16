// Eval: does Jev find the claims an agent cited in the 43 fit-check tables, and does it call the status?
// Usage: node scripts/eval-evidence.ts [--limit N]
import { matchClaims } from "../src/lib/jev-evidence.ts";
import { loadClaims, loadDocs, parseFitTable } from "../src/lib/store.ts";

const li = process.argv.indexOf("--limit");
const limit = li > 0 ? Number(process.argv[li + 1]) : Infinity;
const docs = loadDocs();
const claims = loadClaims(docs).filter((c) => c.fields.status !== "retired");
const rows = docs
  .filter((d) => d.kind === "posting")
  .flatMap((d) => parseFitTable(d.body).map((r) => ({ ...r, title: String(d.meta.title ?? "").trim(), path: d.path })))
  .filter((r) => ["meets", "partial", "needs-evidence", "gap"].includes(r.status))
  .slice(0, limit);

let tokens = 0;
let calls = 0;
const results: { status: string; cited: string[]; top: { id: string; score: number; probs: number[] }[] }[] = new Array(rows.length);
let next = 0;
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let i = next++; i < rows.length; i = next++) {
      const r = rows[i];
      const { matches, cached, tokens: t } = await matchClaims("requirement", r.requirement, claims, { role: r.title });
      if (!cached) calls++;
      tokens += t;
      results[i] = { status: r.status, cited: r.claims, top: matches };
    }
  }),
);

const withCites = results.filter((r) => r.cited.length && (r.status === "meets" || r.status === "partial"));
const hit = (k: number) => withCites.filter((r) => r.top.slice(0, k).some((m) => r.cited.includes(m.id))).length / withCites.length;
const recall = (k: number) => withCites.reduce((s, r) => s + r.cited.filter((c) => r.top.slice(0, k).some((m) => m.id === c)).length / r.cited.length, 0) / withCites.length;
console.log(`${results.length} rows, ${calls} new calls, ${tokens} input tokens`);
console.log(`Rows with cited claims: ${withCites.length}`);
console.log(`Hit@1 ${hit(1).toFixed(2)}  Hit@3 ${hit(3).toFixed(2)}  Hit@5 ${hit(5).toFixed(2)}   Recall@5 ${recall(5).toFixed(2)}  Recall@10 ${recall(10).toFixed(2)}`);

// Status from the best claim: P(direct) >= 0.5 -> meets; best expected score >= 1.5 -> partial; else no evidence.
const call = (r: (typeof results)[number]) => {
  const best = r.top[0];
  const direct = Math.max(...r.top.slice(0, 5).map((m) => m.probs[3]));
  return direct >= 0.5 ? "meets" : best.score >= 1.5 ? "partial" : "no-evidence";
};
const table: Record<string, Record<string, number>> = {};
for (const r of results) {
  const lab = r.status === "needs-evidence" || r.status === "gap" ? "no-evidence" : r.status;
  (table[lab] ??= {})[call(r)] = (table[lab]?.[call(r)] ?? 0) + 1;
}
console.log("\nLabel → Jev call (meets / partial / no-evidence)");
for (const lab of ["meets", "partial", "no-evidence"]) console.log(`${lab.padEnd(12)} ${["meets", "partial", "no-evidence"].map((c) => String(table[lab]?.[c] ?? 0).padStart(4)).join(" ")}`);

// Misses to read by hand: cited claims Jev ranked below 5, and top Jev claims the agent did not cite.
console.log("\nSample misses (cited claim not in Jev's top 5):");
for (const [i, r] of results.entries()) {
  if (!withCites.includes(r) || r.top.slice(0, 5).some((m) => r.cited.includes(m.id))) continue;
  console.log(`- ${rows[i].requirement.slice(0, 90)} | cited ${r.cited.join(",")} | Jev top ${r.top.slice(0, 3).map((m) => `${m.id} ${m.score.toFixed(1)}`).join(", ")}`);
  if (i > 400) break;
}
