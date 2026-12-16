// Jev evidence matching: how well does each of the user's claims show one requirement (or support one
// resume line)? One request per item asks one Score per claim; code ranks and decides.
// Follows .agents/skills/typesafe-ai: each claim goes in its own question, the bottom tier is
// "shares words only", and status calls are made in code from the probabilities.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { jevKey } from "./jev.ts";
import { MODEL } from "./jev-rules.ts";
import { loadDocs, ROOT, type Block } from "./store.ts";

export const EVIDENCE_VERSION = "e2";
const CACHE = join(ROOT, "cache/jev-evidence");

// Score levels, low to high. Each is a situation that reads on its own.
const LEVELS = {
  requirement: [
    "The claim is about different work and does not touch the requirement.",
    "The claim shares words or a general area with the requirement, but shows different work.",
    "The claim shows part of the requirement, or a close version of it.",
    "The claim shows the requirement directly.",
  ],
  line: [
    "The claim does not mention the work in the resume line.",
    "The claim is about related work, but the resume line says more than the claim shows.",
    "The claim supports most of the resume line; one detail goes beyond it.",
    "The claim supports everything the resume line says.",
  ],
};

const INSTRUCTIONS = {
  requirement: "How well does this claim about the candidate's work show the experience in `requirement`?",
  line: "How well does this claim about the candidate's work support `resume_line`?",
};

// What a person would read to judge the claim: title, account, skills, metric with its basis, and limits.
export function claimText(c: Block) {
  const f = c.fields;
  const extra = [f.metric && `Metric: ${f.metric}.`, f.basis && `Basis: ${f.basis}.`, f.limits && `Limits: ${f.limits}`].filter(Boolean).join(" ");
  return `${c.id} · ${c.title}. ${c.text.slice(0, 1400)} Skills: ${f.skills ?? ""}. ${extra}`.trim();
}

export type Match = { id: string; score: number; probs: number[] }; // score: expected level, 0..3

// Score every claim against one item. Cached by item text and claim set.
export async function matchClaims(kind: "requirement" | "line", item: string, claims: Block[], context: Record<string, string> = {}, cachedOnly = false): Promise<{ matches: Match[]; cached: boolean; tokens: number }> {
  const key = createHash("sha1").update([EVIDENCE_VERSION, kind, item, JSON.stringify(context), ...claims.map(claimText)].join("\n")).digest("hex").slice(0, 16);
  const file = join(CACHE, `${key}.json`);
  if (existsSync(file)) return { matches: JSON.parse(readFileSync(file, "utf8")), cached: true, tokens: 0 };
  if (cachedOnly) throw new NotCached();
  const questions = Object.fromEntries(
    claims.map((c) => [c.id, { type: "score", instructions: `${INSTRUCTIONS[kind]} Claim: ${claimText(c)}`, criteria: LEVELS[kind] }]),
  );
  const state = kind === "requirement" ? { requirement: item, ...context } : { resume_line: item, ...context };
  const resp = await post({ model: MODEL, state, questions });
  const matches: Match[] = claims
    .map((c) => {
      const a = resp.answers?.[c.id];
      const probs = [0, 1, 2, 3].map((i) => Number(a?.probabilities?.[String(i)] ?? 0));
      return { id: c.id, score: Number(a?.score ?? 0), probs };
    })
    .sort((x, y) => y.score - x.score);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(matches));
  return { matches, cached: false, tokens: resp.usage?.input_tokens ?? 0 };
}

