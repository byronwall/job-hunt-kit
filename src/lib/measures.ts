// Fit measures computed from a posting's files. No model judgment: every number traces to the
// fit table, the front matter, or profile/target.md.
import { fitScore, type Score } from "./fit-score.ts";

export type Measures = {
  reqs: { meets: number; partial: number; evidence: number; gap: number; total: number; draft: boolean }; // draft: from the Jev quick pass
  pay: { min: number; max: number } | null;
  floor: number;
  deal: { pass: number; fail: number; unknown: number; total: number };
  flags: number;
  role: { level: "ok" | "low" | "high" | "unknown"; track: "match" | "near" | "miss"; why: string };
  place: "remote" | "hybrid" | "onsite" | "unknown";
  score: Score; // weighted fit score, see src/lib/fit-score.ts
};

type Req = { requirement: string; status: string };

// "$183-240k" -> "$183k-$240k": the K on the second number applies to both.
export const expandK = (s: string) =>
  s.replace(/\$\s?(\d+(?:\.\d+)?)\s?([-–—]|to)\s?\$?\s?(\d+(?:\.\d+)?)\s?([kK])\b/g, "$$$1K–$$$3K");

// Every annual dollar range in a posting's text ("$155,000 - $187,500", "$180K to $230K", "between $95,000
// and $155,000", "$187,500 - 225,000"), as one span:
// the lowest low to the highest high, so a band for any US zone counts. Null when the text has none.
export function textPayRange(text: string): [number, number] | null {
  const num = String.raw`(\d{2,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?([kK])?`;
  const re = new RegExp(String.raw`(?<![A-Z])\$\s?${num}\s*(?:USD\s*)?(?:-|–|—|&mdash;|&ndash;|to|and)\s*(?:USD\s*)?\$?\s?${num}`, "g");
  const val = (n: string, k?: string) => Number(n.replace(/,/g, "")) * (k ? 1000 : 1);
  const spans = [...expandK(text).matchAll(re)].map((m) => [val(m[1], m[2]), val(m[3], m[4])]).filter(([lo, hi]) => lo >= 50000 && hi >= lo && hi <= 1000000);
  return spans.length ? [Math.min(...spans.map((x) => x[0])), Math.max(...spans.map((x) => x[1]))] : null;
}

// "$180K – $230K", "$195,000-$235,000", "$174,986 - $209,983 USD", "$183-240k" -> { min, max } in dollars.
export function parsePay(comp = "", text = ""): { min: number; max: number } | null {
  const src = expandK(comp || text);
  const nums = [...src.matchAll(/(?<![A-Za-z])\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?([kK])?/g)]
    .map((m) => Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1))
    .filter((n) => n >= 40_000 && n <= 1_500_000);
  if (!nums.length) return null;
  return { min: Math.min(nums[0], nums[1] ?? nums[0]), max: Math.max(nums[0], nums[1] ?? nums[0]) };
}

const TRACK = /product|full.?stack|front.?end|frontend|ui\b|user interface|design system|ai\b|agent|llm|data vi[sz]|visuali[sz]ation/i;
const MISS = /manager|director|head of|vp\b|sales|solutions|support|account|recruit|designer\b|data scientist|sre\b|site reliability|devops|security engineer|analyst/i;

export function measure(meta: Record<string, any>, reqs: Req[], floor: number, draft = false): Measures {
  const r = { meets: 0, partial: 0, evidence: 0, gap: 0, total: reqs.length, draft };
  for (const q of reqs) {
    if (q.status === "meets") r.meets++;
    else if (q.status === "partial") r.partial++;
    else if (q.status === "needs-evidence") r.evidence++;
    else if (q.status === "gap") r.gap++;
  }
  const db = Object.values(meta.dealbreakers ?? {}).map(String);
  const deal = { pass: db.filter((v) => v === "yes").length, fail: db.filter((v) => v === "no").length, unknown: db.filter((v) => v === "unknown").length, total: db.length };
  const title = String(meta.title ?? "");
  const level = /\b(staff|principal|senior|sr\.?|lead|ii{2}|iv)\b/i.test(title)
    ? /principal|distinguished/i.test(title)
      ? "high"
      : "ok"
    : /\b(junior|jr\.?|intern|associate|engineer i{1,2})\b/i.test(title)
      ? "low"
      : "unknown";
  const track = MISS.test(title) ? "miss" : TRACK.test(title) ? "match" : /engineer|developer/i.test(title) ? "near" : "miss";
  const why = track === "match" ? "Title matches a target track" : track === "near" ? "General engineering title" : "Title outside the target tracks";
  const loc = `${meta.location ?? ""}`;
  const place = /hybrid/i.test(loc) ? "hybrid" : /remote/i.test(loc) || meta.dealbreakers?.remote === "yes" ? "remote" : loc ? "onsite" : "unknown";
  return {
    reqs: r,
    pay: parsePay(String(meta.comp ?? "")),
    floor,
    deal,
    flags: Array.isArray(meta.red_flags) ? meta.red_flags.length : 0,
    role: { level, track, why },
    place,
    score: fitScore(reqs, meta, draft),
  };
}
