// Weighted fit score: 0-100 from a posting's fit table. Each row earns STATUS × KIND points out of
// KIND points. Tune the weights here; the app, `pnpm jh fit`, and the docs all read this file.
export const WEIGHTS = {
  // Share of a row's weight that each status earns.
  status: { meets: 1, partial: 0.5, "needs-evidence": 0.25, gap: 0 } as Record<string, number>,
  // Weight of a row by kind. Years and user-scale rows are often partial for a career changer
  // or a small-team engineer, so they count less than a required skill.
  kind: { req: 3, pref: 1, years: 1, scale: 1 } as Record<Kind, number>,
};

export type Kind = "req" | "pref" | "years" | "scale";
export const KIND_LABEL: Record<Kind, string> = { req: "Required", pref: "Preferred", years: "Years", scale: "Scale" };

// An explicit kind tag in the Requirement cell wins over inference: `[pref] Go experience`.
const TAG = /^\s*\[(req|pref|years|scale)\]\s*/i;
const PREF = /\b(preferred|bonus|nice[- ]to[- ]have|helps|a plus)\b/i;
const YEARS = /\b\d+\s*\+?\s*(years?|yrs)\b|\byears\b|\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen)( or more)? years?\b/i;
const SCALE = /\bat (\w+ )?scale\b|\b(large|high|consumer|massive|global|internet|web)[- ]scale\b|\b(millions|billions|hundreds of thousands) of\b|\bconcurrent users\b/i;

export function rowKind(requirement: string): Kind {
  const tag = TAG.exec(requirement)?.[1];
  if (tag) return tag.toLowerCase() as Kind;
  if (PREF.test(requirement)) return "pref";
  if (YEARS.test(requirement)) return "years";
  if (SCALE.test(requirement)) return "scale";
  return "req";
}

// The requirement text without its kind tag, for display.
export const reqText = (requirement: string) => requirement.replace(TAG, "");

export type ScoredRow = { requirement: string; status: string; kind: Kind; weight: number; earned: number };
// value: 0-100, or null with no rows. blocked: a deal-breaker is `no`, so sorts sink it to the bottom.
export type Score = { value: number | null; blocked: boolean; draft: boolean };

export function scoreRows(reqs: { requirement: string; status: string }[]): ScoredRow[] {
  return reqs.map((q) => {
    const kind = rowKind(q.requirement);
    const weight = WEIGHTS.kind[kind];
    return { requirement: reqText(q.requirement), status: q.status, kind, weight, earned: weight * (WEIGHTS.status[q.status] ?? 0) };
  });
}

export function fitScore(reqs: { requirement: string; status: string }[], meta: Record<string, any>, draft = false): Score {
  const rows = scoreRows(reqs);
  const total = rows.reduce((s, r) => s + r.weight, 0);
  const blocked = Object.values(meta.dealbreakers ?? {}).some((v) => String(v) === "no");
  return { value: total ? Math.round((100 * rows.reduce((s, r) => s + r.earned, 0)) / total) : null, blocked, draft };
}

// Sort key: higher is better. A failed deal-breaker sinks below every unblocked score; no score sinks lowest.
export const scoreKey = (s?: Score) => (!s || s.value === null ? -2 : s.blocked ? -1 + s.value / 1000 : s.value);