async function post(body: unknown): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("https://api.typesafe.ai/v1/systemone", {
      method: "POST",
      headers: { Authorization: `Bearer ${jevKey()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();
    const text = (await res.text()).slice(0, 300);
    if (![429, 500, 502, 503, 529].includes(res.status) || attempt >= 3) throw new Error(`Jev ${res.status}: ${text}`);
    await new Promise((r) => setTimeout(r, 2 ** attempt * 500));
  }
}

// Thresholds from the evals (scripts/eval-evidence.ts and the resume-line eval, 2026-11-13):
// requirement status: best score >= 2.1 meets, >= 1.1 partial (66% agreement on held-out rows, vs 50% for always "meets");
// resume line: a combined score under 2.0 caught 98% of inflated lines and flagged 7% of true ones.
export const MEETS = 2.1;
export const PARTIAL = 1.1;
export const SUPPORTED = 2.0;
// Claim IDs from paid roles: claims in experience files with `kind: role`.
export function roleIds(claims: Block[]) {
  const roles = new Set(loadDocs(["experience"]).filter((d) => d.meta.kind === "role").map((d) => d.path));
  return new Set(claims.filter((c) => roles.has(c.path)).map((c) => c.id));
}

// Rank for citing: within 0.3 of each other, prefer claims from paid roles over side projects.
export function rankForCiting(m: Match[], paid: Set<string>) {
  return [...m].sort((a, b) => (Math.abs(a.score - b.score) <= 0.3 ? +paid.has(b.id) - +paid.has(a.id) : 0) || b.score - a.score);
}

export const statusOf = (best: number) => (best >= MEETS ? "meets" : best >= PARTIAL ? "partial" : "needs-evidence");

// Several cited claims as one, so a bullet that draws on three claims is judged against all three.
export function combine(claims: Block[]): Block {
  return { ...claims[0], id: claims.map((c) => c.id).join("+"), title: claims.map((c) => c.title).join("; "), text: claims.map((c) => c.text.slice(0, 900)).join(" "), fields: { skills: claims.map((c) => c.fields.skills ?? "").join(", "), metric: claims.map((c) => c.fields.metric).filter(Boolean).join("; "), basis: claims.map((c) => c.fields.basis).filter(Boolean).join(" "), limits: claims.map((c) => c.fields.limits).filter(Boolean).join(" ") } };
}

// Which posting lines state a qualification? One Noul per line, so code keeps the posting's own words.
export async function pickRequirements(title: string, lines: string[], cachedOnly = false): Promise<{ line: string; p: number }[]> {
  const file = join(CACHE, `pick-${createHash("sha1").update([EVIDENCE_VERSION, title, ...lines].join("\n")).digest("hex").slice(0, 16)}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  if (cachedOnly) throw new NotCached();
  const questions = Object.fromEntries(
    lines.map((l, i) => [`l${i}`, { type: "noul", instructions: `Is this line from the posting a skill, experience, or qualification that the employer wants the person hired to have? A line about benefits, the company, the team, or what the job will do day to day is not. Line: "${l}"` }]),
  );
  const resp = await post({ model: MODEL, state: { role: title }, questions });
  const out = lines.map((line, i) => ({ line, p: Number(resp.answers?.[`l${i}`]?.noul ?? 0) }));
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(out));
  return out;
}

export class NotCached extends Error {}

export type DraftRow = { requirement: string; status: string; claims: string[]; score: number };
export type Draft = { rows: DraftRow[]; lines: number };

// A Jev draft of a fit table: qualification lines from the posting text, then ranked claims for each.
// cachedOnly: return null instead of calling Jev (the app uses this to show a draft at once).
export async function draftFitTable(doc: { meta: Record<string, any>; body: string }, claims: Block[], opts: { max?: number; cachedOnly?: boolean } = {}): Promise<Draft | null> {
  const title = String(doc.meta.title ?? "").trim();
  const text = doc.body.split(/^## Posting text\s*$/m)[1] ?? doc.body;
  const bullets = [...new Set(text.split("\n").map((l) => l.match(/^\s*[-*•·]\s+(.{12,240})$/)?.[1]?.trim()).filter(Boolean) as string[])].slice(0, 60);
  // Some postings list requirements in paragraphs and keep bullets for benefits: then read sentences too.
  const sentences = () =>
    [...new Set(text.replace(/&#43;/g, "+").split(/\n|(?<=[.;:])\s+(?=[A-Z])/).map((l) => l.replace(/^\s*[-*•·]\s+/, "").trim()).filter((l) => l.length >= 20 && l.length <= 240))].slice(0, 80);
  try {
    // Qualifications score 0.9+, duties 0.5-0.85 (spot check on one posting): keep the most likely, in text order.
    const pick = async (lines: string[]) =>
      (await pickRequirements(title, lines, opts.cachedOnly))
        .map((x, i) => ({ ...x, i }))
        .filter((x) => x.p >= 0.85)
        .sort((a, b) => b.p - a.p)
        .slice(0, opts.max ?? 10)
        .sort((a, b) => a.i - b.i);
    let lines = bullets;
    let picked = lines.length ? await pick(lines) : [];
    if (picked.length < 3) {
      lines = sentences();
      if (!lines.length) return { rows: [], lines: 0 };
      picked = await pick(lines);
    }
    const paid = roleIds(claims);
    const rows = await Promise.all(
      picked.map(async ({ line }) => {
        const ranked = rankForCiting((await matchClaims("requirement", line, claims, { role: title }, opts.cachedOnly)).matches, paid);
        const score = ranked[0]?.score ?? 0;
        return { requirement: line, status: statusOf(score), claims: ranked.filter((m) => m.score >= PARTIAL).slice(0, 3).map((m) => m.id), score };
      }),
    );
    return { rows, lines: lines.length };
  } catch (e) {
    if (e instanceof NotCached) return null;
    throw e;
  }
}

// Write or replace the `## Jev draft` section of a posting, just before `## Posting text`.
// A full `## Fit check` always wins in the app; the draft is the quick pass until then.
export function writeDraft(path: string, draft: Draft) {
  const abs = join(ROOT, path);
  const src = readFileSync(abs, "utf8");
  const date = new Date().toISOString().slice(0, 10);
  const rows = draft.rows.map((r) => `| ${r.requirement.replace(/\|/g, "/")} | ${r.status} | ${r.claims.join(", ")} | Jev ${r.score.toFixed(1)} of 3 |`);
  const section = [
    `## Jev draft ${date}`,
    "",
    "Quick pass: Jev picked these requirements from the posting text and ranked the user's claims for each. Run the fit-check skill for a full check.",
    "",
    "| Requirement | Status | Claims | Note |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
    "",
  ].join("\n");
  const old = /^## Jev draft[^\n]*\n[\s\S]*?(?=^## |(?![\s\S]))/m;
  const out = old.test(src) ? src.replace(old, section) : /^## Posting text/m.test(src) ? src.replace(/^## Posting text/m, `${section}## Posting text`) : `${src.trimEnd()}\n\n${section}`;
  writeFileSync(abs, out);
}
