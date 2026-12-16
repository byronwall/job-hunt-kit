// Simple ranked search over every Markdown doc and every claim block.
import { loadDocs, parseBlocks, type Doc } from "./store.ts";

export type Hit = { type: string; title: string; path: string; id?: string; score: number; snippet: string; fit?: string };

function titleOf(d: Doc, names: Map<string, string>): string {
  const m = d.meta;
  if (d.kind === "posting") return `${names.get(m.company) ?? m.company} · ${m.title}`;
  if (d.kind === "company") return m.name ?? d.slug;
  if (d.kind === "research") return m.topic ?? d.slug;
  if (d.kind === "source") return m.title ?? d.slug;
  if (d.kind === "experience") return `${m.org} · ${m.title ?? ""}`;
  return m.title ?? d.slug;
}

function snippet(text: string, terms: string[]): string {
  const low = text.toLowerCase();
  const found = terms.map((t) => low.indexOf(t)).filter((i) => i >= 0);
  const at = found.length ? Math.max(0, Math.min(...found) - 60) : 0;
  return (at > 0 ? "…" : "") + text.slice(at, at + 200).replace(/\s+/g, " ").trim() + "…";
}

export function search(q: string, opts: { type?: string; limit?: number } = {}): Hit[] {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const units: { type: string; title: string; path: string; id?: string; text: string; show?: string; fit?: string }[] = [];
  const docs = loadDocs();
  const names = new Map(docs.filter((d) => d.kind === "company").map((d) => [d.slug, d.meta.name ?? d.slug]));
  for (const d of docs) {
    if (d.kind === "experience" || d.kind === "profile") {
      for (const b of parseBlocks(d))
        units.push({ type: d.kind === "profile" ? "profile" : "claim", id: b.id, title: `${b.id} · ${b.title}`, path: d.path, text: `${b.title} ${Object.values(b.fields).join(" ")} ${b.text} ${Object.values(b.lists).flat().join(" ")}` });
      continue;
    }
    // Score on front matter too, but show readable prose in the snippet.
    const show = `${d.meta.fit_why ?? d.meta.why ?? d.meta.query ?? ""} ${d.body}`.replace(/[#|*`>]+/g, " ").replace(/-{3,}/g, " ");
    units.push({ type: d.kind, title: titleOf(d, names), path: d.path, fit: d.meta.fit, text: `${JSON.stringify(d.meta)} ${d.body}`, show });
  }
  const hits: Hit[] = [];
  for (const u of units) {
    if (opts.type && u.type !== opts.type) continue;
    const low = u.text.toLowerCase();
    const tlow = u.title.toLowerCase();
    let score = 0;
    for (const t of terms) {
      const n = low.split(t).length - 1;
      if (!n) {
        score = 0;
        break;
      }
      score += Math.log2(1 + n) + (tlow.includes(t) ? 3 : 0);
    }
    if (score) hits.push({ type: u.type, title: u.title, path: u.path, id: u.id, fit: u.fit, score, snippet: snippet(u.show ?? u.text, terms) });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, opts.limit ?? 50);
}
