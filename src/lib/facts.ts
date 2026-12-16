// Company facts: a `facts:` block in each company's front matter.
// Agents fill it from public sources (company sites, press releases, Wikipedia, funding news).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { ROOT, splitFrontMatter } from "./store.ts";

export type Facts = {
  founded?: number;
  hq?: string;
  ceo?: string;
  employees?: number;
  funding?: number; // total raised, USD
  last_round?: { stage?: string; amount?: number; date?: string };
  valuation?: { amount: number; date?: string };
  investors?: string[];
  ticker?: string;
  revenue?: { amount: number; year?: number };
  sources?: string[];
  as_of?: string;
};

// Merge new facts into the file's `facts:` block. Existing values win unless `override`.
export function writeFacts(path: string, add: Facts, override = false) {
  const abs = join(ROOT, path);
  const src = readFileSync(abs, "utf8");
  const fm = src.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) throw new Error(`${path} has no front matter`);
  const old: Facts = splitFrontMatter(src).meta.facts ?? {};
  const merged: Facts = override ? { ...old, ...add } : { ...add, ...old };
  merged.sources = [...new Set([...(old.sources ?? []), ...(add.sources ?? [])])];
  merged.as_of = add.as_of ?? old.as_of ?? new Date().toISOString().slice(0, 10);
  // Drop the old block (the key and its indented lines), then append the new one.
  const lines = fm[1].split("\n");
  const kept: string[] = [];
  let skip = false;
  for (const line of lines) {
    if (/^facts:/.test(line)) {
      skip = true;
      continue;
    }
    if (skip && /^\s/.test(line)) continue;
    skip = false;
    kept.push(line);
  }
  const block = stringify({ facts: merged }, { lineWidth: 0 }).trimEnd();
  writeFileSync(abs, `---\n${kept.join("\n")}\n${block}\n---\n${src.slice(fm[0].length)}`);
}
